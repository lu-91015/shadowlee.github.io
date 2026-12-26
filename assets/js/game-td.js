// 豆沙塔防的地图、关卡、升级表。只有数据
(function (root) {
  'use strict';
  // 每张地图：几条路（汇到同一个终点），终点就是直播间门口
  const MAPS = {
    trail: { name: '竹林小路', look: 'bamboo', roads: { a: [[-60, 350], [210, 350], [370, 215], [610, 210], [760, 380], [930, 490], [1215, 480]] }, slots: 9 },
    river: { name: '九曲河岸', look: 'beach', roads: { a: [[-60, 190], [250, 185], [390, 310], [300, 480], [480, 595], [690, 500], [710, 300], [880, 190], [1050, 300], [1070, 470], [1215, 540]] }, slots: 12 },
    fork: { name: '双岔路口', look: 'bamboo', roads: { a: [[-60, 170], [170, 165], [310, 235], [335, 400], [460, 540], [630, 490], [690, 330], [820, 205], [985, 235], [1040, 385], [1130, 505], [1228, 520]], b: [[540, -60], [535, 90], [600, 215], [690, 330], [820, 205], [985, 235], [1040, 385], [1130, 505], [1228, 520]] }, slots: 13 },
    pincer: { name: '上下夹击', look: 'snow', roads: { a: [[-60, 150], [240, 145], [430, 235], [590, 365], [800, 365], [950, 235], [1110, 290], [1215, 420]], b: [[-60, 590], [240, 585], [430, 495], [590, 365], [800, 365], [950, 235], [1110, 290], [1215, 420]] }, slots: 13 },
    stage: { name: '舞台中央', look: 'stage', roads: { a: [[-60, 590], [300, 600], [620, 610], [900, 580], [1020, 410], [900, 225], [640, 165], [410, 260], [440, 420], [690, 405]] }, slots: 13 },
    cross: { name: '三路口', look: 'night', roads: { a: [[-60, 360], [230, 350], [450, 250], [670, 330], [870, 410], [1070, 335], [1222, 370]], b: [[420, -60], [415, 100], [450, 250], [670, 330], [870, 410], [1070, 335], [1222, 370]], c: [[560, 780], [590, 640], [740, 530], [870, 410], [1070, 335], [1222, 370]] }, slots: 18, open: 13 },
  };

  const w = (...g) => g; // 每组：[谁, 几个, 间隔秒, 开始秒, 走哪条路]
  const LEVELS = [
    { id: 1, name: '第一座唢呐台', map: 'trail', teach: 'horn', kinds: ['horn'], gold: 270, cap: 1, gear: [],
      steps: [{ t: '点这个加号，请东爱璃来建唢呐台', d: '她出手快，天上飞的也能打', slot: 0, done: 'horn1' }, { t: '再建一座', d: '两座塔能打到同一段路，火力更集中', slot: 1, done: 'horn2' }, { t: '点右上角开始第一波', d: '按钮上面写着这一波会来谁', done: 'wave1' }, { t: '金币够了就点塔升级', d: '升级比多建一座更划算', done: 'up' }],
      waves: [w(['tv', 5, 1.5, 0, 'a']), w(['tv', 7, 1.1, 0, 'a']), w(['tv', 5, 1, 0, 'a'], ['haqi', 3, 1.5, 6, 'a']), w(['boba', 6, 0.9, 0, 'a'], ['tv', 6, 0.9, 5, 'a']), w(['haqi', 5, 1.2, 0, 'a'], ['tv', 9, 0.8, 4, 'a'])] },
    { id: 2, name: '山猪来堵路', map: 'river', teach: 'camp', kinds: ['horn', 'camp'], gold: 230, cap: 1, gear: ['hero'],
      steps: [{ t: '建一座山猪营', d: '星汐派三只山猪站在路上，粉丝得先停下来打', slot: 0, kind: 'camp', done: 'camp1' }, { t: '旁边再建唢呐台', d: '粉丝被堵住的时候，正好挨打', slot: 1, done: 'horn1' }, { t: '点山猪营，再点“集结”', d: '让山猪站到塔都打得到的地方', done: 'rally' }, { t: '指挥豆沙', d: '点左下角头像，再点地图，她会过去挡人', done: 'hero' }],
      waves: [w(['tv', 6, 1.2, 0, 'a']), w(['boba', 7, 0.8, 0, 'a']), w(['tv', 8, 0.8, 0, 'a'], ['boba', 5, 0.6, 7, 'a']), w(['fishfan', 1, 1, 0, 'a'], ['tv', 8, 0.8, 3, 'a']), w(['boba', 12, 0.5, 0, 'a'], ['haqi', 4, 1.2, 5, 'a']), w(['fishfan', 2, 6, 0, 'a'], ['boba', 10, 0.5, 4, 'a'], ['tv', 8, 0.7, 10, 'a'])] },
    { id: 3, name: '安晚看穿护甲', map: 'trail', teach: 'mind', kinds: ['horn', 'camp', 'mind'], gold: 360, cap: 2, gear: ['hero', 'rain'],
      steps: [{ t: '龙秘宝有护甲，唢呐打不动', d: '建一座侧写台，安晚的伤害无视护甲', slot: 0, kind: 'mind', done: 'mind1' }, { t: '用一次竹笋雨', d: '粉丝扎堆时点左下角的竹笋，再点他们脚下', done: 'rain' }],
      waves: [w(['pandajing', 3, 2, 0, 'a']), w(['tv', 8, 0.8, 0, 'a'], ['pandajing', 3, 1.8, 5, 'a']), w(['pandajing', 6, 1.3, 0, 'a'], ['boba', 6, 0.6, 6, 'a']), w(['haqi', 7, 0.9, 0, 'a'], ['pandajing', 5, 1.4, 4, 'a']), w(['tv', 14, 0.5, 0, 'a'], ['pandajing', 7, 1.2, 5, 'a']), w(['fishfan', 2, 5, 0, 'a'], ['pandajing', 9, 1, 3, 'a'], ['haqi', 6, 0.8, 9, 'a'])] },
    { id: 4, name: '北柚香的考场', map: 'fork', teach: 'exam', kinds: ['horn', 'camp', 'mind', 'exam'], gold: 380, cap: 2, gear: ['hero', 'rain', 'help'],
      steps: [{ t: '人多的时候建考场', d: '北柚香炸一片，和山猪营放在一起最好用', slot: 0, kind: 'exam', done: 'exam1' }, { t: '叫一次应援团', d: '快漏人时点左下角的熊，再点路面', done: 'help' }],
      waves: [w(['tv', 10, 0.5, 0, 'a']), w(['tv', 12, 0.45, 0, 'a'], ['boba', 6, 0.5, 6, 'b']), w(['bao', 4, 1.6, 0, 'a'], ['tv', 10, 0.5, 4, 'b']), w(['pandajing', 6, 1.1, 0, 'a'], ['haqi', 7, 0.8, 5, 'b']), w(['tv', 20, 0.35, 0, 'a'], ['bao', 5, 1.3, 5, 'b']), w(['elite_box', 1, 1, 1, 'a'], ['tv', 16, 0.4, 0, 'a'], ['pandajing', 6, 1, 7, 'b']), w(['fishfan', 3, 4, 0, 'a'], ['bao', 6, 1.2, 4, 'b'], ['boba', 14, 0.35, 10, 'a'])] },
    // 正式关：波次按预算自动排，最后一波是首领。power 是这一关的强度
    { id: 5, name: '龙秘宝的地盘', map: 'fork', gold: 340, n: 10, power: 2.35, bk: 1.5, pool: ['tv', 'boba', 'pandajing', 'haqi', 'bao'], boss: ['longking'] },
    { id: 6, name: '秧歌大赛', map: 'river', gold: 350, n: 11, power: 5, bk: 3, pool: ['tv', 'boba', 'elite_box', 'bao', 'haqi'], boss: ['dancer'] },
    { id: 7, name: '云上补习班', map: 'pincer', gold: 400, n: 11, power: 2.35, bk: 0.8, pool: ['tv', 'haqi', 'elite_subway', 'pandajing', 'boba'], boss: ['dean'] },
    { id: 8, name: '山猪大王驾到', map: 'trail', gold: 470, n: 12, power: 3.3, bk: 1.3, pool: ['boba', 'fishfan', 'pandajing', 'tv', 'haqi'], boss: ['boarking'] },
    { id: 9, name: '雪地抱抱', map: 'pincer', gold: 480, n: 12, power: 3.6, bk: 2.0, pool: ['bao', 'elite_box', 'haqi', 'pandajing', 'tv'], boss: ['baoking'] },
    { id: 10, name: '奶茶决堤', map: 'stage', gold: 620, n: 13, power: 4.6, bk: 1.0, pool: ['boba', 'tv', 'fishfan', 'elite_box', 'haqi'], boss: ['bobaking'] },
    { id: 11, name: '三路围攻', map: 'cross', gold: 580, n: 14, power: 3.9, bk: 2.5, pool: ['tv', 'pandajing', 'bao', 'elite_subway', 'fishfan', 'elite_box', 'boba'], boss: ['longking', 'dancer'] },
    { id: 12, name: '最后一场直播', map: 'stage', gold: 620, n: 15, power: 4.6, bk: 2.2, pool: ['pandajing', 'bao', 'elite_subway', 'fishfan', 'elite_box', 'boba', 'haqi'], boss: ['boarking', 'finale'] },
  ];
  // 挑战：每个正式关两种，各一颗星
  const MODES = {
    hero: { name: '五条命', desc: '只能漏 5 个，粉丝生命多一成' },
    limit: { name: '限定阵容', desc: '只能用两种塔，开局金币更多' },
  };
  const LIMIT = { 5: ['horn', 'mind'], 6: ['camp', 'horn'], 7: ['horn', 'exam'], 8: ['camp', 'mind'], 9: ['horn', 'camp'], 10: ['exam', 'mind'], 11: ['camp', 'mind'], 12: ['mind', 'horn'] };

  // 星星升级：四级分别花 1、1、2、3 颗
  const UPS = {
    horn: { name: '唢呐台', img: 'dongaili', ranks: ['伤害 +8%', '射程 +8%', '造价和升级便宜 10%', '一成几率打出双倍伤害'] },
    camp: { name: '山猪营', img: 'xingxi', ranks: ['山猪生命 +15%', '山猪伤害 +15%', '倒下后 7 秒就回来', '山猪生命再 +25%'] },
    mind: { name: '侧写台', img: 'anwan', ranks: ['伤害 +8%', '射程 +8%', '出手快 8%', '打中后减速 20%'] },
    exam: { name: '考场', img: 'yuka', ranks: ['伤害 +8%', '爆炸范围 +10%', '造价和升级便宜 10%', '中心伤害 +25%'] },
    hero: { name: '豆沙', img: 'dousha', ranks: ['生命 +20%', '伤害 +25%', '倒下后 10 秒就回来', '竹笋一次扔两枚'] },
    skill: { name: '技能和开局', img: 'bear', ranks: ['开局多 40 金币', '竹笋雨冷却少 10 秒', '应援团多叫一只', '每波开始多拿 15 金币'] },
  };
  const UP_COST = [1, 1, 2, 3];

  // 无尽的特殊道具：改打法，不只是加数字。最多带 5 个，满了要换掉旧的
  const RELICS = {
    combo: { name: '互相搭台', img: 'shengge', desc: '塔旁边每有一种不同的塔，伤害 +15%', kind: '站位' },
    lonely: { name: '独自营业', img: 'yuka', desc: '旁边没有别的塔时，伤害 +55%，射程 +15%', kind: '站位' },
    solo: { name: '独门绝活', img: 'dongaili', desc: '场上不超过两种塔时，所有塔伤害 +40%', kind: '阵容' },
    front: { name: '开门红', img: 'tv', desc: '敌人在前三分之一的路上，多受 45% 伤害', kind: '站位' },
    last: { name: '最后防线', img: 'fishfan', desc: '敌人在最后三分之一的路上，多受 45% 伤害', kind: '站位' },
    lead: { name: '豆沙带队', img: 'dousha', desc: '豆沙伤害 ×3，她身边的塔伤害 +35%', kind: '指挥' },
    rush: { name: '赶场子', img: 'boba', desc: '提前叫波后，20 秒内所有塔出手快 35%', kind: '指挥' },
    boom: { name: '山猪炮仗', img: 'slime', desc: '山猪倒下时爆炸，伤害等于它的全部生命', kind: '山猪营' },
    echo: { name: '余音绕梁', img: 'dongaili', desc: '唢呐打中后弹到旁边一个敌人，六成伤害', kind: '唢呐台' },
    chain: { name: '举一反三', img: 'anwan', desc: '侧写台打倒敌人后，马上再出手一次', kind: '侧写台' },
    rip: { name: '趁乱收卷', img: 'yuka', desc: '考场打被拦住、减速或定住的敌人，伤害 +60%', kind: '考场' },
    end: { name: '强制下播', img: 'ludi', desc: '敌人生命低于 12% 直接打倒，首领是 4%', kind: '通用' },
    miser: { name: '守财奴', img: 'pandajing', desc: '手里金币越多伤害越高，最多 +35%', kind: '金币' },
    guard: { name: '房管在线', img: 'bao', desc: '每波最先漏掉的 2 个不扣生命', kind: '通用' },
    spike: { name: '满地竹刺', img: 'bear', desc: '竹笋雨砸到的敌人减速 40%，持续 5 秒', kind: '指挥' },
  };
  // 接下来 5 波的难题。越狠，扛过去以后全队伤害涨得越多
  const PACTS = {
    armor: { name: '全员穿甲', img: 'pandajing', tier: 0, desc: '粉丝护甲 +25%' }, resist: { name: '左耳进右耳出', img: 'bao', tier: 0, desc: '粉丝法抗 +25%' }, noskill: { name: '技能停用', img: 'bear', tier: 0, desc: '竹笋雨和应援团不能用' },
    fly: { name: '都在天上', img: 'haqi', tier: 1, desc: '大半粉丝会飞' }, fast: { name: '限时抢购', img: 'boba', tier: 1, desc: '粉丝跑快 30%' }, short: { name: '大雾天', img: 'elite_subway', tier: 1, desc: '塔的射程 -18%' }, strong: { name: '一拳一个', img: 'fishfan', tier: 1, desc: '粉丝打山猪和豆沙的伤害 ×2.5' },
    tough: { name: '血厚三尺', img: 'elite_naolong', tier: 2, desc: '粉丝生命 +40%' }, regen: { name: '边走边回血', img: 'ludi', tier: 2, desc: '粉丝每秒回 2.5% 生命' }, seal: { name: '巡查突击', img: 'elite_naolong', tier: 2, desc: '每波开始，三座塔被没收 9 秒' }, leak: { name: '不许漏', img: 'tv', tier: 2, desc: '漏一个扣 3 点生命，粉丝生命 +20%' },
  };
  const TIERS = [{ name: '轻松', gain: 1.06 }, { name: '有点难', gain: 1.11 }, { name: '狠', gain: 1.16 }];
  root.TDData = { MAPS, LEVELS, MODES, LIMIT, UPS, UP_COST, RELICS, PACTS, TIERS };
  if (typeof module !== 'undefined') module.exports = root.TDData;
})(typeof window !== 'undefined' ? window : globalThis);

