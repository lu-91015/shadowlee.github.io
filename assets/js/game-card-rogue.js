/* 豆沙牌局 · 表情包远征 —— 肉鸽卡牌闯关（支持 1~4 人同屏与房主权限）
 * 引擎与 UI 同文件：Node 环境可 require 本文件获取纯逻辑引擎，浏览器环境额外挂载界面。
 */
(function (global) {
  'use strict';

  // ---------------------------------------------------------------------------
  // 基础工具
  // ---------------------------------------------------------------------------
  const DIFFS = {
    normal: { id: 'normal', name: '普通', hp: 1.0, dmg: 1.0, score: 1.0, gold: 1.0, startGold: 45, desc: '推荐初次游玩，标准节奏' },
    hard: { id: 'hard', name: '困难', hp: 1.26, dmg: 1.15, score: 1.5, gold: 1.1, startGold: 35, desc: '敌人更硬更痛，得分 ×1.5' },
    nightmare: { id: 'nightmare', name: '噩梦', hp: 1.5, dmg: 1.27, score: 2.15, gold: 1.2, startGold: 25, desc: '步步惊心，得分 ×2.15' },
  };
  const MODE_FACTOR = { 1: 1, 2: 0.88, 3: 0.78, 4: 0.7 };
  const MAX_HAND = 10;
  const ACT_HP = [1, 1.38, 1.75];
  const ACT_DMG = [1, 1.18, 1.38];

  const CLASSES = {
    brawler: {
      id: 'brawler', name: '熊猫剑客', short: '剑客', emote: '拳击熊猫.gif', hp: 86, color: '#ff8a5c',
      resource: 'combo', resourceName: '连击', relic: 'r_glove',
      desc: '连击爆发：每打出一张攻击牌获得 1 点连击，部分卡牌按连击层数造成成吨伤害。',
      tip: '连击会在战斗中累积，用「旋风斩」「剑意终结」一次性引爆。',
    },
    idol: {
      id: 'idol', name: '应援偶像', short: '偶像', emote: '变身偶像李.gif', hp: 74, color: '#ff7eb6',
      resource: 'fans', resourceName: '粉丝', relic: 'r_stick',
      desc: '越唱越强：每打出一张牌获得 1 点粉丝，粉丝越高伤害与护盾越可观，还能为队友充能。',
      tip: '粉丝不会消耗，先铺场再打「爱心光束」「万人演唱会」。',
    },
    warlock: {
      id: 'warlock', name: '摸鱼术士', short: '术士', emote: '摸鱼.jpg', hp: 72, color: '#9a86ff',
      resource: 'insight', resourceName: '灵感', relic: 'r_fish',
      desc: '下毒与抽牌：每打出一张技能牌获得 1 点灵感，灵感可强化奥义；毒素无视格挡持续掉血。',
      tip: '毒素在敌人行动前结算，「毒素催化」能立刻引爆。',
    },
    guardian: {
      id: 'guardian', name: '奶龙守卫', short: '守卫', emote: 'cute_白色奶龙.jpeg', hp: 78, color: '#5fd3c4',
      resource: null, resourceName: '', relic: 'r_shell',
      desc: '铜墙铁壁：回合开始保留一半格挡，拥有荆棘反伤、群体护盾与援护队友的防御牌。',
      tip: '先用「嘲讽」吸引火力，再把高额格挡喂给「奶龙冲锋」和「巨龙摆尾」。',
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
  ];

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
  const TYPE_NAMES = { attack: '攻击', skill: '技能', power: '能力' };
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
    base: { dmg: 6, per: 1 }, up: { dmg: 8, per: 2 }, desc: v => `造成 ${v.dmg} + 当前连击×${v.per} 点伤害。`,
    play: ctx => ctx.attack(ctx.target, ctx.v.dmg + ctx.comboValue() * ctx.v.per) });
  defCard({ id: 'b_whirl', name: '旋风斩', cls: 'brawler', type: 'attack', rarity: 'common', cost: 2, emote: '熊猫_熊猫打滚.jpg', target: 'enemy',
    base: { dmg: 5, per: 3 }, up: { dmg: 6, per: 4 }, desc: v => `造成 ${v.dmg} + 连击×${v.per} 点伤害，消耗全部连击。`,
    play: ctx => { const c = ctx.takeCombo(); ctx.attack(ctx.target, ctx.v.dmg + c * ctx.v.per); } });
  defCard({ id: 'b_parry', name: '格挡反击', cls: 'brawler', type: 'skill', rarity: 'common', cost: 1, emote: '熊猫_偷窥.jpg', target: 'none',
    base: { blk: 5, combo: 2 }, up: { blk: 8, combo: 3 }, desc: v => `获得 ${v.blk} 点格挡，获得 ${v.combo} 点连击。`,
    play: ctx => { ctx.block(ctx.v.blk); ctx.combo(ctx.v.combo); } });
  defCard({ id: 'b_twin', name: '二连斩', cls: 'brawler', type: 'attack', rarity: 'uncommon', cost: 1, emote: '发脾气.png', target: 'enemy',
    base: { dmg: 4, hits: 2 }, up: { dmg: 5 }, desc: v => `造成 ${v.dmg} 点伤害 ${v.hits} 次；若当前连击≥4，再额外造成 ${v.hits} 次。`,
    play: ctx => ctx.attackTimes(ctx.target, ctx.v.dmg, ctx.v.hits * (ctx.comboValue() >= 4 ? 2 : 1)) });
  defCard({ id: 'b_roar', name: '熊猫咆哮', cls: 'brawler', type: 'skill', rarity: 'uncommon', cost: 1, emote: '哈气.png', target: 'none',
    base: { str: 1, combo: 2 }, up: { str: 2, combo: 3 }, desc: v => `获得 ${v.str} 点力量和 ${v.combo} 点连击。`,
    play: ctx => { ctx.buff({ strength: ctx.v.str }); ctx.combo(ctx.v.combo); } });
  defCard({ id: 'b_shoulder', name: '铁山靠', cls: 'brawler', type: 'attack', rarity: 'uncommon', cost: 1, emote: '顶天立地.jpg', target: 'enemy',
    base: { dmg: 7 }, up: { dmg: 10 }, desc: v => `造成 ${v.dmg} 点伤害；若当前连击≥5，眩晕目标。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); if (ctx.comboValue() >= 5) ctx.apply(ctx.target, { stun: 1 }); } });
  defCard({ id: 'b_barrage', name: '乱剑', cls: 'brawler', type: 'attack', rarity: 'uncommon', cost: 2, emote: '咬牙切齿.png', target: 'enemy',
    base: { dmg: 3, max: 6 }, up: { dmg: 4, max: 6 }, desc: v => `造成 ${v.dmg} 点伤害 X 次（X = 当前连击，最多 ${v.max} 次）。`,
    play: ctx => { const n = Math.min(ctx.v.max, ctx.comboValue()); if (n > 0) ctx.attackTimes(ctx.target, ctx.v.dmg, n); } });
  defCard({ id: 'b_qi', name: '熊猫剑气', cls: 'brawler', type: 'skill', rarity: 'uncommon', cost: 1, emote: '熊猫流汗.jpg', target: 'none',
    base: { blk: 4 }, up: { blk: 6 }, desc: v => `获得 ${v.blk} + 当前连击 点格挡。`,
    play: ctx => ctx.block(ctx.v.blk + ctx.comboValue()) });
  defCard({ id: 'b_burst', name: '剑意爆发', cls: 'brawler', type: 'power', rarity: 'rare', cost: 1, emote: '魔法熊猫.jpg', target: 'none',
    base: { combo: 3 }, up: { combo: 5 }, desc: v => `获得 ${v.combo} 点连击。本场战斗中，你每次获得连击额外 +1。`,
    play: ctx => { ctx.combo(ctx.v.combo); ctx.p.flags.extraCombo = true; } });
  defCard({ id: 'b_finish', name: '剑意终结', cls: 'brawler', type: 'attack', rarity: 'rare', cost: 2, emote: '熊猫_震惊.jpg', target: 'enemy',
    base: { dmg: 9, per: 4 }, up: { dmg: 12, per: 5 }, desc: v => `消耗全部连击，造成 ${v.dmg} + 连击×${v.per} 点伤害。`,
    play: ctx => { const c = ctx.takeCombo(); ctx.attack(ctx.target, ctx.v.dmg + c * ctx.v.per); } });

  // ---- 应援偶像 ----
  defCard({ id: 'i_stick', name: '应援棒', cls: 'idol', type: 'attack', rarity: 'starter', cost: 1, emote: 'kira李_.jpg', target: 'enemy',
    base: { dmg: 6 }, up: { dmg: 9 }, desc: v => `造成 ${v.dmg} 点伤害。`, play: ctx => ctx.attack(ctx.target, ctx.v.dmg) });
  defCard({ id: 'i_heart', name: '比心', cls: 'idol', type: 'skill', rarity: 'starter', cost: 1, emote: '爱心小李.jpg', target: 'none',
    base: { blk: 6 }, up: { blk: 9 }, desc: v => `获得 ${v.blk} 点格挡。`, play: ctx => ctx.block(ctx.v.blk) });
  defCard({ id: 'i_call', name: '打 call', cls: 'idol', type: 'skill', rarity: 'starter', cost: 0, emote: '打call.png', target: 'none', exhaust: true,
    base: { fans: 3 }, up: { fans: 4 }, desc: v => `获得 ${v.fans} 点粉丝，抽 1 张牌。消耗。`, play: ctx => { ctx.fans(ctx.v.fans); ctx.draw(1); } });
  defCard({ id: 'i_beam', name: '爱心光束', cls: 'idol', type: 'attack', rarity: 'starter', cost: 2, emote: '变身偶像李.gif', target: 'enemy',
    base: { dmg: 5, per: 2 }, up: { dmg: 7, per: 3 }, desc: v => `造成 ${v.dmg} + 粉丝×${v.per} 点伤害。`,
    play: ctx => ctx.attack(ctx.target, ctx.v.dmg + ctx.fansValue() * ctx.v.per) });
  defCard({ id: 'i_glow', name: '荧光应援', cls: 'idol', type: 'attack', rarity: 'common', cost: 1, emote: '点赞李.jpg', target: 'enemy',
    base: { dmg: 6, fans: 1 }, up: { dmg: 8, fans: 2 }, desc: v => `造成 ${v.dmg} 点伤害，获得 ${v.fans} 点粉丝。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); ctx.fans(ctx.v.fans); } });
  defCard({ id: 'i_handshake', name: '握手会', cls: 'idol', type: 'skill', rarity: 'common', cost: 1, emote: '可爱李.jpg', target: 'none',
    base: { blk: 4, div: 3 }, up: { blk: 5, div: 3 }, desc: v => `所有友方获得 ${v.blk} + 粉丝÷${v.div} 点格挡。`,
    play: ctx => ctx.blockAll(ctx.v.blk + Math.floor(ctx.fansValue() / ctx.v.div)) });
  defCard({ id: 'i_cheer', name: '打气', cls: 'idol', type: 'skill', rarity: 'common', cost: 1, emote: '脸红李.jpg', target: 'ally',
    base: { blk: 5 }, up: { blk: 8 }, desc: v => `一名友方获得 ${v.blk} 点格挡并抽 1 张牌。`,
    play: ctx => { ctx.blockFor(ctx.ally, ctx.v.blk); ctx.drawFor(ctx.ally, 1); } });
  defCard({ id: 'i_slogan', name: '应援口号', cls: 'idol', type: 'skill', rarity: 'common', cost: 0, emote: 'wink_.jpg', target: 'none',
    base: { blk: 3, fans: 3 }, up: { blk: 4, fans: 4 }, desc: v => `所有友方获得 ${v.blk} 点格挡，获得 ${v.fans} 点粉丝。`,
    play: ctx => { ctx.blockAll(ctx.v.blk); ctx.fans(ctx.v.fans); } });
  defCard({ id: 'i_light', name: '舞台灯光', cls: 'idol', type: 'skill', rarity: 'uncommon', cost: 1, emote: '帅李.jpg', target: 'none',
    base: { vuln: 2, fans: 2 }, up: { vuln: 3, fans: 2 }, desc: v => `所有敌人获得 ${v.vuln} 层易伤，获得 ${v.fans} 点粉丝。`,
    play: ctx => { ctx.applyAll({ vuln: ctx.v.vuln }); ctx.fans(ctx.v.fans); } });
  defCard({ id: 'i_chorus', name: '粉丝合唱', cls: 'idol', type: 'skill', rarity: 'uncommon', cost: 1, emote: '可爱小李_李泡泡冲撞.gif', target: 'none',
    base: { str: 1 }, up: { str: 2 }, desc: v => `所有友方获得 ${v.str} 点力量。`,
    play: ctx => ctx.buffAll({ strength: ctx.v.str }) });
  defCard({ id: 'i_shine', name: '闪耀登场', cls: 'idol', type: 'attack', rarity: 'uncommon', cost: 1, emote: '吃瓜小李.jpg', target: 'enemy',
    base: { dmg: 6, div: 2 }, up: { dmg: 8, div: 2 }, desc: v => `造成 ${v.dmg} + 粉丝÷${v.div} 点伤害，抽 1 张牌。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg + Math.floor(ctx.fansValue() / ctx.v.div)); ctx.draw(1); } });
  defCard({ id: 'i_encore', name: '安可返场', cls: 'idol', type: 'skill', rarity: 'uncommon', cost: 1, emote: '谢谢你.png', target: 'ally', exhaust: true,
    base: { energy: 1, draw: 1, fans: 2 }, up: { energy: 1, draw: 1, fans: 3 }, desc: v => `一名友方获得 ${v.energy} 点能量并抽 ${v.draw} 张牌；你获得 ${v.fans} 点粉丝。消耗。`,
    play: ctx => { ctx.energyFor(ctx.ally, ctx.v.energy); ctx.drawFor(ctx.ally, ctx.v.draw); ctx.fans(ctx.v.fans); } });
  defCard({ id: 'i_super', name: '超级偶像', cls: 'idol', type: 'power', rarity: 'rare', cost: 1, emote: 'wink.png', target: 'none',
    base: { fans: 3 }, up: { fans: 5 }, desc: v => `获得 ${v.fans} 点粉丝。本场战斗中，你每次获得粉丝额外 +1。`,
    play: ctx => { ctx.fans(ctx.v.fans); ctx.p.flags.extraFans = true; } });
  defCard({ id: 'i_concert', name: '万人演唱会', cls: 'idol', type: 'attack', rarity: 'rare', cost: 2, emote: '惊讶_打歌服_.gif', target: 'none',
    base: { dmg: 6, per: 1 }, up: { dmg: 8, per: 1 }, desc: v => `对所有敌人造成 ${v.dmg} + 粉丝×${v.per} 点伤害。`,
    play: ctx => ctx.attackAll(ctx.v.dmg + ctx.fansValue() * ctx.v.per) });

  // ---- 摸鱼术士 ----
  defCard({ id: 'w_bolt', name: '摸鱼飞弹', cls: 'warlock', type: 'attack', rarity: 'starter', cost: 1, emote: '摸鱼.jpg', target: 'enemy',
    base: { dmg: 5, poison: 2 }, up: { dmg: 6, poison: 3 }, desc: v => `造成 ${v.dmg} 点伤害，施加 ${v.poison} 层毒。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); ctx.poison(ctx.target, ctx.v.poison); } });
  defCard({ id: 'w_paddle', name: '划水', cls: 'warlock', type: 'skill', rarity: 'starter', cost: 1, emote: 'other_转圈圈.gif', target: 'none',
    base: { blk: 5 }, up: { blk: 8 }, desc: v => `获得 ${v.blk} 点格挡。`, play: ctx => ctx.block(ctx.v.blk) });
  defCard({ id: 'w_blame', name: '甩锅', cls: 'warlock', type: 'skill', rarity: 'starter', cost: 1, emote: 'other_鼓脸.gif', target: 'enemy',
    base: { weak: 2, insight: 1 }, up: { weak: 3, insight: 1 }, desc: v => `施加 ${v.weak} 层虚弱，获得 ${v.insight} 点灵感。`,
    play: ctx => { ctx.apply(ctx.target, { weak: ctx.v.weak }); ctx.insight(ctx.v.insight); } });
  defCard({ id: 'w_slack', name: '摆烂', cls: 'warlock', type: 'skill', rarity: 'starter', cost: 0, emote: '挂机.png', target: 'none', exhaust: true,
    base: { blk: 5 }, up: { blk: 8 }, desc: v => `获得 ${v.blk} 点格挡，抽 1 张牌。消耗。`, play: ctx => { ctx.block(ctx.v.blk); ctx.draw(1); } });
  defCard({ id: 'w_omen', name: '摸鱼奥义', cls: 'warlock', type: 'attack', rarity: 'starter', cost: 1, emote: 'other_嚼大果.gif', target: 'enemy',
    base: { dmg: 3, per: 3, poison: 1 }, up: { dmg: 4, per: 4, poison: 2 }, desc: v => `消耗全部灵感；造成 ${v.dmg} + 灵感×${v.per} 点伤害，施加 ${v.poison} + 灵感层毒。`,
    play: ctx => { const c = ctx.takeInsight(); ctx.attack(ctx.target, ctx.v.dmg + c * ctx.v.per); ctx.poison(ctx.target, ctx.v.poison + c); } });
  defCard({ id: 'w_spit', name: '毒液喷溅', cls: 'warlock', type: 'skill', rarity: 'common', cost: 1, emote: '略略略.jpg', target: 'none',
    base: { poison: 3 }, up: { poison: 4 }, desc: v => `对所有敌人施加 ${v.poison} 层毒。`, play: ctx => ctx.poisonAll(ctx.v.poison) });
  defCard({ id: 'w_notes', name: '摸鱼心得', cls: 'warlock', type: 'skill', rarity: 'common', cost: 1, emote: '思考.png', target: 'none',
    base: { draw: 1, insight: 2 }, up: { draw: 2, insight: 2 }, desc: v => `抽 ${v.draw} 张牌，获得 ${v.insight} 点灵感。`,
    play: ctx => { ctx.draw(ctx.v.draw); ctx.insight(ctx.v.insight); } });
  defCard({ id: 'w_saltfish', name: '咸鱼突刺', cls: 'warlock', type: 'attack', rarity: 'common', cost: 1, emote: '小豆_小豆无语.jpg', target: 'enemy',
    base: { dmg: 5, bonus: 3 }, up: { dmg: 7, bonus: 3 }, desc: v => `造成 ${v.dmg} 点伤害；若目标已中毒，额外造成 ${v.bonus} 点伤害。`,
    play: ctx => { const extra = ctx.target.poison > 0 ? ctx.v.bonus : 0; ctx.attack(ctx.target, ctx.v.dmg + extra); } });
  defCard({ id: 'w_nap', name: '打盹', cls: 'warlock', type: 'skill', rarity: 'common', cost: 1, emote: '小豆无语.gif', target: 'none',
    base: { blk: 5 }, up: { blk: 8 }, desc: v => `获得 ${v.blk} 点格挡，抽 1 张牌。`, play: ctx => { ctx.block(ctx.v.blk); ctx.draw(1); } });
  defCard({ id: 'w_curse', name: '背锅', cls: 'warlock', type: 'skill', rarity: 'uncommon', cost: 1, emote: '小豆_黑.jpg', target: 'enemy',
    base: { weak: 2, vuln: 2 }, up: { weak: 3, vuln: 3 }, desc: v => `施加 ${v.weak} 层虚弱和 ${v.vuln} 层易伤。`,
    play: ctx => ctx.apply(ctx.target, { weak: ctx.v.weak, vuln: ctx.v.vuln }) });
  defCard({ id: 'w_barrier', name: '摸鱼结界', cls: 'warlock', type: 'skill', rarity: 'uncommon', cost: 1, emote: '只是旋转.gif', target: 'none',
    base: { blk: 4, poison: 2 }, up: { blk: 5, poison: 3 }, desc: v => `所有友方获得 ${v.blk} 点格挡，对所有敌人施加 ${v.poison} 层毒。`,
    play: ctx => { ctx.blockAll(ctx.v.blk); ctx.poisonAll(ctx.v.poison); } });
  defCard({ id: 'w_overtime', name: '加班', cls: 'warlock', type: 'attack', rarity: 'uncommon', cost: 2, emote: '晚安.png', target: 'enemy',
    base: { dmg: 12 }, up: { dmg: 16 }, desc: v => `造成 ${v.dmg} 点伤害；若击杀目标，获得 1 点能量并抽 2 张牌。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); if (ctx.target.hp <= 0) { ctx.energy(1); ctx.draw(2); } } });
  defCard({ id: 'w_catalyze', name: '毒素催化', cls: 'warlock', type: 'skill', rarity: 'uncommon', cost: 1, emote: '炒菜.png', target: 'none',
    base: { add: 2 }, up: { add: 3 }, desc: v => `所有敌人身上的毒额外 +${v.add} 层，并立刻触发一次毒伤害（不减少层数）。`,
    play: ctx => { ctx.aliveEnemies().forEach(e => { ctx.poison(e, ctx.v.add); ctx.triggerPoison(e); }); } });
  defCard({ id: 'w_loop', name: '灵感循环', cls: 'warlock', type: 'skill', rarity: 'uncommon', cost: 1, emote: 'GIF_看管人只会害了你_不要看管人啦.gif', target: 'none',
    base: { draw: 2, insight: 1 }, up: { draw: 3, insight: 1 }, desc: v => `抽 ${v.draw} 张牌，获得 ${v.insight} 点灵感。`,
    play: ctx => { ctx.draw(ctx.v.draw); ctx.insight(ctx.v.insight); } });
  defCard({ id: 'w_dark', name: '黑化', cls: 'warlock', type: 'power', rarity: 'rare', cost: 2, emote: '黑条遮眼.jpeg', target: 'none',
    base: { insight: 3, bonus: 1 }, up: { insight: 4, bonus: 2 }, desc: v => `获得 ${v.insight} 点灵感。本场战斗中，你每次施加毒额外 +${v.bonus} 层。`,
    play: ctx => { ctx.insight(ctx.v.insight); ctx.p.flags.poisonBonus = ctx.v.bonus; } });
  defCard({ id: 'w_field', name: '摆烂领域', cls: 'warlock', type: 'skill', rarity: 'rare', cost: 2, emote: '熊猫_没眼看.jpg', target: 'none',
    base: { weak: 2, vuln: 2, poison: 4 }, up: { weak: 3, vuln: 3, poison: 5 }, desc: v => `所有敌人获得 ${v.weak} 层虚弱、${v.vuln} 层易伤和 ${v.poison} 层毒。`,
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
    base: { blk: 6 }, up: { blk: 9 }, desc: v => `一名友方获得 ${v.blk} 点格挡。`, play: ctx => ctx.blockFor(ctx.ally, ctx.v.blk) });
  defCard({ id: 'g_taunt', name: '龙之示威', cls: 'guardian', type: 'skill', rarity: 'starter', cost: 1, emote: '嚣张.jpg', target: 'none',
    base: { blk: 4 }, up: { blk: 6 }, desc: v => `本回合所有敌人的攻击都会以你为目标；获得 ${v.blk} 点格挡。`,
    play: ctx => { ctx.taunt(); ctx.block(ctx.v.blk); } });
  defCard({ id: 'g_iron', name: '铁壁', cls: 'guardian', type: 'skill', rarity: 'common', cost: 1, emote: '睡衣小熊.jpg', target: 'none',
    base: { blk: 5, thorns: 2 }, up: { blk: 8, thorns: 3 }, desc: v => `获得 ${v.blk} 点格挡和 ${v.thorns} 点荆棘。`,
    play: ctx => { ctx.block(ctx.v.blk); ctx.buff({ thorns: ctx.v.thorns }); } });
  defCard({ id: 'g_claw', name: '龙爪拍击', cls: 'guardian', type: 'attack', rarity: 'common', cost: 1, emote: '可爱捏.png', target: 'enemy',
    base: { dmg: 5, blk: 3 }, up: { dmg: 7, blk: 4 }, desc: v => `造成 ${v.dmg} 点伤害，获得 ${v.blk} 点格挡。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); ctx.block(ctx.v.blk); } });
  defCard({ id: 'g_armor', name: '反伤甲', cls: 'guardian', type: 'skill', rarity: 'common', cost: 1, emote: '百合熊_.jpg', target: 'none',
    base: { thorns: 3 }, up: { thorns: 5 }, desc: v => `获得 ${v.thorns} 点荆棘。`, play: ctx => ctx.buff({ thorns: ctx.v.thorns }) });
  defCard({ id: 'g_wall', name: '坚如磐石', cls: 'guardian', type: 'skill', rarity: 'common', cost: 2, emote: '不可估量.png', target: 'none',
    base: { blk: 14 }, up: { blk: 19 }, desc: v => `获得 ${v.blk} 点格挡。`, play: ctx => ctx.block(ctx.v.blk) });
  defCard({ id: 'g_guardall', name: '守护队友', cls: 'guardian', type: 'skill', rarity: 'uncommon', cost: 1, emote: '熊猫卖萌.jpg', target: 'none',
    base: { blk: 5 }, up: { blk: 7 }, desc: v => `所有友方获得 ${v.blk} 点格挡。`, play: ctx => ctx.blockAll(ctx.v.blk) });
  defCard({ id: 'g_charge', name: '奶龙冲锋', cls: 'guardian', type: 'attack', rarity: 'uncommon', cost: 2, emote: '熊猫_不想玩啦！.jpg', target: 'enemy',
    base: { dmg: 8, div: 2 }, up: { dmg: 11, div: 2 }, desc: v => `造成 ${v.dmg} + 当前格挡÷${v.div} 点伤害，然后将自己的格挡减半。`,
    play: ctx => { const bonus = Math.floor(ctx.p.block / ctx.v.div); ctx.attack(ctx.target, ctx.v.dmg + bonus); ctx.p.block = Math.floor(ctx.p.block / 2); } });
  defCard({ id: 'g_burst', name: '荆棘爆发', cls: 'guardian', type: 'attack', rarity: 'uncommon', cost: 1, emote: '烦.jpg', target: 'enemy',
    base: { dmg: 4, per: 2 }, up: { dmg: 6, per: 2 }, desc: v => `造成 ${v.dmg} + 荆棘×${v.per} 点伤害。`,
    play: ctx => ctx.attack(ctx.target, ctx.v.dmg + (ctx.p.thorns || 0) * ctx.v.per) });
  defCard({ id: 'g_absolute', name: '绝对守护', cls: 'guardian', type: 'skill', rarity: 'uncommon', cost: 2, emote: '熊猫_妈妈（1）！.jpg', target: 'none',
    base: { blkAll: 8, thorns: 3 }, up: { blkAll: 11, thorns: 4 }, desc: v => `所有友方获得 ${v.blkAll} 点格挡，你获得 ${v.thorns} 点荆棘。`,
    play: ctx => { ctx.blockAll(ctx.v.blkAll); ctx.buff({ thorns: ctx.v.thorns }); } });
  defCard({ id: 'g_regen', name: '奶龙再生', cls: 'guardian', type: 'skill', rarity: 'uncommon', cost: 2, emote: '摸摸耳朵.jpg', target: 'none',
    base: { heal: 6, blk: 5 }, up: { heal: 9, blk: 7 }, desc: v => `回复 ${v.heal} 点生命，获得 ${v.blk} 点格挡。`,
    play: ctx => { ctx.heal(ctx.v.heal); ctx.block(ctx.v.blk); } });
  defCard({ id: 'g_form', name: '龙王形态', cls: 'guardian', type: 'power', rarity: 'rare', cost: 2, emote: '3D_爱上我可是会似的哦.jpg', target: 'none',
    base: { str: 3, dex: 3 }, up: { str: 4, dex: 4 }, desc: v => `获得 ${v.str} 点力量和 ${v.dex} 点敏捷。`,
    play: ctx => ctx.buff({ strength: ctx.v.str, dex: ctx.v.dex }) });
  defCard({ id: 'g_aegis', name: '巨龙摆尾', cls: 'guardian', type: 'attack', rarity: 'rare', cost: 2, emote: '熊猫_爱心.jpg', target: 'none',
    base: { dmg: 10, div: 3 }, up: { dmg: 14, div: 2 }, desc: v => `对所有敌人造成 ${v.dmg} + 当前格挡÷${v.div} 点伤害。`,
    play: ctx => ctx.attackAll(ctx.v.dmg + Math.floor(ctx.p.block / ctx.v.div)) });
  defCard({ id: 'g_titan', name: '不动如山', cls: 'guardian', type: 'power', rarity: 'rare', cost: 1, emote: '禁止_.jpg', target: 'none',
    base: { blk: 8 }, up: { blk: 11 }, desc: v => `获得 ${v.blk} 点格挡。本场战斗中，你的回合开始改为保留全部格挡。`,
    play: ctx => { ctx.p.flags.fullKeepBlock = true; ctx.block(ctx.v.blk); } });

  // ---- 通用 ----
  defCard({ id: 'n_milktea', name: '奶茶续命', cls: 'neutral', type: 'skill', rarity: 'common', cost: 1, emote: '蛋糕.jpg', target: 'none',
    base: { heal: 5, blk: 3 }, up: { heal: 7, blk: 5 }, desc: v => `回复 ${v.heal} 点生命，获得 ${v.blk} 点格挡。`,
    play: ctx => { ctx.heal(ctx.v.heal); ctx.block(ctx.v.blk); } });
  defCard({ id: 'n_poke', name: '摸一下', cls: 'neutral', type: 'attack', rarity: 'common', cost: 0, emote: '耳朵飞飞.jpg', target: 'enemy',
    base: { dmg: 3 }, up: { dmg: 5 }, desc: v => `造成 ${v.dmg} 点伤害。`, play: ctx => ctx.attack(ctx.target, ctx.v.dmg) });
  defCard({ id: 'n_peek', name: '观众围观', cls: 'neutral', type: 'skill', rarity: 'uncommon', cost: 1, emote: '只是在看你_扶脸_.gif', target: 'none',
    base: { draw: 2 }, up: { draw: 3 }, desc: v => `抽 ${v.draw} 张牌。`, play: ctx => ctx.draw(ctx.v.draw) });
  defCard({ id: 'n_ad', name: '广告弹窗', cls: 'neutral', type: 'attack', rarity: 'common', cost: 1, emote: '小电视_摇摇晃晃.jpg', target: 'enemy',
    base: { dmg: 6, gold: 6 }, up: { dmg: 9, gold: 6 }, desc: v => `造成 ${v.dmg} 点伤害，获得 ${v.gold} 金币。`,
    play: ctx => { ctx.attack(ctx.target, ctx.v.dmg); ctx.gold(ctx.v.gold); } });
  defCard({ id: 'n_charge', name: '充电宝', cls: 'neutral', type: 'skill', rarity: 'uncommon', cost: 0, emote: '举手.jpg', target: 'none', exhaust: true,
    base: { energy: 1 }, up: { energy: 1, draw: 1 }, desc: v => `获得 ${v.energy} 点能量${v.draw ? `，抽 ${v.draw} 张牌` : ''}。消耗。`,
    play: ctx => { ctx.energy(ctx.v.energy); if (ctx.v.draw) ctx.draw(ctx.v.draw); } });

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
  defRelic({ id: 'r_trophy', name: '应援计分板', rarity: 'common', emote: '比耶.jpg', price: 90, desc: '战斗胜利额外获得 25 金币（计入得分）。' });
  defRelic({ id: 'r_piggy', name: 'kimo存钱罐', rarity: 'common', emote: 'kimo猪.jpg', price: 90, desc: '进入商店时获得 25 金币。' });
  defRelic({ id: 'r_cup', name: '昏睡香薰', rarity: 'common', emote: '香.png', price: 90, desc: '休整时额外回复 12 点生命（一觉睡到自然醒）。' });
  defRelic({ id: 'r_claw', name: '猫爪手套', rarity: 'common', emote: '咬牙切齿.png', price: 90, desc: '所有攻击牌每次命中额外造成 1 点伤害。' });
  defRelic({ id: 'r_mushroom', name: '毒蘑菇', rarity: 'common', emote: '神金.png', price: 90, desc: '每次施加毒时额外 +1 层。' });
  defRelic({ id: 'r_band', name: '弹幕护盾', rarity: 'common', emote: '好.png', price: 90, desc: '每回合打出第 3 张牌时，为该玩家提供 4 点格挡。' });
  defRelic({ id: 'r_shades', name: '黑条墨镜', rarity: 'uncommon', emote: '黑条遮眼.jpeg', price: 135, desc: '每回合开始时多抽 1 张牌。' });
  defRelic({ id: 'r_clock', name: '熊猫闹钟', rarity: 'uncommon', emote: '熊猫闹钟.jpg', price: 135, desc: '每场战斗第一回合额外抽 2 张牌。' });
  defRelic({ id: 'r_egg', name: '金蛋', rarity: 'uncommon', emote: '炒菜.png', price: 135, desc: '战斗胜利额外获得 40 金币（计入得分）。' });
  defRelic({ id: 'r_helmet', name: '防弹头盔', rarity: 'uncommon', emote: '顶天立地.jpg', price: 135, desc: '战斗开始时所有友方获得 1 点敏捷。' });
  defRelic({ id: 'r_belt', name: '冠军腰带', rarity: 'uncommon', emote: '帅.jpg', price: 135, desc: '每回合开始时所有友方获得 2 点格挡。' });
  defRelic({ id: 'r_medkit', name: '安晚的医疗箱', rarity: 'uncommon', emote: '谢谢你.png', price: 135, desc: '战斗胜利后倒地友方以 50% 生命复活，其余友方额外回复 3 点生命（圣诞交换会同款）。' });
  defRelic({ id: 'r_map', name: '直播间地图', rarity: 'uncommon', emote: '点子生成中.jpg', price: 135, desc: '进入新的一幕时所有友方回复 10 点生命。' });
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
    slime: { id: 'slime', name: '小山猪', emote: 'card-rogue/face-xingxi.webp', hp: 24, moves: [
      { name: '山猪冲撞', weight: 5, dmg: 6 },
      { name: '无糖可乐', weight: 3, dmg: 4, block: 5 },
      { name: '醉酒蓄力', weight: 2, block: 4, buffStr: 1 },
    ] },
    fishfan: { id: 'fishfan', name: '未婚七', emote: 'card-rogue/face-xingxi-alt.webp', hp: 20, moves: [
      { name: '催婚连环问', weight: 4, dmg: 5 },
      { name: '假装未婚', weight: 3, debuffWeak: 1 },
      { name: '随份子', weight: 2, block: 6 },
    ] },
    tv: { id: 'tv', name: '秧歌星', emote: 'card-rogue/face-dongaili.webp', hp: 28, moves: [
      { name: '扭秧歌', weight: 4, dmg: 8 },
      { name: '事故现场', weight: 3, dmg: 4, debuffWeak: 1 },
      { name: '下地种田', weight: 2, block: 5, buffStr: 1 },
    ] },
    pandajing: { id: 'pandajing', name: '龙秘宝', emote: 'card-rogue/face-limo.webp', hp: 34, moves: [
      { name: '死鬼~', weight: 4, dmg: 7 },
      { name: '社恐低气压', weight: 2, debuffVuln: 2 },
      { name: '瓜咪护体', weight: 2, block: 4, buffStr: 2 },
    ] },
    haqi: { id: 'haqi', name: '晚安云', emote: 'card-rogue/face-anwan.webp', hp: 24, moves: [
      { name: '晚安轰炸', weight: 3, dmg: 3, debuffWeak: 1 },
      { name: '熬夜连击', weight: 4, dmg: 3, hits: 2 },
    ] },
    bear: { id: 'bear', name: 'Kimo熊', emote: 'card-rogue/face-dousha.webp', hp: 42, moves: [
      { name: 'Kimo熊抱', weight: 4, dmg: 9 },
      { name: '缩壳装死', weight: 2, block: 8, buffStr: 1 },
      { name: '拍打投喂', weight: 3, dmg: 5, block: 4 },
    ] },
    bao: { id: 'bao', name: '抱豹豹', emote: 'card-rogue/face-haruka.webp', hp: 30, moves: [
      { name: '海豹拍肚皮', weight: 4, dmg: 8 },
      { name: '豹怒砸琴', weight: 3, dmg: 4, debuffVuln: 1 },
      { name: '反乳豹宣言', weight: 2, debuffWeak: 2 },
    ] },
    boba: { id: 'boba', name: 'boba', emote: 'card-rogue/face-shengge.webp', hp: 38, moves: [
      { name: '波霸奶茶冲撞', weight: 4, dmg: 10 },
      { name: '温柔咏唱', weight: 2, debuffWeak: 1, debuffVuln: 1 },
      { name: '抱猫赖床', weight: 1, block: 6, buffStr: 2 },
      { name: '高音和声', weight: 2, dmg: 4, aoe: true },
    ] },
    elite_box: { id: 'elite_box', name: '秧歌星领舞', emote: 'card-rogue/face-dongaili.webp', hp: 62, elite: true, moves: [
      { name: '应援连打', weight: 4, dmg: 4, hits: 3 },
      { name: '人形唢呐', weight: 2, dmg: 13 },
      { name: '狗熊蹭树', weight: 2, block: 10, buffStr: 1 },
      { name: '秧歌步', weight: 2, dmg: 7, debuffVuln: 1 },
    ] },
    elite_naolong: { id: 'elite_naolong', name: '龙秘宝头子', emote: 'card-rogue/face-limo.webp', hp: 68, elite: true, moves: [
      { name: '死鬼音波', weight: 4, dmg: 11 },
      { name: '龙尾横扫', weight: 3, dmg: 6, hits: 2 },
      { name: '龙秘宝集合', weight: 2, block: 8, buffStr: 2 },
      { name: '社恐领域', weight: 1, debuffWeak: 2, debuffVuln: 1 },
    ] },
    elite_subway: { id: 'elite_subway', name: '晚安云学长', emote: 'card-rogue/face-anwan.webp', hp: 80, elite: true, moves: [
      { name: '心理侧写', weight: 4, dmg: 11 },
      { name: '熬夜开黑', weight: 2, dmg: 5, aoe: true },
      { name: '考前焦虑', weight: 2, debuffWeak: 2, debuffVuln: 2 },
      { name: '摆烂小憩', weight: 1, block: 12, heal: 6 },
    ] },
    boss_jiji: { id: 'boss_jiji', name: '东爱璃Lovely', emote: 'card-rogue/boss-dongaili.webp', hp: 125, boss: true, noActScale: true,
      phase2: { str: 2, block: 8, text: '东爱璃掏出人形唢呐：秧歌星们，全体集合！' }, moves: [
        { name: '人形唢呐', weight: 4, dmg: 7, hits: 2 },
        { name: '大璃冲撞', weight: 3, dmg: 14 },
        { name: '种田系偶像', weight: 2, block: 8, buffStr: 1 },
        { name: '事故现场', weight: 1, dmg: 7, aoe: true },
      ] },
    boss_sleep: { id: 'boss_sleep', name: '礼墨Sumi', emote: 'card-rogue/boss-limo.webp', hp: 210, boss: true, noActScale: true,
      phase2: { str: 2, block: 12, text: '礼墨被逼到社恐极限，死鬼病毒全面爆发！' }, moves: [
        { name: '死鬼~', weight: 4, dmg: 14 },
        { name: '龙尾横扫', weight: 3, dmg: 7, hits: 2, debuffWeak: 1 },
        { name: '社恐低气压', weight: 2, dmg: 8, aoe: true, debuffWeak: 1 },
        { name: '西瓜龙伪装', weight: 1, block: 14, heal: 6 },
        { name: '阳光女大形态', weight: 3, phase: 2, dmg: 9, hits: 2 },
      ] },
    boss_404: { id: 'boss_404', name: '安晚aWa', emote: 'card-rogue/boss-anwan.webp', hp: 310, boss: true, noActScale: true,
      phase2: { str: 2, block: 12, text: '安晚开启终极心理学答辩：你的弱点我都看到了！' }, moves: [
        { name: '心理侧写', weight: 4, dmg: 17 },
        { name: '高速咏唱', weight: 3, dmg: 6, hits: 3 },
        { name: '赛博算命', weight: 2, dmg: 10, aoe: true, debuffWeak: 1 },
        { name: '小土豆护盾', weight: 2, block: 20, buffStr: 2 },
        { name: '过期女大补觉', weight: 1, block: 8, heal: 10 },
        { name: '读心暴击', weight: 3, phase: 2, dmg: 12, hits: 2, debuffVuln: 2 },
        { name: '破防一击', weight: 3, phase: 2, dmg: 22 },
      ] },
    boss_seki: { id: 'boss_seki', name: '星汐Seki', emote: 'card-rogue/boss-xingxi.webp', hp: 125, boss: true, noActScale: true,
      phase2: { str: 2, block: 8, text: '星汐喝下无糖可乐进入山猪王模式：怎么不早说！要你管！' }, moves: [
        { name: '山猪王冲撞', weight: 4, dmg: 7, hits: 2 },
        { name: '无糖可乐', weight: 3, dmg: 14 },
        { name: '游戏破防', weight: 2, block: 8, buffStr: 1 },
        { name: '七七宝贝', weight: 1, dmg: 7, aoe: true },
      ] },
    boss_haruka: { id: 'boss_haruka', name: '白神遥Haruka', emote: 'card-rogue/boss-haruka.webp', hp: 210, boss: true, noActScale: true,
      phase2: { str: 2, block: 12, text: '白神遥被窝被掀，黑魔遥觉醒：反乳豹宣言！' }, moves: [
        { name: '海豹拍肚皮', weight: 4, dmg: 14 },
        { name: '豹怒砸琴', weight: 3, dmg: 7, hits: 2, debuffWeak: 1 },
        { name: '被窝封印', weight: 2, dmg: 8, aoe: true, debuffWeak: 1 },
        { name: '反乳豹宣言', weight: 1, block: 14, heal: 6 },
        { name: '黑魔遥觉醒', weight: 3, phase: 2, dmg: 9, hits: 2 },
      ] },
    boss_yuka: { id: 'boss_yuka', name: '北柚香Yuka', emote: 'card-rogue/boss-yuka.webp', hp: 210, boss: true, noActScale: true,
      phase2: { str: 2, block: 12, text: '北柚香合上小说：同学们，期末考试现在开始！' }, moves: [
        { name: '恶魔生态学', weight: 4, dmg: 14 },
        { name: '没收零食', weight: 3, dmg: 7, hits: 2, debuffWeak: 1 },
        { name: '观察人类', weight: 2, dmg: 8, aoe: true, debuffWeak: 1 },
        { name: '看小说摸鱼', weight: 1, block: 14, heal: 6 },
        { name: '期末考试', weight: 3, phase: 2, dmg: 9, hits: 2 },
      ] },
    boss_shengge: { id: 'boss_shengge', name: '笙歌Shengge', emote: 'card-rogue/boss-shengge.webp', hp: 310, boss: true, noActScale: true,
      phase2: { str: 2, block: 12, text: '笙歌收起温柔笑容：boba们，想你了牢塔！' }, moves: [
        { name: '国风唱腔', weight: 4, dmg: 17 },
        { name: '高音连击', weight: 3, dmg: 6, hits: 3 },
        { name: 'boba 应援', weight: 2, dmg: 10, aoe: true, debuffWeak: 1 },
        { name: '塔宝护体', weight: 2, block: 20, buffStr: 2 },
        { name: '抱猫补觉', weight: 1, block: 8, heal: 10 },
        { name: '土豆雷引爆', weight: 3, phase: 2, dmg: 12, hits: 2, debuffVuln: 2 },
        { name: '想你了牢塔', weight: 3, phase: 2, dmg: 22 },
      ] },
  };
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
      difficulty: DIFFS[opts.difficulty] ? opts.difficulty : 'normal',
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
    if (delta > 0) { run.gold += delta; run.score += delta; run.goldEarned = (run.goldEarned || 0) + delta; }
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
    const diffId = DIFFS[opts.difficulty] ? opts.difficulty : 'normal';
    const diff = DIFFS[diffId];
    const rawPlayers = (Array.isArray(opts.players) && opts.players.length ? opts.players.slice(0, 4) : [{ name: '豆沙队长', cls: 'brawler' }]);
    const seed = seededDefault(opts.seed);
    const run = {
      v: 1, seed, rngState: seed, difficulty: diffId,
      players: [], relics: [], gold: 0, goldEarned: 0, score: 0,
      act: 1, step: 0, stage: 'map', choices: [], bossByAct: {},
      battle: null, reward: null, event: null, shop: null,
      usedEvents: [], shopRemovals: 0, cardSeq: 1,
      battlesWon: 0, elitesWon: 0, bossesWon: 0, turnsTotal: 0, battleCount: 0,
      damageDealt: 0, lastNormal: {}, notice: null, noticeSeq: 0, actIntro: true,
      hostId: opts.hostId || 1, result: null,
    };
    rawPlayers.forEach((rp, i) => {
      const cls = CLASSES[rp.cls] ? rp.cls : 'brawler';
      let nm = String(rp.name == null ? '' : rp.name).trim().slice(0, 12) || ('队员' + (i + 1));
      const p = { id: i + 1, name: nm, cls, auto: !!rp.auto, hp: CLASSES[cls].hp, maxHp: CLASSES[cls].hp, deck: [] };
      STARTING_DECKS[cls].forEach(id => p.deck.push(makeCardInst(run, id, false)));
      run.players.push(p);
      const rid = CLASSES[cls].relic;
      if (RELICS[rid] && run.relics.indexOf(rid) < 0) run.relics.push(rid);
    });
    run.gold = diff.startGold;
    run.score = 0;
    run.choices = genChoices(run);
    // 每一幕的首领从该幕首领池随机抽取（每次开局随机组合）
    ACTS.forEach(function (a, i) {
      const pool = a.bosses && a.bosses.length ? a.bosses : [a.boss];
      run.bossByAct[i + 1] = pool[Math.floor(rand(run) * pool.length)] || a.boss;
    });
    return run;
  }
  function finalScoreOf(run) {
    const diff = DIFFS[run.difficulty] || DIFFS.normal;
    const modeFactor = MODE_FACTOR[run.players.length] || 1;
    return Math.max(0, Math.floor(run.score * diff.score * modeFactor));
  }
  function pushNotice(run, text) {
    run.notice = { text: String(text), seq: ++run.noticeSeq };
  }

  // ---------------------------------------------------------------------------
  // 地图节点
  // ---------------------------------------------------------------------------
  function genChoices(run) {
    const act = currentAct(run);
    if (run.step >= act.steps) return [{ type: 'boss' }];
    if (run.step === 0) return [{ type: 'battle' }, { type: 'event' }];
    if (run.step === act.steps - 1) return [{ type: 'rest' }, { type: 'shop' }];
    const pool = [
      { type: 'battle', w: 55 }, { type: 'elite', w: 38 }, { type: 'event', w: 40 },
      { type: 'shop', w: 30 }, { type: 'rest', w: 28 },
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
    if (!B) return;
    B.log.push(String(text));
    if (B.log.length > 120) B.log.splice(0, B.log.length - 120);
  }
  function nextAlivePlayer(B, startIdx) {
    for (let i = startIdx; i < B.players.length; i++) if (!B.players[i].down && B.players[i].hp > 0) return B.players[i];
    return null;
  }
  function spawnEnemy(run, key, idx) {
    const def = ENEMIES[key];
    if (!def) throw new Error('未知敌人: ' + key);
    const diff = DIFFS[run.difficulty];
    const n = run.players.length;
    const actIdx = run.act - 1;
    const actHp = def.noActScale ? 1 : ACT_HP[actIdx];
    const actDmg = def.noActScale ? 1 : ACT_DMG[actIdx];
    const hpScale = 1 + (n - 1) * (def.boss ? 1.55 : def.elite ? 1.5 : 1.45);
    const hp = Math.max(1, Math.round(def.hp * actHp * diff.hp * hpScale));
    const blockMult = (def.noActScale ? 1 : ACT_HP[actIdx]) * diff.hp * (1 + (n - 1) * 0.7);
    return {
      id: idx + 1, key, name: def.name, emote: def.emote, elite: !!def.elite, boss: !!def.boss,
      hp, maxHp: hp, block: 0, strength: 0, weak: 0, vulnerable: 0, poison: 0, stun: 0,
      phase: 1, phase2: def.phase2 || null, moves: def.moves,
      dmgMult: diff.dmg * actDmg * (1 + (n - 1) * (def.boss ? 0.66 : 0.58)),
      aoeMult: diff.dmg * actDmg * (1 + (n - 1) * 0.34),
      blockMult: blockMult, lastMove: null, intent: null,
    };
  }
  function rollEnemyIntent(run, B, e) {
    if (e.hp <= 0) { e.intent = null; return; }
    let cands = e.moves.filter(m => (m.phase || 1) <= e.phase);
    if (cands.length > 1) {
      const alt = cands.filter(m => m.name !== e.lastMove);
      if (alt.length) cands = alt;
    }
    const m = weightedPick(run, cands, x => x.weight || 1);
    if (!m) { e.intent = null; return; }
    const aliveP = alivePlayers(B);
    let targetId = null;
    const needsTarget = (m.dmg && !m.aoe) || ((!m.aoe) && (m.debuffWeak || m.debuffVuln));
    if (needsTarget && aliveP.length) targetId = pick(run, aliveP).id;
    e.intent = { move: m, targetId: targetId };
    e.lastMove = m.name;
  }
  function enemyHitBase(B, e, m) {
    let d = Math.round((m.dmg || 0) * (m.aoe ? e.aoeMult : e.dmgMult));
    d += e.strength || 0;
    if (e.weak > 0) d = Math.floor(d * 0.75);
    return Math.max(0, d);
  }
  function effectiveEnemyTarget(B, e) {
    if (B.tauntId != null) {
      const t = B.players.find(p => p.id === B.tauntId && !p.down);
      if (t) return t.id;
    }
    const tid = e.intent && e.intent.targetId;
    let p = null;
    if (tid != null) p = B.players.find(x => x.id === tid && !x.down);
    if (p) return p.id;
    const aliveP = alivePlayers(B);
    return aliveP.length ? aliveP[0].id : null;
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
    if (m.phase && m.phase > 1 && e.phase < m.phase) parts.push({ icon: '😡', text: '狂暴' });
    const tid = effectiveEnemyTarget(B, e);
    const single = !m.aoe && ((m.dmg) || (m.debuffWeak || m.debuffVuln));
    const tp = single && tid != null ? playerById(B, tid) : null;
    return {
      name: m.name, parts, label: parts.map(p => p.icon + (p.text ? ' ' + p.text : '')).join(' '),
      targetId: single && tid != null ? tid : null, targetName: tp ? tp.name : null,
      stunned: e.stun > 0, aoe: !!m.aoe, isAttack: !!m.dmg,
    };
  }
  function startBattle(run, enemyKeys, kind) {
    const B = {
      round: 0, active: 0, players: [], enemies: [], kind: kind || 'battle',
      over: false, tauntId: null, log: [], kindLabel: kind || 'battle',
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
  function addCombo(p, n) { p.combo = (p.combo || 0) + Math.max(0, Math.floor(n)) + (p.flags && p.flags.extraCombo ? 1 : 0); }
  function addFans(p, n) { p.fans = (p.fans || 0) + Math.max(0, Math.floor(n)) + (p.flags && p.flags.extraFans ? 1 : 0); }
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
    }
    if (amt <= 0) return 0;
    e.hp = Math.max(0, e.hp - amt);
    run.damageDealt = (run.damageDealt || 0) + amt;
    if (e.hp <= 0) {
      e.intent = null;
      logBattle(run, B, `${e.name} 被击败了！`);
    } else if (e.phase === 1 && e.phase2 && e.hp <= Math.floor(e.maxHp * 0.5)) {
      e.phase = 2;
      e.strength += e.phase2.str || 0;
      e.block += Math.round((e.phase2.block || 0) * e.blockMult);
      logBattle(run, B, e.phase2.text);
    }
    return amt;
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
    if (!e || e.hp <= 0) return 0;
    const dmg = calcPlayerHit(run, p, e, base);
    const dealt = damageEnemy(run, B, e, dmg);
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
        const tp = playerById(B, effectiveEnemyTarget(B, e));
        if (tp) {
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
        }
      }
    }
    if (e.hp <= 0) return;
    if (m.block) e.block += Math.round(m.block * e.blockMult);
    if (m.buffStr) e.strength += m.buffStr;
    if (m.heal) e.hp = Math.min(e.maxHp, e.hp + Math.round(m.heal * e.blockMult * 0.8));
    if (m.debuffWeak || m.debuffVuln) {
      const targets = m.aoe ? alivePlayers(B) : [playerById(B, effectiveEnemyTarget(B, e))].filter(Boolean);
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
    // 回合开始遗物格挡
    let startBlock = 0;
    if (hasRelic(run, 'r_shell')) startBlock += 3;
    if (hasRelic(run, 'r_belt')) startBlock += 2;
    if (startBlock > 0) gainBlock(p, startBlock);
    // 抽牌
    let drawN = 5 + (hasRelic(run, 'r_shades') ? 1 : 0) - (hasRelic(run, 'r_bottle') ? 1 : 0);
    drawN = Math.max(1, drawN);
    drawN += (p.bonusNextDraw || 0);
    p.bonusNextDraw = 0;
    if (isFirst && hasRelic(run, 'r_clock')) drawN += 2;
    drawCards(run, B, p, drawN);
  }
  function cardCost(run, p, inst) {
    let cost = cardInstBaseCost(inst);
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
      takeCombo: () => { const c = p.combo || 0; p.combo = 0; return c; },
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
      gold: (n) => { addGold(run, n); },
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
    if (hasRelic(run, 'r_band') && p.flags.cardsPlayedThisTurn === 3) gainBlock(p, 4);
    // 卡牌去向
    if (def.exhaust || def.type === 'power') p.exhaustPile.push(inst);
    else p.discardPile.push(inst);
    // 战斗结束判定
    if (aliveEnemies(B).length === 0) resolveBattleWin(run, B);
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
    // 回合结束：自身虚弱 / 易伤衰减
    if (p.weak > 0) p.weak -= 1;
    if (p.vulnerable > 0) p.vulnerable -= 1;
    // 下一位存活玩家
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
    B.enemies.forEach(e => { if (e.hp > 0) e.block = 0; });
    // 毒素结算
    for (const e of B.enemies) {
      if (e.hp <= 0) continue;
      if (e.poison > 0) {
        triggerPoisonOnEnemy(run, B, e);
        if (e.hp > 0) e.poison -= 1; else e.poison = 0;
        if (aliveEnemies(B).length === 0) { resolveBattleWin(run, B); return; }
      }
    }
    for (const e of B.enemies) {
      if (e.hp <= 0) continue;
      if (e.stun > 0) {
        e.stun -= 1;
        logBattle(run, B, `${e.name} 被眩晕，无法行动`);
      } else {
        performEnemyMove(run, B, e);
      }
      if (aliveEnemies(B).length === 0) { resolveBattleWin(run, B); return; }
      if (alivePlayers(B).length === 0) { resolveDefeat(run, B); return; }
    }
    B.enemies.forEach(e => {
      if (e.hp <= 0) return;
      if (e.weak > 0) e.weak -= 1;
      if (e.vulnerable > 0) e.vulnerable -= 1;
      rollEnemyIntent(run, B, e);
    });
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
  function genCardReward(run, count, boosted) {
    const clsList = [];
    run.players.forEach(p => { if (clsList.indexOf(p.cls) < 0) clsList.push(p.cls); });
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
  function resolveBattleWin(run, B) {
    if (B.over) return;
    B.over = true;
    syncPlayersFromBattle(run, B);
    const kind = B.kind;
    const act = run.act;
    run.battlesWon += 1;
    if (kind === 'elite') run.elitesWon += 1;
    if (kind === 'boss') run.bossesWon += 1;
    const baseScore = kind === 'boss' ? (400 + act * 100) : kind === 'elite' ? (160 + act * 30) : (60 + act * 20);
    run.score += baseScore;
    // 复活倒地队友
    const reviveRatio = hasRelic(run, 'r_medkit') ? 0.5 : 0.3;
    run.players.forEach(p => { if (p.hp <= 0) p.hp = Math.max(1, Math.floor(p.maxHp * reviveRatio)); });
    // 战斗胜利回血遗物
    const healN = (hasRelic(run, 'r_badge') ? 4 : 0) + (hasRelic(run, 'r_medkit') ? 3 : 0);
    if (healN > 0) run.players.forEach(p => { p.hp = Math.min(p.maxHp, p.hp + healN); });
    // 金币
    const diff = DIFFS[run.difficulty];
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
    const cardOptions = genCardReward(run, cardCount, isBoss || isElite);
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
      cardOptions: cardOptions, relicOptions: relicOptions,
      cardPicked: false, cardSkipped: false, pickedIndex: -1, pickedCard: null,
      relicTaken: false, pickedRelicIndex: -1, pickedRelic: null,
      scoreGain: baseScore + gold,
    };
    run.stage = 'reward';
    B.players.forEach(p => { p.hand = []; });
  }
  function resolveDefeat(run, B) {
    if (B) {
      if (B.over) return;
      B.over = true;
      syncPlayersFromBattle(run, B);
    }
    finishRun(run, false);
  }
  function finishRun(run, victory) {
    if (run.stage === 'result') return;
    const diff = DIFFS[run.difficulty] || DIFFS.normal;
    const n = run.players.length;
    const modeFactor = MODE_FACTOR[n] || 1;
    if (victory) run.score += 1500;
    const finalScore = Math.max(0, Math.floor(run.score * diff.score * modeFactor));
    run.stage = 'result';
    run.reward = null;
    run.result = {
      victory: !!victory, score: finalScore, rawScore: run.score,
      difficulty: run.difficulty, diffName: diff.name, diffFactor: diff.score,
      players: n, modeFactor: modeFactor,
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
  function rewardPickCard(run, index, ownerId) {
    if (!run || run.stage !== 'reward' || !run.reward) return { ok: false, error: '当前没有奖励' };
    const R = run.reward;
    if (R.cardPicked) return { ok: false, error: '已经选过卡牌' };
    const opt = R.cardOptions && R.cardOptions[index];
    if (!opt) return { ok: false, error: '无效的卡牌选项' };
    const eligible = eligibleOwnersForCard(run, opt.cardId);
    if (!eligible.length) return { ok: false, error: '没有可用该卡牌的玩家' };
    let pid = ownerId;
    if (pid == null) {
      if (eligible.length === 1) pid = eligible[0];
      else return { ok: false, needOwner: true, eligible: eligible };
    }
    if (eligible.indexOf(pid) < 0) return { ok: false, needOwner: true, eligible: eligible, error: '该玩家无法使用这张牌' };
    addCardToPlayer(run, pid, opt.cardId, opt.upgraded);
    R.cardPicked = true; R.cardSkipped = false; R.pickedIndex = index;
    R.pickedCard = { cardId: opt.cardId, upgraded: opt.upgraded, ownerId: pid };
    return { ok: true };
  }
  function rewardSkipCard(run) {
    if (!run || run.stage !== 'reward' || !run.reward) return { ok: false, error: '当前没有奖励' };
    const R = run.reward;
    if (R.cardPicked) return { ok: false, error: '已经选过卡牌' };
    R.cardPicked = true; R.cardSkipped = true;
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
  function rewardContinue(run) {
    if (!run || run.stage !== 'reward' || !run.reward) return { ok: false, error: '当前没有奖励' };
    const R = run.reward;
    if (!R.cardPicked) return { ok: false, error: '请先选择一张卡牌或跳过' };
    if (R.relicOptions && R.relicOptions.length && !R.relicTaken) return { ok: false, error: '请先选择一件遗物' };
    const wasBoss = R.boss;
    run.reward = null;
    run.battle = null;
    if (wasBoss) {
      if (run.act >= ACTS.length) { finishRun(run, true); return { ok: true, victory: true }; }
      run.act += 1; run.step = 0;
      if (hasRelic(run, 'r_map')) run.players.forEach(p => { p.hp = Math.min(p.maxHp, p.hp + 10); });
      run.choices = genChoices(run);
      run.stage = 'map';
      run.actIntro = true;
      pushNotice(run, `进入${currentAct(run).name}，全队稍作调整。`);
      return { ok: true, nextAct: true };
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
    run.players.forEach(p => p.deck.forEach(inst => { if (!inst.upgraded) cands.push(inst); }));
    shuffle(run, cands);
    const names = [];
    for (let i = 0; i < Math.min(n, cands.length); i++) {
      cands[i].upgraded = true;
      names.push(cardInstName(cands[i]));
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
    if (hasRelic(run, 'r_piggy')) addGold(run, 25);
    const cardOpts = genCardReward(run, 5 + (run.act >= 3 ? 1 : 0), run.act >= 2);
    const cards = cardOpts.map(o => {
      const def = CARDS[o.cardId];
      const base = SHOP_CARD_PRICE[def.rarity] || 45;
      const price = Math.round(base * (1 + 0.12 * (run.act - 1)) * (o.upgraded ? 1.3 : 1));
      return { cardId: o.cardId, upgraded: !!o.upgraded, price: price, sold: false, eligible: eligibleOwnersForCard(run, o.cardId) };
    });
    const relics = [];
    const used = {};
    let guard = 0;
    while (relics.length < 3 && guard++ < 80) {
      const id = randomRelicId(run, 'normal');
      if (!id || used[id]) continue;
      used[id] = true;
      relics.push({ id: id, price: RELICS[id].price, sold: false });
    }
    run.shop = { cards: cards, relics: relics };
    run.stage = 'shop';
  }
  function shopRemoveCost(run) { return 35 + (run.shopRemovals || 0) * 20; }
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
  function restContinue(run) {
    if (!run || run.stage !== 'rest') return { ok: false, error: '当前不在休整点' };
    if (!run.restInfo || !run.restInfo.done) return { ok: false, error: '请先选择休整方式' };
    run.restInfo = null;
    advanceStep(run);
    return { ok: true };
  }

  // ---------------------------------------------------------------------------
  // AI：战斗威胁与出牌评估
  // ---------------------------------------------------------------------------
  function aiThreatByPlayer(B) {
    const t = {};
    B.players.forEach(p => { if (!p.down && p.hp > 0) t[p.id] = 0; });
    B.enemies.forEach(e => {
      if (e.hp <= 0 || !e.intent || e.stun > 0) return;
      const m = e.intent.move;
      if (m.dmg) {
        const base = enemyHitBase(B, e, m);
        const hits = m.hits || 1;
        if (m.aoe) {
          alivePlayers(B).forEach(p => { t[p.id] += enemyDamageToPlayer(p, base) * hits; });
        } else {
          const tid = effectiveEnemyTarget(B, e);
          const tp = tid != null ? playerById(B, tid) : null;
          if (tp && t[tid] != null) t[tid] += enemyDamageToPlayer(tp, base) * hits;
        }
      }
    });
    return t;
  }
  function aiBlockValue(B, p, amount, threat) {
    if (!p || amount <= 0) return 0;
    const inc = threat[p.id] || 0;
    if (inc <= 0) return amount * 0.12;
    const need = Math.max(0, inc - p.block);
    const eff = Math.min(amount, need);
    let val = eff * 1.38;
    if (inc >= p.hp && eff >= p.hp - p.block) val += 16;
    else if (p.hp - Math.max(0, inc - p.block) < p.maxHp * 0.32) val += eff * 0.55;
    const extra = amount - eff;
    if (extra > 0) val += extra * (p.cls === 'guardian' ? 0.42 : 0.05);
    return val;
  }
  function aiStunValue(B, e) {
    if (!e || e.hp <= 0) return 0;
    if (e.stun > 0) return 1.5;
    let t = 6;
    if (e.intent && e.intent.move && e.intent.move.dmg) {
      const m = e.intent.move;
      t += enemyHitBase(B, e, m) * (m.hits || 1) * (m.aoe ? alivePlayers(B).length : 1) * 0.7;
    }
    return Math.min(t, 34);
  }
  function aiEvalCard(run, B, p, inst, enemy, ally, info) {
    const def = CARDS[inst.id];
    const v = cardInstValues(inst);
    const threat = info.threat;
    const allies = alivePlayers(B);
    const enemies = aliveEnemies(B);
    const hand = p.hand;
    const handIds = hand.map(c => c.id);
    const fansV = p.fans || 0;
    const comboV = p.combo || 0;
    const insightV = p.insight || 0;
    const deckIds = (run.players[p.idx] && run.players[p.idx].deck) ? run.players[p.idx].deck.map(c => c.id) : [];
    const allIds = deckIds.concat(handIds);
    const hasFinisher = handIds.some(id => id === 'b_whirl' || id === 'b_finish' || id === 'b_barrage' || id === 'b_charge');
    const comboUseful = allIds.some(id => id === 'b_whirl' || id === 'b_finish' || id === 'b_barrage' || id === 'b_charge' || id === 'b_shoulder' || id === 'b_twin');
    const hasOmen = handIds.indexOf('w_omen') >= 0;
    const insightUseful = allIds.indexOf('w_omen') >= 0;
    const hasCata = handIds.indexOf('w_catalyze') >= 0 || deckIds.indexOf('w_catalyze') >= 0;
    const hasFanCard = handIds.some(id => id === 'i_beam' || id === 'i_handshake' || id === 'i_shine' || id === 'i_concert');
    const fanUseful = allIds.some(id => id === 'i_beam' || id === 'i_handshake' || id === 'i_shine' || id === 'i_concert');
    const buffMult = clamp(1.7 - B.round * 0.16, 0.35, 1.7);

    function dmgVal(e, base, hits) {
      if (!e || e.hp <= 0) return 0;
      hits = hits || 1;
      let val = 0;
      let left = e.hp + e.block;
      for (let i = 0; i < hits; i++) {
        if (left <= 0) break;
        const d = calcPlayerHit(run, p, e, base);
        const eff = Math.min(left, d);
        val += eff * 1.06;
        left -= eff;
      }
      if (left <= 0) {
        let tb = 0;
        if (e.intent && e.stun <= 0 && e.intent.move && e.intent.move.dmg) {
          const m = e.intent.move;
          tb = enemyHitBase(B, e, m) * (m.hits || 1) * (m.aoe ? allies.length : 1) * 0.55;
        }
        val += 16 + Math.min(28, tb);
        if (e.boss || e.elite) val += 6;
      }
      return val;
    }
    function aoeDmgVal(base, hits) {
      let val = 0;
      enemies.forEach(e => { val += dmgVal(e, base, hits); });
      return val;
    }
    function poisonVal(e, n) {
      if (!e || e.hp <= 0 || n <= 0) return 0;
      const bonus = (hasRelic(run, 'r_mushroom') ? 1 : 0) + (p.flags && p.flags.poisonBonus ? p.flags.poisonBonus : 0);
      const total = n + bonus;
      const per = clamp(1.2 + e.hp / 40, 1.2, 3.2);
      return total * per;
    }
    function poisonAllVal(n) {
      let val = 0;
      enemies.forEach(e => { val += poisonVal(e, n); });
      return val;
    }
    function weakVal(e, n) {
      if (!e || e.hp <= 0 || n <= 0) return 0;
      let est = 8;
      if (e.intent && e.intent.move && e.intent.move.dmg) {
        const m = e.intent.move;
        est = enemyHitBase(B, e, m) * (m.hits || 1) * (m.aoe ? allies.length : 1);
      }
      est = Math.min(est, 26);
      const fresh = e.weak <= 0 ? n : Math.max(0, n - 1) * 0.35;
      return fresh * 0.25 * est * 1.15;
    }
    function vulnVal(e, n) {
      if (!e || e.hp <= 0 || n <= 0) return 0;
      const estDmg = 7 + p.energy * 2.6 + (enemies.length > 1 ? 2 : 0);
      const fresh = e.vulnerable <= 0 ? n : Math.max(0, n - 1) * 0.3;
      return fresh * 0.5 * estDmg * 0.9;
    }
    function blkSelf(n) { return aiBlockValue(B, p, n, threat); }
    function blkAlly(n) { return aiBlockValue(B, ally || p, n, threat); }
    function blkAll(n) {
      let val = 0;
      allies.forEach(a => { val += aiBlockValue(B, a, n, threat) * 0.95; });
      return val;
    }
    function drawVal(n) { return n * (p.hand.length >= 8 ? 2.0 : 3.4); }
    function energyVal(n) { return n * 4.6; }
    function fansVal(n) {
      if (!fanUseful) return n * 0.15;
      let mult = 1.0;
      if (hasFanCard) mult += 0.35;
      if (p.flags && p.flags.extraFans) mult += 0.3;
      return n * mult;
    }
    function comboVal(n) {
      if (!comboUseful) return n * 0.12;
      let mult = 1.0;
      if (hasFinisher) mult += 0.45;
      if (p.flags && p.flags.extraCombo) mult += 0.25;
      return n * mult;
    }
    function insightVal(n) {
      if (!insightUseful) return n * 0.15;
      let mult = 1.0;
      if (hasOmen) mult += 0.5;
      return n * mult;
    }
    function healVal(amt) {
      const miss = Math.max(0, p.maxHp - p.hp);
      const eff = Math.min(amt, miss);
      return eff * (p.hp < p.maxHp * 0.45 ? 1.3 : 0.85);
    }
    function healAllVal(amt) {
      let val = 0;
      allies.forEach(a => {
        const miss = Math.max(0, a.maxHp - a.hp);
        val += Math.min(amt, miss) * (a.hp < a.maxHp * 0.45 ? 1.35 : 0.9);
      });
      return val;
    }
    function strVal(n) { return n * 4.2 * buffMult; }
    function dexVal(n) { return n * 2.0 * buffMult; }
    function thornsVal(n) { return n * 2.4 * buffMult; }

    switch (def.id) {
      // ---- 剑客 ----
      case 'b_punch': return dmgVal(enemy, v.dmg);
      case 'b_guard': return blkSelf(v.blk);
      case 'b_flurry': return dmgVal(enemy, v.dmg, v.hits);
      case 'b_stoke': return comboVal(v.combo) + drawVal(1);
      case 'b_charge': return dmgVal(enemy, v.dmg + (comboV + 1) * v.per);
      case 'b_whirl': return dmgVal(enemy, v.dmg + comboV * v.per);
      case 'b_parry': return blkSelf(v.blk) + comboVal(v.combo);
      case 'b_twin': return dmgVal(enemy, v.dmg, comboV + 1 >= 4 ? v.hits * 2 : v.hits);
      case 'b_roar': return strVal(v.str) + comboVal(v.combo);
      case 'b_shoulder': return dmgVal(enemy, v.dmg) + (comboV + 1 >= 5 ? aiStunValue(B, enemy) : 0);
      case 'b_barrage': { const n = Math.min(v.max, comboV + 1); return n > 0 ? dmgVal(enemy, v.dmg, n) : 0; }
      case 'b_qi': return blkSelf(v.blk + comboV);
      case 'b_burst': return comboVal(v.combo) + (comboUseful ? 11 * buffMult : 0.3);
      case 'b_finish': return dmgVal(enemy, v.dmg + comboV * v.per);
      // ---- 偶像 ----
      case 'i_stick': return dmgVal(enemy, v.dmg);
      case 'i_heart': return blkSelf(v.blk);
      case 'i_call': return fansVal(v.fans) + drawVal(1);
      case 'i_beam': return dmgVal(enemy, v.dmg + (fansV + 1) * v.per);
      case 'i_glow': return dmgVal(enemy, v.dmg) + fansVal(v.fans);
      case 'i_handshake': return blkAll(v.blk + Math.floor((fansV + 1) / v.div));
      case 'i_cheer': return blkAlly(v.blk) + drawVal(1) * (ally === p ? 1 : 0.7);
      case 'i_slogan': return blkAll(v.blk) + fansVal(v.fans);
      case 'i_light': {
        let val = fansVal(v.fans);
        enemies.forEach(e => { val += vulnVal(e, v.vuln); });
        return val;
      }
      case 'i_chorus': return allies.length * strVal(v.str);
      case 'i_shine': return dmgVal(enemy, v.dmg + Math.floor((fansV + 1) / v.div)) + drawVal(1);
      case 'i_encore': {
        const en = ally === p ? energyVal(v.energy) : v.energy * 3.1;
        const dr = drawVal(v.draw) * (ally === p ? 1 : 0.7);
        return en + dr + fansVal(v.fans);
      }
      case 'i_super': return fansVal(v.fans) + (fanUseful ? 7 * buffMult : 0.3);
      case 'i_concert': return aoeDmgVal(v.dmg + (fansV + 1) * v.per, 1);
      // ---- 术士 ----
      case 'w_bolt': return dmgVal(enemy, v.dmg) + poisonVal(enemy, v.poison);
      case 'w_paddle': return blkSelf(v.blk);
      case 'w_blame': return weakVal(enemy, v.weak) + insightVal(v.insight);
      case 'w_slack': return blkSelf(v.blk) + drawVal(1);
      case 'w_omen':
        return dmgVal(enemy, v.dmg + insightV * v.per) + poisonVal(enemy, v.poison + insightV);
      case 'w_spit': return poisonAllVal(v.poison);
      case 'w_notes': return drawVal(v.draw) + insightVal(v.insight);
      case 'w_saltfish': return dmgVal(enemy, v.dmg + (enemy && enemy.poison > 0 ? v.bonus : 0));
      case 'w_nap': return blkSelf(v.blk) + drawVal(1);
      case 'w_curse': return weakVal(enemy, v.weak) + vulnVal(enemy, v.vuln);
      case 'w_barrier': return blkAll(v.blk) + poisonAllVal(v.poison);
      case 'w_overtime': {
        const base = dmgVal(enemy, v.dmg);
        const d = enemy ? calcPlayerHit(run, p, enemy, v.dmg) : 0;
        const kills = enemy && d >= enemy.hp + enemy.block;
        return base + (kills ? energyVal(1) + drawVal(2) : 0);
      }
      case 'w_catalyze': {
        let val = 0;
        const bonus = (hasRelic(run, 'r_mushroom') ? 1 : 0) + (p.flags && p.flags.poisonBonus ? p.flags.poisonBonus : 0);
        enemies.forEach(e => {
          const add = v.add + bonus;
          // 立刻触发一次当前毒伤（含新增层数）+ 新增的持续毒
          const now = (e.poison + add) * 1.05;
          val += now + poisonVal(e, add) * (hasCata ? 1.2 : 1);
        });
        return val;
      }
      case 'w_loop': return drawVal(v.draw) + insightVal(v.insight);
      case 'w_dark': return insightVal(v.insight) + v.bonus * (2.6 + (hasCata ? 0.8 : 0)) * buffMult;
      case 'w_field': {
        let val = 0;
        enemies.forEach(e => { val += weakVal(e, v.weak) + vulnVal(e, v.vuln) + poisonVal(e, v.poison); });
        return val;
      }
      case 'w_fishking': return dmgVal(enemy, v.dmg) + poisonVal(enemy, v.poison) + drawVal(v.draw);
      // ---- 守卫 ----
      case 'g_sweep': return dmgVal(enemy, v.dmg);
      case 'g_shield': return blkSelf(v.blk);
      case 'g_cover': return blkAlly(v.blk);
      case 'g_taunt': {
        let otherThreat = 0;
        allies.forEach(a => { if (a !== p) otherThreat += threat[a.id] || 0; });
        const tv = (p.hp > p.maxHp * 0.5 ? Math.min(10, otherThreat * 0.28) : 0);
        return blkSelf(v.blk) + tv;
      }
      case 'g_iron': return blkSelf(v.blk) + thornsVal(v.thorns);
      case 'g_claw': return dmgVal(enemy, v.dmg) + blkSelf(v.blk);
      case 'g_armor': return thornsVal(v.thorns);
      case 'g_wall': return blkSelf(v.blk);
      case 'g_guardall': return blkAll(v.blk);
      case 'g_charge': {
        const gain = dmgVal(enemy, v.dmg + Math.floor(p.block / v.div));
        const lost = aiBlockValue(B, p, Math.floor(p.block / 2), threat);
        return gain + p.block * 0.05 - lost * 0.85;
      }
      case 'g_burst': return dmgVal(enemy, v.dmg + (p.thorns || 0) * v.per);
      case 'g_absolute': return blkAll(v.blkAll) + thornsVal(v.thorns);
      case 'g_regen': return healVal(v.heal) + blkSelf(v.blk);
      case 'g_form': return strVal(v.str) + dexVal(v.dex);
      case 'g_aegis': {
        const base = v.dmg + Math.floor(p.block / v.div);
        return aoeDmgVal(base, 1);
      }
      case 'g_titan': return blkSelf(v.blk) + 7 * buffMult + p.block * 0.25;
      // ---- 通用 ----
      case 'n_milktea': return healVal(v.heal) + blkSelf(v.blk);
      case 'n_poke': return dmgVal(enemy, v.dmg);
      case 'n_peek': return drawVal(v.draw);
      case 'n_ad': return dmgVal(enemy, v.dmg) + v.gold * 0.35;
      case 'n_charge': return energyVal(v.energy) + (v.draw ? drawVal(v.draw) : 0);
      default: return 0;
    }
  }
  function aiChoosePlay(run, B, p) {
    const threat = aiThreatByPlayer(B);
    const enemies = aliveEnemies(B);
    const allies = alivePlayers(B);
    if (!allies.length) return null;
    let best = null;
    const hand = p.hand;
    for (let i = 0; i < hand.length; i++) {
      const inst = hand[i];
      const def = CARDS[inst.id];
      const cost = cardCost(run, p, inst);
      if (cost > p.energy) continue;
      const info = { threat: threat };
      let targets = [null];
      if (def.target === 'enemy') targets = enemies.map(e => e.id);
      else if (def.target === 'ally') targets = allies.map(a => a.id);
      for (let ti = 0; ti < targets.length; ti++) {
        const tid = targets[ti];
        const enemy = def.target === 'enemy' ? enemies.find(e => e.id === tid) : null;
        const ally = def.target === 'ally' ? allies.find(a => a.id === tid) : null;
        if (def.target === 'enemy' && !enemy) continue;
        if (def.target === 'ally' && !ally) continue;
        const val = aiEvalCard(run, B, p, inst, enemy, ally, info);
        if (!(val > 0)) continue;
        const ratio = cost === 0 ? val + 1000 : val / cost;
        const score = ratio + (cost === p.energy ? 0.02 : 0);
        if (!best || score > best.score) best = { handIndex: i, targetId: tid, score: score, val: val, cardId: inst.id };
      }
    }
    if (!best || best.val < 0.4) return null;
    return best;
  }
  function aiPlayStep(run) {
    if (!run || run.stage !== 'battle' || !run.battle) return { ok: false, error: '当前不在战斗中' };
    const B = run.battle;
    if (B.over) return { ok: false, error: '战斗已结束' };
    const p = activePlayer(B);
    if (!p) return { ok: false, error: '没有可行动的玩家' };
    const best = aiChoosePlay(run, B, p);
    if (!best) {
      endTurn(run);
      return { ok: true, ended: true };
    }
    const res = playCard(run, best.handIndex, best.targetId);
    if (!res.ok) {
      if (res.ok === false && res.error === '能量不足') {
        const b2 = aiChoosePlay(run, B, p);
        if (b2 && b2.handIndex !== best.handIndex) {
          const r2 = playCard(run, b2.handIndex, b2.targetId);
          if (r2.ok) return { ok: true, played: r2.played, handIndex: b2.handIndex, cardId: b2.cardId };
        }
      }
      endTurn(run);
      return { ok: true, ended: true };
    }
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
  function aiPickCardOption(run) {
    const R = run.reward;
    let best = -1, bestScore = 0;
    R.cardOptions.forEach((o, i) => {
      let sc = aiCardStaticScore(o.cardId, o.upgraded);
      const elig = eligibleOwnersForCard(run, o.cardId);
      const owner = run.players.find(p => p.id === elig[0]);
      if (owner && owner.deck.length >= 26) sc -= 0.9;
      if (sc > bestScore) { bestScore = sc; best = i; }
    });
    return { index: best, score: bestScore };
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
  function aiRewardStep(run) {
    const R = run.reward;
    if (!R.cardPicked) {
      const pick = aiPickCardOption(run);
      if (pick.index >= 0 && pick.score >= 1.8) {
        const cardId = R.cardOptions[pick.index].cardId;
        const elig = eligibleOwnersForCard(run, cardId);
        const pid = elig.length ? aiPickOwner(run, elig) : undefined;
        let r = rewardPickCard(run, pick.index, pid);
        if (!r.ok && r.needOwner && r.eligible && r.eligible.length) r = rewardPickCard(run, pick.index, r.eligible[0]);
        if (r.ok) return { action: 'pickCard', cardId: cardId };
      }
      rewardSkipCard(run);
      return { action: 'skipCard' };
    }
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
      else if (opt.type === 'rest') sc = hurt > 0.2 ? 3.3 : (run.players.some(p => p.deck.some(c => !c.upgraded)) ? 2.7 : 1.9);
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
    run.players.forEach(p => p.deck.forEach(inst => { if (!inst.upgraded) cands.push({ p: p, inst: inst }); }));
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
    battle: { icon: '⚔️', name: '普通战斗', desc: '击败敌人，获得金币与卡牌奖励' },
    elite: { icon: '👹', name: '精英战斗', desc: '更棘手的敌人，额外掉落一件遗物' },
    event: { icon: '❓', name: '奇遇事件', desc: '未知的遭遇，可能带来机遇或小代价' },
    shop: { icon: '🛒', name: '豆沙商店', desc: '购买卡牌、遗物，或花钱精简牌组' },
    rest: { icon: '🏕️', name: '休整点', desc: '回复生命、体能特训或顿悟强化卡牌' },
    boss: { icon: '👑', name: '首领战斗', desc: '本幕首领，击败后进入下一幕' },
  };
  const UI = {
    room: null, run: null, pendingCard: null, ownerPick: null, overlay: null,
    drag: null, fx: null, fxTimer: null,
    removeOpen: false, upgradeOpen: false, deckOwner: 1, shownResultFor: null,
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
    brawler: ['card-rogue/standee/dousha-5.webp', 'card-rogue/standee/dousha-6.webp'],
    idol: ['card-rogue/standee/dousha-0.webp', 'card-rogue/standee/dousha-9.webp'],
    warlock: ['card-rogue/standee/dousha-11.webp', 'card-rogue/standee/dousha-1.webp'],
    guardian: ['card-rogue/standee/dousha-3.webp', 'card-rogue/standee/dousha-2.webp', 'card-rogue/standee/dousha-4.webp'],
  };
  function standeeFor(cls, idx) {
    const arr = CLASS_STANDEES[cls] || CLASS_STANDEES.brawler;
    return arr[Math.max(0, idx || 0) % arr.length];
  }
  function playerStatusTags(p) {
    const out = [];
    if (p.cls === 'brawler') out.push('<span class="cr-stat combo">⚔️ 连击 ' + (p.combo || 0) + '</span>');
    else if (p.cls === 'idol') out.push('<span class="cr-stat fans">💖 粉丝 ' + (p.fans || 0) + '</span>');
    else if (p.cls === 'warlock') out.push('<span class="cr-stat insight">✨ 灵感 ' + (p.insight || 0) + '</span>');
    return out.join('') + statusTags(p);
  }

  // ---------------------------------------------------------------------------
  // 根渲染与自动托管调度
  // ---------------------------------------------------------------------------
  function renderCurrent() {
    if (!uiIsBrowser()) return;
    const root = document.getElementById('cr-app');
    if (!root) return;
    if (UI.drag) { cleanupDragDom(); UI.drag = null; }
    if (!UI.room) UI.room = createRoom({ name: defaultNickname(), cls: 'brawler' });
    const room = UI.room;
    const run = UI.run;
    let html = '';
    if (room.stage === 'lobby' || !run) html = renderLobby();
    else html = renderRun(run);
    if (UI.overlay && run) html += renderOverlay();
    if (UI.ownerPick && run) html += renderOwnerPick();
    html += '<div id="cr-toast" class="cr-toast' + (UI.toast ? ' show' : '') + '" role="status" aria-live="polite">' + esc(UI.toast || '') + '</div>';
    root.innerHTML = html;
    afterRender();
  }

  function afterRender() {
    if (!uiIsBrowser()) return;
    const logEl = document.getElementById('cr-battle-log');
    if (logEl) logEl.scrollTop = logEl.scrollHeight;
    fitHandDom();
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

  // 手牌较多时自动加大重叠，避免左右两侧被裁切（杀戮尖塔式扇形手牌）
  function fitHandDom() {
    const hand = document.querySelector('#cr-app .cr-hand');
    if (!hand) return;
    hand.style.removeProperty('--cr-hand-gap');
    const cards = hand.querySelectorAll('.cr-hand-card');
    if (cards.length < 2) return;
    const overflow = hand.scrollWidth - hand.clientWidth;
    if (overflow > 1) {
      const cs = getComputedStyle(hand);
      const gap = parseFloat(cs.getPropertyValue('--cr-hand-gap')) || -13;
      const extra = overflow / (cards.length - 1) + 1.5;
      const next = Math.max(-46, gap - extra);
      hand.style.setProperty('--cr-hand-gap', next.toFixed(2) + 'px');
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

  function positionDragGhost(ghost, x, y) {
    if (!ghost) return;
    // #game-card_rogue 带有 backdrop-filter，会成为 fixed 子元素的包含块，
    // 因此需要把视口坐标换算成相对该容器的坐标，卡牌才能精确悬浮在鼠标指针下。
    const anchor = document.getElementById('game-card_rogue') || document.getElementById('cr-app');
    const r = anchor ? anchor.getBoundingClientRect() : { left: 0, top: 0 };
    const ox = anchor ? (anchor.clientLeft || 0) : 0;
    const oy = anchor ? (anchor.clientTop || 0) : 0;
    ghost.style.left = (x - r.left - ox) + 'px';
    ghost.style.top = (y - r.top - oy) + 'px';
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
    let sy = sr.top + sr.height / 2 - rr.top;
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
      if (d.kind === 'enemy') {
        const art = endEl.querySelector('.cr-enemy-art');
        if (art) er = art.getBoundingClientRect();
      }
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
    const bend = Math.max(-34, Math.min(34, len * 0.13)) * bendSign;
    const nx = -dy / len;
    const ny = dx / len;
    const cx = (sx + ex) / 2 + nx * bend;
    const cy = (sy + ey) / 2 + ny * bend;

    // 箭头方向取曲线末端切线
    let tx = ex - cx;
    let ty = ey - cy;
    const tlen = Math.sqrt(tx * tx + ty * ty) || 1;
    tx /= tlen; ty /= tlen;
    const size = onTarget ? 18 : 15;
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
    const pathD = 'M ' + sx.toFixed(1) + ' ' + sy.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + (ex - tx * 4).toFixed(1) + ' ' + (ey - ty * 4).toFixed(1);
    d.aimShadow.setAttribute('d', pathD);
    d.aimPath.setAttribute('d', pathD);
    d.aimDot.setAttribute('cx', sx.toFixed(1));
    d.aimDot.setAttribute('cy', sy.toFixed(1));
    d.aimHead.setAttribute('points', pts);
  }

  function onRootPointerDown(e) {
    if (uiIsBrowser()) crSfx.unlock();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const card = e.target && e.target.closest ? e.target.closest('.cr-hand-card[data-cr-index]') : null;
    if (!card) return;
    const run = UI.run;
    if (!run || run.stage !== 'battle' || !run.battle) return;
    const p = activePlayer(run.battle);
    if (!p || p.auto) return;
    if (card.disabled) return;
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
        crSfxPlay('select');
      } else {
        const rect = d.cardEl.getBoundingClientRect();
        const ghost = d.cardEl.cloneNode(true);
        ghost.classList.remove('cr-hand-card');
        ghost.classList.add('cr-drag-ghost');
        ghost.removeAttribute('data-cr-index');
        ghost.removeAttribute('disabled');
        ghost.removeAttribute('data-cr-action');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.width = rect.width + 'px';
        (root || document.body).appendChild(ghost);
        positionDragGhost(ghost, d.x, d.y);
        d.ghost = ghost;
        d.cardEl.classList.add('dragging-source');
        if (root) root.classList.add('cr-dragging', 'cr-drag-' + d.kind);
        crSfxPlay('select');
      }
    }
    if (e.cancelable) e.preventDefault();
    if (d.ghost) positionDragGhost(d.ghost, d.x, d.y);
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
      } else if (under && under.closest && under.closest('.cr-active-panel')) {
        const B = UI.run && UI.run.battle;
        const p = B ? activePlayer(B) : null;
        if (p && !p.down) targetId = p.id;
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
        if (!inHand) uiToast(kind === 'enemy' ? '把攻击牌拖到敌人身上打出' : '把这张牌拖到队友身上打出');
        return;
      }
      res = playCard(run, index, targetId);
      if (!res || !res.ok) { uiToast((res && res.error) || '无法打出'); return; }
    } else {
      if (!dropReady) return;
      res = playCard(run, index);
      if (!res || !res.ok) { uiToast((res && res.error) || '无法打出'); return; }
    }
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
    if (uiIsBrowser() && window.LidoushaLeaderboard && typeof window.LidoushaLeaderboard.showResult === 'function') {
      const diff = DIFFS[run.difficulty] || DIFFS.normal;
      const R2 = run.result;
      const stats = [
        { label: '最终得分', value: R2.score },
        { label: '难度', value: diff.name + ' ×' + diff.score },
        { label: '模式', value: R2.players + ' 人 ×' + R2.modeFactor },
        { label: '远征进度', value: '第 ' + R2.act + ' 幕 · ' + R2.actName },
        { label: '击败首领', value: R2.bosses },
        { label: '战斗胜利', value: R2.battles },
        { label: '累计金币', value: R2.goldEarned },
      ];
      try {
        window.LidoushaLeaderboard.showResult({
          game: 'card_rogue',
          icon: '🃏',
          heading: R2.victory ? '远征成功！三幕通关' : '远征结束',
          badge: R2.victory ? '胜利' : '止步 · ' + R2.actName,
          score: R2.score,
          stats: stats,
          restartText: '再来一局',
          extra: {
            diff: R2.difficulty, players: R2.players, act: R2.act,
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
    UI.upgradeOpen = false;
    UI.shownResultFor = null;
    renderCurrent();
  }

  // ---------------------------------------------------------------------------
  // 大厅：房间号 / 座位 / 职业 / 托管 / 房主权限 / 难度 / 出发
  // ---------------------------------------------------------------------------
  function renderLobby() {
    const room = UI.room;
    const viewer = room.viewerId;
    const isHost = viewer === room.hostId;
    const diff = DIFFS[room.difficulty] || DIFFS.normal;
    let html = '<div class="cr-shell cr-lobby">';
    html += '<div class="cr-lobby-head">';
    html += '<div class="cr-lobby-title">';
    html += '<h2>🃏 豆沙牌局 · 表情包远征</h2>';
    html += '<p class="cr-sub">肉鸽卡牌闯关：三幕地图、四大职业、66 张卡牌、遗物与奇遇，支持 1–4 人同屏合作。</p>';
    html += '</div>';
    html += '<div class="cr-room-box">';
    html += '<span class="cr-room-code">房间号 <b>' + esc(room.code) + '</b></span>';
    html += '<button type="button" class="cr-btn small' + (isHost ? '' : ' cr-locked') + '" data-cr-action="new-code" title="仅房主可重新生成房间号">换房间号</button>';
    html += '</div>';
    html += '</div>';

    html += '<div class="cr-lobby-grid">';

    // 座位区
    html += '<div class="cr-lobby-seats">';
    html += '<div class="cr-sec-title">队伍座位（' + room.seats.length + '/4）<span class="cr-sec-hint">房主可添加本地玩家、设置托管与调整难度</span></div>';
    html += '<div class="cr-seats">';
    for (let i = 0; i < 4; i++) {
      const seat = room.seats[i];
      if (seat) html += renderSeat(seat, room, isHost);
      else {
        const canAdd = isHost && room.seats.length < 4 && i === room.seats.length;
        if (i === room.seats.length) {
          html += '<div class="cr-seat cr-seat-empty">';
          html += '<div class="cr-empty-plus">＋</div>';
          html += '<div class="cr-empty-text">空座位</div>';
          html += '<button type="button" class="cr-btn small' + (canAdd ? '' : ' cr-locked') + '" data-cr-action="add-player" title="' + (isHost ? '添加一名本地玩家（默认托管）' : '只有房主可以添加本地玩家') + '">添加本地玩家</button>';
          html += '</div>';
        }
      }
    }
    html += '</div>';

    // 视角切换（演示房主权限）
    html += '<div class="cr-viewer-bar">';
    html += '<span class="cr-viewer-label">操作视角（演示权限）：</span>';
    room.seats.forEach(function (s) {
      const on = s.id === viewer;
      html += '<button type="button" class="cr-viewer-btn' + (on ? ' active' : '') + '" data-cr-action="switch-viewer" data-id="' + s.id + '">' + (s.id === room.hostId ? '👑 ' : '') + esc(s.name) + (on ? '（当前）' : '') + '</button>';
    });
    html += '</div>';

    html += '</div>'; // seats col

    // 右侧设置
    html += '<div class="cr-lobby-side">';
    html += '<div class="cr-panel cr-diff-panel">';
    html += '<div class="cr-sec-title">难度<span class="cr-sec-hint">仅房主可调整</span></div>';
    html += '<div class="cr-diffs">';
    Object.keys(DIFFS).forEach(function (id) {
      const d = DIFFS[id];
      const on = room.difficulty === id;
      html += '<button type="button" class="cr-diff' + (on ? ' active' : '') + '" data-cr-action="set-diff" data-diff="' + id + '">';
      html += '<span class="cr-diff-name">' + esc(d.name) + ' <em>×' + d.score + '</em></span>';
      html += '<span class="cr-diff-desc">' + esc(d.desc) + '</span>';
      html += '<span class="cr-diff-meta">初始金币 ' + d.startGold + '</span>';
      html += '</button>';
    });
    html += '</div>';
    html += '</div>';

    html += '<div class="cr-panel cr-start-panel">';
    html += '<div class="cr-start-info">';
    html += '<div>当前房主：<b>' + esc(playerLabel({ players: room.seats }, room.hostId)) + '</b>' + (isHost ? '（你）' : '（仅房主可开始远征）') + '</div>';
    html += '<div>队伍：' + room.seats.map(function (s) { return esc(s.name) + '·' + classOf(s.cls).short + (s.auto ? '(托管)' : ''); }).join('、') + '</div>';
    html += '<div>计分：原始分（战斗 + 金币等）× 难度 ×' + diff.score + ' × 人数系数；三幕通关额外 +1500</div>';
    html += '</div>';
    html += '<button type="button" class="cr-btn primary big' + (isHost ? '' : ' cr-locked') + '" data-cr-action="start-run">🚩 出发远征</button>';
    html += '</div>';
    html += '</div>'; // side

    html += '</div>'; // grid

    // 规则
    html += '<div class="cr-lobby-rules">';
    html += '<span>🎯 每回合 3 点能量，打出手牌或结束回合。</span>';
    html += '<span>🃏 战斗胜利选牌或跳过（+10 金币），精英掉遗物，首领通关进入下一幕。</span>';
    html += '<span>🤖 队员默认由 AI 托管，可随时在战斗或大厅切换；多人时房主权限用于演示同屏配合。</span>';
    html += '</div>';
    html += '</div>';
    return html;
  }

  function renderSeat(seat, room, isHost) {
    const viewer = room.viewerId;
    const canEdit = viewer === room.hostId || viewer === seat.id;
    const cls = classOf(seat.cls);
    const isHostSeat = seat.id === room.hostId;
    let html = '<div class="cr-seat' + (isHostSeat ? ' is-host' : '') + (viewer === seat.id ? ' is-viewer' : '') + '">';
    html += '<div class="cr-seat-top">';
    html += imgEmote(cls.emote, 'cr-seat-avatar', cls.name);
    html += '<div class="cr-seat-id">';
    html += '<input type="text" class="cr-name-input" data-cr-rename="' + seat.id + '" maxlength="12" value="' + esc(seat.name) + '" aria-label="玩家昵称"' + (canEdit ? '' : ' disabled') + '>';
    html += '<div class="cr-seat-badges">' + (isHostSeat ? '<span class="cr-badge host">👑 房主</span>' : '') + '<span class="cr-badge">' + (seat.id === viewer ? '当前视角' : '玩家 ' + seat.id) + '</span></div>';
    html += '</div>';
    html += '</div>';
    html += '<div class="cr-class-row">';
    html += '<button type="button" class="cr-class-arrow' + (canEdit ? '' : ' cr-locked') + '" data-cr-action="cycle-class" data-id="' + seat.id + '" data-dir="-1" aria-label="上一个职业">◀</button>';
    html += '<div class="cr-class-mid"><span class="cr-class-name" style="color:' + esc(cls.color) + '">' + esc(cls.name) + '</span><span class="cr-class-hp">HP ' + cls.hp + '</span></div>';
    html += '<button type="button" class="cr-class-arrow' + (canEdit ? '' : ' cr-locked') + '" data-cr-action="cycle-class" data-id="' + seat.id + '" data-dir="1" aria-label="下一个职业">▶</button>';
    html += '</div>';
    html += '<div class="cr-class-desc">' + esc(cls.desc) + '</div>';
    html += '<div class="cr-seat-actions">';
    html += '<button type="button" class="cr-btn small' + (seat.auto ? ' on' : '') + (isHost ? '' : ' cr-locked') + '" data-cr-action="toggle-auto" data-id="' + seat.id + '" title="' + (isHost ? '切换该座位是否由 AI 托管' : '只有房主可以设置托管') + '">托管：' + (seat.auto ? '开' : '关') + '</button>';
    if (!isHostSeat && isHost) {
      html += '<button type="button" class="cr-btn small" data-cr-action="transfer-host" data-id="' + seat.id + '">移交房主</button>';
      html += '<button type="button" class="cr-btn small danger" data-cr-action="kick" data-id="' + seat.id + '">踢出</button>';
    }
    if (room.seats.length > 1 && (isHost || viewer === seat.id)) {
      html += '<button type="button" class="cr-btn small danger" data-cr-action="leave" data-id="' + seat.id + '">' + (seat.id === viewer ? '离开' : '移出') + '</button>';
    }
    html += '</div>';
    html += '</div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 远征顶部 HUD
  // ---------------------------------------------------------------------------
  function renderRunHud(run) {
    const diff = DIFFS[run.difficulty] || DIFFS.normal;
    const act = currentAct(run);
    const score = finalScoreOf(run);
    const n = run.players.length;
    const modeFactor = MODE_FACTOR[n] || 1;
    const fx = UI.fx && !UI.fx._used ? UI.fx : null;
    let html = '<div class="cr-hud">';
    html += '<div class="cr-hud-row cr-hud-main">';
    html += '<div class="cr-hud-brand"><span class="cr-hud-sigil" aria-hidden="true">🃏</span><div class="cr-hud-brand-text"><span class="cr-hud-title">豆沙牌局</span><span class="cr-hud-sub">房间 ' + esc(UI.room ? UI.room.code : '') + '</span></div></div>';
    html += '<div class="cr-hud-stats">';
    html += '<span class="cr-chip cr-act-chip">第 ' + run.act + ' 幕 · ' + esc(act.short) + '</span>';
    html += '<span class="cr-chip cr-floor-chip">进度 ' + Math.min(run.step + 1, act.steps + 1) + '/' + (act.steps + 1) + '</span>';
    html += '<span class="cr-chip cr-score">得分 <b>' + score + '</b></span>';
    html += '<span class="cr-chip cr-gold">💰 <b>' + run.gold + '</b></span>';
    html += '<span class="cr-chip cr-diff-chip">' + esc(diff.name) + ' ×' + diff.score + '</span>';
    html += '<span class="cr-chip cr-mode-chip">' + n + '人团 ×' + modeFactor + '</span>';
    html += '</div>';
    html += '<div class="cr-hud-actions">';
    html += '<button type="button" class="cr-btn small" data-cr-action="open-deck">🃏 牌组</button>';
    html += '<button type="button" class="cr-btn small" data-cr-action="open-relics">🎁 遗物 ' + run.relics.length + '</button>';
    html += '</div>';
    html += '</div>';
    html += '<div class="cr-hud-row cr-hud-subrow">';
    html += '<div class="cr-party">';
    run.players.forEach(function (p, idx) {
      const cls = classOf(p.cls);
      const pct = Math.max(0, Math.min(100, Math.round((p.hp / Math.max(1, p.maxHp)) * 100)));
      const dead = p.hp <= 0;
      const canTarget = UI.run && UI.run.stage === 'battle' && UI.pendingCard && UI.pendingCard.kind === 'ally';
      const hitDmg = fx && fx.hitsPlayer && fx.hitsPlayer[p.id] ? fx.hitsPlayer[p.id] : 0;
      html += '<div class="cr-party-chip' + (dead ? ' down' : '') + (canTarget ? ' targetable' : '') + (hitDmg ? ' cr-fx-chip-hit' : '') + '" data-id="' + p.id + '"' + (canTarget ? ' data-cr-action="ally-target" role="button" tabindex="0"' : '') + '>';
      if (hitDmg) html += '<span class="cr-float-dmg small">-' + hitDmg + '</span>';
      html += '<span class="cr-party-frame" style="border-color:' + esc(cls.color) + '">' + imgEmote(cls.emote, 'cr-party-avatar', cls.name) + '</span>';
      html += '<div class="cr-party-info">';
      html += '<div class="cr-party-line"><span class="cr-party-name">' + esc(p.name) + '</span><span class="cr-party-cls" style="color:' + esc(cls.color) + '">' + esc(cls.short) + '</span>' + (p.auto ? '<span class="cr-mini-tag">托管</span>' : '') + (dead ? '<span class="cr-mini-tag down">倒地</span>' : '') + '</div>';
      html += '<div class="cr-hpbar"><i style="width:' + pct + '%;background:linear-gradient(90deg,#b7342e,#e05a4c)"></i><span class="cr-hpbar-text">' + Math.max(0, p.hp) + ' / ' + p.maxHp + '</span></div>';
      html += '</div>';
      if (idx === 0) html += '';
      html += '</div>';
    });
    html += '</div>';
    if (run.relics && run.relics.length) {
      html += '<div class="cr-hud-relics" aria-label="已拥有遗物">';
      run.relics.slice(0, 10).forEach(function (id) {
        const r = RELICS[id];
        if (r) html += '<span class="cr-hud-relic" title="' + esc(r.name + '：' + r.desc) + '">' + imgEmote(r.emote, 'cr-hud-relic-img', r.name) + '</span>';
      });
      if (run.relics.length > 10) html += '<span class="cr-hud-relic more">+' + (run.relics.length - 10) + '</span>';
      html += '</div>';
    }
    html += '</div>';
    html += '</div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 地图 / 选路
  // ---------------------------------------------------------------------------
  function renderMap(run) {
    const act = currentAct(run);
    const bossKey = (run.bossByAct && run.bossByAct[run.act]) || act.boss;
    const bossDef = ENEMIES[bossKey];
    let html = '<div class="cr-map">';
    html += '<div class="cr-act-banner">';
    html += '<div class="cr-act-title">' + esc(act.name) + '</div>';
    html += '<div class="cr-act-intro">' + esc(act.intro) + '</div>';
    html += '</div>';
    if (run.notice && run.notice.text) html += '<div class="cr-notice">📣 ' + esc(run.notice.text) + '</div>';

    // 进度点
    html += '<div class="cr-progress">';
    for (let i = 0; i < act.steps; i++) {
      const state = i < run.step ? 'done' : i === run.step ? 'now' : 'todo';
      html += '<span class="cr-progress-dot ' + state + '">' + (i < run.step ? '✓' : (i + 1)) + '</span>';
    }
    html += '<span class="cr-progress-dot boss' + (run.step >= act.steps ? ' now' : '') + '">👑</span>';
    html += '</div>';

    html += '<div class="cr-map-prompt">选择下一步要前往的节点：</div>';
    html += '<div class="cr-choices">';
    (run.choices || []).forEach(function (c, i) {
      const meta = NODE_META[c.type] || { icon: '❔', name: c.type, desc: '' };
      let desc = meta.desc;
      if (c.type === 'boss' && bossDef) desc += '：' + bossDef.name;
      html += '<button type="button" class="cr-choice cr-choice-' + esc(c.type) + '" data-cr-action="choose-node" data-index="' + i + '">';
      html += '<span class="cr-choice-icon">' + meta.icon + '</span>';
      html += '<span class="cr-choice-name">' + esc(meta.name) + '</span>';
      html += '<span class="cr-choice-desc">' + esc(desc) + '</span>';
      html += '</button>';
    });
    html += '</div>';
    html += '<div class="cr-map-foot">当前队伍：' + run.players.map(function (p) { return esc(p.name) + '（' + classOf(p.cls).short + ' ' + p.hp + '/' + p.maxHp + '）'; }).join('、') + '</div>';
    html += '<div class="cr-rules-small">计分提示：最终得分 = 原始分 × 难度系数 × 人数系数；通关额外 +1500。普通/精英/首领战与金币均计入原始分。</div>';
    html += '</div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 卡牌 / 遗物通用渲染
  // ---------------------------------------------------------------------------
  function renderCard(cardId, upgraded, o) {
    o = o || {};
    const def = CARDS[cardId];
    if (!def) return '';
    const inst = { id: cardId, upgraded: !!upgraded };
    const cost = o.cost != null ? o.cost : cardInstBaseCost(inst);
    const flavor = def.flavor || '';
    const clsDef = def.cls === 'neutral' ? null : CLASSES[def.cls];
    const clsName = def.cls === 'neutral' ? '中立' : (CLASSES[def.cls] ? CLASSES[def.cls].short : def.cls);
    const tag = o.tag || 'div';
    const classes = ['cr-card', 'rarity-' + def.rarity, 'type-' + def.type];
    if (o.playable === false) classes.push('unplayable');
    if (o.selected) classes.push('selected');
    if (o.disabled) classes.push('disabled');
    if (o.compact) classes.push('compact');
    if (o.extraClass) classes.push(o.extraClass);
    const attrs = [];
    if (tag === 'button') attrs.push('type="button"');
    if (!o.disabled && tag === 'button') attrs.push('tabindex="0"');
    if (o.action) attrs.push('data-cr-action="' + o.action + '"');
    if (o.actionAttrs) attrs.push(o.actionAttrs);
    if (o.disabled) attrs.push('disabled');
    const titleText = [o.title, flavor].filter(Boolean).join(' · ');
    if (titleText) attrs.push('title="' + esc(titleText) + '"');
    let html = '<' + tag + ' class="' + classes.join(' ') + '" ' + attrs.join(' ') + '>';
    html += '<div class="cr-card-top"><span class="cr-card-cost">' + esc(String(o.costText != null ? o.costText : cost)) + '</span><span class="cr-card-cls"' + (clsDef ? ' style="color:' + esc(clsDef.color) + '"' : '') + '>' + esc(clsName) + '</span></div>';
    html += '<div class="cr-card-art">' + imgEmote(def.emote, 'cr-card-img', def.name) + '</div>';
    html += '<div class="cr-card-name">' + esc(cardInstName(inst)) + '</div>';
    html += '<div class="cr-card-type">' + esc((RARITY_NAMES[def.rarity] || '') + ' · ' + (TYPE_NAMES[def.type] || def.type) + (def.exhaust || def.type === 'power' ? ' · 消耗' : '')) + '</div>';
    html += '<div class="cr-card-desc">' + esc(cardInstDesc(inst)) + '</div>';
    if (flavor) html += '<div class="cr-card-flavor">' + esc(flavor) + '</div>';
    if (o.ownerLabel) html += '<div class="cr-card-owner">' + esc(o.ownerLabel) + '</div>';
    if (o.price != null) html += '<div class="cr-card-price">💰 ' + o.price + '</div>';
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
    if (o.selected) attrs.push('data-selected="1"');
    if (o.disabled) attrs.push('disabled');
    let html = '<' + tag + ' class="cr-relic rarity-' + esc(r.rarity || 'common') + (o.selected ? ' selected' : '') + (o.disabled ? ' disabled' : '') + (o.small ? ' small' : '') + '" ' + attrs.join(' ') + '>';
    html += '<div class="cr-relic-art">' + imgEmote(r.emote, 'cr-relic-img', r.name) + '</div>';
    html += '<div class="cr-relic-body"><div class="cr-relic-name">' + esc(r.name) + '<span class="cr-relic-rarity">' + esc(r.rarity === 'starter' ? '初始' : r.rarity === 'boss' ? '首领' : r.rarity === 'rare' ? '稀有' : r.rarity === 'uncommon' ? '精良' : '普通') + '</span></div>';
    html += '<div class="cr-relic-desc">' + esc(r.desc) + '</div>';
    if (o.price != null) html += '<div class="cr-relic-price">💰 ' + o.price + '</div>';
    html += '</div></' + tag + '>';
    return html;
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
    else body = '<div class="cr-panel">正在整理牌局…</div>';
    return '<div class="cr-shell cr-run cr-stage-' + esc(run.stage) + ' cr-act-' + run.act + '">' + renderRunHud(run) + '<div class="cr-main">' + body + '</div></div>';
  }

  // ---------------------------------------------------------------------------
  // 战斗
  // ---------------------------------------------------------------------------
  function statusTags(p) {
    const out = [];
    if (p.block > 0) out.push('<span class="cr-stat block">🛡️ ' + p.block + '</span>');
    if (p.poison > 0) out.push('<span class="cr-stat poison">☠️ ' + p.poison + '</span>');
    if (p.weak > 0) out.push('<span class="cr-stat weak">🌀 虚弱 ' + p.weak + '</span>');
    if (p.vulnerable > 0) out.push('<span class="cr-stat vuln">💔 易伤 ' + p.vulnerable + '</span>');
    if (p.stun > 0) out.push('<span class="cr-stat stun">💫 眩晕 ' + p.stun + '</span>');
    if (p.strength > 0) out.push('<span class="cr-stat str">💪 力量 ' + p.strength + '</span>');
    if (p.dex > 0) out.push('<span class="cr-stat dex">✨ 敏捷 ' + p.dex + '</span>');
    if (p.thorns > 0) out.push('<span class="cr-stat thorns">🌵 荆棘 ' + p.thorns + '</span>');
    if (p.phase && p.phase >= 2) out.push('<span class="cr-stat phase">😡 狂暴</span>');
    return out.join('');
  }

  function renderEnemy(B, e, fx) {
    const info = enemyIntentInfo(B, e);
    const alive = e.hp > 0;
    const pct = Math.max(0, Math.min(100, Math.round((e.hp / Math.max(1, e.maxHp)) * 100)));
    const targetable = alive && UI.pendingCard && UI.pendingCard.kind === 'enemy';
    const hitDmg = fx && fx.hitsEnemy && fx.hitsEnemy[e.id] ? fx.hitsEnemy[e.id] : 0;
    const enemyAtt = fx && fx.enemyAttackers && fx.enemyAttackers[e.id];
    let intentHtml = '';
    if (alive) {
      let label = info ? info.label : '';
      if (!label) label = e.stun > 0 ? '💫 眩晕中' : '…';
      let targetTxt = '';
      if (info) {
        if (info.aoe) targetTxt = '全体';
        else if (info.targetName) targetTxt = info.targetName;
      }
      intentHtml = '<div class="cr-intent' + (info && info.isAttack ? ' attack' : '') + '">';
      intentHtml += '<span class="cr-intent-label">' + esc(label) + '</span>';
      if (targetTxt) intentHtml += '<span class="cr-intent-target">→ ' + esc(targetTxt) + '</span>';
      intentHtml += '</div>';
    } else {
      intentHtml = '<div class="cr-intent dead">已击败</div>';
    }
    let html = '<button type="button" class="cr-enemy' + (alive ? '' : ' dead') + (targetable ? ' targetable' : '') + (e.boss ? ' boss' : '') + (e.elite ? ' elite' : '') + (hitDmg ? ' cr-fx-hit' : '') + (enemyAtt ? ' cr-fx-enemy-attack' : '') + '" data-cr-action="enemy-target" data-id="' + e.id + '"' + (alive ? '' : ' disabled') + '>';
    if (hitDmg) html += '<span class="cr-float-dmg enemy">-' + hitDmg + '</span>';
    html += '<div class="cr-enemy-intent">' + intentHtml + '</div>';
    html += '<div class="cr-enemy-art">' + imgEmote(e.emote, 'cr-enemy-img', e.name) + '</div>';
    html += '<div class="cr-enemy-head">';
    html += '<span class="cr-enemy-name">' + esc(e.name) + '</span>';
    html += (e.boss ? '<span class="cr-tag boss">首领</span>' : e.elite ? '<span class="cr-tag elite">精英</span>' : '');
    html += '</div>';
    html += '<div class="cr-hpbar enemy"><i style="width:' + pct + '%"></i><span class="cr-hpbar-text">' + e.hp + ' / ' + e.maxHp + '</span></div>';
    html += '<div class="cr-enemy-status">' + statusTags(e) + '</div>';
    html += '</button>';
    return html;
  }

  function renderBattle(run) {
    const B = run.battle;
    if (!B) return '<div class="cr-panel">战斗数据缺失</div>';
    let p = activePlayer(B);
    // 清理失效的目标选择
    if (UI.pendingCard) {
      if (!p || !p.hand[UI.pendingCard.index]) UI.pendingCard = null;
    }
    const autoActive = !!(p && p.auto);
    const fx = UI.fx && !UI.fx._used ? UI.fx : null;
    if (fx) fx._used = true;
    const kindLabel = B.kind === 'boss' ? '首领战' : B.kind === 'elite' ? '精英战' : '战斗';
    let html = '<div class="cr-battle cr-battle-' + esc(B.kind) + '">';

    html += '<div class="cr-battle-head">';
    html += '<span class="cr-round">第 ' + B.round + ' 轮</span>';
    html += '<span class="cr-kind-tag ' + esc(B.kind) + '">' + kindLabel + '</span>';
    if (p) html += '<span class="cr-turn-player">当前行动：<b>' + esc(p.name) + '</b>' + (p.auto ? ' <em class="cr-auto-tag">AI 托管中…</em>' : '') + '</span>';
    else html += '<span class="cr-turn-player">等待结算…</span>';
    html += '<span class="cr-spacer"></span>';
    if (p) {
      html += '<button type="button" class="cr-btn small' + (p.auto ? ' on' : '') + '" data-cr-action="toggle-auto-active">' + (p.auto ? '接管操作' : '托管本回合') + '</button>';
    }
    html += '</div>';

    html += '<div class="cr-arena' + (fx && fx.anyEnemyAttack ? ' cr-fx-shake' : '') + '">';

    // 左侧：当前行动角色 + 战斗日志
    html += '<div class="cr-arena-left">';
    if (p) {
      const cls = classOf(p.cls);
      const pct = Math.max(0, Math.min(100, Math.round((p.hp / Math.max(1, p.maxHp)) * 100)));
      const activeHit = fx && fx.hitsPlayer && fx.hitsPlayer[p.id] ? fx.hitsPlayer[p.id] : 0;
      const attackType = fx && fx.playerAttackers ? fx.playerAttackers[p.id] : null;
      const animCls = attackType === 'attack' ? ' cr-fx-player-attack' : (attackType === 'cast' ? ' cr-fx-cast' : '');
      const standee = standeeFor(p.cls, p.idx);
      html += '<div class="cr-active-wrap' + (activeHit ? ' cr-fx-hit' : '') + '">';
      if (activeHit) html += '<span class="cr-float-dmg">-' + activeHit + '</span>';
      html += '<div class="cr-active-panel' + (autoActive ? ' is-auto' : '') + animCls + '">';
      html += '<div class="cr-active-head"><div class="cr-active-name">' + esc(p.name) + '<span class="cr-active-cls" style="color:' + esc(cls.color) + '">' + esc(cls.name) + '</span>' + (p.auto ? '<span class="cr-mini-tag">托管</span>' : '') + '</div></div>';
      html += '<div class="cr-active-figure" style="--cls-color:' + esc(cls.color) + '">' + imgEmote(standee, 'cr-active-standee', cls.name + '立绘') + '</div>';
      html += '</div>';
      html += '<div class="cr-active-hp"><div class="cr-hpbar big"><i style="width:' + pct + '%"></i><span class="cr-hpbar-text">❤ ' + p.hp + ' / ' + p.maxHp + '</span></div></div>';
      html += '<div class="cr-active-status">' + (playerStatusTags(p) || '<span class="cr-stat none">无状态</span>') + '</div>';
      html += '</div>';
    } else {
      html += '<div class="cr-active-panel"><div class="cr-active-info"><div class="cr-active-name">本回合无人可行动</div></div></div>';
    }
    html += '<div class="cr-battle-log-wrap"><div class="cr-log-title">📜 战斗记录</div><div class="cr-battle-log" id="cr-battle-log">';
    (B.log || []).slice(-60).forEach(function (line) {
      html += '<div class="cr-log-line">' + esc(line) + '</div>';
    });
    html += '</div></div>';
    html += '</div>';

    // 右侧：敌人
    html += '<div class="cr-arena-right"><div class="cr-enemies">';
    B.enemies.forEach(function (e) { html += renderEnemy(B, e, fx); });
    html += '</div></div>';

    html += '</div>'; // arena

    // 底部手牌区：能量球 / 手牌 / 结束回合与牌堆
    html += '<div class="cr-hand-wrap' + (autoActive ? ' is-auto' : '') + '">';
    html += '<div class="cr-hand-left">';
    if (p) {
      html += '<div class="cr-energy-orb" title="能量：每回合恢复 3 点"><span class="cr-energy-orb-num">' + p.energy + '</span><span class="cr-energy-orb-label">能量</span></div>';
      html += '<span class="cr-pile cr-pile-draw">🂠 抽牌堆 <b>' + p.drawPile.length + '</b></span>';
    }
    html += '</div>';

    html += '<div class="cr-hand-center">';
    if (p && UI.pendingCard) {
      const pc = UI.pendingCard;
      const inst = p.hand[pc.index];
      const nm = inst ? cardInstName(inst) : '卡牌';
      const want = pc.kind === 'enemy' ? '点击一个敌人作为目标' : '点击一名队友（上方队伍栏高亮）作为目标';
      html += '<div class="cr-target-bar"><span>🎯 「' + esc(nm) + '」：' + want + '</span><button type="button" class="cr-btn small" data-cr-action="cancel-target">取消</button></div>';
    } else if (p && p.auto) {
      html += '<div class="cr-auto-bar">🤖 <b>' + esc(p.name) + '</b> 正在托管出牌，可点击右上角「接管操作」手动控制。</div>';
    } else if (p) {
      html += '<div class="cr-hand-hint">按住卡牌拖动：攻击牌用箭头指向敌人' + (p.cls === 'brawler' ? '，攻击牌会累积连击' : p.cls === 'idol' ? '，每张牌都会积累粉丝' : p.cls === 'warlock' ? '，技能牌会积累灵感' : '，回合开始保留一半格挡') + '；其他牌向上拖出牌区</div>';
    }
    html += '<div class="cr-hand">';
    if (p) {
      if (!p.hand.length) html += '<div class="cr-hand-empty">手牌已打空，点击「结束回合」交给下一位或让敌人行动。</div>';
      p.hand.forEach(function (inst, i) {
        const cost = cardCost(run, p, inst);
        const playable = p.energy >= cost;
        const needTarget = targetRequirement(run, i);
        const selected = !!(UI.pendingCard && UI.pendingCard.index === i);
        html += renderCard(inst.id, inst.upgraded, {
          tag: 'button',
          cost: cost,
          playable: playable && !p.auto,
          selected: selected,
          disabled: p.auto,
          actionAttrs: 'data-cr-index="' + i + '"',
          extraClass: 'cr-hand-card',
          title: needTarget.kind === 'enemy' ? '拖动到敌人身上打出（需要选择一名敌人）' : needTarget.kind === 'ally' ? '拖动到队友身上打出（需要选择一名队友）' : '向上拖出牌区打出',
        });
      });
    }
    html += '</div>';
    html += '</div>'; // hand-center

    html += '<div class="cr-hand-right">';
    if (p) {
      html += '<button type="button" class="cr-btn primary cr-endturn" data-cr-action="end-turn" title="结束当前玩家的回合"' + (UI.pendingCard ? ' disabled' : '') + '><span>结束回合</span><small>END TURN</small></button>';
      html += '<div class="cr-battle-foot">';
      html += '<span class="cr-pile">🗑️ 弃牌 <b>' + p.discardPile.length + '</b></span>';
      html += '<span class="cr-pile">🔥 消耗 <b>' + p.exhaustPile.length + '</b></span>';
      html += '<span class="cr-pile">🃏 牌组 <b>' + (run.players[p.idx] ? run.players[p.idx].deck.length : 0) + '</b></span>';
      html += '</div>';
    }
    html += '</div>';

    html += '</div>'; // hand-wrap
    html += '</div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 奖励
  // ---------------------------------------------------------------------------
  function eligibleNames(run, cardId) {
    const ids = eligibleOwnersForCard(run, cardId);
    return ids.map(function (id) { return playerLabel(run, id); }).join(' / ');
  }

  function renderReward(run) {
    const R = run.reward;
    if (!R) return '';
    const kindName = R.boss ? '首领战胜利' : R.elite ? '精英战胜利' : '战斗胜利';
    let html = '<div class="cr-reward">';
    html += '<div class="cr-reward-head">';
    html += '<div><h3>🎉 ' + kindName + '</h3><div class="cr-reward-sub">本场原始分 +' + R.scoreGain + '（含金币 ' + R.gold + '） · 当前金币 ' + run.gold + '</div></div>';
    if (R.boss) html += '<div class="cr-boss-reward-tip">' + (run.act >= ACTS.length ? '最后一幕首领已击败，领取奖励后远征通关！' : '击败首领后进入下一幕') + '</div>';
    html += '</div>';

    if (R.relicOptions && R.relicOptions.length) {
      html += '<div class="cr-reward-section">';
      html += '<div class="cr-sec-title">' + (R.relicOptions.length > 1 ? '选择一件首领遗物' : '获得遗物') + (R.relicTaken ? '（已领取）' : '') + '</div>';
      html += '<div class="cr-relic-choices">';
      R.relicOptions.forEach(function (id, i) {
        const taken = R.relicTaken && R.pickedRelicIndex === i;
        const dis = R.relicTaken && !taken;
        html += renderRelicTile(id, { tag: 'button', action: 'reward-relic', actionAttrs: 'data-index="' + i + '"', selected: taken, disabled: dis });
      });
      html += '</div></div>';
    }

    html += '<div class="cr-reward-section">';
    html += '<div class="cr-sec-title">选择一张卡牌加入牌组' + (R.cardPicked ? (R.cardSkipped ? '（已跳过，+10 金币）' : '（已选择）') : '') + '<span class="cr-sec-hint">卡牌只能给对应职业或中立适用者</span></div>';
    html += '<div class="cr-card-choices">';
    R.cardOptions.forEach(function (opt, i) {
      const def = CARDS[opt.cardId];
      const picked = R.cardPicked && !R.cardSkipped && R.pickedIndex === i;
      const dis = R.cardPicked;
      const eligible = eligibleOwnersForCard(run, opt.cardId);
      html += renderCard(opt.cardId, opt.upgraded, {
        tag: 'button',
        action: 'reward-card',
        actionAttrs: 'data-index="' + i + '"',
        selected: picked,
        disabled: dis,
        ownerLabel: '适用：' + eligible.map(function (id) { return playerLabel(run, id); }).join(' / '),
      });
    });
    html += '</div>';
    html += '<div class="cr-reward-actions">';
    if (!R.cardPicked) {
      html += '<button type="button" class="cr-btn" data-cr-action="reward-skip">跳过卡牌（+10 金币）</button>';
    } else if (R.cardSkipped) {
      html += '<span class="cr-reward-picked">已跳过选牌，获得 10 金币。</span>';
    } else if (R.pickedCard) {
      html += '<span class="cr-reward-picked">已获得「' + esc(cardInstName({ id: R.pickedCard.cardId, upgraded: R.pickedCard.upgraded })) + '」→ ' + esc(playerLabel(run, R.pickedCard.ownerId)) + '</span>';
    }
    const canContinue = R.cardPicked && (!(R.relicOptions && R.relicOptions.length) || R.relicTaken);
    html += '<button type="button" class="cr-btn primary' + (canContinue ? '' : ' cr-locked') + '" data-cr-action="reward-continue"' + (canContinue ? '' : ' disabled') + '>继续远征 →</button>';
    html += '</div>';
    if (!canContinue) html += '<div class="cr-reward-hint">' + (!R.cardPicked ? '请先选择一张卡牌或跳过。' : '请先选择一件遗物。') + '</div>';
    html += '</div>';
    html += '</div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 结算画面（排行榜结算弹窗之外的页内兜底）
  // ---------------------------------------------------------------------------
  function renderResult(run) {
    const R = run.result;
    if (!R) return '';
    const diff = DIFFS[R.difficulty] || DIFFS.normal;
    let html = '<div class="cr-result ' + (R.victory ? 'win' : 'lose') + '">';
    html += '<div class="cr-result-icon">' + (R.victory ? '🏆' : '💤') + '</div>';
    html += '<h2>' + (R.victory ? '远征成功！' : '远征结束') + '</h2>';
    html += '<div class="cr-result-score">最终得分 <b>' + R.score + '</b></div>';
    html += '<div class="cr-result-grid">';
    html += '<div><span>难度</span><b>' + esc(diff.name) + ' ×' + R.diffFactor + '</b></div>';
    html += '<div><span>模式</span><b>' + R.players + ' 人 ×' + R.modeFactor + '</b></div>';
    html += '<div><span>远征进度</span><b>第 ' + R.act + ' 幕 · ' + esc(R.actName) + '</b></div>';
    html += '<div><span>击败首领</span><b>' + R.bosses + ' / 3</b></div>';
    html += '<div><span>战斗胜利</span><b>' + R.battles + ' 场</b></div>';
    html += '<div><span>累计金币</span><b>' + R.goldEarned + '</b></div>';
    html += '</div>';
    html += '<div class="cr-result-team">' + R.names.map(function (nm, i) { return esc(nm) + '（' + classOf(R.classes[i]).short + '）'; }).join('、') + '</div>';
    html += '<div class="cr-result-actions"><button type="button" class="cr-btn primary big" data-cr-action="back-lobby">返回大厅</button></div>';
    html += '<div class="cr-result-note">如果排行榜结算弹窗没有出现，可点击上方按钮返回大厅；分数已记录到本机最高分。</div>';
    html += '</div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 奇遇事件
  // ---------------------------------------------------------------------------
  function renderEvent(run) {
    const st = run.event;
    if (!st) return '<div class="cr-panel">事件不存在</div>';
    const ev = EVENT_MAP[st.id];
    if (!ev) return '<div class="cr-panel">未知事件</div>';
    let html = '<div class="cr-event">';
    html += '<div class="cr-event-art">' + imgEmote(ev.emote, 'cr-event-img', ev.name) + '</div>';
    html += '<div class="cr-event-body">';
    html += '<h3>' + esc(ev.name) + '</h3>';
    html += '<p class="cr-event-text">' + esc(ev.text) + '</p>';
    if (!st.done) {
      html += '<div class="cr-event-options">';
      ev.options.forEach(function (opt, i) {
        const noGold = opt.needGold && run.gold < opt.needGold;
        html += '<button type="button" class="cr-option" data-cr-action="event-option" data-index="' + i + '"' + (noGold ? ' disabled' : '') + '>';
        html += '<span class="cr-option-label">' + esc(opt.label) + (noGold ? ' <em class="cr-option-warn">金币不足</em>' : '') + '</span>';
        if (opt.hint) html += '<span class="cr-option-hint">' + esc(opt.hint) + '</span>';
        html += '</button>';
      });
      html += '</div>';
      html += '<div class="cr-event-foot">当前金币：💰 ' + run.gold + '</div>';
    } else {
      html += '<div class="cr-event-result">' + esc(st.result || '事件结算完成。') + '</div>';
      html += '<div class="cr-event-actions"><button type="button" class="cr-btn primary" data-cr-action="event-continue">继续远征 →</button></div>';
    }
    html += '</div></div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 商店
  // ---------------------------------------------------------------------------
  function renderShop(run) {
    const S = run.shop;
    if (!S) return '<div class="cr-panel">商店不存在</div>';
    const remCost = shopRemoveCost(run);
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
    html += '<div class="cr-shop-head">';
    html += '<div class="cr-shop-npc">' + imgEmote('card-rogue/npc-tony.webp', 'cr-shop-npc-img', '残Tony') + '<div class="cr-shop-npc-say"><b>残Tony</b><span>“' + esc(tonyLine) + '”</span></div></div>';
    html += '<div class="cr-shop-head-main"><h3>🛒 残Tony的披萨盘小店</h3><div class="cr-shop-sub">当前金币 💰 <b>' + run.gold + '</b> · 金币消费只扣余额，不影响已获得的原始分</div></div>';
    html += '<button type="button" class="cr-btn primary" data-cr-action="shop-leave">离开商店 →</button>';
    html += '</div>';

    if (UI.removeOpen) {
      html += '<div class="cr-remove-panel">';
      html += '<div class="cr-remove-head"><span>选择要精简（移除）的卡牌：花费 💰 ' + remCost + '</span><button type="button" class="cr-btn small" data-cr-action="shop-remove-cancel">取消</button></div>';
      html += renderDeckPicker(run, 'remove', 'shop-remove-pick');
      html += '</div>';
    }

    html += '<div class="cr-sec-title">卡牌（' + S.cards.length + '）<span class="cr-sec-hint">点击购买，多人时可选择交给哪位适用玩家</span></div>';
    html += '<div class="cr-shop-cards">';
    S.cards.forEach(function (it, i) {
      const optTxt = it.sold ? '已售出' + (it.ownerId ? ' → ' + playerLabel(run, it.ownerId) : '') : '适用：' + eligibleNames(run, it.cardId);
      html += renderCard(it.cardId, it.upgraded, {
        tag: 'button',
        action: 'shop-card',
        actionAttrs: 'data-index="' + i + '"',
        disabled: it.sold,
        price: it.price,
        ownerLabel: optTxt,
        extraClass: 'cr-shop-card',
      });
    });
    html += '</div>';

    html += '<div class="cr-shop-bottom">';
    html += '<div class="cr-shop-relics">';
    html += '<div class="cr-sec-title">遗物（全队共享）</div>';
    html += '<div class="cr-shop-relic-list">';
    S.relics.forEach(function (it, i) {
      const owned = run.relics.indexOf(it.id) >= 0;
      html += renderRelicTile(it.id, {
        tag: 'button',
        action: 'shop-relic',
        actionAttrs: 'data-index="' + i + '"',
        price: it.price,
        disabled: it.sold || owned,
        selected: it.sold,
      });
    });
    html += '</div></div>';
    html += '<div class="cr-shop-service">';
    html += '<div class="cr-sec-title">牌组精简服务</div>';
    if (S.removed) {
      html += '<div class="cr-service-done">已精简「' + esc(S.removedName || '') + '」（' + esc(S.removedOwner || '') + '），本次商店不能再删牌。</div>';
    } else {
      const canPay = run.gold >= remCost;
      html += '<div class="cr-service-desc">从任意玩家的牌组中移除一张牌，本次花费 💰 ' + remCost + '（之后每次 +20）。牌组至少保留 5 张。</div>';
      html += '<button type="button" class="cr-btn' + (canPay ? '' : ' cr-locked') + '" data-cr-action="shop-remove-open"' + (canPay ? '' : ' disabled') + '>精简一张牌（💰 ' + remCost + '）</button>';
      if (!canPay) html += '<div class="cr-service-hint">金币不足</div>';
    }
    html += '</div></div>';
    html += '</div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 休整点
  // ---------------------------------------------------------------------------
  function renderRest(run) {
    const info = run.restInfo;
    let html = '<div class="cr-rest">';
    html += '<div class="cr-rest-head"><div><h3>🏕️ 休整点</h3><div class="cr-rest-sub">团队休整片刻，三选一（离开后继续远征）</div></div></div>';
    if (!info || !info.done) {
      if (UI.upgradeOpen) {
        html += '<div class="cr-upgrade-panel">';
        html += '<div class="cr-remove-head"><span>选择一张未强化的卡牌进行顿悟强化：</span><button type="button" class="cr-btn small" data-cr-action="rest-upgrade-cancel">取消</button></div>';
        html += renderDeckPicker(run, 'upgrade', 'rest-upgrade-pick');
        html += '</div>';
      } else {
        html += '<div class="cr-rest-options">';
        html += '<button type="button" class="cr-rest-opt" data-cr-action="rest-heal"><span class="cr-rest-icon">😴</span><span class="cr-rest-name">好好休息</span><span class="cr-rest-desc">全队回复 30% 最大生命（有保温杯额外 +12）</span></button>';
        html += '<button type="button" class="cr-rest-opt" data-cr-action="rest-train"><span class="cr-rest-icon">💪</span><span class="cr-rest-name">体能特训</span><span class="cr-rest-desc">全队最大生命 +6，并回复 6 点生命</span></button>';
        html += '<button type="button" class="cr-rest-opt" data-cr-action="rest-upgrade-open"><span class="cr-rest-icon">✨</span><span class="cr-rest-name">顿悟强化</span><span class="cr-rest-desc">选择一张卡牌升级为强化版（数值/效果提升）</span></button>';
        html += '</div>';
      }
    } else {
      html += '<div class="cr-rest-result">' + esc(info.result || '休整完成。') + '</div>';
      html += '<div class="cr-rest-actions"><button type="button" class="cr-btn primary" data-cr-action="rest-continue">继续远征 →</button></div>';
    }
    html += '</div>';
    return html;
  }

  // 牌组选牌器：休整强化 / 商店删牌
  function renderDeckPicker(run, mode, action) {
    let html = '<div class="cr-deck-picker">';
    run.players.forEach(function (p) {
      const cls = classOf(p.cls);
      const cards = p.deck.slice().sort(function (a, b) { return a.uid - b.uid; });
      html += '<div class="cr-deck-group">';
      html += '<div class="cr-deck-group-title">' + imgEmote(cls.emote, 'cr-deck-mini', cls.name) + esc(p.name) + ' · ' + esc(cls.short) + '（' + cards.length + ' 张）</div>';
      html += '<div class="cr-deck-cards">';
      cards.forEach(function (inst) {
        const dis = mode === 'upgrade' && inst.upgraded;
        html += renderCard(inst.id, inst.upgraded, {
          tag: 'button',
          action: action,
          actionAttrs: 'data-owner="' + p.id + '" data-uid="' + inst.uid + '"',
          disabled: dis,
          compact: true,
          title: dis ? '已强化' : (mode === 'upgrade' ? '点击强化这张牌' : '点击移除这张牌'),
        });
      });
      html += '</div></div>';
    });
    html += '</div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 浮层：牌组一览 / 遗物一览 / 归属选择
  // ---------------------------------------------------------------------------
  function renderOverlay() {
    const run = UI.run;
    if (!run) return '';
    if (UI.overlay === 'relics') {
      let html = '<div class="cr-overlay" data-cr-action="close-overlay-bg"><div class="cr-overlay-panel">';
      html += '<div class="cr-overlay-head"><h3>🎁 遗物一览（全队共享 ' + run.relics.length + ' 件）</h3><button type="button" class="cr-btn small" data-cr-action="close-overlay">关闭</button></div>';
      html += '<div class="cr-relic-grid">';
      run.relics.forEach(function (id) { html += renderRelicTile(id, { small: true }); });
      html += '</div></div></div>';
      return html;
    }
    if (UI.overlay === 'deck') {
      const owner = run.players.find(function (p) { return p.id === UI.deckOwner; }) || run.players[0];
      UI.deckOwner = owner.id;
      let html = '<div class="cr-overlay" data-cr-action="close-overlay-bg"><div class="cr-overlay-panel">';
      html += '<div class="cr-overlay-head"><h3>🃏 牌组一览</h3><div class="cr-owner-tabs">';
      run.players.forEach(function (p) {
        html += '<button type="button" class="cr-owner-tab' + (p.id === owner.id ? ' active' : '') + '" data-cr-action="deck-owner" data-id="' + p.id + '">' + esc(p.name) + '（' + esc(classOf(p.cls).short) + '·' + p.deck.length + '）</button>';
      });
      html += '</div><button type="button" class="cr-btn small" data-cr-action="close-overlay">关闭</button></div>';
      html += '<div class="cr-deck-cards overlay">';
      owner.deck.slice().sort(function (a, b) { return a.uid - b.uid; }).forEach(function (inst) {
        html += renderCard(inst.id, inst.upgraded, { compact: true });
      });
      html += '</div></div></div>';
      return html;
    }
    return '';
  }

  function renderOwnerPick() {
    const op = UI.ownerPick;
    if (!op) return '';
    const run = UI.run;
    let html = '<div class="cr-overlay cr-owner-pick"><div class="cr-overlay-panel small">';
    html += '<div class="cr-overlay-head"><h3>' + esc(op.title || '选择归属') + '</h3></div>';
    html += '<div class="cr-owner-list">';
    op.eligible.forEach(function (pid) {
      const p = run.players.find(function (x) { return x.id === pid; });
      if (!p) return;
      const cls = classOf(p.cls);
      html += '<button type="button" class="cr-owner-btn" data-cr-action="owner-pick" data-id="' + p.id + '">';
      html += imgEmote(cls.emote, 'cr-owner-avatar', cls.name);
      html += '<span class="cr-owner-name">' + esc(p.name) + '<em>' + esc(cls.short) + ' · 牌组 ' + p.deck.length + ' 张</em></span>';
      html += '</button>';
    });
    html += '</div><div class="cr-owner-actions"><button type="button" class="cr-btn small" data-cr-action="owner-cancel">取消</button></div>';
    html += '</div></div>';
    return html;
  }

  // ---------------------------------------------------------------------------
  // 事件处理
  // ---------------------------------------------------------------------------
  function onRootClick(e) {
    if (uiIsBrowser()) crSfx.unlock();
    const handCard = e.target && e.target.closest ? e.target.closest('.cr-hand-card[data-cr-index]') : null;
    if (handCard && !handCard.closest('[data-cr-action]')) {
      // 点击手牌不再直接出牌；只有能量不足时提示原因
      if (!handCard.disabled && handCard.classList.contains('unplayable')) {
        const run0 = UI.run;
        const p0 = run0 && run0.stage === 'battle' && run0.battle ? activePlayer(run0.battle) : null;
        if (p0 && !p0.auto) {
          const idx0 = Number(handCard.getAttribute('data-cr-index'));
          const inst0 = p0.hand[idx0];
          if (inst0) {
            const cost0 = cardCost(run0, p0, inst0);
            if (p0.energy < cost0) { crSfxPlay('noEnergy'); uiToast('能量不足（需要 ' + cost0 + ' 点能量）'); }
          }
        }
      }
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
      UI.removeOpen = false; UI.upgradeOpen = false; UI.shownResultFor = null;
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
    if (action === 'close-overlay') { UI.overlay = null; renderCurrent(); return; }
    if (action === 'deck-owner') { UI.deckOwner = Number(dataset.id); renderCurrent(); return; }
    if (action === 'back-lobby') { backToLobby(); return; }

    // ---- 归属选择弹窗 ----
    if (action === 'owner-cancel') { UI.ownerPick = null; renderCurrent(); return; }
    if (action === 'owner-pick') {
      const op = UI.ownerPick;
      if (!op) return;
      const pid = Number(dataset.id);
      UI.ownerPick = null;
      let r;
      if (op.kind === 'reward-card') r = rewardPickCard(run, op.index, pid);
      else if (op.kind === 'shop-card') r = shopBuyCard(run, op.index, pid);
      if (r && !r.ok) { uiToast(r.error || '操作失败'); return; }
      renderCurrent();
      return;
    }

    // ---- 地图 ----
    if (action === 'choose-node') {
      const r = chooseNode(run, Number(dataset.index));
      if (!r.ok) { uiToast(r.error || '无法前往'); return; }
      UI.pendingCard = null; UI.removeOpen = false; UI.upgradeOpen = false; UI.overlay = null;
      renderCurrent();
      return;
    }

    // ---- 战斗 ----
    if (action === 'play-card') {
      // 兼容旧入口：出牌只能通过拖拽完成
      uiToast('请拖动卡牌打出：攻击牌拖到敌人身上，其他牌向上拖出牌区');
      return;
    }
    if (action === 'enemy-target') {
      if (!UI.pendingCard || UI.pendingCard.kind !== 'enemy' || run.stage !== 'battle') return;
      const res = playCard(run, UI.pendingCard.index, Number(dataset.id));
      if (!res.ok) { UI.pendingCard = null; uiToast(res.error || '目标无效'); return; }
      UI.pendingCard = null;
      renderCurrent();
      return;
    }
    if (action === 'ally-target') {
      if (!UI.pendingCard || UI.pendingCard.kind !== 'ally' || run.stage !== 'battle') return;
      const res = playCard(run, UI.pendingCard.index, Number(dataset.id));
      if (!res.ok) { UI.pendingCard = null; uiToast(res.error || '目标无效'); return; }
      UI.pendingCard = null;
      renderCurrent();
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

    // ---- 奖励 ----
    if (action === 'reward-card') {
      const idx = Number(dataset.index);
      const r = rewardPickCard(run, idx);
      if (r.ok) { renderCurrent(); return; }
      if (r.needOwner) {
        UI.ownerPick = { kind: 'reward-card', index: idx, eligible: r.eligible, title: '把这张卡牌交给谁？' };
        renderCurrent();
        return;
      }
      uiToast(r.error || '无法选择');
      return;
    }
    if (action === 'reward-skip') {
      const r = rewardSkipCard(run);
      if (!r.ok) { uiToast(r.error || '无法跳过'); return; }
      renderCurrent(); return;
    }
    if (action === 'reward-relic') {
      const r = rewardPickRelic(run, Number(dataset.index));
      if (!r.ok) { uiToast(r.error || '无法选择遗物'); return; }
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
        UI.ownerPick = { kind: 'shop-card', index: idx, eligible: r.eligible, title: '这张卡牌交给谁？' };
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
    if (action === 'rest-upgrade-open') { UI.upgradeOpen = true; renderCurrent(); return; }
    if (action === 'rest-upgrade-cancel') { UI.upgradeOpen = false; renderCurrent(); return; }
    if (action === 'rest-upgrade-pick') {
      const r = restUpgrade(run, Number(dataset.owner), Number(dataset.uid));
      if (!r.ok) { uiToast(r.error || '无法强化'); return; }
      UI.upgradeOpen = false;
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
    if (!UI.room) UI.room = createRoom({ name: defaultNickname(), cls: 'brawler' });
    renderCurrent();
  }

  function closeUI() {
    clearAutoTimer();
    if (UI.drag) cancelActiveDrag();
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
    app.addEventListener('pointerdown', onRootPointerDown);
    window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
    window.addEventListener('blur', cancelActiveDrag);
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
    DIFFS: DIFFS, CLASSES: CLASSES, CLASS_IDS: CLASS_IDS, CARDS: CARDS, CARD_IDS: CARD_IDS,
    RELICS: RELICS, RELIC_IDS: RELIC_IDS, ENEMIES: ENEMIES, EVENTS: EVENTS, EVENT_MAP: EVENT_MAP, ACTS: ACTS,
    STARTING_DECKS: STARTING_DECKS, SHOP_CARD_PRICE: SHOP_CARD_PRICE, CARD_RARITY_WEIGHT: CARD_RARITY_WEIGHT,
    cardInstValues: cardInstValues, cardInstName: cardInstName, cardInstDesc: cardInstDesc, cardInstBaseCost: cardInstBaseCost,
    cardCost: cardCost, targetRequirement: targetRequirement,
    createRoom: createRoom, roomSeat: roomSeat, roomSetClass: roomSetClass, roomCycleClass: roomCycleClass,
    roomRename: roomRename, roomAddPlayer: roomAddPlayer, roomKick: roomKick, roomLeave: roomLeave,
    roomTransferHost: roomTransferHost, roomSetDifficulty: roomSetDifficulty, roomSetAuto: roomSetAuto,
    roomStart: roomStart, roomRestart: roomRestart,
    createRun: createRun, finalScoreOf: finalScoreOf, chooseNode: chooseNode, playCard: playCard, endTurn: endTurn,
    activePlayer: activePlayer, aliveEnemies: aliveEnemies, alivePlayers: alivePlayers, enemyIntentInfo: enemyIntentInfo,
    rewardPickCard: rewardPickCard, rewardSkipCard: rewardSkipCard, rewardPickRelic: rewardPickRelic, rewardContinue: rewardContinue,
    eventChoose: eventChoose, eventContinue: eventContinue,
    shopBuyCard: shopBuyCard, shopBuyRelic: shopBuyRelic, shopRemoveCard: shopRemoveCard, shopRemoveCost: shopRemoveCost, shopLeave: shopLeave,
    restHeal: restHeal, restUpgrade: restUpgrade, restTrain: restTrain, restContinue: restContinue,
    aiStep: aiStep, aiPlayStep: aiPlayStep, aiChoosePlay: aiChoosePlay, aiMapChoice: aiMapChoice, aiEventChoice: aiEventChoice,
    eligibleOwnersForCard: eligibleOwnersForCard, hasRelic: hasRelic, grantRelic: grantRelic,
    // UI 专用
    openUI: openUI, closeUI: closeUI, renderUI: renderCurrent, emoteUrl: emoteUrl,
    getUIState: function () { return { room: UI.room, run: UI.run, pendingCard: UI.pendingCard, ownerPick: UI.ownerPick, overlay: UI.overlay }; },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CardRogue = api;
})(typeof window !== 'undefined' ? window : globalThis);
