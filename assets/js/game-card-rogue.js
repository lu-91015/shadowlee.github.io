/* 豆沙牌局 · 表情包远征 —— 肉鸽卡牌闯关（支持 1~4 人同屏与房主权限）
 * 引擎与 UI 同文件：Node 环境可 require 本文件获取纯逻辑引擎，浏览器环境额外挂载界面。
 */
(function (global) {
  'use strict';

  // ---------------------------------------------------------------------------
  // 基础工具
  // ---------------------------------------------------------------------------
  // 难度 N1～N15：每级只写这一级新加或改掉的规则，前面各级的规则都继续生效
  // hp、dmg 敌人生命和伤害倍率；elite、rest 岔路上精英和休整点出现的权重；start 开局生命比例；curse 牌组里的废牌数
  // str 精英和首领开场的力量；foeStr 普通敌人开场的力量；maxHp 玩家最大生命倍率；price 商店价格倍率；bossHard 首领的特殊规则加强；nightmare 噩梦模式；gold 战斗金币倍率；bossHeal 打完首领回复已损失生命的比例；twoBoss 第三幕连打两名首领；score 得分倍率
  const LEVELS = [
    { hp: 1, dmg: 1, elite: 38, rest: 28, start: 1, curse: 0, str: 0, gold: 1, startGold: 45, twoBoss: false, bossHeal: 1, foeStr: 0, maxHp: 1, price: 1, bossHard: false, nightmare: false, score: 1 },
    { elite: 60, score: 1.05 },
    { hp: 1.15, score: 1.1 },
    { start: 0.85, bossHeal: 0.8, score: 1.2 },
    { dmg: 1.12, score: 1.25 },
    { curse: 1, score: 1.35 },
    { str: 1, score: 1.5 },
    { gold: 0.75, startGold: 35, rest: 14, score: 1.65 },
    { hp: 1.28, dmg: 1.2, score: 1.9 },
    { twoBoss: true, score: 2.15 },
    { maxHp: 0.92, score: 2.4 },
    { price: 1.2, score: 2.65 },
    { foeStr: 1, score: 2.95 },
    { curse: 2, score: 3.25 },
    { bossHard: true, score: 3.6 },
    { nightmare: true, score: 5 },
  ];
  const DIFFS = {};
  LEVELS.reduce(function (prev, add, i) {
    const d = Object.assign({}, prev, add, add.nightmare ? { id: 'nightmare', name: '噩梦' } : { id: 'n' + (i + 1), name: 'N' + (i + 1) }, { level: i + 1, added: i ? Object.keys(add) : [] });
    DIFFS[d.id] = d;
    return d;
  }, {});
  const DIFF_IDS = Object.keys(DIFFS);
  // 噩梦模式，参考杀戮尖塔 2 的恐惧模式：N15 的规则全开，再加三条。
  // 1. 每一幕的小怪和精英都带上本幕首领的一个能力（OMENS，键是首领编号），第三幕看第二名首领，打首领时不生效
  // 2. 首领自己再强化一次（FOE_BOOST）  3. 进第二幕、第三幕时每人牌组再多一张黑历史
  const OMENS = {
    boss_seki: { name: '无糖可乐', desc: '每两回合，每个敌人力量 +1' },
    boss_jiji: { name: '秧歌伴舞', desc: '每场战斗多一只伴舞秧歌星' },
    boss_sleep: { name: '社恐', desc: '每名玩家一回合打出 3 张牌以后，每再打一张，每个敌人获得 3 点格挡' },
    boss_haruka: { name: '裹被子', desc: '' },
    boss_yuka: { name: '课前没收', desc: '第一回合，每名玩家少抽 2 张牌' },
    boss_404: { name: '读心', desc: '第二回合开始时，每名玩家获得 2 层虚弱和 1 层易伤' },
    boss_shengge: { name: '高音', desc: '每回合结束时，每名玩家受到伤害，第一回合 1 点，之后每回合多 1 点，格挡能挡住' },
  };
  const OMEN_BLOCK = 4, OMEN_SHY = 3, OMEN_WEAK = 2, OMEN_VULN = 1;
  const FOE_BOOST = { boss_seki: { str: 2 }, boss_jiji: { call: 1 } }, FOE_BOOST_HP = 1.08;
  // 这一级实际生效的规则，fresh 表示是这一级新加的
  function levelRules(d) {
    const pct = function (x) { return Math.round(Math.abs(x - 1) * 100) + '%'; };
    const out = [];
    const add = function (key, on, text) { if (on) out.push({ text: text, fresh: d.added.indexOf(key) >= 0 }); };
    add('twoBoss', d.twoBoss, '第三幕连打两名首领');
    add('hp', d.hp > 1, '敌人生命 +' + pct(d.hp));
    add('dmg', d.dmg > 1, '敌人伤害 +' + pct(d.dmg));
    add('gold', d.gold < 1, '战斗金币少 ' + pct(d.gold) + '，休整点更少');
    add('str', d.str > 0, '精英和首领开场有 ' + d.str + ' 点力量');
    add('curse', d.curse > 0, '牌组多 ' + d.curse + ' 张打不出的「' + CARDS.x_past.name + '」');
    add('maxHp', d.maxHp < 1, '最大生命少 ' + pct(d.maxHp));
    add('price', d.price > 1, '商店的牌、遗物和删牌贵 ' + pct(d.price));
    add('foeStr', d.foeStr > 0, '普通敌人开场有 ' + d.foeStr + ' 点力量');
    add('bossHard', d.bossHard, '首领的特殊规则更难应付');
    add('nightmare', d.nightmare, '小怪和精英都带上本幕首领的一个能力');
    add('nightmare', d.nightmare, '首领更强：星汐Seki 多 2 点力量，东爱璃Lovely 多叫一只秧歌星，其他首领生命再 +' + Math.round((FOE_BOOST_HP - 1) * 100) + '%');
    add('nightmare', d.nightmare, '进第二幕、第三幕时，牌组各再多一张「' + CARDS.x_past.name + '」');
    add('bossHeal', d.bossHeal < 1, '打完首领只回失去生命的 ' + Math.round(d.bossHeal * 100) + '%');
    add('start', d.start < 1, '开局少 ' + pct(d.start) + ' 生命');
    add('elite', d.elite > LEVELS[0].elite, '精英更常出现');
    return out.sort(function (a, b) { return b.fresh - a.fresh; });
  }
  // 三四人队：hits 是单体攻击分别打几个人，hp、dmg、aoe 是在按人数增长之外再乘的倍数
  const CROWD = {
    1: { hits: 1, hp: 1, dmg: 1, aoe: 1 },
    2: { hits: 1, hp: 1, dmg: 1, aoe: 1 },
    3: { hits: 2, hp: 1.2, dmg: 0.64, aoe: 1.06 },
    4: { hits: 2, hp: 1.2, dmg: 0.67, aoe: 1.09 },
  };
  // 结算分：逐项相加再乘难度倍率。battle、elite、boss、win 和 1 金币 1 分是最早的算法，排行榜旧成绩靠它们，不要调低；其余都是额外加分，只给要靠打法拿的，不给打到后面自动会有的
  const SCORE = {
    battle: [80, 100, 120], elite: [190, 220, 250], boss: [500, 600, 700, 700], win: 1500, node: 20,
    cleanElite: 250, cleanBoss: 500,
    bigHit: [[200, 500], [120, 250]], manyCards: { need: 8, pts: 250 },
    clinic: 1000, unique: 1000, noRare: 500, fast: { need: 55, pts: 500 },
  };
  const MAX_HAND = 10;
  const ACT_HP = [1, 1.38, 1.75];
  const ACT_DMG = [1, 1.18, 1.38];

  const CLASSES = {
    brawler: {
      id: 'brawler', name: '熊猫剑客', short: '剑客', emote: '拳击熊猫.gif', hp: 86, color: '#ff8a5c',
      resource: 'combo', resourceName: '连击', relic: 'r_glove',
      desc: '每打出一张攻击牌得 1 点连击，整场战斗保留。有些牌按连击数加伤害或格挡，有些打完会扣掉一部分连击。',
      tip: '连击会在战斗中累积，用「旋风斩」「剑意终结」打出高伤害，打完还剩一半连击。',
    },
    idol: {
      id: 'idol', name: '应援偶像', short: '偶像', emote: '变身偶像李.gif', hp: 74, color: '#ff7eb6',
      resource: 'fans', resourceName: '粉丝', relic: 'r_stick',
      desc: '每打出一张牌得 1 点粉丝，整场战斗不会减少。有些牌按粉丝数加伤害或格挡，还能给队友加格挡、送能量。',
      tip: '粉丝不会消耗，先铺场再打「爱心光束」「万人演唱会」。',
    },
    warlock: {
      id: 'warlock', name: '摸鱼术士', short: '术士', emote: '摸鱼.jpg', hp: 72, color: '#9a86ff',
      resource: 'insight', resourceName: '灵感', relic: 'r_fish',
      desc: '每打出一张技能牌或能力牌得 1 点灵感，可以一次用完换成伤害和毒。毒在敌人行动前按层数扣血，无视格挡。',
      tip: '毒素在敌人行动前结算，「毒素催化」能立刻引爆。',
    },
    guardian: {
      id: 'guardian', name: '奶龙守卫', short: '守卫', emote: 'cute_白色奶龙.jpeg', hp: 78, color: '#5fd3c4',
      resource: null, resourceName: '', relic: 'r_shell',
      desc: '回合开始时保留一半格挡，其他角色会清零。荆棘在每次被攻击时反伤。有些牌按格挡或荆棘加伤害。',
      tip: '先用「龙之示威」吸引火力，再把高额格挡喂给「奶龙冲锋」和「巨龙摆尾」。',
    },
  };
  const CLASS_IDS = ['brawler', 'idol', 'warlock', 'guardian'];

  const STARTING_DECKS = {
    brawler: ['b_punch', 'b_punch', 'b_punch', 'b_punch', 'b_guard', 'b_guard', 'b_guard', 'b_flurry', 'b_stoke', 'b_charge'],
    idol: ['i_stick', 'i_stick', 'i_stick', 'i_stick', 'i_heart', 'i_heart', 'i_heart', 'i_heart', 'i_call', 'i_beam'],
    warlock: ['w_bolt', 'w_bolt', 'w_bolt', 'w_bolt', 'w_paddle', 'w_paddle', 'w_paddle', 'w_blame', 'w_slack', 'w_omen'],
    guardian: ['g_sweep', 'g_sweep', 'g_sweep', 'g_sweep', 'g_shield', 'g_shield', 'g_shield', 'g_shield', 'g_cover', 'g_taunt'],
  };

  const ACTS = [
    {
      id: 1, name: '第一幕 · 竹林直播间', short: '竹林直播间', boss: 'boss_jiji', bosses: ['boss_jiji', 'boss_seki'], steps: 5,
      intro: '开播第一天，秧歌星、龙秘宝、晚安云和 Kimo 熊就挤满了直播间。穿过竹林，把前来整活的 PSP 同事请下台！',
      normals: [['slime'], ['slime', 'fishfan'], ['tv'], ['pandajing'], ['haqi', 'slime'], ['fishfan', 'tv'], ['slime', 'haqi']],
      elites: [['elite_box'], ['elite_naolong']],
    },
    {
      id: 2, name: '第二幕 · 摸鱼海滩', short: '摸鱼海滩', boss: 'boss_sleep', bosses: ['boss_sleep', 'boss_haruka', 'boss_yuka'], steps: 6,
      intro: '海滩上全是摸鱼的粉丝，连海风都带着咸鱼味。击败驻守海滩的 PSP 同事，才能继续远征。',
      normals: [['fishfan', 'fishfan'], ['bear', 'slime'], ['boba', 'tv'], ['bao', 'pandajing'], ['bear', 'haqi'], ['boba', 'bao'], ['fishfan', 'tv', 'slime']],
      elites: [['elite_subway', 'slime'], ['elite_box', 'fishfan'], ['elite_naolong', 'bao']],
    },
    {
      id: 3, name: '第三幕 · 404 信号塔', short: '404 信号塔', boss: 'boss_404', bosses: ['boss_404', 'boss_shengge'], steps: 6,
      intro: '信号塔顶端，PSP 同事们正用各自的绝活把弹幕搅成一锅粥。全员集结，给这场直播一个完美的收尾！',
      normals: [['tv', 'tv'], ['bao', 'bao'], ['boba', 'bao'], ['bear', 'tv'], ['pandajing', 'haqi', 'slime'], ['boba', 'boba'], ['bear', 'bao', 'tv']],
      elites: [['elite_subway', 'boba'], ['elite_naolong', 'elite_box'], ['elite_box', 'bao']],
    },
    // 隐藏的一幕：三张单子集齐，打完第三幕才会来。这里输了也算通关
    {
      id: 4, name: '第四幕 · 咕咕诊所', short: '咕咕诊所', boss: 'boss_ludi', bosses: ['boss_ludi'], steps: 2, hidden: true,
      intro: '三张单子交上去，咕咕诊所开门了。鸽鸽探出头：“露总说，PSP 是她的公司。”', normals: [], elites: [],
    },
  ];
  const LAST_ACT = 3;
  // 去咕咕诊所要的三张单子，每张都要放弃点别的
  const SLIPS = [
    { id: 'ticket', name: '挂号单', from: 'rest', how: '在休整点挂号，那次就不能休息、特训或强化' },
    { id: 'record', name: '病历本', from: 'elite', how: '打赢精英后选它，那次就没有遗物' },
    { id: 'bill', name: '缴费单', from: 'shop', how: '在残Tony的商店花 90 金币买' },
  ];
  const BILL_PRICE = 90;
  const SLIP_BY = {};
  SLIPS.forEach(function (x) { SLIP_BY[x.id] = x; });
  // 还缺这张单子，并且还来得及拿
  function slipOpen(run, id) { return !run.slips[id] && run.act <= LAST_ACT; }
  function allSlips(run) { return SLIPS.every(function (x) { return run.slips[x.id]; }); }

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rand(run) {
    let x = (run.rngState >>> 0) || 0x9e3779b9;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    run.rngState = x >>> 0;
    return run.rngState / 4294967296;
  }
  function randInt(run, n) { return n <= 0 ? 0 : Math.floor(rand(run) * n); }
  function pick(run, arr) { return arr[randInt(run, arr.length)]; }
  function shuffle(run, arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randInt(run, i + 1);
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function weightedPick(run, items, weightFn) {
    let total = 0;
    const ws = items.map(function (it) { const w = Math.max(0, weightFn(it)); total += w; return w; });
    if (total <= 0) return items.length ? items[0] : null;
    let r = rand(run) * total;
    for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r < 0) return items[i]; }
    return items[items.length - 1];
  }
  function shuffleCopy(run, arr) { return shuffle(run, arr.slice()); }
  function seededDefault(seed) {
    if (Number.isFinite(seed)) return (seed >>> 0) || 0x1a2b3c4d;
    return ((Date.now() & 0xffffffff) ^ (Math.floor(Math.random() * 0xffffffff))) >>> 0 || 0x1a2b3c4d;
  }

  // ---------------------------------------------------------------------------
  // 卡牌定义
  // ---------------------------------------------------------------------------
  const CARDS = {};
  function defCard(def) {
    def.base = def.base || {};
    def.up = def.up || {};
    CARDS[def.id] = def;
  }
  const TYPE_NAMES = { attack: '攻击', skill: '技能', power: '能力', curse: '废牌' };
  const RARITY_NAMES = { starter: '初始', common: '普通', uncommon: '稀有', rare: '史诗' };

  // ---- 熊猫剑客 ----
  defCard({ id: 'b_punch', name: '快剑', cls: 'brawler', type: 'attack', rarity: 'starter', cost: 1, emote: '拳击熊猫.gif', target: 'enemy',
    base: { dmg: 7 }, up: { dmg: 10 }, desc: v => `造成 ${v.dmg} 点伤害。`, play: ctx => ctx.attack(ctx.target, ctx.v.dmg) });
  defCard({ id: 'b_guard', name: '抱架', cls: 'brawler', type: 'skill', rarity: 'starter', cost: 1, emote: '熊猫_搓搓熊猫.gif', target: 'none',
    base: { blk: 6 }, up: { blk: 9 }, desc: v => `获得 ${v.blk} 点格挡。`, play: ctx => ctx.block(ctx.v.blk) });
  defCard({ id: 'b_flurry', name: '熊猫连斩', cls: 'brawler', type: 'attack', rarity: 'starter', cost: 2, emote: '熊猫_急急熊猫头.gif', target: 'enemy',
    base: { dmg: 5, hits: 3 }, up: { dmg: 6 }, desc: v => `造成 ${v.dmg} 点伤害 ${v.hits} 次。`, play: ctx => ctx.attackTimes(ctx.target, ctx.v.dmg, ctx.v.hits) });
  defCard({ id: 'b_stoke', name: '蓄势', cls: 'brawler', type: 'skill', rarity: 'starter', cost: 0, emote: '熊猫_让我看看.jpg', target: 'none',
    base: { combo: 4 }, up: { combo: 5 }, desc: v => `获得 ${v.combo} 点连击，抽 1 张牌。`, play: ctx => { ctx.combo(ctx.v.combo); ctx.draw(1); } });
  defCard({ id: 'b_charge', name: '蓄力突刺', cls: 'brawler', type: 'attack', rarity: 'common', cost: 1, emote: '熊猫_脸红.jpg', target: 'enemy',
    base: { dmg: 6, per: 1 }, up: { dmg: 8, per: 2 }, desc: v => `连击 +1，再造成 ${v.dmg} + 连击×${v.per} 点伤害。`,
    now: (v, r) => ({ dmg: v.dmg + r.combo * v.per }),
    play: ctx => ctx.attack(ctx.target, ctx.v.dmg + ctx.comboValue() * ctx.v.per) });
  defCard({ id: 'b_whirl', name: '旋风斩', cls: 'brawler', type: 'attack', rarity: 'common', cost: 2, emote: '熊猫_熊猫打滚.jpg', target: 'enemy',
    base: { dmg: 5, per: 4 }, up: { dmg: 6, per: 5 }, desc: v => `连击 +1，再造成 ${v.dmg} + 连击×${v.per} 点伤害，然后连击减半，舍去小数。`,
    now: (v, r) => ({ dmg: v.dmg + r.combo * v.per }),
    play: ctx => { const c = ctx.takeCombo(); ctx.attack(ctx.target, ctx.v.dmg + c * ctx.v.per); } });
  defCard({ id: 'b_parry', name: '格挡反击', cls: 'brawler', type: 'skill', rarity: 'common', cost: 1, emote: '熊猫_偷窥.jpg', target: 'none',
    base: { blk: 5, combo: 2 }, up: { blk: 8, combo: 3 }, desc: v => `获得 ${v.blk} 点格挡，获得 ${v.combo} 点连击。`,
    play: ctx => { ctx.block(ctx.v.blk); ctx.combo(ctx.v.combo); } });
  defCard({ id: 'b_twin', name: '二连斩', cls: 'brawler', type: 'attack', rarity: 'uncommon', cost: 1, emote: '发脾气.png', target: 'enemy',
    base: { dmg: 4, hits: 2 }, up: { dmg: 5 }, desc: v => `造成 ${v.dmg} 点伤害 ${v.hits} 次。算上这张，连击满 4 时改为 ${v.hits * 2} 次。`,
    now: (v, r) => ({ dmg: v.dmg, hits: v.hits * (r.combo >= 4 ? 2 : 1) }),
    play: ctx => ctx.attackTimes(ctx.target, ctx.v.dmg, ctx.v.hits * (ctx.comboValue() >= 4 ? 2 : 1)) });
  defCard({ id: 'b_roar', name: '熊猫咆哮', cls: 'brawler', type: 'skill', rarity: 'uncommon', cost: 1, emote: '哈气.png', target: 'none',
    base: { str: 1, combo: 2 }, up: { str: 2, combo: 3 }, desc: v => `获得 ${v.str} 点力量和 ${v.combo} 点连击。`,
    play: ctx => { ctx.buff({ strength: ctx.v.str }); ctx.combo(ctx.v.combo); } });
  defCard({ id: 'b_shoulder', name: '铁山靠', cls: 'brawler', type: 'attack', rarity: 'uncommon', cost: 1, emote: '顶天立地.jpg', target: 'enemy',
    base: { dmg: 6 }, up: { dmg: 9 }, desc: v => `造成 ${v.dmg} 点伤害。算上这张，连击满 5 时扣 5 点连击，目标眩晕，跳过下一次行动。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); if (ctx.comboValue() >= 5) { ctx.apply(ctx.target, { stun: 1 }); ctx.p.combo -= 5; } } });
  defCard({ id: 'b_barrage', name: '乱剑', cls: 'brawler', type: 'attack', rarity: 'uncommon', cost: 2, emote: '咬牙切齿.png', target: 'enemy',
    base: { dmg: 3, max: 6 }, up: { dmg: 4, max: 6 }, desc: v => `连击 +1，再造成 ${v.dmg} 点伤害，次数等于连击，最多 ${v.max} 次。`,
    now: (v, r) => ({ dmg: v.dmg, hits: Math.min(v.max, r.combo) }),
    play: ctx => { const n = Math.min(ctx.v.max, ctx.comboValue()); if (n > 0) ctx.attackTimes(ctx.target, ctx.v.dmg, n); } });
  defCard({ id: 'b_qi', name: '熊猫剑气', cls: 'brawler', type: 'skill', rarity: 'uncommon', cost: 1, emote: '熊猫流汗.jpg', target: 'none',
    base: { blk: 4 }, up: { blk: 6 }, desc: v => `获得 ${v.blk} + 连击×1 点格挡。`,
    now: (v, r) => ({ blk: v.blk + r.combo }),
    play: ctx => ctx.block(ctx.v.blk + ctx.comboValue()) });
  defCard({ id: 'b_burst', name: '剑意爆发', cls: 'brawler', type: 'power', rarity: 'rare', cost: 1, emote: '魔法熊猫.jpg', target: 'none',
    base: { combo: 3 }, up: { combo: 5 }, desc: v => `获得 ${v.combo} 点连击。本场战斗中，之后每次获得连击都多得 1 点（多张可叠加）。`,
    play: ctx => { ctx.combo(ctx.v.combo); ctx.p.flags.extraCombo = (ctx.p.flags.extraCombo || 0) + 1; } });
  defCard({ id: 'b_finish', name: '剑意终结', cls: 'brawler', type: 'attack', rarity: 'rare', cost: 2, emote: '熊猫_震惊.jpg', target: 'enemy',
    base: { dmg: 9, per: 5 }, up: { dmg: 12, per: 6 }, desc: v => `连击 +1，再造成 ${v.dmg} + 连击×${v.per} 点伤害，然后连击减半，舍去小数。`,
    now: (v, r) => ({ dmg: v.dmg + r.combo * v.per }),
    play: ctx => { const c = ctx.takeCombo(); ctx.attack(ctx.target, ctx.v.dmg + c * ctx.v.per); } });

  // ---- 应援偶像 ----
  defCard({ id: 'i_stick', name: '应援棒', cls: 'idol', type: 'attack', rarity: 'starter', cost: 1, emote: 'kira李_.jpg', target: 'enemy',
    base: { dmg: 6 }, up: { dmg: 9 }, desc: v => `造成 ${v.dmg} 点伤害。`, play: ctx => ctx.attack(ctx.target, ctx.v.dmg) });
  defCard({ id: 'i_heart', name: '比心', cls: 'idol', type: 'skill', rarity: 'starter', cost: 1, emote: '爱心小李.jpg', target: 'none',
    base: { blk: 6 }, up: { blk: 9 }, desc: v => `获得 ${v.blk} 点格挡。`, play: ctx => ctx.block(ctx.v.blk) });
  defCard({ id: 'i_call', name: '打 call', cls: 'idol', type: 'skill', rarity: 'starter', cost: 0, emote: '打call.png', target: 'none', exhaust: true,
    base: { fans: 3 }, up: { fans: 4 }, desc: v => `额外获得 ${v.fans} 点粉丝，抽 1 张牌。消耗。`, play: ctx => { ctx.fans(ctx.v.fans); ctx.draw(1); } });
  defCard({ id: 'i_beam', name: '爱心光束', cls: 'idol', type: 'attack', rarity: 'starter', cost: 2, emote: '变身偶像李.gif', target: 'enemy',
    base: { dmg: 5, per: 2 }, up: { dmg: 7, per: 3 }, desc: v => `粉丝 +1，再造成 ${v.dmg} + 粉丝×${v.per} 点伤害。`,
    now: (v, r) => ({ dmg: v.dmg + r.fans * v.per }),
    play: ctx => ctx.attack(ctx.target, ctx.v.dmg + ctx.fansValue() * ctx.v.per) });
  defCard({ id: 'i_glow', name: '荧光应援', cls: 'idol', type: 'attack', rarity: 'common', cost: 1, emote: '点赞李.jpg', target: 'enemy',
    base: { dmg: 7, fans: 2 }, up: { dmg: 10, fans: 2 }, desc: v => `造成 ${v.dmg} 点伤害，额外获得 ${v.fans} 点粉丝。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); ctx.fans(ctx.v.fans); } });
  defCard({ id: 'i_handshake', name: '握手会', cls: 'idol', type: 'skill', rarity: 'common', cost: 1, emote: '可爱李.jpg', target: 'none',
    base: { blk: 3, div: 4 }, up: { blk: 4, div: 3 }, desc: v => `粉丝 +1，所有友方再获得 ${v.blk} + 粉丝÷${v.div} 点格挡，舍去小数。`,
    now: (v, r) => ({ blk: v.blk + Math.floor(r.fans / v.div) }),
    play: ctx => ctx.blockAll(ctx.v.blk + Math.floor(ctx.fansValue() / ctx.v.div)) });
  defCard({ id: 'i_cheer', name: '打气', cls: 'idol', type: 'skill', rarity: 'common', cost: 1, emote: '脸红李.jpg', target: 'ally',
    base: { blk: 4 }, up: { blk: 7 }, desc: v => `一名友方获得 ${v.blk} 点格挡并抽 1 张牌（可选自己；目标不是你时，改为其下回合多抽 1 张牌）。`,
    play: ctx => { ctx.blockFor(ctx.ally, ctx.v.blk); ctx.drawFor(ctx.ally, 1); } });
  defCard({ id: 'i_slogan', name: '应援口号', cls: 'idol', type: 'skill', rarity: 'common', cost: 0, emote: 'wink_.jpg', target: 'none',
    base: { blk: 3, fans: 2 }, up: { blk: 4, fans: 3 }, desc: v => `所有友方获得 ${v.blk} 点格挡，额外获得 ${v.fans} 点粉丝。`,
    play: ctx => { ctx.blockAll(ctx.v.blk); ctx.fans(ctx.v.fans); } });
  defCard({ id: 'i_light', name: '舞台灯光', cls: 'idol', type: 'skill', rarity: 'uncommon', cost: 1, emote: '帅李.jpg', target: 'none',
    base: { vuln: 2, fans: 2 }, up: { vuln: 3, fans: 2 }, desc: v => `所有敌人获得 ${v.vuln} 层易伤，额外获得 ${v.fans} 点粉丝。`,
    play: ctx => { ctx.applyAll({ vuln: ctx.v.vuln }); ctx.fans(ctx.v.fans); } });
  defCard({ id: 'i_chorus', name: '粉丝合唱', cls: 'idol', type: 'skill', rarity: 'uncommon', cost: 1, emote: '可爱小李_李泡泡冲撞.gif', target: 'none',
    base: { str: 1 }, up: { str: 2 }, desc: v => `所有友方获得 ${v.str} 点力量。`,
    play: ctx => ctx.buffAll({ strength: ctx.v.str }) });
  defCard({ id: 'i_shine', name: '闪耀登场', cls: 'idol', type: 'attack', rarity: 'uncommon', cost: 1, emote: '吃瓜小李.jpg', target: 'enemy',
    base: { dmg: 5, div: 2 }, up: { dmg: 7, div: 2 }, desc: v => `粉丝 +1，再造成 ${v.dmg} + 粉丝÷${v.div} 点伤害，舍去小数。抽 1 张牌。`,
    now: (v, r) => ({ dmg: v.dmg + Math.floor(r.fans / v.div) }),
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg + Math.floor(ctx.fansValue() / ctx.v.div)); ctx.draw(1); } });
  defCard({ id: 'i_encore', name: '安可返场', cls: 'idol', type: 'skill', rarity: 'uncommon', cost: 1, emote: '谢谢你.png', target: 'ally', exhaust: true,
    base: { energy: 1, draw: 1, fans: 2 }, up: { energy: 1, draw: 1, fans: 3 }, desc: v => `一名友方获得 ${v.energy} 点能量并抽 ${v.draw} 张牌（可选自己；目标不是你时，改为其下回合生效）；你额外获得 ${v.fans} 点粉丝。消耗。`,
    play: ctx => { ctx.energyFor(ctx.ally, ctx.v.energy); ctx.drawFor(ctx.ally, ctx.v.draw); ctx.fans(ctx.v.fans); } });
  defCard({ id: 'i_super', name: '超级偶像', cls: 'idol', type: 'power', rarity: 'rare', cost: 1, emote: 'wink.png', target: 'none',
    base: { fans: 3 }, up: { fans: 5 }, desc: v => `额外获得 ${v.fans} 点粉丝。本场战斗中，之后每次获得粉丝都多得 1 点（多张可叠加）。`,
    play: ctx => { ctx.fans(ctx.v.fans); ctx.p.flags.extraFans = (ctx.p.flags.extraFans || 0) + 1; } });
  defCard({ id: 'i_concert', name: '万人演唱会', cls: 'idol', type: 'attack', rarity: 'rare', cost: 2, emote: '惊讶_打歌服_.gif', target: 'none',
    base: { dmg: 8, per: 1 }, up: { dmg: 12, per: 1 }, desc: v => `粉丝 +1，再对所有敌人造成 ${v.dmg} + 粉丝×${v.per} 点伤害。`,
    now: (v, r) => ({ dmg: v.dmg + r.fans * v.per }),
    play: ctx => ctx.attackAll(ctx.v.dmg + ctx.fansValue() * ctx.v.per) });

  // ---- 摸鱼术士 ----
  defCard({ id: 'w_bolt', name: '摸鱼飞弹', cls: 'warlock', type: 'attack', rarity: 'starter', cost: 1, emote: '摸鱼.jpg', target: 'enemy',
    base: { dmg: 5, poison: 2 }, up: { dmg: 6, poison: 3 }, desc: v => `造成 ${v.dmg} 点伤害，施加 ${v.poison} 层毒。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); ctx.poison(ctx.target, ctx.v.poison); } });
  defCard({ id: 'w_paddle', name: '划水', cls: 'warlock', type: 'skill', rarity: 'starter', cost: 1, emote: 'other_转圈圈.gif', target: 'none',
    base: { blk: 5 }, up: { blk: 8 }, desc: v => `获得 ${v.blk} 点格挡。`, play: ctx => ctx.block(ctx.v.blk) });
  defCard({ id: 'w_blame', name: '甩锅', cls: 'warlock', type: 'skill', rarity: 'starter', cost: 1, emote: 'other_鼓脸.gif', target: 'enemy',
    base: { weak: 2, insight: 1 }, up: { weak: 3, insight: 1 }, desc: v => `施加 ${v.weak} 层虚弱，额外获得 ${v.insight} 点灵感。`,
    play: ctx => { ctx.apply(ctx.target, { weak: ctx.v.weak }); ctx.insight(ctx.v.insight); } });
  defCard({ id: 'w_slack', name: '摆烂', cls: 'warlock', type: 'skill', rarity: 'starter', cost: 0, emote: '挂机.png', target: 'none', exhaust: true,
    base: { blk: 4 }, up: { blk: 6 }, desc: v => `获得 ${v.blk} 点格挡，抽 1 张牌。消耗。`, play: ctx => { ctx.block(ctx.v.blk); ctx.draw(1); } });
  defCard({ id: 'w_omen', name: '摸鱼奥义', cls: 'warlock', type: 'attack', rarity: 'starter', cost: 1, emote: 'other_嚼大果.gif', target: 'enemy',
    base: { dmg: 3, per: 3, poison: 1 }, up: { dmg: 4, per: 4, poison: 2 }, desc: v => `造成 ${v.dmg} + 灵感×${v.per} 点伤害，施加 ${v.poison} + 灵感×1 层毒，然后灵感清零。`,
    now: (v, r) => ({ dmg: v.dmg + r.insight * v.per }),
    play: ctx => { const c = ctx.takeInsight(); ctx.attack(ctx.target, ctx.v.dmg + c * ctx.v.per); ctx.poison(ctx.target, ctx.v.poison + c); } });
  defCard({ id: 'w_spit', name: '毒液喷溅', cls: 'warlock', type: 'skill', rarity: 'common', cost: 1, emote: '略略略.jpg', target: 'none',
    base: { poison: 4 }, up: { poison: 5 }, desc: v => `对所有敌人施加 ${v.poison} 层毒。`, play: ctx => ctx.poisonAll(ctx.v.poison) });
  defCard({ id: 'w_notes', name: '摸鱼心得', cls: 'warlock', type: 'skill', rarity: 'common', cost: 1, emote: '思考.png', target: 'none',
    base: { draw: 1, insight: 2 }, up: { draw: 2, insight: 2 }, desc: v => `抽 ${v.draw} 张牌，额外获得 ${v.insight} 点灵感。`,
    play: ctx => { ctx.draw(ctx.v.draw); ctx.insight(ctx.v.insight); } });
  defCard({ id: 'w_saltfish', name: '咸鱼突刺', cls: 'warlock', type: 'attack', rarity: 'common', cost: 1, emote: '小豆_小豆无语.jpg', target: 'enemy',
    base: { dmg: 7, bonus: 5 }, up: { dmg: 9, bonus: 6 }, desc: v => `造成 ${v.dmg} 点伤害。目标身上有毒时，再加 ${v.bonus} 点。`,
    play: ctx => { const extra = ctx.target.poison > 0 ? ctx.v.bonus : 0; ctx.attack(ctx.target, ctx.v.dmg + extra); } });
  defCard({ id: 'w_nap', name: '打盹', cls: 'warlock', type: 'skill', rarity: 'common', cost: 1, emote: '小豆无语.gif', target: 'none',
    base: { blk: 4 }, up: { blk: 7 }, desc: v => `获得 ${v.blk} 点格挡，抽 1 张牌。`, play: ctx => { ctx.block(ctx.v.blk); ctx.draw(1); } });
  defCard({ id: 'w_curse', name: '背锅', cls: 'warlock', type: 'skill', rarity: 'uncommon', cost: 1, emote: '小豆_黑.jpg', target: 'enemy',
    base: { weak: 2, vuln: 1 }, up: { weak: 3, vuln: 2 }, desc: v => `施加 ${v.weak} 层虚弱和 ${v.vuln} 层易伤。`,
    play: ctx => ctx.apply(ctx.target, { weak: ctx.v.weak, vuln: ctx.v.vuln }) });
  defCard({ id: 'w_barrier', name: '摸鱼结界', cls: 'warlock', type: 'skill', rarity: 'uncommon', cost: 1, emote: '只是旋转.gif', target: 'none',
    base: { blk: 3, poison: 2 }, up: { blk: 4, poison: 3 }, desc: v => `所有友方获得 ${v.blk} 点格挡，对所有敌人施加 ${v.poison} 层毒。`,
    play: ctx => { ctx.blockAll(ctx.v.blk); ctx.poisonAll(ctx.v.poison); } });
  defCard({ id: 'w_overtime', name: '加班', cls: 'warlock', type: 'attack', rarity: 'uncommon', cost: 2, emote: '晚安.png', target: 'enemy',
    base: { dmg: 12 }, up: { dmg: 16 }, desc: v => `造成 ${v.dmg} 点伤害。击倒目标时，获得 1 点能量并抽 2 张牌。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); if (ctx.target.hp <= 0) { ctx.energy(1); ctx.draw(2); } } });
  defCard({ id: 'w_catalyze', name: '毒素催化', cls: 'warlock', type: 'skill', rarity: 'uncommon', cost: 1, emote: '炒菜.png', target: 'none',
    base: { add: 2 }, up: { add: 3 }, desc: v => `所有敌人的毒 +${v.add} 层，然后立刻各受一次等于毒层数的伤害，层数不减。`,
    play: ctx => { ctx.aliveEnemies().forEach(e => { ctx.poison(e, ctx.v.add); ctx.triggerPoison(e); }); } });
  defCard({ id: 'w_loop', name: '灵感循环', cls: 'warlock', type: 'skill', rarity: 'uncommon', cost: 1, emote: 'GIF_看管人只会害了你_不要看管人啦.gif', target: 'none',
    base: { draw: 2, insight: 1 }, up: { draw: 3, insight: 1 }, desc: v => `抽 ${v.draw} 张牌，额外获得 ${v.insight} 点灵感。`,
    play: ctx => { ctx.draw(ctx.v.draw); ctx.insight(ctx.v.insight); } });
  defCard({ id: 'w_dark', name: '黑化', cls: 'warlock', type: 'power', rarity: 'rare', cost: 2, emote: '黑条遮眼.jpeg', target: 'none',
    base: { insight: 3, bonus: 2 }, up: { insight: 4, bonus: 3 }, desc: v => `额外获得 ${v.insight} 点灵感。本场战斗中，每次施加毒额外 +${v.bonus} 层，且敌人的毒不再自然减少（多张可叠加）。`,
    play: ctx => { ctx.insight(ctx.v.insight); ctx.p.flags.poisonBonus = (ctx.p.flags.poisonBonus || 0) + ctx.v.bonus; ctx.p.flags.poisonNoDecay = true; } });
  defCard({ id: 'w_field', name: '摆烂领域', cls: 'warlock', type: 'skill', rarity: 'rare', cost: 2, emote: '熊猫_没眼看.jpg', target: 'none',
    base: { weak: 1, vuln: 1, poison: 3 }, up: { weak: 2, vuln: 2, poison: 3 }, desc: v => `所有敌人获得 ${v.weak} 层虚弱、${v.vuln} 层易伤和 ${v.poison} 层毒。`,
    play: ctx => ctx.applyAll({ weak: ctx.v.weak, vuln: ctx.v.vuln, poison: ctx.v.poison }) });
  defCard({ id: 'w_fishking', name: '摸鱼大魔王', cls: 'warlock', type: 'attack', rarity: 'rare', cost: 2, emote: '挂机.png', target: 'enemy',
    base: { dmg: 9, poison: 5, draw: 1 }, up: { dmg: 12, poison: 6, draw: 1 }, desc: v => `造成 ${v.dmg} 点伤害，施加 ${v.poison} 层毒，抽 ${v.draw} 张牌。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); ctx.poison(ctx.target, ctx.v.poison); ctx.draw(ctx.v.draw); } });

  // ---- 奶龙守卫 ----
  defCard({ id: 'g_sweep', name: '龙尾扫', cls: 'guardian', type: 'attack', rarity: 'starter', cost: 1, emote: '奶熊.jpg', target: 'enemy',
    base: { dmg: 6 }, up: { dmg: 9 }, desc: v => `造成 ${v.dmg} 点伤害。`, play: ctx => ctx.attack(ctx.target, ctx.v.dmg) });
  defCard({ id: 'g_shield', name: '奶龙护盾', cls: 'guardian', type: 'skill', rarity: 'starter', cost: 1, emote: 'cute_白色奶龙.jpeg', target: 'none',
    base: { blk: 5 }, up: { blk: 8 }, desc: v => `获得 ${v.blk} 点格挡。`, play: ctx => ctx.block(ctx.v.blk) });
  defCard({ id: 'g_cover', name: '援护', cls: 'guardian', type: 'skill', rarity: 'starter', cost: 1, emote: '啵啵小熊.gif', target: 'ally',
    base: { blk: 6 }, up: { blk: 9 }, desc: v => `一名友方获得 ${v.blk} 点格挡（可选自己）。`, play: ctx => ctx.blockFor(ctx.ally, ctx.v.blk) });
  defCard({ id: 'g_taunt', name: '龙之示威', cls: 'guardian', type: 'skill', rarity: 'starter', cost: 1, emote: '嚣张.jpg', target: 'none',
    base: { blk: 4 }, up: { blk: 6 }, desc: v => `本回合敌人的单体攻击只会指向你。获得 ${v.blk} 点格挡。`,
    play: ctx => { ctx.taunt(); ctx.block(ctx.v.blk); } });
  defCard({ id: 'g_iron', name: '铁壁', cls: 'guardian', type: 'skill', rarity: 'common', cost: 1, emote: '睡衣小熊.jpg', target: 'none',
    base: { blk: 5, thorns: 1 }, up: { blk: 8, thorns: 2 }, desc: v => `获得 ${v.blk} 点格挡和 ${v.thorns} 点荆棘。`,
    play: ctx => { ctx.block(ctx.v.blk); ctx.buff({ thorns: ctx.v.thorns }); } });
  defCard({ id: 'g_claw', name: '龙爪拍击', cls: 'guardian', type: 'attack', rarity: 'common', cost: 1, emote: '可爱捏.png', target: 'enemy',
    base: { dmg: 5, blk: 3 }, up: { dmg: 7, blk: 4 }, desc: v => `造成 ${v.dmg} 点伤害，获得 ${v.blk} 点格挡。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); ctx.block(ctx.v.blk); } });
  defCard({ id: 'g_armor', name: '反伤甲', cls: 'guardian', type: 'skill', rarity: 'common', cost: 1, emote: '百合熊_.jpg', target: 'none',
    base: { thorns: 2 }, up: { thorns: 4 }, desc: v => `获得 ${v.thorns} 点荆棘。`, play: ctx => ctx.buff({ thorns: ctx.v.thorns }) });
  defCard({ id: 'g_wall', name: '坚如磐石', cls: 'guardian', type: 'skill', rarity: 'common', cost: 2, emote: '不可估量.png', target: 'none',
    base: { blk: 12 }, up: { blk: 16 }, desc: v => `获得 ${v.blk} 点格挡。`, play: ctx => ctx.block(ctx.v.blk) });
  defCard({ id: 'g_guardall', name: '守护队友', cls: 'guardian', type: 'skill', rarity: 'uncommon', cost: 1, emote: '熊猫卖萌.jpg', target: 'none',
    base: { blk: 5 }, up: { blk: 7 }, desc: v => `所有友方获得 ${v.blk} 点格挡。`, play: ctx => ctx.blockAll(ctx.v.blk) });
  defCard({ id: 'g_charge', name: '奶龙冲锋', cls: 'guardian', type: 'attack', rarity: 'uncommon', cost: 2, emote: '熊猫_不想玩啦！.jpg', target: 'enemy',
    base: { dmg: 12 }, up: { dmg: 16 }, desc: v => `造成 ${v.dmg} + 格挡 点伤害，然后自己的格挡减半。`,
    now: (v, r) => ({ dmg: v.dmg + r.block }),
    play: ctx => { const bonus = ctx.p.block; ctx.attack(ctx.target, ctx.v.dmg + bonus); ctx.p.block = Math.floor(ctx.p.block / 2); } });
  defCard({ id: 'g_burst', name: '荆棘爆发', cls: 'guardian', type: 'attack', rarity: 'uncommon', cost: 1, emote: '烦.jpg', target: 'enemy',
    base: { dmg: 4, per: 2 }, up: { dmg: 6, per: 2 }, desc: v => `造成 ${v.dmg} + 荆棘×${v.per} 点伤害。`,
    now: (v, r) => ({ dmg: v.dmg + r.thorns * v.per }),
    play: ctx => ctx.attack(ctx.target, ctx.v.dmg + (ctx.p.thorns || 0) * ctx.v.per) });
  defCard({ id: 'g_absolute', name: '绝对守护', cls: 'guardian', type: 'skill', rarity: 'uncommon', cost: 2, emote: '熊猫_妈妈（1）！.jpg', target: 'none',
    base: { blkAll: 6, thorns: 1 }, up: { blkAll: 9, thorns: 2 }, desc: v => `所有友方获得 ${v.blkAll} 点格挡，你获得 ${v.thorns} 点荆棘。`,
    play: ctx => { ctx.blockAll(ctx.v.blkAll); ctx.buff({ thorns: ctx.v.thorns }); } });
  defCard({ id: 'g_regen', name: '奶龙再生', cls: 'guardian', type: 'skill', rarity: 'uncommon', cost: 2, emote: '摸摸耳朵.jpg', target: 'none',
    base: { heal: 6, blk: 5 }, up: { heal: 9, blk: 7 }, desc: v => `回复 ${v.heal} 点生命，获得 ${v.blk} 点格挡。`,
    play: ctx => { ctx.heal(ctx.v.heal); ctx.block(ctx.v.blk); } });
  defCard({ id: 'g_form', name: '龙王形态', cls: 'guardian', type: 'power', rarity: 'rare', cost: 3, emote: '3D_爱上我可是会似的哦.jpg', target: 'none',
    base: { str: 2, dex: 1 }, up: { str: 3, dex: 2 }, desc: v => `获得 ${v.str} 点力量和 ${v.dex} 点敏捷。`,
    play: ctx => ctx.buff({ strength: ctx.v.str, dex: ctx.v.dex }) });
  defCard({ id: 'g_aegis', name: '巨龙摆尾', cls: 'guardian', type: 'attack', rarity: 'rare', cost: 2, emote: '熊猫_爱心.jpg', target: 'none',
    base: { dmg: 14 }, up: { dmg: 18 }, desc: v => `对所有敌人造成 ${v.dmg} + 格挡 点伤害，自己的格挡不会减少。`,
    now: (v, r) => ({ dmg: v.dmg + r.block }),
    play: ctx => ctx.attackAll(ctx.v.dmg + ctx.p.block) });
  defCard({ id: 'g_titan', name: '不动如山', cls: 'guardian', type: 'power', rarity: 'rare', cost: 1, emote: '禁止_.jpg', target: 'none',
    base: { blk: 8 }, up: { blk: 11 }, desc: v => `获得 ${v.blk} 点格挡。本场战斗中，你的格挡不会在回合开始时减少。`,
    play: ctx => { ctx.p.flags.fullKeepBlock = true; ctx.block(ctx.v.blk); } });

  // ---- 通用 ----
  defCard({ id: 'n_milktea', name: '奶茶续命', cls: 'neutral', type: 'skill', rarity: 'common', cost: 1, emote: '蛋糕.jpg', target: 'none', exhaust: true,
    base: { heal: 4, blk: 2 }, up: { heal: 6, blk: 4 }, desc: v => `回复 ${v.heal} 点生命，获得 ${v.blk} 点格挡。消耗。`,
    play: ctx => { ctx.heal(ctx.v.heal); ctx.block(ctx.v.blk); } });
  defCard({ id: 'n_poke', name: '摸一下', cls: 'neutral', type: 'attack', rarity: 'common', cost: 0, emote: '耳朵飞飞.jpg', target: 'enemy',
    base: { dmg: 3 }, up: { dmg: 5 }, desc: v => `造成 ${v.dmg} 点伤害。`, play: ctx => ctx.attack(ctx.target, ctx.v.dmg) });
  defCard({ id: 'n_peek', name: '观众围观', cls: 'neutral', type: 'skill', rarity: 'uncommon', cost: 1, emote: '只是在看你_扶脸_.gif', target: 'none',
    base: { draw: 2 }, up: { draw: 3 }, desc: v => `抽 ${v.draw} 张牌。`, play: ctx => ctx.draw(ctx.v.draw) });
  defCard({ id: 'n_ad', name: '广告弹窗', cls: 'neutral', type: 'attack', rarity: 'common', cost: 1, emote: '小电视_摇摇晃晃.jpg', target: 'enemy',
    base: { dmg: 8, gold: 15 }, up: { dmg: 11, gold: 20 }, desc: v => `造成 ${v.dmg} 点伤害。用它击倒目标时，获得 ${v.gold} 金币。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); if (ctx.target.hp <= 0) ctx.gold(ctx.v.gold); } });
  defCard({ id: 'n_charge', name: '充电宝', cls: 'neutral', type: 'skill', rarity: 'uncommon', cost: 0, emote: '举手.jpg', target: 'none', exhaust: true,
    base: { energy: 1 }, up: { energy: 1, draw: 1 }, desc: v => `获得 ${v.energy} 点能量${v.draw ? `，抽 ${v.draw} 张牌` : ''}。消耗。`,
    play: ctx => { ctx.energy(ctx.v.energy); if (ctx.v.draw) ctx.draw(ctx.v.draw); } });

  // N6 起开局塞进牌组的废牌：占手牌，打不出，也不能强化，可以在商店移除
  defCard({ id: 'x_past', name: '黑历史', cls: 'neutral', type: 'curse', rarity: 'starter', cost: 99, emote: '耳朵耳朵.jpg', target: 'none',
    base: {}, up: {}, desc: () => '打不出。可以在商店移除。', play: () => {} });

  // 目标身上有毒时伤害更高，只有指定目标后才算得准
  CARDS.w_saltfish.hitBase = (v, e) => v.dmg + (e.poison > 0 ? v.bonus : 0);

  const CARD_IDS = Object.keys(CARDS);
  const STARTER_IDS = CARD_IDS.filter(id => CARDS[id].rarity === 'starter');
  const REWARD_IDS = CARD_IDS.filter(id => CARDS[id].rarity !== 'starter');
  const REWARD_BY_CLASS = { neutral: REWARD_IDS.filter(id => CARDS[id].cls === 'neutral') };
  CLASS_IDS.forEach(c => { REWARD_BY_CLASS[c] = REWARD_IDS.filter(id => CARDS[id].cls === c); });

  function cardInstValues(inst) {
    const def = CARDS[inst.id];
    return Object.assign({}, def.base, inst.upgraded ? def.up : {});
  }
  function cardInstName(inst) {
    const def = CARDS[inst.id];
    return inst.upgraded ? def.name + '+' : def.name;
  }
  function cardInstDesc(inst) {
    const def = CARDS[inst.id];
    const v = cardInstValues(inst);
    return typeof def.desc === 'function' ? def.desc(v) : String(def.desc || '');
  }
  function cardInstBaseCost(inst) {
    const def = CARDS[inst.id];
    if (inst.upgraded && def.up && def.up.cost !== undefined) return def.up.cost;
    return def.cost;
  }
  function isCurse(inst) { return CARDS[inst.id].type === 'curse'; }
  function canUpgrade(inst) { return !inst.upgraded && !isCurse(inst); }
  function makeCardInst(run, cardId, upgraded) {
    if (!CARDS[cardId]) throw new Error('未知卡牌: ' + cardId);
    return { uid: run.cardSeq++, id: cardId, upgraded: !!upgraded };
  }
  function cardRarityScore(rarity) { return rarity === 'rare' ? 3 : rarity === 'uncommon' ? 2 : rarity === 'common' ? 1 : 0; }

  // 卡牌彩蛋 / 梗（来自本地弹幕库、P-SP 设定与萌百）
  const CARD_FLAVORS = {
    b_punch: '剑太快，连弹幕都追不上。',
    b_guard: '先抱紧自己，再抱紧妈妈宝宝老公主人。',
    b_flurry: '急急急急急——只要出剑够快，焦虑就追不上我。',
    b_stoke: '别催，在蓄了在蓄了。',
    b_charge: '蓄力五分钟，出剑一秒钟。',
    b_whirl: '前有狗熊蹭树，今有熊猫蹭墙。',
    b_parry: '你骂我？我记小本本上了。',
    b_twin: '好东汐的默契：一个眼神，两刀到位。',
    b_roar: '不许乳奈！不许乳豆！',
    b_shoulder: '铁山靠，靠的就是一个硬气。',
    b_barrage: '剑多不压身，乱砍也是艺术。',
    b_qi: '气功变剑气，版本更新了。',
    b_burst: '剑意上来了，谁都别拦我！',
    b_finish: '最后一剑，收工下班。',
    i_stick: 'lovely 一响，众星进场。',
    i_heart: '比心是工作，嘴硬是生活。',
    i_call: '打 call 可以，别掐残Tony输氧管。',
    i_beam: 'kirakira 的眼睛会发射爱心。',
    i_glow: '荧光棒挥起来，秧歌星集合！',
    i_handshake: '握到手软，也不能放开。',
    i_cheer: '别怕，Kimo熊给你打气！',
    i_slogan: '妈妈宝宝老公主人！',
    i_light: '灯光一打，过期女大也能发光。',
    i_chorus: '粉丝合唱：今天七要嫁给塔！',
    i_shine: '阳光女大！阳光女大！',
    i_encore: '安可！再来一首《好き！雪！本気マジック》！',
    i_super: '目标是苏啪偶像虚拟艺人！',
    i_concert: '万人 KTV，人形唢呐主唱大璃。',
    w_bolt: '上班摸鱼，下班也摸鱼。',
    w_paddle: '带薪划水，是打工人的浪漫。',
    w_blame: '怎么不早说！要你管！',
    w_slack: '摆烂是一种态度，过期女大也能躺。',
    w_omen: '摸鱼摸到最后，鱼都成精了。',
    w_spit: '喷子虽迟但到，毒舌先行。',
    w_notes: '摸鱼心得：先喝无糖可乐。',
    w_saltfish: '咸鱼翻身，还是咸鱼，但会突刺。',
    w_nap: '小睡一会儿，梦里还在直播。',
    w_curse: '这锅我不背……好吧我背。',
    w_barrier: '结界一开，残Tony也别想派活。',
    w_overtime: '加班？不存在的，除非有加班费。',
    w_catalyze: '星星之火，可以煮鱼。',
    w_loop: '心理学：你的灵感其实来自 deadline。',
    w_dark: '黑化吧，反正明天还要直播。',
    w_field: '领域展开：大家一起摆烂！',
    w_fishking: '摸鱼大魔王，打工人的顶点。',
    g_sweep: '小黑龙的尾巴一甩，社恐都吓没了。',
    g_shield: '奶龙护盾，安全感拉满。',
    g_cover: '小七护你，未婚七放心。',
    g_taunt: '看我！不准看别人！',
    g_iron: '铁壁防御，社交恐惧专用。',
    g_claw: '礼墨被逼急了也会挠人。',
    g_armor: '谁打我，我就弹幕骂谁。',
    g_wall: '岩石般稳定，就是不动如山。',
    g_guardall: '礼墨溶于空气，但会护住同伴。',
    g_charge: '奶龙冲锋，撞翻一切不开心。',
    g_burst: '玫瑰有刺，奶龙有荆棘。',
    g_absolute: '别怕，启动绝对守护！',
    g_regen: '吸一口昏睡香薰，复活一下。',
    g_form: '龙王形态：阳光女大（社恐版）！',
    g_aegis: '摆尾清场，秧歌星全体退后。',
    g_titan: '不动如山，连残Tony都喊不动。',
    n_milktea: '奶茶续命，续的是命也是糖分。',
    n_poke: '我就摸一下，真的只摸一下。',
    n_peek: '弹幕已经围观到下一集了。',
    n_ad: '广告招租：秧歌星、龙秘宝、晚安云、Kimo熊、未婚七都来投。',
    n_charge: '充电宝给手机，也给自己充点电。',
  };
  Object.keys(CARD_FLAVORS).forEach(function (id) {
    if (CARDS[id]) CARDS[id].flavor = CARD_FLAVORS[id];
  });

  // ---------------------------------------------------------------------------
  // 遗物（全队共享）
  // ---------------------------------------------------------------------------
  const RELICS = {};
  function defRelic(def) { RELICS[def.id] = def; }
  defRelic({ id: 'r_glove', name: '剑穗挂件', rarity: 'starter', emote: '拳击熊猫.gif', price: 0, desc: '战斗开始时所有友方获得 2 点连击。' });
  defRelic({ id: 'r_stick', name: '荧光棒', rarity: 'starter', emote: 'kira李_.jpg', price: 0, desc: '每回合打出的第一张牌额外获得 1 点粉丝。' });
  defRelic({ id: 'r_fish', name: '咸鱼干', rarity: 'starter', emote: '摸鱼.jpg', price: 0, desc: '战斗开始时对所有敌人施加 2 层毒。' });
  defRelic({ id: 'r_shell', name: '奶龙壳', rarity: 'starter', emote: 'cute_白色奶龙.jpeg', price: 0, desc: '每回合开始时所有友方获得 3 点格挡。' });
  defRelic({ id: 'r_doll', name: '熊猫玩偶', rarity: 'common', emote: '熊猫_只是熊猫.jpg', price: 90, desc: '获得时：所有友方最大生命 +10 并回复 10 点生命。' });
  defRelic({ id: 'r_badge', name: 'Kimo熊粉丝牌', rarity: 'common', emote: '爱心小李.jpg', price: 90, desc: '战斗胜利后所有友方回复 4 点生命（Kimo熊的牌面）。' });
  defRelic({ id: 'r_trophy', name: '应援计分板', rarity: 'common', emote: '比耶.jpg', price: 90, desc: '战斗胜利额外获得 25 金币。' });
  defRelic({ id: 'r_piggy', name: 'kimo存钱罐', rarity: 'common', emote: 'kimo猪.jpg', price: 90, desc: '进入商店时获得 25 金币。' });
  defRelic({ id: 'r_cup', name: '昏睡香薰', rarity: 'common', emote: '香.png', price: 90, desc: '休整时额外回复 12 点生命（一觉睡到自然醒）。' });
  defRelic({ id: 'r_claw', name: '猫爪手套', rarity: 'common', emote: '咬牙切齿.png', price: 90, desc: '所有攻击牌每次命中额外造成 1 点伤害。' });
  defRelic({ id: 'r_mushroom', name: '毒蘑菇', rarity: 'common', emote: '神金.png', price: 90, desc: '每次施加毒时额外 +1 层。' });
  defRelic({ id: 'r_band', name: '弹幕护盾', rarity: 'common', emote: '好.png', price: 90, desc: '每回合打出第 4 张牌时，为该玩家提供 4 点格挡。' });
  defRelic({ id: 'r_shades', name: '黑条墨镜', rarity: 'uncommon', emote: '黑条遮眼.jpeg', price: 135, desc: '从第 2 回合起，每两回合多抽 1 张牌。' });
  defRelic({ id: 'r_clock', name: '熊猫闹钟', rarity: 'uncommon', emote: '熊猫闹钟.jpg', price: 135, desc: '每场战斗第一回合额外抽 2 张牌。' });
  defRelic({ id: 'r_egg', name: '金蛋', rarity: 'uncommon', emote: '炒菜.png', price: 135, desc: '战斗胜利额外获得 40 金币。' });
  defRelic({ id: 'r_helmet', name: '防弹头盔', rarity: 'uncommon', emote: '顶天立地.jpg', price: 135, desc: '战斗开始时所有友方获得 1 点敏捷。' });
  defRelic({ id: 'r_belt', name: '冠军腰带', rarity: 'uncommon', emote: '帅.jpg', price: 135, desc: '从第 1 回合起，每两回合为所有友方提供 3 点格挡。' });
  defRelic({ id: 'r_medkit', name: '安晚的医疗箱', rarity: 'uncommon', emote: '谢谢你.png', price: 135, desc: '战斗胜利后倒地友方以 50% 生命复活，其余友方额外回复 3 点生命（圣诞交换会同款）。' });
  defRelic({ id: 'r_map', name: '直播间地图', rarity: 'uncommon', emote: '点子生成中.jpg', price: 135, desc: '进入新的一幕时所有友方最大生命 +6，并回复 6 点生命。' });
  defRelic({ id: 'r_clover', name: '幸运四叶草', rarity: 'uncommon', emote: '熊猫是猫.jpg', price: 135, desc: '卡牌奖励多 1 个选项。' });
  defRelic({ id: 'r_amp', name: '人形唢呐', rarity: 'rare', emote: '打call.png', price: 185, desc: '战斗开始时所有友方获得 2 点力量（唢呐一响，秧歌星集合）。' });
  defRelic({ id: 'r_book', name: '表情包合集', rarity: 'rare', emote: '魔法熊猫.jpg', price: 185, desc: '每回合打出的第一张牌费用 -1。' });
  defRelic({ id: 'r_heart', name: '熊猫抱枕', rarity: 'rare', emote: '熊猫_妈妈（1）！.jpg', price: 185, desc: '获得时：所有友方最大生命 +18 并回复 18 点生命。' });
  defRelic({ id: 'r_bottle', name: '无糖可乐', rarity: 'boss', emote: '举手.jpg', price: 0, desc: '所有友方每回合能量 +1，但每回合少抽 1 张牌（无糖可乐不能处）。' });
  const RELIC_IDS = Object.keys(RELICS);
  const SHOP_RELIC_POOL = RELIC_IDS.filter(id => { const r = RELICS[id].rarity; return r === 'common' || r === 'uncommon' || r === 'rare'; });
  const ELITE_RELIC_POOL = SHOP_RELIC_POOL.slice();
  const BOSS_RELIC_POOL = RELIC_IDS.filter(id => { const r = RELICS[id].rarity; return r === 'boss' || r === 'rare'; });
  const RELIC_RARITY_WEIGHT = { common: 50, uncommon: 36, rare: 14 };

  // ---------------------------------------------------------------------------
  // 敌人
  // ---------------------------------------------------------------------------
  const ENEMIES = {
    slime: { id: 'slime', name: '小山猪', emote: 'card-rogue/foe-slime.webp', hp: 24, moves: [
      { name: '山猪冲撞', weight: 5, dmg: 6 },
      { name: '无糖可乐', weight: 3, dmg: 4, block: 5 },
      { name: '醉酒蓄力', weight: 2, block: 4, buffStr: 1 },
    ] },
    fishfan: { id: 'fishfan', name: '未婚七', emote: 'card-rogue/foe-fishfan.webp', hp: 20, moves: [
      { name: '催婚连环问', weight: 4, dmg: 5 },
      { name: '假装未婚', weight: 3, debuffWeak: 1 },
      { name: '随份子', weight: 2, block: 6 },
    ] },
    tv: { id: 'tv', name: '秧歌星', emote: 'card-rogue/foe-tv.webp', hp: 28, moves: [
      { name: '扭秧歌', weight: 4, dmg: 8 },
      { name: '事故现场', weight: 3, dmg: 4, debuffWeak: 1 },
      { name: '下地种田', weight: 2, block: 5, buffStr: 1 },
    ] },
    pandajing: { id: 'pandajing', name: '龙秘宝', emote: 'card-rogue/foe-pandajing.webp', hp: 34, moves: [
      { name: '死鬼~', weight: 4, dmg: 7 },
      { name: '社恐低气压', weight: 2, debuffVuln: 2 },
      { name: '瓜咪护体', weight: 2, block: 4, buffStr: 2 },
    ] },
    haqi: { id: 'haqi', name: '晚安云', emote: 'card-rogue/foe-haqi.webp', hp: 24, moves: [
      { name: '晚安轰炸', weight: 3, dmg: 3, debuffWeak: 1 },
      { name: '熬夜连击', weight: 4, dmg: 3, hits: 2 },
    ] },
    bear: { id: 'bear', name: 'Kimo熊', emote: 'card-rogue/foe-bear.webp', hp: 42, moves: [
      { name: 'Kimo熊抱', weight: 4, dmg: 9 },
      { name: '缩壳装死', weight: 2, block: 8, buffStr: 1 },
      { name: '拍打投喂', weight: 3, dmg: 5, block: 4 },
    ] },
    bao: { id: 'bao', name: '抱豹豹', emote: 'card-rogue/foe-bao.webp', hp: 30, moves: [
      { name: '海豹拍肚皮', weight: 4, dmg: 8 },
      { name: '豹怒砸琴', weight: 3, dmg: 4, debuffVuln: 1 },
      { name: '反乳豹宣言', weight: 2, debuffWeak: 2 },
    ] },
    boba: { id: 'boba', name: 'boba', emote: 'card-rogue/foe-boba.webp', hp: 38, moves: [
      { name: '波霸奶茶冲撞', weight: 4, dmg: 10 },
      { name: '温柔咏唱', weight: 2, debuffWeak: 1, debuffVuln: 1 },
      { name: '抱猫赖床', weight: 1, block: 6, buffStr: 2 },
      { name: '高音和声', weight: 2, dmg: 4, aoe: true },
    ] },
    elite_box: { id: 'elite_box', name: '秧歌星领舞', emote: 'card-rogue/foe-elite_box.webp', hp: 62, elite: true, moves: [
      { name: '应援连打', weight: 4, dmg: 4, hits: 3 },
      { name: '人形唢呐', weight: 2, dmg: 13 },
      { name: '狗熊蹭树', weight: 2, block: 10, buffStr: 1 },
      { name: '秧歌步', weight: 2, dmg: 7, debuffVuln: 1 },
    ] },
    elite_naolong: { id: 'elite_naolong', name: '龙秘宝头子', emote: 'card-rogue/foe-elite_naolong.webp', hp: 68, elite: true, moves: [
      { name: '死鬼音波', weight: 4, dmg: 11 },
      { name: '龙尾横扫', weight: 3, dmg: 6, hits: 2 },
      { name: '龙秘宝集合', weight: 2, block: 8, buffStr: 2 },
      { name: '社恐领域', weight: 1, debuffWeak: 2, debuffVuln: 1 },
    ] },
    elite_subway: { id: 'elite_subway', name: '晚安云学长', emote: 'card-rogue/foe-elite_subway.webp', hp: 80, elite: true, moves: [
      { name: '心理侧写', weight: 4, dmg: 11 },
      { name: '熬夜开黑', weight: 2, dmg: 5, aoe: true },
      { name: '考前焦虑', weight: 2, debuffWeak: 2, debuffVuln: 2 },
      { name: '摆烂小憩', weight: 1, block: 12, heal: 6 },
    ] },
    dancer: { id: 'dancer', name: '伴舞秧歌星', emote: 'card-rogue/foe-tv.webp', hp: 10, noActScale: true, moves: [
      { name: '伴舞', weight: 3, dmg: 3 },
      { name: '举手花', weight: 2, block: 5 },
    ] },
    boss_jiji: { id: 'boss_jiji', name: '东爱璃Lovely', emote: 'card-rogue/boss-dongaili.webp', hp: 135, boss: true, noActScale: true, trait: 'call',
      phase2: { str: 0, block: 0, summon: ['dancer', 'dancer'], text: '东爱璃掏出人形唢呐：秧歌星们，全体集合！' }, moves: [
        { name: '人形唢呐', weight: 4, dmg: 4, hits: 3 },
        { name: '大璃冲撞', weight: 3, dmg: 12 },
        { name: '秧歌步', weight: 2, dmg: 9, debuffWeak: 1 },
        { name: '种田系偶像', weight: 2, block: 8, buffStr: 1 },
        { name: '事故现场', weight: 1, dmg: 7, aoe: true, debuffVuln: 1 },
        { name: '全员合唱', weight: 2, phase: 2, dmg: 2, hits: 5 },
      ] },
    boss_sleep: { id: 'boss_sleep', name: '礼墨Sumi', emote: 'card-rogue/boss-limo.webp', hp: 215, boss: true, noActScale: true, trait: 'shy',
      phase2: { str: 2, block: 12, text: '礼墨被逼到社恐极限，死鬼病毒全面爆发！' }, moves: [
        { name: '死鬼~', weight: 4, dmg: 12, debuffWeak: 1 },
        { name: '龙尾横扫', weight: 3, dmg: 7, hits: 2 },
        { name: '社恐低气压', weight: 2, aoe: true, debuffWeak: 2, debuffVuln: 1 },
        { name: '躲进角落', weight: 2, dmg: 8, block: 10 },
        { name: '西瓜龙伪装', weight: 1, block: 16, heal: 8 },
        { name: '阳光女大形态', weight: 3, phase: 2, dmg: 9, hits: 2 },
      ] },
    boss_404: { id: 'boss_404', name: '安晚aWa', emote: 'card-rogue/boss-anwan.webp', hp: 330, boss: true, noActScale: true, trait: 'read',
      phase2: { str: 2, block: 12, text: '安晚开启终极心理学答辩：你的弱点我都看到了！' }, moves: [
        { name: '心理侧写', weight: 4, dmg: 16 },
        { name: '高速咏唱', weight: 3, dmg: 4, hits: 4 },
        { name: '赛博算命', weight: 2, dmg: 10, aoe: true, debuffWeak: 1 },
        { name: '破绽分析', weight: 2, dmg: 9, debuffVuln: 2 },
        { name: '小土豆护盾', weight: 1, block: 20, buffStr: 1 },
        { name: '过期女大补觉', weight: 1, block: 8, heal: 12 },
        { name: '读心暴击', weight: 3, phase: 2, dmg: 11, hits: 2 },
        { name: '破防一击', weight: 3, phase: 2, dmg: 22 },
      ] },
    boss_seki: { id: 'boss_seki', name: '星汐Seki', emote: 'card-rogue/boss-xingxi.webp', hp: 145, boss: true, noActScale: true, trait: 'cola',
      phase2: { str: 1, block: 8, text: '星汐进入山猪王模式：怎么不早说！要你管！' }, moves: [
        { name: '无糖可乐', every: 3, buffStr: 3 },
        { name: '山猪王冲撞', weight: 4, dmg: 14 },
        { name: '不耐烦', weight: 3, dmg: 9, block: 8 },
        { name: '七七宝贝', weight: 2, dmg: 8, aoe: true },
        { name: '游戏破防', weight: 2, dmg: 6, debuffVuln: 2 },
        { name: '山猪王暴走', weight: 3, phase: 2, dmg: 8, hits: 2 },
      ] },
    boss_haruka: { id: 'boss_haruka', name: '白神遥Haruka', emote: 'card-rogue/boss-haruka.webp', hp: 235, boss: true, noActScale: true, trait: 'nap',
      phase2: { str: 2, block: 12, text: '白神遥彻底清醒，黑魔遥觉醒：反乳豹宣言！' }, moves: [
        { name: '赖床', nap: true, buffStr: 1 },
        { name: '海豹拍肚皮', weight: 4, dmg: 16 },
        { name: '豹怒砸琴', weight: 3, dmg: 8, hits: 2 },
        { name: '被窝封印', weight: 2, dmg: 9, aoe: true, debuffWeak: 1 },
        { name: '抱抱充电', weight: 2, dmg: 10, heal: 8 },
        { name: '反乳豹宣言', weight: 1, block: 14, buffStr: 1 },
        { name: '黑魔遥觉醒', weight: 3, phase: 2, dmg: 21 },
      ] },
    boss_yuka: { id: 'boss_yuka', name: '北柚香Yuka', emote: 'card-rogue/boss-yuka.webp', hp: 220, boss: true, noActScale: true, trait: 'seize',
      phase2: { str: 2, block: 12, text: '北柚香合上小说：同学们，期末考试现在开始！' }, moves: [
        { name: '恶魔生态学', weight: 4, dmg: 11, debuffVuln: 1 },
        { name: '随堂测验', weight: 3, dmg: 5, hits: 3 },
        { name: '没收零食', weight: 2, dmg: 9, block: 9 },
        { name: '观察人类', weight: 2, debuffWeak: 2, buffStr: 1 },
        { name: '看小说摸鱼', weight: 1, block: 14, heal: 6 },
        { name: '期末考试', weight: 3, phase: 2, dmg: 13, aoe: true },
      ] },
    boss_shengge: { id: 'boss_shengge', name: '笙歌Shengge', emote: 'card-rogue/boss-shengge.webp', hp: 370, boss: true, noActScale: true, trait: 'song',
      phase2: { str: 2, block: 12, text: '笙歌收起温柔笑容：boba们，想你了牢塔！' }, moves: [
        { name: '起音', every: 3, at: 2, block: 12, charge: '高音爆发' },
        { name: '高音爆发', chained: true, dmg: 32, aoe: true },
        { name: '国风唱腔', weight: 4, dmg: 15 },
        { name: '高音连击', weight: 3, dmg: 6, hits: 3 },
        { name: 'boba 应援', weight: 2, block: 14, buffStr: 2 },
        { name: '塔宝护体', weight: 1, dmg: 8, block: 18 },
        { name: '抱猫补觉', weight: 1, block: 8, heal: 14 },
        { name: '想你了牢塔', weight: 3, phase: 2, dmg: 20, debuffVuln: 1 },
      ] },
  };
  // 首领的独有规则。count 是头顶标签上的数字，返回 null 就不显示数字
  const TRAITS = {
    limit: { name: '限号', hint: '每回合掉的生命有上限，你每出一张牌还要挨一针',
      count: function (e) { return Math.max(0, e.need - e.tn); },
      desc: function (e) { return '每回合最多失去 ' + e.need + ' 点生命，' + (e.tn < e.need ? '这回合还能打掉 ' + (e.need - e.tn) + ' 点' : '这回合已经打满了'); } },
    drip: { name: '打吊针', hint: '你每出一张牌都要挨一针',
      count: function (e) { return e.drip; },
      desc: function (e) { return '你每打出一张牌，受到 ' + e.drip + ' 点伤害，格挡能挡住。她每次「鸽鸽上线」，这个伤害 +1'; } },
    call: { name: '召集', hint: '半血时会叫来几只秧歌星',
      count: function () { return null; },
      desc: function (e) { return (e.phase >= 2 ? '一二三'[e.phase2.summon.length - 1].replace('二', '两') + '只秧歌星已经到场。' : '生命掉到一半时叫来' + '一二三'[e.phase2.summon.length - 1].replace('二', '两') + '只秧歌星' + (e.hard ? '，各带 ' + HARD_CALL + ' 点力量。' : '。')) + '打倒东爱璃，它们会跟着离场'; } },
    cola: { name: '可乐', hint: '每三回合喝一罐可乐，越拖越疼',
      count: function (e) { return (3 - e.turns % 3) % 3 || null; },
      desc: function (e) { const n = (3 - e.turns % 3) % 3; return '每三回合喝一罐无糖可乐，力量 +' + e.moves.find(function (m) { return m.every; }).buffStr + '。' + (n ? n + ' 回合后喝下一罐' : '这回合就喝'); } },
    shy: { name: '社恐', hint: '一回合出牌太多，她会不停加格挡',
      count: function (e, p) { return Math.max(0, SHY_FREE - (p && p.flags.cardsPlayedThisTurn || 0)); },
      desc: function (e, p) { const n = Math.max(0, SHY_FREE - (p && p.flags.cardsPlayedThisTurn || 0)); return '每名玩家一回合打出 ' + SHY_FREE + ' 张牌后，每再打出一张，她获得 ' + e.need + ' 点格挡。' + (n ? '这回合还能放心打 ' + n + ' 张' : '她已经警觉了'); } },
    nap: { name: '赖床', hint: '开场裹着被窝睡觉，打穿才会提前醒',
      count: function (e) { return e.asleep || null; },
      desc: function (e) { return e.asleep ? '裹着被窝睡觉，格挡不会清零，每回合力量 +1，' + e.asleep + ' 回合后自己醒。打穿格挡会提前惊醒她，她那回合只会发呆' : '已经醒了'; } },
    seize: { name: '没收', hint: '每回合没收你一张手牌，打疼她才还',
      count: function (e, p) { return p && p.seized ? Math.max(0, e.need - e.tn) : null; },
      desc: function (e, p) { return '每名玩家的回合开始时，没收一张手牌。这回合让她失去 ' + e.need + ' 点生命就立刻归还，否则回合结束时放进弃牌堆。' + (p && p.seized ? '现在没收了「' + cardInstName(p.seized) + '」，还差 ' + Math.max(0, e.need - e.tn) + ' 点' : '这回合没有被没收的牌'); } },
    read: { name: '读心', hint: '连着出同一类牌，她下次攻击更疼',
      count: function (e) { return e.read; },
      desc: function (e) { return '每当有玩家连着打出两张同类牌（攻击、技能或能力），读心 +1。每层让她的攻击伤害增加 ' + e.need + '%，她行动后清零'; } },
    song: { name: '高音', hint: '蓄力一回合后放大招，打够伤害能打断',
      count: function (e) { return e.intent && e.intent.move.chained ? Math.max(0, e.need - e.tn) : null; },
      desc: function (e) { return '每三回合起音一次，下一回合放出高音爆发。爆发前让她失去 ' + e.need + ' 点生命就能打断，' + (e.intent && e.intent.move.chained ? '现在还差 ' + Math.max(0, e.need - e.tn) + ' 点' : '起音后开始计算'); } },
  };
  const SHY_FREE = 3, SHY_BLOCK = 7, NAP_TURNS = 3, NAP_BLOCK = 45, SEIZE_NEED = 18, LUDI_LIMIT = 100, SONG_NEED = 46, READ_PCT = [12, 8, 6, 5];
  // N15 起首领特殊规则的加强倍数，限号是越低越难
  const HARD_NEED = { limit: 0.85, seize: 1.35, song: 1.3, shy: 1.4, read: 1.4 }, HARD_NAP = 1.3, HARD_CALL = 2;
  // 最终首领：第一回合体检，之后两招攻击、一次鸽鸽上线，循环
  ENEMIES.boss_ludi = { id: 'boss_ludi', name: '露蒂丝Rutice', emote: 'card-rogue/boss-ludi.webp', hp: 420, boss: true, noActScale: true, trait: 'limit', trait2: 'drip',
    moves: [
      { name: '全员体检', first: true, aoe: true, debuffWeak: 2, debuffVuln: 2, junk: 2 },
      { name: '鸽鸽上线', every: 3, at: 1, block: 10, buffStr: 1, dripUp: 1, cleanse: true },
      { name: '连环吊针', weight: 1, dmg: 5, hits: 3, aoe: true },
      { name: '露总查岗', weight: 1, dmg: 22, aoe: true },
    ] };
  const SHOP_CARD_PRICE = { common: 45, uncommon: 70, rare: 105 };
  const CARD_RARITY_WEIGHT = { common: 58, uncommon: 32, rare: 10 };

  // ---------------------------------------------------------------------------
  // 奇遇事件
  // ---------------------------------------------------------------------------
  const EVENTS = [
    { id: 'e_tea', name: '豆沙茶话会', emote: '可爱李.jpg', text: 'Kimo熊端来热茶和点心，邀请远征队歇歇脚：“妈妈宝宝老公主人，先喝口茶再打！”',
      options: [
        { label: '接受招待', hint: '全体回复 18 点生命', ai: 3, apply: (run, a) => { a.healAll(18); return '大家喝下热茶，感觉浑身暖暖的（Kimo熊表示很欣慰）。'; } },
        { label: '打包点心', hint: '全体最大生命 +6 并回复 6', ai: 2, apply: (run, a) => { a.addMaxHpAll(6, 6); return '把点心打包带走，全队最大生命提升了！'; } },
        { label: '留下买茶钱', hint: '获得 35 金币', ai: 2, apply: (run, a) => { a.gold(35); return '留下一点茶钱，Kimo熊硬塞回 35 金币。'; } },
      ] },
    { id: 'e_gacha', name: '表情包扭蛋机', emote: '小电视_摇摇晃晃.jpg', text: '一台还在闪烁的扭蛋机，里面似乎藏着稀有遗物，也可能只是普通零食。',
      options: [
        { label: '投币 20 金币', needGold:20, hint: '随机获得一件遗物（遗物已集齐则返还 50 金币）', ai: 3, apply: (run, a) => {
          a.gold(-20); const r = a.grantRelic('random');
          if (!r) { a.gold(50); return '扭蛋里是本幕限定贴纸，折现 50 金币返还。'; }
          return '扭蛋里掉出了遗物「' + r + '」！'; } },
        { label: '空手离开', hint: '获得 8 金币', ai: 1, apply: (run, a) => { a.gold(8); return '虽然没有扭蛋，但在地上捡到了 8 金币。'; } },
      ] },
    { id: 'e_panda', name: '迷路的熊猫', emote: '熊猫_不想玩啦！.jpg', text: '一只小熊猫举着“不知道直播间在哪”的牌子，眼泪汪汪地看着你们。',
      options: [
        { label: '送它回家', hint: '全体回复 10 生命，最大生命 +4', ai: 3, apply: (run, a) => { a.healAll(10); a.addMaxHpAll(4, 0); return '小熊猫的妈妈送来一筐竹笋表示感谢。'; } },
        { label: '请它吃竹子（15 金币）', needGold:15, hint: '随机获得一张卡牌', ai: 2, apply: (run, a) => { a.gold(-15); const c = a.grantRandomCard(); return c ? '吃饱的熊猫送了你一张卡牌「' + c + '」。' : '熊猫吃饱后开心地走了。'; } },
        { label: '顺走竹笋', hint: '获得 30 金币，全体失去 6 生命', ai: 1, apply: (run, a) => { a.gold(30); a.damageAll(6); return '你们顺走了竹笋，但心里有点不是滋味。'; } },
      ] },
    { id: 'e_dealer', name: '残Tony的副业', emote: 'card-rogue/npc-tony.webp', text: '残Tony戴着战术头盔从披萨盘后面探出头：“新手礼包？下次一定发。先来看看副业？”',
      options: [
        { label: '花 35 金币买新手礼包', needGold:35, hint: '随机获得一张卡牌并随机强化一张牌', ai: 3, apply: (run, a) => {
          a.gold(-35); const c = a.grantRandomCard(); const u = a.upgradeRandom(1);
          return '礼包里是「' + (c || '神秘卡牌') + '」' + (u.length ? '，还附赠对「' + u.join('、') + '」的顿悟！' : '。') + '残Tony：这次真发了。'; } },
        { label: '花 40 金币抽一个披萨盘', needGold:40, hint: '随机获得一件遗物（遗物已集齐则返还 60 金币）', ai: 2, apply: (run, a) => {
          a.gold(-40); const r = a.grantRelic('random');
          if (!r) { a.gold(60); return '披萨盘是空的，残Tony赔了你 60 金币：“你试个锤子！”'; }
          return '披萨盘里是遗物「' + r + '」！白射手表示这很合理。'; } },
        { label: '看看就走', hint: '获得 10 金币', ai: 1, apply: (run, a) => { a.gold(10); return '残Tony塞给你 10 金币路费：“不许略残Tony！”'; } },
      ] },
    { id: 'e_storm', name: '弹幕风暴', emote: '小豆无语.gif', text: '直播间突然涌入大量节奏弹幕：秧歌星、龙秘宝、晚安云、Kimo熊和未婚七吵成一团，屏幕都快看不清了。',
      options: [
        { label: '硬扛弹幕', hint: '全体失去 8 生命，获得 30 金币与一张随机卡牌', ai: 2, apply: (run, a) => {
          a.damageAll(8); a.gold(30); const c = a.grantRandomCard();
          return '你们顶着弹幕打完广告，获得报酬' + (c ? '和卡牌「' + c + '」' : '') + '，弹幕直呼“kimo熊好有面子”。'; } },
        { label: '关闭弹幕', hint: '全体回复 12 生命', ai: 3, apply: (run, a) => { a.healAll(12); return '世界清静了，大家的心情和伤口都好了不少。'; } },
      ] },
    { id: 'e_gym', name: '礼墨的社恐剑道馆', emote: 'card-rogue/face-limo.webp', text: '小黑龙礼墨躲在剑道馆门后小声说：“死鬼~来都来了，练两组？”',
      options: [
        { label: '报名特训', hint: '全体失去 5 生命，随机强化两张牌', ai: 3, apply: (run, a) => {
          a.damageAll(5); const u = a.upgradeRandom(2);
          return u.length ? '挥汗如雨！礼墨小声说“死鬼~”，「' + u.join('」「') + '」变强了。' : '练得酣畅淋漓，可惜没有可强化的牌。'; } },
        { label: '做做拉伸', hint: '全体回复 15 生命', ai: 2, apply: (run, a) => { a.healAll(15); return '拉伸之后浑身轻松，社恐也缓解了一点。'; } },
        { label: '把旧器材卖了', hint: '获得 30 金币', ai: 1, apply: (run, a) => { a.gold(30); return '龙秘宝们抢着买下了你们带来的旧器材。'; } },
      ] },
    { id: 'e_pond', name: '星汐的无糖可乐池', emote: 'card-rogue/face-xingxi.webp', text: '海滩边有一池冰镇无糖可乐，旁边立着“山猪王”的牌子，池里还漂着几条咸鱼。',
      options: [
        { label: '投入 20 金币许愿', needGold:20, hint: '随机强化一张牌并回复 8 生命', ai: 3, apply: (run, a) => {
          a.gold(-20); const u = a.upgradeRandom(1); a.healAll(8);
          return u.length ? '许愿池泛起金光，「' + u.join('、') + '」得到了强化！星汐：怎么不早说！' : '许愿池泛起金光，大家回复了 8 点生命。'; } },
        { label: '捞一条咸鱼', hint: '获得 25 金币，全体失去 5 生命', ai: 1, apply: (run, a) => { a.gold(25); a.damageAll(5); return '徒手捞鱼被咸鱼拍了一脸，但卖了个好价钱，山猪王看了都说值。'; } },
        { label: '合影留念', hint: '全体回复 10 生命', ai: 2, apply: (run, a) => { a.healAll(10); return '和七宝合影也很消耗体力，好在心情变好了。'; } },
      ] },
    { id: 'e_karaoke', name: '大璃的深夜KTV', emote: 'card-rogue/face-dongaili.webp', text: '远征队路过东爱璃的深夜 KTV，里面传来人形唢呐和秧歌星大合唱：“早知道还不如回老家种地！”',
      options: [
        { label: '高歌一曲', hint: '全体回复 12 生命，随机获得一张卡牌', ai: 3, apply: (run, a) => {
          a.healAll(12); const c = a.grantRandomCard();
          return '跟着大璃唱得酣畅淋漓' + (c ? '，还从点歌机里掉出一张卡牌「' + c + '」' : '') + '。'; } },
        { label: '给大璃当托', hint: '获得 40 金币', ai: 2, apply: (run, a) => { a.gold(40); return '秧歌星氛围组演员费到账：40 金币。'; } },
      ] },
    { id: 'e_museum', name: '豆沙衣柜', emote: 'card-rogue/face-dousha.webp', text: '打开豆沙衣柜，里面挂着历代立绘和一堆奇装异服，管理员允许你们带走一张拓印。',
      options: [
        { label: '做一张拓印', hint: '随机获得一张卡牌（稀有概率提升）', ai: 3, apply: (run, a) => {
          const c = a.grantRandomCard({ rarity: 'high' }); return '你从衣柜里翻出一张「' + c + '」。'; } },
        { label: '捐赠展品', hint: '随机强化两张牌', ai: 2, apply: (run, a) => {
          const u = a.upgradeRandom(2); return u.length ? '衣柜管理员回赠了顿悟：「' + u.join('」「') + '」变强了。' : '衣柜管理员鞠了一躬。'; } },
        { label: '买纪念币', hint: '获得 25 金币', ai: 1, apply: (run, a) => { a.gold(25); return '纪念币转手就卖了 25 金币。'; } },
      ] },
    { id: 'e_clean', name: '牌组精简站', emote: '写不完了.png', text: '一名强迫症发作的秧歌星拦住你们：“你们的牌组太臃肿了，让我精简一下！”',
      options: [
        { label: '接受精简', hint: '每名玩家随机移除一张初始牌', ai: 4, apply: (run, a) => {
          const r = a.removeStarterRandom(); return r.length ? '精简完成：移除了「' + r.join('」「') + '」。' : '实在没有可精简的初始牌了。'; } },
        { label: '付费深度精简（20 金币）', needGold:20, hint: '额外随机移除两张初始牌', ai: 2, apply: (run, a) => {
          a.gold(-20); const r = a.removeStarterRandom(2);
          if (!r.length) { a.gold(20); return '没有可移除的初始牌了，观众把钱退了回来。'; }
          return '深度精简完成：移除了「' + r.join('」「') + '」。'; } },
        { label: '谢绝好意', hint: '获得 15 金币', ai: 1, apply: (run, a) => { a.gold(15); return '观众留下 15 金币的“咨询费”走了。'; } },
      ] },
  ];
  const EVENT_MAP = {};
  EVENTS.forEach(e => { EVENT_MAP[e.id] = e; });

  // ---------------------------------------------------------------------------
  // 房间 / 大厅（同屏多人 + 房主权限）
  // ---------------------------------------------------------------------------
  function randomRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return 'DS-' + s;
  }
  function createRoom(opts) {
    opts = opts || {};
    const clsDefault = CLASSES[opts.cls] ? opts.cls : 'brawler';
    const hostName = String(opts.name == null ? '' : opts.name).trim().slice(0, 12) || '豆沙队长';
    const room = {
      stage: 'lobby',
      code: opts.code || randomRoomCode(),
      seats: [{ id: 1, name: hostName, cls: clsDefault, auto: false }],
      hostId: 1, nextId: 2,
      difficulty: DIFFS[opts.difficulty] ? opts.difficulty : 'n1',
      viewerId: 1,
    };
    return room;
  }
  function roomSeat(room, seatId) {
    for (let i = 0; i < room.seats.length; i++) if (room.seats[i].id === seatId) return room.seats[i];
    return null;
  }
  function roomHost(room) { return roomSeat(room, room.hostId); }
  function roomIsHost(room, actorId) { return actorId === room.hostId; }
  function roomCanEditSeat(room, actorId, seatId) { return actorId === room.hostId || actorId === seatId; }
  function roomErr(msg) { return { ok: false, error: msg }; }
  function roomSetClass(room, actorId, seatId, cls) {
    if (room.stage !== 'lobby') return roomErr('远征已经开始');
    const seat = roomSeat(room, seatId); if (!seat) return roomErr('没有这个座位');
    if (!CLASSES[cls]) return roomErr('没有这个职业');
    if (!roomCanEditSeat(room, actorId, seatId)) return roomErr('只有房主或本人可以更换职业');
    seat.cls = cls; return { ok: true };
  }
  function roomCycleClass(room, actorId, seatId, dir) {
    const seat = roomSeat(room, seatId); if (!seat) return roomErr('没有这个座位');
    const idx = CLASS_IDS.indexOf(seat.cls);
    const next = CLASS_IDS[(idx + (dir < 0 ? -1 : 1) + CLASS_IDS.length) % CLASS_IDS.length];
    return roomSetClass(room, actorId, seatId, next);
  }
  function roomRename(room, actorId, seatId, name) {
    if (room.stage !== 'lobby') return roomErr('远征已经开始');
    const seat = roomSeat(room, seatId); if (!seat) return roomErr('没有这个座位');
    if (!roomCanEditSeat(room, actorId, seatId)) return roomErr('只有房主或本人可以改名');
    const clean = Array.from(String(name == null ? '' : name).replace(/\s+/g, ' ').trim()).slice(0, 12).join('');
    if (!clean) return roomErr('昵称不能为空');
    seat.name = clean; return { ok: true };
  }
  function roomAddPlayer(room, actorId, opts) {
    opts = opts || {};
    if (room.stage !== 'lobby') return roomErr('远征已经开始');
    if (!roomIsHost(room, actorId)) return roomErr('只有房主可以添加本地玩家');
    if (room.seats.length >= 4) return roomErr('最多 4 人同屏');
    const id = room.nextId++;
    const used = {}; room.seats.forEach(s => { used[s.cls] = (used[s.cls] || 0) + 1; });
    let cls = opts.cls && CLASSES[opts.cls] ? opts.cls : CLASS_IDS.slice().sort((a, b) => (used[a] || 0) - (used[b] || 0))[0];
    let name = String(opts.name == null ? '' : opts.name).trim().slice(0, 12) || ('队员' + id);
    const seat = { id, name, cls, auto: opts.auto !== false };
    room.seats.push(seat);
    return { ok: true, seat };
  }
  function roomKick(room, actorId, seatId) {
    if (room.stage !== 'lobby') return roomErr('远征已经开始');
    if (!roomIsHost(room, actorId)) return roomErr('只有房主可以踢出玩家');
    if (seatId === room.hostId) return roomErr('房主不能踢出自己，可先移交房主');
    const idx = room.seats.findIndex(s => s.id === seatId);
    if (idx < 0) return roomErr('没有这个座位');
    room.seats.splice(idx, 1);
    if (room.viewerId === seatId) room.viewerId = room.hostId;
    return { ok: true };
  }
  function roomLeave(room, actorId, seatId) {
    if (room.stage !== 'lobby') return roomErr('远征已经开始');
    const idx = room.seats.findIndex(s => s.id === seatId);
    if (idx < 0) return roomErr('没有这个座位');
    const isSelf = actorId === seatId;
    if (!isSelf && !roomIsHost(room, actorId)) return roomErr('只有房主可以移除其他玩家');
    if (room.seats.length === 1) return roomErr('房间里只剩最后一人，无法离开');
    room.seats.splice(idx, 1);
    if (seatId === room.hostId) {
      room.hostId = room.seats[0].id;
    }
    if (room.viewerId === seatId) room.viewerId = room.hostId;
    return { ok: true };
  }
  function roomTransferHost(room, actorId, seatId) {
    if (room.stage !== 'lobby') return roomErr('远征已经开始');
    if (!roomIsHost(room, actorId)) return roomErr('只有房主可以移交房主');
    const seat = roomSeat(room, seatId); if (!seat) return roomErr('没有这个座位');
    if (seatId === room.hostId) return roomErr('对方已经是房主');
    room.hostId = seatId;
    return { ok: true };
  }
  function roomSetDifficulty(room, actorId, diff) {
    if (room.stage !== 'lobby') return roomErr('远征已经开始');
    if (!roomIsHost(room, actorId)) return roomErr('只有房主可以调整难度');
    if (!DIFFS[diff]) return roomErr('未知难度');
    room.difficulty = diff; return { ok: true };
  }
  function roomSetAuto(room, actorId, seatId, auto) {
    if (room.stage !== 'lobby') return roomErr('远征已经开始');
    if (!roomIsHost(room, actorId)) return roomErr('只有房主可以设置托管');
    const seat = roomSeat(room, seatId); if (!seat) return roomErr('没有这个座位');
    seat.auto = !!auto; return { ok: true };
  }
  function roomStart(room, actorId) {
    if (room.stage !== 'lobby') return roomErr('远征已经开始');
    if (!roomIsHost(room, actorId)) return roomErr('只有房主可以开始远征');
    if (!room.seats.length) return roomErr('至少需要一名玩家');
    room.stage = 'started';
    return {
      ok: true,
      config: {
        difficulty: room.difficulty,
        players: room.seats.map(s => ({ name: s.name, cls: s.cls, auto: !!s.auto })),
      },
    };
  }
  function roomRestart(room) {
    room.stage = 'lobby';
    room.seats.forEach(s => { s.auto = s.id === room.hostId ? false : s.auto; });
    room.viewerId = room.hostId;
    return { ok: true };
  }

  // ---------------------------------------------------------------------------
  // 远征 Run：创建、遗物、金币
  // ---------------------------------------------------------------------------
  function currentAct(run) { return ACTS[run.act - 1]; }
  function hasRelic(run, id) { return run.relics.indexOf(id) >= 0; }
  function addGold(run, delta) {
    delta = Math.round(Number(delta) || 0);
    if (delta > 0) { run.gold += delta; run.goldEarned = (run.goldEarned || 0) + delta; }
    else { run.gold = Math.max(0, run.gold + delta); }
    return run.gold;
  }
  function addCardToPlayer(run, playerId, cardId, upgraded) {
    const p = run.players.find(x => x.id === playerId);
    if (!p || !CARDS[cardId]) return null;
    const inst = makeCardInst(run, cardId, upgraded);
    p.deck.push(inst);
    return inst;
  }
  function grantRelic(run, id) {
    const def = RELICS[id];
    if (!def || run.relics.indexOf(id) >= 0) return null;
    run.relics.push(id);
    if (id === 'r_doll') run.players.forEach(p => { p.maxHp += 10; p.hp = Math.min(p.maxHp, p.hp + 10); });
    if (id === 'r_heart') run.players.forEach(p => { p.maxHp += 18; p.hp = Math.min(p.maxHp, p.hp + 18); });
    return def.name;
  }
  function randomRelicId(run, kind) {
    let pool;
    if (kind === 'boss') pool = BOSS_RELIC_POOL.filter(id => run.relics.indexOf(id) < 0);
    else if (kind === 'elite') pool = ELITE_RELIC_POOL.filter(id => run.relics.indexOf(id) < 0);
    else pool = SHOP_RELIC_POOL.filter(id => run.relics.indexOf(id) < 0);
    if (!pool.length) return null;
    return weightedPick(run, pool, id => RELIC_RARITY_WEIGHT[RELICS[id].rarity] || 10);
  }
  function createRun(opts) {
    opts = opts || {};
    const diffId = DIFFS[opts.difficulty] ? opts.difficulty : 'n1';
    const diff = DIFFS[diffId];
    const rawPlayers = (Array.isArray(opts.players) && opts.players.length ? opts.players.slice(0, 4) : [{ name: '豆沙队长', cls: 'brawler' }]);
    const seed = seededDefault(opts.seed);
    const run = {
      v: 1, seed, rngState: seed, difficulty: diffId,
      players: [], relics: [], gold: 0, goldEarned: 0,
      act: 1, step: 0, stage: 'map', choices: [], bossByAct: {}, slips: {}, cleared: false, clinic: null,
      battle: null, reward: null, event: null, shop: null,
      usedEvents: [], shopRemovals: 0, cardSeq: 1,
      battlesWon: 0, elitesWon: 0, bossesWon: 0, turnsTotal: 0, battleCount: 0,
      damageDealt: 0, lastNormal: {}, notice: null, noticeSeq: 0, actIntro: true,
      hostId: opts.hostId || 1, result: null,
      tally: { nodes: 0, battles: [0, 0, 0], elites: [0, 0, 0], cleanElites: 0, cleanBosses: 0, maxHit: 0, maxCards: 0 },
    };
    rawPlayers.forEach((rp, i) => {
      const cls = CLASSES[rp.cls] ? rp.cls : 'brawler';
      let nm = String(rp.name == null ? '' : rp.name).trim().slice(0, 12) || ('队员' + (i + 1));
      const maxHp = Math.floor(CLASSES[cls].hp * diff.maxHp);
      const p = { id: i + 1, name: nm, cls, auto: !!rp.auto, hp: Math.floor(maxHp * diff.start), maxHp: maxHp, deck: [] };
      STARTING_DECKS[cls].forEach(id => p.deck.push(makeCardInst(run, id, false)));
      for (let k = 0; k < diff.curse; k++) p.deck.push(makeCardInst(run, 'x_past', false));
      run.players.push(p);
      const rid = CLASSES[cls].relic;
      if (RELICS[rid] && run.relics.indexOf(rid) < 0) run.relics.push(rid);
    });
    run.gold = diff.startGold;
    run.choices = genChoices(run);
    // 每一幕的首领从该幕首领池随机抽取（每次开局随机组合）
    ACTS.forEach(function (a, i) {
      if (a.hidden) { run.bossByAct[i + 1] = a.boss; return; }
      const pool = a.bosses && a.bosses.length ? a.bosses : [a.boss];
      run.bossByAct[i + 1] = pool[Math.floor(rand(run) * pool.length)] || a.boss;
    });
    return run;
  }
  // 结算单：lines 是逐项得分，total 是乘完难度倍率的总分。通关才算的成就只在 victory 时列出
  function scoreSheet(run, victory) {
    const T = run.tally, factor = (DIFFS[run.difficulty] || DIFFS.n1).score, n = run.players.length;
    const lines = [];
    const add = function (name, note, pts, bonus) { if (pts > 0) lines.push({ name: name, note: note, pts: pts, bonus: !!bonus }); };
    const tier = function (list, v) { const hit = list.find(function (t) { return v >= t[0]; }); return hit ? hit[1] : 0; };
    const count = function (list) { return list.reduce(function (a, b) { return a + b; }, 0); };
    const byAct = function (list, pts) { return list.reduce(function (a, c, i) { return a + c * pts[i]; }, 0); };
    add('打赢战斗', count(T.battles) + ' 场', byAct(T.battles, SCORE.battle));
    add('击破精英', count(T.elites) + ' 场', byAct(T.elites, SCORE.elite));
    add('击败首领', run.bossesWon + ' 个', SCORE.boss.slice(0, run.bossesWon).reduce(function (a, b) { return a + b; }, 0));
    add('累计金币', '1 金币 1 分', run.goldEarned);
    if (victory) add('三幕通关', '', SCORE.win);
    if (run.clinic === 'won') add('打赢露蒂丝', '咕咕诊所', SCORE.clinic);
    add('走过的站', T.nodes + ' 站', T.nodes * SCORE.node);
    add('无伤精英', T.cleanElites + ' 场没掉血', T.cleanElites * SCORE.cleanElite, true);
    add('无伤首领', T.cleanBosses + ' 场没掉血', T.cleanBosses * SCORE.cleanBoss, true);
    add('重击', '一下 ' + T.maxHit + ' 点伤害', tier(SCORE.bigHit, T.maxHit), true);
    if (T.maxCards >= SCORE.manyCards.need) add('手速惊人', '一回合 ' + T.maxCards + ' 张牌', SCORE.manyCards.pts, true);
    let dup = false, rare = false;
    run.players.forEach(function (p) {
      const seen = {};
      p.deck.forEach(function (c) {
        const rar = CARDS[c.id].rarity;
        if (rar === 'rare') rare = true;
        if (rar !== 'starter') { if (seen[c.id]) dup = true; seen[c.id] = true; }
      });
    });
    if (victory) {
      const rounds = Math.round((run.cleared || run.turnsTotal) / n); // 诊所里的回合不算
      if (!dup) add('绝不重样', '没拿过重复的牌', SCORE.unique, true);
      if (!rare) add('朴素牌组', '没用史诗牌', SCORE.noRare, true);
      if (rounds <= SCORE.fast.need) add('速战速决', rounds + ' 回合通关', SCORE.fast.pts, true);
    }
    const sum = lines.reduce(function (a, l) { return a + l.pts; }, 0);
    return { lines: lines, sum: sum, factor: factor, total: Math.floor(sum * factor) };
  }
  function finalScoreOf(run) {
    return run.result ? run.result.score : scoreSheet(run, !!run.cleared).total;
  }
  function pushNotice(run, text) {
    run.notice = { text: String(text), seq: ++run.noticeSeq };
  }

  // ---------------------------------------------------------------------------
  // 地图节点
  // ---------------------------------------------------------------------------
  // 噩梦模式里这一幕的小怪和精英带哪个首领的能力。第三幕连打两名首领，看第二名
  function actOmen(run) {
    if (!(DIFFS[run.difficulty] || DIFFS.n1).nightmare || run.act > LAST_ACT) return null;
    const first = run.bossByAct[run.act];
    return run.act === LAST_ACT && !run.secondBoss ? currentAct(run).bosses.find(k => k !== first) : first;
  }
  function genChoices(run) {
    const act = currentAct(run);
    if (run.step >= act.steps) return [{ type: 'boss' }];
    if (act.hidden) return [{ type: run.step ? 'shop' : 'rest' }];
    if (run.step === 0) return [{ type: 'battle' }, { type: 'event' }];
    if (run.step === act.steps - 1) return [{ type: 'rest' }, { type: 'shop' }];
    const diff = DIFFS[run.difficulty] || DIFFS.n1;
    const pool = [
      { type: 'battle', w: 55 }, { type: 'elite', w: diff.elite }, { type: 'event', w: 40 },
      { type: 'shop', w: 30 }, { type: 'rest', w: diff.rest },
    ];
    const picked = [];
    while (picked.length < 2) {
      const avail = pool.filter(x => picked.indexOf(x.type) < 0);
      const c = weightedPick(run, avail, x => x.w);
      if (c) picked.push(c.type);
    }
    if (!picked.some(t => t === 'battle' || t === 'elite')) {
      picked[1] = rand(run) < 0.45 ? 'elite' : 'battle';
      if (picked[0] === picked[1]) picked[1] = picked[1] === 'battle' ? 'elite' : 'battle';
    }
    shuffle(run, picked);
    return picked.map(type => ({ type }));
  }
  function advanceStep(run) {
    const act = currentAct(run);
    if (run.step < act.steps) run.step += 1;
    run.choices = genChoices(run);
    run.stage = 'map';
  }
  function chooseNode(run, index) {
    if (run.stage !== 'map') return { ok: false, error: '当前不在选路阶段' };
    const opt = run.choices && run.choices[index];
    if (!opt) return { ok: false, error: '无效的节点' };
    const act = currentAct(run);
    run.notice = null;
    run.actIntro = false;
    run.tally.nodes += 1;
    if (opt.type === 'boss') { const bossKey = (run.bossByAct && run.bossByAct[run.act]) || act.boss; startBattle(run, [bossKey], 'boss'); return { ok: true, kind: 'battle' }; }
    if (opt.type === 'elite') { startBattle(run, pick(run, act.elites), 'elite'); return { ok: true, kind: 'battle' }; }
    if (opt.type === 'battle') {
      let keys = pick(run, act.normals);
      if (act.normals.length > 1 && keys.join('+') === run.lastNormal[run.act]) keys = pick(run, act.normals);
      run.lastNormal[run.act] = keys.join('+');
      startBattle(run, keys, 'battle');
      return { ok: true, kind: 'battle' };
    }
    if (opt.type === 'event') { startEvent(run); return { ok: true, kind: 'event' }; }
    if (opt.type === 'shop') { startShop(run); return { ok: true, kind: 'shop' }; }
    if (opt.type === 'rest') { run.stage = 'rest'; run.restInfo = null; return { ok: true, kind: 'rest' }; }
    return { ok: false, error: '未知节点' };
  }

  // ---------------------------------------------------------------------------
  // 战斗：初始化 / 敌人生成 / 意图
  // ---------------------------------------------------------------------------
  function syncPlayersFromBattle(run, B) {
    B.players.forEach((bp, i) => { const rp = run.players[i]; if (rp) rp.hp = Math.max(0, bp.hp); });
  }
  function alivePlayers(B) { return B.players.filter(p => !p.down && p.hp > 0); }
  function aliveEnemies(B) { return B.enemies.filter(e => e.hp > 0); }
  function activePlayer(B) {
    if (!B) return null;
    const p = B.players[B.active];
    return p && !p.down && p.hp > 0 ? p : null;
  }
  function playerById(B, id) { return B.players.find(p => p.id === id) || null; }
  function enemyById(B, id) { return B.enemies.find(e => e.id === id) || null; }
  function logBattle(run, B, text) {
    if (run.sim) return;
    if (!B) return;
    B.log.push(String(text));
    if (B.log.length > 120) B.log.splice(0, B.log.length - 120);
  }
  function nextAlivePlayer(B, startIdx) {
    for (let i = startIdx; i < B.players.length; i++) if (!B.players[i].down && B.players[i].hp > 0) return B.players[i];
    return null;
  }
  function foeBlockMult(run, def) {
    return (def.noActScale ? 1 : ACT_HP[Math.min(run.act, ACT_HP.length) - 1]) * (DIFFS[run.difficulty] || DIFFS.n1).hp * (1 + (run.players.length - 1) * 0.7);
  }
  // 裹被子的格挡随幕数、难度和人数变，直接写出数字
  function omenDesc(key, blockMult) {
    return key === 'boss_haruka' ? '每回合结束时，每个敌人获得 ' + Math.round(OMEN_BLOCK * blockMult) + ' 点格挡' : OMENS[key].desc;
  }
  function spawnEnemy(run, key, idx) {
    const def = ENEMIES[key];
    if (!def) throw new Error('未知敌人: ' + key);
    const diff = DIFFS[run.difficulty];
    const n = run.players.length;
    const actIdx = run.act - 1;
    const actHp = def.noActScale ? 1 : ACT_HP[actIdx];
    const actDmg = def.noActScale ? 1 : ACT_DMG[actIdx];
    const crowd = CROWD[n];
    const hpScale = 1 + (n - 1) * crowd.hp * (def.boss ? 1.55 : def.elite ? 1.5 : 1.45);
    const hp = Math.max(1, Math.round(def.hp * actHp * diff.hp * hpScale * (diff.nightmare && def.boss && !FOE_BOOST[key] ? FOE_BOOST_HP : 1)));
    const boost = diff.nightmare && FOE_BOOST[key] || {};
    const hard = !!(def.boss && diff.bossHard); // N15：首领的特殊规则加强
    const blockMult = foeBlockMult(run, def);
    return {
      id: idx + 1, key, name: def.name, emote: def.emote, elite: !!def.elite, boss: !!def.boss,
      hp, maxHp: hp, block: 0, strength: (def.elite || def.boss ? diff.str : diff.foeStr) + (boost.str || 0), weak: 0, vulnerable: 0, poison: 0, stun: 0,
      phase: 1, phase2: boost.call ? Object.assign({}, def.phase2, { summon: def.phase2.summon.concat(def.phase2.summon[0]) }) : def.phase2 || null, hard: hard,
      moves: hard && def.trait === 'cola' ? def.moves.map(m => m.every ? Object.assign({}, m, { buffStr: m.buffStr + 1 }) : m) : def.moves,
      dmgMult: crowd.dmg * diff.dmg * actDmg * (1 + (n - 1) * (def.boss ? 0.66 : 0.58)),
      aoeMult: crowd.aoe * diff.dmg * actDmg * (1 + (n - 1) * 0.34),
      blockMult: blockMult, lastMove: null, intent: null,
      trait: def.trait || null, trait2: def.trait2 || null, drip: def.trait2 === 'drip' ? 1 : 0, turns: 0, tn: 0, read: 0, next: null, wait: false,
      asleep: def.trait === 'nap' ? NAP_TURNS : 0,
      need: Math.round((hard ? HARD_NEED[def.trait] || 1 : 1) * (def.trait === 'limit' ? LUDI_LIMIT * diff.hp * hpScale : def.trait === 'seize' ? SEIZE_NEED * diff.hp
        : def.trait === 'song' ? SONG_NEED * diff.hp * (1 + (n - 1) * 0.6) : def.trait === 'shy' ? SHY_BLOCK * diff.hp : def.trait === 'read' ? READ_PCT[n - 1] : 0)),
    };
  }
  function rollEnemyIntent(run, B, e) {
    if (e.hp <= 0) { e.intent = null; return; }
    e.turns += 1;
    // 首领按规则固定要出的招：睡觉、蓄力后的大招、每隔几回合一次的招
    const fixed = e.turns === 1 && e.moves.some(m => m.first) ? e.moves.find(m => m.first)
      : e.asleep ? e.moves.find(m => m.nap)
      : e.next ? e.moves.find(m => m.name === e.next)
      : e.moves.find(m => m.every && e.turns % m.every === (m.at || 0));
    e.next = null; e.tn = 0;
    let cands = fixed ? [fixed] : e.moves.filter(m => (m.phase || 1) <= e.phase && !m.nap && !m.chained && !m.every && !m.first);
    if (cands.length > 1) {
      const alt = cands.filter(m => m.name !== e.lastMove);
      if (alt.length) cands = alt;
    }
    const m = weightedPick(run, cands, x => x.weight || 1);
    if (!m) { e.intent = null; return; }
    const aliveP = alivePlayers(B);
    const targetIds = [];
    const needsTarget = (m.dmg && !m.aoe) || ((!m.aoe) && (m.debuffWeak || m.debuffVuln));
    if (needsTarget) {
      const pool = aliveP.slice();
      while (pool.length && targetIds.length < CROWD[B.players.length].hits) {
        const t = pick(run, pool);
        targetIds.push(t.id); pool.splice(pool.indexOf(t), 1);
      }
    }
    e.intent = { move: m, targetIds: targetIds };
    e.lastMove = m.name;
  }
  function enemyHitBase(B, e, m) {
    // 蓄力大招打全队，人多时单人份伤害收一点，免得一下打倒满血的人
    const cut = m.chained ? 1 - 0.1 * (B.players.length - 1) : 1;
    let d = Math.round((m.dmg || 0) * (m.aoe ? e.aoeMult : e.dmgMult) * cut);
    d += e.strength || 0;
    if (e.read > 0) d = Math.floor(d * (1 + e.read * e.need / 100));
    if (e.weak > 0) d = Math.floor(d * 0.75);
    return Math.max(0, d);
  }
  // 单体攻击实际打到谁：被嘲讽时每一下都打嘲讽的人；有人倒下就换成还站着的队友，不重复打同一个人
  function effectiveEnemyTargets(B, e) {
    const want = e.intent && e.intent.targetIds ? e.intent.targetIds : [];
    if (!want.length) return [];
    const aliveIds = alivePlayers(B).map(p => p.id);
    if (B.tauntId != null && aliveIds.indexOf(B.tauntId) >= 0) return want.map(() => B.tauntId);
    const out = want.filter(id => aliveIds.indexOf(id) >= 0);
    aliveIds.forEach(id => { if (out.length < want.length && out.indexOf(id) < 0) out.push(id); });
    return out;
  }
  function enemyIntentInfo(B, e) {
    if (!e || !e.intent) return null;
    const m = e.intent.move;
    const parts = [];
    if (e.stun > 0) parts.push({ icon: '💫', text: '眩晕中' });
    if (m.dmg) {
      const d = enemyHitBase(B, e, m);
      parts.push({ icon: m.aoe ? '💥' : '⚔️', text: `${d}${m.hits > 1 ? '×' + m.hits : ''}${m.aoe ? ' 全体' : ''}` });
    }
    if (m.block) parts.push({ icon: '🛡️', text: String(Math.round(m.block * e.blockMult)) });
    if (m.buffStr) parts.push({ icon: '💪', text: '+' + m.buffStr });
    if (m.debuffWeak) parts.push({ icon: '🌀', text: '虚弱 ' + m.debuffWeak });
    if (m.debuffVuln) parts.push({ icon: '💔', text: '易伤 ' + m.debuffVuln });
    if (m.heal) parts.push({ icon: '💚', text: '+' + Math.round(m.heal * e.blockMult * 0.8) });
    if (m.nap) parts.push({ icon: '😴', text: '睡觉' });
    if (m.charge) parts.push({ icon: '📣', text: '蓄力' });
    if (m.dripUp) parts.push({ icon: '💉', text: '+' + m.dripUp });
    if (m.junk) parts.push({ icon: '🃏', text: String(m.junk) });
    if (m.idle) parts.push({ icon: '💫', text: '发呆' });
    const targetIds = effectiveEnemyTargets(B, e);
    const names = targetIds.filter((id, i) => targetIds.indexOf(id) === i).map(id => playerById(B, id).name);
    return {
      name: m.name, parts, label: parts.map(p => p.icon + (p.text ? ' ' + p.text : '')).join(' '),
      targetIds: targetIds, targetName: names.length ? names.join('、') + (names.length < targetIds.length ? ' ' + targetIds.length + ' 次' : '') : null,
      stunned: e.stun > 0, aoe: !!m.aoe, isAttack: !!m.dmg,
    };
  }
  function startBattle(run, enemyKeys, kind) {
    const omen = kind === 'boss' ? null : actOmen(run);
    if (omen === 'boss_jiji') enemyKeys = enemyKeys.concat('dancer');
    const B = {
      round: 0, active: 0, players: [], enemies: [], kind: kind || 'battle',
      over: false, tauntId: null, log: [], kindLabel: kind || 'battle', omen: omen,
    };
    run.battleCount += 1;
    run.players.forEach((rp, i) => {
      const bp = {
        id: rp.id, idx: i, name: rp.name, cls: rp.cls, auto: !!rp.auto,
        hp: Math.max(1, rp.hp), maxHp: rp.maxHp,
        block: 0, energy: 0, hand: [], drawPile: [], discardPile: [], exhaustPile: [],
        strength: 0, dex: 0, thorns: 0, weak: 0, vulnerable: 0,
        combo: 0, fans: 0, insight: 0, down: false,
        bonusNextEnergy: 0, bonusNextDraw: 0, flags: {},
      };
      bp.drawPile = shuffle(run, rp.deck.map(inst => ({ uid: inst.uid, id: inst.id, upgraded: !!inst.upgraded })));
      B.players.push(bp);
    });
    enemyKeys.forEach((key, i) => B.enemies.push(spawnEnemy(run, key, i)));
    B.enemies.forEach(e => { if (e.asleep) e.block = Math.round(NAP_BLOCK * e.blockMult * (e.hard ? HARD_NAP : 1)); });
    // 遗物：战斗开始效果
    if (hasRelic(run, 'r_glove')) B.players.forEach(p => { p.combo += 2; });
    if (hasRelic(run, 'r_amp')) B.players.forEach(p => { p.strength += 2; });
    if (hasRelic(run, 'r_helmet')) B.players.forEach(p => { p.dex += 1; });
    if (hasRelic(run, 'r_fish')) {
      const add = 2 + (hasRelic(run, 'r_mushroom') ? 1 : 0);
      B.enemies.forEach(e => { e.poison += add; });
    }
    B.enemies.forEach(e => rollEnemyIntent(run, B, e));
    run.battle = B;
    run.stage = 'battle';
    run.turnsTotal = run.turnsTotal || 0;
    const first = B.players.find(p => !p.down);
    if (!first) { resolveDefeat(run, B); return; }
    B.active = first.idx;
    B.round = 1;
    run.turnsTotal += 1;
    logBattle(run, B, `—— 第 1 回合 · ${first.name} 的回合 ——`);
    beginPlayerTurn(run, B, true);
  }

  // ---------------------------------------------------------------------------
  // 战斗：基础数值与效果
  // ---------------------------------------------------------------------------
  function gainBlock(p, n) {
    const amt = Math.max(0, Math.floor(n) + (p.dex || 0));
    if (amt > 0) p.block += amt;
    return amt;
  }
  function healBattlePlayer(p, n) {
    if (!p || p.down) return 0;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + Math.max(0, Math.floor(n)));
    return p.hp - before;
  }
  function addCombo(p, n) { p.combo = (p.combo || 0) + Math.max(0, Math.floor(n)) + (Number(p.flags && p.flags.extraCombo) || 0); }
  function addFans(p, n) { p.fans = (p.fans || 0) + Math.max(0, Math.floor(n)) + (Number(p.flags && p.flags.extraFans) || 0); }
  function applyPlayerBuff(p, obj) {
    if (!p || !obj) return;
    if (obj.strength) p.strength += obj.strength;
    if (obj.dex) p.dex += obj.dex;
    if (obj.thorns) p.thorns += obj.thorns;
  }
  function applyPoison(run, B, source, e, n) {
    if (!e || e.hp <= 0 || n <= 0) return 0;
    let amt = Math.floor(n);
    if (hasRelic(run, 'r_mushroom')) amt += 1;
    if (source && source.flags && source.flags.poisonBonus) amt += source.flags.poisonBonus;
    e.poison += amt;
    return amt;
  }
  function applyEnemyStatus(run, B, source, e, obj) {
    if (!e || e.hp <= 0 || !obj) return;
    if (obj.poison) applyPoison(run, B, source, e, obj.poison);
    if (obj.weak) e.weak += obj.weak;
    if (obj.vuln) e.vulnerable += obj.vuln;
    if (obj.stun) e.stun += obj.stun;
  }
  function damageEnemy(run, B, e, amount, opts) {
    if (!e || e.hp <= 0) return 0;
    opts = opts || {};
    let amt = Math.max(0, Math.floor(amount));
    if (!opts.ignoreBlock) {
      const absorbed = Math.min(e.block, amt);
      e.block -= absorbed; amt -= absorbed;
      if (e.asleep && e.block <= 0) {
        e.asleep = 0;
        e.intent = { move: { name: '惊醒', idle: true }, targetIds: [] };
        logBattle(run, B, `${e.name} 的被窝被掀开了，还没回过神！`);
      }
    }
    if (e.trait === 'limit') { amt = Math.min(amt, Math.max(0, e.need - e.tn)); e.tn += amt; }
    if (amt <= 0) return 0;
    e.hp = Math.max(0, e.hp - amt);
    run.damageDealt = (run.damageDealt || 0) + amt;
    if (e.hp <= 0) {
      e.intent = null;
      logBattle(run, B, `${e.name} 被击败了！`);
      if (e.boss) B.enemies.forEach(o => { if (!o.boss && o.hp > 0) { o.hp = 0; o.intent = null; logBattle(run, B, `${o.name} 跟着离场了`); } });
      return amt;
    }
    if (e.trait === 'seize' || e.trait === 'song') e.tn += amt;
    if (e.trait === 'seize' && e.tn >= e.need) returnSeized(run, B, e);
    if (e.trait === 'song' && e.tn >= e.need && e.intent && e.intent.move.chained) {
      e.intent = { move: { name: '破音', idle: true }, targetIds: [] };
      logBattle(run, B, `${e.name} 的高音被打断了！`);
    }
    if (e.phase === 1 && e.phase2 && e.hp <= Math.floor(e.maxHp * 0.5)) {
      e.phase = 2;
      e.strength += e.phase2.str || 0;
      e.block += Math.round((e.phase2.block || 0) * e.blockMult);
      logBattle(run, B, e.phase2.text);
      (e.phase2.summon || []).forEach(key => {
        const s = spawnEnemy(run, key, B.enemies.length);
        s.summoned = true; s.strength = e.hard ? HARD_CALL : 0;
        rollEnemyIntent(run, B, s);
        s.wait = !!B.acting; // 敌人行动途中叫来的，等下一回合再动手
        B.enemies.push(s);
      });
    }
    return amt;
  }
  // 把没收的牌还给当前玩家
  function returnSeized(run, B, e) {
    const p = B.players[B.active];
    if (!p || !p.seized) return;
    p.hand.push(p.seized);
    logBattle(run, B, `${e.name} 把「${cardInstName(p.seized)}」还给了 ${p.name}`);
    p.seized = null;
  }
  function triggerPoisonOnEnemy(run, B, e) {
    if (!e || e.hp <= 0 || !(e.poison > 0)) return 0;
    const dmg = e.poison;
    const dealt = damageEnemy(run, B, e, dmg, { ignoreBlock: true });
    logBattle(run, B, `${e.name} 受到 ${dealt} 点毒素伤害`);
    return dealt;
  }
  function calcPlayerHit(run, p, e, base) {
    let dmg = Math.max(0, Math.floor(base) + (p.strength || 0));
    if (hasRelic(run, 'r_claw')) dmg += 1;
    if (p.weak > 0) dmg = Math.floor(dmg * 0.75);
    if (e && e.vulnerable > 0) dmg = Math.floor(dmg * 1.5);
    return Math.max(0, dmg);
  }
  function attackEnemy(run, B, p, e, base) {
    if (!e || e.hp <= 0 || p.down) return 0;
    const dmg = calcPlayerHit(run, p, e, base);
    const dealt = damageEnemy(run, B, e, dmg);
    run.tally.maxHit = Math.max(run.tally.maxHit, dmg);
    if (dmg > 0) logBattle(run, B, `${p.name} 对 ${e.name} 造成 ${dmg} 点伤害${dealt < dmg ? '（被格挡 ' + (dmg - dealt) + '）' : ''}`);
    return dmg;
  }
  function damagePlayer(run, B, target, amount, srcLabel) {
    if (!target || target.down) return 0;
    let amt = Math.max(0, Math.floor(amount));
    const absorbed = Math.min(target.block, amt);
    target.block -= absorbed; amt -= absorbed;
    let loss = 0;
    if (amt > 0) {
      loss = Math.min(target.hp, amt);
      B.hurt = true;
      target.hp = Math.max(0, target.hp - amt);
      if (target.hp <= 0) {
        target.down = true; target.hp = 0; target.block = 0; target.hand = [];
        logBattle(run, B, `${target.name} 倒下了！`);
      }
    }
    if (srcLabel) logBattle(run, B, `${target.name} 受到 ${loss} 点伤害${absorbed > 0 ? '（格挡 ' + absorbed + '）' : ''}`);
    return loss;
  }
  function enemyDamageToPlayer(target, rawBase) {
    let d = Math.max(0, rawBase);
    if (target.vulnerable > 0) d = Math.floor(d * 1.5);
    return d;
  }
  function performEnemyMove(run, B, e) {
    const it = e.intent; if (!it) return;
    const m = it.move;
    if (!alivePlayers(B).length) return;
    logBattle(run, B, `${e.name} 使用了「${m.name}」`);
    if (m.dmg) {
      const dmgBase = enemyHitBase(B, e, m);
      const hits = m.hits || 1;
      if (m.aoe) {
        for (let h = 0; h < hits; h++) {
          alivePlayers(B).slice().forEach(tp => {
            if (e.hp <= 0 || tp.down) return;
            const d = enemyDamageToPlayer(tp, dmgBase);
            damagePlayer(run, B, tp, d, `${e.name} 的攻击`);
            if (tp.thorns > 0 && e.hp > 0) {
              const td = Math.max(0, tp.thorns);
              damageEnemy(run, B, e, td, { ignoreBlock: true });
              logBattle(run, B, `${tp.name} 的荆棘对 ${e.name} 造成 ${td} 点伤害`);
            }
          });
        }
      } else {
        effectiveEnemyTargets(B, e).forEach(id => {
          const tp = playerById(B, id);
          for (let h = 0; h < hits; h++) {
            if (e.hp <= 0 || tp.down) break;
            const d = enemyDamageToPlayer(tp, dmgBase);
            damagePlayer(run, B, tp, d, `${e.name} 的攻击`);
            if (tp.thorns > 0 && e.hp > 0) {
              const td = Math.max(0, tp.thorns);
              damageEnemy(run, B, e, td, { ignoreBlock: true });
              logBattle(run, B, `${tp.name} 的荆棘对 ${e.name} 造成 ${td} 点伤害`);
            }
          }
        });
      }
    }
    if (e.hp <= 0) return;
    if (m.block) e.block += Math.round(m.block * e.blockMult);
    if (m.buffStr) e.strength += m.buffStr;
    if (m.charge) e.next = m.charge;
    if (m.cleanse) { e.weak = 0; e.vulnerable = 0; }
    if (m.dripUp) e.drip += m.dripUp;
    // 塞进抽牌堆的废牌只在这场战斗里有
    if (m.junk) alivePlayers(B).forEach(tp => {
      for (let i = 0; i < m.junk; i++) tp.drawPile.splice(randInt(run, tp.drawPile.length + 1), 0, makeCardInst(run, 'x_past', false));
    });
    if (m.heal) e.hp = Math.min(e.maxHp, e.hp + Math.round(m.heal * e.blockMult * 0.8));
    if (m.debuffWeak || m.debuffVuln) {
      const ids = effectiveEnemyTargets(B, e);
      const targets = m.aoe ? alivePlayers(B) : alivePlayers(B).filter(p => ids.indexOf(p.id) >= 0);
      targets.forEach(tp => {
        if (tp && !tp.down) {
          if (m.debuffWeak) tp.weak += m.debuffWeak;
          if (m.debuffVuln) tp.vulnerable += m.debuffVuln;
        }
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 战斗：抽牌、回合流转、出牌
  // ---------------------------------------------------------------------------
  function drawCards(run, B, p, n) {
    let drawn = 0;
    for (let i = 0; i < n; i++) {
      if (p.hand.length >= MAX_HAND) break;
      if (!p.drawPile.length) {
        if (!p.discardPile.length) break;
        p.drawPile = shuffle(run, p.discardPile.splice(0, p.discardPile.length));
      }
      const c = p.drawPile.pop();
      if (c) { p.hand.push(c); drawn++; }
    }
    return drawn;
  }
  function beginPlayerTurn(run, B, isFirst) {
    const p = B.players[B.active];
    if (!p || p.down) return;
    p.flags = p.flags || {};
    p.flags.cardsPlayedThisTurn = 0;
    p.flags.attacksThisTurn = 0;
    p.flags.aiPlaysThisTurn = 0;
    // 格挡：守卫保留一半（不动如山则全部），其他职业清零
    let keep = 0;
    if (p.cls === 'guardian') keep = p.flags.fullKeepBlock ? p.block : Math.floor(p.block * 0.5);
    p.block = Math.max(0, keep);
    // 能量
    const maxE = 3 + (hasRelic(run, 'r_bottle') ? 1 : 0);
    p.energy = maxE + (p.bonusNextEnergy || 0);
    p.bonusNextEnergy = 0;
    if (B.omen === 'boss_404' && B.round === 2) { p.weak += OMEN_WEAK; p.vulnerable += OMEN_VULN; logBattle(run, B, `${p.name} 被读心，获得 ${OMEN_WEAK} 层虚弱和 ${OMEN_VULN} 层易伤`); }
    // 回合开始遗物格挡
    let startBlock = 0;
    if (hasRelic(run, 'r_shell')) startBlock += 3;
    if (hasRelic(run, 'r_belt') && B.round % 2 === 1) startBlock += 3;
    if (startBlock > 0) gainBlock(p, startBlock);
    // 抽牌
    let drawN = 5 + (hasRelic(run, 'r_shades') && B.round % 2 === 0 ? 1 : 0) - (hasRelic(run, 'r_bottle') ? 1 : 0);
    if (B.omen === 'boss_yuka' && B.round === 1) drawN -= 2;
    drawN = Math.max(1, drawN);
    drawN += (p.bonusNextDraw || 0);
    p.bonusNextDraw = 0;
    if (isFirst && hasRelic(run, 'r_clock')) drawN += 2;
    drawCards(run, B, p, drawN);
    p.flags.lastType = null;
    aliveEnemies(B).forEach(e => {
      if (e.trait !== 'seize') return;
      const can = p.hand.filter(c => !isCurse(c));
      e.tn = 0;
      if (!can.length) return;
      p.seized = pick(run, can);
      p.hand = p.hand.filter(c => c !== p.seized);
      logBattle(run, B, `${e.name} 没收了 ${p.name} 的「${cardInstName(p.seized)}」`);
    });
  }
  function cardCost(run, p, inst) {
    let cost = cardInstBaseCost(inst);
    if (isCurse(inst)) return cost;
    if (hasRelic(run, 'r_book') && p && p.flags && (p.flags.cardsPlayedThisTurn || 0) === 0) cost = Math.max(0, cost - 1);
    return Math.max(0, cost);
  }
  function targetRequirement(run, handIndex) {
    const B = run.battle;
    if (!B) return { kind: 'none', auto: null };
    const p = activePlayer(B);
    if (!p) return { kind: 'none', auto: null };
    const inst = p.hand[handIndex];
    if (!inst) return { kind: 'none', auto: null };
    const def = CARDS[inst.id];
    if (def.target === 'enemy') {
      const list = aliveEnemies(B);
      return { kind: 'enemy', auto: list.length === 1 ? list[0].id : null };
    }
    if (def.target === 'ally') {
      const list = alivePlayers(B);
      return { kind: 'ally', auto: list.length === 1 ? list[0].id : null };
    }
    return { kind: 'none', auto: null };
  }
  function makeCardCtx(run, B, p, inst, enemy, ally) {
    const v = cardInstValues(inst);
    return {
      run: run, B: B, p: p, card: inst, def: CARDS[inst.id], v: v, target: enemy, ally: ally,
      aliveEnemies: () => aliveEnemies(B),
      alivePlayers: () => alivePlayers(B),
      attack: (e, base) => attackEnemy(run, B, p, e, base),
      attackTimes: (e, base, times) => {
        let tot = 0;
        for (let i = 0; i < times; i++) { if (!e || e.hp <= 0) break; tot += attackEnemy(run, B, p, e, base); }
        return tot;
      },
      attackAll: (base) => {
        let tot = 0;
        aliveEnemies(B).slice().forEach(e => { if (e.hp > 0) tot += attackEnemy(run, B, p, e, base); });
        return tot;
      },
      block: (n) => gainBlock(p, n),
      blockFor: (t, n) => gainBlock(t || p, n),
      blockAll: (n) => { alivePlayers(B).forEach(x => gainBlock(x, n)); },
      poison: (e, n) => applyPoison(run, B, p, e, n),
      poisonAll: (n) => { aliveEnemies(B).forEach(e => applyPoison(run, B, p, e, n)); },
      apply: (e, obj) => applyEnemyStatus(run, B, p, e, obj),
      applyAll: (obj) => { aliveEnemies(B).forEach(e => applyEnemyStatus(run, B, p, e, obj)); },
      triggerPoison: (e) => triggerPoisonOnEnemy(run, B, e),
      buff: (obj) => applyPlayerBuff(p, obj),
      buffAll: (obj) => { alivePlayers(B).forEach(x => applyPlayerBuff(x, obj)); },
      combo: (n) => addCombo(p, n),
      fans: (n) => addFans(p, n),
      insight: (n) => { p.insight = (p.insight || 0) + n; },
      comboValue: () => p.combo || 0,
      fansValue: () => p.fans || 0,
      insightValue: () => p.insight || 0,
      takeCombo: () => { const c = p.combo || 0; p.combo = Math.floor(c / 2); return c; },
      takeInsight: () => { const c = p.insight || 0; p.insight = 0; return c; },
      draw: (n) => drawCards(run, B, p, n),
      drawFor: (t, n) => {
        const tp = t || p;
        if (B.players[B.active] === tp) drawCards(run, B, tp, n);
        else tp.bonusNextDraw = (tp.bonusNextDraw || 0) + n;
      },
      energy: (n) => { p.energy += n; },
      energyFor: (t, n) => {
        const tp = t || p;
        if (B.players[B.active] === tp) tp.energy += n;
        else tp.bonusNextEnergy = (tp.bonusNextEnergy || 0) + n;
      },
      heal: (n) => healBattlePlayer(p, n),
      healAll: (n) => { alivePlayers(B).forEach(x => healBattlePlayer(x, n)); },
      gold: (n) => { addGold(run, n); logBattle(run, B, `${p.name} 获得 ${n} 金币`); },
      taunt: () => { B.tauntId = p.id; },
    };
  }
  function playCard(run, handIndex, targetId) {
    if (!run || run.stage !== 'battle' || !run.battle) return { ok: false, error: '当前不在战斗中' };
    const B = run.battle;
    if (B.over) return { ok: false, error: '战斗已结束' };
    const p = activePlayer(B);
    if (!p) return { ok: false, error: '没有可行动的玩家' };
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= p.hand.length) return { ok: false, error: '手牌不存在' };
    const inst = p.hand[handIndex];
    const def = CARDS[inst.id];
    const cost = cardCost(run, p, inst);
    if (isCurse(inst)) return { ok: false, error: '这张牌打不出' };
    if (p.energy < cost) return { ok: false, error: '能量不足' };
    let enemy = null, ally = null;
    if (def.target === 'enemy') {
      const list = aliveEnemies(B);
      if (!list.length) return { ok: false, error: '没有敌人' };
      if (targetId != null) {
        enemy = list.find(e => e.id === targetId) || null;
        if (!enemy) return { ok: false, needTarget: 'enemy', error: '目标无效' };
      } else if (list.length === 1) enemy = list[0];
      else return { ok: false, needTarget: 'enemy', error: '请选择目标' };
    } else if (def.target === 'ally') {
      const list = alivePlayers(B);
      if (targetId != null) {
        ally = list.find(x => x.id === targetId) || null;
        if (!ally) return { ok: false, needTarget: 'ally', error: '目标无效' };
      } else if (list.length === 1) ally = list[0];
      else return { ok: false, needTarget: 'ally', error: '请选择目标' };
    }
    p.energy -= cost;
    p.hand.splice(handIndex, 1);
    p.flags.cardsPlayedThisTurn = (p.flags.cardsPlayedThisTurn || 0) + 1;
    run.tally.maxCards = Math.max(run.tally.maxCards, p.flags.cardsPlayedThisTurn);
    p.flags.totalCardsPlayed = (p.flags.totalCardsPlayed || 0) + 1;
    if (def.type === 'attack') p.flags.attacksThisTurn = (p.flags.attacksThisTurn || 0) + 1;
    // 职业被动资源（在卡牌结算前获得）
    if (p.cls === 'brawler' && def.type === 'attack') addCombo(p, 1);
    if (p.cls === 'idol') addFans(p, 1);
    if (p.cls === 'warlock' && (def.type === 'skill' || def.type === 'power')) p.insight = (p.insight || 0) + 1;
    const ctx = makeCardCtx(run, B, p, inst, enemy, ally);
    logBattle(run, B, `${p.name} 打出「${cardInstName(inst)}」`);
    def.play(ctx);
    // 遗物：出牌后效果
    if (hasRelic(run, 'r_stick') && p.flags.cardsPlayedThisTurn === 1) addFans(p, 1);
    if (hasRelic(run, 'r_band') && p.flags.cardsPlayedThisTurn === 4) gainBlock(p, 4);
    aliveEnemies(B).forEach(e => {
      if (B.omen === 'boss_sleep' && p.flags.cardsPlayedThisTurn > SHY_FREE) e.block += OMEN_SHY;
      if (e.trait === 'shy' && p.flags.cardsPlayedThisTurn > SHY_FREE) e.block += e.need;
      if (e.trait === 'read' && p.flags.lastType === def.type) e.read += 1;
    });
    p.flags.lastType = def.type;
    // 卡牌去向
    if (def.exhaust || def.type === 'power') p.exhaustPile.push(inst);
    else p.discardPile.push(inst);
    // 战斗结束判定
    if (aliveEnemies(B).length === 0) { resolveBattleWin(run, B); return { ok: true, played: def.name, cost: cost }; }
    aliveEnemies(B).forEach(e => { if (e.drip) damagePlayer(run, B, p, e.drip, `${e.name} 给 ${p.name} 扎了一针，`); });
    if (p.down) passTurn(run, B); // 挨针倒下，直接轮到下一位
    return { ok: true, played: def.name, cost: cost };
  }
  function endTurn(run) {
    if (!run || run.stage !== 'battle' || !run.battle) return { ok: false, error: '当前不在战斗中' };
    const B = run.battle;
    if (B.over) return { ok: false, error: '战斗已结束' };
    const p = activePlayer(B);
    if (!p) return { ok: false, error: '没有可行动的玩家' };
    // 弃掉手牌
    if (p.hand.length) { Array.prototype.push.apply(p.discardPile, p.hand); p.hand = []; }
    if (p.seized) { p.discardPile.push(p.seized); p.seized = null; }
    // 回合结束：自身虚弱 / 易伤衰减
    if (p.weak > 0) p.weak -= 1;
    if (p.vulnerable > 0) p.vulnerable -= 1;
    return passTurn(run, B);
  }
  // 轮到下一位存活玩家；都行动完就轮到敌人
  function passTurn(run, B) {
    if (!alivePlayers(B).length) { resolveDefeat(run, B); return { ok: true, stage: 'result' }; }
    const next = nextAlivePlayer(B, B.active + 1);
    if (next) {
      B.active = next.idx;
      run.turnsTotal += 1;
      logBattle(run, B, `—— 第 ${B.round} 回合 · ${next.name} 的回合 ——`);
      beginPlayerTurn(run, B, false);
      return { ok: true, next: next.id };
    }
    // 敌人行动
    enemyPhase(run, B);
    if (run.stage !== 'battle' || B.over) return { ok: true, enemyPhase: true, stage: run.stage };
    const first = nextAlivePlayer(B, 0);
    if (!first) { resolveDefeat(run, B); return { ok: true, enemyPhase: true, stage: 'result' }; }
    B.round += 1;
    B.tauntId = null;
    B.active = first.idx;
    run.turnsTotal += 1;
    logBattle(run, B, `—— 第 ${B.round} 回合 · ${first.name} 的回合 ——`);
    beginPlayerTurn(run, B, false);
    return { ok: true, newRound: true };
  }
  function enemyPhase(run, B) {
    // 敌人行动前清空格挡
    B.enemies.forEach(e => { if (e.hp > 0 && !e.asleep) e.block = 0; });
    B.acting = true;
    // 毒素结算（黑化：毒层不自然减少）
    const poisonNoDecay = B.players.some(p => p.flags && p.flags.poisonNoDecay);
    for (const e of B.enemies) {
      if (e.hp <= 0) continue;
      if (e.poison > 0) {
        triggerPoisonOnEnemy(run, B, e);
        if (e.hp > 0) {
          if (!poisonNoDecay) e.poison -= 1;
        } else e.poison = 0;
        if (aliveEnemies(B).length === 0) { resolveBattleWin(run, B); return; }
      }
    }
    for (const e of B.enemies) {
      if (e.hp <= 0) continue;
      if (e.wait) { e.wait = false; continue; }
      if (e.stun > 0) {
        e.stun -= 1;
        logBattle(run, B, `${e.name} 被眩晕，无法行动`);
      } else {
        performEnemyMove(run, B, e);
      }
      if (aliveEnemies(B).length === 0) { resolveBattleWin(run, B); return; }
      if (alivePlayers(B).length === 0) { resolveDefeat(run, B); return; }
    }
    if (B.omen === 'boss_shengge') {
      alivePlayers(B).forEach(p => damagePlayer(run, B, p, B.round, '高音'));
      if (alivePlayers(B).length === 0) { resolveDefeat(run, B); return; }
    }
    B.enemies.forEach(e => {
      if (e.hp <= 0) return;
      if (e.weak > 0) e.weak -= 1;
      if (e.vulnerable > 0) e.vulnerable -= 1;
      e.read = 0;
      if (B.omen === 'boss_seki' && B.round % 2 === 0) e.strength += 1;
      if (B.omen === 'boss_haruka') e.block += Math.round(OMEN_BLOCK * e.blockMult);
      if (e.asleep && !--e.asleep) {
        e.block = 0;
        logBattle(run, B, `${e.name} 睡饱了，掀开被窝坐了起来`);
      }
      rollEnemyIntent(run, B, e);
    });
    B.acting = false;
  }
  function rollCardRarity(run, boosted) {
    const act = run.act;
    const rare = 8 + (act - 1) * 5 + (boosted ? 8 : 0);
    const uncommon = 32 + (act - 1) * 2 + (boosted ? 2 : 0);
    const common = Math.max(5, 100 - rare - uncommon);
    const r = rand(run) * (common + uncommon + rare);
    if (r < rare) return 'rare';
    if (r < rare + uncommon) return 'uncommon';
    return 'common';
  }
  function genCardReward(run, count, boosted, players) {
    const clsList = [];
    (players || run.players).forEach(p => { if (clsList.indexOf(p.cls) < 0) clsList.push(p.cls); });
    clsList.push('neutral');
    const opts = [];
    const used = {};
    let guard = 0;
    while (opts.length < count && guard++ < 120) {
      const rarity = rollCardRarity(run, boosted);
      const cls = pick(run, clsList);
      let pool = REWARD_BY_CLASS[cls].filter(id => CARDS[id].rarity === rarity && !used[id]);
      if (!pool.length) pool = REWARD_BY_CLASS[cls].filter(id => !used[id]);
      if (!pool.length) continue;
      const id = pick(run, pool);
      used[id] = true;
      const upChance = (boosted ? 0.14 : 0.04) + (run.act - 1) * 0.04;
      opts.push({ cardId: id, upgraded: rand(run) < upChance });
    }
    return opts;
  }
  // 打完首领按已损失的生命回血，返回提示用的文字
  function healAfterBoss(run) {
    const rate = (DIFFS[run.difficulty] || DIFFS.n1).bossHeal;
    run.players.forEach(p => { p.hp = Math.min(p.maxHp, p.hp + Math.floor((p.maxHp - p.hp) * rate)); });
    return rate >= 1 ? '全队生命回满' : '全队回复失去生命的 ' + Math.round(rate * 100) + '%';
  }
  function resolveBattleWin(run, B) {
    if (run.sim) { B.over = true; B.win = true; return; } // 代打推演
    if (B.over) return;
    B.over = true;
    syncPlayersFromBattle(run, B);
    const kind = B.kind;
    const act = run.act;
    run.battlesWon += 1;
    if (kind === 'elite') run.elitesWon += 1;
    if (kind === 'boss' && act <= LAST_ACT) run.bossesWon += 1;
    const T = run.tally;
    if (kind === 'battle') T.battles[act - 1] += 1;
    if (kind === 'elite') T.elites[act - 1] += 1;
    if (!B.hurt && kind === 'elite') T.cleanElites += 1;
    if (!B.hurt && kind === 'boss') T.cleanBosses += 1;
    // 复活倒地队友
    const reviveRatio = hasRelic(run, 'r_medkit') ? 0.5 : 0.3;
    run.players.forEach(p => { if (p.hp <= 0) p.hp = Math.max(1, Math.floor(p.maxHp * reviveRatio)); });
    // 战斗胜利回血遗物
    const healN = (hasRelic(run, 'r_badge') ? 4 : 0) + (hasRelic(run, 'r_medkit') ? 3 : 0);
    if (healN > 0) run.players.forEach(p => { p.hp = Math.min(p.maxHp, p.hp + healN); });
    const diff = DIFFS[run.difficulty];
    if (act > LAST_ACT) { run.clinic = 'won'; finishRun(run, true); return; }
    // 最后一幕的第二名首领：先回一口血，回到路上再打
    if (kind === 'boss' && diff.twoBoss && act >= LAST_ACT && !run.secondBoss) {
      run.secondBoss = true;
      const beaten = run.bossByAct[act];
      run.bossByAct[act] = pick(run, currentAct(run).bosses.filter(k => k !== beaten));
      const healed = healAfterBoss(run);
      run.battle = null;
      run.stage = 'map';
      run.choices = genChoices(run);
      pushNotice(run, `${ENEMIES[beaten].name}下台了，${healed}。还有一名首领！`);
      return;
    }
    // 金币
    let gold = kind === 'boss' ? (75 + act * 10) : kind === 'elite' ? (42 + act * 8) : (18 + act * 4);
    gold = Math.round(gold * diff.gold) + randInt(run, 9) - 4;
    if (hasRelic(run, 'r_trophy')) gold += 25;
    if (hasRelic(run, 'r_egg')) gold += 40;
    gold = Math.max(0, gold);
    addGold(run, gold);
    logBattle(run, B, `战斗胜利！获得 ${gold} 金币`);
    // 奖励
    const isBoss = kind === 'boss';
    const isElite = kind === 'elite';
    const cardCount = (isBoss || isElite ? 4 : 3) + (hasRelic(run, 'r_clover') ? 1 : 0);
    // 每人一份自己的选项，按座位顺序轮流选
    const picks = run.players.map(p => ({
      ownerId: p.id, options: genCardReward(run, cardCount, isBoss || isElite, [p]), done: false, card: null,
    }));
    let relicOptions = [];
    if (isBoss) {
      const pool = BOSS_RELIC_POOL.filter(id => run.relics.indexOf(id) < 0);
      const copy = pool.slice();
      for (let i = 0; i < 2 && copy.length; i++) {
        const id = weightedPick(run, copy, x => x === 'r_bottle' ? 45 : 55);
        if (id) { relicOptions.push(id); copy.splice(copy.indexOf(id), 1); }
      }
    } else if (isElite) {
      const id = randomRelicId(run, 'elite');
      if (id) relicOptions = [id];
    }
    run.reward = {
      kind: kind, act: act, boss: isBoss, elite: isElite, gold: gold,
      picks: picks, turn: 0, cardOptions: picks[0].options, relicOptions: relicOptions,
      cardPicked: false,
      relicTaken: false, pickedRelicIndex: -1, pickedRelic: null,
    };
    run.stage = 'reward';
    B.players.forEach(p => { p.hand = []; });
  }
  function resolveDefeat(run, B) {
    if (run.sim) { B.over = true; B.lose = true; return; }
    if (B) {
      if (B.over) return;
      B.over = true;
      syncPlayersFromBattle(run, B);
    }
    // 走到咕咕诊所就已经通关了，输给露蒂丝不收回
    if (run.cleared) run.clinic = 'lost';
    finishRun(run, !!run.cleared);
  }
  function finishRun(run, victory) {
    if (run.stage === 'result') return;
    const n = run.players.length;
    const sheet = scoreSheet(run, !!victory);
    run.stage = 'result';
    run.reward = null;
    run.result = {
      victory: !!victory, clinic: run.clinic, score: sheet.total, sheet: sheet,
      difficulty: run.difficulty, diffName: (DIFFS[run.difficulty] || DIFFS.n1).name, diffFactor: sheet.factor,
      players: n,
      act: run.act, actName: currentAct(run).name,
      bosses: run.bossesWon, battles: run.battlesWon, elites: run.elitesWon,
      goldEarned: run.goldEarned || 0,
      classes: run.players.map(p => p.cls), names: run.players.map(p => p.name),
      victory: !!victory,
    };
  }

  // ---------------------------------------------------------------------------
  // 奖励流程
  // ---------------------------------------------------------------------------
  function eligibleOwnersForCard(run, cardId) {
    const def = CARDS[cardId];
    if (!def) return [];
    return run.players.filter(p => def.cls === 'neutral' || p.cls === def.cls).map(p => p.id);
  }
  // 记下当前这位的选择，轮到下一位；都选完才算结束
  function rewardAdvance(R, card) {
    const cur = R.picks[R.turn];
    cur.done = true; cur.card = card;
    if (R.turn + 1 < R.picks.length) { R.turn += 1; R.cardOptions = R.picks[R.turn].options; }
    else R.cardPicked = true;
  }
  function rewardPickCard(run, index) {
    if (!run || run.stage !== 'reward' || !run.reward) return { ok: false, error: '当前没有奖励' };
    const R = run.reward;
    if (R.cardPicked) return { ok: false, error: '已经选过卡牌' };
    const opt = R.cardOptions && R.cardOptions[index];
    if (!opt) return { ok: false, error: '无效的卡牌选项' };
    addCardToPlayer(run, R.picks[R.turn].ownerId, opt.cardId, opt.upgraded);
    rewardAdvance(R, { cardId: opt.cardId, upgraded: opt.upgraded });
    return { ok: true };
  }
  function rewardSkipCard(run) {
    if (!run || run.stage !== 'reward' || !run.reward) return { ok: false, error: '当前没有奖励' };
    const R = run.reward;
    if (R.cardPicked) return { ok: false, error: '已经选过卡牌' };
    rewardAdvance(R, null);
    addGold(run, 10);
    return { ok: true };
  }
  function rewardPickRelic(run, index) {
    if (!run || run.stage !== 'reward' || !run.reward) return { ok: false, error: '当前没有奖励' };
    const R = run.reward;
    if (R.relicTaken) return { ok: false, error: '已经选过遗物' };
    const id = R.relicOptions && R.relicOptions[index];
    if (!id) return { ok: false, error: '无效的遗物选项' };
    grantRelic(run, id);
    R.relicTaken = true; R.pickedRelicIndex = index; R.pickedRelic = id;
    return { ok: true };
  }
  // 精英的病历本：拿了就不要遗物
  function rewardTakeSlip(run) {
    const R = run && run.stage === 'reward' ? run.reward : null;
    if (!R || !R.elite || !slipOpen(run, 'record')) return { ok: false, error: '现在拿不到病历本' };
    if (R.relicTaken) return { ok: false, error: '已经选过遗物' };
    run.slips.record = true; R.relicTaken = true; R.slip = true;
    return { ok: true };
  }
  function rewardContinue(run) {
    if (!run || run.stage !== 'reward' || !run.reward) return { ok: false, error: '当前没有奖励' };
    const R = run.reward;
    if (!R.cardPicked) return { ok: false, error: '还有人没选牌' };
    if (R.relicOptions && R.relicOptions.length && !R.relicTaken) return { ok: false, error: '请先选择一件遗物' };
    const wasBoss = R.boss;
    run.reward = null;
    run.battle = null;
    if (wasBoss) {
      if (run.act === LAST_ACT) {
        if (!allSlips(run)) { finishRun(run, true); return { ok: true, victory: true }; }
        run.cleared = run.turnsTotal;
      }
      run.act += 1; run.step = 0;
      const gloom = (DIFFS[run.difficulty] || DIFFS.n1).nightmare && run.act <= LAST_ACT;
      if (gloom) run.players.forEach(p => p.deck.push(makeCardInst(run, 'x_past', false)));
      const healed = healAfterBoss(run);
      if (hasRelic(run, 'r_map')) run.players.forEach(p => { p.maxHp += 6; p.hp += 6; });
      run.choices = genChoices(run);
      run.stage = 'map';
      run.actIntro = true;
      pushNotice(run, run.cleared ? `三幕已经通关！三张单子交上去，咕咕诊所开门了，${healed}。` : `进入${currentAct(run).name}，${healed}。${gloom ? `每人牌组多了一张「${CARDS.x_past.name}」。` : ''}`);
      return { ok: true, nextAct: true, cleared: !!run.cleared };
    }
    advanceStep(run);
    return { ok: true, next: 'map' };
  }

  // ---------------------------------------------------------------------------
  // 奇遇事件：流程与奖励辅助
  // ---------------------------------------------------------------------------
  function grantRandomCardToRun(run, opts) {
    opts = opts || {};
    const poolCls = [];
    run.players.forEach(p => { if (poolCls.indexOf(p.cls) < 0) poolCls.push(p.cls); });
    poolCls.push('neutral');
    const boosted = opts.rarity === 'high';
    for (let attempt = 0; attempt < 40; attempt++) {
      const rarity = rollCardRarity(run, boosted);
      for (let tries = 0; tries < 12; tries++) {
        const cls = pick(run, poolCls);
        const ids = REWARD_BY_CLASS[cls].filter(id => CARDS[id].rarity === rarity);
        if (!ids.length) continue;
        const cardId = pick(run, ids);
        const owners = run.players.filter(p => (CARDS[cardId].cls === 'neutral' || p.cls === CARDS[cardId].cls) && p.deck.length < 40);
        if (!owners.length) continue;
        const owner = pick(run, owners);
        const inst = addCardToPlayer(run, owner.id, cardId, false);
        if (inst) return CARDS[cardId].name + '（' + owner.name + '）';
      }
    }
    return null;
  }
  function upgradeRandomCards(run, n) {
    const cands = [];
    run.players.forEach(p => p.deck.forEach(inst => { if (canUpgrade(inst)) cands.push(inst); }));
    shuffle(run, cands);
    const names = [];
    for (let i = 0; i < Math.min(n, cands.length); i++) {
      cands[i].upgraded = true;
      names.push(cardInstName(cands[i]));
      if (run.event) (run.event.upgraded = run.event.upgraded || []).push(cands[i].id);
    }
    return names;
  }
  function removeStarterCardsRandom(run, n) {
    const removed = [];
    const isStarter = inst => CARDS[inst.id] && CARDS[inst.id].rarity === 'starter';
    if (n == null) {
      run.players.forEach(p => {
        if (p.deck.length <= 5) return;
        const cands = p.deck.filter(isStarter);
        if (!cands.length) return;
        const inst = pick(run, cands);
        const idx = p.deck.indexOf(inst);
        if (idx >= 0) { p.deck.splice(idx, 1); removed.push(CARDS[inst.id].name); }
      });
      return removed;
    }
    for (let k = 0; k < n; k++) {
      const cands = [];
      run.players.forEach(p => {
        if (p.deck.length <= 5) return;
        p.deck.forEach(inst => { if (isStarter(inst)) cands.push({ p: p, inst: inst }); });
      });
      if (!cands.length) break;
      const c = pick(run, cands);
      const idx = c.p.deck.indexOf(c.inst);
      if (idx >= 0) { c.p.deck.splice(idx, 1); removed.push(CARDS[c.inst.id].name); }
    }
    return removed;
  }
  function eventApi(run) {
    return {
      healAll: function (n) {
        let healed = 0;
        run.players.forEach(p => {
          const before = p.hp;
          p.hp = Math.min(p.maxHp, p.hp + Math.max(0, Math.floor(n)));
          healed += p.hp - before;
        });
        return healed;
      },
      addMaxHpAll: function (m, heal) {
        run.players.forEach(p => {
          p.maxHp += Math.max(0, Math.floor(m));
          if (heal) p.hp = Math.min(p.maxHp, p.hp + Math.max(0, Math.floor(heal)));
        });
      },
      gold: function (n) { return addGold(run, n); },
      damageAll: function (n) {
        let lost = 0;
        run.players.forEach(p => {
          const before = p.hp;
          p.hp = Math.max(1, p.hp - Math.max(0, Math.floor(n)));
          lost += before - p.hp;
        });
        return lost;
      },
      grantRelic: function (kind) {
        const id = randomRelicId(run, kind && kind !== 'random' ? kind : 'normal');
        if (!id) return null;
        return grantRelic(run, id);
      },
      grantRandomCard: function (opts) { return grantRandomCardToRun(run, opts); },
      upgradeRandom: function (n) { return upgradeRandomCards(run, n); },
      removeStarterRandom: function (n) { return removeStarterCardsRandom(run, n); },
    };
  }
  function startEvent(run) {
    let pool = EVENTS.filter(e => run.usedEvents.indexOf(e.id) < 0);
    if (!pool.length) { run.usedEvents = []; pool = EVENTS.slice(); }
    const ev = pick(run, pool);
    run.usedEvents.push(ev.id);
    run.event = { id: ev.id, done: false, choice: -1, result: null };
    run.stage = 'event';
  }
  function eventChoose(run, index) {
    if (!run || run.stage !== 'event' || !run.event) return { ok: false, error: '当前不在事件中' };
    const st = run.event;
    const ev = EVENT_MAP[st.id];
    if (!ev) return { ok: false, error: '事件不存在' };
    if (st.done) return { ok: false, error: '事件已经结束' };
    const opt = ev.options[index];
    if (!opt) return { ok: false, error: '无效的选项' };
    if (opt.needGold && run.gold < opt.needGold) return { ok: false, error: '金币不足（需要 ' + opt.needGold + '）' };
    let text = '';
    try { text = opt.apply(run, eventApi(run)); } catch (err) { text = '事件结算完成。'; }
    st.done = true; st.choice = index; st.result = String(text || '');
    return { ok: true, text: st.result };
  }
  function eventContinue(run) {
    if (!run || run.stage !== 'event' || !run.event) return { ok: false, error: '当前不在事件中' };
    if (!run.event.done) return { ok: false, error: '请先做出选择' };
    run.event = null;
    advanceStep(run);
    return { ok: true };
  }

  // ---------------------------------------------------------------------------
  // 商店
  // ---------------------------------------------------------------------------
  function startShop(run) {
    const mult = (DIFFS[run.difficulty] || DIFFS.n1).price;
    if (hasRelic(run, 'r_piggy')) addGold(run, 25);
    const cardOpts = genCardReward(run, 5 + (run.act >= 3 ? 1 : 0), run.act >= 2);
    const cards = cardOpts.map(o => {
      const def = CARDS[o.cardId];
      const base = SHOP_CARD_PRICE[def.rarity] || 45;
      const price = Math.round(base * (1 + 0.12 * (run.act - 1)) * (o.upgraded ? 1.3 : 1) * mult);
      return { cardId: o.cardId, upgraded: !!o.upgraded, price: price, sold: false, eligible: eligibleOwnersForCard(run, o.cardId) };
    });
    const relics = [];
    const used = {};
    let guard = 0;
    while (relics.length < 3 && guard++ < 80) {
      const id = randomRelicId(run, 'normal');
      if (!id || used[id]) continue;
      used[id] = true;
      relics.push({ id: id, price: Math.round(RELICS[id].price * mult), sold: false });
    }
    run.shop = { cards: cards, relics: relics };
    run.stage = 'shop';
  }
  function shopRemoveCost(run) { return Math.round((35 + (run.shopRemovals || 0) * 20) * (DIFFS[run.difficulty] || DIFFS.n1).price); }
  function shopBuyCard(run, index, ownerId) {
    if (!run || run.stage !== 'shop' || !run.shop) return { ok: false, error: '当前不在商店' };
    const item = run.shop.cards[index];
    if (!item) return { ok: false, error: '商品不存在' };
    if (item.sold) return { ok: false, error: '这件商品已经售出' };
    if (run.gold < item.price) return { ok: false, error: '金币不足（需要 ' + item.price + '）' };
    const eligible = eligibleOwnersForCard(run, item.cardId);
    if (!eligible.length) return { ok: false, error: '队伍里没有能使用这张牌的玩家' };
    let pid = ownerId;
    if (pid == null) {
      if (eligible.length === 1) pid = eligible[0];
      else return { ok: false, needOwner: true, eligible: eligible, error: '请选择购买给谁' };
    }
    if (eligible.indexOf(pid) < 0) return { ok: false, needOwner: true, eligible: eligible, error: '该玩家无法使用这张牌' };
    const owner = run.players.find(p => p.id === pid);
    if (!owner) return { ok: false, error: '没有这个玩家' };
    if (owner.deck.length >= 40) return { ok: false, error: '该玩家的牌组已满' };
    addGold(run, -item.price);
    addCardToPlayer(run, pid, item.cardId, item.upgraded);
    item.sold = true; item.ownerId = pid;
    return { ok: true, price: item.price };
  }
  function shopBuyRelic(run, index) {
    if (!run || run.stage !== 'shop' || !run.shop) return { ok: false, error: '当前不在商店' };
    const item = run.shop.relics[index];
    if (!item) return { ok: false, error: '商品不存在' };
    if (item.sold) return { ok: false, error: '这件遗物已经售出' };
    if (run.relics.indexOf(item.id) >= 0) return { ok: false, error: '已经拥有这件遗物' };
    if (run.gold < item.price) return { ok: false, error: '金币不足（需要 ' + item.price + '）' };
    addGold(run, -item.price);
    grantRelic(run, item.id);
    item.sold = true;
    return { ok: true, price: item.price };
  }
  function shopRemoveCard(run, ownerId, cardUid) {
    if (!run || run.stage !== 'shop' || !run.shop) return { ok: false, error: '当前不在商店' };
    if (run.shop.removed) return { ok: false, error: '这次商店已经删过一张牌了' };
    const price = shopRemoveCost(run);
    if (run.gold < price) return { ok: false, error: '金币不足（需要 ' + price + '）' };
    const owner = run.players.find(p => p.id === ownerId);
    if (!owner) return { ok: false, error: '没有这个玩家' };
    const idx = owner.deck.findIndex(inst => inst.uid === cardUid);
    if (idx < 0) return { ok: false, error: '牌组里没有这张牌' };
    if (owner.deck.length <= 5) return { ok: false, error: '牌组至少要保留 5 张牌' };
    const name = cardInstName(owner.deck[idx]);
    owner.deck.splice(idx, 1);
    addGold(run, -price);
    run.shopRemovals = (run.shopRemovals || 0) + 1;
    run.shop.removed = true; run.shop.removedName = name; run.shop.removedOwner = owner.name;
    return { ok: true, price: price };
  }
  function shopBuySlip(run) {
    if (!run || run.stage !== 'shop' || !slipOpen(run, 'bill')) return { ok: false, error: '现在买不到缴费单' };
    if (run.gold < BILL_PRICE) return { ok: false, error: '金币不足（需要 ' + BILL_PRICE + '）' };
    addGold(run, -BILL_PRICE);
    run.slips.bill = true; run.shop.slip = true;
    return { ok: true };
  }
  function shopLeave(run) {
    if (!run || run.stage !== 'shop') return { ok: false, error: '当前不在商店' };
    run.shop = null;
    advanceStep(run);
    return { ok: true };
  }

  // ---------------------------------------------------------------------------
  // 休整点
  // ---------------------------------------------------------------------------
  function restHeal(run) {
    if (!run || run.stage !== 'rest') return { ok: false, error: '当前不在休整点' };
    if (run.restInfo && run.restInfo.done) return { ok: false, error: '已经选择过休整方式' };
    const cup = hasRelic(run, 'r_cup') ? 12 : 0;
    let total = 0;
    run.players.forEach(p => {
      const amt = Math.floor(p.maxHp * 0.3) + cup;
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + amt);
      total += p.hp - before;
    });
    run.restInfo = { done: true, type: 'heal', result: '全队好好休息了一晚，共回复 ' + total + ' 点生命。' };
    return { ok: true, text: run.restInfo.result };
  }
  function restUpgrade(run, ownerId, cardUid) {
    if (!run || run.stage !== 'rest') return { ok: false, error: '当前不在休整点' };
    if (run.restInfo && run.restInfo.done) return { ok: false, error: '已经选择过休整方式' };
    const owner = run.players.find(p => p.id === ownerId);
    if (!owner) return { ok: false, error: '没有这个玩家' };
    const inst = owner.deck.find(c => c.uid === cardUid);
    if (!inst) return { ok: false, error: '牌组里没有这张牌' };
    if (inst.upgraded) return { ok: false, error: '这张牌已经强化过了' };
    if (!canUpgrade(inst)) return { ok: false, error: '这张牌不能强化' };
    inst.upgraded = true;
    run.restInfo = { done: true, type: 'upgrade', result: owner.name + ' 顿悟了，「' + cardInstName(inst) + '」强化成功！' };
    return { ok: true, text: run.restInfo.result };
  }
  function restTrain(run) {
    if (!run || run.stage !== 'rest') return { ok: false, error: '当前不在休整点' };
    if (run.restInfo && run.restInfo.done) return { ok: false, error: '已经选择过休整方式' };
    run.players.forEach(p => { p.maxHp += 6; p.hp = Math.min(p.maxHp, p.hp + 6); });
    run.restInfo = { done: true, type: 'train', result: '全队完成体能加练：最大生命 +6 并回复 6 点生命。' };
    return { ok: true, text: run.restInfo.result };
  }
  function restSlip(run) {
    if (!run || run.stage !== 'rest' || !slipOpen(run, 'ticket')) return { ok: false, error: '现在挂不了号' };
    if (run.restInfo && run.restInfo.done) return { ok: false, error: '已经选择过休整方式' };
    run.slips.ticket = true;
    run.restInfo = { done: true, type: 'slip', result: '排了一晚上的队，拿到了咕咕诊所的挂号单。' };
    return { ok: true, text: run.restInfo.result };
  }
  function restContinue(run) {
    if (!run || run.stage !== 'rest') return { ok: false, error: '当前不在休整点' };
    if (!run.restInfo || !run.restInfo.done) return { ok: false, error: '请先选择休整方式' };
    run.restInfo = null;
    advanceStep(run);
    return { ok: true };
  }

  // ---------------------------------------------------------------------------
  // AI：出牌。把这回合能出的顺序试一遍，每种都推演到敌人出手之后，挑局面最好的
  // ---------------------------------------------------------------------------
  // 局面各项值多少分，用自动对局调出来的。多人时取全队平均
  const AI_WEIGHT = {
    brawler: { low: 0.35, ehp: 0.32, alive: 8.3, blk: 0.143, str: 1.34, dex: 1.77, thorns: 1, res: 0.5, pois: 0.37, weak: 0.74, vuln: 0.9, flag: 5 },
    idol: { low: 1.51, ehp: 0.32, alive: 3.2, blk: 0.026, str: 1.24, dex: 1.5, thorns: 0.8, res: 0.13, pois: 0.91, weak: 0.9, vuln: 0.35, flag: 2.7 },
    warlock: { low: 0.6, ehp: 0.32, alive: 3.6, blk: 0.024, str: 2.29, dex: 0.58, thorns: 1.33, res: 0.53, pois: 0.11, weak: 0.79, vuln: 0.71, flag: 7 },
    guardian: { low: 0.52, ehp: 0.62, alive: 1.9, blk: 0.018, str: 2.18, dex: 1.5, thorns: 1.64, res: 0.5, pois: 0.39, weak: 0.9, vuln: 0.72, flag: 7 },
  };
  // 每张牌用掉多少职业资源，牌组里这类牌越多，攒资源越值
  const AI_SPENDER = {
    b_charge: 1, b_whirl: 2.4, b_finish: 3, b_barrage: 1, b_qi: 1, b_twin: 0.6, b_shoulder: 0.8,
    i_beam: 2, i_handshake: 0.5, i_shine: 0.6, i_concert: 1.8, w_omen: 4,
  };
  const AI_DEPTH = 14, AI_MAX_TRY = 1500;
  function aiCloneBattle(B) {
    return Object.assign({}, B, {
      log: [],
      players: B.players.map(p => Object.assign({}, p, {
        hand: p.hand.slice(), drawPile: p.drawPile.slice(), discardPile: p.discardPile.slice(), exhaustPile: p.exhaustPile.slice(), flags: Object.assign({}, p.flags),
      })),
      enemies: B.enemies.map(e => Object.assign({}, e)),
    });
  }
  // 推演用的假对局：不记日志、不结算奖励，也不动真对局的随机数
  function aiSimRun(run, B, rng) {
    return {
      sim: true, rngState: rng, relics: run.relics, stage: 'battle', battle: B, players: run.players, difficulty: run.difficulty, act: run.act,
      gold: 0, goldEarned: 0, score: 0, tally: { maxHit: 0, maxCards: 0, battles: [0, 0, 0], elites: [0, 0, 0] },
    };
  }
  function aiWeights(B) {
    const W = {};
    Object.keys(AI_WEIGHT.brawler).forEach(k => { W[k] = B.players.reduce((s, p) => s + AI_WEIGHT[p.cls][k], 0) / B.players.length; });
    // 每位玩家手上的职业资源值不值钱
    W.spend = B.players.map(p => {
      const deck = p.hand.concat(p.drawPile, p.discardPile);
      const n = deck.reduce((s, c) => s + (AI_SPENDER[c.id] || 0), 0);
      return Math.min(1.6, n * 10 / Math.max(8, deck.length) / 3);
    });
    return W;
  }
  // 现在收手的话，敌人打完之后局面值多少分
  function aiJudge(run, B0, W) {
    const B = aiCloneBattle(B0), R = aiSimRun(run, B, run.rngState);
    if (!B.over) {
      const p = B.players[B.active];
      if (p.weak > 0) p.weak--;
      if (p.vulnerable > 0) p.vulnerable--;
      p.hand = [];
      enemyPhase(R, B);
    }
    let v = B.lose || B.players.every(p => p.down) ? -400 : 0;
    const foes = B.enemies.filter(e => e.hp > 0);
    const foeHp = foes.reduce((s, e) => s + e.hp + (e.asleep ? e.block : 0), 0);
    const long = Math.min(6, foeHp / (22 * B.players.length)); // 还要打多久，越久强化越值
    const rush = 1 + Math.max(0, B.round - 12) / 8; // 拖太久就更看重输出
    foes.forEach(e => {
      const big = e.boss ? 1.6 : 1;
      const poison = Math.min(e.hp, e.poison * (e.poison + 1) / 2, e.poison * 6);
      v -= rush * (W.ehp * (e.hp + (e.asleep ? e.block * 0.8 : 0)) - poison * W.pois) + W.alive * (e.boss ? 2 : 1);
      v += (Math.min(3, e.weak) * W.weak + Math.min(3, e.vulnerable) * W.vuln) * big + Math.min(1, e.stun) * 8 - e.strength * 1.2;
    });
    B.players.forEach(p => {
      if (p.down) { v -= 60; return; }
      v += p.hp + Math.min(0, p.hp - p.maxHp * 0.3) * W.low;
      if (B.win) return;
      const f = p.flags;
      if (p.cls === 'guardian') v += (f.fullKeepBlock ? 1 : 0.5) * p.block * W.blk * 8;
      v += (p.strength * W.str + p.dex * W.dex + p.thorns * W.thorns) * long / 2.5;
      v += (p.cls === 'brawler' ? p.combo : p.cls === 'idol' ? p.fans : p.cls === 'warlock' ? p.insight : 0) * W.res * W.spend[p.idx] * Math.min(1, long);
      v += ((Number(f.extraCombo) || 0) + (Number(f.extraFans) || 0) + (f.poisonBonus || 0) + (f.fullKeepBlock ? 1 : 0)) * W.flag * Math.min(1.5, long / 2);
      v -= p.weak * 1.2 + p.vulnerable * 1.5;
    });
    return B.win ? v + 1000 : v;
  }
  // 不同出牌顺序走到同一个局面时只算一次
  function aiStateKey(B) {
    const p = B.players[B.active];
    return [p.energy, p.hand.map(c => c.id + (c.upgraded ? '+' : '')).sort().join(), p.hp, B.players.map(q => q.block).join(),
      p.strength, p.dex, p.thorns, p.combo, p.fans, p.insight, p.discardPile.length, p.flags.lastType || '',
      B.enemies.map(e => [e.hp, e.block, e.poison, e.weak, e.vulnerable, e.stun, e.read, e.tn, e.asleep].join()).join('/')].join('|');
  }
  function aiMakePlan(run) {
    const B = aiCloneBattle(run.battle), me = B.active, W = aiWeights(B);
    const R = aiSimRun(run, B, (run.rngState ^ 0x5bd1e995) >>> 0 || 7);
    // 重新洗一遍再推演，不偷看真正的抽牌顺序
    shuffle(R, B.players[me].drawPile);
    let best = { v: aiJudge(R, B, W), path: [] };
    let beam = [{ B: B, rng: R.rngState, path: [] }];
    const width = B.players.length > 1 ? 5 : 7, seen = new Set();
    for (let d = 0, tries = 0; d < AI_DEPTH && beam.length && tries < AI_MAX_TRY; d++) {
      const next = [];
      beam.forEach(s => {
        const p = s.B.players[me], done = {};
        p.hand.forEach((c, i) => {
          const same = c.id + (c.upgraded ? '+' : '');
          if (done[same] || cardCost(run, p, c) > p.energy) return;
          done[same] = true;
          const kind = CARDS[c.id].target;
          const targets = kind === 'enemy' ? aliveEnemies(s.B).map(e => e.id) : kind === 'ally' ? alivePlayers(s.B).map(q => q.id) : [null];
          targets.forEach(t => {
            const N = aiCloneBattle(s.B), r = aiSimRun(run, N, s.rng), left = p.drawPile.length;
            if (!playCard(r, i, t).ok) return;
            const key = aiStateKey(N);
            if (seen.has(key)) return;
            seen.add(key); tries += 1;
            const node = { B: N, rng: r.rngState, path: s.path.concat({ uid: c.uid, target: t, drew: N.players[me].drawPile.length !== left }) };
            node.v = aiJudge(r, N, W) + (N.over ? 0 : N.players[me].energy * 0.35);
            if (node.v > best.v + 1e-9) best = node;
            if (!N.over && N.active === me) next.push(node);
          });
        });
      });
      beam = next.sort((a, b) => b.v - a.v).slice(0, width);
    }
    return best.path;
  }
  // 想好的顺序留着接着出；抽了新牌、局面和预想不同（比如中途换人打过）就重想
  const AI_PLAN = { battle: null, sig: '', path: [] };
  function aiPlanSig(B) {
    const p = B.players[B.active];
    return B.round + '|' + B.active + '|' + p.energy + '|' + p.hand.map(c => c.uid).join();
  }
  // 返回下一张要出的牌；返回 null 表示结束回合
  function aiChoosePlay(run) {
    const B = run.battle, sig = aiPlanSig(B);
    if (AI_PLAN.battle !== B || AI_PLAN.sig !== sig) Object.assign(AI_PLAN, { battle: B, sig: sig, path: aiMakePlan(run) });
    const next = AI_PLAN.path[0];
    if (!next) return null;
    const i = B.players[B.active].hand.findIndex(c => c.uid === next.uid);
    return i < 0 ? null : { handIndex: i, targetId: next.target, cardId: B.players[B.active].hand[i].id };
  }
  function aiPlayStep(run) {
    if (!run || run.stage !== 'battle' || !run.battle) return { ok: false, error: '当前不在战斗中' };
    const B = run.battle;
    if (B.over) return { ok: false, error: '战斗已结束' };
    if (!activePlayer(B)) return { ok: false, error: '没有可行动的玩家' };
    const best = aiChoosePlay(run);
    const res = best && playCard(run, best.handIndex, best.targetId);
    if (!res || !res.ok) {
      AI_PLAN.battle = null;
      endTurn(run);
      return { ok: true, ended: true };
    }
    if (AI_PLAN.path.shift().drew || B.over) AI_PLAN.battle = null;
    else AI_PLAN.sig = aiPlanSig(B);
    return { ok: true, played: res.played, handIndex: best.handIndex, cardId: best.cardId };
  }

  // ---------------------------------------------------------------------------
  // AI：地图 / 事件 / 奖励 / 商店 / 休整 决策
  // ---------------------------------------------------------------------------
  const AI_RELIC_SCORE = {
    r_amp: 6.0, r_bottle: 5.2, r_book: 5.0, r_heart: 4.6, r_shades: 4.5, r_clock: 3.8, r_claw: 4.6, r_mushroom: 4.3,
    r_doll: 4.0, r_medkit: 4.0, r_badge: 3.4, r_egg: 3.6, r_trophy: 3.1, r_helmet: 3.7, r_belt: 3.6, r_band: 3.2,
    r_clover: 3.2, r_map: 3.0, r_piggy: 2.8, r_cup: 2.8,
    r_glove: 3, r_stick: 3, r_fish: 3, r_shell: 3,
  };
  function aiAvgHpRatio(run) {
    if (!run.players.length) return 0;
    return run.players.reduce((s, p) => s + p.hp / p.maxHp, 0) / run.players.length;
  }
  function aiCardStaticScore(cardId, upgraded) {
    const def = CARDS[cardId];
    let sc = def.rarity === 'rare' ? 5.2 : def.rarity === 'uncommon' ? 3.4 : 2.2;
    if (upgraded) sc += 0.8;
    if (def.cls === 'neutral') {
      if (cardId === 'n_charge') sc += 1.0;
      else if (cardId === 'n_peek' || cardId === 'n_ad') sc += 0.3;
      else sc -= 0.1;
    } else sc += 0.3;
    return sc;
  }
  // 随机选牌打几千局，拿了这张牌通关率高多少个百分点。小于 0 就不如不拿
  const AI_CARD_VALUE = {
    brawler: { b_shoulder: 22.5, b_finish: 14.4, n_milktea: 9.2, b_burst: 5.4, b_qi: 5, b_charge: 4.7, b_twin: 4.5, b_barrage: 3.5, n_poke: 2.1, b_whirl: 0.5, b_parry: 0.5, b_roar: 0.1, n_charge: -3.3, n_peek: -5.4, n_ad: -7.9 },
    idol: { i_cheer: 16.3, i_handshake: 16.1, i_super: 13.8, i_encore: 12.1, n_milktea: 11.9, i_shine: 11.7, i_light: 9.3, i_concert: 8.2, i_slogan: 7.4, n_charge: 4, n_peek: 3.8, n_poke: 2, i_glow: -0.1, i_chorus: -0.9, n_ad: -3.1 },
    warlock: { w_curse: 16.4, w_catalyze: 12, w_field: 7.3, w_barrier: 7.3, n_milktea: 6, w_nap: 5.2, w_dark: 7, w_fishking: 4, w_notes: 3.6, w_loop: 2.4, w_spit: 3, n_charge: 0.8, n_poke: -1.2, w_saltfish: 0, n_peek: -7.1, n_ad: -8.1, w_overtime: -10.7 },
    guardian: { g_form: 20.1, g_iron: 15.6, g_absolute: 15.4, g_regen: 12.5, g_titan: 10.7, g_aegis: 10, g_armor: 7.6, g_wall: 6.8, g_charge: 6, g_guardall: 3.1, n_ad: 0.1, n_milktea: -1.5, g_burst: -2.7, n_charge: -3.2, g_claw: -3.4, n_peek: -4.1, n_poke: -5.5 },
  };
  function aiCardScore(p, cardId, upgraded) {
    const v = AI_CARD_VALUE[p.cls][cardId] || 0, have = p.deck.filter(c => c.id === cardId).length;
    return v * Math.pow(0.8, have) + (upgraded ? 1 : 0); // 同一张牌拿多了没那么值
  }
  function aiPickOwner(run, eligible) {
    let pid = eligible[0];
    eligible.forEach(id => {
      const p = run.players.find(x => x.id === id);
      const bp = run.players.find(x => x.id === pid);
      if (p && bp && p.deck.length < bp.deck.length) pid = id;
    });
    return pid;
  }
  function aiRewardCard(run) {
    const R = run.reward, p = run.players.find(x => x.id === R.picks[R.turn].ownerId);
    let best = -1, bestScore = 0;
    R.cardOptions.forEach((o, i) => {
      const sc = aiCardScore(p, o.cardId, o.upgraded);
      if (sc > bestScore) { bestScore = sc; best = i; }
    });
    if (best >= 0) {
      const cardId = R.cardOptions[best].cardId;
      if (rewardPickCard(run, best).ok) return { action: 'pickCard', cardId: cardId };
    }
    rewardSkipCard(run);
    return { action: 'skipCard' };
  }
  function aiRewardStep(run) {
    const R = run.reward;
    if (!R.cardPicked) return aiRewardCard(run);
    if (!R.relicTaken && R.relicOptions && R.relicOptions.length) {
      let bi = 0, bs = -1;
      R.relicOptions.forEach((id, i) => { const sc = AI_RELIC_SCORE[id] || 3; if (sc > bs) { bs = sc; bi = i; } });
      const r = rewardPickRelic(run, bi);
      if (r.ok) return { action: 'pickRelic', relic: R.relicOptions[bi] };
    }
    const r = rewardContinue(run);
    return { action: 'continue', ok: r.ok };
  }
  function aiMapChoice(run) {
    const opts = run.choices || [];
    const avg = aiAvgHpRatio(run);
    let bestIdx = 0, bestScore = -Infinity;
    opts.forEach((opt, i) => {
      const hurt = 1 - avg;
      let sc = 0;
      if (opt.type === 'battle') sc = 3.0;
      else if (opt.type === 'elite') sc = (avg > 0.78 ? 3.3 : avg > 0.6 ? 1.0 : 0.2) + (run.act >= 2 ? 0.3 : 0);
      else if (opt.type === 'event') sc = 2.8;
      else if (opt.type === 'shop') sc = run.gold >= 90 ? 3.0 : (run.gold >= 45 ? 1.9 : 1.0);
      else if (opt.type === 'rest') sc = hurt > 0.2 ? 3.3 : (run.players.some(p => p.deck.some(canUpgrade)) ? 2.7 : 1.9);
      else if (opt.type === 'boss') sc = 5.0;
      if ((opt.type === 'elite' || opt.type === 'battle') && avg < 0.4) sc -= 2.5;
      if (opt.type === 'rest' && hurt > 0.4) sc += 0.6;
      if (sc > bestScore) { bestScore = sc; bestIdx = i; }
    });
    return bestIdx;
  }
  function aiEventChoice(run) {
    const ev = EVENT_MAP[run.event.id];
    let best = 0, bestScore = -Infinity;
    ev.options.forEach((opt, i) => {
      if (opt.needGold && run.gold < opt.needGold) return;
      let sc = opt.ai == null ? 1 : opt.ai;
      if (opt.needGold) sc -= 0.35;
      if (sc > bestScore) { bestScore = sc; best = i; }
    });
    return best;
  }
  function aiShopStep(run) {
    const S = run.shop;
    // 1) 遗物
    let bestRelic = -1, bestR = 0;
    S.relics.forEach((it, i) => {
      if (it.sold || run.gold < it.price) return;
      const sc = AI_RELIC_SCORE[it.id] || 3;
      if (sc > bestR) { bestR = sc; bestRelic = i; }
    });
    if (bestRelic >= 0 && bestR >= 3.6 && run.gold - S.relics[bestRelic].price >= 10) {
      const r = shopBuyRelic(run, bestRelic);
      if (r.ok) return { action: 'buyRelic', name: RELICS[S.relics[bestRelic].id].name };
    }
    // 2) 删牌
    const rmCost = shopRemoveCost(run);
    if (!S.removed && run.gold >= rmCost + 15) {
      const order = ['b_guard', 'i_heart', 'w_paddle', 'w_bolt', 'g_shield', 'g_cover', 'b_stoke', 'i_call', 'w_slack'];
      for (let pi = 0; pi < run.players.length; pi++) {
        const p = run.players[pi];
        if (p.deck.length <= 6) continue;
        const cands = p.deck.filter(c => CARDS[c.id].rarity === 'starter' && !c.upgraded);
        if (!cands.length) continue;
        let target = null;
        for (let oi = 0; oi < order.length && !target; oi++) target = cands.find(c => c.id === order[oi]);
        if (!target) target = cands[0];
        const r = shopRemoveCard(run, p.id, target.uid);
        if (r.ok) return { action: 'remove', name: CARDS[target.id].name, owner: p.name };
      }
    }
    // 3) 买牌
    let bestCard = -1, bestC = 0;
    S.cards.forEach((it, i) => {
      if (it.sold || run.gold < it.price) return;
      let sc = aiCardStaticScore(it.cardId, it.upgraded);
      if (sc > bestC) { bestC = sc; bestCard = i; }
    });
    if (bestCard >= 0 && bestC >= 2.6) {
      const it = S.cards[bestCard];
      const elig = eligibleOwnersForCard(run, it.cardId);
      if (elig.length) {
        const pid = aiPickOwner(run, elig);
        const r = shopBuyCard(run, bestCard, pid);
        if (r.ok) return { action: 'buyCard', name: CARDS[it.cardId].name, owner: run.players.find(x => x.id === pid).name };
      }
    }
    const r = shopLeave(run);
    return { action: 'leave', ok: r.ok };
  }
  function aiRestStep(run) {
    if (run.restInfo && run.restInfo.done) {
      restContinue(run);
      return { action: 'restContinue' };
    }
    const avg = aiAvgHpRatio(run);
    if (avg < 0.72) { restHeal(run); return { action: 'heal' }; }
    const cands = [];
    run.players.forEach(p => p.deck.forEach(inst => { if (canUpgrade(inst)) cands.push({ p: p, inst: inst }); }));
    if (cands.length) {
      const rar = r => r === 'rare' ? 3 : r === 'uncommon' ? 2 : 1;
      cands.sort((a, b) => rar(CARDS[b.inst.id].rarity) - rar(CARDS[a.inst.id].rarity));
      const c = cands[0];
      const r = restUpgrade(run, c.p.id, c.inst.uid);
      if (r.ok) return { action: 'upgrade', name: cardInstName(c.inst) };
    }
    restTrain(run);
    return { action: 'train' };
  }
  function aiStep(run) {
    if (!run) return { action: 'none' };
    switch (run.stage) {
      case 'map': {
        const idx = aiMapChoice(run);
        const type = run.choices && run.choices[idx] ? run.choices[idx].type : '?';
        const r = chooseNode(run, idx);
        return { action: 'node', index: idx, type: type, ok: r.ok };
      }
      case 'battle': return Object.assign({ action: 'battle' }, aiPlayStep(run));
      case 'reward': return aiRewardStep(run);
      case 'event':
        if (run.event && !run.event.done) {
          const idx = aiEventChoice(run);
          const r = eventChoose(run, idx);
          return { action: 'event', index: idx, ok: r.ok };
        }
        eventContinue(run);
        return { action: 'eventContinue' };
      case 'shop': return aiShopStep(run);
      case 'rest': return aiRestStep(run);
      default: return { action: 'none' };
    }
  }

  // ===========================================================================
  // UI：豆沙牌局 · 表情包远征（仅浏览器环境挂载，Node 下纯引擎）
  // ===========================================================================
  const NODE_META = {
    battle: { icon: 'sword', name: '战斗', desc: '打赢得金币，再挑一张牌' },
    elite: { icon: 'horn', name: '精英战斗', desc: '更难打，多掉一件遗物' },
    event: { icon: 'ask', name: '奇遇', desc: '不知道会遇到什么' },
    shop: { icon: 'shop', name: '残Tony的商店', desc: '买牌、买遗物，或移除一张牌' },
    rest: { icon: 'tent', name: '休整点', desc: '回复生命，或强化一张牌' },
    boss: { icon: 'crown', name: '首领战斗', desc: '打赢就回血，进入下一幕' },
  };
  const SLIP_ICONS = { ticket: 'ticket', record: 'record', bill: 'bill' };
  const UI = {
    room: null, run: null, pendingCard: null, ownerPick: null, overlay: null,
    drag: null, fx: null, fxTimer: null,
    removeOpen: false, upgradeOpen: false, upgradePick: null, lastUpgrade: null, rewardPick: null, deckUpgraded: false, logOpen: false, deckOwner: 1, shownResultFor: null,
    toast: '', toastTimer: null, autoTimer: null, autoRunning: false,
  };

  // ---------------------------------------------------------------------------
  // WebAudio 合成音效（无需外部音频文件；遵循站内音效开关）
  // ---------------------------------------------------------------------------
  const crSfx = (function () {
    let ctx = null;
    let noiseBuf = null;
    function isEnabled() {
      try {
        if (window.__gameSound && typeof window.__gameSound.isEnabled === 'function') return !!window.__gameSound.isEnabled();
        return localStorage.getItem('lidousha_sound') !== 'off';
      } catch (e) { return true; }
    }
    function getCtx() {
      if (!uiIsBrowser()) return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) {
        try { ctx = new AC(); } catch (e) { ctx = null; return null; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume().catch(function () {}); } catch (e) {} }
      return ctx;
    }
    function unlock() { if (isEnabled()) getCtx(); }
    function noiseSource(c) {
      if (!noiseBuf) {
        noiseBuf = c.createBuffer(1, Math.floor(c.sampleRate * 0.5), c.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      return src;
    }
    function envelope(c, when, attack, dur, peak) {
      const g = c.createGain();
      const a = Math.max(0.001, attack);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + a);
      g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(a + 0.01, dur));
      return g;
    }
    function tone(c, opts) {
      const t = c.currentTime + (opts.delay || 0);
      const osc = c.createOscillator();
      osc.type = opts.type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, opts.freq || 440), t);
      if (opts.freqTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqTo), t + (opts.dur || 0.15));
      const g = envelope(c, t, opts.attack || 0.008, opts.dur || 0.15, opts.vol || 0.08);
      osc.connect(g); g.connect(c.destination);
      osc.start(t); osc.stop(t + (opts.dur || 0.15) + 0.08);
    }
    function noise(c, opts) {
      const t = c.currentTime + (opts.delay || 0);
      const src = noiseSource(c);
      const filt = c.createBiquadFilter();
      filt.type = opts.filter || 'bandpass';
      filt.frequency.setValueAtTime(Math.max(40, opts.freq || 1200), t);
      if (opts.freqTo) filt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqTo), t + (opts.dur || 0.12));
      filt.Q.value = opts.q || 1.1;
      const g = envelope(c, t, opts.attack || 0.005, opts.dur || 0.12, opts.vol || 0.08);
      src.connect(filt); filt.connect(g); g.connect(c.destination);
      src.start(t); src.stop(t + (opts.dur || 0.12) + 0.08);
    }
    function play(name) {
      if (!isEnabled()) return;
      const c = getCtx();
      if (!c) return;
      try {
        if (name === 'click') {
          tone(c, { freq: 720, freqTo: 620, type: 'triangle', dur: 0.045, vol: 0.035 });
        } else if (name === 'select') {
          tone(c, { freq: 520, freqTo: 680, type: 'sine', dur: 0.06, vol: 0.04 });
        } else if (name === 'turn') {
          tone(c, { freq: 520, type: 'sine', dur: 0.16, vol: 0.055 });
          tone(c, { freq: 780, type: 'sine', dur: 0.2, vol: 0.04, delay: 0.06 });
        } else if (name === 'card' || name === 'cast') {
          noise(c, { filter: 'bandpass', freq: 520, freqTo: 1500, q: 0.9, dur: 0.13, vol: 0.065 });
          tone(c, { freq: 330, freqTo: 520, type: 'triangle', dur: 0.14, vol: 0.055 });
          tone(c, { freq: 660, type: 'sine', dur: 0.12, vol: 0.025, delay: 0.05 });
        } else if (name === 'block') {
          tone(c, { freq: 620, freqTo: 560, type: 'triangle', dur: 0.16, vol: 0.06 });
          tone(c, { freq: 930, type: 'sine', dur: 0.18, vol: 0.035 });
          noise(c, { filter: 'highpass', freq: 2200, dur: 0.07, vol: 0.03 });
        } else if (name === 'heal') {
          [523, 659, 784].forEach(function (f, i) { tone(c, { freq: f, type: 'sine', dur: 0.16, vol: 0.035, delay: i * 0.07 }); });
        } else if (name === 'attack') {
          noise(c, { filter: 'bandpass', freq: 2400, freqTo: 700, q: 0.8, dur: 0.16, vol: 0.12 });
          tone(c, { freq: 760, freqTo: 190, type: 'sawtooth', dur: 0.12, vol: 0.045 });
          tone(c, { freq: 150, freqTo: 58, type: 'sine', dur: 0.24, vol: 0.16, delay: 0.08 });
          noise(c, { filter: 'lowpass', freq: 520, freqTo: 180, dur: 0.16, vol: 0.09, delay: 0.08 });
        } else if (name === 'hit' || name === 'hurt') {
          noise(c, { filter: 'lowpass', freq: 900, freqTo: 180, dur: 0.2, vol: 0.13 });
          tone(c, { freq: 240, freqTo: 62, type: 'sawtooth', dur: 0.26, vol: 0.12 });
          tone(c, { freq: 110, freqTo: 48, type: 'sine', dur: 0.3, vol: 0.12, delay: 0.02 });
        } else if (name === 'enemyAttack') {
          noise(c, { filter: 'bandpass', freq: 900, freqTo: 220, q: 0.8, dur: 0.18, vol: 0.1 });
          tone(c, { freq: 180, freqTo: 55, type: 'sawtooth', dur: 0.28, vol: 0.1, delay: 0.05 });
        } else if (name === 'noEnergy') {
          tone(c, { freq: 170, freqTo: 120, type: 'square', dur: 0.09, vol: 0.055 });
          tone(c, { freq: 135, freqTo: 95, type: 'square', dur: 0.12, vol: 0.055, delay: 0.11 });
        } else if (name === 'victory') {
          [523, 659, 784, 1047].forEach(function (f, i) { tone(c, { freq: f, type: 'triangle', dur: 0.26, vol: 0.06, delay: i * 0.09 }); });
        } else if (name === 'defeat') {
          [392, 330, 262, 196].forEach(function (f, i) { tone(c, { freq: f, type: 'triangle', dur: 0.28, vol: 0.055, delay: i * 0.12 }); });
        }
      } catch (e) {}
    }
    return { play: play, unlock: unlock, isEnabled: isEnabled };
  })();

  function crSfxPlay(name) { if (uiIsBrowser()) crSfx.play(name); }

  function uiIsBrowser() { return typeof window !== 'undefined' && typeof document !== 'undefined'; }

  function defaultNickname() {
    try { return localStorage.getItem('lidousha_nickname') || ''; } catch (e) { return ''; }
  }

  function emoteUrl(file) {
    const base = String((uiIsBrowser() && window.SITE_BASE) || '/').replace(/\/+$/, '');
    return base + '/assets/images/emotes/thumbs/' + encodeURIComponent(String(file || '')) + '.webp';
  }

  // 支持站内新素材（assets/images/card-rogue/...）与转义后的表情文件名
  function gameImgUrl(file) {
    const f = String(file || '');
    const base = String((uiIsBrowser() && window.SITE_BASE) || '/').replace(/\/+$/, '');
    if (f.indexOf('card-rogue/') === 0 || /^https?:\/\//.test(f) || f.indexOf('/') === 0) {
      if (/^https?:\/\//.test(f) || f.indexOf('/') === 0) return f;
      return base + '/assets/images/' + f.split('/').map(encodeURIComponent).join('/');
    }
    return emoteUrl(f);
  }

  function imgEmote(file, cls, alt) {
    return '<img class="' + (cls || 'cr-emote') + '" src="' + esc(gameImgUrl(file)) + '" alt="' + esc(alt || '') + '" loading="lazy" draggable="false">';
  }

  function refreshToastDom() {
    if (!uiIsBrowser()) return;
    const el = document.getElementById('cr-toast');
    if (!el) return;
    el.textContent = UI.toast || '';
    el.classList.toggle('show', !!UI.toast);
  }

  function uiToast(msg) {
    UI.toast = String(msg == null ? '' : msg);
    if (UI.toastTimer) { clearTimeout(UI.toastTimer); UI.toastTimer = null; }
    if (UI.toast && uiIsBrowser()) {
      UI.toastTimer = setTimeout(function () {
        UI.toast = '';
        UI.toastTimer = null;
        refreshToastDom();
      }, 2800);
    }
    if (uiIsBrowser()) renderCurrent();
  }

  function isGameOpen() {
    if (!uiIsBrowser()) return false;
    const m = document.getElementById('game-modal');
    return !!m && m.style.display !== 'none';
  }

  function playerLabel(run, id) {
    const p = run.players.find(function (x) { return x.id === id; });
    return p ? p.name : ('玩家' + id);
  }

  function classOf(cls) { return CLASSES[cls] || CLASSES.brawler; }

  // 豆沙衣柜抠图立绘（每个职业对应多套，按座位轮换）
  const CLASS_STANDEES = {
    brawler: ['card-rogue/standee/dousha-6.webp', 'card-rogue/standee/dousha-5.webp'],
    idol: ['card-rogue/standee/dousha-0.webp', 'card-rogue/standee/dousha-9.webp'],
    warlock: ['card-rogue/standee/dousha-1.webp', 'card-rogue/standee/dousha-11.webp'],
    guardian: ['card-rogue/standee/dousha-3.webp', 'card-rogue/standee/dousha-2.webp', 'card-rogue/standee/dousha-4.webp'],
  };
  // 第几个同职业的人：第一个用主造型，后面的才用备用造型
  function skinIdx(list, i) {
    const c = function (x) { return x && x.cls ? x.cls : x; };
    return list.slice(0, i).filter(function (x) { return c(x) === c(list[i]); }).length;
  }
  function standeeFor(cls, idx) {
    const arr = CLASS_STANDEES[cls] || CLASS_STANDEES.brawler;
    return arr[Math.max(0, idx || 0) % arr.length];
  }
  // 会动的角色：官方立绘拆成部件（图集 card-rogue/hero/dousha-编号.webp），动作写在 card-rogue.css 的 cr-p-* 里
  // 部件数据：[画布 x, y, 宽, 高, 图集 x, y, 宽, 高]；带 _w 的是白边。tree 里每一组：[名字, 转轴, ...子项]
  const HERO_H = 1406;
  const HERO_RIGS = {
    5: { name: 'dousha', w: 700, size: [760,1147], face: [296,330,414,330,350,402,1.36,1.36], hand:[633, 855],
      parts: {"case":[25,303,582,831,2,2,361,515],"head":[160,20,402,586,366,2,249,363],"torso":[195,415,308,529,2,520,191,328],"legL":[217,890,129,511,196,520,80,317],"legR":[355,890,130,511,279,520,81,317],"armL":[8,468,265,450,363,520,164,279],"armR":[441,475,252,444,530,520,156,275],"case_w":[11,289,610,859,2,851,183,258],"head_w":[146,6,430,614,188,851,129,184],"torso_w":[181,401,336,557,320,851,101,167],"legL_w":[203,876,157,539,424,851,47,162],"legR_w":[341,876,158,539,474,851,47,162],"armL_w":[-6,454,293,478,524,851,88,143],"armR_w":[427,461,280,472,615,851,84,142],"charm":[620,502,74,83,702,851,46,51],"charm_w":[606,488,102,111,2,1112,31,33]},
      tree: ["all",[350,1399],["back",[350,426],["=rotate(20 350 706) translate(-35.0 -70.6) scale(1.1)","case"],["charm",[660,513],"charm"]],["legL",[278,920],"legL"],["legR",[415,920],"legR"],["up",[350,896],["armL",[249,503],"armL"],["armR",[466,503],["sword",[633,855],"#sword"],"armR"],"torso",["head",[350,426],"head","#face"]]] },
    0: { name: 'idol', w: 720, size: [760,1089], face: [304,346,416,346,360,416,1.36,1.36],
      parts: {"torso":[145,419,444,905,2,2,275,561],"tailL":[10,210,213,825,280,2,132,512],"tailR":[501,210,213,825,415,2,132,512],"head":[138,56,447,553,2,566,277,343],"torso_w":[131,405,472,933,282,566,142,280],"legL":[219,967,133,427,427,566,82,265],"legR":[367,967,127,427,512,566,79,265],"tailL_w":[-4,196,241,853,594,566,72,256],"tailR_w":[487,196,241,853,669,566,72,256],"armL":[16,652,253,283,2,912,157,175],"head_w":[124,42,475,581,162,912,142,174],"legL_w":[205,953,161,455,307,912,48,136],"legR_w":[353,953,155,455,358,912,46,136],"armL_w":[2,638,281,311,407,912,84,93]},
      tree: ["all",[360,1386],["tailL",[206,238],"tailL"],["tailR",[514,238],"tailR"],["legL",[300,1006],"legL"],["legR",[420,1006],"legR"],["up",[360,896],["armL",[224,670],"armL"],"torso",["head",[360,426],"head","#face"]]] },
    3: { name: 'guard', w: 680, size: [760,757], face: [287,370,393,370,341,430,1.2,0.95],
      parts: {"torso":[159,442,361,564,2,2,224,350],"head":[125,77,432,490,229,2,268,304],"armR":[448,498,257,484,500,2,159,300],"legL":[167,960,170,423,2,355,105,262],"legR":[344,960,170,422,110,355,105,262],"panda":[106,456,236,342,218,355,146,212],"torso_w":[145,428,389,592,367,355,117,178],"head_w":[111,63,460,518,487,355,138,155],"armR_w":[434,484,285,512,628,355,86,154],"legL_w":[153,946,198,451,2,620,59,135],"legR_w":[330,946,198,450,64,620,59,135],"panda_w":[92,442,264,370,126,620,79,111]},
      tree: ["all",[340,1369],["legL",[280,999],"legL"],["legR",[400,999],"legR"],["up",[340,926],"torso",["armR",[483,562],"armR"],["panda",[281,688],"panda"],["head",[340,456],"head","#face"]]] },
    11: { name: 'witch', w: 900, size: [760,986], face: [228,677,440,695,298,759,1.1,1.1], eye:[30, 54, "#76706b"],skin:"#fdf8f2",
      parts: {"head":[6,180,853,709,2,2,529,440],"torso":[-49,817,998,508,2,445,619,315],"head_w":[-8,166,881,737,2,763,264,221],"torso_w":[-63,803,1026,536,269,763,308,161],"wand":[65,884,173,168,580,763,107,104],"wand_w":[51,870,201,196,690,763,60,59]},
      tree: ["all",[365,1178],"torso",["wand",[205,1015],"wand"],["head",[365,858],"head","#face"]] },
    6: { name: 'dousha', w: 710, size: [760,1285], face: [294,352,408,352,352,420,1.36,1.36], hand:[628, 865],
      parts: {"case":[34,325,571,814,2,2,354,505],"torso":[207,429,279,580,359,2,173,360],"head":[165,46,383,568,2,510,237,352],"legL":[211,890,145,511,242,510,90,317],"legR":[353,890,131,511,335,510,81,317],"armL":[17,483,267,446,419,510,166,277],"armR":[423,487,267,442,588,510,166,274],"case_w":[20,311,599,842,2,865,180,253],"cape":[138,787,431,316,185,865,267,196],"torso_w":[193,415,307,608,455,865,92,182],"head_w":[151,32,411,596,550,865,123,179],"legL_w":[197,876,173,539,676,865,52,162],"legR_w":[339,876,159,539,2,1121,48,162],"armL_w":[3,469,295,474,53,1121,88,142],"armR_w":[409,473,295,470,144,1121,88,141],"cape_w":[124,773,459,344,235,1121,138,103],"charm":[633,480,77,122,376,1121,48,76],"charm_w":[619,466,105,150,427,1121,32,45]},
      tree: ["all",[355,1393],["back",[355,448],["=rotate(20 355 728) translate(-35.5 -72.8) scale(1.1)","case"],["charm",[675,489],"charm"]],["cape",[355,817],"cape"],["legL",[283,919],"legL"],["legR",[427,919],"legR"],["up",[355,918],["armL",[256,509],"armL"],["armR",[456,522],["sword",[628,865],"#sword"],"armR"],"torso",["head",[355,448],"head","#face"]]] },
    1: { name: 'scholar', w: 590, size: [760,702], face: [241,384,352,384,295,454,1.36,1.36], eye:[35, 30, "#fdf0e8"],
      parts: {"head":[109,96,385,560,2,2,239,347],"torso":[119,471,385,550,244,2,239,341],"legL":[159,971,131,426,486,2,81,264],"legR":[299,971,132,426,570,2,82,264],"hair":[28,362,507,344,2,352,314,213],"head_w":[95,82,413,588,319,352,124,176],"torso_w":[105,457,413,578,446,352,124,173],"legL_w":[145,957,159,454,573,352,48,136],"legR_w":[285,957,160,454,624,352,48,136],"armL":[87,588,264,213,2,568,164,132],"hair_w":[14,348,535,372,169,568,160,112],"armL_w":[73,574,292,241,332,568,88,72]},
      tree: ["all",[295,1385],["head",[295,485],"hair"],["legL",[240,1010],"legL"],["legR",[350,1010],"legR"],["up",[295,955],"torso",["pen",[152,615],"armL"],["head",[295,485],"head","#face"]]] },
  };
  const HERO_INK = '#2b2a3d';
  function heroFace(d) {
    const f = d.face, s = f[6], m = f[7], mx = f[4], my = f[5], skin = d.skin || '#fdf0e8', K = HERO_INK;
    const e = d.eye || [30 * s, 23 * s, skin];
    const n = function (v) { return v.toFixed(1); };
    const patch = function (x, y) { return '<ellipse cx="' + x + '" cy="' + y + '" rx="' + n(e[0]) + '" ry="' + n(e[1]) + '" fill="' + e[2] + '"/>'; };
    const line = function (p, w) { return '<path d="' + p + '" fill="none" stroke="' + K + '" stroke-width="' + n(w * s) + '"/>'; };
    let shut = '', ouch = '';
    [[f[0], f[1], -1], [f[2], f[3], 1]].forEach(function (a) {
      const x = a[0], y = a[1], q = a[2];
      shut += patch(x, y) + line('M' + n(x - 24 * s) + ' ' + n(y + 4 * s) + 'Q' + x + ' ' + n(y + 19 * s) + ' ' + n(x + 24 * s) + ' ' + n(y + 4 * s), 4);
      ouch += patch(x, y) + line('M' + n(x + q * 20 * s) + ' ' + n(y - 13 * s) + 'L' + n(x - q * 16 * s) + ' ' + n(y + 2 * s) + 'L' + n(x + q * 20 * s) + ' ' + n(y + 15 * s), 4.6);
    });
    const P = function (x, y) { return n(mx + x * m) + ' ' + n(my + y * m); };
    const shout = '<ellipse cx="' + mx + '" cy="' + my + '" rx="' + n(20 * m) + '" ry="' + n(8 * m) + '" fill="' + skin + '"/>'
      + '<path d="M' + P(-13, -5) + 'Q' + P(0, -9) + ' ' + P(13, -5) + 'Q' + P(12, 13) + ' ' + P(0, 13) + 'Q' + P(-12, 13) + ' ' + P(-13, -5) + 'Z" fill="#c9545c" stroke="' + K + '" stroke-width="' + n(2.6 * m) + '"/>'
      + '<path d="M' + P(-8, 8) + 'Q' + P(0, 2) + ' ' + P(8, 8) + 'Q' + P(0, 13) + ' ' + P(-8, 8) + 'Z" fill="#f59a9a"/>';
    return '<g class="cr-p-shut">' + shut + '</g><g class="cr-p-ouch">' + ouch + '</g><g class="cr-p-shout">' + shout + '</g>';
  }
  function heroSword(d, white) {
    const x = d.hand[0], y = d.hand[1];
    const M = function (a) { return 'M' + a.map(function (p) { return (x + p[0]) + ' ' + (y + p[1]); }).join('L') + 'Z'; };
    const blade = M([[38, -13], [330, -10], [376, 3], [330, 13], [38, 13]]), grip = M([[-62, -10], [30, -10], [30, 10], [-62, 10]]), guard = M([[24, -32], [42, -32], [54, 0], [42, 32], [24, 32], [36, 0]]);
    if (white) return '<g fill="#fff" stroke="#fff" stroke-width="42"><path d="' + blade + grip + guard + '"/></g>';
    return '<g stroke="' + HERO_INK + '" stroke-width="7"><path d="' + grip + '" fill="#7db64f"/><path d="' + blade + '" fill="#eef5ff"/><path d="' + guard + '" fill="#e9c46a"/></g>';
  }
  const HERO_STAR = 'M0 -60L17 -21L58 -18L27 9L36 50L0 28L-36 50L-27 9L-58 -18L-17 -21Z';
  const HERO_NOTE = 'M-6 34V-44L46 -58V18A20 15 0 1 1 30 4V-26L10 -20V42A20 15 0 1 1 -6 34Z';
  const HERO_FX = {
    dousha: '<path d="M630 246C950 346 1040 766 750 1166C860 816 830 496 630 246Z" fill="#fff" fill-opacity=".92" stroke="#8fc6ff" stroke-width="16"/>',
    idol: '<g fill="none" stroke-width="20"><path d="M640 330Q700 420 640 510" stroke="#5f95e6"/><path d="M710 290Q800 420 710 550" stroke="#ffc94d"/></g><g stroke="#2b2a3d" stroke-width="8"><path transform="translate(850 250) rotate(10)" d="' + HERO_NOTE + '" fill="#5f95e6"/><path transform="translate(900 470) rotate(-10) scale(.9)" d="' + HERO_STAR + '" fill="#ffd45e"/><path transform="translate(820 640) rotate(-8) scale(.8)" d="' + HERO_NOTE + '" fill="#ff9ab8"/></g>',
    guard: '<path d="M700 430L738 556L846 480L806 604L936 610L826 680L920 772L792 754L800 884L716 786L640 890L650 760Z" fill="#fff" stroke="#6f9fe0" stroke-width="16"/><path transform="translate(770 670) scale(1.1)" d="' + HERO_STAR + '" fill="#ffd45e" stroke="#2b2a3d" stroke-width="8"/>',
    witch: '<path transform="translate(1000 560) scale(1.8)" d="' + HERO_STAR + '" fill="#ffd45e" stroke="#2b2a3d" stroke-width="6"/><g fill="#8fb6ff" stroke="#2b2a3d" stroke-width="10"><path transform="translate(900 420) scale(.55)" d="' + HERO_STAR + '"/><path transform="translate(890 690) scale(.45)" d="' + HERO_STAR + '"/><path transform="translate(1010 760) scale(.35)" d="' + HERO_STAR + '"/></g>',
    scholar: '<g fill="none" stroke-width="12"><circle cx="560" cy="470" r="120" stroke="#8fb6ff"/><circle cx="560" cy="470" r="92" stroke="#ffd45e" stroke-width="7" stroke-dasharray="26 16"/></g><path transform="translate(560 470) scale(1.35)" d="' + HERO_STAR + '" fill="#ffd45e" stroke="#2b2a3d" stroke-width="7"/><g fill="#8fb6ff" stroke="#2b2a3d" stroke-width="10"><path transform="translate(720 360) scale(.55)" d="' + HERO_STAR + '"/><path transform="translate(740 580) scale(.45)" d="' + HERO_STAR + '"/></g>',
  };
  function heroRig(no) {
    const d = HERO_RIGS[no], url = esc(gameImgUrl('card-rogue/hero/dousha-' + no + '.webp'));
    const part = function (k, white) {
      const p = d.parts[k + (white ? '_w' : '')];
      return '<svg x="' + p[0] + '" y="' + p[1] + '" width="' + p[2] + '" height="' + p[3] + '" viewBox="' + p.slice(4).join(' ') + '" preserveAspectRatio="none"><image href="' + url + '" width="' + d.size[0] + '" height="' + d.size[1] + '"/></svg>';
    };
    const walk = function (t, white) {
      if (t === '#face') return white ? '' : heroFace(d);
      if (t === '#sword') return heroSword(d, white);
      if (typeof t === 'string') return part(t, white);
      if (t[0].charAt(0) === '=') return '<g transform="' + t[0].slice(1) + '">' + part(t[1], white) + '</g>';
      return '<g class="cr-p-' + t[0] + '" style="transform-origin:' + t[1][0] + 'px ' + t[1][1] + 'px">' + t.slice(2).map(function (c) { return walk(c, white); }).join('') + '</g>';
    };
    return '<svg class="cr-pup cr-pup-' + d.name + '" viewBox="0 0 ' + d.w + ' ' + HERO_H + '" preserveAspectRatio="xMidYMax meet" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'
      + walk(d.tree, true) + walk(d.tree, false) + '<g class="cr-p-fx">' + HERO_FX[d.name] + '</g></svg>';
  }
  // 战斗里的角色：有部件的用会动的，没有的用立牌图
  function heroFigure(cls, idx, alt, extra) {
    const file = standeeFor(cls, idx), no = (file.match(/dousha-(\d+)/) || [])[1];
    if (!HERO_RIGS[no]) return figure(file, 'cr-hero-art', alt, extra);
    return '<span class="cr-fig cr-hero-art cr-hero-pup" role="img" aria-label="' + esc(alt || '') + '" style="--t:-' + (Date.now() % 5200) + 'ms"><i class="cr-base" aria-hidden="true"></i>' + heroRig(no) + (extra || '') + '</span>';
  }
  // ---------------------------------------------------------------------------
  // 根渲染与自动托管调度
  // ---------------------------------------------------------------------------
  // 托管的队友自己选牌，真人只管自己的；全员托管时由自动流程处理
  function autoRewardPicks(run) {
    const R = run.reward;
    if (!R || run.players.every(function (p) { return p.auto; })) return;
    while (!R.cardPicked && run.players.find(function (p) { return p.id === R.picks[R.turn].ownerId; }).auto) aiRewardCard(run);
  }

  function renderCurrent() {
    if (!uiIsBrowser()) return;
    const root = document.getElementById('cr-app');
    if (!root) return;
    if (UI.drag) { cleanupDragDom(); UI.drag = null; }
    if (!UI.room) UI.room = createRoom({ name: defaultNickname(), cls: 'brawler', difficulty: DIFF_IDS[0] });
    const room = UI.room;
    const run = UI.run;
    if (!run || run.stage !== 'reward') UI.rewardPick = null;
    else autoRewardPicks(run);
    let html = '';
    if (room.stage === 'lobby' || !run) html = renderLobby();
    else html = renderRun(run);
    if (UI.overlay && run) html += renderOverlay();
    if (UI.ownerPick && run) html += renderOwnerPick();
    html += '<div id="cr-toast" class="cr-toast' + (UI.toast ? ' show' : '') + '" role="status" aria-live="polite">' + esc(UI.toast || '') + '</div>';
    // 重绘后保留滚动位置和键盘焦点
    const view = room.stage === 'lobby' || !run ? 'lobby' : run.stage;
    const keep = UI.view === view ? ['.cr-main', '.cr-deck-picker', '.cr-overlay-panel', '.cr-shell'].map(function (q) { const el = root.querySelector(q); return el ? [q, el.scrollTop, el.scrollLeft] : null; }).filter(Boolean) : [];
    UI.view = view;
    const focused = root.contains(document.activeElement) ? focusKey(document.activeElement) : '';
    root.innerHTML = html;
    keep.forEach(function (k) { const el = root.querySelector(k[0]); if (el) { el.scrollTop = k[1]; el.scrollLeft = k[2]; } });
    if (focused) { const el = root.querySelector(focused); if (el) el.focus({ preventScroll: true }); }
    afterRender();
  }

  function focusKey(el) {
    let q = '';
    ['data-cr-action', 'data-cr-index', 'data-index', 'data-owner', 'data-uid', 'data-id', 'data-dir', 'data-diff', 'data-pile'].forEach(function (a) { const v = el.getAttribute(a); if (v != null) q += '[' + a + '="' + v + '"]'; });
    return q;
  }
  // 说明太长时逐级缩小字号，保证整段都在卡面内
  function fitCardText() {
    const list = document.querySelectorAll('#cr-app .cr-card-desc');
    for (let i = 0; i < list.length; i++) {
      const el = list[i], inner = el.firstElementChild;
      el.style.removeProperty('--fit');
      for (let f = 0.95; inner && inner.offsetHeight > el.clientHeight && f > 0.66; f -= 0.05) el.style.setProperty('--fit', f.toFixed(2));
    }
  }
  function layoutStage() {
    if (!uiIsBrowser() || !document.querySelector('#cr-app .cr-shell')) return;
    fitHandDom();
    fitCardText();
    paintScene();
    paintPath();
  }

  function afterRender() {
    if (!uiIsBrowser()) return;
    const logEl = document.getElementById('cr-battle-log');
    if (logEl) logEl.scrollTop = logEl.scrollHeight;
    layoutStage();
    refreshToastDom();
    if (UI.fx) {
      if (UI.fxTimer) clearTimeout(UI.fxTimer);
      UI.fxTimer = setTimeout(clearFxDom, 1000);
    }
    scheduleAuto();
  }

  // 清理一次性的战斗动画 class / 伤害数字
  function clearFxDom() {
    if (UI.fxTimer) { clearTimeout(UI.fxTimer); UI.fxTimer = null; }
    UI.fx = null;
    if (!uiIsBrowser()) return;
    const root = document.getElementById('cr-app');
    if (!root) return;
    const cls = ['cr-fx-hit', 'cr-fx-enemy-attack', 'cr-fx-player-attack', 'cr-fx-cast', 'cr-fx-shake', 'cr-fx-chip-hit'];
    cls.forEach(function (c) {
      const list = root.querySelectorAll('.' + c);
      for (let i = 0; i < list.length; i++) list[i].classList.remove(c);
    });
    const floats = root.querySelectorAll('.cr-float-dmg');
    for (let i = 0; i < floats.length; i++) if (floats[i].parentNode) floats[i].parentNode.removeChild(floats[i]);
  }

  // 从本次行动产生的新战斗日志中解析攻击/受击/出牌信息，用于动画与音效
  function makeBattleFx(beforeLogLen) {
    const run = UI.run;
    if (!run || run.stage !== 'battle' || !run.battle) return null;
    const B = run.battle;
    const lines = (B.log || []).slice(Math.max(0, beforeLogLen || 0));
    if (!lines.length) return null;
    const fx = { hitsEnemy: {}, hitsPlayer: {}, enemyAttackers: {}, playerAttackers: {}, anyCast: false, anyEnemyAttack: false };
    const eByName = {}, pByName = {};
    B.enemies.forEach(function (e) { eByName[e.name] = e.id; });
    B.players.forEach(function (p) { pByName[p.name] = p.id; });
    let lastEnemyUsed = null;
    lines.forEach(function (line) {
      let m = line.match(/^(.+?) 打出「(.+?)」/);
      if (m) {
        fx.anyCast = true;
        const pid = pByName[m[1]];
        if (pid != null) fx.playerAttackers[pid] = fx.playerAttackers[pid] || 'cast';
        return;
      }
      m = line.match(/^(.+?) 使用了「(.+?)」/);
      if (m) {
        if (eByName[m[1]] != null) lastEnemyUsed = eByName[m[1]];
        return;
      }
      if (/回合 ·/.test(line) || /回合开始/.test(line)) { lastEnemyUsed = null; return; }
      m = line.match(/^(.+?) 对 (.+?) 造成 (\d+) 点伤害/);
      if (m) {
        const dmg = Number(m[3]);
        const pName = m[1], eName = m[2];
        if (eByName[eName] != null) {
          const eid = eByName[eName];
          fx.hitsEnemy[eid] = (fx.hitsEnemy[eid] || 0) + dmg;
          const pid = pByName[pName];
          if (pid != null) fx.playerAttackers[pid] = 'attack';
        } else if (pByName[eName] != null) {
          const pid = pByName[eName];
          fx.hitsPlayer[pid] = (fx.hitsPlayer[pid] || 0) + dmg;
          if (lastEnemyUsed != null) { fx.enemyAttackers[lastEnemyUsed] = true; fx.anyEnemyAttack = true; }
        }
        return;
      }
      m = line.match(/^(.+?) 受到 (\d+) 点伤害/);
      if (m) {
        const pid = pByName[m[1]];
        const dmg = Number(m[2]);
        if (pid != null) {
          fx.hitsPlayer[pid] = (fx.hitsPlayer[pid] || 0) + dmg;
          if (lastEnemyUsed != null) { fx.enemyAttackers[lastEnemyUsed] = true; fx.anyEnemyAttack = true; }
        }
        return;
      }
    });
    return fx;
  }

  function applyFxFromLog(beforeLogLen) {
    if (UI.fxTimer) { clearTimeout(UI.fxTimer); UI.fxTimer = null; }
    const fx = makeBattleFx(beforeLogLen);
    if (fx && (Object.keys(fx.hitsEnemy).length || Object.keys(fx.hitsPlayer).length || Object.keys(fx.enemyAttackers).length || fx.anyCast)) {
      UI.fx = fx;
    } else {
      UI.fx = null;
    }
    return fx;
  }

  // 扇形手牌：按可用宽度算每张牌的间距，保证整手牌始终完整落在屏幕内
  function fitHandDom() {
    const hand = document.querySelector('#cr-app .cr-hand');
    if (!hand) return;
    const cards = hand.querySelectorAll('.cr-hand-card');
    const n = cards.length;
    if (!n) return;
    const cs = getComputedStyle(hand);
    const avail = hand.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const w = cards[0].offsetWidth;
    if (!w || avail <= 0) return;
    const step = n > 1 ? Math.min(w * 0.97, (avail - w) / (n - 1)) : w;
    const mid = (n - 1) / 2;
    const rot = Math.min(2.4, 12 / n);
    const drop = mid > 0 ? Math.min(w * 0.08, n * 2.4) / (mid * mid) : 0;
    for (let i = 0; i < n; i++) {
      const d = i - mid;
      cards[i].style.setProperty('--cr-rot', (d * rot).toFixed(2) + 'deg');
      cards[i].style.setProperty('--cr-drop', (d * d * drop).toFixed(1) + 'px');
      cards[i].style.marginLeft = i ? (step - w).toFixed(1) + 'px' : '0';
    }
  }

  // ---------------------------------------------------------------------------
  // 拖拽出牌（点击不再直接出牌）
  // ---------------------------------------------------------------------------
  function cleanupDragDom() {
    const d = UI.drag;
    if (!d) return;
    if (d.ghost && d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);
    if (d.aimSvg && d.aimSvg.parentNode) d.aimSvg.parentNode.removeChild(d.aimSvg);
    const tips = document.querySelectorAll('#cr-app .cr-hit-preview.drag');
    for (let i = 0; i < tips.length; i++) tips[i].parentNode.removeChild(tips[i]);
    if (d.cardEl) d.cardEl.classList.remove('dragging-source', 'cr-aiming-source');
    const root = document.getElementById('cr-app');
    if (root) {
      root.classList.remove('cr-dragging', 'cr-drag-enemy', 'cr-drag-ally', 'cr-drag-none');
      const arena = root.querySelector('.cr-arena');
      if (arena) arena.classList.remove('cr-drop-ready');
      const targets = root.querySelectorAll('.cr-drop-target');
      for (let i = 0; i < targets.length; i++) targets[i].classList.remove('cr-drop-target');
    }
    d.ghost = null; d.aimSvg = null; d.hoverEl = null; d.targetId = null; d.dropReady = false;
  }

  function cancelActiveDrag() {
    const d = UI.drag;
    if (!d) return;
    try { if (d.cardEl && d.cardEl.releasePointerCapture) d.cardEl.releasePointerCapture(d.pointerId); } catch (e) {}
    cleanupDragDom();
    UI.drag = null;
  }

  function positionDragGhost(d) {
    const ghost = d.ghost;
    if (!ghost) return;
    if (!d.ghostOrigin) {
      // fixed 元素的参照系可能是视口，也可能是某个带滤镜 / 变形的祖先：放到 (0,0) 实测一次
      ghost.style.left = '0px'; ghost.style.top = '0px';
      const r = ghost.getBoundingClientRect();
      d.ghostOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    ghost.style.left = (d.x - d.ghostOrigin.x) + 'px';
    ghost.style.top = (d.y - d.ghostOrigin.y) + 'px';
  }

  // 攻击/辅助牌拖拽时的指向箭头（SVG 曲线箭头，类似杀戮尖塔的瞄准线）
  function ensureAimSvg(d) {
    if (d.aimSvg) return d.aimSvg;
    const root = document.getElementById('cr-app');
    if (!root) return null;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'cr-aim-svg cr-aim-' + d.kind);
    svg.setAttribute('aria-hidden', 'true');
    const shadow = document.createElementNS(ns, 'path');
    shadow.setAttribute('class', 'cr-aim-path-shadow');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('class', 'cr-aim-path');
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('class', 'cr-aim-dot');
    dot.setAttribute('r', '6');
    const head = document.createElementNS(ns, 'polygon');
    head.setAttribute('class', 'cr-aim-head');
    svg.appendChild(shadow); svg.appendChild(path); svg.appendChild(dot); svg.appendChild(head);
    root.appendChild(svg);
    d.aimSvg = svg;
    d.aimShadow = shadow;
    d.aimPath = path;
    d.aimDot = dot;
    d.aimHead = head;
    return svg;
  }

  function updateAimArrow(d) {
    if (!d || !d.active) return;
    if (d.kind !== 'enemy' && d.kind !== 'ally') return;
    const root = document.getElementById('cr-app');
    if (!root) return;
    const svg = ensureAimSvg(d);
    if (!svg) return;
    const rr = root.getBoundingClientRect();
    svg.style.width = Math.max(1, rr.width) + 'px';
    svg.style.height = Math.max(1, rr.height) + 'px';
    svg.setAttribute('viewBox', '0 0 ' + Math.max(1, Math.round(rr.width)) + ' ' + Math.max(1, Math.round(rr.height)));

    // 起点：被拖出的手牌原位置
    const sr = d.cardEl.getBoundingClientRect();
    let sx = sr.left + sr.width / 2 - rr.left;
    let sy = sr.top + sr.height * 0.2 - rr.top;
    if (sy > rr.height) { sy = rr.height - 20; }

    // 终点：吸附到高亮目标；否则跟随鼠标指针
    let endEl = d.hoverEl;
    if (!endEl && d.targetId != null) {
      endEl = root.querySelector(d.kind === 'enemy' ? '.cr-enemy[data-id="' + d.targetId + '"]:not(.dead)' : '.cr-party-chip[data-id="' + d.targetId + '"]');
    }
    let ex, ey;
    let onTarget = false;
    if (endEl) {
      let er = endEl.getBoundingClientRect();
      const art = endEl.querySelector('.cr-fig');
      if (art) er = art.getBoundingClientRect();
      ex = er.left + er.width / 2 - rr.left;
      ey = er.top + er.height / 2 - rr.top;
      onTarget = true;
    } else {
      ex = d.x - rr.left;
      ey = d.y - rr.top;
    }
    svg.classList.toggle('on-target', onTarget);
    svg.classList.toggle('is-hand', !onTarget && d.kind === 'enemy' && !(d.targetId != null));

    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const bendSign = d.kind === 'ally' ? -1 : 1;
    const bend = Math.max(-70, Math.min(70, len * 0.2)) * bendSign * (dx < 0 ? -1 : 1);
    const nx = -dy / len;
    const ny = dx / len;
    const cx = (sx + ex) / 2 + nx * bend;
    const cy = (sy + ey) / 2 + ny * bend;

    // 箭头方向取曲线末端切线
    let tx = ex - cx;
    let ty = ey - cy;
    const tlen = Math.sqrt(tx * tx + ty * ty) || 1;
    tx /= tlen; ty /= tlen;
    const size = onTarget ? 30 : 24;
    const baseX = ex - tx * size;
    const baseY = ey - ty * size;
    const px = -ty;
    const py = tx;
    const hw = size * 0.58;
    const pts = [
      ex.toFixed(1) + ',' + ey.toFixed(1),
      (baseX + px * hw).toFixed(1) + ',' + (baseY + py * hw).toFixed(1),
      (baseX - px * hw).toFixed(1) + ',' + (baseY - py * hw).toFixed(1)
    ].join(' ');
    const pathD = 'M ' + sx.toFixed(1) + ' ' + sy.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + (baseX).toFixed(1) + ' ' + (baseY).toFixed(1);
    d.aimShadow.setAttribute('d', pathD);
    d.aimPath.setAttribute('d', pathD);
    d.aimDot.setAttribute('cx', sx.toFixed(1));
    d.aimDot.setAttribute('cy', sy.toFixed(1));
    d.aimHead.setAttribute('points', pts);
  }

  // ---------------------------------------------------------------------------
  // 词条说明：鼠标停留、手指长按、键盘选中都会弹出
  // ---------------------------------------------------------------------------
  const TIP = { timer: null, el: null, pressX: 0, pressY: 0, held: false, keys: false };
  function canHover() { return !uiIsBrowser() || !window.matchMedia || window.matchMedia('(hover: hover)').matches; }
  function hideTip() {
    clearTimeout(TIP.timer);
    TIP.timer = null; TIP.el = null;
    const box = document.getElementById('cr-tip');
    if (box) box.parentNode.removeChild(box);
  }
  function showTip(el) {
    hideTip();
    const root = document.getElementById('cr-app');
    if (!root || !root.contains(el) || (UI.drag && UI.drag.active)) return;
    TIP.el = el;
    root.insertAdjacentHTML('beforeend', '<div id="cr-tip" class="cr-tip" role="tooltip">' + JSON.parse(el.getAttribute('data-tip')).map(function (k) {
      return k[0] ? '<div><b>' + esc(k[0]) + '</b><span>' + esc(k[1]) + '</span></div>' : '<p>' + esc(k[1]) + '</p>';
    }).join('') + '</div>');
    placeTip();
    TIP.timer = setTimeout(placeTip, 200); // 手牌放大动画结束后再对齐一次
  }
  // 优先放右边，放不下放左边，再放不下放上面或下面
  function placeTip() {
    const box = document.getElementById('cr-tip'), el = TIP.el;
    if (!box || !el) return;
    if (!el.isConnected) { hideTip(); return; }
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(), gap = 12, W = window.innerWidth, H = window.innerHeight;
    const clamp = function (v, max) { return Math.max(8, Math.min(v, max - 8)); };
    let x, y = clamp(a.top, H - b.height);
    if (a.right + gap + b.width <= W - 8) x = a.right + gap;
    else if (a.left - gap - b.width >= 8) x = a.left - gap - b.width;
    else {
      x = clamp(a.left + a.width / 2 - b.width / 2, W - b.width);
      y = a.top - gap - b.height >= 8 ? a.top - gap - b.height : clamp(a.bottom + gap, H - b.height);
    }
    box.style.left = Math.round(x) + 'px';
    box.style.top = Math.round(y) + 'px';
  }
  function tipTarget(e) { return e.target && e.target.closest ? e.target.closest('[data-tip]') : null; }
  function onTipOver(e) {
    if (e.pointerType !== 'mouse') return;
    TIP.keys = false;
    const el = tipTarget(e);
    if (el === TIP.el) return;
    hideTip();
    // 正在选目标时不挡住敌人身上的伤害预告
    if (!el || e.buttons || (UI.pendingCard && el.closest('.cr-arena'))) return;
    TIP.el = el;
    TIP.timer = setTimeout(function () { showTip(el); }, 160);
  }
  function onTipDown(e) {
    hideTip();
    TIP.keys = false;
    TIP.held = false;
    const el = tipTarget(e);
    if (e.pointerType === 'mouse' || !el) return;
    TIP.pressX = e.clientX; TIP.pressY = e.clientY;
    TIP.timer = setTimeout(function () { showTip(el); TIP.held = !!document.getElementById('cr-tip'); }, 350);
  }
  function onTipMove(e) {
    if (e.pointerType === 'mouse' || (!TIP.timer && !TIP.held)) return;
    if (Math.hypot(e.clientX - TIP.pressX, e.clientY - TIP.pressY) > 9) { hideTip(); TIP.held = false; }
  }
  function onTipUp(e) { if (e.pointerType !== 'mouse' && !document.getElementById('cr-tip')) hideTip(); }
  // 长按只看说明，松手那一下不算点击
  function onTipClick(e) {
    if (!TIP.held) return;
    TIP.held = false;
    e.preventDefault(); e.stopPropagation();
  }
  function onTipFocus(e) {
    const el = tipTarget(e);
    if (el && TIP.keys) showTip(el);
  }

  function onRootPointerDown(e) {
    if (uiIsBrowser()) crSfx.unlock();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const card = e.target && e.target.closest ? e.target.closest('.cr-hand-card[data-cr-index]') : null;
    const peeked = document.querySelectorAll('#cr-app .cr-peek');
    for (let i = 0; i < peeked.length; i++) if (peeked[i] !== card) peeked[i].classList.remove('cr-peek');
    if (!card) return;
    const run = UI.run;
    if (!run || run.stage !== 'battle' || !run.battle) return;
    const p = activePlayer(run.battle);
    if (!p || p.auto) return;
    if (card.disabled) return;
    card.classList.add('cr-peek'); // 按住 / 轻点时放大，手机上看清被压住的牌
    const index = Number(card.getAttribute('data-cr-index'));
    const inst = p.hand[index];
    if (!inst) return;
    const cost = cardCost(run, p, inst);
    if (p.energy < cost) return;
    const req = targetRequirement(run, index);
    if (UI.drag) cancelActiveDrag();
    UI.drag = {
      index: index, kind: req.kind, auto: req.auto, cardId: inst.id,
      pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY,
      active: false, cardEl: card, ghost: null, hoverEl: null, targetId: null, dropReady: false,
    };
    try { if (card.setPointerCapture) card.setPointerCapture(e.pointerId); } catch (err) {}
  }

  function readHandCard(index) {
    const run = UI.run;
    if (!run || run.stage !== 'battle' || !run.battle) return null;
    const p = activePlayer(run.battle);
    if (!p || !p.hand[index]) return null;
    return { run: run, p: p, inst: p.hand[index], cost: cardCost(run, p, p.hand[index]) };
  }

  function onWindowPointerMove(e) {
    const d = UI.drag;
    if (!d) return;
    if (d.pointerId != null && e.pointerId !== d.pointerId) return;
    d.x = e.clientX; d.y = e.clientY;
    const dx = d.x - d.startX;
    const dy = d.y - d.startY;
    if (!d.active) {
      if (Math.sqrt(dx * dx + dy * dy) < 7) return;
      d.active = true;
      const root = document.getElementById('cr-app');
      if (d.kind === 'enemy' || d.kind === 'ally') {
        // 指向型卡牌：卡牌留在手牌位置抬起，由鼠标控制箭头，不再把卡牌拖到敌人上方
        d.cardEl.classList.add('cr-aiming-source');
        if (root) root.classList.add('cr-dragging', 'cr-drag-' + d.kind);
        const h = d.kind === 'enemy' ? readHandCard(d.index) : null;
        if (h && root) aliveEnemies(h.run.battle).forEach(function (en) {
          const el = root.querySelector('.cr-enemy[data-id="' + en.id + '"]');
          if (!el) return;
          const old = el.querySelector('.cr-hit-preview');
          if (old) old.parentNode.removeChild(old);
          el.insertAdjacentHTML('beforeend', hitPreviewHtml(h.run, h.p, h.inst, en).replace('cr-hit-preview', 'cr-hit-preview drag'));
        });
        crSfxPlay('select');
      } else {
        const ghost = d.cardEl.cloneNode(true);
        ghost.classList.remove('cr-hand-card', 'cr-peek');
        ghost.classList.add('cr-drag-ghost');
        ghost.removeAttribute('data-cr-index');
        ghost.removeAttribute('disabled');
        ghost.removeAttribute('data-cr-action');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.marginLeft = '0';
        (root || document.body).appendChild(ghost);
        d.ghost = ghost;
        d.cardEl.classList.add('dragging-source');
        if (root) root.classList.add('cr-dragging', 'cr-drag-' + d.kind);
        crSfxPlay('select');
      }
    }
    if (e.cancelable) e.preventDefault();
    if (d.ghost) positionDragGhost(d);
    updateDragHover(d);
    updateAimArrow(d);
  }

  function updateDragHover(d) {
    const root = document.getElementById('cr-app');
    if (!root) return;
    const under = document.elementFromPoint(d.x, d.y);
    const arena = root.querySelector('.cr-arena');
    let hoverEl = null;
    let targetId = null;
    let dropReady = false;
    if (arena) arena.classList.remove('cr-drop-ready');

    if (d.kind === 'enemy') {
      const enemyEl = under && under.closest ? under.closest('.cr-enemy:not(.dead)') : null;
      if (enemyEl) {
        hoverEl = enemyEl;
        targetId = Number(enemyEl.getAttribute('data-id'));
      } else if (d.auto != null && arena) {
        const ar = arena.getBoundingClientRect();
        if (d.x >= ar.left && d.x <= ar.right && d.y >= ar.top && d.y <= ar.bottom) {
          targetId = d.auto;
          dropReady = true;
        }
      }
    } else if (d.kind === 'ally') {
      const chip = under && under.closest ? under.closest('.cr-party-chip:not(.down)') : null;
      if (chip) {
        hoverEl = chip;
        targetId = Number(chip.getAttribute('data-id'));
      } else if (d.auto != null && arena) {
        const ar = arena.getBoundingClientRect();
        if (d.x >= ar.left && d.x <= ar.right && d.y >= ar.top && d.y <= ar.bottom) {
          targetId = d.auto;
          dropReady = true;
        }
      }
    } else if (arena) {
      const ar = arena.getBoundingClientRect();
      const wrap = root.querySelector('.cr-hand-wrap');
      const hr = wrap ? wrap.getBoundingClientRect() : null;
      const overArena = d.x >= ar.left - 16 && d.x <= ar.right + 16 && d.y >= ar.top - 24 && d.y <= ar.bottom + 16;
      const aboveHand = hr && d.y < hr.top + 10;
      if (overArena || aboveHand) {
        dropReady = true;
      }
    }
    if (dropReady && arena) arena.classList.add('cr-drop-ready');
    if (d.hoverEl && d.hoverEl !== hoverEl) d.hoverEl.classList.remove('cr-drop-target');
    if (hoverEl) hoverEl.classList.add('cr-drop-target');
    d.hoverEl = hoverEl;
    d.targetId = targetId;
    d.dropReady = !!dropReady || (hoverEl != null);
  }

  function finishDrag(e, cancelled) {
    const d = UI.drag;
    if (!d) return;
    if (e && d.pointerId != null && e.pointerId !== d.pointerId) return;
    if (e && d.active && !cancelled) {
      d.x = e.clientX; d.y = e.clientY;
      updateDragHover(d);
    }
    const wasActive = d.active;
    const kind = d.kind;
    const index = d.index;
    const cardId = d.cardId;
    const targetId = d.targetId;
    const dropReady = d.dropReady;
    const cardEl = d.cardEl;
    try { if (cardEl && cardEl.releasePointerCapture) cardEl.releasePointerCapture(d.pointerId); } catch (err) {}
    cleanupDragDom();
    UI.drag = null;
    if (wasActive) UI.dragEndedAt = Date.now();
    if (cancelled || !wasActive) return;
    const run = UI.run;
    if (!run || run.stage !== 'battle' || !run.battle) return;
    const beforeLogLen = run.battle.log ? run.battle.log.length : 0;
    let res = null;
    if (kind === 'enemy' || kind === 'ally') {
      if (targetId == null) {
        const root = document.getElementById('cr-app');
        const wrap = root && root.querySelector('.cr-hand-wrap');
        let inHand = false;
        if (wrap && e) {
          const wr = wrap.getBoundingClientRect();
          inHand = e.clientX >= wr.left && e.clientX <= wr.right && e.clientY >= wr.top && e.clientY <= wr.bottom + 12;
        }
        if (!inHand) uiToast(kind === 'enemy' ? '要拖到对手身上才能打出' : '要拖到队友身上才能打出');
        return;
      }
      res = playCard(run, index, targetId);
      if (!res || !res.ok) { uiToast((res && res.error) || '无法打出'); return; }
    } else {
      if (!dropReady) return;
      res = playCard(run, index);
      if (!res || !res.ok) { uiToast((res && res.error) || '无法打出'); return; }
    }
    afterPlay(cardId, beforeLogLen);
  }
  function afterPlay(cardId, beforeLogLen) {
    UI.pendingCard = null;
    const def = CARDS[cardId];
    applyFxFromLog(beforeLogLen);
    if (def && def.type === 'attack') crSfxPlay('attack');
    else if (def && /格挡|护盾/.test(cardInstDesc({ id: cardId, upgraded: false }))) crSfxPlay('block');
    else crSfxPlay('cast');
    renderCurrent();
  }

  function onWindowPointerUp(e) { finishDrag(e, false); }
  function onWindowPointerCancel(e) { finishDrag(e, true); }

  function clearAutoTimer() {
    if (UI.autoTimer) { clearTimeout(UI.autoTimer); UI.autoTimer = null; }
  }

  function scheduleAuto() {
    if (!uiIsBrowser()) return;
    clearAutoTimer();
    if (!UI.room || UI.room.stage === 'lobby' || !UI.run) return;
    if (!isGameOpen()) return;
    if (UI.ownerPick) return;
    const run = UI.run;
    if (run.stage === 'result') { handleRunResult(run); return; }
    let fn = null;
    let delay = 380;
    if (run.stage === 'battle' && run.battle && !run.battle.over) {
      const p = activePlayer(run.battle);
      if (p && p.auto) { fn = function () { aiPlayStep(run); }; delay = 430; }
    } else if (run.stage !== 'battle' && run.stage !== 'result') {
      const allAuto = run.players.length > 0 && run.players.every(function (pl) { return pl.auto; });
      if (allAuto) { fn = function () { aiStep(run); }; delay = 360; }
    }
    if (!fn) return;
    UI.autoTimer = setTimeout(function () {
      UI.autoTimer = null;
      if (UI.run !== run || !isGameOpen()) return;
      const hadBattle = run.stage === 'battle' && !!run.battle;
      const beforeLogLen = hadBattle ? run.battle.log.length : 0;
      let ok = true;
      try { fn(); } catch (e) { ok = false; if (typeof console !== 'undefined') console.error('card_rogue auto', e); }
      if (ok && hadBattle && run.stage === 'battle' && run.battle) {
        const fx = applyFxFromLog(beforeLogLen);
        if (fx) {
          if (fx.anyEnemyAttack) crSfxPlay('hit');
          const attacked = Object.keys(fx.playerAttackers).some(function (k) { return fx.playerAttackers[k] === 'attack'; });
          if (attacked) crSfxPlay('attack');
          else if (fx.anyCast) crSfxPlay('cast');
        }
      } else if (run.stage !== 'battle') {
        UI.fx = null;
      }
      renderCurrent();
    }, delay);
  }

  function handleRunResult(run) {
    const R = run.result;
    if (!R) return;
    // 记录本机最高分
    try {
      const prev = parseInt(localStorage.getItem('card_rogue_best') || '0', 10) || 0;
      if (R.score > prev) localStorage.setItem('card_rogue_best', String(R.score));
    } catch (e) {}
    if (uiIsBrowser() && window.__gameModal && typeof window.__gameModal.refreshBest === 'function') {
      try { window.__gameModal.refreshBest(); } catch (e) {}
    }
    if (UI.shownResultFor === run) return;
    UI.shownResultFor = run;
    crSfxPlay(R.victory ? 'victory' : 'defeat');
  }

  // 排行榜分榜：职业（单人）或人数（多人），各难度合并，例如 idol / multi3
  function boardOfResult(R) {
    if (!R) return '';
    const players = Math.max(1, Math.min(4, Math.round(Number(R.players)) || 1));
    if (players > 1) return 'multi' + players;
    const cls = R.classes && R.classes[0];
    return CLASS_IDS.indexOf(cls) >= 0 ? cls : 'brawler';
  }

  // 从结算单上点“提交上榜”才打开排行榜弹窗
  function openSubmitScore(run) {
    if (uiIsBrowser() && window.LidoushaLeaderboard && typeof window.LidoushaLeaderboard.showResult === 'function') {
      const diff = DIFFS[run.difficulty] || DIFFS.n1;
      const R2 = run.result;
      const board = boardOfResult(R2);
      const teamLabel = R2.players > 1 ? R2.players + '人' : (CLASSES[R2.classes[0]] ? CLASSES[R2.classes[0]].short : '剑客');
      const stats = [
        { label: '最终得分', value: R2.score },
        { label: '上榜分类', value: teamLabel },
        { label: '难度', value: R2.diffName },
        { label: '走到', value: '第 ' + R2.act + ' 幕' },
        { label: '击败首领', value: R2.bosses + ' / ' + (LAST_ACT + (diff.twoBoss ? 1 : 0)) },
      ];
      try {
        window.LidoushaLeaderboard.showResult({
          game: 'card_rogue',
          board: board,
          icon: '🃏',
          heading: R2.clinic === 'won' ? '远征成功！打赢了露蒂丝' : R2.victory ? '远征成功！三幕通关' : '远征结束',
          badge: R2.victory ? '胜利' : '止步 · ' + R2.actName,
          score: R2.score,
          stats: stats,
          restartText: '再来一局',
          extra: {
            diff: R2.difficulty, players: R2.players, act: Math.min(R2.act, LAST_ACT),
            victory: R2.victory ? 1 : 0, bosses: R2.bosses,
            classes: R2.classes.map(function (c) { return CLASSES[c] ? CLASSES[c].short : c; }).join('/'),
          },
          onRestart: function () { backToLobby(); },
        });
      } catch (e) { if (typeof console !== 'undefined') console.error('card_rogue showResult', e); }
    }
  }

  function backToLobby() {
    clearAutoTimer();
    if (UI.room) {
      // 回到大厅并保持房主视角
      try { roomRestart(UI.room); } catch (e) { UI.room.stage = 'lobby'; }
      UI.room.stage = 'lobby';
      UI.room.viewerId = UI.room.hostId;
    }
    UI.run = null;
    UI.pendingCard = null;
    UI.ownerPick = null;
    UI.overlay = null;
    UI.removeOpen = false;
    UI.upgradeOpen = false; UI.upgradePick = null;
    UI.shownResultFor = null;
    renderCurrent();
  }

  // ---------------------------------------------------------------------------
  // 图标与立牌
  // ---------------------------------------------------------------------------
  const ICONS = {
    moon: '<path d="M20.500 14.800A9 9 0 119.200 3.500a7.300 7.300 0 0011.300 11.300z"/>',
    ticket: '<path d="M2 6.500A1.500 1.500 0 013.500 5h17A1.500 1.500 0 0122 6.500V10a2 2 0 000 4v3.500a1.500 1.500 0 01-1.500 1.500h-17A1.500 1.500 0 012 17.500V14a2 2 0 000-4zM8 7.500v2h1.600v-2zm0 3.500v2h1.600v-2zm0 3.500v2h1.600v-2z" fill-rule="evenodd"/>',
    record: '<path d="M5 2h12.500A2.500 2.500 0 0120 4.500v15a2.500 2.500 0 01-2.500 2.500H5a1.500 1.500 0 01-1.500-1.500v-17A1.500 1.500 0 015 2zm5.200 5v2.700H7.500v2.600h2.700V15h2.600v-2.700h2.700V9.700h-2.700V7z" fill-rule="evenodd"/>',
    bill: '<path d="M4.500 2l2.500 1.800L9.500 2 12 3.800 14.500 2 17 3.800 19.500 2v20L17 20.200 14.500 22 12 20.200 9.500 22 7 20.200 4.500 22zM8 7.500v2.200h8V7.500zm0 4.800v2.200h5.500v-2.200z" fill-rule="evenodd"/>',
    needle: '<path d="M16.500 1.800l5.700 5.700-1.600 1.600-1.300-1.300-2 2 1.200 1.200-1.600 1.600-1-1-6.700 6.700H6.500L3 21.800 2.200 21l3.500-3.500v-2.700l6.700-6.700-1-1L13 5.500l1.200 1.200 2-2-1.300-1.300z"/>',    sword: '<path d="M20.5 2.2l1.3 1.3-1.2 5.4-8.3 8.3-3.5-3.5 8.3-8.3zM7.2 13.1l3.7 3.7 1.5-.2-.9 2.3-1.8-.6-3 3.2c-.7.8-1.8.8-2.5.1s-.7-1.8.1-2.5l3.2-3-.6-1.8 2.3-.9z"/>',
    shield: '<path d="M12 1.8l8.6 2.8v6.6c0 5.2-3.500 9-8.600 11-5.100-2-8.600-5.800-8.600-11V4.600z"/>',
    coin: '<circle cx="12" cy="12" r="10" fill="#ffcf3f"/><path d="M12 6.500l1.700 3.500 3.800.5-2.800 2.700.7 3.800-3.400-1.800L8.600 17l.7-3.800-2.800-2.700 3.800-.5z" fill="#1f2747"/>',
    cards: '<g fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"><rect x="8" y="3" width="12" height="16" rx="2"/><path d="M4.500 6.500v12a2.500 2.500 0 002.500 2.500h8"/></g>',
    up: '<path d="M12 2.500l8.500 8.800h-5V21h-7v-9.700h-5z"/>',
    swirl: '<path d="M12 12.500c1.500-1.500 4 .2 3 2.600-1.200 3-6 2.700-7.200-.6C6.200 10.200 10 6.200 14.500 7c4 .7 6.300 4.600 5.300 8.500" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round"/>',
    check: '<path d="M4.500 12.500l5 5 10-11" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
    arrow: '<path d="M13 3.500l9 8.500-9 8.500V15H2V9h11z"/>',
    tent: '<path d="M2 21L11 6.500 9.700 4.400 11.400 3.300 12 4.300l.6-1 1.700 1.100L13 6.500 22 21h-6l-4-7-4 7z"/>',
    horn: '<path d="M3 4c1.500 2 2.500 3.200 5 3.600C9.200 7.200 10.500 7 12 7s2.800.2 4 .6C18.500 7.200 19.500 6 21 4c.6 3.200 0 5.600-1.500 7.200.3.900.5 1.800.5 2.800 0 4.400-3.600 7.500-8 7.500S4 18.400 4 14c0-1 .2-1.900.5-2.800C3 9.600 2.400 7.200 3 4zm4.500 9l3.500 2.200c-.3 1-1 1.500-1.900 1.300-1.100-.2-1.800-1.600-1.600-3.500zm9 0c.2 1.900-.5 3.300-1.600 3.500-.9.200-1.600-.3-1.900-1.300z"/>',
    crown: '<path d="M2.500 6.500l5 4L12 3.500l4.500 7 5-4L19.500 19h-15z"/>',
    ask: '<path d="M8 8.500C8 6 9.800 4.500 12.200 4.500S16.500 6 16.500 8.300c0 3.200-4.300 3.200-4.300 6.200" fill="none" stroke="currentColor" stroke-width="3.600" stroke-linecap="round"/><circle cx="12.200" cy="19.500" r="2.300"/>',
    shop: '<path d="M4 3h16l2 6c0 1.700-1.300 3-3 3-1.200 0-2.200-.6-2.700-1.600-.5 1-1.500 1.600-2.600 1.600-.7 0-1.200-.2-1.700-.6-.5.4-1 .6-1.700.6-1.100 0-2.100-.6-2.600-1.600C7.200 11.400 6.200 12 5 12c-1.700 0-3-1.300-3-3zm0 10.500h16V21H4zM7 15.500v3.500h6v-3.500z" fill-rule="evenodd"/>',
    heart: '<path d="M12 21C5 15.800 2.500 12.500 2.500 8.600 2.500 5.600 4.800 3.500 7.500 3.500c1.900 0 3.500 1 4.500 2.700 1-1.700 2.600-2.700 4.500-2.700 2.700 0 5 2.100 5 5.100 0 3.900-2.500 7.200-9.500 12.400z"/>',
    broken: '<path d="M11 20.200C4.700 15.500 2.500 12.300 2.500 8.600 2.500 5.600 4.800 3.500 7.500 3.500c1.400 0 2.600.5 3.600 1.500L9 9.500l4 2.500zm3-.6l1.500-8-3.700-2.400 2-5c.8-.5 1.700-.7 2.700-.7 2.700 0 5 2.100 5 5.100 0 3.400-1.900 6.400-7.500 11z"/>',
    drop: '<path d="M12 2c4 5.200 7 8.700 7 12.500A7 7 0 0112 22a7 7 0 01-7-7.500C5 10.700 8 7.200 12 2z"/>',
    bulb: '<path d="M12 2a7 7 0 017 7c0 2.600-1.300 4.200-2.500 5.500-.7.800-1 1.500-1 2.500h-7c0-1-.3-1.700-1-2.500C6.300 13.200 5 11.600 5 9a7 7 0 017-7zM8.800 18.500h6.400V20c0 1.200-1.400 2-3.200 2s-3.200-.8-3.200-2z"/>',
    spark: '<path d="M12 1.500l2.400 8.100 8.100 2.400-8.100 2.400L12 22.500l-2.400-8.100L1.500 12l8.100-2.400z"/>',
    thorn: '<path d="M12 1l2.300 6 5.500-3.200L17.500 10l6 2-6 2 2.300 6.200-5.500-3.200L12 23l-2.300-6-5.500 3.200L6.500 14l-6-2 6-2L4.200 3.800 9.700 7z"/>',
    bed: '<path d="M2 5h3v7h6V8h7c2.200 0 4 1.800 4 4v7h-3v-3H5v3H2z"/>',
    bolt: '<path d="M14 1.500L4 13.500h6.500L9 22.500l11-13h-7z"/>',
    log: '<path d="M4 5.500h16M4 12h16M4 18.500h10" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
    star: '<path d="M12 1.700c.7 0 1.200.4 1.500 1l2 4.300 4.700.6c1.500.2 2 1.900 1 2.900l-3.500 3.300.9 4.700c.3 1.400-1.200 2.500-2.400 1.800L12 18l-4.200 2.300c-1.200.7-2.700-.4-2.400-1.800l.9-4.700-3.500-3.300c-1-1-.5-2.700 1-2.900l4.700-.6 2-4.300c.3-.6.800-1 1.500-1z"/>',
  };
  function icon(name, cls) {
    return '<svg class="cr-i' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }
  function coins(n) { return '<span class="cr-coins">' + icon('coin') + '<b>' + n + '</b></span>'; }

  // 带白边的立牌图；没有对应抠图的表情仍用原图
  const STICKERS = {
    'boss-anwan': 'anwan', 'boss-dongaili': 'dongaili', 'boss-haruka': 'haruka', 'boss-limo': 'limo', 'boss-shengge': 'shengge', 'boss-xingxi': 'xingxi', 'boss-yuka': 'yuka', 'boss-ludi': 'ludi',
    'face-anwan': 'anwan', 'face-dongaili': 'dongaili', 'face-haruka': 'haruka', 'face-limo': 'limo', 'face-shengge': 'shengge', 'face-xingxi': 'xingxi', 'face-xingxi-alt': 'xingxi-alt',
    'face-dousha': 'dousha', 'npc-tony': 'tony',
  };
  function stickerFor(file) {
    const m = String(file || '').match(/^card-rogue\/([\w-]+)\.webp$/);
    // 小怪和精英：foe-编号.webp 是小图，sticker/编号.webp 是战斗里的大图
    if (m && m[1].indexOf('foe-') === 0) return 'card-rogue/sticker/' + m[1].slice(4) + '.webp';
    return m && STICKERS[m[1]] ? 'card-rogue/sticker/' + STICKERS[m[1]] + '.webp' : null;
  }
  function figure(file, cls, alt, extra) {
    return '<span class="cr-fig ' + (cls || '') + '"><i class="cr-base" aria-hidden="true"></i><img src="' + esc(gameImgUrl(file)) + '" alt="' + esc(alt || '') + '" draggable="false">' + (extra || '') + '</span>';
  }

  // ---------------------------------------------------------------------------
  // 剪纸场景：按牌桌的实际大小现画
  // ---------------------------------------------------------------------------
  const SCENES = {
    bamboo: { sky: '#c9ecf4', disc: '#e8f9fb', core: '#f7fdfd', far: '#aadfdc', mid: '#84cdbf', hill: '#6fc0aa', floor: '#a5dcb8', near: '#2f8a6d', edge: '#ffffff', front: '#1f2747', spot: '#8fcfa8' },
    beach: { sky: '#cdeefa', disc: '#fff0b8', core: '#ffe07a', far: '#a9dff0', mid: '#7cc9e2', hill: '#4fa9d3', floor: '#f8e2ab', near: '#2f8a6d', trunk: '#a9713f', edge: '#ffffff', front: '#1f2747', spot: '#efcf8a' },
    tower: { sky: '#d9d0f3', disc: '#ece6fb', core: '#f8f5ff', far: '#c1b3ea', mid: '#a28fdc', hill: '#8f7ace', floor: '#c3b5ea', near: '#5a45a3', edge: '#ffffff', front: '#1f2747', spot: '#ae9ddf' },
    clinic: { sky: '#f3dff0', disc: '#f8eaf6', core: '#fdf5fb', far: '#ead0e6', mid: '#c3aee6', hill: '#a68fd8', floor: '#c9ece2', near: '#7b62bd', edge: '#ffffff', front: '#1f2747', spot: '#a3d9cb' },
    night: { sky: '#28336b', disc: '#35438a', core: '#3b4a94', far: '#313e7c', mid: '#3a4a90', hill: '#2f3c7a', floor: '#3f5199', near: '#1c2550', edge: '#8fa3e6', front: '#1a2148', spot: '#5468b8' },
  };
  function sceneStalk(x, w, y0, y1, fill, edge, seg, lean) {
    let o = '', y = y1, i = 0;
    while (y > y0) {
      const top = Math.max(y0 - 10, y - seg - ((i * 37 + Math.round(x) * 13) % 26));
      const cx = x + (lean || 0) * (y1 - y) / 500;
      o += '<rect x="' + (cx - w / 2).toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + w + '" height="' + Math.max(1, y - top - 3).toFixed(1) + '" rx="' + (w * 0.28).toFixed(1) + '" fill="' + fill + '"' + (edge ? ' stroke="' + edge + '" stroke-width="3"' : '') + '/>';
      y = top; i++;
    }
    return o;
  }
  function sceneLeaves(x, y, l, dir, fill, edge, set) {
    return (set || [[-28, 1], [8, 0.95], [42, 0.8], [76, 0.6]]).map(function (q) {
      const n = l * q[1], a = dir > 0 ? q[0] : 180 - q[0];
      return '<path d="M0 0C' + n * 0.3 + ' ' + -n * 0.17 + ' ' + n * 0.72 + ' ' + -n * 0.13 + ' ' + n + ' 0C' + n * 0.72 + ' ' + n * 0.1 + ' ' + n * 0.3 + ' ' + n * 0.13 + ' 0 0Z" transform="translate(' + x + ' ' + y + ') rotate(' + a + ')" fill="' + fill + '"' + (edge ? ' stroke="' + edge + '" stroke-width="3" stroke-linejoin="round"' : '') + '/>';
    }).join('');
  }
  function sceneMast(x, y0, y1, w, fill, edge) {
    const s = edge ? ' stroke="' + edge + '" stroke-width="3" stroke-linejoin="round"' : '';
    let o = '<path d="M' + (x - w * 0.12) + ' ' + y0 + 'H' + (x + w * 0.12) + 'L' + (x + w / 2) + ' ' + y1 + 'H' + (x - w / 2) + 'Z" fill="' + fill + '"' + s + '/>';
    for (let i = 1; i < 6; i++) {
      const t = i / 6, y = y0 + (y1 - y0) * t, hw = w * (0.12 + 0.38 * t);
      o += '<path d="M' + (x - hw) + ' ' + y + 'H' + (x + hw) + '" stroke="' + (edge || '#ffffff') + '" stroke-width="' + (edge ? 3 : 2) + '" opacity=".6"/>';
    }
    o += '<circle cx="' + x + '" cy="' + (y0 - 6) + '" r="' + w * 0.2 + '" fill="' + (edge ? '#ffcf3f' : fill) + '"' + s + '/>';
    [0.45, 0.75].forEach(function (k) {
      const r = w * k;
      o += '<path d="M' + (x - r) + ' ' + (y0 - 6 - r * 0.6) + 'A' + r * 1.15 + ' ' + r * 1.15 + ' 0 0 0 ' + (x - r) + ' ' + (y0 - 6 + r * 0.6) + 'M' + (x + r) + ' ' + (y0 - 6 - r * 0.6) + 'A' + r * 1.15 + ' ' + r * 1.15 + ' 0 0 1 ' + (x + r) + ' ' + (y0 - 6 + r * 0.6) + '" fill="none" stroke="' + (edge || fill) + '" stroke-width="5" stroke-linecap="round"/>';
    });
    return o;
  }
  // 吊瓶架：near 传描边色时画成近景剪纸
  function sceneDrip(x, y0, y1, k, fill, edge) {
    const s = edge ? ' stroke="' + edge + '" stroke-width="3" stroke-linejoin="round"' : '';
    let o = '<rect x="' + (x - 5 * k) + '" y="' + y0 + '" width="' + 10 * k + '" height="' + (y1 - y0) + '" rx="' + 4 * k + '" fill="' + fill + '"' + s + '/>';
    o += '<rect x="' + (x - 40 * k) + '" y="' + (y0 - 5 * k) + '" width="' + 80 * k + '" height="' + 11 * k + '" rx="' + 5 * k + '" fill="' + fill + '"' + s + '/>';
    [-1, 1].forEach(function (d) {
      const bx = x + d * 30 * k, by = y0 + 14 * k;
      o += '<path d="M' + bx + ' ' + (by + 62 * k) + 'q' + -d * 4 * k + ' ' + 50 * k + ' ' + -d * 24 * k + ' ' + 86 * k + '" fill="none" stroke="' + (edge || fill) + '" stroke-width="' + 3 * k + '" opacity=".8"/>';
      o += '<rect x="' + (bx - 17 * k) + '" y="' + by + '" width="' + 34 * k + '" height="' + 62 * k + '" rx="' + 9 * k + '" fill="' + (edge ? '#ffd3e2' : fill) + '"' + s + '/>';
      if (edge) o += '<path d="M' + bx + ' ' + (by + 20 * k) + 'v' + 22 * k + 'M' + (bx - 11 * k) + ' ' + (by + 31 * k) + 'h' + 22 * k + '" stroke="#e8618c" stroke-width="' + 7 * k + '" stroke-linecap="round"/>';
    });
    return o;
  }
  function sceneSvg(theme, W, H, o) {
    const p = SCENES[theme], hz = o.horizon, big = W > 640;
    const dx = o.dx || W / 2, dy = o.dy || Math.max(60, hz * 0.66), dr = o.dr || (big ? 250 : 130);
    let s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><rect width="' + W + '" height="' + H + '" fill="' + p.sky + '"/>';
    s += '<circle cx="' + dx + '" cy="' + dy + '" r="' + dr + '" fill="' + p.disc + '"/><circle cx="' + dx + '" cy="' + dy + '" r="' + dr * 0.72 + '" fill="' + p.core + '"/>';
    if (theme === 'bamboo' || theme === 'night') {
      for (let x = 20, i = 0; x < W; x += 58 + (i * 29) % 34, i++) s += sceneStalk(x, 13, 0, hz + 10, p.far, null, 70, (i % 3 - 1) * 8);
      for (let x = 60, i = 0; x < W; x += 148 + (i * 47) % 70, i++) {
        s += sceneStalk(x, 20, 0, hz + 20, p.mid, null, 92, i % 2 ? 10 : -12);
        s += sceneLeaves(x, hz * 0.28 + (i * 61) % Math.max(60, hz * 0.35), big ? 74 : 52, i % 2 ? 1 : -1, p.mid, null);
      }
    } else if (theme === 'beach') {
      for (let i = 0; i * 330 < W + 200; i++) {
        const cx = 90 + i * 330, cy = hz * 0.3 + (i * 53) % Math.max(40, hz * 0.3), k = big ? 1 : 0.6;
        s += '<path transform="translate(' + cx + ' ' + cy + ') scale(' + k + ')" d="M-78 22C-104 22-106-14-76-16-74-46-28-54-14-30 2-52 44-44 44-16 76-20 84 22 54 22Z" fill="#ffffff" opacity=".85"/>';
      }
      s += '<path d="M0 ' + (hz - 58) + 'H' + W + 'V' + H + 'H0Z" fill="' + p.mid + '"/>';
      for (let x = -40, i = 0; x < W; x += 170, i++) s += '<path d="M' + x + ' ' + (hz - 34 + (i % 3) * 9) + 'q22-13 44 0t44 0" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity=".75"/>';
    } else if (theme === 'clinic') {
      const k = big ? 1 : 0.62, ww = 230 * k, wh = Math.min(hz * 0.62, 250 * k), wy = Math.max(10, hz * 0.14);
      for (let x = 0; x < W; x += 72) s += '<rect x="' + x + '" y="0" width="36" height="' + (hz + 40) + '" fill="' + p.far + '" opacity=".55"/>';
      for (let x = W / 2 - 1.5 * 430 * k - ww / 2, i = 0; x < W; x += 430 * k, i++) {
        s += '<rect x="' + x + '" y="' + wy + '" width="' + ww + '" height="' + wh + '" rx="16" fill="#bfe6f7" stroke="#ffffff" stroke-width="' + 12 * k + '"/>';
        s += '<path transform="translate(' + (x + ww * 0.42) + ' ' + (wy + wh * 0.6) + ') scale(' + 0.72 * k + ')" d="M-78 22C-104 22-106-14-76-16-74-46-28-54-14-30 2-52 44-44 44-16 76-20 84 22 54 22Z" fill="#ffffff"/>';
        s += '<path d="M' + (x + ww / 2) + ' ' + wy + 'v' + wh + '" stroke="#ffffff" stroke-width="' + 8 * k + '"/>';
        const cx = x + ww + 100 * k, cy = wy + wh * 0.4, c = 17 * k;
        s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + 44 * k + '" fill="#ffffff"/><path d="M' + cx + ' ' + (cy - c) + 'v' + 2 * c + 'M' + (cx - c) + ' ' + cy + 'h' + 2 * c + '" stroke="#ef7fa5" stroke-width="' + 15 * k + '" stroke-linecap="round"/>';
      }
      s += '<rect x="0" y="' + (hz - 74 * k) + '" width="' + W + '" height="' + 140 * k + '" fill="' + p.mid + '"/><rect x="0" y="' + (hz - 82 * k) + '" width="' + W + '" height="' + 14 * k + '" fill="#ffffff"/>';
      for (let x = 30; x < W; x += 150 * k) s += '<rect x="' + x + '" y="' + (hz - 54 * k) + '" width="' + 126 * k + '" height="' + 90 * k + '" rx="8" fill="none" stroke="#ffffff" stroke-width="3" opacity=".6"/>';
    } else {
      for (let x = -10, i = 0; x < W; i++) {
        const bw = 62 + (i * 41) % 58, bh = hz * (0.34 + ((i * 53) % 40) / 100);
        s += '<rect x="' + x + '" y="' + (hz - bh).toFixed(1) + '" width="' + bw + '" height="' + (bh + 40).toFixed(1) + '" rx="6" fill="' + p.far + '"/>';
        for (let wy = hz - bh + 16, r = 0; wy < hz - 14; wy += 26, r++) for (let wx = x + 12, q = 0; wx < x + bw - 16; wx += 20, q++) if ((i * 7 + r * 3 + q * 5) % 4) s += '<rect x="' + wx + '" y="' + wy.toFixed(1) + '" width="10" height="13" rx="2" fill="' + p.core + '" opacity=".75"/>';
        x += bw + 9;
      }
      for (let x = W * 0.2, i = 0; x < W; x += big ? 430 : 210, i++) s += sceneMast(x, hz * (0.3 + (i % 2) * 0.14), hz + 20, big ? 84 : 50, p.mid, null);
    }
    s += '<path d="M0 ' + (hz + 18) + 'C' + W * 0.2 + ' ' + (hz - 34) + ' ' + W * 0.36 + ' ' + (hz + 16) + ' ' + W * 0.55 + ' ' + (hz - 8) + 'S' + W * 0.86 + ' ' + (hz - 36) + ' ' + W + ' ' + (hz + 6) + 'V' + H + 'H0Z" fill="' + p.hill + '" stroke="' + p.edge + '" stroke-width="5"/>';
    s += '<path d="M0 ' + (hz + 56) + 'C' + W * 0.3 + ' ' + (hz + 26) + ' ' + W * 0.7 + ' ' + (hz + 26) + ' ' + W + ' ' + (hz + 56) + 'V' + H + 'H0Z" fill="' + p.floor + '" stroke="' + p.edge + '" stroke-width="5"/>';
    s += '<ellipse cx="' + W / 2 + '" cy="' + (hz + 120) + '" rx="' + W * 0.44 + '" ry="' + (big ? 52 : 34) + '" fill="' + p.spot + '"/>';
    if (big && o.near !== false) {
      const end = o.front ? o.front + 60 : H;
      [[34, 1], [W - 34, -1]].forEach(function (q) {
        const x = q[0], d = q[1];
        if (theme === 'tower') s += sceneMast(x, hz * 0.42, end, 74, p.near, p.edge);
        else if (theme === 'clinic') s += sceneDrip(x + d * 18, hz * 0.36, end, 1.15, p.near, p.edge);
        else if (theme === 'beach') {
          s += sceneStalk(x, 34, hz * 0.4, end, p.trunk, p.edge, 46, d * -16);
          s += sceneLeaves(x + d * -8, hz * 0.4, 150, 1, p.near, p.edge, [[-62, 0.75], [-24, 1], [14, 1], [50, 0.8], [128, 0.8], [164, 1], [202, 1], [240, 0.75]]);
        } else {
          s += sceneStalk(x, 44, 0, end, p.near, p.edge, 120, 0);
          s += sceneLeaves(x + d * 22, hz * 0.6, 120, d, p.near, p.edge) + sceneLeaves(x + d * 22, hz * 0.6 + 170, 92, d, p.near, p.edge);
        }
      });
    }
    if (o.front) s += '<path d="M-10 ' + (o.front + 34) + 'C' + W * 0.25 + ' ' + (o.front - 14) + ' ' + W * 0.75 + ' ' + (o.front - 14) + ' ' + (W + 10) + ' ' + (o.front + 34) + 'V' + (H + 10) + 'H-10Z" fill="' + p.front + '" stroke="' + p.edge + '" stroke-width="5"/>';
    return s + '</svg>';
  }
  function paintScene() {
    const inst = document.getElementById('game-card_rogue');
    const root = document.getElementById('cr-app');
    if (!inst || !root) return;
    let layer = document.getElementById('cr-scene');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'cr-scene';
      layer.setAttribute('aria-hidden', 'true');
      inst.insertBefore(layer, root);
    }
    const W = inst.clientWidth, H = inst.clientHeight;
    if (!W || !H) return;
    const run = UI.run, stage = !run || UI.room.stage === 'lobby' ? 'lobby' : run.stage;
    const top = inst.getBoundingClientRect().top;
    let theme = !run || stage === 'lobby' ? 'bamboo' : run.act === 2 ? 'beach' : run.act === 3 ? 'tower' : run.act === 4 ? 'clinic' : 'bamboo';
    const o = {};
    if (stage === 'rest') theme = 'night';
    if (stage === 'battle') {
      const art = root.querySelector('.cr-enemy-art'), wrap = root.querySelector('.cr-hand-wrap');
      const feet = art ? art.getBoundingClientRect().bottom - top : H * 0.6;
      o.horizon = feet - (W > 640 ? 128 : 58);
      o.front = (wrap ? wrap.getBoundingClientRect().top - top : H * 0.75) + (W > 640 ? 46 : 8);
    } else o.horizon = H * ({ map: 0.33, rest: 0.72, lobby: 0.46, shop: 0.4 }[stage] || 0.55);
    o.horizon = Math.round(o.horizon / 6) * 6;
    if (o.front) o.front = Math.round(o.front / 6) * 6;
    layer.classList.toggle('nightmare', !!(DIFFS[!run || stage === 'lobby' ? UI.room && UI.room.difficulty : run.difficulty] || DIFFS.n1).nightmare);
    const key = [theme, W, H, o.horizon, o.front || 0].join();
    if (layer.dataset.key === key) return;
    layer.dataset.key = key;
    layer.innerHTML = sceneSvg(theme, W, H, o);
  }

  // ---------------------------------------------------------------------------
  // 大厅：座位 / 职业 / 托管 / 房主权限 / 难度 / 出发
  // ---------------------------------------------------------------------------
  function renderLobby() {
    const room = UI.room;
    const viewer = room.viewerId;
    const isHost = viewer === room.hostId;
    const multi = room.seats.length > 1;
    let html = '<div class="cr-shell cr-lobby">';
    html += '<div class="cr-lobby-head"><h2 class="cr-title">豆沙牌局</h2><p>三幕远征，四个职业，66 张牌。一个人打，或者最多四人同屏合作。</p></div>';

    html += '<div class="cr-seats n' + Math.min(4, room.seats.length + 1) + '">';
    room.seats.forEach(function (seat, i) { html += renderSeat(seat, room, isHost, i); });
    if (room.seats.length < 4) {
      html += '<button type="button" class="cr-seat cr-seat-empty' + (isHost ? '' : ' cr-locked') + '" data-cr-action="add-player"><span class="cr-empty-plus" aria-hidden="true">+</span><b>加一名队友</b><span>默认由电脑托管，也可以换人来打</span></button>';
    }
    html += '</div>';

    html += '<div class="cr-lobby-foot">';
    html += renderLevels(room, isHost);
    html += '</div>';

    html += '<div class="cr-lobby-room">';
    if (multi) {
      html += '<span>当前操作的人</span>';
      room.seats.forEach(function (s) {
        html += '<button type="button" class="cr-tab' + (s.id === viewer ? ' active' : '') + '" data-cr-action="switch-viewer" data-id="' + s.id + '">' + esc(s.name) + (s.id === room.hostId ? '（房主）' : '') + '</button>';
      });
    }
    html += '<span>房间号 <b>' + esc(room.code) + '</b></span><button type="button" class="cr-tab' + (isHost ? '' : ' cr-locked') + '" data-cr-action="new-code">换房间号</button>';
    html += '</div>';
    html += '</div>';
    return html;
  }

  // N1～N15：上面一排级别，下面是选中那一级的规则，都能直接选。噩梦模式单独占一行
  function renderLevels(room, isHost) {
    const d = DIFFS[room.difficulty] || DIFFS.n1;
    const rules = levelRules(d);
    let html = '<div class="cr-levels"><div class="cr-level-row" role="group" aria-label="难度">';
    DIFF_IDS.forEach(function (id) {
      const x = DIFFS[id];
      if (x.nightmare) return;
      html += '<button type="button" class="cr-level' + (x === d ? ' active' : '') + '" aria-pressed="' + (x === d) + '" data-cr-action="set-diff" data-diff="' + id + '">' + x.name + '</button>';
    });
    html += '</div><div class="cr-level-info"><p class="cr-level-head"><b>' + d.name + (d.nightmare ? '模式' : '') + '</b><span>得分 ×' + d.score + '</span><span>初始 ' + d.startGold + ' 金币</span></p><ul>';
    if (!rules.length) html += '<li>没有额外规则，第一次玩选这个</li>';
    rules.forEach(function (x) { html += '<li' + (x.fresh ? ' class="fresh"' : '') + '>' + (x.fresh ? '<em>新</em>' : '') + esc(x.text) + '</li>'; });
    html += '</ul></div>';
    const nm = DIFFS.nightmare;
    html += '<button type="button" class="cr-nightmare' + (d === nm ? ' active' : '') + (isHost ? '' : ' cr-locked') + '" aria-pressed="' + (d === nm) + '" data-cr-action="set-diff" data-diff="nightmare"' + tipAttr(Object.keys(OMENS).map(function (k) { return [ENEMIES[k].name + '：' + OMENS[k].name, OMENS[k].desc || '每回合结束时，每个敌人获得格挡']; })) + '>' + icon('moon') + '<b>噩梦模式</b><span>N15 的规则全开，小怪和精英还会带上本幕首领的能力</span><i>得分 ×' + nm.score + '</i></button>';
    html += '</div>';
    html += '<button type="button" class="cr-btn primary big' + (isHost ? '' : ' cr-locked') + '" data-cr-action="start-run">出发远征</button>';
    return html;
  }

  function renderSeat(seat, room, isHost, idx) {
    const viewer = room.viewerId;
    const canEdit = viewer === room.hostId || viewer === seat.id;
    const cls = classOf(seat.cls);
    const isHostSeat = seat.id === room.hostId;
    const lock = canEdit ? '' : ' cr-locked';
    let html = '<div class="cr-seat cls-' + esc(seat.cls) + (viewer === seat.id ? ' is-viewer' : '') + '">';
    html += figure(standeeFor(seat.cls, skinIdx(room.seats, idx)), 'cr-seat-fig', cls.name);
    html += '<div class="cr-seat-info">';
    html += '<input type="text" class="cr-name-input" data-cr-rename="' + seat.id + '" maxlength="12" value="' + esc(seat.name) + '" aria-label="玩家昵称"' + (canEdit ? '' : ' disabled') + '>';
    html += '<div class="cr-class-row">';
    html += '<button type="button" class="cr-class-arrow prev' + lock + '" data-cr-action="cycle-class" data-id="' + seat.id + '" data-dir="-1" aria-label="上一个职业">' + icon('arrow') + '</button>';
    html += '<span class="cr-class-name">' + esc(cls.name) + '</span>';
    html += '<button type="button" class="cr-class-arrow' + lock + '" data-cr-action="cycle-class" data-id="' + seat.id + '" data-dir="1" aria-label="下一个职业">' + icon('arrow') + '</button>';
    html += '</div>';
    html += '<p class="cr-class-desc"' + tipAttr(keywordRows(cls.desc)) + '><b>生命 ' + cls.hp + '</b> ' + esc(cls.desc) + '</p>';
    html += '<div class="cr-seat-actions">';
    html += '<button type="button" class="cr-tab' + (seat.auto ? ' active' : '') + (isHost ? '' : ' cr-locked') + '" aria-pressed="' + !!seat.auto + '" data-cr-action="toggle-auto" data-id="' + seat.id + '">' + (seat.auto ? '电脑托管中' : '自己打') + '</button>';
    if (!isHostSeat && isHost) html += '<button type="button" class="cr-tab" data-cr-action="transfer-host" data-id="' + seat.id + '">设为房主</button>';
    if (room.seats.length > 1 && (isHost || viewer === seat.id)) {
      html += '<button type="button" class="cr-tab" data-cr-action="' + (!isHostSeat && isHost ? 'kick' : 'leave') + '" data-id="' + seat.id + '">' + (seat.id === viewer ? '离开' : '移出') + '</button>';
    }
    html += '</div></div></div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 顶栏
  // ---------------------------------------------------------------------------
  function renderRunHud(run) {
    const act = currentAct(run);
    const inBattle = run.stage === 'battle' && run.battle;
    let html = '<div class="cr-hud">';
    html += '<span class="cr-hud-title"><span class="cr-hud-act">第' + '一二三四'[run.act - 1] + '幕 </span><span class="cr-hud-place">' + esc(act.short) + '</span><span class="cr-hud-level' + (run.difficulty === 'nightmare' ? ' nightmare' : '') + '">' + (DIFFS[run.difficulty] || DIFFS.n1).name + (run.difficulty === 'nightmare' ? icon('moon') : '') + '</span></span>';
    html += '<span class="cr-steps" role="img" aria-label="第 ' + Math.min(run.step + 1, act.steps + 1) + ' 站，共 ' + (act.steps + 1) + ' 站，最后是首领">';
    for (let i = 0; i < act.steps; i++) html += '<i class="' + (i < run.step ? 'done' : i === run.step ? 'now' : '') + '"></i>';
    html += icon('horn', run.step >= act.steps ? 'now' : '') + '</span>';
    if (inBattle) html += '<span class="cr-round">第 ' + run.battle.round + ' 回合</span>';
    html += '<span class="cr-spacer"></span>';
    if (!inBattle) {
      html += '<span class="cr-hud-party">' + run.players.map(function (p) {
        return '<span class="cr-hud-hp' + (p.hp <= 0 ? ' down' : '') + '" title="' + esc(p.name) + '">' + (run.players.length > 1 ? '<img src="' + esc(gameImgUrl(classOf(p.cls).emote)) + '" alt="' + esc(p.name) + '">' : icon('heart')) + '<b>' + Math.max(0, p.hp) + '/' + p.maxHp + '</b></span>';
      }).join('') + '</span>';
    }
    html += '<span class="cr-hud-score">得分 <b>' + finalScoreOf(run) + '</b></span>';
    if (run.relics.length) {
      html += '<button type="button" class="cr-hud-relics" data-cr-action="open-relics" aria-label="查看遗物，共 ' + run.relics.length + ' 件">';
      run.relics.slice(0, 6).forEach(function (id) { if (RELICS[id]) html += '<span' + tipAttr([[RELICS[id].name, RELICS[id].desc]].concat(keywordRows(RELICS[id].desc))) + '>' + imgEmote(RELICS[id].emote, 'cr-hud-relic', RELICS[id].name) + '</span>'; });
      if (run.relics.length > 1) html += '<b>' + run.relics.length + '</b>';
      html += '</button>';
    }
    html += coins(run.gold);
    html += '<button type="button" class="cr-hud-deck" data-cr-action="open-deck" aria-label="查看牌组">' + icon('cards') + '<span>牌组</span><b>' + run.players[0].deck.length + '</b></button>';
    html += '</div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 路线
  // ---------------------------------------------------------------------------
  // 三张单子拿到哪几张
  function renderSlips(run) {
    if (run.act > LAST_ACT) return '';
    const rows = [['咕咕诊所', '三张单子集齐，打完第三幕就能去找露蒂丝。不集也能正常通关，输给她也算通关']].concat(SLIPS.map(function (x) { return [x.name + (run.slips[x.id] ? '（已拿到）' : ''), x.how]; }));
    return '<button type="button" class="cr-slips" data-cr-action="slips"' + tipAttr(rows) + '>' + SLIPS.map(function (x) {
      return '<span class="' + (run.slips[x.id] ? 'got' : '') + '">' + icon(SLIP_ICONS[x.id]) + x.name + (run.slips[x.id] ? icon('check') : '') + '</span>';
    }).join('') + '</button>';
  }
  function renderMap(run) {
    const act = currentAct(run);
    const bossDef = ENEMIES[(run.bossByAct && run.bossByAct[run.act]) || act.boss];
    const omen = run.step >= act.steps ? null : actOmen(run);
    let html = '<div class="cr-map' + (omen ? ' has-omen' : '') + '">';
    html += '<div class="cr-path" id="cr-path"></div>';
    html += '<div class="cr-map-head"><h2 class="cr-title">' + (run.secondBoss ? '最后一名首领' : run.step >= act.steps ? '首领就在前面' : '下一站去哪') + '</h2>';
    if (run.notice && run.notice.text) html += '<p>' + esc(run.notice.text) + '</p>';
    else if (run.step === 0) html += '<p>' + esc(act.intro) + '</p>';
    html += renderSlips(run) + '</div>';
    if (omen) html += '<p class="cr-omen">' + icon('moon') + '<b>' + OMENS[omen].name + '</b><span>' + omenDesc(omen, foeBlockMult(run, {})) + '</span><i>本幕小怪和精英都有，来自' + (run.act === LAST_ACT ? '第二名首领' : '') + ENEMIES[omen].name + '</i></p>';
    html += '<div class="cr-choices">';
    (run.choices || []).forEach(function (c, i) {
      const meta = NODE_META[c.type] || { icon: 'ask', name: c.type, desc: '' };
      html += '<button type="button" class="cr-choice cr-choice-' + esc(c.type) + '" data-cr-action="choose-node" data-index="' + i + '">';
      html += '<span class="cr-choice-icon">' + icon(meta.icon) + '</span>';
      html += '<b>' + esc(c.type === 'boss' && bossDef ? '挑战' + bossDef.name : meta.name) + '</b>';
      const last = run.act >= LAST_ACT;
      const desc = c.type !== 'boss' || !last ? meta.desc : (DIFFS[run.difficulty] || DIFFS.n1).twoBoss && !run.secondBoss && run.act === LAST_ACT ? '打赢后还有第二名首领' : run.act > LAST_ACT ? '最后一战' : allSlips(run) ? '打赢就能进咕咕诊所' : '打赢就通关';
      const slip = SLIPS.find(function (x) { return x.from === c.type && slipOpen(run, x.id); });
      html += '<span>' + esc(c.type === 'boss' && bossDef && bossDef.trait ? TRAITS[bossDef.trait].hint + (last ? '。' + desc : '') : desc) + (slip ? '<em>可拿' + slip.name + '</em>' : '') + '</span></button>';
    });
    html += '</div></div>';
    return html;
  }
  // 小路按实际空位现画：走过的站打勾，角色站在当前这站，首领在终点
  function paintPath() {
    const box = document.getElementById('cr-path');
    const run = UI.run;
    if (!box || !run || run.stage !== 'map') return;
    const W = box.clientWidth, H = box.clientHeight, act = currentAct(run), n = act.steps;
    if (!W || !H) return;
    const big = W > 640, bossDef = ENEMIES[(run.bossByAct && run.bossByAct[run.act]) || act.boss];
    const heroH = Math.min(big ? 250 : 150, H * 0.52), bossH = Math.min(big ? 230 : 150, H * 0.48);
    const lab = big ? 52 : 40, y0 = H - (big ? 46 : 34), y1 = bossH + 20;
    const x0 = W * (big ? 0.12 : 0.1), x1 = W * (big ? 0.86 : 0.78);
    const P = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      P.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * Math.pow(t, 1.35) + (i && i < n ? (i % 2 ? -1 : 0.75) * Math.min(26, H * 0.05) : 0)]);
    }
    let d = 'M' + P[0].map(Math.round).join(' ');
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], e = P[Math.min(n, i + 2)];
      d += 'C' + [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].map(Math.round).join(' ');
    }
    const wd = big ? 46 : 28;
    let html = '<svg width="' + W + '" height="' + H + '" aria-hidden="true"><g fill="none" stroke-linecap="round"><path d="' + d + '" stroke="#ffffff" stroke-width="' + (wd + 12) + '"/><path d="' + d + '" stroke="#ffe7a0" stroke-width="' + wd + '"/><path d="' + d + '" stroke="#d9ab3a" stroke-width="5" stroke-dasharray="3 17"/></g></svg>';
    const at = Math.min(run.step, n - 1);
    for (let i = 0; i < n; i++) {
      if (i === at) continue;
      html += '<span class="cr-stop' + (i < run.step ? ' done' : '') + '" style="left:' + P[i][0].toFixed(0) + 'px;top:' + P[i][1].toFixed(0) + 'px">' + icon(i < run.step ? 'check' : 'ask') + '</span>';
    }
    const put = function (q, h, inner) { return '<span class="cr-path-fig" style="left:' + q[0].toFixed(0) + 'px;top:' + (q[1] + 4).toFixed(0) + 'px;height:' + h.toFixed(0) + 'px">' + inner + '</span>'; };
    if (bossDef) html += put(P[n], bossH, figure(stickerFor(bossDef.emote) || bossDef.emote, '', bossDef.name)) + '<span class="cr-boss-tag" style="left:' + P[n][0].toFixed(0) + 'px;top:' + (P[n][1] + lab * 0.55).toFixed(0) + 'px">' + icon('horn') + esc(bossDef.name) + '</span>';
    run.players.forEach(function (p, i) {
      const k = run.players.length, h = k > 1 ? heroH * 0.84 : heroH, gap = heroH * (big ? 0.3 : 0.24), side = (k - 1) / 2 * gap;
      const x = Math.max(P[at][0], side + h * 0.42); // 人多时整队往右挪，最左边的不出屏幕
      html += put([x - side + i * gap, P[at][1]], h, figure(standeeFor(p.cls, skinIdx(run.players, i)), p.hp <= 0 ? 'down' : '', p.name));
    });
    box.innerHTML = html;
  }

  // ---------------------------------------------------------------------------
  // 卡牌 / 遗物通用渲染
  // ---------------------------------------------------------------------------
  // 让说明里的数值带上标记，渲染时放大上色；参与运算时仍是普通数字
  function MarkedNum(n, cls) { this.n = n; this.c = cls || ''; }
  MarkedNum.prototype.valueOf = function () { return this.n; };
  MarkedNum.prototype.toString = function () { return '\u0001' + this.c + '\u0002' + this.n + '\u0003'; };
  function descHtml(def, v, cls) {
    const m = {};
    Object.keys(v).forEach(function (k) { m[k] = typeof v[k] === 'number' ? new MarkedNum(v[k], cls && cls[k]) : v[k]; });
    return esc(def.desc(m)).replace(KEYWORD_RE, '<b class="cr-kw">$&</b>').replace(/\u0001(\w*)\u0002(-?\d+)\u0003/g, function (_, c, n) { return '<b class="cr-n' + (c ? ' ' + c : '') + '">' + n + '</b>'; });
  }
  // 打出这张牌时职业资源会先涨，返回结算时真正用到的数值
  function resourcesOnPlay(p, def) {
    const f = p.flags || {};
    return {
      combo: (p.combo || 0) + (p.cls === 'brawler' && def.type === 'attack' ? 1 + (Number(f.extraCombo) || 0) : 0),
      fans: (p.fans || 0) + (p.cls === 'idol' ? 1 + (Number(f.extraFans) || 0) : 0),
      insight: (p.insight || 0) + (p.cls === 'warlock' && def.type !== 'attack' ? 1 : 0),
      thorns: p.thorns || 0, block: p.block || 0,
    };
  }
  // 按当前状态算出这张牌的实际数值：每次伤害、次数、格挡。传入敌人时把易伤和中毒也算进去
  function cardPreview(run, p, inst, enemy) {
    const def = CARDS[inst.id], v = cardInstValues(inst);
    const n = def.now ? def.now(v, resourcesOnPlay(p, def)) : { dmg: enemy && def.hitBase ? def.hitBase(v, enemy) : def.type === 'attack' ? v.dmg : null, hits: v.hits || 1, blk: null };
    return {
      dmg: n.dmg == null ? null : calcPlayerHit(run, p, enemy || null, n.dmg),
      hits: n.hits == null ? 1 : n.hits,
      blk: n.blk == null ? null : Math.max(0, n.blk + (p.dex || 0)),
    };
  }
  function handDesc(run, p, inst) {
    const def = CARDS[inst.id], v = cardInstValues(inst), cls = {};
    const pre = cardPreview(run, p, inst);
    if (def.now) {
      const now = pre.dmg != null ? pre.dmg + ' 点伤害' + (pre.hits !== 1 ? ' × ' + pre.hits + ' 次' : '') : pre.blk + ' 点格挡';
      return descHtml(def, v) + '<em class="cr-now">现在是 ' + now + '</em>';
    }
    const set = function (k, val) { if (val !== v[k]) { cls[k] = val > v[k] ? 'more' : 'less'; v[k] = val; } };
    if (pre.dmg != null && v.dmg != null) set('dmg', pre.dmg);
    if (v.blk != null && def.target !== 'ally' && !(run.players.length > 1 && /所有友方/.test(def.desc(v)))) set('blk', Math.max(0, v.blk + (p.dex || 0)));
    return descHtml(def, v, cls);
  }

  const VALUE_NAMES = { dmg: '伤害', hits: '次数', blk: '格挡', blkAll: '格挡', combo: '连击', fans: '粉丝', insight: '灵感', str: '力量', dex: '敏捷', thorns: '荆棘', poison: '毒', weak: '虚弱', vuln: '易伤', draw: '抽牌', energy: '能量', heal: '回复', add: '毒', max: '最多次数', gold: '金币', cost: '费用' };
  const PER_NAMES = { brawler: '每点连击', idol: '每点粉丝', warlock: '每点灵感', guardian: '每点荆棘' };
  // 强化后变了哪些数值
  function upgradeDelta(cardId) {
    const def = CARDS[cardId], a = cardInstValues({ id: cardId }), b = cardInstValues({ id: cardId, upgraded: true });
    return Object.keys(b).filter(function (k) { return a[k] !== b[k]; }).map(function (k) {
      const plus = k === 'per' || k === 'bonus' ? '+' : '';
      const name = k === 'per' ? PER_NAMES[def.cls] : k === 'div' ? '每点伤害需要格挡' : k === 'bonus' ? '每次施毒' : k === 'dmg' && (a.hits || a.max) ? '每次伤害' : VALUE_NAMES[k] || k;
      return { name: name, from: plus + (a[k] || 0), to: plus + b[k] };
    });
  }
  function renderDelta(cardId) {
    return '<div class="cr-delta">' + upgradeDelta(cardId).map(function (d) {
      return '<span><i>' + esc(d.name) + '</i><b>' + d.from + '</b>' + icon('arrow') + '<b class="to">' + d.to + '</b></span>';
    }).join('') + '</div>';
  }
  function renderUpgradePair(cardId, done) {
    return '<div class="cr-up-pair"><div class="cr-up-side"><span>' + (done ? '强化前' : '现在') + '</span>' + renderCard(cardId, false, {}) + '</div>' + icon('arrow', 'cr-up-arrow')
      + '<div class="cr-up-side after"><span>强化后</span>' + renderCard(cardId, true, { mark: true }) + '</div></div>' + renderDelta(cardId);
  }
  function renderCard(cardId, upgraded, o) {
    o = o || {};
    const def = CARDS[cardId];
    if (!def) return '';
    const inst = { id: cardId, upgraded: !!upgraded };
    const cost = o.cost != null ? o.cost : cardInstBaseCost(inst);
    const tag = o.tag || 'div';
    const classes = ['cr-card', 'rarity-' + def.rarity, 'type-' + def.type];
    if (o.playable === false) classes.push('unplayable');
    if (o.selected) classes.push('selected');
    if (o.disabled) classes.push('disabled');
    if (o.mini) classes.push('mini');
    if (o.extraClass) classes.push(o.extraClass);
    if (upgraded) classes.push('is-upgraded');
    const attrs = [];
    if (tag === 'button') attrs.push('type="button"');
    if (o.action) attrs.push('data-cr-action="' + o.action + '"');
    if (o.actionAttrs) attrs.push(o.actionAttrs);
    if (o.disabled) attrs.push('disabled');
    if (o.pressed != null) attrs.push('aria-pressed="' + !!o.pressed + '"');
    const text = cardInstDesc(inst);
    attrs.push(tipAttr((o.mini ? [[cardInstName(inst), text]] : []).concat(keywordRows(text), def.flavor ? [['', def.flavor]] : [])));
    let cls = null;
    if (o.mark && upgraded) {
      const a = cardInstValues({ id: cardId }), b = cardInstValues(inst);
      cls = {};
      Object.keys(b).forEach(function (k) { if (a[k] !== b[k]) cls[k] = 'more'; });
    }
    let html = '<' + tag + ' class="' + classes.join(' ') + '" ' + attrs.join(' ') + '><span class="cr-card-in">';
    html += '<span class="cr-card-art">' + imgEmote(def.emote, 'cr-card-img', '') + '</span>';
    html += '<span class="cr-card-name">' + esc(cardInstName(inst)) + '</span>';
    if (!o.mini) {
      html += '<span class="cr-card-type">' + esc(TYPE_NAMES[def.type] + (def.type === 'curse' ? '' : ' · ' + RARITY_NAMES[def.rarity])) + '</span>';
      html += '<span class="cr-card-desc"><span>' + (o.descHtml || descHtml(def, cardInstValues(inst), cls)) + '</span></span>';
    }
    html += '</span>' + (def.type === 'curse' ? '' : '<span class="cr-card-cost">' + cost + '</span>');
    if (o.price != null) html += '<span class="cr-price">' + icon('coin') + o.price + '</span>';
    if (o.ribbon) html += '<span class="cr-price sold">' + esc(o.ribbon) + '</span>';
    html += '</' + tag + '>';
    return html;
  }

  function renderRelicTile(id, o) {
    o = o || {};
    const r = RELICS[id];
    if (!r) return '';
    const tag = o.tag || 'div';
    const attrs = [];
    if (tag === 'button') attrs.push('type="button"');
    if (o.action) attrs.push('data-cr-action="' + o.action + '"');
    if (o.actionAttrs) attrs.push(o.actionAttrs);
    if (o.disabled) attrs.push('disabled');
    let html = '<' + tag + ' class="cr-relic' + (o.selected ? ' selected' : '') + (o.disabled ? ' disabled' : '') + '" ' + attrs.join(' ') + tipAttr(keywordRows(r.desc)) + '>';
    html += imgEmote(r.emote, 'cr-relic-img', '');
    html += '<span class="cr-relic-body"><b>' + esc(r.name) + '</b><span>' + esc(r.desc) + '</span></span>';
    if (o.ribbon) html += '<span class="cr-price sold">' + esc(o.ribbon) + '</span>';
    else if (o.price != null) html += '<span class="cr-price">' + icon('coin') + o.price + '</span>';
    return html + '</' + tag + '>';
  }

  function renderRun(run) {
    let body = '';
    if (run.stage === 'map') body = renderMap(run);
    else if (run.stage === 'battle') body = renderBattle(run);
    else if (run.stage === 'reward') body = renderReward(run);
    else if (run.stage === 'event') body = renderEvent(run);
    else if (run.stage === 'shop') body = renderShop(run);
    else if (run.stage === 'rest') body = renderRest(run);
    else if (run.stage === 'result') body = renderResult(run);
    return '<div class="cr-shell cr-run cr-stage-' + esc(run.stage) + '">' + renderRunHud(run) + '<div class="cr-main">' + body + '</div></div>';
  }

  // ---------------------------------------------------------------------------
  // 战斗
  // ---------------------------------------------------------------------------
  function renderHpBar(u) {
    const pct = Math.max(0, Math.min(100, (u.hp / Math.max(1, u.maxHp)) * 100));
    const block = u.hp > 0 ? (u.block || 0) : 0;
    return '<span class="cr-hp' + (block > 0 ? ' has-block' : '') + '"><span class="cr-hp-bar"><i style="width:' + pct.toFixed(1) + '%"></i></span><b>' + Math.max(0, u.hp) + ' / ' + u.maxHp + '</b>'
      + (block > 0 ? '<span class="cr-block">' + icon('shield') + '<b>' + block + '</b></span>' : '') + '</span>';
  }
  // 字段、名称、图标、当前层数的效果、通用规则
  const STATUS = [
    ['poison', '毒', 'drop', function (n) { return '敌人行动前受到 ' + n + ' 点伤害，无视格挡，然后减 1 层'; }, '敌人行动前受到等于层数的伤害，无视格挡，然后减 1 层'],
    ['weak', '虚弱', 'swirl', function (n) { return '攻击伤害变为 75%，舍去小数，还剩 ' + n + ' 回合'; }, '攻击伤害变为 75%，舍去小数。每回合减 1 层'],
    ['vulnerable', '易伤', 'broken', function (n) { return '受到的攻击伤害变为 150%，舍去小数，还剩 ' + n + ' 回合'; }, '受到的攻击伤害变为 150%，舍去小数。每回合减 1 层'],
    ['stun', '眩晕', 'spark', function (n) { return '跳过接下来 ' + n + ' 次行动'; }, '跳过下一次行动，然后减 1 层'],
    ['strength', '力量', 'up', function (n) { return '每次攻击的伤害 +' + n; }, '每 1 点让每次攻击的伤害 +1'],
    ['dex', '敏捷', 'shield', function (n) { return '每次获得格挡时多得 ' + n + ' 点'; }, '每 1 点让每次获得的格挡 +1'],
    ['thorns', '荆棘', 'thorn', function (n) { return '每次被攻击时，对攻击者造成 ' + n + ' 点伤害，无视格挡'; }, '每次被攻击时，对攻击者造成等于荆棘的伤害，无视格挡'],
  ];
  const CLASS_RES = {
    brawler: ['combo', '连击', 'sword', '熊猫剑客每打出一张攻击牌先 +1，再结算伤害。整场战斗保留'],
    idol: ['fans', '粉丝', 'heart', '应援偶像每打出一张牌先 +1，再结算效果。整场战斗保留'],
    warlock: ['insight', '灵感', 'bulb', '摸鱼术士每打出一张技能牌或能力牌 +1。整场战斗保留'],
  };
  const BLOCK_TIP = '先抵消同样多的伤害。自己的回合开始时清零，奶龙守卫保留一半';
  // 会出现在说明文字里的词，以及它们的解释
  const KEYWORDS = [['格挡', BLOCK_TIP]]
    .concat(CLASS_IDS.filter(function (c) { return CLASS_RES[c]; }).map(function (c) { return [CLASS_RES[c][1], CLASS_RES[c][3]]; }))
    .concat(STATUS.map(function (s) { return [s[1], s[4]]; }))
    .concat([['消耗', '打出后，本场战斗不会再抽到']]);
  const KEYWORD_RE = new RegExp(KEYWORDS.map(function (k) { return k[0]; }).join('|'), 'g');
  function keywordRows(text) {
    return KEYWORDS.filter(function (k) { return String(text).indexOf(k[0]) >= 0; });
  }
  // 悬停、长按或键盘选中时弹出的说明，每行是 [标题, 文字]，没有标题的是闲话
  function tipAttr(rows) {
    return rows.length ? ' data-tip="' + esc(JSON.stringify(rows)) + '"' : '';
  }
  function unitTraits(u) { return [u.trait, u.trait2].filter(Boolean).map(function (k) { return TRAITS[k]; }); }
  function unitTipRows(u) {
    const rows = [];
    if (u.block > 0) rows.push(['格挡 ' + u.block, BLOCK_TIP]);
    const res = CLASS_RES[u.cls];
    if (res) rows.push([res[1] + ' ' + (u[res[0]] || 0), res[3]]);
    STATUS.forEach(function (s) { if (u[s[0]] > 0) rows.push([s[1] + ' ' + u[s[0]], s[3](u[s[0]])]); });
    unitTraits(u).forEach(function (t) { rows.push([t.name, t.desc(u, activePlayer(UI.run.battle))]); });
    const omen = !u.cls && OMENS[UI.run.battle.omen];
    if (omen) rows.push(['噩梦：' + omen.name, omenDesc(UI.run.battle.omen, u.blockMult)]);
    if (u.phase >= 2) rows.push(['狂暴', '生命掉到一半后进入，' + (u.phase2 && u.phase2.str ? '力量更高，' : '') + '还会用新招式']);
    return rows;
  }
  function statusTag(cls, name, ic, n) {
    return '<span class="cr-stat ' + cls + '">' + icon(ic) + '<i>' + name + '</i><b>' + n + '</b></span>';
  }
  function statusTags(u) {
    let html = '';
    const res = CLASS_RES[u.cls];
    if (res) html += statusTag(res[0], res[1], res[2], u[res[0]] || 0);
    STATUS.forEach(function (s) { if (u[s[0]] > 0) html += statusTag(s[0], s[1], s[2], u[s[0]]); });
    if (u.hp > 0) unitTraits(u).forEach(function (t) {
      const n = t.count(u, activePlayer(UI.run.battle));
      html += '<span class="cr-stat trait">' + icon(t === TRAITS.drip ? 'needle' : 'crown') + t.name + (n == null ? '' : '<b>' + n + '</b>') + '</span>';
    });
    if (!u.cls && u.hp > 0 && UI.run.battle.omen) html += '<span class="cr-stat omen">' + icon('moon') + OMENS[UI.run.battle.omen].name + '</span>';
    if (u.phase >= 2) html += '<span class="cr-stat phase">狂暴</span>';
    return '<span class="cr-tags">' + html + '</span>';
  }

  const INTENT_ICONS = { '⚔️': 'sword', '💥': 'sword', '🛡️': 'shield', '💪': 'up', '🌀': 'swirl', '💔': 'broken', '💚': 'heart', '😴': 'bed', '📣': 'horn', '💉': 'needle', '🃏': 'cards', '💫': 'spark' };
  // 把头顶图标写成整句，用在弹出说明里
  function intentPhrase(x) {
    const t = x.text.replace(' 全体', '').replace('×', ' × ');
    if (x.icon === '⚔️') return '造成 ' + t + ' 点伤害';
    if (x.icon === '💥') return '对所有人造成 ' + t + ' 点伤害';
    if (x.icon === '🛡️') return '获得 ' + t + ' 点格挡';
    if (x.icon === '💪') return '力量 ' + t;
    if (x.icon === '💚') return '回复 ' + t.slice(1) + ' 点生命';
    if (x.icon === '🌀' || x.icon === '💔') return '施加 ' + t.replace(/(\S+) (\d+)/, '$2 层$1');
    if (x.icon === '😴') return '睡觉，这回合不会攻击';
    if (x.icon === '📣') return '为下一回合的大招蓄力';
    if (x.icon === '💉') return '清掉自己的虚弱和易伤，打吊针的伤害 ' + t;
    if (x.icon === '🃏') return '往每人的抽牌堆塞 ' + t + ' 张打不出的' + CARDS.x_past.name;
    if (x.icon === '💫') return '发呆，什么都不做';
    return t;
  }
  function renderEnemy(B, e, fx) {
    const info = enemyIntentInfo(B, e);
    const alive = e.hp > 0;
    const pc = UI.pendingCard, p = activePlayer(B);
    const targetable = alive && pc && pc.kind === 'enemy';
    const hitDmg = fx && fx.hitsEnemy[e.id] ? fx.hitsEnemy[e.id] : 0;
    const intentText = info ? info.parts.map(intentPhrase).join('，') : '';
    const tips = !alive ? [] : (e.stun > 0 || !info ? [] : [['下一步：' + info.name, intentText]]).concat(unitTipRows(e), e.stun > 0 ? [] : keywordRows(intentText).filter(function (k) { return k[0] !== '格挡' && !(e[{ 虚弱: 'weak', 易伤: 'vulnerable', 力量: 'strength' }[k[0]]] > 0); }));
    let html = '<button type="button" class="cr-enemy' + (alive ? '' : ' dead') + (targetable ? ' targetable' : '') + (e.boss ? ' boss' : '') + (e.elite ? ' elite' : '') + (hitDmg ? ' cr-fx-hit' : '') + (fx && fx.enemyAttackers[e.id] ? ' cr-fx-enemy-attack' : '') + '" data-cr-action="enemy-target" data-id="' + e.id + '"' + tipAttr(tips) + (alive ? '' : ' disabled') + '>';
    html += '<span class="cr-intent-row">';
    if (alive && e.stun > 0) html += '<span class="cr-intent stun">' + icon('spark') + '<b>眩晕</b></span>';
    else if (alive && info) {
      const hitVuln = info.targetIds.map(function (id) { return B.players.find(function (x) { return x.id === id; }).vulnerable > 0; });
      html += '<span class="cr-intent' + (info.isAttack ? ' attack' : '') + '">';
      info.parts.forEach(function (x) {
        let t = x.text;
        // 目标身上有易伤时，直接显示放大后的伤害；两个目标受伤不同就按目标顺序分开写
        if (x.icon === '⚔️') t = t.replace(/^\d+/, function (n) {
          return hitVuln.map(function (v) { return v ? Math.floor(Number(n) * 1.5) : Number(n); }).filter(function (d, i, a) { return a.indexOf(d) === i; }).join('/') || n;
        });
        html += icon(INTENT_ICONS[x.icon] || 'spark') + '<b>' + esc(t.replace(/^(虚弱|易伤) /, '').replace(' 全体', '')) + '</b>';
      });
      if (B.players.length > 1 && (info.aoe || info.targetName)) html += '<i>' + (info.aoe ? '打全体' : '打' + esc(info.targetName)) + '</i>';
      html += '</span>';
    }
    html += '</span>';
    html += figure(stickerFor(e.emote) || e.emote, 'cr-enemy-art', '', (hitDmg ? '<span class="cr-float-dmg">-' + hitDmg + '</span>' : ''));
    html += '<span class="cr-plate"><span class="cr-unit-name">' + esc(e.name) + (e.boss ? '<em>首领</em>' : e.elite ? '<em>精英</em>' : '') + '</span>' + renderHpBar(e) + statusTags(e) + '</span>';
    if (targetable && p && p.hand[pc.index]) html += hitPreviewHtml(UI.run, p, p.hand[pc.index], e);
    html += '</button>';
    return html;
  }
  // 选中或拖动攻击牌时，在每个敌人身上标出这一下会打多少
  function hitPreviewHtml(run, p, inst, e) {
    const pre = cardPreview(run, p, inst, e);
    if (pre.dmg == null) return '';
    const cap = e.trait === 'limit' ? Math.max(0, e.need - e.tn) : Infinity;
    const lost = Math.min(e.hp, cap, Math.max(0, pre.dmg * pre.hits - e.block));
    return '<span class="cr-hit-preview' + (lost >= e.hp ? ' kill' : '') + '">' + pre.dmg + (pre.hits !== 1 ? '×' + pre.hits : '') + ' 伤害' + (lost >= e.hp ? '，击倒' : e.block > 0 || lost === cap ? '，扣 ' + lost : '') + '</span>';
  }

  function renderUnit(B, u, active, fx) {
    const cls = classOf(u.cls);
    const hit = fx && fx.hitsPlayer[u.id] ? fx.hitsPlayer[u.id] : 0;
    const act = fx ? fx.playerAttackers[u.id] : null;
    const canTarget = !u.down && UI.pendingCard && UI.pendingCard.kind === 'ally';
    let html = '<div class="cr-party-chip ' + (active ? 'cr-active-wrap' : 'cr-mate') + (u.down ? ' down' : '') + (canTarget ? ' targetable' : '') + (hit ? ' cr-fx-hit' : '') + (act === 'attack' ? ' cr-fx-player-attack' : act ? ' cr-fx-cast' : '') + '" data-id="' + u.id + '"' + (u.down ? '' : tipAttr(unitTipRows(u))) + (canTarget ? ' data-cr-action="ally-target" role="button" tabindex="0"' : '') + '>';
    html += heroFigure(u.cls, skinIdx(B.players, B.players.indexOf(u)), u.name + '，' + cls.name, hit ? '<span class="cr-float-dmg">-' + hit + '</span>' : '');
    html += '<div class="cr-plate"><span class="cr-unit-name">' + esc(u.name) + (u.down ? '<em>倒地</em>' : u.auto ? '<em>托管</em>' : '') + '</span>' + renderHpBar(u) + statusTags(u) + '</div>';
    return html + '</div>';
  }

  function renderPileBtn(kind, label, n) {
    return '<button type="button" class="cr-pile cr-pile-' + kind + '" data-cr-action="open-pile" data-pile="' + kind + '" aria-label="查看' + label + '，' + n + ' 张"><b>' + n + '</b><span>' + label + '</span></button>';
  }
  function renderBattle(run) {
    const B = run.battle;
    if (!B) return '';
    const p = activePlayer(B);
    if (UI.pendingCard && (!p || p.auto || !p.hand[UI.pendingCard.index])) UI.pendingCard = null;
    const pc = UI.pendingCard;
    const fx = UI.fx && !UI.fx._used ? UI.fx : null;
    if (fx) fx._used = true;
    let hint = '';
    if (pc && p) hint = pc.kind === 'enemy' ? (pc.auto != null ? '点对手，或再点一次打出' : '点一下要打的对手') : pc.kind === 'ally' ? (pc.auto != null ? '再点一次打出' : '点一下要帮的队友') : '再点一次打出';
    else if (p && p.auto) hint = p.name + '正在托管出牌';
    else if (p && run.battleCount <= 1 && B.round === 1) hint = '攻击牌拖到对手身上，其他牌往上拖';
    else if (p && run.battleCount <= 1 && B.round === 2) hint = (canHover() ? '指着' : '按住') + '牌或对手，能看每个状态的意思';
    let html = '<div class="cr-battle"><div class="cr-arena' + (fx && fx.anyEnemyAttack ? ' cr-fx-shake' : '') + '">';

    html += '<div class="cr-chat">';
    (B.log || []).filter(function (l) { return l.indexOf('——') !== 0; }).slice(-3).forEach(function (l) { html += '<span>' + esc(l) + '</span>'; });
    html += '</div>';
    html += '<div class="cr-tools"><button type="button" class="cr-tab dark' + (UI.logOpen ? ' active' : '') + '" data-cr-action="toggle-log" aria-expanded="' + !!UI.logOpen + '">' + icon('log') + '记录</button>';
    if (p) html += '<button type="button" class="cr-tab dark' + (p.auto ? ' active' : '') + '" data-cr-action="toggle-auto-active">' + (p.auto ? '自己来打' : '托管') + '</button>';
    if (hint) html += '<span class="cr-hint' + (pc ? ' ask' : '') + '">' + esc(hint) + '</span>';
    html += '</div>';
    if (UI.logOpen) {
      html += '<div class="cr-battle-log" id="cr-battle-log">' + (B.log || []).slice(-60).map(function (l) { return '<div' + (l.indexOf('——') === 0 ? ' class="turn"' : '') + '>' + esc(l.replace(/——/g, '').trim()) + '</div>'; }).join('') + '</div>';
    }

    const mates = B.players.filter(function (u) { return u !== p; });
    html += '<div class="cr-arena-left' + (mates.length ? ' has-mates' : '') + '">';
    if (mates.length) html += '<div class="cr-mates">' + mates.map(function (u) { return renderUnit(B, u, false, fx); }).join('') + '</div>';
    if (p) html += renderUnit(B, p, true, fx);
    html += '</div>';
    html += '<div class="cr-enemies n' + B.enemies.length + '">' + B.enemies.map(function (e) { return renderEnemy(B, e, fx); }).join('') + '</div>';
    html += '</div>'; // arena

    const maxEnergy = 3 + (hasRelic(run, 'r_bottle') ? 1 : 0);
    const canPlay = !!p && p.hand.some(function (inst) { return cardCost(run, p, inst) <= p.energy; });
    html += '<div class="cr-hand-wrap">';
    html += '<div class="cr-hand-left">';
    if (p) html += '<span class="cr-energy" role="img" aria-label="剩余能量 ' + p.energy + '，每回合 ' + maxEnergy + '">' + icon('star') + '<b>' + p.energy + '<i>/' + maxEnergy + '</i></b></span>' + renderPileBtn('draw', '抽牌堆', p.drawPile.length);
    html += '</div>';

    html += '<div class="cr-hand-center">';
    html += '<div class="cr-hand">';
    if (p) {
      if (!p.hand.length) html += '<div class="cr-hand-empty">手牌打完了</div>';
      p.hand.forEach(function (inst, i) {
        const cost = cardCost(run, p, inst);
        html += renderCard(inst.id, inst.upgraded, {
          tag: 'button', cost: cost, playable: p.energy >= cost && !p.auto, selected: !!pc && pc.index === i, disabled: p.auto,
          actionAttrs: 'data-cr-index="' + i + '"', extraClass: 'cr-hand-card', descHtml: handDesc(run, p, inst),
        });
      });
    }
    html += '</div></div>';

    html += '<div class="cr-hand-right">';
    if (p) {
      html += '<button type="button" class="cr-btn cr-endturn' + (!canPlay && !p.auto ? ' primary ready' : '') + '" data-cr-action="end-turn">结束回合</button>';
      html += '<div class="cr-piles">' + renderPileBtn('discard', '弃牌堆', p.discardPile.length) + (p.exhaustPile.length ? renderPileBtn('exhaust', '已消耗', p.exhaustPile.length) : '') + '</div>';
    }
    html += '</div></div></div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 奖励
  // ---------------------------------------------------------------------------
  function eligibleNames(run, cardId) {
    return eligibleOwnersForCard(run, cardId).map(function (id) { return playerLabel(run, id); }).join('、');
  }

  // 多人选牌时显示每个人选到哪一步
  function renderPickOrder(run) {
    const R = run.reward;
    return '<ol class="cr-pick-order">' + R.picks.map(function (k, i) {
      const p = run.players[i], now = !R.cardPicked && i === R.turn;
      const st = k.done ? (k.card ? cardInstName({ id: k.card.cardId, upgraded: k.card.upgraded }) : '没拿') : now ? '正在选' : '等待';
      return '<li class="' + (now ? 'now' : k.done ? 'done' : '') + '"' + (now ? ' aria-current="step"' : '') + '><b>' + esc(p.name) + '</b><span>' + esc(st) + '</span></li>';
    }).join('') + '</ol>';
  }

  function slipTile(id, action, text, ribbon, price, off, on) {
    return '<button type="button" class="cr-relic cr-slip' + (on ? ' selected' : '') + '" data-cr-action="' + action + '"' + (off ? ' disabled' : '') + tipAttr([[SLIP_BY[id].name, '三张单子集齐，打完第三幕就能去找露蒂丝']]) + '><span class="cr-relic-img">' + icon(SLIP_ICONS[id]) + '</span><span class="cr-relic-body"><b>' + SLIP_BY[id].name + '</b><span>' + text + '</span></span>' + (price ? '<span class="cr-price">' + icon('coin') + price + '</span>' : '<span class="cr-price sold">' + ribbon + '</span>') + '</button>';
  }
  function renderReward(run) {
    const R = run.reward;
    if (!R) return '';
    const relics = R.relicOptions || [];
    const many = R.picks.length > 1;
    let html = '<div class="cr-reward' + (many ? ' many' : '') + '">';
    html += '<div class="cr-stage-head"><h2 class="cr-title gold">' + (R.boss ? '首领击破' : R.elite ? '精英击破' : '战斗胜利') + '</h2><p>得到 ' + coins(R.gold) + (R.cardPicked ? '' : '<span>' + (many ? '每人挑一张牌，轮到' + esc(playerLabel(run, R.picks[R.turn].ownerId)) : '再挑一张牌带走') + '</span>') + '</p></div>';
    if (many) html += renderPickOrder(run);
    const slip = R.slip || (R.elite && !R.relicTaken && slipOpen(run, 'record'));
    if (relics.length || slip) {
      html += '<div class="cr-relic-choices">';
      relics.forEach(function (id, i) {
        const taken = R.relicTaken && R.pickedRelicIndex === i;
        html += renderRelicTile(id, { tag: 'button', action: 'reward-relic', actionAttrs: 'data-index="' + i + '"', selected: taken, disabled: R.relicTaken && !taken, ribbon: taken ? '已收下' : R.relicTaken ? '' : relics.length > 1 || slip ? '选一件' : '点一下收下' });
      });
      if (slip) html += slipTile('record', 'reward-slip', relics.length ? '拿它就不要遗物。去咕咕诊所要用' : '去咕咕诊所要用', R.slip ? '已收下' : '选一件', null, false, R.slip);
      html += '</div>';
    }
    if (!R.cardPicked) {
      html += '<div class="cr-card-choices">';
      R.cardOptions.forEach(function (opt, i) {
        html += '<div class="cr-offer">' + renderCard(opt.cardId, opt.upgraded, {
          tag: 'button', action: 'reward-card', actionAttrs: 'data-index="' + i + '"', selected: UI.rewardPick === i, pressed: UI.rewardPick === i,
        }) + '</div>';
      });
      html += '</div>';
    } else {
      const got = R.picks.filter(function (k) { return k.card; });
      if (got.length) html += '<div class="cr-card-choices">' + got.map(function (k) {
        return '<div class="cr-offer">' + renderCard(k.card.cardId, k.card.upgraded, { selected: !many }) + '</div>';
      }).join('') + '</div>';
    }
    html += '<div class="cr-actions">';
    if (!R.cardPicked) {
      const opt = UI.rewardPick != null ? R.cardOptions[UI.rewardPick] : null;
      html += '<button type="button" class="cr-btn" data-cr-action="reward-skip">都不要，换 ' + icon('coin') + ' 10</button>';
      html += '<button type="button" class="cr-btn primary" data-cr-action="reward-take"' + (opt ? '' : ' disabled') + '>' + (opt ? '收下' + esc(cardInstName({ id: opt.cardId, upgraded: opt.upgraded })) : '先点一张牌') + '</button>';
    } else {
      const ok = !relics.length || R.relicTaken;
      const mine = R.picks[0].card;
      const skips = R.picks.filter(function (k) { return !k.card; }).length;
      const got = many ? (skips ? skips + ' 人没拿牌，换了 ' + skips * 10 + ' 金币' : '每人都拿到了一张牌') : mine ? '得到了' + cardInstName({ id: mine.cardId, upgraded: mine.upgraded }) : '没有拿牌，换了 10 金币';
      html += '<span class="cr-note">' + esc(got) + (ok ? '' : '，还有遗物没拿') + '</span>';
      html += '<button type="button" class="cr-btn primary" data-cr-action="reward-continue"' + (ok ? '' : ' disabled') + '>' + (R.boss ? (run.act < LAST_ACT ? '进入下一幕' : allSlips(run) ? '去咕咕诊所' : '完成远征') : '继续远征') + '</button>';
    }
    return html + '</div></div>';
  }

  // ---------------------------------------------------------------------------
  // 结算画面（排行榜结算弹窗之外的页内兜底）
  // ---------------------------------------------------------------------------
  function renderResult(run) {
    const R = run.result;
    if (!R) return '';
    // 第一次出现时逐行亮出来，之后重绘不再重播
    let step = 0;
    const list = function (title, lines) {
      if (!lines.length) return '';
      return '<section><h3>' + title + '</h3><ul>' + lines.map(function (l) {
        return '<li style="--i:' + (step++) + '"><b>' + esc(l.name) + '</b><span>' + esc(l.note) + '</span><em>+' + l.pts + '</em></li>';
      }).join('') + '</ul></section>';
    };
    const sheet = R.sheet;
    let html = '<div class="cr-result' + (UI.shownResultFor === run ? '' : ' fresh') + '">';
    html += '<div class="cr-stage-head"><h2 class="cr-title' + (R.victory ? ' gold' : '') + '">' + (R.victory ? '远征成功' : '远征结束') + '</h2><p>' + (R.victory ? R.diffName + ' 三幕通关' + (R.clinic === 'won' ? '，还打赢了露蒂丝' : R.clinic === 'lost' ? '，倒在了咕咕诊所' : '') : '止步' + esc(R.actName)) + '</p></div>';
    html += '<div class="cr-result-body"><div class="cr-result-figs n' + R.players + '">' + R.classes.map(function (c, i) { return figure(standeeFor(c, skinIdx(R.classes, i)), '', R.names[i]); }).join('') + '</div>';
    html += '<div class="cr-panel cr-score-sheet"><div class="cr-score-cols">' + list('远征', sheet.lines.filter(function (l) { return !l.bonus; })) + list('成就', sheet.lines.filter(function (l) { return l.bonus; })) + '</div>';
    html += '<div class="cr-result-score" style="--i:' + (step + 1) + '"><span>' + sheet.sum + ' 分<small>' + esc(R.diffName) + ' ×' + sheet.factor + '</small></span><b>' + R.score + '</b></div>';
    html += '</div></div>';
    html += '<div class="cr-actions"><button type="button" class="cr-btn" data-cr-action="back-lobby">再来一局</button>' + (R.score > 0 ? '<button type="button" class="cr-btn primary" data-cr-action="submit-score">提交上榜</button>' : '') + '</div></div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 奇遇事件
  // ---------------------------------------------------------------------------
  function renderEvent(run) {
    const st = run.event;
    const ev = st && EVENT_MAP[st.id];
    if (!ev) return '';
    const sticker = stickerFor(ev.emote);
    let html = '<div class="cr-event' + (st.done && st.upgraded && st.upgraded.length ? ' wide' : '') + '">';
    html += sticker ? figure(sticker, 'cr-event-fig', '') : '<div class="cr-photo">' + imgEmote(ev.emote, '', '') + '</div>';
    html += '<div class="cr-panel"><h2>' + esc(ev.name) + '</h2>';
    if (!st.done) {
      html += '<p>' + esc(ev.text) + '</p><div class="cr-event-options">';
      ev.options.forEach(function (opt, i) {
        const noGold = opt.needGold && run.gold < opt.needGold;
        html += '<button type="button" class="cr-option" data-cr-action="event-option" data-index="' + i + '"' + (noGold ? ' disabled' : '') + '><b>' + esc(opt.label) + '</b><span>' + esc((opt.hint || '') + (noGold ? '。金币不够' : '')) + '</span></button>';
      });
      html += '</div>';
    } else {
      html += '<p>' + esc(st.result || '') + '</p>';
      if (st.upgraded && st.upgraded.length) html += '<div class="cr-event-ups">' + st.upgraded.map(function (id) { return '<div>' + renderUpgradePair(id, true) + '</div>'; }).join('') + '</div>';
      html += '<div class="cr-actions"><button type="button" class="cr-btn primary" data-cr-action="event-continue">继续远征</button></div>';
    }
    return html + '</div></div>';
  }

  // ---------------------------------------------------------------------------
  // 商店
  // ---------------------------------------------------------------------------
  function renderShop(run) {
    const S = run.shop;
    if (!S) return '';
    const remCost = shopRemoveCost(run);
    if (UI.removeOpen) {
      let h = '<div class="cr-picker"><div class="cr-stage-head"><h2 class="cr-title">移除哪张牌</h2><p>花 ' + coins(remCost) + '，这张牌会永久离开牌组</p></div>';
      h += renderDeckPicker(run, 'remove', 'shop-remove-pick');
      return h + '<div class="cr-actions"><button type="button" class="cr-btn" data-cr-action="shop-remove-cancel">不移除，返回</button></div></div>';
    }
    const tonyLines = [
      '欢迎光临残Tony的披萨盘小店！新手礼包？下次一定发。',
      '白射手是PSP的IT达人，修电脑找他，买卡包找我。',
      '你试个锤子？不买也来看看嘛，又不要钱。',
      '不许略残Tony！今天的披萨盘擦得可亮了。',
      'Kimo熊好有面子，今天多送你一句吉祥话。',
      '山猪王来了也得先付钱，本店概不赊账。',
      '别掐输氧管，残Tony还要继续营业呢。',
    ];
    const tonyLine = tonyLines[(run.bossesWon + run.act + run.step + run.seed) % tonyLines.length];
    let html = '<div class="cr-shop">';
    html += '<div class="cr-shop-npc"><p class="cr-say">' + esc(tonyLine) + '</p>' + figure('card-rogue/sticker/tony.webp', 'cr-shop-fig', '残Tony') + '</div>';
    html += '<div class="cr-shop-main"><div class="cr-shop-cards">';
    S.cards.forEach(function (it, i) {
      html += '<div class="cr-offer">' + renderCard(it.cardId, it.upgraded, {
        tag: 'button', action: 'shop-card', actionAttrs: 'data-index="' + i + '"', disabled: it.sold,
        price: it.sold ? null : it.price, ribbon: it.sold ? '已买下' : '', extraClass: !it.sold && run.gold < it.price ? 'poor' : '',
      }) + (run.players.length > 1 ? '<span>' + esc(it.sold && it.ownerId ? playerLabel(run, it.ownerId) + '拿走了' : eligibleNames(run, it.cardId) + '可用') + '</span>' : '') + '</div>';
    });
    html += '</div><div class="cr-shop-row">';
    S.relics.forEach(function (it, i) {
      const owned = run.relics.indexOf(it.id) >= 0;
      html += renderRelicTile(it.id, { tag: 'button', action: 'shop-relic', actionAttrs: 'data-index="' + i + '"', price: it.price, disabled: it.sold || owned, ribbon: it.sold || owned ? '已买下' : '' });
    });
    html += '<button type="button" class="cr-relic cr-remove" data-cr-action="shop-remove-open"' + (S.removed || run.gold < remCost ? ' disabled' : '') + '><span class="cr-relic-img">' + icon('cards') + '</span><span class="cr-relic-body"><b>' + (S.removed ? '已移除' + esc(S.removedName || '') : '移除一张牌') + '</b><span>' + (S.removed ? '每次进店只能移除一张' : '让牌组更精简，牌组至少留 5 张') + '</span></span>' + (S.removed ? '' : '<span class="cr-price">' + icon('coin') + remCost + '</span>') + '</button>';
    if (S.slip || slipOpen(run, 'bill')) html += slipTile('bill', 'shop-slip', '去咕咕诊所要用', '已买下', S.slip ? null : BILL_PRICE, S.slip || run.gold < BILL_PRICE, S.slip);
    html += '</div><div class="cr-actions"><button type="button" class="cr-btn primary" data-cr-action="shop-leave">离开商店</button></div></div></div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 休整点
  // ---------------------------------------------------------------------------
  function renderRest(run) {
    const info = run.restInfo;
    const party = '<div class="cr-rest-figs">' + run.players.map(function (p, i) { return figure(standeeFor(p.cls, skinIdx(run.players, i)), p.hp <= 0 ? 'down' : '', p.name); }).join('') + '</div>';
    if (info && info.done) {
      const up = UI.lastUpgrade && UI.lastUpgrade.run === run && UI.lastUpgrade.step === run.step ? UI.lastUpgrade : null;
      return '<div class="cr-rest"><div class="cr-stage-head"><h2 class="cr-title light">' + (up ? esc(CARDS[up.id].name) + '强化成功' : '休整完成') + '</h2>' + (up ? '' : '<p>' + esc(info.result || '') + '</p>') + '</div>'
        + (up ? '<div class="cr-up-pane solo">' + renderUpgradePair(up.id, true) + '</div>' : party)
        + '<div class="cr-actions"><button type="button" class="cr-btn primary" data-cr-action="rest-continue">继续远征</button></div></div>';
    }
    if (UI.upgradeOpen) {
      const sel = pickedUpgrade(run);
      let html = '<div class="cr-upgrade"><div class="cr-up-list"><h2 class="cr-title light">挑一张牌强化</h2>' + renderDeckPicker(run, 'upgrade', 'rest-upgrade-pick') + '</div>';
      html += '<div class="cr-up-pane">' + (sel ? renderUpgradePair(sel.inst.id) : '');
      html += '<div class="cr-actions"><button type="button" class="cr-btn" data-cr-action="rest-upgrade-cancel">不强化，返回</button><button type="button" class="cr-btn primary" data-cr-action="rest-upgrade-confirm"' + (sel ? '' : ' disabled') + '>强化这张</button></div></div></div>';
      return html;
    }
    const canUp = run.players.some(function (p) { return p.deck.some(canUpgrade); });
    const opt = function (action, ic, name, desc, off) { return '<button type="button" class="cr-choice cr-choice-rest" data-cr-action="' + action + '"' + (off ? ' disabled' : '') + '><span class="cr-choice-icon">' + icon(ic) + '</span><b>' + name + '</b><span>' + desc + '</span></button>'; };
    return '<div class="cr-rest"><div class="cr-stage-head"><h2 class="cr-title light">休整点</h2><p>' + (slipOpen(run, 'ticket') ? '四' : '三') + '件事里选一件</p></div>' + party
      + '<div class="cr-choices">' + opt('rest-heal', 'bed', '好好休息', '全队回复 30% 最大生命' + (hasRelic(run, 'r_cup') ? '，再加 12 点' : ''))
      + opt('rest-train', 'heart', '体能特训', '全队最大生命 +6，并回复 6 点生命')
      + opt('rest-upgrade-open', 'up', '强化一张牌', canUp ? '先看强化前后，再决定' : '所有牌都强化过了', !canUp)
      + (slipOpen(run, 'ticket') ? opt('rest-slip', 'ticket', '挂个号', '拿到挂号单，去咕咕诊所要用') : '') + '</div></div>';
  }

  // 选牌：休整强化 / 商店移除
  function renderDeckPicker(run, mode, action) {
    const sel = mode === 'upgrade' ? pickedUpgrade(run) : null;
    let html = '<div class="cr-deck-picker">';
    run.players.forEach(function (p) {
      const cards = p.deck.filter(function (c) { return mode !== 'upgrade' || canUpgrade(c); }).sort(function (a, b) { return a.uid - b.uid; });
      if (!cards.length) return;
      if (run.players.length > 1) html += '<h3>' + esc(p.name) + '</h3>';
      html += '<div class="cr-deck-cards">';
      cards.forEach(function (inst) {
        const on = !!sel && sel.inst === inst;
        html += renderCard(inst.id, inst.upgraded, { tag: 'button', action: action, actionAttrs: 'data-owner="' + p.id + '" data-uid="' + inst.uid + '"', mini: mode === 'upgrade', selected: on, pressed: mode === 'upgrade' ? on : null });
      });
      html += '</div>';
    });
    return html + '</div>';
  }

  // ---------------------------------------------------------------------------
  // 浮层：牌组 / 牌堆 / 遗物 / 归属选择
  // ---------------------------------------------------------------------------
  function overlayHtml(title, tools, body) {
    return '<div class="cr-overlay" data-cr-action="close-overlay-bg"><div class="cr-overlay-panel" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="cr-overlay-head"><h2>' + esc(title) + '</h2>' + (tools || '') + '<span class="cr-spacer"></span><button type="button" class="cr-btn small" data-cr-action="close-overlay">关闭</button></div>' + body + '</div></div>';
  }
  function renderOverlay() {
    const run = UI.run;
    if (!run) return '';
    if (UI.overlay === 'relics') {
      return overlayHtml('遗物 ' + run.relics.length + ' 件', '<span class="cr-sec-hint">全队共享</span>', '<div class="cr-relic-grid">' + run.relics.map(function (id) { return renderRelicTile(id, {}); }).join('') + '</div>');
    }
    if (UI.overlay.indexOf('pile-') === 0) {
      const bp = run.stage === 'battle' && run.battle ? activePlayer(run.battle) : null;
      if (!bp) return '';
      const kind = UI.overlay.slice(5);
      const pile = (kind === 'draw' ? bp.drawPile : kind === 'discard' ? bp.discardPile : bp.exhaustPile).slice();
      // 抽牌堆按牌名归类，不透露抽牌顺序
      pile.sort(function (a, b) { return CARD_IDS.indexOf(a.id) - CARD_IDS.indexOf(b.id) || a.uid - b.uid; });
      return overlayHtml((kind === 'draw' ? '抽牌堆 ' : kind === 'discard' ? '弃牌堆 ' : '已消耗 ') + pile.length + ' 张', kind === 'draw' ? '<span class="cr-sec-hint">按牌名排列，不是抽牌顺序</span>' : '',
        '<div class="cr-deck-cards overlay">' + (pile.length ? pile.map(function (inst) { return renderCard(inst.id, inst.upgraded, {}); }).join('') : '<p>这里还没有牌。</p>') + '</div>');
    }
    if (UI.overlay === 'deck') {
      const owner = run.players.find(function (p) { return p.id === UI.deckOwner; }) || run.players[0];
      UI.deckOwner = owner.id;
      let tools = '';
      if (run.players.length > 1) run.players.forEach(function (p) { tools += '<button type="button" class="cr-tab' + (p.id === owner.id ? ' active' : '') + '" data-cr-action="deck-owner" data-id="' + p.id + '">' + esc(p.name) + '</button>'; });
      tools += '<button type="button" class="cr-tab' + (UI.deckUpgraded ? ' active' : '') + '" data-cr-action="toggle-deck-upgraded" aria-pressed="' + UI.deckUpgraded + '">看强化后</button>';
      let body = '<div class="cr-deck-cards overlay">';
      owner.deck.slice().sort(function (a, b) { return a.uid - b.uid; }).forEach(function (inst) {
        const preview = UI.deckUpgraded && canUpgrade(inst);
        body += renderCard(inst.id, inst.upgraded || preview, { mark: preview });
      });
      body += '</div><dl class="cr-glossary">' + KEYWORDS.map(function (k) { return '<div><dt>' + k[0] + '</dt><dd>' + k[1] + '</dd></div>'; }).join('') + '</dl>';
      return overlayHtml((run.players.length > 1 ? owner.name + '的牌组 ' : '牌组 ') + owner.deck.length + ' 张', tools, body);
    }
    return '';
  }

  // 当前选中要强化的牌；还没点过就先选中第一张能强化的
  function pickedUpgrade(run) {
    if (run.stage !== 'rest' || (run.restInfo && run.restInfo.done)) return null;
    const pick0 = UI.upgradePick;
    const owner = pick0 && run.players.find(function (p) { return p.id === pick0.owner; });
    const inst = owner && owner.deck.find(function (c) { return c.uid === pick0.uid; });
    if (inst && canUpgrade(inst)) return { owner: owner, inst: inst };
    for (let i = 0; i < run.players.length; i++) {
      const c = run.players[i].deck.filter(canUpgrade).sort(function (a, b) { return a.uid - b.uid; })[0];
      if (c) return { owner: run.players[i], inst: c };
    }
    return null;
  }

  function renderOwnerPick() {
    const op = UI.ownerPick;
    if (!op) return '';
    const run = UI.run;
    let html = '<div class="cr-overlay"><div class="cr-overlay-panel small" role="dialog" aria-modal="true"><div class="cr-overlay-head"><h2>' + esc(op.title || '交给谁') + '</h2></div><div class="cr-owner-list">';
    op.eligible.forEach(function (pid) {
      const p = run.players.find(function (x) { return x.id === pid; });
      if (!p) return;
      html += '<button type="button" class="cr-owner-btn" data-cr-action="owner-pick" data-id="' + p.id + '">' + figure(standeeFor(p.cls, skinIdx(run.players, run.players.indexOf(p))), '', '') + '<b>' + esc(p.name) + '</b><span>牌组 ' + p.deck.length + ' 张</span></button>';
    });
    return html + '</div><div class="cr-actions"><button type="button" class="cr-btn" data-cr-action="owner-cancel">取消</button></div></div></div>';
  }

  // ---------------------------------------------------------------------------
  // 事件处理
  // ---------------------------------------------------------------------------
  function playPending(targetId) {
    const run = UI.run, pc = UI.pendingCard, h = pc && readHandCard(pc.index);
    if (!h) return;
    const before = run.battle.log ? run.battle.log.length : 0;
    const res = pc.kind === 'none' ? playCard(run, pc.index) : playCard(run, pc.index, targetId);
    if (!res.ok) { UI.pendingCard = null; uiToast(res.error || '无法打出'); return; }
    afterPlay(h.inst.id, before);
  }
  function onRootClick(e) {
    if (uiIsBrowser()) crSfx.unlock();
    const handCard = e.target && e.target.closest ? e.target.closest('.cr-hand-card[data-cr-index]') : null;
    if (handCard && !handCard.closest('[data-cr-action]')) {
      // 点一下选中，再点一次（或点目标）打出；刚拖完的那次点击不算
      if (handCard.disabled || Date.now() - (UI.dragEndedAt || 0) < 120) return;
      const idx = Number(handCard.getAttribute('data-cr-index'));
      const h = readHandCard(idx);
      if (!h || h.p.auto) return;
      if (h.p.energy < h.cost) { UI.pendingCard = null; crSfxPlay('noEnergy'); uiToast('能量不够，这张牌要 ' + h.cost + ' 点'); return; }
      const pc = UI.pendingCard;
      if (!pc || pc.index !== idx) {
        const req = targetRequirement(h.run, idx);
        UI.pendingCard = { index: idx, kind: req.kind, auto: req.auto };
        crSfxPlay('select');
      } else if (pc.kind === 'none' || pc.auto != null) {
        playPending(pc.auto);
        return;
      } else UI.pendingCard = null;
      renderCurrent();
      return;
    }
    const el = e.target && e.target.closest ? e.target.closest('[data-cr-action]') : null;
    if (!el) return;
    const action = el.getAttribute('data-cr-action');
    if (action !== 'end-turn' && action !== 'play-card') crSfxPlay('click');
    const dataset = el.dataset || {};
    const room = UI.room;
    const run = UI.run;
    const viewer = room ? room.viewerId : 1;

    // ---- 浮层背景点击关闭 ----
    if (action === 'close-overlay-bg') {
      if (e.target !== el) return;
      UI.overlay = null;
      renderCurrent();
      return;
    }

    // ---- 大厅操作 ----
    if (action === 'new-code') {
      if (!roomIsHost(room, viewer)) { uiToast('只有房主可以更换房间号'); return; }
      room.code = randomRoomCode();
      renderCurrent();
      return;
    }
    if (action === 'add-player') {
      const r = roomAddPlayer(room, viewer, {});
      if (!r.ok) { uiToast(r.error || '无法添加玩家'); return; }
      renderCurrent();
      return;
    }
    if (action === 'cycle-class') {
      const r = roomCycleClass(room, viewer, Number(dataset.id), Number(dataset.dir) || 1);
      if (!r.ok) { uiToast(r.error || '无法更换职业'); return; }
      renderCurrent();
      return;
    }
    if (action === 'toggle-auto') {
      const seat = roomSeat(room, Number(dataset.id));
      if (!seat) return;
      const r = roomSetAuto(room, viewer, seat.id, !seat.auto);
      if (!r.ok) { uiToast(r.error || '无法设置托管'); return; }
      renderCurrent();
      return;
    }
    if (action === 'transfer-host') {
      const sid = Number(dataset.id);
      const r = roomTransferHost(room, viewer, sid);
      if (!r.ok) { uiToast(r.error || '无法移交房主'); return; }
      room.viewerId = sid;
      renderCurrent();
      return;
    }
    if (action === 'kick') {
      const r = roomKick(room, viewer, Number(dataset.id));
      if (!r.ok) { uiToast(r.error || '无法踢出玩家'); return; }
      renderCurrent();
      return;
    }
    if (action === 'leave') {
      const sid = Number(dataset.id);
      const r = roomLeave(room, viewer, sid);
      if (!r.ok) { uiToast(r.error || '无法离开'); return; }
      if (viewer === sid) room.viewerId = room.hostId;
      renderCurrent();
      return;
    }
    if (action === 'switch-viewer') {
      const sid = Number(dataset.id);
      if (roomSeat(room, sid)) { room.viewerId = sid; renderCurrent(); }
      return;
    }
    if (action === 'set-diff') {
      const r = roomSetDifficulty(room, viewer, dataset.diff);
      if (!r.ok) { uiToast(r.error || '无法调整难度'); return; }
      renderCurrent();
      return;
    }
    if (action === 'start-run') {
      const r = roomStart(room, viewer);
      if (!r.ok) { uiToast(r.error || '无法开始远征'); return; }
      UI.run = createRun({ difficulty: r.config.difficulty, players: r.config.players, hostId: room.hostId });
      UI.pendingCard = null; UI.ownerPick = null; UI.overlay = null;
      UI.removeOpen = false; UI.upgradeOpen = false; UI.upgradePick = null; UI.shownResultFor = null;
      renderCurrent();
      return;
    }

    if (!run || !room || room.stage === 'lobby') return;

    // ---- 浮层 / 通用 ----
    if (action === 'open-deck') {
      UI.overlay = 'deck'; UI.deckOwner = run.players[0] ? run.players[0].id : 1;
      renderCurrent(); return;
    }
    if (action === 'open-relics') { UI.overlay = 'relics'; renderCurrent(); return; }
    if (action === 'open-pile') { UI.overlay = 'pile-' + dataset.pile; renderCurrent(); return; }
    if (action === 'toggle-deck-upgraded') { UI.deckUpgraded = !UI.deckUpgraded; renderCurrent(); return; }
    if (action === 'toggle-log') { UI.logOpen = !UI.logOpen; renderCurrent(); return; }
    if (action === 'close-overlay') { UI.overlay = null; renderCurrent(); return; }
    if (action === 'deck-owner') { UI.deckOwner = Number(dataset.id); renderCurrent(); return; }
    if (action === 'back-lobby') { backToLobby(); return; }
    if (action === 'submit-score') { openSubmitScore(run); return; }

    // ---- 归属选择弹窗 ----
    if (action === 'owner-cancel') { UI.ownerPick = null; renderCurrent(); return; }
    if (action === 'owner-pick') {
      const op = UI.ownerPick;
      if (!op) return;
      const pid = Number(dataset.id);
      UI.ownerPick = null;
      let r;
      if (op.kind === 'shop-card') r = shopBuyCard(run, op.index, pid);
      if (r && !r.ok) { uiToast(r.error || '操作失败'); return; }
      renderCurrent();
      return;
    }

    // ---- 地图 ----
    if (action === 'choose-node') {
      const r = chooseNode(run, Number(dataset.index));
      if (!r.ok) { uiToast(r.error || '无法前往'); return; }
      UI.pendingCard = null; UI.removeOpen = false; UI.upgradeOpen = false; UI.upgradePick = null; UI.overlay = null;
      renderCurrent();
      return;
    }

    // ---- 战斗 ----
    if (action === 'play-card') {
      // 兼容旧入口：出牌只能通过拖拽完成
      uiToast('请拖动卡牌打出：攻击牌拖到敌人身上，其他牌向上拖出牌区');
      return;
    }
    if (action === 'enemy-target' || action === 'ally-target') {
      const kind = action === 'enemy-target' ? 'enemy' : 'ally';
      if (UI.pendingCard && UI.pendingCard.kind === kind && run.stage === 'battle') playPending(Number(dataset.id));
      return;
    }
    if (action === 'cancel-target') { UI.pendingCard = null; renderCurrent(); return; }
    if (action === 'end-turn') {
      if (run.stage !== 'battle') return;
      UI.pendingCard = null;
      const beforeLogLen = run.battle && run.battle.log ? run.battle.log.length : 0;
      crSfxPlay('turn');
      const res = endTurn(run);
      if (!res.ok) { uiToast(res.error || '无法结束回合'); return; }
      const fx = applyFxFromLog(beforeLogLen);
      if (fx && fx.anyEnemyAttack) crSfxPlay('hit');
      renderCurrent();
      return;
    }
    if (action === 'toggle-auto-active') {
      if (run.stage !== 'battle' || !run.battle) return;
      const p = activePlayer(run.battle);
      if (!p) return;
      const rp = run.players[p.idx];
      if (rp) rp.auto = !rp.auto;
      p.auto = !p.auto;
      run.battle.players[p.idx].auto = p.auto;
      UI.pendingCard = null;
      renderCurrent();
      return;
    }

    if (action === 'slips') { const s = document.querySelector('.cr-slips'); if (s) showTip(s); return; } // 手机上点一下也能看说明

    // ---- 奖励 ----
    if (action === 'reward-card') { UI.rewardPick = Number(dataset.index); renderCurrent(); return; }
    if (action === 'reward-take' || action === 'reward-skip') {
      const r = action === 'reward-take' ? rewardPickCard(run, UI.rewardPick) : rewardSkipCard(run);
      if (!r.ok) { uiToast(r.error || '无法选择'); return; }
      UI.rewardPick = null;
      autoRewardPicks(run);
      renderCurrent(); return;
    }
    if (action === 'reward-relic') {
      const r = rewardPickRelic(run, Number(dataset.index));
      if (!r.ok) { uiToast(r.error || '无法选择遗物'); return; }
      renderCurrent(); return;
    }
    if (action === 'reward-slip') {
      const r = rewardTakeSlip(run);
      if (!r.ok) { uiToast(r.error); return; }
      renderCurrent(); return;
    }
    if (action === 'reward-continue') {
      const r = rewardContinue(run);
      if (!r.ok) { uiToast(r.error || '暂时无法继续'); return; }
      UI.overlay = null;
      renderCurrent(); return;
    }

    // ---- 事件 ----
    if (action === 'event-option') {
      const r = eventChoose(run, Number(dataset.index));
      if (!r.ok) { uiToast(r.error || '无法选择'); return; }
      renderCurrent(); return;
    }
    if (action === 'event-continue') {
      const r = eventContinue(run);
      if (!r.ok) { uiToast(r.error || '无法继续'); return; }
      renderCurrent(); return;
    }

    // ---- 商店 ----
    if (action === 'shop-card') {
      const idx = Number(dataset.index);
      const r = shopBuyCard(run, idx);
      if (r.ok) { renderCurrent(); return; }
      if (r.needOwner) {
        UI.ownerPick = { kind: 'shop-card', index: idx, eligible: r.eligible, title: '这张牌给谁' };
        renderCurrent();
        return;
      }
      uiToast(r.error || '无法购买');
      return;
    }
    if (action === 'shop-relic') {
      const r = shopBuyRelic(run, Number(dataset.index));
      if (!r.ok) { uiToast(r.error || '无法购买'); return; }
      renderCurrent(); return;
    }
    if (action === 'shop-slip') {
      const r = shopBuySlip(run);
      if (!r.ok) { uiToast(r.error); return; }
      renderCurrent(); return;
    }
    if (action === 'shop-remove-open') {
      if (run.shop && run.shop.removed) { uiToast('这次商店已经删过一张牌了'); return; }
      const cost = shopRemoveCost(run);
      if (run.gold < cost) { uiToast('金币不足（需要 ' + cost + '）'); return; }
      UI.removeOpen = true; renderCurrent(); return;
    }
    if (action === 'shop-remove-cancel') { UI.removeOpen = false; renderCurrent(); return; }
    if (action === 'shop-remove-pick') {
      const r = shopRemoveCard(run, Number(dataset.owner), Number(dataset.uid));
      if (!r.ok) { uiToast(r.error || '无法移除'); return; }
      UI.removeOpen = false;
      renderCurrent(); return;
    }
    if (action === 'shop-leave') {
      const r = shopLeave(run);
      if (!r.ok) { uiToast(r.error || '无法离开商店'); return; }
      UI.removeOpen = false;
      renderCurrent(); return;
    }

    // ---- 休整 ----
    if (action === 'rest-heal') {
      const r = restHeal(run);
      if (!r.ok) { uiToast(r.error || '无法休息'); return; }
      renderCurrent(); return;
    }
    if (action === 'rest-train') {
      const r = restTrain(run);
      if (!r.ok) { uiToast(r.error || '无法特训'); return; }
      renderCurrent(); return;
    }
    if (action === 'rest-slip') {
      const r = restSlip(run);
      if (!r.ok) { uiToast(r.error); return; }
      renderCurrent(); return;
    }
    if (action === 'rest-upgrade-open') { UI.upgradeOpen = true; renderCurrent(); return; }
    if (action === 'rest-upgrade-cancel') { UI.upgradeOpen = false; UI.upgradePick = null; renderCurrent(); return; }
    if (action === 'rest-upgrade-pick') {
      UI.upgradePick = { owner: Number(dataset.owner), uid: Number(dataset.uid) };
      renderCurrent(); return;
    }
    if (action === 'rest-upgrade-confirm') {
      const sel = pickedUpgrade(run);
      if (!sel) { UI.upgradePick = null; renderCurrent(); return; }
      const r = restUpgrade(run, sel.owner.id, sel.inst.uid);
      if (!r.ok) { uiToast(r.error || '无法强化'); return; }
      UI.lastUpgrade = { run: run, step: run.step, id: sel.inst.id };
      UI.upgradeOpen = false; UI.upgradePick = null;
      renderCurrent(); return;
    }
    if (action === 'rest-continue') {
      const r = restContinue(run);
      if (!r.ok) { uiToast(r.error || '无法继续'); return; }
      renderCurrent(); return;
    }
  }

  function onRootChange(e) {
    const t = e.target;
    if (!t || !t.getAttribute) return;
    const seatAttr = t.getAttribute('data-cr-rename');
    if (seatAttr == null) return;
    const room = UI.room;
    if (!room) return;
    const r = roomRename(room, room.viewerId, Number(seatAttr), t.value);
    if (!r.ok) { uiToast(r.error || '无法改名'); return; }
    renderCurrent();
  }

  function onRootKeydown(e) {
    const t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.getAttribute('data-cr-rename') != null && e.key === 'Enter') {
      e.preventDefault();
      if (typeof t.blur === 'function') t.blur();
      return;
    }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (t.tagName !== 'BUTTON' && t.matches && t.matches('[data-cr-action][role="button"]')) {
      e.preventDefault();
      if (typeof t.click === 'function') t.click();
    }
  }

  // ---------------------------------------------------------------------------
  // 启动 / 钩子
  // ---------------------------------------------------------------------------
  function openUI() {
    clearAutoTimer();
    if (!UI.room) UI.room = createRoom({ name: defaultNickname(), cls: 'brawler', difficulty: DIFF_IDS[0] });
    renderCurrent();
  }

  function closeUI() {
    clearAutoTimer();
    if (UI.drag) cancelActiveDrag();
  }

  // Esc 先关掉牌局里的浮层，没有浮层时才交给外层弹窗去关闭游戏
  function onWindowKeydown(e) {
    if (e.key !== 'Escape' || !isGameOpen() || !(window.__gameModal && window.__gameModal.current() === 'card_rogue')) return;
    if (window.LidoushaLeaderboard && window.LidoushaLeaderboard.hasOverlay && window.LidoushaLeaderboard.hasOverlay()) return;
    if (UI.ownerPick) UI.ownerPick = null;
    else if (UI.overlay) UI.overlay = null;
    else if (UI.pendingCard) UI.pendingCard = null;
    else if (UI.logOpen) UI.logOpen = false;
    else if (UI.upgradeOpen) { UI.upgradeOpen = false; UI.upgradePick = null; }
    else if (UI.removeOpen) UI.removeOpen = false;
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
    renderCurrent();
  }

  let uiBooted = false;
  function bootUI() {
    if (uiBooted || !uiIsBrowser()) return;
    uiBooted = true;
    const app = document.getElementById('cr-app');
    if (!app) return;
    app.addEventListener('click', onRootClick);
    app.addEventListener('change', onRootChange);
    app.addEventListener('keydown', onRootKeydown);
    app.addEventListener('pointerdown', onTipDown);
    app.addEventListener('pointerdown', onRootPointerDown);
    app.addEventListener('pointerover', onTipOver);
    app.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hideTip(); });
    app.addEventListener('pointermove', onTipMove);
    app.addEventListener('pointerup', onTipUp);
    app.addEventListener('pointercancel', function () { hideTip(); TIP.held = false; });
    app.addEventListener('click', onTipClick, true);
    app.addEventListener('focusin', onTipFocus);
    window.addEventListener('keydown', function (e) { if (e.key === 'Tab') TIP.keys = true; }, true);
    app.addEventListener('focusout', function (e) { if (e.target === TIP.el) hideTip(); });
    app.addEventListener('scroll', hideTip, true);
    app.addEventListener('contextmenu', function (e) { if (!canHover() && tipTarget(e)) e.preventDefault(); });
    window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
    window.addEventListener('blur', cancelActiveDrag);
    window.addEventListener('keydown', onWindowKeydown, true);
    window.addEventListener('resize', layoutStage);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', layoutStage);
    window.__gameHooks = window.__gameHooks || {};
    window.__gameHooks.card_rogue = function (action) {
      if (action === 'open') openUI();
      else if (action === 'close') closeUI();
    };
    if (typeof window.__gameHookReady === 'function') window.__gameHookReady('card_rogue');
    else if (window.__gameModal && typeof window.__gameModal.current === 'function' && window.__gameModal.current() === 'card_rogue') openUI();
  }
  if (uiIsBrowser()) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootUI, { once: true });
    else bootUI();
  }

  // ---------------------------------------------------------------------------
  // 导出（Node 仿真 / 浏览器调试）
  // ---------------------------------------------------------------------------
  const api = {
    DIFFS: DIFFS, DIFF_IDS: DIFF_IDS, levelRules: levelRules, actOmen: actOmen, OMENS: OMENS, CLASSES: CLASSES, CLASS_IDS: CLASS_IDS, CARDS: CARDS, CARD_IDS: CARD_IDS,
    RELICS: RELICS, RELIC_IDS: RELIC_IDS, ENEMIES: ENEMIES, EVENTS: EVENTS, EVENT_MAP: EVENT_MAP, ACTS: ACTS,
    STARTING_DECKS: STARTING_DECKS, SHOP_CARD_PRICE: SHOP_CARD_PRICE, CARD_RARITY_WEIGHT: CARD_RARITY_WEIGHT,
    cardInstValues: cardInstValues, cardInstName: cardInstName, cardInstDesc: cardInstDesc, cardInstBaseCost: cardInstBaseCost,
    cardPreview: cardPreview, handDesc: handDesc, upgradeDelta: upgradeDelta, cardCost: cardCost, targetRequirement: targetRequirement,
    createRoom: createRoom, roomSeat: roomSeat, roomSetClass: roomSetClass, roomCycleClass: roomCycleClass,
    roomRename: roomRename, roomAddPlayer: roomAddPlayer, roomKick: roomKick, roomLeave: roomLeave,
    roomTransferHost: roomTransferHost, roomSetDifficulty: roomSetDifficulty, roomSetAuto: roomSetAuto,
    roomStart: roomStart, roomRestart: roomRestart,
    createRun: createRun, finalScoreOf: finalScoreOf, scoreSheet: scoreSheet, boardOfResult: boardOfResult, chooseNode: chooseNode, playCard: playCard, endTurn: endTurn,
    activePlayer: activePlayer, aliveEnemies: aliveEnemies, alivePlayers: alivePlayers, enemyIntentInfo: enemyIntentInfo,
    rewardPickCard: rewardPickCard, rewardSkipCard: rewardSkipCard, rewardPickRelic: rewardPickRelic, rewardContinue: rewardContinue,
    eventChoose: eventChoose, eventContinue: eventContinue,
    shopBuyCard: shopBuyCard, shopBuyRelic: shopBuyRelic, shopRemoveCard: shopRemoveCard, shopRemoveCost: shopRemoveCost, shopLeave: shopLeave,
    restHeal: restHeal, restUpgrade: restUpgrade, restTrain: restTrain, restContinue: restContinue,
    rewardTakeSlip: rewardTakeSlip, shopBuySlip: shopBuySlip, restSlip: restSlip, SLIPS: SLIPS, TRAITS: TRAITS,
    aiStep: aiStep, aiPlayStep: aiPlayStep, aiChoosePlay: aiChoosePlay, aiMapChoice: aiMapChoice, aiEventChoice: aiEventChoice,
    eligibleOwnersForCard: eligibleOwnersForCard, hasRelic: hasRelic, grantRelic: grantRelic,
    // UI 专用
    openUI: openUI, closeUI: closeUI, renderUI: renderCurrent, emoteUrl: emoteUrl,
    getUIState: function () { return { room: UI.room, run: UI.run, pendingCard: UI.pendingCard, ownerPick: UI.ownerPick, overlay: UI.overlay }; },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CardRogue = api;
})(typeof window !== 'undefined' ? window : globalThis);