// 豆沙塔防规则层：不碰页面，浏览器和 Node 都能跑
(function (root) {
  'use strict';
  const D = root.TDData || require('./levels.js');
  const W = 1280, H = 720;
  const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- 地图 ----------
  function smooth(P) {
    const out = [];
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || P[i + 1];
      for (let k = 0; k < 16; k++) {
        const t = k / 16, f = (j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t);
        out.push([f(0), f(1)]);
      }
    }
    out.push(P[P.length - 1]);
    const at = [0];
    for (let i = 1; i < out.length; i++) at.push(at[i - 1] + hyp(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
    return { pts: out, at, len: at[at.length - 1] };
  }
  function posAt(map, key, d, off) {
    const p = map.paths[key]; d = clamp(d, 0, p.len - 0.01);
    let lo = 0, hi = p.at.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.at[m] <= d) lo = m; else hi = m; }
    const A = p.pts[lo], B = p.pts[hi], s = p.at[hi] - p.at[lo] || 1, t = (d - p.at[lo]) / s, nx = -(B[1] - A[1]) / s, ny = (B[0] - A[0]) / s;
    return [A[0] + (B[0] - A[0]) * t + nx * (off || 0), A[1] + (B[1] - A[1]) * t + ny * (off || 0)];
  }
  function nearRoad(map, x, y) {
    let best = [0, 0], bd = 1e9;
    for (const q of map.dots) { const d = hyp(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = q; } }
    return { x: best[0], y: best[1], d: bd };
  }
  // 塔位自动摆：贴着路、互相隔开，能照到的路越长排得越前；避开界面按钮压住的角落（横屏和竖屏都算）
  function layout(def) {
    const map = { name: def.name, look: def.look, paths: {}, dots: [], slots: [] };
    for (const k in def.roads) { map.paths[k] = smooth(def.roads[k]); for (const q of map.paths[k].pts) if (q[0] > 15 && q[0] < W - 15 && q[1] > 15 && q[1] < H - 15) map.dots.push(q); }
    const main = map.paths.a, E = main.pts[main.pts.length - 1]; map.door = E;
    const c = [];
    for (let x = 70; x < W - 60; x += 13) for (let y = 105; y < H - 45; y += 13) {
      if ((x > 1010 && y < 190) || (x < 270 && y > 600) || (y > 540 && x < 200) || (x > 1160 && y < 340) || hyp(x - E[0], y - E[1] + 40) < 105) continue;
      const d = nearRoad(map, x, y).d; if (d < 80 || d > 100) continue;
      let v = 0; for (const q of map.dots) if (hyp(q[0] - x, q[1] - y) < 175) v++;
      c.push([x, y, v]);
    }
    while (map.slots.length < def.slots && c.length) {
      c.sort((p, q) => q[2] - p[2]); const b = c.shift(); map.slots.push([b[0], b[1]]);
      for (let i = c.length - 1; i >= 0; i--) { const d = hyp(c[i][0] - b[0], c[i][1] - b[1]); if (d < 118) c.splice(i, 1); else if (d < 230) c[i][2] -= 7; }
    }
    return map;
  }
  const mapCache = {};
  const getMap = (id) => mapCache[id] || (mapCache[id] = layout(D.MAPS[id]));

  // ---------- 塔 ----------
  // dmg 是范围；type：phys 吃护甲，magic 吃法抗，bomb 只吃一半护甲、打不到飞的
  const TOWERS = {
    horn: { name: '唢呐台', who: '东爱璃', img: 'dongaili', color: '#ffc94d', cost: 70, role: '出手快，能打飞的，怕护甲', type: 'phys',
      lv: [{ range: 175, dmg: [5, 8], cd: 0.75 }, { cost: 110, range: 190, dmg: [9, 14], cd: 0.7 }, { cost: 160, range: 200, dmg: [14, 20], cd: 0.65 }],
      br: [
        { key: 'choir', name: '全场大合唱', img: 'shengge', who: '笙歌', cost: 230, range: 215, dmg: [20, 30], cd: 0.8, multi: 4, desc: '每次同时打 4 个目标' },
        { key: 'fire', name: '火力支援', img: 'tony', who: '残Tony', cost: 250, range: 235, dmg: [15, 22], cd: 0.24, pierce: 0.6, desc: '射速极快，无视六成护甲' }] },
    camp: { name: '山猪营', who: '星汐', img: 'xingxi', color: '#ff8f6b', cost: 70, role: '派三只山猪堵在路上，拦不住飞的', type: 'phys', rally: 170,
      lv: [{ hp: 55, dmg: [2, 4], n: 3 }, { cost: 100, hp: 95, dmg: [5, 8], n: 3 }, { cost: 150, hp: 150, dmg: [9, 14], n: 3 }],
      br: [
        { key: 'seal', name: '海豹护卫', img: 'haruka', who: '白神遥', cost: 220, hp: 250, dmg: [12, 18], n: 3, bubble: 70, desc: '每只带一个能挡 70 伤害的泡泡，8 秒补一次' },
        { key: 'charge', name: '黑山猪冲锋', img: 'limo', who: '礼墨', cost: 230, hp: 190, dmg: [26, 40], n: 3, slow: 0.4, desc: '打得很疼，周围的敌人减速 40%' }] },
    mind: { name: '侧写台', who: '安晚', img: 'anwan', color: '#a78bea', cost: 100, role: '单发很疼，无视护甲，怕法抗', type: 'magic',
      lv: [{ range: 165, dmg: [13, 22], cd: 1.5 }, { cost: 150, range: 180, dmg: [28, 46], cd: 1.5 }, { cost: 220, range: 195, dmg: [50, 80], cd: 1.45 }],
      br: [
        { key: 'crit', name: '读心暴击', img: 'anwan', who: '', cost: 280, range: 210, dmg: [85, 130], cd: 1.4, mark: 0.35, desc: '打中的敌人 4 秒内多受 35% 伤害' },
        { key: 'send', name: '住院通知', img: 'ludi', who: '露蒂丝', cost: 270, range: 205, dmg: [60, 95], cd: 1.4, send: 9, desc: '每 9 秒把最靠前的敌人送回一大段路，首领除外' }] },
    exam: { name: '考场', who: '北柚香', img: 'yuka', color: '#f0719b', cost: 125, role: '炸一片，打不到飞的', type: 'bomb',
      lv: [{ range: 170, dmg: [12, 22], cd: 2.8, r: 58 }, { cost: 180, range: 180, dmg: [26, 42], cd: 2.7, r: 62 }, { cost: 260, range: 190, dmg: [44, 70], cd: 2.6, r: 68 }],
      br: [
        { key: 'final', name: '期末大考', img: 'yuka', who: '', cost: 320, range: 205, dmg: [75, 115], cd: 2.5, r: 96, desc: '爆炸范围大一圈，伤害更高' },
        { key: 'retake', name: '挂科重修', img: 'yuka', who: '', cost: 300, range: 200, dmg: [45, 70], cd: 2.3, r: 76, stun: 0.9, desc: '炸到的敌人定住 0.9 秒' }] },
  };
  const baseOf = (tw) => (tw.br != null ? TOWERS[tw.kind].br[tw.br] : TOWERS[tw.kind].lv[tw.level]);
  // 加上星星升级、无尽里的加成和加练之后的数值
  function statOf(g, tw) {
    const b = baseOf(tw), key = tw.level + '/' + tw.br + '/' + g.rank + '/' + g.modV;
    if (tw.key === key) return tw.st;
    const m = g.mod, k = tw.kind, up = g.up[k] || 0, pow = m.all * m[k] * rankK(g.rank), st = Object.assign({}, b);
    if (k === 'camp') { const hp = m.camp * rankK(g.rank) * (up > 0 ? 1.15 : 1) * (up > 3 ? 1.25 : 1); st.hp = Math.round(b.hp * hp); st.dmg = b.dmg.map((v) => Math.round(v * pow * (up > 1 ? 1.15 : 1))); if (b.bubble) st.bubble = Math.round(b.bubble * hp); }
    else {
      st.dmg = b.dmg.map((v) => Math.round(v * pow * (up > 0 ? 1.08 : 1))); st.range = Math.round(b.range * (on(g, 'short') ? 0.82 : 1) * (has(g, 'lonely') && alone(g, tw) ? 1.15 : 1) * (k !== 'exam' && up > 1 ? 1.08 : 1)); st.cd = +(b.cd * (k === 'mind' && up > 2 ? 0.92 : 1)).toFixed(3);
      if (b.r && up > 1) st.r = Math.round(b.r * 1.1);
    }
    tw.key = key; tw.st = st; return st;
  }
  const rankK = (n) => 1 + 0.16 * n; // 加练：无尽里满级以后还能一直加强
  const rankCost = (n) => 1000 + 420 * n;
  const has = (g, k) => g.relics.includes(k), on = (g, k) => g.pact.includes(k);
  const NEAR = 178; // 算作“旁边”的距离
  const around = (g, tw) => g.towers.filter((t) => t && t !== tw && t.i !== tw.i && hyp(t.x - tw.x, t.y - tw.y) < NEAR);
  const alone = (g, tw) => tw.x != null && !around(g, tw).length;
  // 特殊道具给一座塔的伤害加成，出手时现算，所以站位、豆沙的位置、手里的钱都会马上起作用
  function relicK(g, tw) {
    if (!g.relics.length) return 1; let v = 1;
    if (has(g, 'combo')) v += 0.15 * new Set(around(g, tw).map((t) => t.kind).filter((q) => q !== tw.kind)).size;
    if (has(g, 'lonely') && alone(g, tw)) v += 0.55;
    if (has(g, 'solo') && new Set(g.towers.filter(Boolean).map((t) => t.kind)).size <= 2) v += 0.4;
    if (has(g, 'lead') && g.hero && g.hero.hp > 0 && hyp(g.hero.x - tw.x, g.hero.y - tw.y) < 190) v += 0.35;
    if (has(g, 'miser')) v += 0.35 * Math.min(1, g.gold / (1200 + 260 * g.wave));
    return v;
  }

  // ---------- 敌人 ----------
  const FOES = {
    tv: { name: '秧歌星', hp: 42, spd: 58, dmg: [2, 4], gold: 9, size: 46, tip: '人多，没什么特别的' },
    boba: { name: 'boba', hp: 34, spd: 104, dmg: [1, 3], gold: 9, size: 44, tip: '跑得很快，用山猪拦住它' },
    pandajing: { name: '龙秘宝', hp: 135, spd: 44, dmg: [5, 9], gold: 17, armor: 0.75, size: 50, tip: '有护甲，让安晚来打' },
    haqi: { name: '晚安云', hp: 62, spd: 60, dmg: [0, 0], gold: 14, fly: true, size: 48, tip: '会飞，山猪和考场碰不到它' },
    bao: { name: '抱豹豹', hp: 150, spd: 50, dmg: [6, 11], gold: 21, resist: 0.65, size: 56, tip: '有法抗，让东爱璃来打' },
    fishfan: { name: '未婚七', hp: 420, spd: 33, dmg: [16, 26], gold: 48, armor: 0.25, size: 66, tip: '又硬又疼，先减速再集火' },
    elite_box: { name: '秧歌星领舞', hp: 230, spd: 52, dmg: [7, 12], gold: 42, haste: 0.35, size: 58, tip: '附近的粉丝会跑快 35%，优先打掉' },
    elite_subway: { name: '晚安云学长', hp: 300, spd: 44, dmg: [0, 0], gold: 50, fly: true, armor: 0.3, size: 62, tip: '会飞还有护甲' },
    longking: { name: '龙秘宝头子', img: 'elite_naolong', hp: 2700, spd: 23, dmg: [45, 70], gold: 250, armor: 0.3, resist: 0.3, size: 128, boss: true, cost: 20, skill: ['seal'], tip: '首领。每 9 秒没收一座塔 4 秒' },
    dancer: { name: '秧歌星总领舞', img: 'elite_box', hp: 2900, spd: 25, dmg: [35, 55], gold: 250, armor: 0.2, resist: 0.2, size: 132, boss: true, cost: 20, haste: 0.35, skill: ['summon'], tip: '首领。一直叫来秧歌星，还带着他们快跑' },
    dean: { name: '晚安云校长', img: 'elite_subway', hp: 2300, spd: 15, dmg: [0, 0], gold: 260, fly: true, armor: 0.25, size: 130, boss: true, cost: 20, skill: ['heal'], tip: '首领，会飞。每 9 秒给附近的粉丝回血，靠唢呐台和侧写台' },
    boarking: { name: '未婚七大王', img: 'fishfan', hp: 3600, spd: 23, dmg: [55, 85], gold: 260, armor: 0.35, size: 134, boss: true, cost: 20, skill: ['charge'], tip: '首领。每 9 秒冲刺一段，谁也拦不住' },
    baoking: { name: '抱豹豹之王', img: 'bao', hp: 3300, spd: 24, dmg: [45, 70], gold: 260, armor: 0.1, resist: 0.5, size: 128, boss: true, cost: 20, skill: ['shield'], tip: '首领，有法抗。每 9 秒套一层盾，尽快打破' },
    bobaking: { name: 'boba 大王', img: 'boba', hp: 3800, spd: 30, dmg: [35, 55], gold: 260, armor: 0.2, resist: 0.2, size: 130, boss: true, cost: 20, skill: ['split'], tip: '首领，跑得快。打倒后会爆出一堆 boba' },
    finale: { name: '头子完全体', img: 'elite_naolong', hp: 5200, spd: 20, dmg: [70, 110], gold: 400, armor: 0.35, resist: 0.35, size: 146, boss: true, cost: 20, skill: ['seal', 'summon', 'shield'], tip: '最终首领。没收塔、叫帮手、套盾，轮着来' },
  };
  // ---------- 自动排波 ----------
  const PRICE = { tv: 45, boba: 42, pandajing: 190, haqi: 82, bao: 200, fishfan: 520, elite_box: 330, elite_subway: 430 };
  const FIRST = { tv: 1, boba: 1, haqi: 2, pandajing: 3, bao: 4, elite_box: 5, elite_subway: 6, fishfan: 6 };
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  // 按预算挑两三种粉丝，数量有上限，超出的预算折成生命倍数，所以场上人数不会无限涨
  function makeWave(rnd, budget, pool, roads, n, cap) {
    const can = pool.filter((k) => FIRST[k] <= n), kinds = []; const want = Math.min(can.length, n < 3 ? 1 : rnd() < 0.45 ? 2 : 3);
    while (kinds.length < want) { const k = can[Math.floor(rnd() * can.length)]; if (!kinds.includes(k)) kinds.push(k); }
    const big = can.filter((k) => PRICE[k] > 180 && !kinds.includes(k)); if (n >= 7 && big.length && !kinds.some((k) => PRICE[k] > 180)) kinds[0] = big[Math.floor(rnd() * big.length)]; // 后期总得有一种硬的
    const cut = kinds.map(() => 0.5 + rnd()), sum = cut.reduce((a, b) => a + b, 0), out = []; let need = 0, made = 0, at = 0;
    kinds.forEach((k, i) => {
      const part = budget * cut[i] / sum, top = k === 'elite_box' ? 2 : k === 'fishfan' || k === 'elite_subway' ? 7 : Math.ceil(cap / want), c = clamp(Math.round(part / PRICE[k]), 1, top), span = clamp(6 + c * 0.45, 5, 17);
      need += part; made += c * PRICE[k]; const rs = roads.length > 1 && c > 7 ? 2 : 1;
      for (let q = 0; q < rs; q++) out.push([k, Math.ceil((c - q) / rs), +(span / Math.max(1, c / rs)).toFixed(2), +(at + q * 0.7).toFixed(1), roads[Math.floor(rnd() * roads.length)]]);
      at += 3 + rnd() * 3;
    });
    return { list: out, hp: Math.max(1, need / made) };
  }
  function planOf(lv, mode) {
    if (lv.waves) return lv.waves.map((list, i) => ({ list, hp: 1 + Math.max(0, i - 3) * 0.04 }));
    const rnd = rng(lv.id * 7919 + 13), roads = Object.keys(D.MAPS[lv.map].roads), out = [];
    for (let n = 1; n <= lv.n; n++) {
      const v = makeWave(rnd, (190 + 115 * n + 17 * n * n) * lv.power * (n === lv.n ? 0.6 : 1), lv.pool, roads, n, 26);
      if (n === lv.n) { v.boss = true; lv.boss.forEach((b, i) => v.list.unshift([b, 1, 1, 3 + i * 14, roads[i % roads.length]])); }
      out.push(v);
    }
    return out;
  }
  // 无尽：预算是多项式再乘每波 3% 的复利，5 波约 1.16 倍；玩家每 5 波靠难题涨 1.06 到 1.16 倍，敢选狠的并且扛得住，才跟得上
  const KINGS = ['longking', 'dancer', 'boarking', 'dean', 'baoking', 'bobaking', 'finale'];
  function endlessWave(seed, n, sky) {
    const rnd = rng(seed + n * 104729), all = Object.keys(PRICE), th = sky ? { name: '都在天上', pool: ['haqi', 'elite_subway', 'haqi', 'pandajing'] } : THEMES[n < 4 ? 0 : Math.floor(rnd() * THEMES.length)], pool = th.pool || all, roads = n < 6 ? ['a'] : n < 12 ? ['a', 'b'] : ['a', 'b', 'c'];
    const grow = Math.pow(1.03, n), v = makeWave(rnd, (190 + 120 * n + 5 * n * n) * grow * (n % 5 ? 1 : 0.55), pool, roads, Math.max(n, th.pool ? 9 : 1), 30);
    v.theme = th.name; v.gold = Math.round((62 + 15 * n));
    if (n % 5 === 0) { const i = n / 5 - 1; v.boss = true; v.bossHp = (0.14 + n * 0.055 + n * n * 0.0005) * grow * (n >= 40 ? 0.62 : 1); v.list.unshift([KINGS[i % KINGS.length], 1, 1, 2, roads[i % roads.length]]); if (n >= 40) v.list.unshift([KINGS[(i + 3) % KINGS.length], 1, 1, 14, roads[(i + 1) % roads.length]]); }
    return v;
  }
  const THEMES = [{ name: '' }, { name: '' }, { name: '护甲潮', pool: ['pandajing', 'fishfan', 'elite_box'] }, { name: '法抗潮', pool: ['bao', 'tv', 'elite_box'] }, { name: '满天云', pool: ['haqi', 'elite_subway', 'tv'] }, { name: '百米冲刺', pool: ['boba', 'tv', 'elite_box'] }, { name: '大块头', pool: ['fishfan', 'bao', 'pandajing'] }];
  const RULE = { lives: 20, gap: 24, sell: 0.6, rainCd: 55, rain: [38, 62], helpCd: 18, helpLife: 14 };

  // ---------- 对局 ----------
  // opt：level 关卡号或 'endless'，mode 挑战，up 星星升级，seed
  function create(opt) {
    const lv = opt.level === 'endless' ? null : D.LEVELS.find((q) => q.id === opt.level), up = opt.up || {}, mode = opt.mode || '', seed = (opt.seed || 1) >>> 0;
    let rnd = rng(seed);
    const map = getMap(lv ? lv.map : 'cross'), sk = up.skill || 0;
    const g = {
      t: 0, lv, mode, endless: !lv, seed, up, map, plan: lv ? planOf(lv, mode) : null, kinds: lv && mode === 'limit' ? D.LIMIT[lv.id] : (lv && lv.kinds) || Object.keys(TOWERS), cap: lv && lv.cap != null ? lv.cap : 3, gear: (lv && lv.gear) || ['hero', 'rain', 'help'],
      gold: Math.round((lv ? lv.gold * (mode === 'limit' ? 1.5 : 1) : 420) + (sk > 0 ? 40 : 0)), lives: mode === 'hero' ? 5 : RULE.lives, maxLives: mode === 'hero' ? 5 : RULE.lives, foeK: mode === 'hero' ? 1.1 : 1,
      wave: 0, phase: 'ready', nextAt: null, spawn: [], enemies: [], men: [], shots: [], drops: [], fx: [], towers: map.slots.map(() => null), rainAt: 0, helpAt: 0, id: 1, kills: 0, early: 0, seen: {}, did: {}, relics: [], pact: [], pactN: 0, offer: null, prep: false, rank: 0, open: map.slots.map((_, i) => !D.MAPS[lv ? lv.map : 'cross'].open || i < D.MAPS.cross.open), rushT: 0, freeLeak: 0, modV: 0,
      mod: { all: 1, horn: 1, camp: 1, mind: 1, exam: 1, hero: 1, skill: 1 }, rnd: () => rnd(), reseed(v) { rnd = rng(v); },
    };
    g.total = lv ? g.plan.length : Infinity;
    if (g.gear.includes('hero')) { const q = map.dots[Math.floor(map.dots.length * 0.55)]; g.hero = { id: g.id++, hero: true, x: q[0], y: q[1], gx: q[0], gy: q[1], hp: 1, max: 1, dmg: [9, 15], cd: 0, atk: 0.8, spd: 125, img: 'dousha' }; g.men.push(g.hero); tuneHero(g); g.hero.hp = g.hero.max; }
    return g;
  }
  const waveOf = (g, n) => (g.endless ? endlessWave(g.seed, n, on(g, 'fly')) : g.plan[n - 1]);
  function tuneHero(g) {
    const h = g.hero; if (!h) return; const u = g.up.hero || 0, lv = Math.floor(g.wave / 2), k = g.mod.hero * (1 + Math.max(0, g.wave - 15) * 0.03), m = Math.round((260 + lv * 45) * (u > 0 ? 1.2 : 1) * k);
    if (h.hp > 0 && m > h.max) h.hp += m - h.max; h.max = m; h.dmg = [9 + lv * 5, 15 + lv * 7].map((v) => v * (u > 1 ? 1.25 : 1) * k);
  }
  const roll = (g, r) => r[0] + g.rnd() * (r[1] - r[0]);
  const left = (e) => e.road.len - e.d;
  function emit(g, type, o) { g.fx.push(Object.assign({ type, t: g.t }, o)); if (g.fx.length > 160) g.fx.shift(); }

  const armorOf = (e) => Math.min(0.85, (e.def.armor || 0) + (e.arm || 0));
  function hurt(g, e, amount, type, pierce) {
    if (e.dead || e.gone) return;
    let k = 1;
    if (type === 'phys') k -= armorOf(e) * (1 - (pierce || 0));
    else if (type === 'magic') k -= Math.min(0.85, (e.def.resist || 0) + (e.res || 0));
    else if (type === 'bomb') k -= armorOf(e) / 2;
    if (e.markT > 0) k *= 1 + e.mark;
    if (g.relics.length) { const q = e.d / e.road.len; if (q < 0.34 && has(g, 'front')) k *= 1.45; if (q > 0.66 && has(g, 'last')) k *= 1.45; }
    const v = Math.max(1, Math.round(amount * k));
    let v2 = v; if (e.shield > 0) { const q = Math.min(e.shield, v2); e.shield -= q; v2 -= q; }
    e.hp -= v2; e.hitAt = g.t; if (e.hp > 0 && has(g, 'end') && e.hp < e.max * (e.def.boss ? 0.04 : 0.12)) e.hp = 0;
    emit(g, 'num', { x: e.x, y: e.y, v, weak: k < 0.6 });
    if (e.hp <= 0) { e.dead = true; e.hp = 0; g.gold += e.gold; g.kills++; emit(g, 'die', { x: e.x, y: e.y, kind: e.kind, gold: e.gold, boss: e.def.boss });
      if (e.def.boss && e.def.skill.includes('split')) for (let i = 0; i < 9; i++) { const q = addFoe(g, 'boba', e.path, e.hpK * 0.8, 0); q.d = Math.max(0, e.d - 60 + i * 13); }
      if (e.def.boss && g.endless) { g.lives = Math.min(g.maxLives, g.lives + 1); }
    }
  }
  function blast(g, x, y, r, dmg, type, o) {
    for (const e of g.enemies) {
      if (e.dead || (e.def.fly && !(o && o.air))) continue;
      const d = hyp(e.x - x, e.y - y);
      if (d > r + 10) continue;
      hurt(g, e, dmg * (d < r * 0.5 ? (o && o.core) || 1 : 0.65) * (o && o.rip && (e.block || e.slowT > 0 || e.stun > 0) ? 1.6 : 1), type);
      if (o && o.chill && !e.dead) { e.slow = Math.max(e.slowT > 0 ? e.slow : 0, 0.4); e.slowT = 5; }
      if (o && o.stun && !e.def.boss) e.stun = Math.max(e.stun, o.stun);
    }
    emit(g, 'boom', { x, y, r, kind: (o && o.kind) || 'exam' });
  }

  function addFoe(g, kind, path, hpK, gold) {
    const def = FOES[kind], hp = Math.round(def.hp * hpK * g.foeK * (on(g, 'tough') ? 1.4 : on(g, 'leak') ? 1.2 : 1)), e = { arm: on(g, 'armor') ? 0.25 : 0, res: on(g, 'resist') ? 0.25 : 0, id: g.id++, kind, def, path, road: g.map.paths[path], hpK, born: g.t, gold: gold == null ? def.gold : gold, power: Math.pow(hpK, 0.75) * (on(g, 'strong') ? 2.5 : 1), d: 0, off: (g.rnd() - 0.5) * (def.boss ? 0 : 30), hp, max: hp, shield: 0, stun: 0, slowT: 0, slow: 0, markT: 0, mark: 0, atk: 0, sent: 0, skillN: 0, bossAt: g.t + 7 };
    [e.x, e.y] = posAt(g.map, path, 0, e.off); g.enemies.push(e);
    if (!g.seen[kind]) { g.seen[kind] = true; emit(g, 'new', { kind }); }
    return e;
  }
  function callWave(g) {
    if (g.wave >= g.total || g.phase === 'win' || g.phase === 'lose' || g.offer || g.spawn.length) return false;
    g.prep = false;
    if (g.nextAt != null) {
      const bonus = Math.max(0, Math.round((g.nextAt - g.t) * 1.2));
      if (bonus > 3) g.rushT = g.t + 20;
      if (bonus) { g.gold += bonus; g.early += bonus; const cut = Math.max(0, g.nextAt - g.t) * 0.5; g.rainAt -= cut; g.helpAt -= cut; }
    }
    const v = waveOf(g, g.wave + 1), sum = v.list.reduce((a, q) => a + (FOES[q[0]].boss ? 0 : q[1] * PRICE[q[0]]), 0);
    for (const [kind, n, gap, at, path] of v.list) for (let i = 0; i < n; i++) {
      const boss = FOES[kind].boss, k = boss ? v.bossHp || (g.lv && g.lv.bk) || 1 : v.hp;
      g.spawn.push({ at: g.t + at + i * gap, kind, path, k, gold: g.endless ? Math.max(1, Math.round((boss ? 60 + 6 * g.wave : v.gold * PRICE[kind] / sum) )) : boss ? null : Math.round(FOES[kind].gold * Math.pow(v.hp, 0.7)) });
    }
    g.spawn.sort((a, b) => a.at - b.at);
    g.wave++; g.phase = 'play'; g.nextAt = null; if ((g.up.skill || 0) > 3) g.gold += 15; if (g.endless) g.gold += 40 + 4 * g.wave;
    emit(g, 'wave', { n: g.wave, boss: v.boss, theme: v.theme }); tuneHero(g); g.freeLeak = has(g, 'guard') ? 2 : 0;
    if (on(g, 'seal')) { const c = g.towers.filter(Boolean); for (let i = 0; i < 3 && c.length; i++) { const t = c.splice(Math.floor(g.rnd() * c.length), 1)[0]; t.off = g.t + 9; } }
    return true;
  }
  // ---------- 无尽的整备：打完首领先拿道具，再选接下来 5 波的难题，然后不限时地换阵 ----------
  const SLOTS5 = 5;
  function pickSome(g, ids, n) { const a = ids.slice(), out = []; while (out.length < n && a.length) out.push(a.splice(Math.floor(g.dice() * a.length), 1)[0]); return out; }
  function startBreak(g) {
    g.dice = rng(g.seed + g.wave * 977); // 选项只跟这一局和波数有关，读档重来也刷不出别的
    if (g.pact.length) { g.mod.all *= D.TIERS[D.PACTS[g.pact[0]].tier].gain; g.pactN++; g.modV++; } // 上一个难题扛过去了
    g.pact = []; g.modV++; g.offer = { type: 'relic', list: pickSome(g, Object.keys(D.RELICS).filter((k) => !has(g, k)), 3), gold: 200 + 40 * g.wave };
  }
  // drop：满 5 个时换掉哪一个；k 为空就是不要，换成金币
  function takeRelic(g, k, drop) {
    const o = g.offer; if (!o || o.type !== 'relic') return false;
    if (!k) g.gold += o.gold;
    else { if (!o.list.includes(k)) return false; if (g.relics.length >= SLOTS5) { const i = g.relics.indexOf(drop); if (i < 0) return false; g.relics.splice(i, 1); } g.relics.push(k); }
    g.modV++; for (const t of g.towers) if (t && t.kind === 'camp') staff(g, t);
    // 第 50 波起每个难题多带一条附加，第 100 波起两条，最多三条：越深越考搭配，不只是血更厚
    const plus = Math.min(3, Math.floor(g.wave / 50)), all = Object.keys(D.PACTS);
    g.offer = { type: 'pact', list: [0, 1, 2].map((t) => { const main = pickSome(g, all.filter((q) => D.PACTS[q].tier === t && q !== g.lastPact), 1)[0]; return [main, ...pickSome(g, all.filter((q) => q !== main && D.PACTS[q].tier < 2), plus)]; }) };
    if (g.wave % 10 === 0) g.offer.moved = shuffleSlots(g);
    return true;
  }
  function takePact(g, i) {
    const p = g.offer && g.offer.type === 'pact' && g.offer.list[i]; if (!p) return false;
    g.pact = p; g.lastPact = p[0]; g.offer = null; g.prep = true; g.modV++; return true; // 整备不计时，点开始才来下一波
  }
  // 每 10 波封三个塔位、开三个新的。被封的塔全额退款
  function shuffleSlots(g) {
    const on = g.open.map((v, i) => (v ? i : -1)).filter((i) => i >= 0), off = g.open.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0), a = pickSome(g, on, 3), b = pickSome(g, off, 3); let back = 0;
    for (const i of a) { if (g.towers[i]) { back += g.towers[i].spent; const tw = g.towers[i]; g.gold += tw.spent; g.towers[i] = null; g.men = g.men.filter((m) => m.tw !== tw); } g.open[i] = false; }
    for (const i of b) g.open[i] = true; g.modV++; return { closed: a, opened: b, back };
  }
  function train(g) { const c = rankCost(g.rank); if (!g.endless || g.gold < c) return false; g.gold -= c; g.rank++; for (const t of g.towers) if (t && t.kind === 'camp') staff(g, t, true); return true; }
  // 搬家：只有整备时能搬，免费
  function move(g, i, j) {
    const tw = g.towers[i]; if (!g.prep || !tw || g.towers[j] || !g.open[j]) return false;
    g.towers[i] = null; g.towers[j] = tw; tw.i = j; [tw.x, tw.y] = g.map.slots[j]; g.modV++;
    if (tw.kind === 'camp') { const q = nearRoad(g.map, tw.x, tw.y); tw.rx = q.x; tw.ry = q.y; staff(g, tw); for (const m of g.men) if (m.tw === tw) { m.x = tw.x; m.y = tw.y; } }
    emit(g, 'build', { x: tw.x, y: tw.y }); return true;
  }

  // ---------- 建造 ----------
  const cheap = (g, kind, v) => Math.round(v * ((kind === 'horn' || kind === 'exam') && (g.up[kind] || 0) > 2 ? 0.9 : 1));
  const buildCost = (g, kind) => cheap(g, kind, TOWERS[kind].cost);
  function build(g, i, kind) {
    const c = buildCost(g, kind);
    if (g.towers[i] || !g.open[i] || g.gold < c || !g.kinds.includes(kind) || g.phase === 'win' || g.phase === 'lose') return false;
    const [x, y] = g.map.slots[i], tw = { i, kind, level: 0, br: null, x, y, cd: 0.4, spent: c, off: 0, sendAt: 0 };
    g.gold -= c; g.modV++; g.towers[i] = tw; g.did[kind] = (g.did[kind] || 0) + 1;
    if (kind === 'camp') { const r = nearRoad(g.map, x, y); tw.rx = r.x; tw.ry = r.y; staff(g, tw); }
    emit(g, 'build', { x, y }); return true;
  }
  // 还能不能升：cap 是这一关允许的最高级（新手关不开分支），加练只在无尽里有
  function upCost(g, tw, br) {
    const d = TOWERS[tw.kind];
    if (tw.br != null) return null;
    if (tw.level >= g.cap) return null;
    return cheap(g, tw.kind, tw.level < 2 ? d.lv[tw.level + 1].cost : d.br[br || 0].cost);
  }
  function upgrade(g, i, br) {
    const tw = g.towers[i], c = tw && upCost(g, tw, br); if (c == null || g.gold < c) return false;
    g.gold -= c; tw.spent += c; g.did.up = 1;
    if (tw.level < 2) tw.level++; else tw.br = br || 0;
    if (tw.kind === 'camp') staff(g, tw);
    emit(g, 'build', { x: tw.x, y: tw.y }); return true;
  }
  const worth = (g, tw) => Math.round(tw.spent * (g.prep ? 1 : RULE.sell)); // 整备时全额退
  function sell(g, i) {
    const tw = g.towers[i]; if (!tw) return 0;
    const v = worth(g, tw); g.gold += v; g.towers[i] = null; g.modV++;
    g.men = g.men.filter((m) => m.tw !== tw); emit(g, 'sell', { x: tw.x, y: tw.y, v }); return v;
  }
  function spotOf(tw, k) { return [tw.rx + [0, -20, 20][k], tw.ry + [-16, 13, 13][k]]; }
  function staff(g, tw, keep) {
    const st = statOf(g, tw);
    for (let k = 0; k < st.n; k++) {
      let m = g.men.find((q) => q.tw === tw && q.k === k);
      const [gx, gy] = spotOf(tw, k);
      if (!m) { m = { id: g.id++, tw, k, x: tw.x, y: tw.y, hp: st.hp, cd: 0, atk: 1, spd: 95, img: 'slime' }; g.men.push(m); }
      m.gx = gx; m.gy = gy; m.max = st.hp; if (m.hp > 0) m.hp = keep ? Math.min(st.hp, m.hp * st.hp / (m.was || st.hp)) : st.hp; m.was = st.hp; m.dmg = st.dmg; m.slow = st.slow || 0; m.bubMax = st.bubble || 0; m.bub = m.bubMax; m.bubAt = 0;
    }
  }
  function rally(g, i, x, y) {
    const tw = g.towers[i]; if (!tw || tw.kind !== 'camp') return false;
    const r = nearRoad(g.map, x, y);
    if (r.d > 60 || hyp(r.x - tw.x, r.y - tw.y) > TOWERS.camp.rally) return false;
    tw.rx = r.x; tw.ry = r.y; g.did.rally = 1;
    for (const m of g.men) if (m.tw === tw) { [m.gx, m.gy] = spotOf(tw, m.k); drop(g, m); }
    return true;
  }
  function moveHero(g, x, y) { const h = g.hero; if (!h || h.hp <= 0) return false; g.did.hero = 1; h.gx = clamp(x, 30, W - 30); h.gy = clamp(y, 40, H - 30); drop(g, h); h.walk = true; return true; }
  function pour(g, x, y) {
    for (let i = 0; i < 6; i++) g.drops.push({ at: g.t + 0.45 + i * 0.16, x: x + (i ? (g.rnd() - 0.5) * 90 : 0), y: y + (i ? (g.rnd() - 0.5) * 70 : 0) });
  }
  const rainCd = (g) => RULE.rainCd - ((g.up.skill || 0) > 1 ? 10 : 0);
  function rain(g, x, y) {
    if (on(g, 'noskill') || g.t < g.rainAt || !g.gear.includes('rain')) return false; g.did.rain = 1; g.rainAt = g.t + rainCd(g);
    pour(g, x, y);
    return true;
  }
  function help(g, x, y) {
    if (on(g, 'noskill') || g.t < g.helpAt || !g.gear.includes('help')) return false; const r = nearRoad(g.map, x, y); if (r.d > 70) return false; g.helpAt = g.t + RULE.helpCd;
    g.did.help = 1;
    const lv = g.wave / 3, k0 = g.mod.skill, n = (g.up.skill || 0) > 2 ? 3 : 2, hp = Math.round((45 + lv * 25) * k0);
    for (let k = 0; k < n; k++) g.men.push({ id: g.id++, x: r.x + k * 26 - 13, y: r.y, gx: r.x + k * 26 - 13, gy: r.y + (k % 2 ? 8 : -8), hp, max: hp, dmg: [(3 + lv * 3) * k0, (6 + lv * 4) * k0], cd: 0, atk: 1, spd: 95, img: 'bear', until: g.t + RULE.helpLife });
    emit(g, 'build', { x: r.x, y: r.y }); return true;
  }

  // ---------- 每一步 ----------
  function drop(g, m) { if (m.foe) { if (m.foe.block === m) m.foe.block = null; m.foe = null; } }
  function walk(m, x, y, dt) { const dx = x - m.x, dy = y - m.y, d = hyp(dx, dy); if (d < 2) return true; const s = Math.min(d, m.spd * dt); m.x += dx / d * s; m.y += dy / d * s; if (Math.abs(dx) > 1) m.face = dx < 0 ? -1 : 1; m.moving = true; return d - s < 2; }
  const heroK = (g) => (has(g, 'lead') ? 3 : 1);
  function stepMen(g, dt) {
    for (const m of g.men) {
      m.moving = false;
      if (m.hp <= 0) { if (m.backAt && g.t >= m.backAt) { m.hp = m.max; m.backAt = 0; m.bub = m.bubMax; if (m.tw) { m.x = m.tw.x; m.y = m.tw.y; } emit(g, 'build', { x: m.x, y: m.y }); } continue; }
      if (m.until && g.t > m.until) { drop(g, m); m.hp = 0; m.gone = true; continue; }
      if (m.bubMax && g.t >= m.bubAt && m.bub < m.bubMax) { m.bub = m.bubMax; m.bubAt = g.t + 8; }
      m.cd -= dt;
      if (m.hero && m.walk) { if (walk(m, m.gx, m.gy, dt)) m.walk = false; continue; }
      if (m.foe && (m.foe.dead || m.foe.gone || hyp(m.foe.x - m.gx, m.foe.y - m.gy) > 135)) drop(g, m);
      if (!m.foe || (m.foe.block !== m && m.foe.block)) { // 先找没人拦的，没有就一起打
        let best = m.foe, bs = m.foe ? 1e5 + left(m.foe) : 1e9;
        for (const e of g.enemies) { if (e.dead || e.def.fly || hyp(e.x - m.gx, e.y - m.gy) > (m.hero ? 80 : 88)) continue; const v = (e.block ? 1e5 : 0) + left(e); if (v < bs) { bs = v; best = e; } }
        if (best !== m.foe) { drop(g, m); m.foe = best; }
      }
      if (m.foe) {
        const e = m.foe, reach = 22 + e.def.size * 0.25;
        if (!e.block && hyp(e.x - m.x, e.y - m.y) < 60) e.block = m;
        if (hyp(e.x - m.x, e.y - m.y) > reach) walk(m, e.x, e.y, dt);
        else if (m.cd <= 0) { m.cd = m.atk; m.hitAt = g.t; m.face = e.x < m.x ? -1 : 1; hurt(g, e, roll(g, m.dmg) * (m.hero ? 1.3 * heroK(g) : m.tw ? relicK(g, m.tw) : 1), 'phys'); if (m.slow) { e.slow = m.slow; e.slowT = 1.6; } }
        m.idle = g.t;
      } else {
        const home = walk(m, m.gx, m.gy, dt);
        if (m.hero && m.cd <= 0) { // 豆沙闲着时远处扔竹笋
          let b = null, bs = 1e9; for (const e of g.enemies) if (!e.dead && hyp(e.x - m.x, e.y - m.y) < 190 && left(e) < bs) { bs = left(e); b = e; }
          if (b) for (let n = 0; n < ((g.up.hero || 0) > 3 ? 2 : 1); n++) { m.cd = m.atk; m.hitAt = g.t; m.face = b.x < m.x ? -1 : 1; g.shots.push({ kind: 'shoot', x: m.x + n * 12, y: m.y - 26 - n * 10, e: b, spd: 520, dmg: roll(g, m.dmg) * heroK(g), type: 'phys' }); m.idle = g.t; }
        }
        if (home && g.t - (m.idle || 0) > 2.5) m.hp = Math.min(m.max, m.hp + m.max * 0.08 * dt);
      }
      if (m.slow) for (const e of g.enemies) if (!e.def.fly && hyp(e.x - m.x, e.y - m.y) < 70) { e.slow = Math.max(e.slowT > 0 ? e.slow : 0, m.slow); e.slowT = Math.max(e.slowT, 0.3); }
    }
    g.men = g.men.filter((m) => !m.gone);
  }
  function hitMan(g, m, v) {
    if (m.bub > 0) { const k = Math.min(m.bub, v); m.bub -= k; v -= k; m.bubAt = g.t + 8; }
    m.hp -= v; m.hurtAt = g.t; m.idle = g.t;
    if (m.hp <= 0) { m.hp = 0; drop(g, m); m.walk = false; m.backAt = m.until ? 0 : g.t + (m.hero ? ((g.up.hero || 0) > 2 ? 10 : 16) : (g.up.camp || 0) > 2 ? 7 : 10); m.wait = m.backAt - g.t; if (m.until) m.gone = true; if (m.tw && has(g, 'boom')) blast(g, m.x, m.y, 85, m.max, 'bomb', { kind: 'exam' }); emit(g, 'faint', { x: m.x, y: m.y, hero: m.hero }); for (const e of g.enemies) if (e.block === m) e.block = null; }
  }
  function bossSkill(g, e, k) {
    if (k === 'seal') {
      const c = g.towers.filter((t) => t && t.off <= g.t && hyp(t.x - e.x, t.y - e.y) < 330);
      if (c.length) { const t = c.sort((p, q) => q.spent - p.spent)[Math.floor(g.rnd() * Math.min(3, c.length))]; t.off = g.t + 4; emit(g, 'seal', { x: t.x, y: t.y, fx: e.x, fy: e.y }); }
    } else if (k === 'summon') { for (let i = 0; i < 4; i++) { const q = addFoe(g, 'tv', e.path, e.hpK * 0.9, 1); q.d = Math.max(0, e.d - 40 - i * 16); } emit(g, 'cast', { x: e.x, y: e.y, t2: '来跳舞' }); }
    else if (k === 'heal') { for (const q of g.enemies) if (!q.dead && q !== e && hyp(q.x - e.x, q.y - e.y) < 260) q.hp = Math.min(q.max, Math.round(q.hp + q.max * 0.35)); e.hp = Math.min(e.max, Math.round(e.hp + e.max * 0.03)); emit(g, 'cast', { x: e.x, y: e.y, t2: '补课回血' }); }
    else if (k === 'charge') { e.dashT = g.t + 2; emit(g, 'cast', { x: e.x, y: e.y, t2: '冲刺' }); }
    else if (k === 'shield') { e.shield = Math.round(e.max * 0.09); emit(g, 'cast', { x: e.x, y: e.y, t2: '套盾' }); }
  }
  const leakCost = (g, e) => (e.def.boss ? (g.endless ? 8 : e.def.cost) : 1); // 无尽里漏首领扣 8，不直接结束
  function stepFoes(g, dt) {
    const lead = g.enemies.filter((e) => e.def.haste && !e.dead);
    for (const e of g.enemies) {
      if (e.dead) continue;
      if (on(g, 'regen') && e.hp < e.max) e.hp = Math.min(e.max, e.hp + e.max * (e.def.boss ? 0.004 : 0.025) * dt);
      e.slowT -= dt; e.markT -= dt; e.atk -= dt;
      if (e.stun > 0) { e.stun -= dt; continue; }
      if (e.def.boss && g.t >= e.bossAt) { e.bossAt = g.t + 9; bossSkill(g, e, e.def.skill[e.skillN++ % e.def.skill.length]); }
      if ((e.dashT > g.t || g.t - e.born > 110) && e.block) { drop(g, e.block); e.block = null; }
      const b = e.block;
      if (b && b.hp > 0 && b.foe === e) {
        if (e.atk <= 0 && hyp(b.x - e.x, b.y - e.y) < 40 + e.def.size * 0.3) { e.atk = 1.1; e.hitT = g.t; hitMan(g, b, roll(g, e.def.dmg) * e.power); if (e.def.boss) for (const m of g.men.slice()) if (m !== b && m.hp > 0 && hyp(m.x - e.x, m.y - e.y) < 85) hitMan(g, m, roll(g, e.def.dmg) * e.power * 0.5); }
        continue;
      }
      e.block = null;
      let v = e.def.spd * (e.slowT > 0 ? 1 - e.slow * (e.def.boss ? 0.5 : 1) : 1);
      if (!e.def.haste && !e.def.boss && lead.some((q) => hyp(q.x - e.x, q.y - e.y) < 130)) { v *= 1.35; e.hasteT = g.t; }
      if (on(g, 'fast')) v *= 1.3;
      if (e.dashT > g.t) v = e.def.spd * 3.6;
      if (g.t - e.born > 110) v *= 1.6; // 拖太久会狂奔，也拦不住了，不能一直耗着
      e.d += v * dt; const ox = e.x; [e.x, e.y] = posAt(g.map, e.path, e.d, e.off); if (Math.abs(e.x - ox) > 0.05) e.face = e.x < ox ? -1 : 1;
      if (e.d >= e.road.len - 12) { e.gone = true; const lost = !e.def.boss && g.freeLeak > 0 ? (g.freeLeak--, 0) : leakCost(g, e) * (on(g, 'leak') && !e.def.boss ? 3 : 1); g.lives = Math.max(0, g.lives - lost); emit(g, 'leak', { x: e.x, y: e.y, v: lost }); for (const m of g.men) if (m.foe === e) m.foe = null; }
    }
    g.enemies = g.enemies.filter((e) => !e.dead && !e.gone);
  }
  function stepTowers(g, dt) {
    for (const tw of g.towers) {
      if (!tw || tw.kind === 'camp' || tw.off > g.t) continue;
      const def = TOWERS[tw.kind], st = statOf(g, tw), y0 = tw.y - 54;
      const seen = g.enemies.filter((e) => !e.dead && !(def.type === 'bomb' && e.def.fly) && hyp(e.x - tw.x, e.y - tw.y) <= st.range).sort((p, q) => left(p) - left(q));
      if (st.send && g.t >= tw.sendAt) { const e = seen.find((q) => !q.def.boss && q.d > 200 && q.sent < 2); if (e) { tw.sendAt = g.t + st.send; emit(g, 'send', { x: e.x, y: e.y }); if (e.block) { drop(g, e.block); e.block = null; } e.sent++; e.d = Math.max(0, e.d - 520); [e.x, e.y] = posAt(g.map, e.path, e.d, e.off); emit(g, 'send', { x: e.x, y: e.y }); } }
      tw.cd -= dt; if (tw.cd > 0) continue;
      if (!seen.length) { tw.cd = 0; continue; }
      tw.cd = st.cd * (g.rushT > g.t && has(g, 'rush') ? 0.74 : 1); const K = relicK(g, tw); tw.hitAt = g.t; tw.face = seen[0].x < tw.x ? -1 : 1;
      if (def.type === 'bomb') {
        const e = seen[0], T = 0.75, moving = !(e.block && e.block.hp > 0) && e.stun <= 0, [x, y] = moving ? posAt(g.map, e.path, e.d + e.def.spd * (e.slowT > 0 ? 1 - e.slow : 1) * T, e.off) : [e.x, e.y];
        g.shots.push({ kind: 'paper', x: tw.x, y: y0, x0: tw.x, y0, x1: x, y1: y, age: 0, T, dmg: roll(g, st.dmg) * K, rip: has(g, 'rip'), r: st.r, stun: st.stun, core: (g.up.exam || 0) > 3 ? 1.25 : 1 });
      } else for (let k = 0; k < Math.min(st.multi || 1, seen.length); k++) g.shots.push({ kind: tw.kind === 'horn' ? (st.key === 'fire' ? 'bullet' : 'note') : 'eye', x: tw.x, y: y0, e: seen[k], spd: st.key === 'fire' ? 900 : tw.kind === 'horn' ? 460 : 340, tw, dmg: roll(g, st.dmg) * K * (tw.kind === 'horn' && (g.up.horn || 0) > 3 && g.rnd() < 0.1 ? 2 : 1), type: def.type, pierce: st.pierce, mark: st.mark, chill: tw.kind === 'mind' && (g.up.mind || 0) > 3 ? 0.2 : 0 });
    }
  }
  function after(g, s, e) {
    if (s.tw.kind === 'horn' && !s.hop && has(g, 'echo')) { let b = null, bd = 120; for (const q of g.enemies) { const d = hyp(q.x - e.x, q.y - e.y); if (q !== e && !q.dead && d < bd) { bd = d; b = q; } } if (b) more.push({ kind: s.kind, x: e.x, y: e.y - 14, e: b, spd: s.spd, dmg: s.dmg * 0.6, type: s.type, pierce: s.pierce, tw: s.tw, hop: true }); }
    if (s.tw.kind === 'mind' && e.dead && has(g, 'chain')) s.tw.cd = Math.min(s.tw.cd, 0.08);
  }
  let more = [];
  function stepShots(g, dt) {
    more = [];
    for (const s of g.shots) {
      if (s.kind === 'paper') { s.age += dt; const k = Math.min(1, s.age / s.T); s.x = s.x0 + (s.x1 - s.x0) * k; s.y = s.y0 + (s.y1 - s.y0) * k - Math.sin(k * Math.PI) * 110; if (k >= 1) { s.done = true; blast(g, s.x1, s.y1, s.r, s.dmg, 'bomb', { stun: s.stun, core: s.core, rip: s.rip }); } continue; }
      const e = s.e; if (!e.dead && !e.gone) { s.tx = e.x; s.ty = e.y - (e.def.fly ? 34 : 14); }
      const dx = s.tx - s.x, dy = s.ty - s.y, d = hyp(dx, dy), v = s.spd * dt; s.ang = Math.atan2(dy, dx);
      if (d <= v || s.tx == null) { s.done = true; if (!e.dead && !e.gone) { hurt(g, e, s.dmg, s.type, s.pierce); if (s.tw) after(g, s, e); if (s.mark) { e.mark = s.mark; e.markT = 4; } if (s.chill && !(e.slowT > 0 && e.slow > s.chill)) { e.slow = s.chill; e.slowT = 1.6; } } } else { s.x += dx / d * v; s.y += dy / d * v; }
    }
    g.shots = g.shots.filter((s) => !s.done).concat(more);
    for (const q of g.drops) if (g.t >= q.at) { q.done = true; blast(g, q.x, q.y, 62, roll(g, RULE.rain) * (1 + g.wave * 0.07) * g.mod.skill * (g.wave > 15 ? Math.pow(1.03, g.wave - 15) : 1), 'true', { air: true, kind: 'rain', chill: has(g, 'spike') }); }
    g.drops = g.drops.filter((q) => !q.done);
  }
  function step(g, dt) {
    if (g.phase === 'win' || g.phase === 'lose' || g.offer) return;
    g.t += dt; if (g.prep) { g.rainAt = Math.min(g.rainAt, g.t); g.helpAt = Math.min(g.helpAt, g.t); }
    while (g.spawn.length && g.spawn[0].at <= g.t) { const q = g.spawn.shift(); addFoe(g, q.kind, q.path, q.k, q.gold); }
    // 无尽的首领波要清干净才选加成；其他波出完就开始倒数，不能拖着不打
    if (g.phase === 'play' && !g.spawn.length && g.wave < g.total && g.nextAt == null) { if (g.endless && g.wave % 5 === 0) { if (!g.prep && !g.enemies.length && g.lives > 0) { startBreak(g); emit(g, 'offer', {}); return; } } else g.nextAt = g.t + RULE.gap; }
    if (g.nextAt != null && g.t >= g.nextAt) callWave(g);
    stepFoes(g, dt); stepMen(g, dt); stepTowers(g, dt); stepShots(g, dt);
    if (g.lives <= 0) g.phase = 'lose';
    else if (g.wave >= g.total && !g.spawn.length && !g.enemies.length) { g.phase = 'win'; g.stars = g.mode ? 1 : g.lives >= 15 ? 3 : g.lives >= 7 ? 2 : 1; }
  }
  // ---------- 无尽存档：每波开始前存一份，塔、金币、加成都在，场上没有敌人 ----------
  function dump(g) {
    return { v: 2, seed: g.seed, wave: g.wave, gold: g.gold, lives: g.lives, maxLives: g.maxLives, kills: g.kills, early: g.early, time: g.t, relics: g.relics, pact: g.pact, pactN: g.pactN, prep: g.prep, all: g.mod.all, rank: g.rank, open: g.open, up: g.up, seen: g.seen, tw: g.towers.map((t) => t && [t.kind, t.level, t.br, t.spent, t.rx, t.ry]) };
  }
  function load(s) {
    if (!s || s.v !== 2) return null; // 旧规则的存档接不上
    const g = create({ level: 'endless', seed: s.seed, up: s.up }); g.reseed(s.seed + s.wave * 31 + 7);
    Object.assign(g, { wave: s.wave, gold: s.gold, t: s.time, kills: s.kills, early: s.early, seen: s.seen || {}, relics: s.relics.slice(), pact: s.pact.slice(), lastPact: s.pact[0], pactN: s.pactN, prep: s.prep, rank: s.rank, open: s.open.slice(), lives: s.lives, maxLives: s.maxLives }); g.mod.all = s.all; g.modV++;
    s.tw.forEach((q, i) => { if (!q || !g.map.slots[i]) return; const [x, y] = g.map.slots[i], tw = { i, kind: q[0], level: q[1], br: q[2], spent: q[3], rx: q[4], ry: q[5], x, y, cd: 0.4, off: 0, sendAt: 0 }; g.towers[i] = tw; if (tw.kind === 'camp') staff(g, tw); });
    tuneHero(g); g.hero.hp = g.hero.max; g.phase = 'play'; g.nextAt = g.prep ? null : g.t + RULE.gap; return g;
  }
  root.TD = { W, H, D, TOWERS, FOES, RULE, PRICE, getMap, statOf, posAt, nearRoad, create, step, callWave, waveOf, build, buildCost, upgrade, upCost, sell, rally, moveHero, rain, rainCd, help, on, takeRelic, takePact, train, rankCost, move, worth, around, relicK, has, NEAR, dump, load, hurt };
  if (typeof module !== 'undefined') module.exports = root.TD;
})(typeof window !== 'undefined' ? window : globalThis);

