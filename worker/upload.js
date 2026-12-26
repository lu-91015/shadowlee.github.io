// Cloudflare Worker：接收上传文件并写入 GitHub 仓库 + 小游戏排行榜
// 支持 action：
//   pingGithub          诊断：返回 GitHub API 可达性/配置（不含敏感信息）
//   upload              上传表情图片，并写入/更新元数据（多分类、gif 默认归入 gif）
//   upload-voice        上传语音文件
//   setCategories       修改已上传表情的分类
//   leaderboard-list    读取小游戏排行榜（公开，无需密码）
//   leaderboard-submit  提交小游戏成绩（公开，无需密码）
// 部署后需在 Workers & Pages → Settings → Variables 设置：
//   UPLOAD_PASSWORD  （网页管理密码）
//   GITHUB_TOKEN     （GitHub fine-grained token，仓库 contents 读写权限）
//   GITHUB_REPO      （例：lu-91015/shadowlee.github.io）
// 排行榜需要额外绑定 KV：
//   在 Workers & Pages → KV 创建命名空间，再在 Worker Settings → Bindings 添加 KV Namespace，
//   变量名填 LEADERBOARD。未绑定排行榜接口会返回 503，前端自动降级为本机排行榜。

const META_PATH = '_data/emotes_meta.yml';
const EMOTE_DIR = 'assets/images/emotes';

// ---------- 排行榜（Cloudflare KV） ----------
const LB_PREFIX = 'leaderboard:v1:';
const LB_GAMES = ['merge', 'slot', 'breakout', 'flappy', 'jump', 'number', 'card_rogue', 'survivor', 'td'];
const LB_MAX_ENTRIES = 500;
const LB_RETURN_LIMIT = 50;
const LB_MAX_SCORE = 100000000;

// 表情包远征：按单人职业 / 多人人数分榜，各难度合并
const CARD_ROGUE_BOARDS = ['brawler', 'idol', 'warlock', 'guardian', 'multi2', 'multi3', 'multi4'];
const CARD_ROGUE_BOARD_RE = /^(?:brawler|idol|warlock|guardian|multi2|multi3|multi4)$/;
const CARD_ROGUE_LEGACY_BOARD_RE = /^n(?:[1-9]|10):(brawler|idol|warlock|guardian|multi2|multi3|multi4)$/;
const CARD_ROGUE_CLASS_ALIASES = {
  brawler: 'brawler', idol: 'idol', warlock: 'warlock', guardian: 'guardian',
  '剑客': 'brawler', '熊猫剑客': 'brawler',
  '偶像': 'idol', '应援偶像': 'idol',
  '术士': 'warlock', '摸鱼术士': 'warlock',
  '守卫': 'guardian', '奶龙守卫': 'guardian',
};

function lbNormalizeCardRogueBoard(raw) {
  let b = String(raw == null ? '' : raw).trim().toLowerCase();
  const legacy = CARD_ROGUE_LEGACY_BOARD_RE.exec(b);
  if (legacy) b = legacy[1];
  return CARD_ROGUE_BOARD_RE.test(b) ? b : '';
}

function lbDeriveCardRogueBoard(extra) {
  if (!extra || typeof extra !== 'object') return '';
  let rawClasses = extra.classes;
  if (Array.isArray(rawClasses)) rawClasses = rawClasses.map(String).join('/');
  const clsParts = String(rawClasses || '').split('/').map(s => s.trim()).filter(Boolean);
  let players = Math.round(Number(extra.players));
  if (!Number.isFinite(players) || players <= 0) players = clsParts.length;
  if (players >= 2 && players <= 4) return 'multi' + players;
  if (players !== 1) return '';
  const key = String(clsParts[0] || '').trim();
  return CARD_ROGUE_CLASS_ALIASES[key] || CARD_ROGUE_CLASS_ALIASES[key.toLowerCase()] || '';
}

function lbResolveBoard(game, rawBoard, extra) {
  if (game !== 'card_rogue') return { ok: true, board: '' };
  if (rawBoard == null || String(rawBoard).trim() === '') {
    return { ok: true, board: lbDeriveCardRogueBoard(extra) };
  }
  const board = lbNormalizeCardRogueBoard(rawBoard);
  if (!board) return { ok: false, error: '排行榜分类无效' };
  return { ok: true, board };
}

