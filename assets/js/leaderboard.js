/**
 * 全站排行榜客户端（所有小游戏共用）
 * - 数据源：同源本地接口（默认 `${SITE_BASE}/api/leaderboard`，可用 window.LEADERBOARD_API_URL 覆盖）
 *   不再依赖 Cloudflare Worker 等外部链接
 * - 本地缓存：每次成功拉取总榜/周榜后写入 localStorage（lidousha_lb_cache_v1:<game>:<scope>[:<board>]），
 *   服务异常或断网时优先显示上次缓存的榜单
 * - 本地降级：完全没有缓存时，把成绩保存在 localStorage（lidousha_lb_v1:<game>[:<board>]）
 * - 通用 UI：showResult() 结算提交弹窗、openLeaderboard() 总榜/周榜弹窗
 * - card_rogue 分榜：board = '<难度 n1~n10>:<单人职业 brawler/idol/warlock/guardian | 多人 multi2/multi3/multi4>'
 */
(function () {
  'use strict';

  const MAX_NAME_CHARS = 12;
  const MAX_SCORE = 100000000; // 需容纳大胃王通关数字 22966160
  const FETCH_TIMEOUT = 8000;
  const localKey = (game, board) => `lidousha_lb_v1:${game}${board ? ':' + board : ''}`;
  const cacheKey = (game, scope, board) => `lidousha_lb_cache_v1:${game}:${scope}${board ? ':' + board : ''}`;

  const CARD_ROGUE = 'card_rogue';
  const BOARD_STORE_KEY = 'lidousha_lb_board_card_rogue';
  const CR_TEAMS = [
    { id: 'brawler', label: '剑客' },
    { id: 'idol', label: '偶像' },
    { id: 'warlock', label: '术士' },
    { id: 'guardian', label: '守卫' },
    { id: 'multi2', label: '双人' },
    { id: 'multi3', label: '三人' },
    { id: 'multi4', label: '四人' },
  ];
  const CR_LEVELS = Array.from({ length: 10 }, (_, i) => 'n' + (i + 1));
  const CR_BOARD_RE = /^n(?:[1-9]|10):(?:brawler|idol|warlock|guardian|multi2|multi3|multi4)$/;

  function normalizeBoard(raw) {
    const b = String(raw == null ? '' : raw).trim().toLowerCase();
    return CR_BOARD_RE.test(b) ? b : '';
  }
  function boardLabel(raw) {
    const b = normalizeBoard(raw);
    if (!b) return '';
    const parts = b.split(':');
    const team = CR_TEAMS.find(t => t.id === parts[1]);
    return (team ? team.label : parts[1]) + ' ' + parts[0].toUpperCase();
  }
  function loadSavedBoard() {
    try { return normalizeBoard(localStorage.getItem(BOARD_STORE_KEY)); } catch (e) { return ''; }
  }
  function saveBoard(board) {
    const b = normalizeBoard(board);
    if (!b) return;
    try { localStorage.setItem(BOARD_STORE_KEY, b); } catch (e) {}
  }

  const GAME_META = {
    merge: { title: '豆沙合成榜', heading: '合成天下', short: '合成天下', icon: '🐼' },
    merge_rogue: { title: '肉鸽合成榜', heading: '合成天下 · 肉鸽模式', short: '肉鸽合成', icon: '🎲' },
    slot: { title: '老虎机榜', heading: '熊猫老虎机', short: '老虎机', icon: '🎰' },
    breakout: { title: '打砖块榜', heading: '熊猫打砖块', short: '打砖块', icon: '🧱' },
    flappy: { title: 'Flappy 榜', heading: '李豆沙 Flappy', short: 'Flappy', icon: '🕊️' },
    jump: { title: '跳一跳榜', heading: '熊猫跳一跳', short: '跳一跳', icon: '🐾' },
    number: { title: '大胃王榜', heading: '熊猫大胃王', short: '大胃王', icon: '🍙' },
    card_rogue: { title: '表情包远征榜', heading: '豆沙牌局 · 表情包远征', short: '表情包远征', icon: '🃏' },
  };
  const GAME_ORDER = ['merge', 'merge_rogue', 'card_rogue', 'slot', 'breakout', 'flappy', 'jump', 'number'];

  function gameMeta(game) {
    return GAME_META[game] || { title: '小游戏榜', heading: '小游戏', icon: '🐼' };
  }

  function apiBase() {
    const base = String(window.SITE_BASE || '/').replace(/\/+$/, '');
    const raw = window.LEADERBOARD_API_URL || `${base}/api/leaderboard`;
    return String(raw).replace(/\/+$/, '');
  }

  function sanitizeName(raw) {
    const text = String(raw == null ? '' : raw)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return Array.from(text).slice(0, MAX_NAME_CHARS).join('');
  }

  function cleanScore(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(MAX_SCORE, Math.round(n)));
  }

  function normalizeTs(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return Date.now();
    return n < 1e12 ? n * 1000 : n;
  }

  function normalizeEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = sanitizeName(raw.name);
    if (!name) return null;
    return {
      name,
      score: cleanScore(raw.score),
      ts: normalizeTs(raw.ts),
      extra: raw.extra && typeof raw.extra === 'object' ? raw.extra : undefined,
    };
  }

  function formatRunDuration(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function capTimeOf(entry) {
    const t = Number(entry && entry.extra && entry.extra.capTimeMs);
    return Number.isFinite(t) && t > 0 ? t : Infinity;
  }

  function runTimeOf(entry) {
    const t = Number(entry && entry.extra && entry.extra.timeMs);
    return Number.isFinite(t) && t > 0 ? t : Infinity;
  }

  function compareEntries(a, b) {
    return (b.score - a.score) || (capTimeOf(a) - capTimeOf(b)) || (runTimeOf(a) - runTimeOf(b)) || (a.ts - b.ts);
  }

  function isBetterEntry(candidate, prev) {
    if (!prev) return true;
    if (candidate.score !== prev.score) return candidate.score > prev.score;
    const cCap = capTimeOf(candidate), pCap = capTimeOf(prev);
    if (cCap !== pCap) return cCap < pCap;
    const cTime = runTimeOf(candidate), pTime = runTimeOf(prev);
    if (cTime !== pTime) return cTime < pTime;
    return candidate.ts < prev.ts;
  }

  // ---------- 本地降级 ----------
  function readLocal(game, board) {
    try {
      const arr = JSON.parse(localStorage.getItem(localKey(game, board)) || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.map(normalizeEntry).filter(Boolean);
    } catch (e) {
      return [];
    }
  }

  function writeLocal(game, board, entries) {
    try { localStorage.setItem(localKey(game, board), JSON.stringify(entries)); } catch (e) {}
  }

  // ---------- 拉取到的榜单缓存（localStorage） ----------
  function readCache(game, scope, board) {
    try {
      const raw = JSON.parse(localStorage.getItem(cacheKey(game, scope, board)) || 'null');
      if (!raw || !Array.isArray(raw.entries)) return null;
      const entries = raw.entries.map(normalizeEntry).filter(Boolean).map((e, i) => ({ ...e, rank: i + 1 }));
      if (!entries.length) return null;
      return { entries, at: Number(raw.at) || 0 };
    } catch (e) {
      return null;
    }
  }

  function writeCache(game, scope, board, entries) {
    try {
      const slim = (entries || []).map(e => {
        const o = { name: e.name, score: e.score, ts: e.ts };
        if (e.extra && typeof e.extra === 'object') o.extra = e.extra;
        return o;
      });
      localStorage.setItem(cacheKey(game, scope, board), JSON.stringify({ at: Date.now(), entries: slim }));
    } catch (e) {}
  }

  function rankAndDedupe(entries, scope) {
    const now = Date.now();
    const since = now - 7 * 24 * 60 * 60 * 1000;
    const best = new Map();
    for (const e of entries) {
      if (scope === 'week' && e.ts < since) continue;
      const key = e.name.toLowerCase();
      const prev = best.get(key);
      if (isBetterEntry(e, prev)) best.set(key, e);
    }
    return Array.from(best.values())
      .sort(compareEntries)
      .slice(0, 50)
      .map((e, i) => ({ ...e, rank: i + 1 }));
  }

  function listLocal(game, scope, board) {
    return rankAndDedupe(readLocal(game, board), scope);
  }

  function submitLocal(game, payload, board) {
    const b = game === CARD_ROGUE ? normalizeBoard(board) : '';
    const entry = normalizeEntry({ ...payload, ts: Date.now() });
    if (!entry) return { ok: false, error: '昵称无效' };
    const list = readLocal(game, b);
    const key = entry.name.toLowerCase();
    const idx = list.findIndex(e => e.name.toLowerCase() === key);
    if (idx >= 0) {
      if (isBetterEntry(entry, list[idx])) list[idx] = entry;
    } else {
      list.push(entry);
    }
    writeLocal(game, b, list);
    const ranked = rankAndDedupe(list, 'all');
    const mine = ranked.find(e => e.name.toLowerCase() === key);
    return { ok: true, local: true, remote: false, board: b || undefined, rank: mine ? mine.rank : 0, entry };
  }

  // ---------- 云端请求 ----------
  async function postRemote(payload) {
    const base = apiBase();
    if (!base) throw new Error('NO_WORKER');
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), FETCH_TIMEOUT) : null;
    let res;
    try {
      res = await fetch(base, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl ? ctrl.signal : undefined,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) {}
    return { status: res.status, ok: res.ok, data, text };
  }

  // 旧版 Worker 不认识 leaderboard 会返回 400/401/405 纯文本；视为需要降级而不是用户错误
  function isRemoteUnavailable(r) {
    if (!r) return true;
    if (!r.data || typeof r.data !== 'object') return true;
    if (r.status === 404 || r.status === 405 || r.status === 500 || r.status === 502 || r.status === 503 || r.status === 504) return true;
    return false;
  }

  async function submit(game, payload) {
    const name = sanitizeName(payload && payload.name);
    const score = cleanScore(payload && payload.score);
    if (!name) return { ok: false, error: '先写个昵称再上榜吧～' };
    if (score <= 0) return { ok: false, error: '分数为 0，先玩一局再来吧' };
    const extra = payload && payload.extra && typeof payload.extra === 'object' ? payload.extra : undefined;
    const board = game === CARD_ROGUE ? normalizeBoard(payload && payload.board) : '';

    if (apiBase()) {
      try {
        const r = await postRemote({ action: 'leaderboard-submit', game, name, score, extra, board: board || undefined });
        if (r.ok && r.data.ok) {
          const savedBoard = game === CARD_ROGUE ? normalizeBoard(r.data.board || board) : '';
          if (savedBoard) saveBoard(savedBoard);
          return {
            ok: true,
            remote: true,
            local: false,
            board: savedBoard || undefined,
            rank: Number(r.data.rank) || 0,
            improved: r.data.improved !== false,
            entry: r.data.entry || { name, score, ts: Date.now(), extra },
          };
        }
        if (!isRemoteUnavailable(r)) {
          const msg = (r.data && (r.data.error || r.data.message)) || '提交失败，请稍后再试';
          return { ok: false, error: String(msg) };
        }
      } catch (e) {
        // 网络失败：走本地降级
      }
    }
    return submitLocal(game, { name, score, extra }, board);
  }

  async function list(game, scope, board) {
    const sc = scope === 'week' ? 'week' : 'all';
    const b = game === CARD_ROGUE ? normalizeBoard(board) : '';
    const base = apiBase();
    if (base) {
      try {
        const r = await postRemote({ action: 'leaderboard-list', game, scope: sc, board: b || undefined });
        if (r.ok && r.data && r.data.ok) {
          const entries = Array.isArray(r.data.entries)
            ? r.data.entries.map(normalizeEntry).filter(Boolean).map((e, i) => ({ ...e, rank: i + 1 }))
            : [];
          writeCache(game, sc, b, entries);
          return { ok: true, remote: true, local: false, board: b || undefined, cached: false, entries };
        }
        if (!isRemoteUnavailable(r)) {
          const cached = readCache(game, sc, b);
          if (cached) return { ok: true, remote: false, local: false, cached: true, cachedAt: cached.at, entries: cached.entries };
          return {
            ok: false,
            remote: false,
            local: false,
            entries: listLocal(game, sc, b),
            error: String((r.data && r.data.error) || '加载失败'),
          };
        }
      } catch (e) {
        // 网络失败：优先显示上次缓存的榜单
      }
    }
    const cached = readCache(game, sc, b);
    if (cached) return { ok: true, remote: false, local: false, cached: true, cachedAt: cached.at, entries: cached.entries };
    return { ok: true, remote: false, local: true, entries: listLocal(game, sc, b) };
  }

  // ==========================================================
  // 通用结算弹窗 + 排行榜弹窗
  // ==========================================================
  const ui = {
    ready: false,
    result: null,
    resultState: null,
    resultSending: false,
    lb: null,
    lbGame: '',
    lbScope: 'all',
    lbBoard: '',
    lbToken: 0,
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function ensureUi() {
    if (ui.ready) return;
    ui.ready = true;
    const host = document.querySelector('.game-modal-content') || document.body;

    // ---- 结算弹窗 ----
    const result = document.createElement('div');
    result.className = 'merge-modal game-result-modal';
    result.hidden = true;
    result.innerHTML =
      '<div class="merge-modal-card merge-result-card" role="dialog" aria-modal="true" aria-label="本局结算">' +
        '<div class="merge-modal-clip" aria-hidden="true"></div>' +
        '<h3 data-field="heading">本局结算</h3>' +
        '<div class="merge-result-hero">' +
          '<div class="merge-result-avatar"><span class="game-result-emoji" data-field="icon">🐼</span></div>' +
          '<div class="merge-result-tier" data-field="badge">得分</div>' +
        '</div>' +
        '<div class="merge-result-stats game-result-stats" data-field="stats"></div>' +
        '<div class="merge-submit-box">' +
          '<div class="merge-submit-row">' +
            '<input type="text" class="merge-nickname-input" maxlength="12" placeholder="输入昵称上榜（1～12字）" autocomplete="nickname" data-field="name">' +
            '<button type="button" class="merge-submit-btn" data-field="submit">提交上榜</button>' +
          '</div>' +
          '<div class="merge-feedback" data-field="feedback" hidden></div>' +
        '</div>' +
        '<div class="merge-modal-actions">' +
          '<button type="button" class="game-btn" data-action="lb">排行榜</button>' +
          '<button type="button" class="game-btn primary" data-action="restart">再来一局</button>' +
        '</div>' +
      '</div>';
    host.appendChild(result);

    const field = (name) => result.querySelector(`[data-field="${name}"]`);
    const refs = {
      heading: field('heading'),
      icon: field('icon'),
      badge: field('badge'),
      stats: field('stats'),
      name: field('name'),
      submit: field('submit'),
      feedback: field('feedback'),
      lbBtn: result.querySelector('[data-action="lb"]'),
      restartBtn: result.querySelector('[data-action="restart"]'),
    };
    result._refs = refs;
    ui.result = result;

    refs.submit.addEventListener('click', submitResult);
    refs.name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submitResult(); }
    });
    refs.lbBtn.addEventListener('click', () => {
      if (ui.resultState) openLeaderboard(ui.resultState.game, ui.resultState.board);
    });
    refs.restartBtn.addEventListener('click', () => {
      const state = ui.resultState;
      clearResult();
      if (state && typeof state.onRestart === 'function') {
        try { state.onRestart(); } catch (e) {}
      }
    });

    // ---- 排行榜弹窗（左侧选择游戏，右侧显示对应榜单） ----
    const lb = document.createElement('div');
    lb.className = 'merge-modal game-lb-modal';
    lb.hidden = true;
    lb.innerHTML =
      '<div class="merge-modal-card lb-card lb-card-hub" role="dialog" aria-modal="true" aria-label="小游戏排行榜">' +
        '<div class="merge-modal-clip" aria-hidden="true"></div>' +
        '<button type="button" class="lb-close" data-action="close" aria-label="关闭排行榜">×</button>' +
        '<div class="lb-hub">' +
          '<aside class="lb-games" role="tablist" aria-label="选择游戏榜单">' +
            '<div class="lb-games-title">游戏榜单</div>' +
            '<div class="lb-games-list" data-field="games"></div>' +
          '</aside>' +
          '<section class="lb-main">' +
            '<div class="lb-header">' +
              '<h3 data-field="title">🏆 排行榜</h3>' +
            '</div>' +
            '<div class="lb-tabs" role="tablist">' +
              '<button type="button" class="lb-tab active" data-scope="all" role="tab" aria-selected="true">总榜</button>' +
              '<button type="button" class="lb-tab" data-scope="week" role="tab" aria-selected="false">本周榜</button>' +
            '</div>' +
            '<div class="lb-board-bar" data-field="boardBar" hidden>' +
              '<div class="lb-board-row"><span class="lb-board-label">职业</span><div class="lb-board-opts" data-field="boardTeams"></div></div>' +
              '<div class="lb-board-row"><span class="lb-board-label">难度</span><div class="lb-board-opts" data-field="boardLevels"></div></div>' +
            '</div>' +
            '<div class="lb-status" data-field="status" hidden>加载中…</div>' +
            '<div class="lb-list" data-field="list"></div>' +
            '<div class="lb-note" data-field="note" hidden></div>' +
          '</section>' +
        '</div>' +
      '</div>';
    host.appendChild(lb);
    const gamesWrap = lb.querySelector('[data-field="games"]');
    const gameBtns = {};
    GAME_ORDER.forEach((game) => {
      const meta = gameMeta(game);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lb-game-btn';
      btn.dataset.game = game;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', 'false');
      const icon = el('span', 'lb-game-icon', meta.icon);
      const name = el('span', 'lb-game-name', meta.short || meta.heading);
      btn.title = meta.heading;
      btn.append(icon, name);
      btn.addEventListener('click', () => {
        if (ui.lbGame === game) return;
        ui.lbGame = game;
        ui.lbScope = 'all';
        ui.lbBoard = game === CARD_ROGUE ? (loadSavedBoard() || 'n1:brawler') : '';
        applyLeaderboardGame();
        loadLeaderboard();
      });
      gamesWrap.appendChild(btn);
      gameBtns[game] = btn;
    });
    const boardBar = lb.querySelector('[data-field="boardBar"]');
    const boardTeams = lb.querySelector('[data-field="boardTeams"]');
    const boardLevels = lb.querySelector('[data-field="boardLevels"]');
    CR_TEAMS.forEach((team) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lb-board-btn';
      btn.dataset.boardTeam = team.id;
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = team.label;
      boardTeams.appendChild(btn);
    });
    CR_LEVELS.forEach((level) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lb-board-btn';
      btn.dataset.boardLevel = level;
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = level.toUpperCase();
      boardLevels.appendChild(btn);
    });
    boardBar.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('.lb-board-btn') : null;
      if (!btn) return;
      const cur = normalizeBoard(ui.lbBoard) || 'n1:brawler';
      const parts = cur.split(':');
      const next = (btn.dataset.boardLevel || parts[0]) + ':' + (btn.dataset.boardTeam || parts[1]);
      if (!normalizeBoard(next) || next === ui.lbBoard) return;
      ui.lbBoard = next;
      saveBoard(next);
      applyLeaderboardGame();
      loadLeaderboard();
    });
    const lbRefs = {
      title: lb.querySelector('[data-field="title"]'),
      status: lb.querySelector('[data-field="status"]'),
      list: lb.querySelector('[data-field="list"]'),
      note: lb.querySelector('[data-field="note"]'),
      tabs: Array.from(lb.querySelectorAll('.lb-tab')),
      boardBar,
      boardButtons: Array.from(lb.querySelectorAll('.lb-board-btn')),
      gameBtns,
    };
    lb._refs = lbRefs;
    ui.lb = lb;

    lb.querySelector('[data-action="close"]').addEventListener('click', closeLeaderboard);
    lb.addEventListener('click', (e) => { if (e.target === lb) closeLeaderboard(); });
    lbRefs.tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const scope = tab.dataset.scope === 'week' ? 'week' : 'all';
        if (scope === ui.lbScope) return;
        ui.lbScope = scope;
        updateLbTabs();
        loadLeaderboard();
      });
    });
  }

  function setResultFeedback(text, kind) {
    if (!ui.result) return;
    const fb = ui.result._refs.feedback;
    fb.hidden = !text;
    fb.textContent = text || '';
    fb.className = 'merge-feedback' + (kind ? ' ' + kind : '');
  }

  function clearResult() {
    if (ui.result) ui.result.hidden = true;
    ui.resultState = null;
    ui.resultSending = false;
  }

  function showResult(opts) {
    opts = opts || {};
    ensureUi();
    const game = opts.game || 'merge';
    const meta = gameMeta(game);
    const refs = ui.result._refs;
    const score = cleanScore(opts.score);

    if (ui.lb) ui.lb.hidden = true;

    refs.heading.textContent = opts.heading || '本局结算';
    refs.icon.textContent = opts.icon || meta.icon;
    refs.badge.textContent = opts.badge || meta.heading;

    refs.stats.innerHTML = '';
    const stats = Array.isArray(opts.stats) && opts.stats.length
      ? opts.stats
      : [{ label: '本局得分', value: score }];
    stats.forEach(item => {
      const box = el('div', 'merge-stat-box');
      box.appendChild(el('span', null, String(item.label != null ? item.label : '')));
      const raw = item.value;
      const val = typeof raw === 'number' ? raw.toLocaleString('zh-CN') : String(raw == null ? '' : raw);
      box.appendChild(el('strong', null, val));
      refs.stats.appendChild(box);
    });

    try { refs.name.value = localStorage.getItem('lidousha_nickname') || ''; } catch (e) { refs.name.value = ''; }
    setResultFeedback('', '');
    refs.submit.textContent = score > 0 ? '提交上榜' : '分数为 0';
    refs.submit.disabled = score <= 0;
    refs.restartBtn.textContent = opts.restartText || '再来一局';

    ui.resultState = {
      game,
      score,
      board: game === CARD_ROGUE ? normalizeBoard(opts.board) : '',
      extra: opts.extra && typeof opts.extra === 'object' ? opts.extra : undefined,
      onRestart: opts.onRestart,
    };
    ui.resultSending = false;
    ui.result.hidden = false;
    if (opts.focusName) refs.name.focus();
  }

  async function submitResult() {
    if (!ui.result || !ui.resultState || ui.resultSending) return;
    const state = ui.resultState;
    const refs = ui.result._refs;
    const name = sanitizeName(refs.name.value);
    if (!name) {
      setResultFeedback('先写个昵称再上榜吧～', 'error');
      refs.name.focus();
      return;
    }
    if (state.score <= 0) {
      setResultFeedback('分数为 0，先玩一局再来吧', 'error');
      return;
    }
    try { localStorage.setItem('lidousha_nickname', name); } catch (e) {}
    ui.resultSending = true;
    refs.submit.disabled = true;
    refs.submit.textContent = '提交中…';
    setResultFeedback('正在提交…', 'info');
    let res;
    try {
      res = await submit(state.game, { name, score: state.score, extra: state.extra });
    } catch (e) {
      res = { ok: false, error: String(e && e.message ? e.message : e) };
    }
    if (!ui.result || ui.resultState !== state) return;
    ui.resultSending = false;
    if (res.ok && res.remote) {
      const bLabel = state.game === CARD_ROGUE ? boardLabel(res.board || state.board) : '';
      if (res.improved === false && res.entry && res.entry.score > state.score) {
        setResultFeedback(`已提交～ 你${bLabel ? '「' + bLabel + '」榜' : '榜'}上保留的最高分是 ${Number(res.entry.score).toLocaleString('zh-CN')}（第 ${res.rank || '—'} 名）`, 'ok');
      } else {
        setResultFeedback(`上榜成功！${bLabel ? '「' + bLabel + '」榜' : ''}当前第 ${res.rank || '—'} 名 🎉 点「排行榜」看看`, 'ok');
      }
      refs.submit.textContent = '已上榜';
      refs.submit.disabled = true;
      if (window.__gameSound && window.__gameSound.play) window.__gameSound.play('victory');
    } else if (res.ok && res.local) {
      setResultFeedback('已记到本机排行榜（云端服务升级后即可全站同步）', 'ok');
      refs.submit.textContent = '已记录';
      refs.submit.disabled = true;
    } else {
      setResultFeedback(res.error || '提交失败，请稍后再试', 'error');
      refs.submit.disabled = false;
      refs.submit.textContent = '提交上榜';
    }
  }

  function updateLbTabs() {
    if (!ui.lb) return;
    ui.lb._refs.tabs.forEach(tab => {
      const on = (tab.dataset.scope === 'week' ? 'week' : 'all') === ui.lbScope;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', String(on));
    });
  }

  function updateBoardBar() {
    if (!ui.lb) return;
    const refs = ui.lb._refs;
    const isCR = ui.lbGame === CARD_ROGUE;
    if (refs.boardBar) refs.boardBar.hidden = !isCR;
    if (!isCR) return;
    const cur = normalizeBoard(ui.lbBoard) || 'n1:brawler';
    const parts = cur.split(':');
    (refs.boardButtons || []).forEach((btn) => {
      const on = btn.dataset.boardTeam ? btn.dataset.boardTeam === parts[1] : btn.dataset.boardLevel === parts[0];
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }

  function applyLeaderboardGame() {
    if (!ui.lb) return;
    const meta = gameMeta(ui.lbGame);
    const refs = ui.lb._refs;
    if (ui.lbGame === CARD_ROGUE) {
      if (!normalizeBoard(ui.lbBoard)) ui.lbBoard = loadSavedBoard() || 'n1:brawler';
    } else {
      ui.lbBoard = '';
    }
    const label = ui.lbGame === CARD_ROGUE ? boardLabel(ui.lbBoard) : '';
    refs.title.textContent = `🏆 ${meta.title}${label ? ' · ' + label : ''}`;
    ui.lb.setAttribute('aria-label', `${meta.title}${label ? ' ' + label : ''}排行榜`);
    Object.keys(refs.gameBtns || {}).forEach((game) => {
      const btn = refs.gameBtns[game];
      const on = game === ui.lbGame;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    if (refs.list) refs.list.scrollTop = 0;
    updateLbTabs();
    updateBoardBar();
  }

  function openLeaderboard(game, board) {
    ensureUi();
    game = GAME_META[game] ? game : 'merge';
    ui.lbGame = game;
    ui.lbScope = 'all';
    ui.lbBoard = game === CARD_ROGUE
      ? (normalizeBoard(board) || loadSavedBoard() || 'n1:brawler')
      : '';
    applyLeaderboardGame();
    ui.lb.hidden = false;
    loadLeaderboard();
  }

  function closeLeaderboard() {
    if (!ui.lb) return;
    ui.lb.hidden = true;
    ui.lbToken++;
  }

  async function loadLeaderboard() {
    if (!ui.lb) return;
    const refs = ui.lb._refs;
    const token = ++ui.lbToken;
    const board = ui.lbGame === CARD_ROGUE ? normalizeBoard(ui.lbBoard) : '';
    const cachedNow = readCache(ui.lbGame, ui.lbScope, board);
    if (cachedNow) {
      // 先用本地缓存秒开，再请求本地服务刷新
      refs.status.hidden = true;
      renderLeaderboard({ ok: true, remote: false, cached: true, entries: cachedNow.entries });
      refs.note.hidden = false;
      refs.note.textContent = '已显示上次缓存的榜单，正在同步最新数据…';
    } else {
      refs.status.hidden = false;
      refs.status.textContent = '加载中…';
      refs.list.innerHTML = '';
      refs.note.hidden = true;
    }
    let result;
    try {
      result = await list(ui.lbGame, ui.lbScope, board);
    } catch (e) {
      result = { entries: [], remote: false, error: String(e && e.message ? e.message : e) };
    }
    if (token !== ui.lbToken) return;
    refs.status.hidden = true;
    renderLeaderboard(result);
  }

  function renderLeaderboard(result) {
    if (!ui.lb) return;
    const refs = ui.lb._refs;
    refs.list.innerHTML = '';
    const entries = result && Array.isArray(result.entries) ? result.entries : [];
    if (entries.length === 0) {
      refs.list.appendChild(el('div', 'lb-empty', '还没有人上榜，快来当第一个吧！'));
    } else {
      entries.forEach((entry, i) => {
        const rank = Number(entry.rank) || i + 1;
        const row = el('div', 'lb-row' + (rank <= 3 ? ' top' : ''));
        const rankEl = el('span', 'lb-rank', rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank));
        const nameWrap = el('span', 'lb-name-wrap');
        nameWrap.appendChild(el('span', 'lb-name', String(entry.name || '匿名豆沙')));
        const extra = entry.extra || {};
        const tag = extra.label || extra.tier || extra.mode || (ui.lbGame === CARD_ROGUE ? extra.classes : '');
        if (tag) nameWrap.appendChild(el('span', 'lb-tier', String(tag)));
        if (extra.deck) {
          const deckEl = el('span', 'lb-deck', `🃏 卡组：${String(extra.deck)}`);
          deckEl.title = String(extra.deck);
          nameWrap.appendChild(deckEl);
        }
        const metaBits = [];
        const timeMs = Number(extra.timeMs);
        const capTimeMs = Number(extra.capTimeMs);
        const topMerges = Number(extra.topMerges);
        if (Number.isFinite(timeMs) && timeMs > 0) metaBits.push(`⏱ 用时 ${formatRunDuration(timeMs)}`);
        if (Number.isFinite(capTimeMs) && capTimeMs > 0) metaBits.push(`🏁 到达 22,966,160：${formatRunDuration(capTimeMs)}`);
        if (Number.isFinite(topMerges) && topMerges > 0) metaBits.push(`🏆 12阶合成 ×${Math.trunc(topMerges)}`);
        if (metaBits.length) nameWrap.appendChild(el('span', 'lb-meta', metaBits.join(' · ')));
        const scoreEl = el('span', 'lb-score', Number(entry.score || 0).toLocaleString('zh-CN'));
        row.append(rankEl, nameWrap, scoreEl);
        refs.list.appendChild(row);
      });
    }
    if (result && result.remote) {
      refs.note.hidden = true;
    } else if (result && result.cached) {
      refs.note.hidden = false;
      refs.note.textContent = '当前未连接排行榜服务，显示的是上次缓存的榜单。';
    } else {
      refs.note.hidden = false;
      refs.note.textContent = '当前未连接排行榜服务，显示的是本机保存的成绩。';
    }
  }

  function hasOverlay() {
    return !!((ui.lb && !ui.lb.hidden) || (ui.result && !ui.result.hidden));
  }

  function closeAll() {
    clearResult();
    closeLeaderboard();
  }

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !hasOverlay()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (ui.lb && !ui.lb.hidden) closeLeaderboard();
    else clearResult();
  }, true);

  function bindHeaderButton() {
    const btn = document.getElementById('game-lb-btn');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const cur = window.__gameModal && window.__gameModal.current ? window.__gameModal.current() : '';
      if (!cur) return;
      openLeaderboard(cur);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindHeaderButton);
  else bindHeaderButton();

  window.LidoushaLeaderboard = {
    sanitizeName,
    submit,
    list,
    listLocal,
    showResult,
    openLeaderboard,
    closeLeaderboard,
    closeAll,
    hasOverlay,
    MAX_NAME_CHARS,
    MAX_SCORE,
    GAME_META,
    GAME_ORDER,
    normalizeBoard,
    boardLabel,
  };
})();