// 豆沙塔防：画面、操作、选关、存档。关卡数据和规则在这个文件前面两段
(function () {
'use strict';
const root = document.getElementById('game-td');
if (!root || !window.TD) return;
const T = window.TD, D = T.D, INK = '#1f2747', SAVE = 'td_save_v1';
const BASE = String(window.SITE_BASE || '/').replace(/\/+$/, '') + '/assets/images/card-rogue/';
const pic = window.TD_PIC || ((n) => BASE + (n === 'dousha' ? 'standee/dousha-0' : 'sticker/' + n) + '.webp');
const im = (n) => '<img src="' + pic(n) + '" alt="">';
root.innerHTML = '<div id="td-app"><canvas id="td-cv"></canvas>'
  + '<div class="top"><div class="box"><span class="dot h"></span><span class="t">生命</span><b id="td-lives"></b></div><div class="box"><span class="dot"></span><span class="t">金币</span><b id="td-gold"></b></div><div class="box"><span>波</span><b id="td-wave"></b></div></div>'
  + '<div class="ctl"><button class="box" id="td-mute"><span>声音</span></button><button class="box" id="td-fast"><span>1 倍</span><kbd>F</kbd></button><button class="box" id="td-pause"><span>暂停</span><kbd>P</kbd></button></div>'
  + '<div class="box next" id="td-next"><em id="td-theme"></em><ul id="td-comp"></ul><button id="td-call"></button></div>'
  + '<div class="act"><button class="box" id="td-hero" aria-label="指挥豆沙"><i></i>' + im('dousha') + '<span>豆沙</span><kbd>1</kbd></button>'
  + '<button class="box" id="td-rain" aria-label="竹笋雨"><svg viewBox="0 0 40 40"><g fill="#7ed06a" stroke="#1f2747" stroke-width="2.4" stroke-linejoin="round"><path d="M9 24 6 7l11 12z"/><path d="M20 35 18 16l11 13z"/><path d="M30 20 27 4l9 12z"/></g></svg><span>竹笋雨</span><kbd>2</kbd></button>'
  + '<button class="box" id="td-help" aria-label="应援团">' + im('bear') + '<span>应援团</span><kbd>3</kbd></button><button class="box" id="td-train" aria-label="全队加练"><strong>加练</strong><small></small><span></span><kbd>G</kbd></button></div><button id="td-relics" aria-label="特殊道具" hidden></button>'
  + '<div id="td-ring"></div><div id="td-tip" class="box" hidden></div><div id="td-say" class="box" hidden></div><div id="td-big" hidden></div><div class="veil" id="td-veil"></div></div>';
const $ = (i) => root.querySelector('#td-' + i), app = $('app'), cv = $('cv'), g2 = cv.getContext('2d');
const big$ = (n) => (n < 1e4 ? '' + Math.round(n) : n < 1e8 ? (n / 1e4).toFixed(n < 1e5 ? 1 : 0) + '万' : n < 1e12 ? (n / 1e8).toFixed(1) + '亿' : (n / 1e12).toFixed(1) + '兆');

// ---------- 存档 ----------
let save = { stars: {}, ch: {}, up: {}, best: 0, run: null, told: {} };
try { save = Object.assign(save, JSON.parse(localStorage.getItem(SAVE) || '{}')); } catch (e) { /* 存不了就只在这次有效 */ }
if (save.run && save.run.v !== 2) save.run = null; // 旧规则的无尽存档接不上
const store = () => { try { localStorage.setItem(SAVE, JSON.stringify(save)); localStorage.setItem('td_best', String(total())); } catch (e) { /* 同上 */ } };
const starSum = () => Object.values(save.stars).reduce((a, b) => a + b, 0) + Object.keys(save.ch).length;
// 排行榜只有一个，比完成进度：每颗星 100 分，无尽最远每波 100 分
const total = () => (starSum() + save.best) * 100;
const progress = () => starSum() + ' 颗星' + (save.best ? ' · 无尽 ' + save.best + ' 波' : '');
const spent = () => Object.values(save.up).reduce((a, r) => a + D.UP_COST.slice(0, r).reduce((x, y) => x + y, 0), 0);

let g = T.create({ level: 5, seed: 3 }), active = false, raf = 0, run = false, paused = false, speed = 1, sel = null, pick = null, aim = null, rallyOf = null, hover = null, tall = false, k = 1, ox = 0, oy = 0, bg = null, AW = 1, AH = 1, saidTill = 0, sayQ = [], step = null, stepN = 0, savedAt = -1, waveCache = [];
const IM = {}; for (const n of ['anwan', 'bao', 'bear', 'boba', 'dongaili', 'elite_box', 'elite_naolong', 'elite_subway', 'fishfan', 'haqi', 'haruka', 'limo', 'ludi', 'pandajing', 'shengge', 'slime', 'tony', 'tv', 'xingxi', 'yuka', 'dousha']) { IM[n] = new Image(); IM[n].src = pic(n); }
// 竖屏把地图转成从上往下走，人物照样站直
const P = (x, y) => (tall ? [y, x] : [x, y]), VW = () => (tall ? 720 : 1280), VH = () => (tall ? 1280 : 720);
const toScreen = (x, y) => { const p = P(x, y); return [ox + p[0] * k, oy + p[1] * k]; };
const toWorld = (e) => { const b = cv.getBoundingClientRect(), a = (e.clientX - b.left - ox) / k, c = (e.clientY - b.top - oy) / k; return tall ? [c, a] : [a, c]; };
const nextWave = () => { if (waveCache[0] !== g || waveCache[1] !== g.wave) waveCache = [g, g.wave, T.waveOf(g, g.wave + 1)]; return waveCache[2]; };

// ---------- 声音 ----------
let ac = null, mute = false;
function beep(f, d, type, v) { if (mute || !ac) return; const o = ac.createOscillator(), a = ac.createGain(), t = ac.currentTime; o.type = type || 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(40, f * 0.6), t + d); a.gain.setValueAtTime(v || 0.06, t); a.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(a).connect(ac.destination); o.start(t); o.stop(t + d); }

// ---------- 地图底图 ----------
const LOOK = {
  bamboo: { grass: '#7cbd84', blob: '#8acb90', road: '#ecd3a0', dot: '#d9bb80', prop: ['bamboo', 'stone'] },
  beach: { grass: '#f1dca4', blob: '#f7e8bf', road: '#d8b27a', dot: '#c0985f', prop: ['shade', 'stone'] },
  snow: { grass: '#d6e4f1', blob: '#e8f1f9', road: '#aebfd8', dot: '#94a8c6', prop: ['pine', 'stone'] },
  stage: { grass: '#8468ae', blob: '#9278bb', road: '#f0c3d2', dot: '#d99bb2', prop: ['speaker', 'light'] },
  night: { grass: '#46629a', blob: '#5270a8', road: '#cfc0ea', dot: '#ad9bd3', prop: ['bamboo', 'lamp'] },
};
function resize() {
  AW = app.clientWidth || 1; AH = app.clientHeight || 1; const dpr = Math.min(2, window.devicePixelRatio || 1), L = LOOK[g.map.look];
  tall = AH > AW * 1.05; k = Math.min(AW / VW(), AH / VH()); ox = (AW - VW() * k) / 2; oy = (AH - VH() * k) / 2; app.classList.toggle('slim', AW <= 640); app.classList.toggle('flat', AH <= 480);
  cv.width = AW * dpr; cv.height = AH * dpr; bg = document.createElement('canvas'); bg.width = cv.width; bg.height = cv.height; cv.dpr = dpr;
  const c = bg.getContext('2d'); c.scale(dpr, dpr); c.fillStyle = L.grass; c.fillRect(0, 0, AW, AH); c.translate(ox, oy); c.scale(k, k); paintMap(c, L); closeMenu();
}
function road(c, key, w, col) {
  const q = g.map.paths[key].pts, a = q[0], b = q[1], n = 900 / Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1])), far = [a[0] - (b[0] - a[0]) * n, a[1] - (b[1] - a[1]) * n];
  c.beginPath(); [far, ...q].forEach((p, i) => { const s = P(p[0], p[1]); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); }); c.lineWidth = w; c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
}
function paintMap(c, L) {
  let s = 77; const rnd = () => ((s = s * 16807 % 2147483647) / 2147483647), keys = Object.keys(g.map.paths), E = g.map.door;
  c.fillStyle = L.blob; for (let i = 0; i < 26; i++) { c.beginPath(); c.ellipse(-300 + rnd() * (VW() + 600), -300 + rnd() * (VH() + 600), 60 + rnd() * 90, 26 + rnd() * 30, 0, 0, 7); c.fill(); }
  for (const [w, col] of [[92, INK], [85, '#fff'], [73, L.road]]) for (const q of keys) road(c, q, w, col);
  c.setLineDash([3, 34]); for (const q of keys) road(c, q, 6, L.dot); c.setLineDash([]);
  const spots = []; for (let i = 0; i < 1100 && spots.length < 44; i++) { const x = -90 + rnd() * 1460, y = -90 + rnd() * 900; if (T.nearRoad(g.map, x, y).d < 78 || Object.values(g.map.paths).some((p) => Math.hypot(p.pts[0][0] - x, p.pts[0][1] - y) < 120) || Math.hypot(E[0] - x, E[1] - 40 - y) < 125 || g.map.slots.some((q) => Math.hypot(q[0] - x, q[1] - y) < 78) || spots.some((q) => Math.hypot(q[0] - x, q[1] - y) < 64)) continue; spots.push([x, y, rnd()]); }
  spots.map((q) => [...P(q[0], q[1]), q[2]]).sort((a, b) => a[1] - b[1]).forEach((q) => PROP[L.prop[q[2] < 0.6 ? 0 : 1]](c, q[0], q[1], q[2]));
  const e = P(E[0], E[1]); door(c, e[0] + 4, e[1] + 6);
}
function sticker(c, draw, w) { c.lineJoin = 'round'; c.beginPath(); draw(); c.lineWidth = (w || 3) * 2 + 7; c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = (w || 3) * 2; c.strokeStyle = INK; c.stroke(); c.fill(); }
function bamboo(c, x, y, r) {
  c.fillStyle = 'rgba(31,39,71,.16)'; c.beginPath(); c.ellipse(x, y + 4, 30, 9, 0, 0, 7); c.fill();
  [[-13, 50], [2, 72], [15, 44]].forEach(([dx, h], i) => { c.fillStyle = ['#3f9a6c', '#4bab78', '#368a60'][i]; sticker(c, () => c.roundRect(x + dx - 5, y - h - r * 14, 10, h + r * 14, 4), 1.6); c.fillStyle = '#fff'; c.fillRect(x + dx - 5, y - h * 0.5, 10, 2.5); });
  c.fillStyle = '#4bab78'; [[-20, -60, -2.6], [18, -76, -0.5], [24, -50, 0.1]].forEach(([dx, dy, a]) => { c.save(); c.translate(x + dx * 0.6, y + dy); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(12, -8, 28, 0); c.quadraticCurveTo(12, 8, 0, 0); c.fill(); c.restore(); });
}
function stone(c, x, y, r) { c.fillStyle = '#b9c6d8'; sticker(c, () => { c.ellipse(x, y - 8, 20 + r * 6, 13, 0, 0, 7); }, 1.8); c.fillStyle = '#d6dfeb'; c.beginPath(); c.ellipse(x - 5, y - 12, 9, 4, -0.2, 0, 7); c.fill(); }
function door(c, x, y) {
  c.fillStyle = '#e0485a'; sticker(c, () => c.roundRect(x - 50, y - 98, 92, 104, 16), 3); c.fillStyle = '#2b3566'; c.beginPath(); c.roundRect(x - 38, y - 66, 68, 72, 10); c.fill();
  c.fillStyle = '#fff'; c.font = '900 19px "CR Round","Microsoft YaHei"'; c.textAlign = 'center'; c.fillText('直播间', x - 4, y - 75);
}
const PROP = {
  bamboo, stone,
  pine(c, x, y) { c.fillStyle = 'rgba(31,39,71,.16)'; c.beginPath(); c.ellipse(x, y + 3, 28, 9, 0, 0, 7); c.fill(); c.fillStyle = '#4f8f86'; sticker(c, () => { c.moveTo(x, y - 74); c.lineTo(x + 18, y - 44); c.lineTo(x + 11, y - 44); c.lineTo(x + 28, y); c.lineTo(x - 28, y); c.lineTo(x - 11, y - 44); c.lineTo(x - 18, y - 44); c.closePath(); }, 1.8); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x, y - 74); c.lineTo(x + 13, y - 53); c.lineTo(x + 3, y - 58); c.lineTo(x - 5, y - 51); c.lineTo(x - 12, y - 54); c.closePath(); c.fill(); },
  shade(c, x, y) { c.fillStyle = 'rgba(31,39,71,.16)'; c.beginPath(); c.ellipse(x, y + 3, 32, 9, 0, 0, 7); c.fill(); c.fillStyle = '#fff'; sticker(c, () => c.roundRect(x - 3, y - 50, 6, 52, 3), 1.4); c.fillStyle = '#f0719b'; sticker(c, () => { c.moveTo(x - 38, y - 42); c.quadraticCurveTo(x, y - 92, x + 38, y - 42); c.quadraticCurveTo(x, y - 54, x - 38, y - 42); }, 1.8); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x - 12, y - 47); c.quadraticCurveTo(x - 8, y - 66, x, y - 67); c.quadraticCurveTo(x + 8, y - 66, x + 12, y - 47); c.closePath(); c.fill(); },
  speaker(c, x, y) { c.fillStyle = 'rgba(31,39,71,.2)'; c.beginPath(); c.ellipse(x, y + 3, 28, 9, 0, 0, 7); c.fill(); c.fillStyle = '#3a4272'; sticker(c, () => c.roundRect(x - 20, y - 62, 40, 64, 7), 1.8); [[-18, 11], [-44, 7]].forEach(([d, q]) => { c.fillStyle = '#ffcf3f'; c.beginPath(); c.arc(x, y + d, q, 0, 7); c.fill(); c.fillStyle = INK; c.beginPath(); c.arc(x, y + d, q * 0.45, 0, 7); c.fill(); }); },
  light(c, x, y) { c.fillStyle = 'rgba(255,240,170,.3)'; c.beginPath(); c.moveTo(x, y - 52); c.lineTo(x + 40, y + 8); c.lineTo(x - 40, y + 8); c.closePath(); c.fill(); c.fillStyle = '#ffcf3f'; sticker(c, () => c.arc(x, y - 54, 11, 0, 7), 1.8); },
  lamp(c, x, y) { c.fillStyle = 'rgba(255,220,130,.25)'; c.beginPath(); c.arc(x, y - 44, 42, 0, 7); c.fill(); c.fillStyle = '#fff'; sticker(c, () => c.roundRect(x - 3, y - 34, 6, 36, 3), 1.4); c.fillStyle = '#ff9d5c'; sticker(c, () => c.ellipse(x, y - 46, 15, 17, 0, 0, 7), 1.8); },
};