function lbStoreKey(game, board) {
  return LB_PREFIX + game + (board ? ':' + board : '');
}

function lbSanitizeName(raw) {
  const text = String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(text).slice(0, 12).join('');
}

function lbSanitizeExtra(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = {};
  let count = 0;
  for (const key of Object.keys(raw)) {
    if (count >= 6) break;
    const k = String(key).slice(0, 20);
    const v = raw[key];
    if (typeof v === 'string') out[k] = v.slice(0, 40);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    count++;
  }
  return count ? out : undefined;
}

function lbJson(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function lbRead(env, storeKey) {
  if (!env.LEADERBOARD) throw Object.assign(new Error('排行榜 KV 未绑定'), { code: 'NO_KV' });
  const raw = await env.LEADERBOARD.get(storeKey);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter(e => e && typeof e === 'object' && e.name && Number.isFinite(e.score));
  } catch (e) {
    return [];
  }
}

async function lbWrite(env, storeKey, entries) {
  await env.LEADERBOARD.put(storeKey, JSON.stringify(entries));
}

function lbRanked(entries, scope) {
  const now = Date.now();
  const since = now - 7 * 24 * 60 * 60 * 1000;
  const best = new Map();
  for (const e of entries) {
    const ts = Number(e.ts) || 0;
    if (scope === 'week' && ts < since) continue;
    const key = String(e.name).toLowerCase();
    const prev = best.get(key);
    if (!prev || e.score > prev.score || (e.score === prev.score && ts < (Number(prev.ts) || 0))) {
      best.set(key, e);
    }
  }
  return Array.from(best.values())
    .sort((a, b) => b.score - a.score || (Number(a.ts) || 0) - (Number(b.ts) || 0))
    .slice(0, LB_RETURN_LIMIT)
    .map((e, i) => ({
      rank: i + 1,
      name: e.name,
      score: e.score,
      ts: e.ts,
      extra: e.extra || undefined,
    }));
}

async function handleLeaderboard(action, body, env, corsHeaders) {
  const game = String(body.game || 'merge');
  if (!LB_GAMES.includes(game)) {
    return lbJson({ ok: false, error: '不支持的游戏' }, 400, corsHeaders);
  }
  if (!env.LEADERBOARD) {
    return lbJson({ ok: false, error: '排行榜存储未配置' }, 503, corsHeaders);
  }
  const resolved = lbResolveBoard(game, body.board, body.extra);
  if (!resolved.ok) return lbJson({ ok: false, error: resolved.error }, 400, corsHeaders);
  const board = resolved.board;
  const storeKey = lbStoreKey(game, board);
  if (action === 'leaderboard-list') {
    const entries = await lbRead(env, storeKey);
    const scope = body.scope === 'week' ? 'week' : 'all';
    return lbJson({ ok: true, game, board: board || undefined, scope, entries: lbRanked(entries, scope) }, 200, corsHeaders);
  }

  // leaderboard-submit
  const name = lbSanitizeName(body.name);
  if (Array.from(name).length < 1) {
    return lbJson({ ok: false, error: '昵称不能为空' }, 400, corsHeaders);
  }
  const scoreNum = Number(body.score);
  if (!Number.isFinite(scoreNum) || scoreNum <= 0 || scoreNum > LB_MAX_SCORE) {
    return lbJson({ ok: false, error: '分数无效' }, 400, corsHeaders);
  }
  const score = Math.round(scoreNum);
  const extra = lbSanitizeExtra(body.extra);
  const entries = await lbRead(env, storeKey);
  const key = name.toLowerCase();
  const existingIdx = entries.findIndex(e => String(e.name).toLowerCase() === key);
  const existing = existingIdx >= 0 ? entries[existingIdx] : null;
  let improved = true;
  let entry;
  if (existing && Number(existing.score) >= score) {
    improved = false;
    entry = existing;
  } else {
    entry = { name, score, ts: Date.now(), extra: extra || (existing && existing.extra) };
    if (existingIdx >= 0) entries.splice(existingIdx, 1);
    entries.push(entry);
    // 只保留分数最高的若干条，避免 KV 值无限增长
    entries.sort((a, b) => b.score - a.score || (Number(a.ts) || 0) - (Number(b.ts) || 0));
    await lbWrite(env, storeKey, entries.slice(0, LB_MAX_ENTRIES));
  }
  const ranked = lbRanked(entries, 'all');
  const mine = ranked.find(e => String(e.name).toLowerCase() === key);
  return lbJson({
    ok: true,
    game,
    board: board || undefined,
    improved,
    rank: mine ? mine.rank : 0,
    entry: { name: entry.name, score: entry.score, ts: entry.ts, extra: entry.extra || undefined },
  }, 200, corsHeaders);
}