// ---------- 每帧 ----------
const put = (n, x, feet, h, o) => { const m = IM[n]; if (!m.complete || !m.naturalWidth) return; const w = h * m.naturalWidth / m.naturalHeight; g2.save(); g2.translate(x, feet); if (o && o.flip) g2.scale(-1, 1); if (o && o.rot) g2.rotate(o.rot); if (o && o.a != null) g2.globalAlpha = o.a; g2.drawImage(m, -w / 2, -h, w, h); g2.restore(); };
const shade = (x, y, r) => { g2.fillStyle = 'rgba(31,39,71,.24)'; g2.beginPath(); g2.ellipse(x, y, r, r * 0.34, 0, 0, 7); g2.fill(); };
function bar(x, y, w, v, col) { g2.fillStyle = INK; g2.beginPath(); g2.roundRect(x - w / 2 - 2, y - 2, w + 4, 9, 4); g2.fill(); g2.fillStyle = col; g2.fillRect(x - w / 2, y, w * Math.max(0, v), 5); }
function circle(x, y, r, col, fill) { const p = P(x, y); g2.beginPath(); g2.arc(p[0], p[1], r, 0, 7); if (fill) { g2.fillStyle = fill; g2.fill(); } g2.lineWidth = 6; g2.strokeStyle = '#fff'; g2.stroke(); g2.lineWidth = 3; g2.strokeStyle = col; g2.stroke(); }
function word(t, x, y, size, col, a) { g2.save(); g2.globalAlpha = a == null ? 1 : a; g2.font = '400 ' + size + 'px "CR Num","CR Round","Microsoft YaHei"'; g2.textAlign = 'center'; g2.lineJoin = 'round'; g2.lineWidth = size * 0.3; g2.strokeStyle = INK; g2.strokeText(t, x, y); g2.fillStyle = col; g2.fillText(t, x, y); g2.restore(); }
function shut(i) { const [x, y] = P(...g.map.slots[i]); g2.globalAlpha = 0.55; g2.lineCap = 'round'; [[10, '#1f2747'], [5, '#b8a48c']].forEach(([w, c]) => { g2.lineWidth = w; g2.strokeStyle = c; g2.beginPath(); g2.moveTo(x - 20, y - 10); g2.lineTo(x + 20, y + 8); g2.moveTo(x + 20, y - 10); g2.lineTo(x - 20, y + 8); g2.stroke(); }); g2.globalAlpha = 1; }
function drawSlot(i) {
  if (!g.open[i]) { if (g.endless) shut(i); return; }
  const [x, y] = P(...g.map.slots[i]), on = sel === i || (aim === 'move' && !g.towers[i]) || (step && step.slot === i && !g.towers[i] && Math.floor(performance.now() / 350) % 2); if (g.towers[i]) return;
  g2.fillStyle = on ? '#ffcf3f' : '#dfe7c4'; g2.beginPath(); g2.ellipse(x, y, 37, 21, 0, 0, 7); g2.lineWidth = 11; g2.strokeStyle = '#fff'; g2.stroke(); g2.lineWidth = 5; g2.strokeStyle = INK; g2.stroke(); g2.fill();
  g2.strokeStyle = INK; g2.lineWidth = 5; g2.lineCap = 'round'; g2.beginPath(); g2.moveTo(x - 9, y); g2.lineTo(x + 9, y); g2.moveTo(x, y - 7); g2.lineTo(x, y + 7); g2.stroke();
}
function drawTower(tw) {
  const [x, y] = P(tw.x, tw.y), def = T.TOWERS[tw.kind], st = T.statOf(g, tw), kick = tw.hitAt ? Math.max(0, 1 - (g.t - tw.hitAt) / 0.22) : 0, sealed = tw.off > g.t;
  shade(x, y + 13, 46); g2.fillStyle = def.color; sticker(g2, () => { g2.moveTo(x - 38, y - 8); g2.lineTo(x - 33, y + 14); g2.quadraticCurveTo(x, y + 27, x + 33, y + 14); g2.lineTo(x + 38, y - 8); g2.closePath(); }, 2.6);
  g2.fillStyle = '#fff3cf'; g2.beginPath(); g2.ellipse(x, y - 8, 38, 13, 0, 0, 7); g2.fill(); g2.lineWidth = 3; g2.strokeStyle = INK; g2.stroke();
  const two = tw.br != null && st.img !== def.img, flip = tw.face === -1;
  if (two) put(st.img, x + 20, y - 2, 66, { flip });
  put(def.img, x - (two ? 13 : 0), y - kick * 5, tw.br != null ? 84 : 72 + tw.level * 5, { flip });
  const n = tw.br != null ? 4 : tw.level + 1; for (let i = 0; i < n; i++) { g2.fillStyle = n === 4 ? '#ffcf3f' : '#fff'; g2.beginPath(); g2.arc(x + (i - (n - 1) / 2) * 13, y + 11, 4.5, 0, 7); g2.fill(); g2.lineWidth = 2; g2.strokeStyle = INK; g2.stroke(); }
  if (sealed) { g2.strokeStyle = '#7ed06a'; g2.lineWidth = 6; for (let i = -1; i < 2; i++) { g2.beginPath(); g2.moveTo(x + i * 20, y - 80); g2.lineTo(x + i * 20, y + 8); g2.stroke(); } word('被没收', x, y - 86, 17, '#ffcf3f'); }
}
function drawFoe(e) {
  const [x, y] = P(e.x, e.y), s = e.def.size, lift = e.def.fly ? 34 + Math.sin(g.t * 3 + e.id) * 4 : 0, ph = g.t * e.def.spd * 0.13 + e.id, held = e.block || e.stun > 0, hit = e.hitT && g.t - e.hitT < 0.16 ? 6 : 0;
  shade(x, y, s * 0.42); if (e.hasteT && g.t - e.hasteT < 0.2) { g2.strokeStyle = '#ffcf3f'; g2.lineWidth = 3; g2.beginPath(); g2.ellipse(x, y, s * 0.5, s * 0.18, 0, 0, 7); g2.stroke(); }
  put(e.def.img || e.kind, x + hit * (e.face || 1), y + 4 - lift - (held ? 0 : Math.abs(Math.sin(ph)) * 4), s * (e.def.boss ? 1 : 1.12), { rot: held ? 0 : Math.sin(ph) * 0.06, flip: !tall && e.face === 1 && ['fishfan', 'elite_box'].includes(e.def.img || e.kind) });
  const top = y - s * (e.def.boss ? 1.02 : 1.12) - lift - 8; if (e.hp < e.max || e.def.boss) bar(x, top, e.def.boss ? 120 : 34, e.hp / e.max, '#ff5f6d');
  if (e.def.armor && !e.def.boss) { g2.fillStyle = '#c3cfe9'; sticker(g2, () => { g2.moveTo(x - 27, top); g2.lineTo(x - 19, top); g2.lineTo(x - 20, top + 9); g2.lineTo(x - 23, top + 12); g2.lineTo(x - 26, top + 9); g2.closePath(); }, 1); }
  if (e.shield > 0) { g2.strokeStyle = '#ffd9f0'; g2.lineWidth = 6; g2.fillStyle = 'rgba(240,113,155,.2)'; g2.beginPath(); g2.ellipse(x, y - s * 0.45 - lift, s * 0.62, s * 0.62, 0, 0, 7); g2.fill(); g2.stroke(); bar(x, top - 12, 120, e.shield / (e.max * 0.09), '#f0a0cc'); }
  if (e.slowT > 0) { g2.strokeStyle = '#6ec6ff'; g2.lineWidth = 3; g2.beginPath(); g2.ellipse(x, y, s * 0.46, s * 0.17, 0, 0, 7); g2.stroke(); }
  if (e.markT > 0) word('读', x + s * 0.45, top + 12, 16, '#d3bcff'); if (e.stun > 0) word('晕', x, top - 4, 16, '#ffcf3f');
}
function drawMan(m) {
  if (m.hp <= 0) return; const [x, y] = P(m.x, m.y), h = m.hero ? 74 : 32, hit = m.hitAt && g.t - m.hitAt < 0.14 ? 5 : 0, bob = m.moving ? Math.abs(Math.sin(g.t * 11 + m.id)) * 4 : 0;
  shade(x, y, m.hero ? 22 : 17); if (m.hero) { g2.strokeStyle = aim === 'hero' ? '#ffcf3f' : '#7fe3f2'; g2.lineWidth = 4; g2.beginPath(); g2.ellipse(x, y, 27, 10, 0, 0, 7); g2.stroke(); }
  put(m.img, x + hit * (m.face || 1), y + 3 - bob, h, { flip: m.hero ? m.face === -1 : (m.face || -1) === 1, a: m.until && m.until - g.t < 2 && Math.floor(g.t * 8) % 2 ? 0.4 : 1 });
  if (m.bub > 0) { g2.strokeStyle = '#e2c4ff'; g2.lineWidth = 3; g2.fillStyle = 'rgba(199,146,234,.22)'; g2.beginPath(); g2.arc(x, y - 13, 24, 0, 7); g2.fill(); g2.stroke(); }
  if (m.hp < m.max) bar(x, y - h - 8, m.hero ? 44 : 28, m.hp / m.max, '#52c078');
}
function drawShot(s) {
  const [x, y] = P(s.x, s.y); g2.save(); g2.translate(x, y); const a = tall ? Math.PI / 2 - (s.ang || 0) : s.ang || 0;
  if (s.kind === 'paper') { g2.rotate(s.age * 9); g2.fillStyle = '#fff'; g2.fillRect(-10, -12, 20, 24); g2.lineWidth = 3; g2.strokeStyle = INK; g2.strokeRect(-10, -12, 20, 24); g2.fillStyle = '#e0485a'; g2.fillRect(-6, -6, 12, 3); g2.fillRect(-6, 1, 8, 3); }
  else if (s.kind === 'eye') { g2.fillStyle = '#a78bea'; g2.lineWidth = 3; g2.strokeStyle = '#fff'; g2.beginPath(); g2.arc(0, 0, 10, 0, 7); g2.fill(); g2.stroke(); g2.fillStyle = INK; g2.beginPath(); g2.arc(0, 0, 4, 0, 7); g2.fill(); }
  else if (s.kind === 'note') { g2.rotate(a); g2.lineCap = 'round'; [[8, INK], [4.5, '#ffcf3f']].forEach(([w, c]) => { g2.lineWidth = w; g2.strokeStyle = c; [6, 13].forEach((r) => { g2.beginPath(); g2.arc(-8, 0, r, -0.8, 0.8); g2.stroke(); }); }); }
  else { g2.rotate(a); g2.fillStyle = s.kind === 'bullet' ? '#ffcf3f' : '#7ed06a'; g2.lineWidth = 3; g2.strokeStyle = INK; g2.beginPath(); g2.moveTo(12, 0); g2.lineTo(-7, -5); g2.lineTo(-7, 5); g2.closePath(); g2.stroke(); g2.fill(); }
  g2.restore();
}
function drawFx(f) {
  const a = g.t - f.t, p = f.x == null ? null : P(f.x, f.y);
  if (f.type === 'num' && a < 0.55) word(big$(f.v), p[0] + (f.v % 5) * 4 - 8, p[1] - 46 - a * 34, f.v > 60 ? 21 : 15, f.weak ? '#b9c3da' : '#fff', 1 - a / 0.55);
  if (f.type === 'die' && a < 0.8) { if (f.gold) word('+' + big$(f.gold), p[0], p[1] - 24 - a * 34, 18, '#ffcf3f', 1 - a / 0.8); put(T.FOES[f.kind].img || f.kind, p[0], p[1] - a * 20, 46 * (1 - a), { a: 1 - a / 0.8, rot: a * 3 }); }
  if (f.type === 'boom' && a < 0.35) { const r = f.r * (0.5 + a * 1.5); g2.globalAlpha = 1 - a / 0.35; g2.fillStyle = f.kind === 'rain' ? '#b8f0a0' : '#ffb3c8'; g2.beginPath(); g2.arc(p[0], p[1], Math.min(f.r, r), 0, 7); g2.fill(); g2.lineWidth = 5; g2.strokeStyle = '#fff'; g2.stroke(); g2.globalAlpha = 1; }
  if ((f.type === 'build' || f.type === 'send') && a < 0.4) { g2.globalAlpha = 1 - a / 0.4; g2.lineWidth = 6; g2.strokeStyle = f.type === 'send' ? '#6ec6ff' : '#fff'; g2.beginPath(); g2.arc(p[0], p[1] - 10, 20 + a * 110, 0, 7); g2.stroke(); g2.globalAlpha = 1; }
  if (f.type === 'leak' && a < 1.2) word('生命 -' + f.v, p[0] - 40, p[1] - 90 - a * 30, 24, '#ff8a94', 1 - a / 1.2);
  if (f.type === 'seal' && a < 0.4) { const q = P(f.fx, f.fy); g2.lineWidth = 7; g2.strokeStyle = '#7ed06a'; g2.beginPath(); g2.moveTo(q[0], q[1] - 60); g2.lineTo(p[0], p[1] - 40); g2.stroke(); }
}
function drawCast(f) { const a = g.t - f.t; if (f.type === 'cast' && a < 1.1) { const p = P(f.x, f.y); word(f.t2, p[0], p[1] - 150 - a * 20, 24, '#ff9aa3', 1 - a / 1.1); } }
function draw() {
  const d = cv.dpr; g2.setTransform(1, 0, 0, 1, 0, 0); g2.drawImage(bg, 0, 0); g2.setTransform(d * k, 0, 0, d * k, ox * d, oy * d);
  if (run && !g.spawn.length && g.wave < g.total && !g.offer) for (const key of new Set(nextWave().list.map((q) => q[4]))) {
    const n = Math.sin(performance.now() / 200) * 5, q = T.posAt(g.map, key, 112 + n, 0), q2 = T.posAt(g.map, key, 128 + n, 0), a = P(...q), b = P(...q2); g2.save(); g2.translate(a[0], a[1]); g2.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    g2.fillStyle = '#e0485a'; sticker(g2, () => { g2.moveTo(22, 0); g2.lineTo(-10, -18); g2.lineTo(-10, 18); g2.closePath(); }, 2.4); g2.restore();
  }
  g.map.slots.forEach((_, i) => drawSlot(i));
  if (sel != null) { const tw = g.towers[sel], [x, y] = g.map.slots[sel], kd = tw ? tw.kind : pick; if (kd) { const st = tw ? T.statOf(g, tw) : T.TOWERS[kd].lv[0]; if (g.relics.some((q) => q === 'combo' || q === 'lonely')) { const p = P(x, y); g2.setLineDash([10, 10]); g2.lineWidth = 3; g2.strokeStyle = '#fff'; g2.beginPath(); g2.arc(p[0], p[1], T.NEAR, 0, 7); g2.stroke(); g2.setLineDash([]); } circle(x, y, st.range || T.TOWERS.camp.rally, T.TOWERS[kd].color, 'rgba(255,255,255,.16)'); if (tw && tw.br == null && pick != null && +pick >= 0) { const n = tw.level < 2 ? T.TOWERS[kd].lv[tw.level + 1] : T.TOWERS[kd].br[+pick]; if (n.range > st.range) circle(x, y, n.range, '#52c078'); } if (tw && tw.kind === 'camp') { const q = P(tw.rx, tw.ry); g2.fillStyle = '#ffcf3f'; sticker(g2, () => { g2.moveTo(q[0], q[1]); g2.lineTo(q[0], q[1] - 34); g2.lineTo(q[0] + 24, q[1] - 26); g2.lineTo(q[0], q[1] - 17); }, 2); } } }
  const all = [...g.towers.filter(Boolean).map((t) => [P(t.x, t.y)[1], drawTower, t]), ...g.enemies.map((e) => [P(e.x, e.y)[1] + (e.def.fly ? 30 : 0), drawFoe, e]), ...g.men.map((m) => [P(m.x, m.y)[1], drawMan, m])].sort((a, b) => a[0] - b[0]);
  all.forEach((q) => q[1](q[2])); g.shots.forEach(drawShot);
  for (const q of g.drops) { const p = P(q.x, q.y), h = Math.max(0, q.at - g.t) * 900; g2.fillStyle = '#7ed06a'; sticker(g2, () => { g2.moveTo(p[0], p[1] - h); g2.lineTo(p[0] - 9, p[1] - h - 34); g2.lineTo(p[0] + 9, p[1] - h - 34); g2.closePath(); }, 2); }
  g.fx.forEach(drawFx); g.fx.forEach(drawCast);
  if (step && step.slot != null && !g.towers[step.slot]) { const p = P(...g.map.slots[step.slot]), n = Math.abs(Math.sin(performance.now() / 260)) * 12; g2.fillStyle = '#ffcf3f'; sticker(g2, () => { g2.moveTo(p[0], p[1] - 30 - n); g2.lineTo(p[0] - 17, p[1] - 58 - n); g2.lineTo(p[0] - 6, p[1] - 58 - n); g2.lineTo(p[0] - 6, p[1] - 82 - n); g2.lineTo(p[0] + 6, p[1] - 82 - n); g2.lineTo(p[0] + 6, p[1] - 58 - n); g2.lineTo(p[0] + 17, p[1] - 58 - n); g2.closePath(); }, 2.4); }
  if (hover && (aim === 'rain' || aim === 'help')) circle(hover[0], hover[1], aim === 'rain' ? 85 : 40, aim === 'help' && T.nearRoad(g.map, ...hover).d > 150 ? '#e0485a' : '#52c078', 'rgba(255,255,255,.25)');
  if (g.hero && g.hero.walk) { const p = P(g.hero.gx, g.hero.gy); g2.strokeStyle = '#7fe3f2'; g2.lineWidth = 4; g2.beginPath(); g2.ellipse(p[0], p[1], 14, 6, 0, 0, 7); g2.stroke(); }
}

// ---------- 建塔菜单 ----------
function closeMenu() { $('tip').classList.remove('up'); sel = null; pick = null; $('ring').innerHTML = ''; if (!aim) $('tip').hidden = true; }
function tip(html) { $('tip').innerHTML = html; $('tip').hidden = false; }
const num = (v) => (v < 1000 ? '' + Math.round(v) : big$(v));
const dps = (st) => (st.cd ? '伤害 ' + st.dmg.map(num).join('～') + '，每 ' + (+st.cd).toFixed(2).replace(/0$/, '') + ' 秒一次' : '山猪生命 ' + num(st.hp) + '，伤害 ' + st.dmg.map(num).join('～'));
const after = (tw, o) => T.statOf(g, Object.assign({}, tw, o, { key: '' }));
function options() {
  const tw = g.towers[sel];
  if (!tw) return g.kinds.map((id) => { const d = T.TOWERS[id]; return { id, img: d.img, cost: T.buildCost(g, id), html: '<strong>' + d.name + '　' + d.who + '</strong><p>' + d.role + '</p><p>' + dps(after({ kind: id, level: 0, br: null }, {})) + '</p>', run: () => T.build(g, sel, id) }; });
  const d = T.TOWERS[tw.kind], out = [], c = T.upCost(g, tw, 0);
  if (tw.level < 2 && c != null) out.push({ id: '0', word: '升级', cost: c, html: '<strong>' + d.name + ' ' + (tw.level + 2) + ' 级</strong><p>' + dps(after(tw, { level: tw.level + 1 })) + '</p>', run: () => T.upgrade(g, sel) });
  else if (c != null) d.br.forEach((b, i) => out.push({ id: '' + i, img: b.img, cost: T.upCost(g, tw, i), html: '<strong>' + b.name + (b.who ? '　' + d.who + ' × ' + b.who : '') + '</strong><p>' + b.desc + '</p><p>' + dps(after(tw, { br: i })) + '</p>', run: () => T.upgrade(g, sel, i) }));
  if (tw.kind === 'camp') out.push({ id: 'rally', word: '集结', html: '', run: () => { const i = sel; closeMenu(); setAim('rally', i); return true; }, free: true });
  if (g.prep) out.push({ id: 'move', word: '搬走', html: '', run: () => { const i = sel; closeMenu(); setAim('move', i); return true; }, free: true });
  out.push({ id: 'sell', word: '卖掉', cost: '+' + num(T.worth(g, tw)), html: '<strong>卖掉这座塔</strong><p>' + (g.prep ? '整备时全额退' : '退回六成金币') + '</p>', run: () => T.sell(g, sel), sell: true });
  return out;
}
function openMenu(i) {
  setAim(null); sel = i; pick = null; const tw = g.towers[i], d = tw && T.TOWERS[tw.kind], st = tw && T.statOf(g, tw);
  if (tw) tip('<strong>' + (st.name || d.name + ' ' + (tw.level + 1) + ' 级') + '</strong><p>' + (st.desc || d.role) + '</p><p>' + dps(st) + '</p>' + (T.relicK(g, tw) > 1.005 ? '<p>道具加成：伤害 ×' + T.relicK(g, tw).toFixed(2) + '</p>' : '')); else tip('<strong>选一座塔</strong><p>先点一下看说明，再点一下建造</p>'); ring();
}
function ring() {
  const ops = options(), [sx, sy] = toScreen(...g.map.slots[sel]), R = AW <= 640 || AH <= 480 ? 64 : 80, m = R + 40, box = $('ring'); $('tip').classList.toggle('up', sy > AH * 0.62); box.style.left = Math.max(m, Math.min(AW - m, sx)) + 'px'; box.style.top = Math.max(m + 6, Math.min(AH - m, sy - 14)) + 'px'; box.innerHTML = '';
  const tw = g.towers[sel], ang = !tw ? { 1: [-90], 2: [-150, -30], 3: [-150, -30, 90], 4: [-135, -45, 135, 45] }[ops.length] : ops.map((o, i) => (o.sell ? 90 : o.id === 'rally' ? 0 : o.id === 'move' ? 180 : ops.filter((q) => !q.sell && q.id !== 'rally' && q.id !== 'move').length === 1 ? -90 : [-140, -40][i]));
  ops.forEach((o, i) => {
    const b = document.createElement('button'); b.className = 'box' + (step && step.kind === o.id ? ' want' : ''); b.dataset.op = o.id; b.dataset.cost = o.sell || o.free ? 0 : o.cost; b.style.left = Math.cos(ang[i] * Math.PI / 180) * R + 'px'; b.style.top = Math.sin(ang[i] * Math.PI / 180) * R + 'px';
    b.innerHTML = (o.img ? '<span class="face">' + im(o.img) + '</span>' : '<span class="word">' + o.word + '</span>') + (o.cost != null ? '<b>' + (typeof o.cost === 'number' ? num(o.cost) : o.cost) + '</b>' : ''); b.setAttribute('aria-label', o.word || (T.TOWERS[o.id] || {}).name || '分支');
    const look = () => { pick = o.id; if (o.html) tip(o.html + (+b.dataset.cost > g.gold ? '<p><em>金币不够</em></p>' : '')); box.querySelectorAll('button').forEach((q) => q.classList.toggle('pick', q === b)); };
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && matchMedia('(hover:hover)').matches) look(); });
    b.addEventListener('click', () => {
      if (pick !== o.id && !o.free) return look();
      if (!o.run()) { look(); return beep(140, 0.12, 'square', 0.03); }
      beep(o.sell ? 330 : 520, 0.14); if (!o.free) closeMenu();
    });
    box.append(b);
  }); afford();
}
function afford() { $('ring').querySelectorAll('button').forEach((b) => b.classList.toggle('no', +b.dataset.cost > g.gold)); }