function b64encodeUtf8(str) {
  // UTF-8 字符串 -> base64（GitHub contents API 要求）
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64decodeUtf8(b64) {
  // base64 -> UTF-8 字符串
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function ghHeaders(env, extra) {
  return Object.assign({
    'Authorization': `Bearer ${env.GITHUB_TOKEN}`,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'shadowlee-upload-worker',
  }, extra || {});
}

// ---------- 极简 YAML（只处理本项目的结构） ----------

function yamlString(s) {
  // 统一用 JSON 双引号，Psych/SafeYAML 都能解析，且对中文安全
  return JSON.stringify(String(s));
}

function dataToYaml(data) {
  const lines = ['items:'];
  for (const item of (data.items || [])) {
    lines.push(`  - file: ${yamlString(item.file)}`);
    lines.push(`    name: ${yamlString(item.name)}`);
    const cats = item.categories || [];
    if (cats.length === 0) {
      lines.push('    categories: []');
    } else {
      lines.push('    categories:');
      for (const c of cats) lines.push(`      - ${yamlString(c)}`);
    }
  }
  return lines.join('\n') + '\n';
}

function parseYamlValue(v) {
  v = v.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    try { return JSON.parse(v); } catch (e) { return v.slice(1, -1); }
  }
  if (v === '[]') return [];
  return v;
}

function parseYaml(text) {
  const data = { items: [] };
  const lines = text.split(/\r?\n/);
  let item = null;
  let inCategories = false;
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (line === 'items:' || line === 'items: []') continue;
    if (line.startsWith('  - file:')) {
      item = { file: parseYamlValue(line.slice('  - file:'.length)), name: '', categories: [] };
      data.items.push(item);
      inCategories = false;
    } else if (item && line.startsWith('    name:')) {
      item.name = parseYamlValue(line.slice('    name:'.length));
      inCategories = false;
    } else if (item && line.startsWith('    categories:')) {
      const rest = line.slice('    categories:'.length).trim();
      if (rest === '[]') {
        item.categories = [];
        inCategories = false;
      } else {
        inCategories = true;
      }
    } else if (item && inCategories && line.startsWith('      - ')) {
      item.categories.push(parseYamlValue(line.slice('      - '.length)));
    }
  }
  return data;
}

// -----------------------------------------------------

async function readMeta(env) {
  const url = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${META_PATH}`;
  const res = await fetch(url, { headers: await ghHeaders(env) });
  if (res.status === 404) return { data: { items: [] }, sha: null };
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`读取元数据失败: ${res.status} ${t}`);
  }
  const json = await res.json();
  const text = b64decodeUtf8(json.content);
  const data = parseYaml(text);
  return { data, sha: json.sha };
}

async function writeMeta(env, data, sha) {
  const url = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${META_PATH}`;
  const text = dataToYaml(data);
  const body = {
    message: 'Update emotes meta',
    content: b64encodeUtf8(text),
  };
  if (sha) body.sha = sha;
  const res = await fetch(url, {
    method: 'PUT',
    headers: await ghHeaders(env, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`写入元数据失败: ${res.status} ${t}`);
  }
  return res.json();
}

function safeName(name) {
  return (name || 'emote').replace(/[^a-zA-Z0-9一-龥_-]/g, '_');
}

async function uploadEmote(env, { name, ext, content, categories }) {
  const base = safeName(name);
  let fileName = `${base}.${ext}`;
  // 文件名冲突则追加时间戳
  const checkUrl = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${EMOTE_DIR}/${encodeURIComponent(fileName)}`;
  const chk = await fetch(checkUrl, { headers: await ghHeaders(env) });
  if (chk.status === 200) {
    fileName = `${base}_${Date.now()}.${ext}`;
  }

  // 写入图片文件
  const putUrl = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${EMOTE_DIR}/${encodeURIComponent(fileName)}`;
  const putRes = await fetch(putUrl, {
    method: 'PUT',
    headers: await ghHeaders(env, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ message: `Upload ${fileName}`, content }),
  });
  if (!putRes.ok) {
    const t = await putRes.text();
    throw new Error(`上传图片失败: ${putRes.status} ${t}`);
  }

  // 更新元数据
  const { data, sha } = await readMeta(env);
  data.items = data.items || [];
  let cats = Array.isArray(categories) ? [...new Set(categories)] : [];
  if (ext === 'gif' && !cats.includes('gif')) cats.push('gif'); // gif 默认归入 gif 分类
  data.items.push({ file: fileName, name: name || base, categories: cats });
  await writeMeta(env, data, sha);
  return fileName;
}