// ---------- 点地图 ----------
function setAim(a, i) {
  if (a && a !== 'rally' && a !== 'move') closeMenu(); aim = a; rallyOf = i;
  if (a) tip({ hero: '<strong>点地图，豆沙就走过去</strong><p>可以连着点，点塔照常开菜单。右键、Esc 或再点头像取消</p>', rain: '<strong>点一个地方下竹笋雨</strong><p>砸中一片，飞的也能打</p>', help: '<strong>点路面叫来 Kimo熊</strong><p>帮你堵路 ' + T.RULE.helpLife + ' 秒</p>', move: '<strong>点一个空位</strong><p>整备时搬家不花钱</p>', rally: '<strong>点附近的路面</strong><p>山猪会去那里堵路</p>' }[a]); else if (sel == null) $('tip').hidden = true;
  for (const b of ['hero', 'rain', 'help']) $(b).classList.toggle('on', aim === b);
}
const playing = () => run && !paused && !g.offer && g.phase !== 'win' && g.phase !== 'lose';
cv.addEventListener('pointermove', (e) => { hover = toWorld(e); });
cv.addEventListener('contextmenu', (e) => { e.preventDefault(); closeMenu(); setAim(null); });
cv.addEventListener('click', (e) => {
  if (!playing()) return; const [x, y] = toWorld(e), r = cv.getBoundingClientRect(); hover = [x, y];
  const near = (q, py) => { const s = toScreen(...q); return Math.hypot(s[0] - e.clientX + r.left, s[1] + py * k - e.clientY + r.top); };
  let bi = -1, bd = Math.max(26, 46 * k); g.map.slots.forEach((q, i) => { if (!g.open[i]) return; const d = Math.min(near(q, 0), g.towers[i] ? near(q, -42) : 999); if (d < bd) { bd = d; bi = i; } });
  // 点歪了不退出：豆沙一直选中，可以接着点；技能和集结点没放成就继续等着点
  if (aim === 'hero') { if (bi >= 0) return openMenu(bi); if (T.moveHero(g, x, y)) beep(440, 0.1); return; }
  if (aim === 'move') { if (bi >= 0 && T.move(g, rallyOf, bi)) { beep(520, 0.12); setAim(null); } else { beep(140, 0.12, 'square', 0.03); tip('<strong>要点一个空的塔位，再点一次</strong><p>右键或 Esc 取消</p>'); } return; }
  if (aim) {
    let why = '';
    if (aim === 'rain' && !g.enemies.some((q) => Math.hypot(q.x - x, q.y - y) < 210)) why = '这附近没有粉丝';
    else if (aim === 'rain') T.rain(g, x, y);
    else { const q = T.nearRoad(g.map, x, y), ok = q.d < 150 && (aim === 'help' ? T.help(g, q.x, q.y) : T.rally(g, rallyOf, q.x, q.y)); if (!ok) why = q.d >= 150 ? '离路太远了' : '超出山猪营的范围了'; }
    if (why) { beep(140, 0.12, 'square', 0.03); return tip('<strong>' + why + '，再点一次</strong><p>右键、Esc 或再点一下按钮取消</p>'); }
    beep(440, 0.1); return setAim(null);
  }
  if (g.hero && g.hero.hp > 0 && near([g.hero.x, g.hero.y], -34) < Math.max(22, 32 * k) && bi < 0) return setAim('hero');
  if (bi >= 0) { if (sel === bi) closeMenu(); else openMenu(bi); } else closeMenu();
});
for (const b of ['hero', 'rain', 'help']) $(b).onclick = () => { if (!playing()) return; if (aim === b) return setAim(null); if (b === 'hero' ? g.hero.hp <= 0 : g.t < g[b + 'At']) return beep(140, 0.12, 'square', 0.03); if (b !== 'hero' && T.on(g, 'noskill')) return tip('<strong>这几波技能停用</strong><p>是你选的难题</p>'); setAim(b); };
$('train').onclick = () => { if (playing()) T.train(g) ? beep(660, 0.16) : beep(140, 0.12, 'square', 0.03); };
$('relics').onclick = () => { if (playing()) setPaused(true); };
$('call').onclick = () => { if (playing() && T.callWave(g)) beep(620, 0.25, 'sawtooth', 0.04); };
$('fast').onclick = () => { speed = speed % 3 + 1; $('fast').firstChild.textContent = speed + ' 倍'; $('fast').classList.toggle('on', speed > 1); };
$('pause').onclick = () => { if (!run || g.offer) return; setPaused(!paused); };
$('mute').onclick = () => { mute = !mute; $('mute').firstChild.textContent = mute ? '静音' : '声音'; };
function setPaused(on) { paused = on; $('pause').firstChild.textContent = on ? '继续' : '暂停'; $('pause').classList.toggle('on', on); if (on) pausePage(); else $('veil').hidden = true; }
const lbOpen = () => { const L = window.LidoushaLeaderboard; return !!(L && typeof L.hasOverlay === 'function' && L.hasOverlay()); };
window.addEventListener('keydown', (e) => {
  if (!active || e.ctrlKey || e.metaKey || e.altKey || lbOpen() || (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
  if (e.code === 'Escape') { if (aim || sel != null) { e.stopImmediatePropagation(); e.preventDefault(); closeMenu(); setAim(null); } else if (!window.__gameModal && run && !g.offer) $('pause').click(); return; } // 网站里没选中东西时，Esc 照常关掉弹窗
  if (run && g.offer) { const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code); if (i >= 0 && !e.repeat) { const b = $('veil').querySelectorAll('.boon')[i]; if (b) b.click(); } return; }
  const m = { Digit1: 'hero', Digit2: 'rain', Digit3: 'help', KeyN: 'call', KeyG: 'train', KeyP: 'pause', KeyF: 'fast' }[e.code];
  if (m && !e.repeat && run && aim !== m && (!paused || m === 'pause') && !$(m).hidden) { e.preventDefault(); $(m).click(); }
}, true);
document.addEventListener('visibilitychange', () => { if (document.hidden && active && run && !paused && !g.offer) setPaused(true); });

// ---------- 页面 ----------
const star = (on) => '<svg class="st" viewBox="0 0 40 38"><path d="M20 3l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" fill="' + (on ? '#ffcf3f' : '#dfe5f0') + '" stroke="#1f2747" stroke-width="3" stroke-linejoin="round"/></svg>';
const stars = (n, of) => Array.from({ length: of }, (_, i) => star(i < n)).join('');
function page(html, cls) { closeMenu(); setAim(null); const v = $('veil'); v.innerHTML = '<div class="box sheet ' + (cls || '') + '">' + html + '</div>'; v.hidden = false; v.scrollTop = 0; return v; }
const on = (v, q, fn) => v.querySelectorAll(q).forEach((b) => b.addEventListener('click', () => { beep(520, 0.08); fn(b); }));
const faceOf = (l) => (l.teach ? T.TOWERS[l.teach].img : T.FOES[l.boss[l.boss.length - 1]].img);
function home() {
  run = false; paused = false; hudShow(false); $('say').hidden = true; $('big').hidden = true;
  const next = (D.LEVELS.find((l) => !save.stars[l.id]) || {}).id, free = starSum() - spent();
  const cell = (l) => '<button class="lv' + (l.id === next ? ' now' : '') + '" data-lv="' + l.id + '"><span class="face">' + im(faceOf(l)) + '</span><b>' + l.id + '</b><strong>' + l.name + '</strong><span class="row">' + stars(save.stars[l.id] || 0, 3) + (l.teach ? '' : '<i class="' + (save.ch[l.id + 'hero'] ? 'got' : '') + '">命</i><i class="' + (save.ch[l.id + 'limit'] ? 'got' : '') + '">限</i>') + '</span></button>';
  const v = page('<div class="bar"><h1>豆沙塔防</h1><span class="acts">' + (window.LidoushaLeaderboard ? '<button class="go small alt" data-go="lb"' + (total() ? '' : ' disabled') + '>上榜 <b>' + total() + '</b></button>' : '<em>总分 <b class="n">' + total() + '</b></em>') + '<button class="go small" data-go="up">升级 <b>' + free + '</b>' + star(true) + '</button></span></div>'
    + '<div class="end"><div><strong>无尽直播</strong><span>' + (save.best ? '最远第 ' + save.best + ' 波' : '每 5 波换道具、选难题、重新排阵') + '</span></div>' + (save.run ? '<button class="go small" data-go="resume">继续第 ' + (save.run.wave + 1) + ' 波</button><button class="go small alt" data-go="endless">重新开始</button>' : '<button class="go small" data-go="endless">开始</button>') + '</div>'
    + '<h3>新手关</h3><div class="grid">' + D.LEVELS.filter((l) => l.teach).map(cell).join('') + '</div><h3>正式关</h3><div class="grid">' + D.LEVELS.filter((l) => !l.teach).map(cell).join('') + '</div>', 'home');
  on(v, '[data-lv]', (b) => { const l = D.LEVELS[+b.dataset.lv - 1]; l.teach ? begin({ level: l.id }) : detail(l); }); on(v, '[data-go=up]', upPage); on(v, '[data-go=lb]', submit); on(v, '[data-go=resume]', () => begin({ load: save.run }));
  let sure = !save.run; on(v, '[data-go=endless]', (b) => { if (!sure) { sure = true; b.textContent = '丢掉存档重来？'; return; } begin({ level: 'endless' }); });
}
function submit() {
  try { window.LidoushaLeaderboard.showResult({ game: 'td', icon: '🏰', heading: '守住直播间的进度', badge: progress(), score: total(), stats: [{ label: '总分', value: total() }, { label: '星星', value: starSum() + ' / 52' }, { label: '通过关卡', value: Object.keys(save.stars).length + ' / 12' }, { label: '无尽最远', value: save.best ? '第 ' + save.best + ' 波' : '还没打' }], restartText: '接着玩', extra: { label: progress() }, onRestart: home }); } catch (e) { /* 排行榜没加载好就不提交 */ }
}
// 结算页共用：总分涨了就写出来，并给上榜按钮
const scoreLine = (was) => '<p>总分 <b class="n">' + total() + '</b>' + (total() > was ? '，这局涨了 ' + (total() - was) : '，这局没有涨') + '</p>';
const lbBtn = () => (window.LidoushaLeaderboard && total() ? '<button class="go small alt" data-go="lb">提交上榜</button>' : '');
function detail(l) {
  const boss = l.boss.map((b) => T.FOES[b]), lim = D.LIMIT[l.id].map((q) => T.TOWERS[q].who).join('、');
  const v = page('<h2>第 ' + l.id + ' 关　' + l.name + '</h2><p>' + l.n + ' 波</p><ul class="cols foe one">' + boss.map((b) => '<li>' + im(b.img) + '<div><strong>' + b.name + '</strong><br><span>' + b.tip + '</span></div></li>').join('') + '</ul>'
    + '<div class="modes"><button data-m=""><strong>普通</strong><span>剩的命越多，星越多</span><span class="row">' + stars(save.stars[l.id] || 0, 3) + '</span></button>'
    + Object.entries(D.MODES).map(([id, m]) => '<button data-m="' + id + '"><strong>' + m.name + '</strong><span>' + (id === 'limit' ? '只能用' + lim + '，开局金币更多' : m.desc) + '</span><span class="row">' + stars(save.ch[l.id + id] ? 1 : 0, 1) + '</span></button>').join('') + '</div><button class="go small alt" data-go="home">返回</button>');
  on(v, '[data-m]', (b) => begin({ level: l.id, mode: b.dataset.m })); on(v, '[data-go=home]', home);
}
function upPage() {
  const free = starSum() - spent();
  const v = page('<div class="bar"><h2>升级</h2><p>还有 <b class="n">' + free + '</b> 颗星可以用</p></div><div class="ups">' + Object.entries(D.UPS).map(([id, u]) => { const r = save.up[id] || 0; return '<div><span class="face">' + im(u.img) + '</span><div><strong>' + u.name + '</strong><ol>' + u.ranks.map((t, i) => '<li class="' + (i < r ? 'got' : i === r ? 'soon' : '') + '">' + t + '</li>').join('') + '</ol></div>' + (r < 4 ? '<button class="go small" data-up="' + id + '"' + (D.UP_COST[r] > free ? ' disabled' : '') + '>' + D.UP_COST[r] + star(true) + '</button>' : '<em>已满</em>') + '</div>'; }).join('') + '</div><div class="two"><button class="go small" data-go="home">返回</button><button class="go small alt" data-go="reset">全部退回</button></div>');
  on(v, '[data-up]', (b) => { const id = b.dataset.up, r = save.up[id] || 0; if (starSum() - spent() >= D.UP_COST[r]) { save.up[id] = r + 1; store(); const y = v.scrollTop; upPage(); v.scrollTop = y; } }); on(v, '[data-go=home]', home); on(v, '[data-go=reset]', () => { save.up = {}; store(); upPage(); });
}
const HOW = '<li><strong>建塔</strong><span>点草地上的加号，选一座塔</span></li><li><strong>升级</strong><span>点已有的塔，升到三级后二选一</span></li>'
  + '<li class="mouse"><strong><kbd>1</kbd> 豆沙</strong><span>选中后点地图，她就走过去挡人</span></li><li class="mouse"><strong><kbd>2</kbd> 竹笋雨</strong><span>砸一片，飞的也能打</span></li><li class="mouse"><strong><kbd>3</kbd> 应援团</strong><span>叫 Kimo熊 堵路</span></li><li class="mouse"><strong><kbd>N</kbd> 下一波</strong><span>提前叫能多拿金币</span></li><li class="mouse"><strong><kbd>G</kbd> 加练</strong><span>无尽里全队一起变强</span></li><li class="mouse"><strong><kbd>F</kbd> 倍速</strong><span>1、2、3 倍切换</span></li><li class="mouse"><strong><kbd>P</kbd> 暂停</strong><span>右键或 Esc 取消选中</span></li>'
  + '<li class="touch"><strong>豆沙</strong><span>点左下角头像，再点地图指挥她</span></li><li class="touch"><strong>竹笋雨</strong><span>砸一片，飞的也能打</span></li><li class="touch"><strong>应援团</strong><span>叫 Kimo熊 堵路</span></li><li class="touch"><strong>下一波</strong><span>提前叫能多拿金币</span></li>';
const list = (a) => '<ul class="cols foe">' + a.map((q) => '<li>' + im(q.img) + '<div><strong>' + q.name + '</strong><br><span>' + q.desc + '</span></div></li>').join('') + '</ul>';
function pausePage() {
  const met = Object.keys(T.FOES).filter((q) => g.seen[q]), bo = g.relics;
  const v = page('<h2>暂停中</h2><p>' + (g.endless ? '无尽直播' : '第 ' + g.lv.id + ' 关') + '，第 ' + g.wave + ' 波，剩 ' + g.lives + ' 点生命</p><div class="two"><button class="go small" data-go="on">继续</button><button class="go small alt" data-go="again">重来</button><button class="go small alt" data-go="home">选关</button></div>' + (g.endless ? '<p>每波结束自动存档，回选关页也能接着打</p>' : '')
    + (g.pact.length ? '<h3>这 5 波的难题</h3>' + list(g.pact.map((q) => D.PACTS[q])) : '') + (bo.length ? '<h3>特殊道具 ' + bo.length + '/5</h3>' + list(bo.map((q) => D.RELICS[q])) : '')
    + '<h3>操作</h3><ul class="cols">' + HOW + '</ul>' + (met.length ? '<h3>遇到过的粉丝</h3><ul class="cols foe">' + met.map((q) => '<li>' + im(T.FOES[q].img || q) + '<div><strong>' + T.FOES[q].name + '</strong><br><span>' + T.FOES[q].tip + '</span></div></li>').join('') + '</ul>' : ''));
  on(v, '[data-go=on]', () => setPaused(false));
  const twice = (q, t, fn) => { let s = false; on(v, q, (b) => { if (!s && !(g.endless && q.includes('home'))) { s = true; b.textContent = t; return; } fn(); }); };
  twice('[data-go=again]', '确定重来？', () => { if (g.endless) save.run = null; begin(g.endless ? { level: 'endless' } : { level: g.lv.id, mode: g.mode }); }); twice('[data-go=home]', '不打了？', home);
}
// 打完首领的整备：先道具，后难题
const card = (d, at, i, tag) => '<button class="boon" ' + at + '><em>' + tag + '</em><span class="face">' + im(d.img) + '</span><strong>' + d.name + '</strong><span>' + d.desc + '</span><kbd>' + (i + 1) + '</kbd></button>';
function breakPage() {
  const o = g.offer; if (!o) { $('veil').hidden = true; tip('<strong>整备时间</strong><p>搬家免费，卖塔全额退。摆好了点右上角开始</p>'); return; }
  if (o.type === 'relic') {
    const v = page('<h2>挑一个特殊道具</h2><p>最多带 5 个，现在有 ' + g.relics.length + ' 个</p><div class="boons">' + o.list.map((q, i) => card(D.RELICS[q], 'data-r="' + q + '"', i, D.RELICS[q].kind)).join('') + '</div><div class="two"><button class="go small alt" data-go="skip">都不要，拿 ' + num(o.gold) + ' 金币</button></div>' + (g.relics.length ? '<h3>手里的</h3>' + list(g.relics.map((q) => D.RELICS[q])) : ''), 'wide');
    on(v, '[data-r]', (b) => { if (g.relics.length < 5) { T.takeRelic(g, b.dataset.r); breakPage(); } else swapPage(b.dataset.r); }); on(v, '[data-go=skip]', () => { T.takeRelic(g, null); breakPage(); });
  } else {
    const m = o.moved, v = page('<h2>选接下来 5 波的难题</h2><p>越狠，扛过去以后全队伤害涨得越多</p><div class="boons">' + o.list.map((p, i) => { const d = D.PACTS[p[0]], t = D.TIERS[d.tier]; return card({ img: d.img, name: d.name, desc: d.desc + p.slice(1).map((q) => '<br>另加：' + D.PACTS[q].desc).join('') + '<b class="gain">扛过去，伤害 ×' + t.gain + '</b>' }, 'data-p="' + i + '"', i, t.name); }).join('') + '</div>' + (m ? '<p class="note">地图变了：封掉 ' + m.closed.length + ' 个塔位，开出 ' + m.opened.length + ' 个新的' + (m.back ? '。被封的塔已全额退回 ' + num(m.back) + ' 金币' : '') + '</p>' : ''), 'wide');
    on(v, '[data-p]', (b) => { T.takePact(g, +b.dataset.p); savedAt = -1; breakPage(); });
  }
}
function swapPage(k) {
  const v = page('<h2>带不下了，丢掉哪个？</h2><p>换上：' + D.RELICS[k].name + '，' + D.RELICS[k].desc + '</p><div class="drops">' + g.relics.map((q) => '<button data-d="' + q + '">' + im(D.RELICS[q].img) + '<div><strong>' + D.RELICS[q].name + '</strong><span>' + D.RELICS[q].desc + '</span></div></button>').join('') + '</div><button class="go small alt" data-go="back">再想想</button>');
  on(v, '[data-d]', (b) => { T.takeRelic(g, k, b.dataset.d); breakPage(); }); on(v, '[data-go=back]', breakPage);
}
function big(t, small, bad) { const o = $('big'); o.hidden = true; void o.offsetWidth; o.className = bad ? 'bad' : ''; o.innerHTML = t + (small ? '<small>' + small + '</small>' : ''); o.hidden = false; }

// ---------- 开局和结算 ----------
function hudShow(v) { app.classList.toggle('idle', !v); }
let bestWas = 0; // 这局开始前无尽最远到哪，用来算这局涨了多少
function begin(o) {
  bestWas = save.best;
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) { ac = null; }
  g = o.load ? T.load(o.load) : T.create({ level: o.level, mode: o.mode, up: save.up, seed: Date.now() % 1e9 });
  if (o.level === 'endless') { save.run = null; store(); }
  sayQ = []; saidTill = 0; wasReady = {}; lowSaid = false; savedAt = o.load ? g.wave : -1; stepN = 0; step = (g.lv && g.lv.steps && !g.mode && g.lv.steps[0]) || null; run = true; paused = false; $('pause').firstChild.textContent = '暂停'; $('pause').classList.remove('on');
  $('veil').hidden = true; $('big').hidden = true; for (const q in txt) delete txt[q]; for (const b of ['hero', 'rain', 'help']) { $(b).hidden = !g.gear.includes(b); $(b).classList.remove('ready'); } hudShow(true); closeMenu(); setAim(null); resize(); stepCard();
  if (o.load && g.prep) breakPage(); if (o.load) big('第 ' + (g.wave + 1) + ' 波', '接着上次打'); else if (g.mode) big(D.MODES[g.mode].name, g.mode === 'limit' ? '只能用' + g.kinds.map((q) => T.TOWERS[q].who).join('、') : D.MODES[g.mode].desc);
}
function finish() {
  run = false; step = null; $('say').hidden = true; $('big').hidden = true; const w = g.phase === 'win'; [523, 659, 784].forEach((f, i) => setTimeout(() => beep(w ? f : f / 2.5, 0.3), i * 150));
  if (g.endless) return endlessOver();
  const id = g.lv.id, before = starSum(), was = total(); if (w && g.mode) save.ch[id + g.mode] = 1; else if (w) save.stars[id] = Math.max(save.stars[id] || 0, g.stars); store(); const got = starSum() - before, next = D.LEVELS[id];
  const v = page('<h2>' + (w ? (g.mode ? '挑战成功' : '直播间守住了') : '直播间被挤爆了') + '</h2><div class="stars">' + (g.mode ? star(w) : stars(w ? g.stars : 0, 3)) + '</div><p>' + (w ? '剩 ' + g.lives + ' 点生命' + (!g.mode && g.stars < 3 ? '，剩 15 点就有三颗星' : '') : '撑到第 ' + g.wave + ' 波，换几座塔再试试') + '，击倒 ' + g.kills + ' 个</p>' + (got ? '<p>多了 ' + got + ' 颗星，可以去升级</p>' : '') + scoreLine(was)
    + '<div class="two">' + (w && next && !g.mode ? '<button class="go small" data-go="next">下一关</button>' : '<button class="go small" data-go="again">再来一局</button>') + lbBtn() + '<button class="go small alt" data-go="up">升级</button><button class="go small alt" data-go="home">选关</button></div>');
  on(v, '[data-go=next]', () => (next.teach ? begin({ level: next.id }) : detail(next))); on(v, '[data-go=again]', () => begin({ level: id, mode: g.mode })); on(v, '[data-go=up]', upPage); on(v, '[data-go=lb]', submit); on(v, '[data-go=home]', home);
}
function endlessOver() {
  const best = g.wave > bestWas, was = (starSum() + bestWas) * 100; save.best = Math.max(save.best, g.wave); save.run = null; store();
  const v = page('<h2>撑到了第 ' + g.wave + ' 波</h2><p>' + (best ? '这是你最远的一次。' : '最远是第 ' + save.best + ' 波。') + '击倒 ' + g.kills + ' 个</p>' + scoreLine(was) + '<div class="two"><button class="go small" data-go="again">再来一局</button>' + lbBtn() + '<button class="go small alt" data-go="up">升级</button><button class="go small alt" data-go="home">选关</button></div><p>每颗星 100 分，无尽最远每波 100 分</p>');
  on(v, '[data-go=lb]', submit); on(v, '[data-go=again]', () => begin({ level: 'endless' })); on(v, '[data-go=up]', upPage); on(v, '[data-go=home]', home);
}

// ---------- 信息、教学和提示 ----------
const txt = {}; const set = (id, v) => { if (txt[id] !== v) { txt[id] = v; $(id).textContent = v; } };
function hud() {
  set('lives', g.lives); set('gold', big$(g.gold)); set('wave', g.wave + (g.endless ? '' : '/' + g.total));
  const show = run && g.wave < g.total && !g.spawn.length && !g.offer && !(g.endless && g.wave && g.wave % 5 === 0 && g.nextAt == null && !g.prep); $('train').hidden = !g.endless; $('relics').hidden = !g.endless || !g.relics.length || !run; $('next').hidden = !show;
  if (show) {
    if (txt.comp !== g.wave) { txt.comp = g.wave; const n = {}, v = nextWave(); v.list.forEach((q) => { n[q[0]] = (n[q[0]] || 0) + q[1]; }); $('theme').textContent = v.theme || (v.boss ? '首领' : ''); $('comp').innerHTML = Object.entries(n).map(([a, b]) => '<li class="' + (T.FOES[a].boss ? 'king' : '') + '" title="' + T.FOES[a].name + '：' + T.FOES[a].tip + '">' + im(T.FOES[a].img || a) + (T.FOES[a].boss ? '' : b) + '</li>').join(''); }
    const s = g.nextAt == null ? null : Math.max(0, Math.ceil(g.nextAt - g.t)), h = (s == null ? (g.wave ? '摆好了，开始' : '开始第一波') : '提前叫 +' + Math.round(s * 1.2) + ' <b>' + s + '</b>') + '<kbd>N</kbd>'; if (txt.call !== h) { txt.call = h; $('call').innerHTML = h; }
  }
  const cd = (id, v) => $(id).style.setProperty('--cd', Math.max(0, Math.min(1, v)).toFixed(2)); cd('rain', (g.rainAt - g.t) / T.rainCd(g)); cd('help', (g.helpAt - g.t) / T.RULE.helpCd);
  if (g.hero) { cd('hero', g.hero.hp > 0 ? 0 : (g.hero.backAt - g.t) / (g.hero.wait || 16)); $('hero').style.setProperty('--hp', g.hero.hp / g.hero.max); } if (sel != null) afford();
  if (g.endless) { const c = T.rankCost(g.rank), h = g.rank + '|' + c + (g.gold < c ? 'x' : ''); if (txt.train !== h) { txt.train = h; const b = $('train'); b.children[1].textContent = '伤害 +' + g.rank * 16 + '%'; b.children[2].textContent = num(c); b.classList.toggle('poor', g.gold < c); } const q = g.relics.join(); if (txt.relics !== q) { txt.relics = q; $('relics').innerHTML = g.relics.map((z) => '<span class="face" title="' + D.RELICS[z].name + '：' + D.RELICS[z].desc + '">' + im(D.RELICS[z].img) + '</span>').join(''); } }
}
const DONE = { horn1: () => g.did.horn, horn2: () => g.did.horn > 1, camp1: () => g.did.camp, mind1: () => g.did.mind, exam1: () => g.did.exam, wave1: () => g.wave > 0, up: () => g.did.up, rally: () => g.did.rally, hero: () => g.did.hero, rain: () => g.did.rain, help: () => g.did.help };
function stepCard() { const s = $('say'); if (!step) { s.hidden = true; return; } s.classList.add('step'); s.innerHTML = '<div><strong>' + step.t + '</strong><span>' + step.d + '</span></div>'; s.hidden = false; }
const HINT = [
  ['early', () => g.nextAt != null && g.wave >= 2, '可以提前叫下一波', '越早叫，多拿的金币越多，技能也冷却得更快'],
  ['branch', () => g.towers.some((t) => t && t.level === 2 && t.br == null) && g.cap > 2, '三级塔可以二选一', '点塔看看两条分支，选了就不能换'],
  ['train', () => g.endless && g.gold > T.rankCost(g.rank), '可以全队加练', '点左下角“加练”，所有塔一起变强，没有上限'],
  ['pact', () => g.endless && g.pact.length > 0 && !g.prep, '忘了难题和道具', '随时暂停，里面都写着'],
  ['save', () => g.endless && g.wave >= 3, '无尽会自动存档', '每波结束存一次，关掉网页也能接着打'],
];
let wasReady = {}, lowSaid = false;
function guide() {
  if (step && DONE[step.done]()) { beep(760, 0.15); step = g.lv.steps[++stepN] || null; while (step && DONE[step.done]()) step = g.lv.steps[++stepN] || null; stepCard(); saidTill = 0; }
  if (!step && !(g.lv && g.lv.id < 3)) for (const [id, when, a, b] of HINT) if (!save.told[id] && when()) { save.told[id] = 1; store(); sayQ.push([a, b]); break; }
  for (const b of ['rain', 'help']) { const ok = g.t >= g[b + 'At']; if (ok && wasReady[b] === false && g.gear.includes(b)) { $(b).classList.add('ready'); setTimeout(() => $(b).classList.remove('ready'), 1600); beep(880, 0.12, 'triangle', 0.04); } wasReady[b] = ok; }
  if (g.lives > 5) lowSaid = false; else if (!lowSaid && g.lives > 0 && g.maxLives > 5) { lowSaid = true; big('只剩 ' + g.lives + ' 点生命', '', true); }
  if (g.endless && (g.nextAt != null || g.prep) && savedAt !== g.wave) { savedAt = g.wave; save.run = T.dump(g); if (g.wave > save.best) save.best = g.wave; store(); }
}
function events() {
  guide();
  for (const f of g.fx) if (!f.seen) {
    f.seen = true;
    if (f.type === 'new') sayQ.push(f.kind); else if (f.type === 'boom') beep(110, 0.18, 'square', 0.03); else if (f.type === 'leak') beep(180, 0.35, 'sawtooth', 0.06); else if (f.type === 'die') beep(700, 0.06, 'triangle', 0.025);
    else if (f.type === 'wave') { beep(500, 0.3, 'sawtooth', 0.03); big('第 ' + f.n + ' 波', f.boss ? '首领来了' : f.theme || '', !!f.boss); }
    else if (f.type === 'faint' && f.hero) sayQ.push(['豆沙倒下了', Math.round(g.hero.wait || 16) + ' 秒后回来']); else if (f.type === 'seal' || f.type === 'cast') beep(240, 0.3, 'square', 0.04); else if (f.type === 'offer' && g.offer) breakPage();
  }
  const now = performance.now();
  if (now > saidTill && (!step || sayQ.some((q) => typeof q === 'string'))) { const q = sayQ.shift(), s = $('say'); if (q) { const d = T.FOES[q]; s.classList.remove('step'); s.innerHTML = (d ? im(d.img || q) : '') + '<div><strong>' + (d ? d.name : q[0]) + '</strong><span>' + (d ? d.tip : q[1]) + '</span></div>'; s.hidden = false; saidTill = now + (d ? 3200 : 4600); } else s.hidden = true; }
  else if (now > saidTill && step && !$('say').classList.contains('step')) stepCard();
}
let last = 0, acc = 0;
function frame(now) {
  if (!active) return; raf = requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  if (playing()) { acc += dt * speed; while (acc >= 1 / 60) { T.step(g, 1 / 60); acc -= 1 / 60; } }
  if (run && !paused) { events(); if (g.phase === 'win' || g.phase === 'lose') finish(); }
  if (aim === 'hero' && g.hero && g.hero.hp <= 0) setAim(null);
  hud(); draw();
}
function open() { active = true; resize(); if (run) { if (!g.offer) setPaused(true); } else home(); last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
function close() { active = false; cancelAnimationFrame(raf); if (run && !g.offer) setPaused(true); }
if (window.ResizeObserver) new ResizeObserver(() => { if (active && (app.clientWidth !== AW || app.clientHeight !== AH)) resize(); }).observe(app); else window.addEventListener('resize', () => active && resize());
if (document.fonts) document.fonts.load('900 19px "CR Round"', '直播间').then(() => active && resize(), () => {});
window.__gameHooks = window.__gameHooks || {};
window.__gameHooks.td = (a) => { if (a === 'open') open(); else if (a === 'close') close(); else if (a === 'run') return /^(localhost|127\.0\.0\.1|)$/.test(location.hostname) ? g : undefined; };
if (typeof window.__gameHookReady === 'function') window.__gameHookReady('td');
})();