async function setCategories(env, { file, categories }) {
  const { data, sha } = await readMeta(env);
  const item = (data.items || []).find(i => i.file === file);
  if (!item) throw new Error(`未找到表情: ${file}`);
  let cats = Array.isArray(categories) ? [...new Set(categories)] : [];
  if (file.toLowerCase().endsWith('.gif') && !cats.includes('gif')) cats.push('gif'); // gif 默认保留 gif 分类
  item.categories = cats;
  await writeMeta(env, data, sha);
  return file;
}

async function updateMeta(env, { file, name, categories }) {
  const { data, sha } = await readMeta(env);
  const item = (data.items || []).find(i => i.file === file);
  if (!item) throw new Error(`未找到表情: ${file}`);
  if (typeof name === 'string' && name.trim()) item.name = name.trim();
  let cats = Array.isArray(categories) ? [...new Set(categories)] : [];
  if (file.toLowerCase().endsWith('.gif') && !cats.includes('gif')) cats.push('gif'); // gif 默认保留 gif 分类
  item.categories = cats;
  await writeMeta(env, data, sha);
  return file;
}

async function updateMetaBatch(env, { items }) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('空列表');
  const { data, sha } = await readMeta(env);
  let changed = 0;
  for (const it of items) {
    const item = (data.items || []).find(i => i.file === it.file);
    if (!item) continue;
    if (typeof it.name === 'string' && it.name.trim()) item.name = it.name.trim();
    let cats = Array.isArray(it.categories) ? [...new Set(it.categories)] : [];
    if (it.file.toLowerCase().endsWith('.gif') && !cats.includes('gif')) cats.push('gif'); // gif 默认保留 gif 分类
    item.categories = cats;
    changed++;
  }
  if (changed > 0) await writeMeta(env, data, sha);
  return changed;
}

async function uploadBatch(env, { items, categories }) {
  const globalCats = Array.isArray(categories) ? [...new Set(categories)] : [];
  const { data, sha } = await readMeta(env);
  data.items = data.items || [];
  const uploaded = [];
  let idx = 0;
  for (const it of items) {
    const base = safeName(it.name || 'emote');
    let fileName = `${base}.${it.ext}`;
    const checkUrl = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${EMOTE_DIR}/${encodeURIComponent(fileName)}`;
    const chk = await fetch(checkUrl, { headers: await ghHeaders(env) });
    if (chk.status === 200) {
      fileName = `${base}_${Date.now()}_${idx}.${it.ext}`;
    }
    const putUrl = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${EMOTE_DIR}/${encodeURIComponent(fileName)}`;
    const putRes = await fetch(putUrl, {
      method: 'PUT',
      headers: await ghHeaders(env, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ message: `Upload ${fileName}`, content: it.content }),
    });
    if (!putRes.ok) {
      const t = await putRes.text();
      throw new Error(`上传图片失败: ${putRes.status} ${t}`);
    }
    let cats = [...globalCats];
    if (it.ext === 'gif' && !cats.includes('gif')) cats.push('gif'); // gif 默认归入 gif 分类
    data.items.push({ file: fileName, name: it.name || base, categories: cats });
    uploaded.push(fileName);
    idx++;
  }
  await writeMeta(env, data, sha);
  return uploaded;
}

export default {
  async fetch(request, env) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, x-upload-password',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
    }

    let body;
    try {
      body = await request.json();
    } catch (e) {
      return new Response('Invalid JSON', { status: 400, headers: corsHeaders });
    }

    const action = body.action;

    // 排行榜接口公开访问，不校验管理密码；先处理
    if (action === 'leaderboard-list' || action === 'leaderboard-submit') {
      try {
        return await handleLeaderboard(action, body, env, corsHeaders);
      } catch (e) {
        return lbJson({ ok: false, error: '排行榜服务暂时不可用' }, 502, corsHeaders);
      }
    }

    // 管理操作：密码校验（明文比对）
    const password = request.headers.get('x-upload-password');
    if (!env.UPLOAD_PASSWORD || password !== env.UPLOAD_PASSWORD) {
      return new Response('Unauthorized', { status: 401, headers: corsHeaders });
    }
    if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) {
      return new Response('Server config missing', { status: 500, headers: corsHeaders });
    }

    try {
      // 诊断端点：检查 GitHub 配置与可达性
      if (action === 'pingGithub') {
        const info = { hasToken: !!env.GITHUB_TOKEN, repo: env.GITHUB_REPO, metaPath: META_PATH };
        try {
          const u = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${META_PATH}`;
          const r = await fetch(u, { headers: await ghHeaders(env) });
          info.githubStatus = r.status;
          info.githubBody = (await r.text()).slice(0, 800);
        } catch (e) {
          info.fetchError = String(e && e.stack ? e.stack : e);
        }
        return new Response(JSON.stringify(info, null, 2), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (action === 'upload') {
        const { name, ext, content, categories } = body;
        if (!content || typeof content !== 'string') {
          return new Response('Missing content', { status: 400, headers: corsHeaders });
        }
        const fileName = await uploadEmote(env, { name, ext, content, categories });
        return new Response(JSON.stringify({ ok: true, file: fileName }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } else if (action === 'setCategories') {
        const { file, categories } = body;
        if (!file) return new Response('Missing file', { status: 400, headers: corsHeaders });
        const updated = await setCategories(env, { file, categories });
        return new Response(JSON.stringify({ ok: true, file: updated }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } else if (action === 'updateMeta') {
        const { file, name, categories } = body;
        if (!file) return new Response('Missing file', { status: 400, headers: corsHeaders });
        const updated = await updateMeta(env, { file, name, categories });
        return new Response(JSON.stringify({ ok: true, file: updated }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } else if (action === 'updateMetaBatch') {
        const { items } = body;
        if (!Array.isArray(items) || !items.length) {
          return new Response('Missing items', { status: 400, headers: corsHeaders });
        }
        const updated = await updateMetaBatch(env, { items });
        return new Response(JSON.stringify({ ok: true, updated }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } else if (action === 'uploadBatch') {
        const { items, categories } = body;
        if (!Array.isArray(items) || !items.length) {
          return new Response('Missing items', { status: 400, headers: corsHeaders });
        }
        const uploaded = await uploadBatch(env, { items, categories: categories || [] });
        return new Response(JSON.stringify({ ok: true, files: uploaded }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } else if (action === 'upload-voice') {
        const { name, ext, content, categories } = body;
        if (!content || typeof content !== 'string') {
          return new Response('Missing content', { status: 400, headers: corsHeaders });
        }
        const cat = (Array.isArray(categories) && categories[0]) || 'other';
        const safeCat = safeName(cat);
        const base = safeName(name);
        const fileName = `${base}.${ext}`;
        const putUrl = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/assets/audio/${safeCat}/${encodeURIComponent(fileName)}`;
        const putRes = await fetch(putUrl, {
          method: 'PUT',
          headers: await ghHeaders(env, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ message: `Upload voice ${fileName}`, content }),
        });
        if (!putRes.ok) {
          const t = await putRes.text();
          throw new Error(`上传语音失败: ${putRes.status} ${t}`);
        }
        return new Response(JSON.stringify({ ok: true, file: `assets/audio/${safeCat}/${fileName}` }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } else {
        return new Response('Unknown action', { status: 400, headers: corsHeaders });
      }
    } catch (e) {
      return new Response(`Error: ${e && e.message ? e.message : String(e)}`, { status: 502, headers: corsHeaders });
    }
  },
};
