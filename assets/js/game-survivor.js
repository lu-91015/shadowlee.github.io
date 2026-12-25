/* 豆沙幸存者 · 同事合体（幸存者肉鸽）
 * 极简 UI 的幸存者玩法：豆沙在竹林直播间被弹幕和直播事故包围，升级时选择与同事合体。
 * 引擎不依赖 DOM，可在 Node 下 require 做自动仿真。
 */
(function (global) {
  'use strict';

  const VIEW_W = 960;
  const VIEW_H = 600;
  const FINAL_BOSS_TIME = 600; // 10:00 终场（一局 10 分钟、5 个节点）
  const BOSS_OVERTIME = 60; // 最终首领出场 60 秒后开始暴走，避免无限风筝
  const MAX_ENEMIES = 260;
  const MAX_PICKUPS = 500;
  // 封闭竞技场（带墙壁与障碍物，一直按住一个方向会被墙/障碍/远程怪拦住）
  const ARENA_W = 1600, ARENA_H = 1000;
  // 每局 10 分钟 5 个节点：2:00 / 4:00 / 6:00 / 8:00 / 10:00 各一场首领战
  const BOSS_TIMES = [120, 240, 360, 480, FINAL_BOSS_TIME];
  const DIFF_ORDER = ['easy', 'normal', 'hard'];
  const DIFF_DEFS = {
    easy: { id: 'easy', name: '休闲', hp: 0.8, dmg: 0.8, spawn: 0.85, boss: 0.78, score: 0.85, note: '敌人更少更脆，适合第一次开播' },
    normal: { id: 'normal', name: '标准', hp: 1, dmg: 1, spawn: 1, boss: 1, score: 1, note: '标准直播间，10:00 内闯过 5 个随机节点' },
    hard: { id: 'hard', name: '噩梦', hp: 1.2, dmg: 1.12, spawn: 1.12, boss: 1.15, score: 1.3, note: '敌人如潮、首领更硬，结算分数 ×1.3' },
  };

  // ---------------------------------------------------------------------------
  // 一次性道具（低概率掉落，拾取后点击或按 4~7 使用）与设备支援卡
  // 参考 VS 的地面道具（鸡腿/时停/清屏/磁铁）与 Survivor.io 的补给/进化思路
  // ---------------------------------------------------------------------------
  const MAX_ITEM_SLOTS = 4;
  const MAX_ITEM_DROPS = 20;
  const ITEM_ORDER = ['magnet', 'milktea', 'mute', 'firework', 'shield', 'overdrive'];
  const ITEM_DEFS = {
    magnet: { name: '竹笋磁铁', short: '磁', icon: '🧲', color: '#8ef0a5', desc: '吸取场上全部竹笋和掉落物' },
    milktea: { name: '续命奶茶', short: '茶', icon: '🧋', color: '#ff9cc2', desc: '立即回复 35% 最大生命' },
    mute: { name: '静音键', short: '静', icon: '🔇', color: '#7ee0ff', desc: '冻结全场敌人与弹幕 3 秒（首领 1.2 秒）' },
    firework: { name: '应援礼花', short: '花', icon: '🎆', color: '#ffd166', desc: '清除敌方弹幕，重创并眩晕全场敌人' },
    shield: { name: '护盾发生器', short: '盾', icon: '🛡️', color: '#b39ddb', desc: '获得 1 层护盾，抵挡一次伤害（最多 3 层）' },
    overdrive: { name: '超频电源', short: '频', icon: '⚡', color: '#ffe066', desc: '8 秒内所有武器冷却减半' },
  };

  // 参考 HoloCure 道具/印章、VS 奥秘卡与 Brotato 道具池：在原有 6 张数值支援卡之外，
  // 补 6 张带机制差异的支援卡（额外竹笋、周期脉冲、减速、自动护盾、精英特攻、击杀回复）
  const PASSIVE_ORDER = ['lamp', 'director', 'metronome', 'crit', 'thermos', 'earpiece', 'glowstick', 'amp', 'cooler', 'fuse', 'editor', 'coffee', 'dash_boots', 'dash_nova', 'dash_phase'];
  const PASSIVES = {
    lamp: {
      name: '补光灯', short: '灯', color: '#ffd166', max: 5,
      desc(level) { return '所有伤害 +' + (level * 10) + '%（设备支援卡，可叠加）'; },
    },
    director: {
      name: '导播台', short: '播', color: '#7ee0ff', max: 5,
      desc(level) { return '武器冷却缩短 ' + (level * 7) + '%（最多 35%）'; },
    },
    metronome: {
      name: '节拍器', short: '拍', color: '#c792ea', max: 5,
      desc(level) { return '移动速度与投射物速度 +' + (level * 8) + '%'; },
    },
    crit: {
      name: '幸运竹笋', short: '运', color: '#8ef0a5', max: 5,
      desc(level) { return '所有伤害有 ' + (level * 6) + '% 概率暴击，造成 2 倍伤害'; },
    },
    thermos: {
      name: '保温杯', short: '杯', color: '#ffb8d2', max: 5,
      desc(level) { return '最大生命 +' + (level * 12) + '，并每秒回复 ' + (level * 0.25).toFixed(2) + ' 生命'; },
    },
    earpiece: {
      name: '监听耳返', short: '耳', color: '#6ec6ff', max: 5,
      desc(level) { return '拾取范围 +' + (level * 15) + '%，经验获取 +' + (level * 8) + '%'; },
    },
    glowstick: {
      name: '应援灯牌', short: '牌', color: '#ff8fb3', max: 5,
      desc(level) { return '竹笋连发每轮额外发射 ' + (level >= 4 ? 2 : 1) + ' 枚竹笋（4 级起再 +1 枚）'; },
    },
    amp: {
      name: '功放音箱', short: '响', color: '#7ee8c8', max: 5,
      desc(level) {
        const dmg = [0, 14, 20, 28, 38, 50][level] || 0, rad = [0, 110, 124, 138, 154, 170][level] || 0;
        return '每 6 秒释放声波脉冲：对范围 ' + rad + ' 内敌人造成 ' + dmg + ' 伤害。';
      },
    },
    cooler: {
      name: '干冰机', short: '冰', color: '#8fd8ff', max: 5,
      desc(level) { return '命中敌人使其减速 ' + (level * 6) + '%，持续 1.2 秒（首领效果减半）'; },
    },
    fuse: {
      name: '稳压器', short: '稳', color: '#b39ddb', max: 5,
      desc(level) {
        const iv = Math.round(40 - 3 * level), cap = level >= 5 ? 3 : (level >= 3 ? 2 : 1);
        return '每 ' + iv + ' 秒获得 1 层护盾（上限 ' + cap + ' 层）；护盾破碎时释放 ' + (16 + 10 * level) + ' 伤害冲击。';
      },
    },
    editor: {
      name: '剪辑台', short: '剪', color: '#ff8a65', max: 5,
      desc(level) { return '对精英与首领伤害 +' + (level * 12) + '%'; },
    },
    coffee: {
      name: '咖啡机', short: '咖', color: '#f7b267', max: 5,
      desc(level) { return '最大生命 +' + (level * 10) + '，每击杀 50 个敌人回复 1 点生命'; },
    },
    dash_boots: {
      name: '追风滑板鞋', short: '滑', color: '#7ee8c8', max: 5,
      desc(level) { return '冲刺冷却缩短 ' + (level * 10) + '%，冲刺距离 +' + (level * 6) + '%'; },
    },
    dash_nova: {
      name: '破风残影', short: '影', color: '#ffd166', max: 5,
      desc(level) {
        const dmg = [0, 24, 34, 46, 60, 78][level] || 0, rad = [0, 96, 108, 120, 136, 152][level] || 0;
        return '冲刺结束时释放残影冲击：对范围 ' + rad + ' 内敌人造成 ' + dmg + ' 伤害。';
      },
    },
    dash_phase: {
      name: '相位披风', short: '相', color: '#b39ddb', max: 5,
      desc(level) {
        const dmg = [0, 16, 22, 29, 37, 48][level] || 0;
        return '冲刺可穿过障碍物与敌人；穿过敌人造成 ' + dmg + ' 伤害并减速 1.1 秒。';
      },
    },
  };

  // ---------------------------------------------------------------------------
  // 工具 / 随机数
  // ---------------------------------------------------------------------------
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function hypot(x, y) { return Math.sqrt(x * x + y * y); }
  function dist(a, b) { const dx = a.x - b.x, dy = a.y - b.y; return hypot(dx, dy); }
  function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function seededDefault(seed) {
    if (Number.isFinite(seed)) return (seed >>> 0) || 0x1a2b3c4d;
    return ((Date.now() & 0xffffffff) ^ (Math.floor(Math.random() * 0xffffffff))) >>> 0 || 0x1a2b3c4d;
  }
  function rand(run) {
    let x = (run.rngState >>> 0) || 0x9e3779b9;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17; x >>>= 0;
    x ^= x << 5; x >>>= 0;
    run.rngState = x >>> 0;
    return x / 4294967296;
  }
  function randInt(run, n) { return n <= 0 ? 0 : Math.floor(rand(run) * n); }
  function pick(run, arr) { return arr[randInt(run, arr.length)]; }
  function shuffle(run, arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randInt(run, i + 1); const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function xpNeed(level) {
    // 15 分钟长局：前 5 级节奏接近原版，中后期需求逐步拉高，避免 9 分钟就点满 50 个合体等级
    return Math.floor(6 + (level - 1) * 5 + 1.75 * Math.pow(Math.max(0, level - 2), 1.45));
  }

  // ---------------------------------------------------------------------------
  // 同事合体 / 升级定义
  // ---------------------------------------------------------------------------
  const FUSION_ORDER = ['dousha', 'dongaili', 'xingxi', 'limo', 'haruka', 'yuka', 'anwan', 'shengge', 'rutice', 'qibao'];
  const FUSIONS = {
    dousha: {
      name: '豆沙本尊', partner: '豆沙', skill: '竹笋连发', ultimate: '竹笋连发', short: '豆', color: '#7ee081',
      max: 5, face: 'sticker/dousha.webp',
      cd: [0, 0.78, 0.70, 0.64, 0.58, 0.50], dmg: [0, 12, 16, 20, 25, 31], count: [0, 1, 1, 2, 2, 3], pierce: [0, 0, 1, 1, 2, 3],
      desc(level) {
        return [
          '',
          '自动向最近的弹幕发射竹笋，造成 12 点伤害。',
          '竹笋伤害 16，发射间隔 0.70 秒。',
          '一次发射 2 枚竹笋，每枚 20 伤害，穿透 1 个额外目标。',
          '竹笋伤害 25，发射间隔 0.58 秒，穿透 2 个目标。',
          '一次发射 3 枚竹笋，每枚 31 伤害，穿透 3 个目标。',
        ][level] || '';
      },
    },
    dongaili: {
      name: '豆沙 × 东爱璃', partner: '东爱璃', skill: '人形唢呐', ultimate: '全员合唱', short: '璃', color: '#ffd166',
      max: 5, face: 'sticker/dongaili.webp',
      desc(level) {
        return [
          '',
          '向最近敌人吹出穿透声波，造成 20 伤害，穿透 2 个额外敌人。',
          '声波伤害 25，一次吹出 2 道，冷却 1.45 秒。',
          '声波伤害 31，穿透 4 个额外敌人，冷却 1.35 秒。',
          '声波伤害 38，一次 3 道，穿透 5 个敌人，冷却 1.25 秒。',
          '终极「全员合唱」：一次 4 道声波，每道 46 伤害；每 2 次施放追加一圈 8 向合唱音符。',
        ][level] || '';
      },
    },
    xingxi: {
      name: '豆沙 × 星汐', partner: '星汐', skill: '山猪王冲撞', ultimate: '山猪王暴走', short: '汐', color: '#ff8a65',
      max: 5, face: 'sticker/xingxi.webp',
      desc(level) {
        return [
          '',
          '每 3.2 秒朝最近敌人冲撞，对沿途敌人造成 30 伤害，冲撞时短暂无敌。',
          '冲撞伤害 40，冲撞距离 200，冷却 3.0 秒。',
          '冲撞伤害 52，冲撞距离 220，冷却 2.8 秒。',
          '冲撞伤害 66，冲撞距离 250，冷却 2.6 秒。',
          '终极「山猪王暴走」：冲撞伤害 82，距离 280，每次追加第二次冲撞。',
        ][level] || '';
      },
    },
    limo: {
      name: '豆沙 × 礼墨', partner: '礼墨', skill: '社恐低气压', ultimate: '阳光女大形态', short: '墨', color: '#6ec6ff',
      max: 5, face: 'sticker/limo.webp',
      desc(level) {
        return [
          '',
          '身边形成社恐低气压：持续伤害并减速 15%。',
          '光环范围 112，每秒 13 伤害，减速 20%。',
          '光环范围 130，每秒 18 伤害，减速 25%。',
          '光环范围 150，每秒 24 伤害，减速 30%。',
          '终极「阳光女大形态」：光环范围 172、每秒 32 伤害、减速 38%；每 2.6 秒追加一次龙尾横扫脉冲。',
        ][level] || '';
      },
    },
    haruka: {
      name: '豆沙 × 白神遥', partner: '白神遥', skill: '海豹拍肚皮', ultimate: '黑魔遥觉醒', short: '遥', color: '#c792ea',
      max: 5, face: 'sticker/haruka.webp',
      desc(level) {
        return [
          '',
          '每 4 秒拍肚皮震击周围敌人：20 伤害、回 2 点生命并短暂冻结。',
          '伤害 27，范围 138，回复 3 点生命。',
          '伤害 35，范围 156，回复 4 点生命，冻结更久。',
          '伤害 45，范围 176，回复 5 点生命，冷却 3.1 秒。',
          '终极「黑魔遥觉醒」：每第 3 次施放范围更大，造成 120 伤害、回复 12 点生命并冻结全场。',
        ][level] || '';
      },
    },
    yuka: {
      name: '豆沙 × 北柚香', partner: '北柚香', skill: '期末考场', ultimate: '期末考试', short: '柚', color: '#f06292',
      max: 5, face: 'sticker/yuka.webp',
      desc(level) {
        return [
          '',
          '每次在敌人脚下摆下 2 个期末考场，0.55 秒后造成 26 伤害。',
          '考场 3 个，伤害 34，冷却 2.7 秒。',
          '考场 4 个，伤害 43，范围扩大，冷却 2.5 秒。',
          '考场 5 个，伤害 54，冷却 2.3 秒。',
          '终极「期末考试」：考场 7 个，伤害 68，范围更大，冷却 2.0 秒。',
        ][level] || '';
      },
    },
    anwan: {
      name: '豆沙 × 安晚', partner: '安晚', skill: '心理侧写', ultimate: '读心暴击', short: '晚', color: '#b39ddb',
      max: 5, face: 'sticker/anwan.webp',
      desc(level) {
        return [
          '',
          '发射追踪读心弹，造成 16 伤害；命中的敌人被读心，额外承受 12% 伤害。',
          '读心弹伤害 21，读心增伤 14%。',
          '一次 2 枚读心弹，伤害 27，读心增伤 16%。',
          '读心弹伤害 34，冷却 1.02 秒，读心增伤 18%。',
          '终极「读心暴击」：一次 3 枚读心弹，伤害 43；攻击已读心目标必定暴击，读心增伤 20%。',
        ][level] || '';
      },
    },
    shengge: {
      name: '豆沙 × 笙歌', partner: '笙歌', skill: '高音连击', ultimate: '想你了牢塔', short: '歌', color: '#ffb74d',
      max: 5, face: 'sticker/shengge.webp',
      desc(level) {
        return [
          '',
          '以自身为中心扩散高音声波，命中的敌人受到 30 伤害。',
          '高音伤害 38，声波范围 205。',
          '高音伤害 48，声波范围 230。',
          '高音伤害 60，声波范围 260，冷却 2.05 秒。',
          '终极「想你了牢塔」：每第 3 次高音变成超大范围声波，造成 130 伤害并眩晕。',
        ][level] || '';
      },
    },
    rutice: {
      name: '豆沙 × 露蒂丝', partner: '露蒂丝', skill: '鸽鸽上线', ultimate: '咕咕诊所', short: '露', color: '#4dd0e1',
      max: 5, face: 'sticker/ludi.webp',
      desc(level) {
        return [
          '',
          '1 只鸽鸽环绕撞击敌人；每 5.5 秒回 3 点生命并射出 2 根连环吊针。',
          '鸽鸽伤害 17，吊针 14，回 4 点生命。',
          '2 只鸽鸽环绕，吊针 3 根，回 6 点生命。',
          '鸽鸽伤害 30，吊针 24，回 8 点生命，冷却 4.8 秒。',
          '终极「咕咕诊所」：3 只鸽鸽、4 根吊针；每场首次倒下时以 35% 生命复活，并震退全场。',
        ][level] || '';
      },
    },
    qibao: {
      name: '豆沙 × 七宝', partner: '七宝', skill: '合影闪光', ultimate: '幸运合影', short: '七', color: '#ff9cc2',
      max: 5, face: 'sticker/bao.webp',
      desc(level) {
        return [
          '',
          '每 4.2 秒闪光合影：对周围造成 16 伤害并眩晕；拾取范围 +20%。',
          '伤害 22，范围 160，眩晕更久，经验获取 +5%。',
          '伤害 29，范围 180，拾取范围 +60%，经验 +8%。',
          '伤害 38，范围 205，拾取范围 +80%，经验 +14%。',
          '终极「幸运合影」：伤害 50，范围 235；闪光吸附全场竹笋，拾取范围 +100%，经验 +20%。',
        ][level] || '';
      },
    },
  };

  // ---------------------------------------------------------------------------
  // 敌人 / 首领 / 节点
  // ---------------------------------------------------------------------------
  // 小怪攻击方式不再只有贴身碰撞：basic 追击、pulse 速度脉动、zigzag 蛇形、
  // blink 短距闪现、sprint 忽快忽慢冲刺、shooter 远程点射、charger 蓄力冲锋、bomber 自爆
  const ENEMY_TYPES = {
    // 主题 0 回声前厅
    danmu:  { label: '弹', color: '#58b7ff', hp: 16, speed: 68, dmg: 6, r: 11, xp: 1, behavior: 'basic' },
    echo:   { label: '回', color: '#ffb35c', hp: 20, speed: 56, dmg: 6, r: 12, xp: 1, behavior: 'pulse' },
    howler: { label: '啸', color: '#ff9f43', hp: 34, speed: 66, dmg: 9, r: 13, xp: 2, behavior: 'charger' },
    mawlet: { label: '口', color: '#ffc078', hp: 30, speed: 74, dmg: 10, r: 13, xp: 2, behavior: 'bomber' },
    wisp:   { label: '灵', color: '#ffd6a3', hp: 28, speed: 50, dmg: 8, r: 12, xp: 2, behavior: 'shooter' },
    // 主题 1 提词回廊
    zi:     { label: '字', color: '#ffc078', hp: 24, speed: 74, dmg: 8, r: 13, xp: 2, behavior: 'zigzag' },
    fenhao: { label: '；', color: '#b39ddb', hp: 30, speed: 60, dmg: 9, r: 14, xp: 2, behavior: 'basic' },
    redpen: { label: '笔', color: '#ff6b6b', hp: 40, speed: 72, dmg: 10, r: 13, xp: 2, behavior: 'charger' },
    glyph:  { label: '符', color: '#caa8f5', hp: 34, speed: 48, dmg: 9, r: 13, xp: 3, behavior: 'shooter' },
    // 主题 2 断线机房
    packet: { label: '包', color: '#4dd0e1', hp: 28, speed: 88, dmg: 9, r: 12, xp: 2, behavior: 'blink' },
    wenhao: { label: '？', color: '#8fb8ff', hp: 34, speed: 56, dmg: 11, r: 15, xp: 3, behavior: 'pulse' },
    spark:  { label: '火', color: '#ffb347', hp: 38, speed: 84, dmg: 10, r: 13, xp: 2, behavior: 'sprint' },
    drop:   { label: '丢', color: '#9fe8f5', hp: 32, speed: 50, dmg: 10, r: 13, xp: 3, behavior: 'shooter' },
    coil:   { label: '圈', color: '#6ee7ff', hp: 44, speed: 56, dmg: 12, r: 15, xp: 3, behavior: 'bomber' },
    // 主题 3 混音熔炉
    yin:    { label: '音', color: '#f78fb3', hp: 34, speed: 70, dmg: 12, r: 14, xp: 3, behavior: 'zigzag' },
    xuan:   { label: '旋', color: '#c792ea', hp: 42, speed: 46, dmg: 14, r: 17, xp: 4, behavior: 'pulse' },
    fader:  { label: '推', color: '#ff7aa8', hp: 52, speed: 74, dmg: 13, r: 15, xp: 4, behavior: 'charger' },
    disc:   { label: '碟', color: '#e6a8ff', hp: 40, speed: 50, dmg: 11, r: 13, xp: 4, behavior: 'shooter' },
    sub:    { label: '震', color: '#ff5f9e', hp: 50, speed: 62, dmg: 14, r: 16, xp: 4, behavior: 'bomber' },
    // 主题 4 午夜舞台
    e:      { label: '蛾', color: '#ffd166', hp: 40, speed: 82, dmg: 13, r: 13, xp: 4, behavior: 'sprint' },
    ying:   { label: '影', color: '#9d8cff', hp: 48, speed: 54, dmg: 15, r: 16, xp: 5, behavior: 'blink' },
    curtain:{ label: '幕', color: '#b388ff', hp: 58, speed: 76, dmg: 15, r: 16, xp: 5, behavior: 'charger' },
    glare:  { label: '眩', color: '#ffe58a', hp: 44, speed: 52, dmg: 12, r: 13, xp: 5, behavior: 'shooter' },
    // 主题 5 下播钟楼
    zhen:   { label: '针', color: '#7ee8f2', hp: 48, speed: 84, dmg: 15, r: 14, xp: 4, behavior: 'sprint' },
    ling:   { label: '铃', color: '#4dd0e1', hp: 58, speed: 42, dmg: 17, r: 19, xp: 5, behavior: 'pulse' },
    gear:   { label: '齿', color: '#ffd166', hp: 54, speed: 60, dmg: 16, r: 16, xp: 5, behavior: 'bomber' },
    scythe: { label: '镰', color: '#ffd6e7', hp: 52, speed: 56, dmg: 14, r: 14, xp: 6, behavior: 'shooter' },
  };
  // One unique 4x3 sprite sheet per minion type (80x80 frames, 12 frames each).
  const ENEMY_SPRITE = {
    danmu: { path: 'enemies/monsters-71/abdux.png', fps: 6 },
    echo: { path: 'enemies/monsters-71/cloudlady.png', fps: 3 },
    howler: { path: 'enemies/monsters-71/cubhyena.png', fps: 5 },
    mawlet: { path: 'enemies/monsters-71/shadejaw.png', fps: 4 },
    wisp: { path: 'enemies/monsters-71/auroradream.png', fps: 3 },
    zi: { path: 'enemies/monsters-71/wizcap.png', fps: 5 },
    fenhao: { path: 'enemies/monsters-71/bandanaberry.png', fps: 3 },
    redpen: { path: 'enemies/monsters-71/scorchbeak.png', fps: 5 },
    glyph: { path: 'enemies/monsters-71/jewelstinger.png', fps: 4 },
    packet: { path: 'enemies/monsters-71/ledlarva.png', fps: 8 },
    wenhao: { path: 'enemies/monsters-71/rosewing.png', fps: 3 },
    spark: { path: 'enemies/monsters-71/emberiris.png', fps: 7 },
    drop: { path: 'enemies/monsters-71/gemsclor.png', fps: 3 },
    coil: { path: 'enemies/monsters-71/sparkcoil.png', fps: 4 },
    yin: { path: 'enemies/monsters-71/snarlpaw.png', fps: 5 },
    xuan: { path: 'enemies/monsters-71/turtlwheel.png', fps: 3 },
    fader: { path: 'enemies/monsters-71/armorgoblin.png', fps: 6 },
    disc: { path: 'enemies/monsters-71/orbitron.png', fps: 4 },
    sub: { path: 'enemies/monsters-71/basticlaw.png', fps: 4 },
    e: { path: 'enemies/monsters-71/lanterngull.png', fps: 6 },
    ying: { path: 'enemies/monsters-71/sombractus.png', fps: 3 },
    curtain: { path: 'enemies/monsters-71/wingcocoon.png', fps: 5 },
    glare: { path: 'enemies/monsters-71/glidepillar.png', fps: 3 },
    zhen: { path: 'enemies/monsters-71/tropicool.png', fps: 7 },
    ling: { path: 'enemies/monsters-71/arcticcube.png', fps: 2.5 },
    gear: { path: 'enemies/monsters-71/mechamane.png', fps: 4 },
    scythe: { path: 'enemies/monsters-71/tyraskull.png', fps: 4 },
  };

  // 6 个主题场景：每次随机抽 5 个不同主题组成一局 5 节点
  const THEMES = [
    { key: 'studio', name: '回声前厅', accent: '#ffb35c', desc: '吸音棉包覆的录音前厅，声浪在四壁之间来回弹跳。' },
    { key: 'paper', name: '提词回廊', accent: '#ff9f43', desc: '永不翻页的字幕长廊，错字与标点四处乱窜。' },
    { key: 'circuit', name: '断线机房', accent: '#7ee0ff', desc: '信号忽明忽暗的机房，数据包与丢包问号闪烁穿梭。' },
    { key: 'mixer', name: '混音熔炉', accent: '#f78fb3', desc: '过载轰鸣的混音熔炉，音符与旋钮踩着重低音逼近。' },
    { key: 'stage', name: '午夜舞台', accent: '#ffd166', desc: '追光游移的午夜舞台，飞蛾扑光、影子随行。' },
    { key: 'clock', name: '下播钟楼', accent: '#4dd0e1', desc: '最后一班的钟楼，指针疾走、铃铛回响。' },
  ];

  // 20 位首领（5 近战 / 远程 / 混合原型，各有专属机制与小怪），每局随机抽 5 个不同主题的首领
  // archetype: melee 近身冲砍 / ranged 保持距离放弹幕与光束 / hybrid 混合
  // pattern: ring 环形弹 / fan 扇形 / spiral 螺旋 / aimed 追踪散射 / cross 十字 / none 纯近战
  // mechanic: 首领招牌技（实现见 updateBoss / updateHazards）
  const ALL_BOSSES = [
    // 主题 0 回声前厅
    { id: 'echo_maw', name: '回声巨喉', label: '回声', theme: 0, archetype: 'ranged', pattern: 'ring', mechanic: 'echo',
      color: '#ffb35c', hp: 3200, speed: 44, dmg: 15, r: 40, xp: 120, minions: ['danmu', 'echo'],
      tagline: '声浪回响 · 延迟回声', desc: '每一圈声浪都会晚一拍再响一次，看准间隙穿过去。小怪：弹幕、回声团。' },
    { id: 'howl_beast', name: '啸叫兽', label: '啸叫', theme: 0, archetype: 'melee', pattern: 'none', mechanic: 'cleave',
      color: '#ff9f43', hp: 3400, speed: 64, dmg: 18, r: 42, xp: 120, minions: ['howler', 'echo'],
      tagline: '声波挥砍 · 蓄力冲撞', desc: '近身型首领：蓄力冲撞后接一记扇形声波挥砍。小怪：啸叫兽、回声团。' },
    { id: 'bass_gorge', name: '低音巨口', label: '低音', theme: 0, archetype: 'hybrid', pattern: 'ring', mechanic: 'shock',
      color: '#ffc078', hp: 3600, speed: 46, dmg: 17, r: 44, xp: 130, minions: ['mawlet', 'echo'],
      tagline: '重低音浪 · 扩散脉冲', desc: '旋转声浪之间砸下扩散的重低音脉冲，别被声浪边缘扫到。小怪：低音口、回声团。' },
    { id: 'feedback_wraith', name: '啸叫回灵', label: '回灵', theme: 0, archetype: 'ranged', pattern: 'fan', mechanic: 'teleport',
      color: '#ffd6a3', hp: 3000, speed: 48, dmg: 14, r: 38, xp: 120, minions: ['wisp', 'danmu'],
      tagline: '回声闪现 · 灵体点射', desc: '远程型首领：会闪现拉开距离并放扇形回声，小怪远远点射。小怪：啸叫灵、弹幕。' },
    // 主题 1 提词回廊
    { id: 'script_tyrant', name: '剧本暴君', label: '剧本', theme: 1, archetype: 'ranged', pattern: 'fan', mechanic: 'grid',
      color: '#ff9f43', hp: 3300, speed: 40, dmg: 16, r: 44, xp: 130, minions: ['zi', 'fenhao'],
      tagline: '字幕方格 · 乱码齐射', desc: '扇形字幕之外会在地面排开 3×3 字幕方格轮流落墨，踩在格里就吃伤害。小怪：乱码字、标点。' },
    { id: 'redpen_knight', name: '红笔骑士', label: '红笔', theme: 1, archetype: 'melee', pattern: 'none', mechanic: 'cleave',
      color: '#ff6b6b', hp: 3500, speed: 66, dmg: 19, r: 42, xp: 130, minions: ['redpen', 'fenhao'],
      tagline: '批改斩击 · 朱红冲撞', desc: '近身型首领：高速冲撞与大幅横扫，别在它面前站桩。小怪：红笔、标点。' },
    { id: 'footnote_golem', name: '脚注魔像', label: '脚注', theme: 1, archetype: 'hybrid', pattern: 'aimed', mechanic: 'walls',
      color: '#caa8f5', hp: 3900, speed: 34, dmg: 19, r: 48, xp: 140, minions: ['glyph', 'zi'],
      tagline: '召唤书墙 · 落墨重压', desc: '会在场地上召唤临时书墙阻碍走位，并用落墨圈逼你离开掩体。小怪：符咒、乱码字。' },
    // 主题 2 断线机房
    { id: 'offline_weaver', name: '断线蛛后', label: '断线', theme: 2, archetype: 'hybrid', pattern: 'spiral', mechanic: 'tether',
      color: '#7ee0ff', hp: 3400, speed: 40, dmg: 16, r: 44, xp: 130, minions: ['packet', 'wenhao'],
      tagline: '蛛丝牵引 · 旋转信号', desc: '会吐出可追踪的断线蛛丝，被缠住的豆沙会被往蛛后身边拖拽；旋转信号臂封锁走位。小怪：数据包、丢包问号。' },
    { id: 'firewall_hound', name: '防火墙猎犬', label: '火墙', theme: 2, archetype: 'melee', pattern: 'none', mechanic: 'cleave',
      color: '#ffb347', hp: 3200, speed: 70, dmg: 18, r: 40, xp: 120, minions: ['spark', 'packet'],
      tagline: '高速扑咬 · 火墙斩', desc: '近身型首领：速度极快，反复扑咬并挥出火墙。小怪：火花、数据包。' },
    { id: 'packet_glutton', name: '丢包饕餮', label: '丢包', theme: 2, archetype: 'ranged', pattern: 'fan', mechanic: 'orbs',
      color: '#9fe8f5', hp: 3600, speed: 42, dmg: 17, r: 46, xp: 135, minions: ['drop', 'wenhao'],
      tagline: '丢包光球 · 扇面封锁', desc: '远程型首领：围绕本体放出多颗环绕的丢包光球，靠近会被灼伤，同时用扇面弹幕封锁。小怪：丢包、问号。' },
    { id: 'static_colossus', name: '静电巨像', label: '静电', theme: 2, archetype: 'melee', pattern: 'ring', mechanic: 'crystals',
      color: '#6ee7ff', hp: 4200, speed: 32, dmg: 21, r: 52, xp: 150, minions: ['coil', 'spark'],
      tagline: '电场水晶 · 环电冲撞', desc: '开场召出两枚电场水晶，水晶存活时巨像减伤 60%；先拆水晶再集火本体。小怪：线圈、火花。' },
    // 主题 3 混音熔炉
    { id: 'overmix_demon', name: '过载混音魔', label: '混音', theme: 3, archetype: 'ranged', pattern: 'spiral', mechanic: 'shock',
      color: '#f78fb3', hp: 3400, speed: 40, dmg: 17, r: 46, xp: 130, minions: ['yin', 'xuan'],
      tagline: '节拍音浪 · 重低音脉冲', desc: '旋转音律之间砸下扩散的重低音脉冲，别被声浪边缘扫到。小怪：音符、旋钮。' },
    { id: 'fader_brute', name: '推子蛮兽', label: '推子', theme: 3, archetype: 'melee', pattern: 'none', mechanic: 'cleave',
      color: '#ff7aa8', hp: 3800, speed: 62, dmg: 20, r: 46, xp: 135, minions: ['fader', 'xuan'],
      tagline: '推子重砸 · 落石封场', desc: '近身型首领：蓄力推子砸地横扫，还会从上到下砸落巨石——预警圈躲开，落地的石头是带血量的障碍，打碎才消失。小怪：推子、旋钮。' },
    { id: 'vinyl_phoenix', name: '黑胶凤凰', label: '黑胶', theme: 3, archetype: 'ranged', pattern: 'spiral', mechanic: 'meteor',
      color: '#e6a8ff', hp: 3500, speed: 44, dmg: 17, r: 44, xp: 130, minions: ['disc', 'yin'],
      tagline: '黑胶唱片 · 落点焰爆', desc: '远程型首领：螺旋音轨弹幕配合脚下落点火圈，需要边跑边输出。小怪：唱片、音符。' },
    { id: 'subwoofer_titan', name: '重低音泰坦', label: '低音', theme: 3, archetype: 'hybrid', pattern: 'ring', mechanic: 'donut',
      color: '#ff5f9e', hp: 4100, speed: 36, dmg: 20, r: 50, xp: 140, minions: ['sub', 'yin'],
      tagline: '安全内圈 · 震荡环爆', desc: '以豆沙当前位置为圆心降下环形音爆：圈外环带重伤，留在内圈或逃出外圈才安全。小怪：震荡体、音符。' },
    // 主题 4 午夜舞台
    { id: 'midnight_seeker', name: '午夜追光者', label: '追光', theme: 4, archetype: 'ranged', pattern: 'ring', mechanic: 'beam_track',
      color: '#ffd166', hp: 3500, speed: 42, dmg: 18, r: 48, xp: 135, minions: ['e', 'ying'],
      tagline: '追踪光柱 · 聚光落点', desc: '放出一道缓慢追踪豆沙的光柱，被锁定后立刻横向拉开。小怪：飞蛾、影子。' },
    { id: 'curtain_reaper', name: '幕布收割者', label: '幕布', theme: 4, archetype: 'melee', pattern: 'none', mechanic: 'cleave',
      color: '#b388ff', hp: 3700, speed: 64, dmg: 21, r: 46, xp: 135, minions: ['curtain', 'ying'],
      tagline: '幕布突进 · 镰斩', desc: '近身型首领：突进到身前再挥出大范围幕刃，拉开距离再输出。小怪：幕刃、影子。' },
    { id: 'spotlight_phantom', name: '聚光魅影', label: '魅影', theme: 4, archetype: 'ranged', pattern: 'aimed', mechanic: 'lanes',
      color: '#ffe58a', hp: 3400, speed: 46, dmg: 17, r: 44, xp: 135, minions: ['glare', 'e'],
      tagline: '十字光带 · 魅影点射', desc: '远程型首领：在全场铺开横竖光带并定点射击，提前离开预警带。小怪：眩光、飞蛾。' },
    // 主题 5 下播钟楼
    { id: 'final_chronometer', name: '终场时计', label: '时计', theme: 5, archetype: 'hybrid', pattern: 'ring', mechanic: 'beam_spin',
      color: '#4dd0e1', hp: 4300, speed: 42, dmg: 21, r: 50, xp: 150, minions: ['zhen', 'ling'],
      tagline: '钟摆指针 · 冰霜地板', desc: '两根钟摆指针绕着本体旋转，还会在地面凝出冰霜地板——踩上去移动大幅减速，及时走出来。小怪：指针、铃铛。' },
    { id: 'ender_curtain', name: '终幕·安可', label: '终幕', theme: 5, archetype: 'ranged', pattern: 'fan', mechanic: 'ender',
      color: '#ffd6e7', hp: 4400, speed: 40, dmg: 22, r: 52, xp: 160, minions: ['scythe', 'gear'],
      tagline: '幕障吸收 · 横竖光带', desc: '开场有吸收伤害的幕障，结束时一次性返还；会交替铺开横竖光带并投掷镰刃。小怪：镰刃、齿轮。' },
  ];
  // 2.5D 形象：首领体型剪影（golem 巨像 / beast 兽 / spider 蛛 / maw 口 / robe 法袍 / winged 翼 / machine 机械）
  const BOSS_SHAPE = {
    echo_maw: 'maw', howl_beast: 'beast', bass_gorge: 'maw', feedback_wraith: 'robe',
    script_tyrant: 'robe', redpen_knight: 'golem', footnote_golem: 'golem',
    offline_weaver: 'spider', firewall_hound: 'beast', packet_glutton: 'maw', static_colossus: 'golem',
    overmix_demon: 'robe', fader_brute: 'beast', vinyl_phoenix: 'winged', subwoofer_titan: 'machine',
    midnight_seeker: 'robe', curtain_reaper: 'robe', spotlight_phantom: 'robe',
    final_chronometer: 'machine', ender_curtain: 'robe',
  };
  // 每个首领的绘制配置：保持原有规则数值，只决定剪影辅件、材质、饰纹和武器。
  const BOSS_VISUALS = {
    echo_maw:          { shape: 'maw', accent: '#ffe9a8', material: 'resonant', emblem: 'sonar', prop: 'throat' },
    howl_beast:        { shape: 'beast', accent: '#ffcf83', material: 'fur', emblem: 'fang', prop: 'claw', weapon: 'claw' },
    bass_gorge:        { shape: 'maw', accent: '#ffcf83', material: 'rubber', emblem: 'sub', prop: 'woofer' },
    feedback_wraith:   { shape: 'robe', accent: '#ffe2bd', material: 'haze', emblem: 'echo', prop: 'echo' },
    script_tyrant:     { shape: 'robe', accent: '#ffd36e', material: 'paper', emblem: 'script', prop: 'crown' },
    redpen_knight:     { shape: 'golem', accent: '#ff4d5e', material: 'lacquer', emblem: 'stamp', prop: 'plume', weapon: 'redpen' },
    footnote_golem:    { shape: 'golem', accent: '#d8b8ff', material: 'paperstone', emblem: 'footnote', prop: 'bookshield', weapon: 'tablet' },
    offline_weaver:    { shape: 'spider', accent: '#b7f4ff', material: 'wire', emblem: 'web', prop: 'spinner' },
    firewall_hound:    { shape: 'beast', accent: '#ffc36b', material: 'emberhide', emblem: 'flame', prop: 'firecollar', weapon: 'claw' },
    packet_glutton:    { shape: 'maw', accent: '#aaf4ff', material: 'glass', emblem: 'packet', prop: 'packetMaw' },
    static_colossus:   { shape: 'golem', accent: '#83eeff', material: 'copper', emblem: 'coil', prop: 'tesla', weapon: 'gauntlet' },
    overmix_demon:     { shape: 'beast', accent: '#ffa0cf', material: 'vinyl', emblem: 'equalizer', prop: 'horns', weapon: 'mic' },
    fader_brute:       { shape: 'golem', accent: '#ff89ad', material: 'granite', emblem: 'fader', prop: 'rockcrown', weapon: 'stonefader' },
    vinyl_phoenix:     { shape: 'winged', accent: '#ffd7ff', material: 'shellac', emblem: 'groove', prop: 'recordcrest' },
    subwoofer_titan:   { shape: 'machine', accent: '#ff8bbc', material: 'speakercloth', emblem: 'woofer', prop: 'dualsub', weapon: 'bassarms' },
    midnight_seeker:   { shape: 'machine', accent: '#ffe08a', material: 'brass', emblem: 'spotlight', prop: 'searchlamp' },
    curtain_reaper:    { shape: 'robe', accent: '#d2b4ff', material: 'velvet', emblem: 'curtain', prop: 'veil', weapon: 'scythe' },
    spotlight_phantom:{ shape: 'robe', accent: '#fff0a8', material: 'glass', emblem: 'crosshair', prop: 'prism' },
    final_chronometer:{ shape: 'machine', accent: '#7ef3f4', material: 'brass', emblem: 'clock', prop: 'clockface' },
    ender_curtain:     { shape: 'robe', accent: '#ffb8d5', material: 'silk', emblem: 'finale', prop: 'splitveil', weapon: 'twinScythe' },
  };
  // One independent boss portrait per id; large silhouettes are not recycled between bosses.
  const BOSS_SPRITE = {
    echo_maw: { path: 'bosses/cartoon/gili.png' },
    howl_beast: { path: 'bosses/cartoon/argus.png' },
    bass_gorge: { path: 'bosses/cartoon/dragon.png' },
    feedback_wraith: { path: 'bosses/cartoon/ghost.png' },
    script_tyrant: { path: 'bosses/cartoon/necro.png' },
    redpen_knight: { path: 'bosses/cartoon/brad_bio.png' },
    footnote_golem: { path: 'bosses/cartoon/golem.png' },
    offline_weaver: { path: 'bosses/cartoon/spider_01.png' },
    firewall_hound: { path: 'bosses/cartoon/orc.png' },
    packet_glutton: { path: 'bosses/cartoon/slime_a.png' },
    static_colossus: { path: 'bosses/cartoon/turtle_01.png' },
    overmix_demon: { path: 'bosses/cartoon/kingshroom.png' },
    fader_brute: { path: 'bosses/dungeon-crawl-upscale/stone_giant_2x.png', pixel: true },
    vinyl_phoenix: { path: 'bosses/cartoon/skullwing_ether.png' },
    subwoofer_titan: { path: 'bosses/cartoon/mecha.png' },
    midnight_seeker: { path: 'bosses/cartoon/shadow.png' },
    curtain_reaper: { path: 'bosses/cartoon/skell.png' },
    spotlight_phantom: { path: 'bosses/cartoon/snake.png' },
    final_chronometer: { path: 'bosses/dungeon-crawl-upscale/bone_dragon_2x.png', pixel: true },
    ender_curtain: { path: 'bosses/cartoon/zumbi.png' },
  };
  const MAP_ART = [
    { floor: 'maps/topdown-dungeon/floors/floor-wood-01-64x64.webp', wall: 'maps/topdown-dungeon/walls/wall-concrete-01-64x64.webp', tint: 'rgba(255,179,92,.10)', light: '#ffb35c' },
    { floor: 'maps/topdown-dungeon/floors/floor-stone-1-64x64.webp', wall: 'maps/topdown-dungeon/walls/wall-brick-01-64x64.webp', tint: 'rgba(255,159,67,.08)', light: '#ff9f43' },
    { floor: 'maps/topdown-dungeon/floors/floor-metal-01-64x64.webp', wall: 'maps/topdown-dungeon/walls/wall-metal-01-64x64.webp', tint: 'rgba(126,224,255,.09)', light: '#7ee0ff' },
    { floor: 'maps/topdown-dungeon/floors/floor-metal-02-64x64.webp', wall: 'maps/topdown-dungeon/walls/wall-brick-03-64x64.webp', tint: 'rgba(247,143,179,.09)', light: '#f78fb3' },
    { floor: 'maps/topdown-dungeon/floors/floor-wood-02-64x64.webp', wall: 'maps/topdown-dungeon/walls/wall-concrete-02-64x64.webp', tint: 'rgba(255,209,102,.08)', light: '#ffd166' },
    { floor: 'maps/topdown-dungeon/floors/floor-stone-02-64x64.webp', wall: 'maps/topdown-dungeon/walls/wall-brick-02-64x64.webp', tint: 'rgba(77,208,225,.09)', light: '#4dd0e1' },
  ];
  // Sparse, fixed world props baked into one transparent canvas for the active theme.
  const SCENE_DECOR = [
    [
      { path: 'props/indoor/speaker.png', x: .12, y: .22, w: 70, h: 70, alpha: .68, pixel: true },
      { path: 'props/indoor/retro-stereo.png', x: .86, y: .24, w: 76, h: 76, alpha: .7, pixel: true },
      { path: 'props/indoor/2bit-radio.png', sx: 0, sy: 0, sw: 129, sh: 129, x: .16, y: .78, w: 74, h: 74, alpha: .61, pixel: true },
    ],
    [
      { path: 'props/indoor/office-objects.png', sx: 345, sy: 24, sw: 90, sh: 50, x: .14, y: .23, w: 100, h: 58, alpha: .56, pixel: true },
      { path: 'props/indoor/home-objects.png', sx: 0, sy: 0, sw: 64, sh: 64, x: .84, y: .23, w: 76, h: 76, alpha: .63, pixel: true },
      { path: 'props/indoor/office-appliances.png', sx: 0, sy: 0, sw: 32, sh: 32, x: .16, y: .77, w: 68, h: 68, alpha: .66, pixel: true },
    ],
    [
      { path: 'props/indoor/electronics-sheet.png', sx: 0, sy: 0, sw: 32, sh: 32, x: .13, y: .22, w: 66, h: 66, alpha: .69, pixel: true },
      { path: 'props/indoor/misc-electronics-sheet.png', sx: 32, sy: 0, sw: 32, sh: 32, x: .86, y: .22, w: 64, h: 64, alpha: .66, pixel: true },
      { path: 'props/sci-fi/sci-fi-object-set.png', sx: 0, sy: 0, sw: 32, sh: 32, x: .14, y: .78, w: 74, h: 74, alpha: .62, pixel: true },
    ],
    [
      { path: 'props/indoor/speaker.png', x: .13, y: .22, w: 78, h: 78, alpha: .7, pixel: true },
      { path: 'props/indoor/retro-stereo.png', x: .86, y: .24, w: 80, h: 80, alpha: .72, pixel: true },
      { path: 'props/indoor/2bit-radio.png', sx: 129, sy: 0, sw: 129, sh: 129, x: .84, y: .78, w: 72, h: 72, alpha: .63, pixel: true },
    ],
    [
      { path: 'props/indoor/lamps/Light_Spot_1.png', x: .13, y: .2, w: 78, h: 58, alpha: .76, pixel: true },
      { path: 'props/indoor/oriental-rug.png', x: .85, y: .28, w: 105, h: 105, alpha: .44, pixel: false, flat: true },
      { path: 'props/indoor/couches.png', sx: 0, sy: 0, sw: 50, sh: 64, x: .15, y: .77, w: 82, h: 72, alpha: .58, pixel: true },
    ],
    [
      { path: 'props/clocks/clock-animation.png', sx: 0, sy: 0, sw: 290, sh: 290, frames: 12, cols: 6, fps: 1.5, x: .14, y: .22, w: 86, h: 86, alpha: .7, pixel: true },
      { path: 'props/clocks/sand-clock.png', x: .86, y: .25, w: 60, h: 96, alpha: .68, pixel: false },
      { path: 'props/clocks/simple-clock-16x16.png', sx: 0, sy: 0, sw: 16, sh: 16, frames: 8, cols: 8, fps: 2, x: .16, y: .78, w: 64, h: 64, alpha: .67, pixel: true },
    ],
  ];
  const CARD_ART = {
    frost_nova: 'ui/card-art/ice-shards.webp', haruka: 'ui/card-art/ice-sword.webp',
    flamestrike: 'ui/card-art/fire-sword.webp', chain_lightning: 'ui/card-art/concept-lightning.webp',
    whirlwind: 'ui/card-art/concept-wind.webp', slash: 'ui/card-art/fire-arrows-1.webp',
    orbit_sword: 'ui/card-art/lightning-sword.webp', boomerang: 'ui/card-art/fire-arrows-2.webp',
    dousha: 'ui/card-art/combine-power.webp', dongaili: 'ui/card-art/concept-electricity.webp',
    xingxi: 'ui/card-art/fire-arrows-3.webp', limo: 'ui/card-art/shadow-spell.webp',
    yuka: 'ui/card-art/concept-fire.webp', anwan: 'ui/card-art/lightning-sword.webp',
    shengge: 'ui/card-art/fire-sword.webp', rutice: 'ui/card-art/concept-wind.webp',
    qibao: 'ui/card-art/revive-2.webp',
  };
  // 场地 debuff：首领周期性改造地形（落石障碍 / 冰地板减速）
  const BOSS_FIELD = { fader_brute: 'rocks', final_chronometer: 'frostfloor' };
  const BOSS_DEFS = {};
  const BOSS_BY_THEME = [[], [], [], [], [], []];
  ALL_BOSSES.forEach((b) => {
    b.shape = (BOSS_VISUALS[b.id] && BOSS_VISUALS[b.id].shape) || BOSS_SHAPE[b.id] || 'maw';
    if (BOSS_FIELD[b.id]) b.field = BOSS_FIELD[b.id];
    BOSS_DEFS[b.id] = b;
    BOSS_BY_THEME[b.theme].push(b.id);
  });
  const BOSS_SLOT_MULT = [0.48, 1.2, 2.1, 3.35, 5.1];

  // 我方武器/技能卡（参考 Azeroth Survivors 技能库：近战斩击、环绕、回旋、链电、旋风、火池、冰环）
  const WEAPON_ORDER = ['slash', 'orbit_sword', 'boomerang', 'chain_lightning', 'whirlwind', 'flamestrike', 'frost_nova'];
  const WEAPONS = {
    slash: {
      name: '竹光剑', short: '斩', color: '#9ef0c7', max: 5,
      desc(level) {
        return [
          '', '向前方扇形挥砍，造成 26 伤害并击退。',
          '斩击伤害 36，范围更大，冷却 0.95 秒。',
          '斩击伤害 48，一次横扫更远。',
          '斩击伤害 62，冷却 0.8 秒，命中缩短冷却。',
          '终极「竹光三段」：伤害 80，连续两段横斩 + 一段大范围纵斩。',
        ][level] || '';
      },
    },
    orbit_sword: {
      name: '旋刃飞剑', short: '旋', color: '#8fd8ff', max: 5,
      desc(level) {
        return [
          '', '召唤 1 把飞剑环绕自身旋转切割敌人，每把 10 伤害。',
          '飞剑伤害 14，旋转半径更大。',
          '2 把飞剑环绕，伤害 18。',
          '2 把飞剑，伤害 23，转速更快。',
          '终极「剑轮」：3 把飞剑环绕，伤害 29，切割间隔缩短。',
        ][level] || '';
      },
    },
    boomerang: {
      name: '回旋飞剑', short: '回', color: '#ffd166', max: 5,
      desc(level) {
        return [
          '', '向最近敌人掷出飞剑，去程与回程各切割一次，伤害 28。',
          '飞剑伤害 38，飞行距离更远。',
          '飞剑伤害 50，回程吸附少量竹笋。',
          '飞剑伤害 64，一次投出 2 把。',
          '终极「剑雨回旋」：伤害 84，一次投出 3 把飞剑。',
        ][level] || '';
      },
    },
    chain_lightning: {
      name: '连锁闪电', short: '链', color: '#7ee8ff', max: 5,
      desc(level) {
        return [
          '', '召来闪电在 2 个敌人之间弹跳，每次命中 22 伤害。',
          '弹跳 3 个目标，伤害 30。',
          '弹跳 4 个目标，伤害 40。',
          '弹跳 5 个目标，伤害 52。',
          '终极「风暴链」：弹跳 6 个目标，伤害 68，冷却更短。',
        ][level] || '';
      },
    },
    whirlwind: {
      name: '旋风斩', short: '风', color: '#b7f0a8', max: 5,
      desc(level) {
        return [
          '', '原地旋转挥砍，对周围 78 范围所有敌人造成 24 伤害。',
          '范围 90，伤害 32。',
          '范围 102，伤害 42。',
          '范围 116，伤害 54。',
          '终极「剑刃风暴」：范围 132，伤害 70 并击退敌人。',
        ][level] || '';
      },
    },
    flamestrike: {
      name: '烈焰风暴', short: '焰', color: '#ff8a5c', max: 5,
      desc(level) {
        return [
          '', '在最近敌人脚下点燃持续 2.4 秒的火池，每 0.45 秒造成 12 伤害。',
          '火池每跳伤害 16。',
          '同时点燃 2 个火池，每跳 21 伤害。',
          '火池每跳 27 伤害，持续更久。',
          '终极「炎爆」：一次点燃 3 个火池，每跳 35 伤害，持续 3.4 秒。',
        ][level] || '';
      },
    },
    frost_nova: {
      name: '寒冰新星', short: '霜', color: '#9fe8ff', max: 5,
      desc(level) {
        return [
          '', '释放扩散冰环，对 130 范围内敌人造成 18 伤害并减速 35%，持续 1.8 秒。',
          '伤害 24，范围 148。',
          '伤害 31，范围 166。',
          '伤害 40，范围 186，冷却更短。',
          '终极「绝对零度」：伤害 52，范围 210，减速持续更久并短暂定身。',
        ][level] || '';
      },
    },
  };

  const GAME_VERSION = 3;

  // ---------------------------------------------------------------------------
  // 运行创建
  // ---------------------------------------------------------------------------
  function createRun(opts) {
    opts = opts || {};
    const seed = seededDefault(opts.seed);
    const difficulty = DIFF_DEFS[opts.difficulty] ? opts.difficulty : 'normal';
    const run = {
      version: GAME_VERSION, seed, rngState: seed, time: 0, stage: 'playing', difficulty,
      nextId: 1, pendingLevelUps: 0, upgradeChoices: [],
      player: {
        x: ARENA_W / 2, y: ARENA_H / 2, r: 16, hp: 120, maxHp: 120, speed: 218,
        level: 1, xp: 0, xpNext: xpNeed(1), pickup: 72, xpMult: 1,
        invuln: 0, hurtFlash: 0, facingX: 1, facingY: 0, overdrive: 0,
        dashCd: 0, dashT: 0, dashVx: 0, dashVy: 0, dashHit: null, frostT: 0,
      },
      upgrades: {}, passives: {}, weapons: {}, timers: {}, casts: {},
      compVisuals: {},
      node: 0, nodeChangedAt: 0, nodeTheme: 0, // 当前节点与最近换场时间（背景、小怪池随节点切换）
      plan: [], schedule: [], // 每局随机 5 个不同主题的首领
      zoneEventAt: 32, zoneEventText: '', zoneEventUntil: 0, zoneEvents: 0, // 区域环境事件
      obstacles: [], // 场地障碍物 + 首领召唤的临时障碍
      enemies: [], projectiles: [], bullets: [], pickups: [], effects: [], zones: [], rings: [],
      hazards: [], // 地面预警：延迟爆炸圈 / 光束 / 扩散声浪 / 全屏光带
      spawnedBosses: {}, pendingOmenKey: null, // 已登场首领 / 铺垫中的下一位首领
      items: [], itemDrops: [], bulletFreeze: 0,
      damageTexts: [], shake: 0, viewW: 0, viewH: 0,
      stats: { kills: 0, eliteKills: 0, bossKills: 0, damage: 0, xp: 0, levelUps: 0, revives: 0, itemsDropped: 0, itemsUsed: 0 },
      nextSpawn: 0.5, nextEliteTime: 45, revivesUsed: 0,
      aura: { r: 0, slow: 0 }, result: null,
    };
    FUSION_ORDER.forEach((k) => { run.upgrades[k] = 0; });
    PASSIVE_ORDER.forEach((k) => { run.passives[k] = 0; });
    WEAPON_ORDER.forEach((k) => { run.weapons[k] = 0; });
    run.player.shield = 0;
    run.upgrades.dousha = 1;
    run.timers.dousha = 0.35;
    run.casts = {};
    // 每局从 6 个主题中随机抽 5 个，每个主题随机 1 位首领：20 位首领池 → 每局 5 位
    const themeOrder = [0, 1, 2, 3, 4, 5];
    shuffle(run, themeOrder);
    for (let i = 0; i < BOSS_TIMES.length; i++) {
      const th = themeOrder[i];
      const keys = BOSS_BY_THEME[th];
      const key = keys[randInt(run, keys.length)];
      run.plan.push({ t: BOSS_TIMES[i], key, theme: th, slot: i });
    }
    run.schedule = run.plan.map((p) => ({ t: p.t, key: p.key }));
    run.nodeTheme = run.plan[0].theme;
    generateObstacles(run, run.nodeTheme, run.player.x, run.player.y);
    return run;
  }

  function getFusion(key) { return FUSIONS[key] || null; }
  function getLevel(run, key) { return run && run.upgrades ? (run.upgrades[key] || 0) : 0; }
  function getPassive(run, key) { return run && run.passives ? (run.passives[key] || 0) : 0; }
  function getWeapon(run, key) { return run && run.weapons ? (run.weapons[key] || 0) : 0; }
  function planAt(run, idx) { return run && run.plan ? (run.plan[idx] || run.plan[run.plan.length - 1]) : null; }
  function cdMult(run) {
    const base = Math.max(0.55, 1 - 0.07 * getPassive(run, 'director'));
    return Math.max(0.35, base * (run && run.player && run.player.overdrive > 0 ? 0.5 : 1));
  }
  function rollChoices(run) {
    const owned = [];
    const fresh = [];
    const passives = [];
    const weapons = [];
    FUSION_ORDER.forEach((key) => {
      const lv = getLevel(run, key);
      if (lv >= FUSIONS[key].max) return;
      if (lv > 0) owned.push(key); else fresh.push(key);
    });
    PASSIVE_ORDER.forEach((key) => {
      if (getPassive(run, key) < PASSIVES[key].max) passives.push(key);
    });
    WEAPON_ORDER.forEach((key) => {
      if (getWeapon(run, key) < WEAPONS[key].max) weapons.push(key);
    });
    shuffle(run, owned);
    shuffle(run, fresh);
    shuffle(run, passives);
    shuffle(run, weapons);
    const picked = [];
    // 先保证有 2 张合体卡，第三张在武器卡 / 设备支援卡 / 合体卡之间随机
    if (owned.length) picked.push(owned.pop());
    if (fresh.length) picked.push(fresh.pop());
    while (picked.length < 2 && (owned.length || fresh.length)) {
      if (owned.length && (!fresh.length || rand(run) < 0.55)) picked.push(owned.pop());
      else if (fresh.length) picked.push(fresh.pop());
      else picked.push(owned.pop());
    }
    if (picked.length >= 2 && run.player.level >= 2) {
      const r = rand(run);
      if (r < 0.34 && weapons.length) picked.push(weapons.pop());
      else if (r < 0.70 && passives.length) picked.push(passives.pop());
    }
    while (picked.length < 3 && weapons.length) picked.push(weapons.pop());
    while (picked.length < 3 && passives.length) picked.push(passives.pop());
    while (picked.length < 3 && (owned.length || fresh.length)) {
      if (owned.length && (!fresh.length || rand(run) < 0.55)) picked.push(owned.pop());
      else if (fresh.length) picked.push(fresh.pop());
      else picked.push(owned.pop());
    }
    // 如果可用选项不足 3 个（几乎不会发生），补通用强化
    while (picked.length < 3) picked.push('__heal_' + picked.length);
    shuffle(run, picked);
    return picked.map((key) => {
      if (key.indexOf('__heal_') === 0) {
        return { key: 'heal', generic: true, level: 1, isNew: false, title: '奶茶续命', desc: '回复 25 点生命，最大生命 +8。', color: '#f7b267', short: '奶' };
      }
      if (WEAPONS[key]) {
        const wdef = WEAPONS[key];
        const lv = getWeapon(run, key);
        const next = lv + 1;
        return {
          key, kind: 'weapon', level: next, isNew: lv === 0, ultimate: next >= wdef.max,
          title: wdef.name, skill: next >= wdef.max ? '终极武装' : '新武器', desc: wdef.desc(next), color: wdef.color, short: wdef.short,
        };
      }
      if (PASSIVES[key]) {
        const pdef = PASSIVES[key];
        const lv = getPassive(run, key);
        const next = lv + 1;
        return {
          key, kind: 'passive', level: next, isNew: lv === 0, ultimate: next >= pdef.max,
          title: pdef.name, skill: '设备支援', desc: pdef.desc(next), color: pdef.color, short: pdef.short,
        };
      }
      const f = FUSIONS[key]; const lv = getLevel(run, key); const next = lv + 1;
      const ultimate = next >= 5;
      return {
        key, kind: 'fusion', level: next, isNew: lv === 0, ultimate,
        title: f.name,
        skill: ultimate ? f.ultimate : f.skill,
        desc: f.desc(next),
        color: f.color, short: f.short,
      };
    });
  }

  function openLevelUp(run) {
    run.stage = 'levelup';
    run.upgradeChoices = rollChoices(run);
  }

  function chooseUpgrade(run, index) {
    if (!run || run.stage !== 'levelup') return { ok: false, error: '当前不在升级选择' };
    const ch = run.upgradeChoices[index];
    if (!ch) return { ok: false, error: '无效选项' };
    if (ch.key === 'heal') {
      run.player.maxHp += 8;
      healPlayer(run, 25);
    } else if (PASSIVES[ch.key]) {
      const pdef = PASSIVES[ch.key];
      const lv = getPassive(run, ch.key);
      if (lv >= pdef.max) return { ok: false, error: '已满级' };
      run.passives[ch.key] = lv + 1;
      if (ch.key === 'thermos') {
        run.player.maxHp += 12;
        healPlayer(run, 12);
      } else if (ch.key === 'coffee') {
        run.player.maxHp += 10;
        healPlayer(run, 10);
      }
    } else if (WEAPONS[ch.key]) {
      const wdef = WEAPONS[ch.key];
      const lv = getWeapon(run, ch.key);
      if (lv >= wdef.max) return { ok: false, error: '已满级' };
      const next = lv + 1;
      run.weapons[ch.key] = next;
      if (next === 1 && run.timers['w_' + ch.key] == null) run.timers['w_' + ch.key] = 0.2;
    } else {
      const f = FUSIONS[ch.key];
      if (!f) return { ok: false, error: '无效选项' };
      const lv = getLevel(run, ch.key);
      if (lv >= f.max) return { ok: false, error: '已满级' };
      const next = lv + 1;
      run.upgrades[ch.key] = next;
      if (next === 1 && run.timers[ch.key] == null) run.timers[ch.key] = ch.key === 'dousha' ? 0.2 : 0.45;
      if (ch.key === 'limo' && run.timers.limoPulse == null) run.timers.limoPulse = 2.6 * cdMult(run);
    }
    run.pendingLevelUps = Math.max(0, run.pendingLevelUps - 1);
    if (run.pendingLevelUps > 0) openLevelUp(run);
    else { run.stage = 'playing'; run.upgradeChoices = []; }
    return { ok: true, choice: ch };
  }

  function finishRun(run, victory) {
    if (!run || run.stage === 'result') return run;
    run.stage = 'result';
    run.upgradeChoices = [];
    const p = run.player;
    const df = DIFF_DEFS[run.difficulty] || DIFF_DEFS.normal;
    const rawScore = Math.floor(Math.min(run.time, 1050) * 8 + run.stats.kills * 6 + p.level * 180 + run.stats.bossKills * 900 + (victory ? 5000 : 0));
    const score = Math.max(1, Math.floor(rawScore * df.score));
    const active = FUSION_ORDER.filter((k) => getLevel(run, k) > 0).map((k) => ({ key: k, level: getLevel(run, k), name: FUSIONS[k].name }));
    const activePassives = PASSIVE_ORDER.filter((k) => getPassive(run, k) > 0).map((k) => ({ key: k, level: getPassive(run, k), name: PASSIVES[k].name }));
    const activeWeapons = WEAPON_ORDER.filter((k) => getWeapon(run, k) > 0).map((k) => ({ key: k, level: getWeapon(run, k), name: WEAPONS[k].name }));
    run.result = {
      victory: !!victory, time: +run.time.toFixed(2), level: p.level, kills: run.stats.kills,
      eliteKills: run.stats.eliteKills, bossKills: run.stats.bossKills, score,
      difficulty: df.id, diffName: df.name, scoreMult: df.score,
      upgrades: active, passives: activePassives, weapons: activeWeapons, revives: run.stats.revives,
    };
    return run;
  }

  // ---------------------------------------------------------------------------
  // 实体与伤害
  // ---------------------------------------------------------------------------
  function aliveEnemies(run) { return run.enemies.filter((e) => e.hp > 0 && !e.dead); }
  function nearestEnemy(run, x, y, filter) {
    let best = null, bd = Infinity;
    for (let i = 0; i < run.enemies.length; i++) {
      const e = run.enemies[i];
      if (e.hp <= 0 || e.dead || (filter && !filter(e))) continue;
      const d = dist2(e.x, e.y, x, y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function nearestEnemies(run, x, y, n, filter) {
    const arr = [];
    for (let i = 0; i < run.enemies.length; i++) {
      const e = run.enemies[i];
      if (e.hp <= 0 || e.dead || (filter && !filter(e))) continue;
      arr.push({ e, d: dist2(e.x, e.y, x, y) });
    }
    arr.sort((a, b) => a.d - b.d);
    return arr.slice(0, n).map((x) => x.e);
  }

  function addEffect(run, fx) { run.effects.push(fx); if (run.effects.length > 120) run.effects.splice(0, run.effects.length - 120); }
  // 纯绘制动作时间戳；不参与 step、攻击判定或实体移动。
  function setPlayerVisual(run, kind, angle, dur) {
    const p = run && run.player;
    if (!p) return;
    if (!p.visualActions) p.visualActions = {};
    const action = { kind, startAt: run.time, angle: angle == null ? Math.atan2(p.facingY || 0, p.facingX || 1) : angle, dur: dur || 0.28 };
    p.visualActions[kind] = action;
    p.visualAction = action; // 兼容旧诊断字段；绘制主体按优先级读取 visualActions。
  }
  function setCompanionVisual(run, key) {
    if (!run.compVisuals) run.compVisuals = {};
    run.compVisuals[key] = { startAt: run.time, dur: key === 'qibao' ? 0.34 : 0.3 };
    // 保留旧接口供现有诊断/回归脚本读取；绘制已改用每角色独立时间戳。
    run.compCast = { key, t: run.compVisuals[key].dur };
  }
  function easeOutCubic(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }
  function easeOutBack(t) {
    t = clamp(t, 0, 1);
    const c = 1.35;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  }
  function recordEnemyHitVisual(run, e, opts, amount, crit) {
    const hx = opts && Number.isFinite(opts.sourceX) ? opts.sourceX : (run.player ? run.player.x : e.x);
    const hy = opts && Number.isFinite(opts.sourceY) ? opts.sourceY : (run.player ? run.player.y : e.y);
    e.hitVisual = { at: run.time, dx: e.x - hx, dy: e.y - hy, heavy: !!crit || amount > e.maxHp * 0.08 };
  }
  function addPulse(run, x, y, r, color, dur) {
    addEffect(run, { type: 'pulse', x, y, r, maxR: r, t: 0, dur: dur || 0.35, color: color || '#fff' });
  }
  // 漂浮伤害数字（引擎侧只记录，绘制在浏览器层；不消耗随机数，保持仿真确定性）
  function addDamageText(run, x, y, amount, crit) {
    const v = Math.round(amount);
    if (!v || !run.damageTexts) return;
    const arr = run.damageTexts;
    if (arr.length >= 48) arr.shift();
    arr.push({
      x: x + ((arr.length % 5) - 2) * 8, y,
      t: 0, dur: 0.7, v: Math.abs(v), crit: !!crit, player: v < 0,
      drift: ((arr.length % 3) - 1) * 16,
    });
  }
  function addDashFx(run, x1, y1, x2, y2, w, color, dur) {
    addEffect(run, { type: 'dash', x1, y1, x2, y2, w, t: 0, dur: dur || 0.22, color: color || '#fff' });
  }
  function addProjectile(run, o) {
    const ang = o.angle != null ? o.angle : Math.atan2(o.vy || 0, o.vx || 1);
    const met = 1 + 0.08 * getPassive(run, 'metronome');
    const sp = (o.speed || 400) * met;
    const p = {
      id: run.nextId++, x: o.x, y: o.y,
      vx: o.vx != null ? o.vx * met : Math.cos(ang) * sp,
      vy: o.vy != null ? o.vy * met : Math.sin(ang) * sp,
      speed: sp, r: o.r || 7, dmg: o.dmg || 10, pierce: o.pierce || 0, life: o.life || 1.8, age: 0,
      color: o.color || '#7ee081', kind: o.kind || 'shot', targetId: o.targetId || 0,
      angle: ang, hit: new Set(), dead: false, source: o.source || '',
    };
    run.projectiles.push(p);
    // 发射动作：豆沙发射弹幕时立牌后坐 + 出膛闪光（视觉反馈，不影响判定）
    if (run.player) {
      run.player.castT = 0.18;
      run.player.castAng = ang;
      setPlayerVisual(run, 'shot', ang, 0.22);
      run.player.visualShotSeq = (run.player.visualShotSeq || 0) + 1;
    }
    return p;
  }
  function addBullet(run, x, y, angle, speed, dmg, r, color, life) {
    run.bullets.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, dmg, r: r || 7, color: color || '#ff6b6b', life: life || 5 });
  }
  function addPickup(run, x, y, type, value) {
    if (run.pickups.length >= MAX_PICKUPS) {
      // 拾取物达到上限时把新经验并到离玩家最近的经验上，避免后期经验全堆在远处捡不到
      if (type === 'xp') {
        const p = run.player;
        let best = null, bd = Infinity;
        for (let i = 0; i < run.pickups.length; i++) {
          const g = run.pickups[i];
          if (g.type !== 'xp') continue;
          const d = dist2(g.x, g.y, p.x, p.y);
          if (d < bd) { bd = d; best = g; }
        }
        if (best) best.value += value;
      }
      return;
    }
    run.pickups.push({ x, y, type, value, r: type === 'heal' ? 9 : 6, life: 0, vx: (rand(run) - 0.5) * 80, vy: (rand(run) - 0.5) * 80 });
  }
  function dropXp(run, x, y, total) {
    const n = total >= 20 ? Math.min(5, Math.ceil(total / 15)) : 1;
    const val = total / n;
    for (let i = 0; i < n; i++) addPickup(run, x + (rand(run) - 0.5) * 26, y + (rand(run) - 0.5) * 26, 'xp', val);
  }
  function healPlayer(run, amount) {
    if (!run || !run.player || run.player.hp <= 0) return;
    run.player.hp = Math.min(run.player.maxHp, run.player.hp + amount);
  }

  // ---------------------------------------------------------------------------
  // 一次性道具掉落 / 使用
  // ---------------------------------------------------------------------------
  function spawnItemDrop(run, x, y, key) {
    const k = ITEM_DEFS[key] ? key : pick(run, ITEM_ORDER);
    if (!run.itemDrops) run.itemDrops = [];
    if (run.itemDrops.length >= MAX_ITEM_DROPS) run.itemDrops.shift();
    run.stats.itemsDropped++;
    run.itemDrops.push({
      x, y, vx: (rand(run) - 0.5) * 90, vy: (rand(run) - 0.5) * 90,
      key: k, age: 0, magnet: false,
    });
    addPulse(run, x, y, 26, ITEM_DEFS[k].color, 0.35);
  }

  function updateItemDrops(run, dt) {
    const drops = run.itemDrops;
    if (!drops || !drops.length) return;
    const p = run.player;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.age += dt;
      d.x += d.vx * dt; d.y += d.vy * dt;
      d.vx *= Math.pow(0.02, dt); d.vy *= Math.pow(0.02, dt);
      const dx = p.x - d.x, dy = p.y - d.y;
      const dd = hypot(dx, dy) || 1;
      const canTake = run.items.length < MAX_ITEM_SLOTS;
      if (canTake && (d.magnet || dd <= Math.max(120, p.pickup * 1.8))) {
        if (dd > 18) {
          const sp = d.magnet ? 760 : 340;
          d.x += (dx / dd) * sp * dt; d.y += (dy / dd) * sp * dt;
        } else {
          run.items.push(d.key);
          addPulse(run, p.x, p.y, 60, ITEM_DEFS[d.key].color, 0.28);
          drops.splice(i, 1);
          continue;
        }
      }
      if (d.age > 120) drops.splice(i, 1);
    }
  }

  function useItem(run, index) {
    if (!run || run.stage === 'result' || !run.items || index < 0 || index >= run.items.length) return { ok: false, error: '没有这个道具' };
    const key = run.items[index];
    const def = ITEM_DEFS[key];
    if (!def) return { ok: false, error: '无效道具' };
    const p = run.player;
    if (key === 'magnet') {
      for (let i = 0; i < run.pickups.length; i++) run.pickups[i].magnet = true;
      for (let i = 0; i < run.itemDrops.length; i++) run.itemDrops[i].magnet = true;
      addPulse(run, p.x, p.y, 280, def.color, 0.45);
    } else if (key === 'milktea') {
      healPlayer(run, Math.ceil(p.maxHp * 0.35));
      addPulse(run, p.x, p.y, 90, def.color, 0.35);
    } else if (key === 'mute') {
      run.bulletFreeze = Math.max(run.bulletFreeze || 0, 3);
      const arr = run.enemies.slice();
      for (let i = 0; i < arr.length; i++) {
        const e = arr[i];
        if (e.hp <= 0 || e.dead) continue;
        e.stun = Math.max(e.stun, e.boss ? 1.2 : 3);
      }
      addPulse(run, p.x, p.y, 360, def.color, 0.5);
    } else if (key === 'firework') {
      run.bullets.length = 0;
      const arr = run.enemies.slice();
      for (let i = 0; i < arr.length; i++) {
        const e = arr[i];
        if (e.hp <= 0 || e.dead) continue;
        let dmg;
        if (e.boss) dmg = Math.max(360, Math.round(e.maxHp * 0.04));
        else if (e.elite) dmg = Math.max(320, Math.round(e.maxHp * 0.5) + 120);
        else dmg = e.hp;
        damageEnemy(run, e, dmg, { sourceX: run.player.x, sourceY: run.player.y });
        if (!e.dead) e.stun = Math.max(e.stun, e.boss ? 0.8 : 1.4);
      }
      addPulse(run, p.x, p.y, 420, def.color, 0.55);
    } else if (key === 'shield') {
      p.shield = Math.min(3, (p.shield || 0) + 1);
      addPulse(run, p.x, p.y, 80, def.color, 0.35);
    } else if (key === 'overdrive') {
      p.overdrive = Math.max(p.overdrive || 0, 8);
      addPulse(run, p.x, p.y, 90, def.color, 0.35);
    }
    run.items.splice(index, 1);
    run.stats.itemsUsed++;
    return { ok: true, key };
  }

  function damageEnemy(run, e, amount, opts) {
    if (!e || e.hp <= 0 || e.dead) return 0;
    let dmg = Math.max(0, Number(amount) || 0);
    const lampLv = getPassive(run, 'lamp');
    if (lampLv > 0) dmg *= 1 + 0.10 * lampLv;
    // 剪辑台：对精英与首领特攻
    const editLv = getPassive(run, 'editor');
    if (editLv > 0 && (e.elite || e.boss)) dmg *= 1 + 0.12 * editLv;
    const critLv = getPassive(run, 'crit');
    let crit = false;
    if (critLv > 0 && rand(run) < 0.06 * critLv) { dmg *= 2; crit = true; }
    if (!opts || !opts.ignoreMark) {
      const an = getLevel(run, 'anwan');
      if (an > 0 && e.marked > 0) dmg *= 1 + 0.10 + 0.02 * an;
    }
    // 干冰机：命中附带减速，持续 1.2 秒（首领效果在移动结算时减半）
    const coolLv = getPassive(run, 'cooler');
    if (coolLv > 0 && dmg > 0) {
      e.chill = 1.2;
      e.chillF = Math.min(0.3, 0.06 * coolLv);
    }
    // 破防易伤：首领被打进硬直后的短暂窗口
    if (e.weakT > 0) dmg *= 1.6;
    // 电场水晶护盾：水晶存活期间巨像减伤 60%（参考 Ossirian / Ras 水晶塔）
    if (e.boss && e.crystals && e.crystals.length && bossCrystalCount(run, e) > 0) dmg *= 0.4;
    // 终幕·安可的「幕障」：开场吸收伤害，时间到后一次性返还（Ender 式护盾）
    if (e.absorbT > 0) {
      e.absorbed = (e.absorbed || 0) + dmg;
      e.flash = Math.max(e.flash || 0, 0.08);
      e.pop = 1;
      if (dmg > 0) recordEnemyHitVisual(run, e, opts, dmg, crit);
      addDamageText(run, e.x, e.y - e.r - 6, dmg, crit);
      return 0;
    }
    // 精英护盾：先吸收，破盾瞬间硬直 1 秒
    let absorbed = 0;
    if (e.shieldHp > 0) {
      absorbed = Math.min(e.shieldHp, dmg);
      e.shieldHp -= absorbed;
      dmg -= absorbed;
      e.flash = Math.max(e.flash || 0, 0.1);
      e.pop = 1;
      if (absorbed > 0) recordEnemyHitVisual(run, e, opts, absorbed, false);
      addDamageText(run, e.x, e.y - e.r - 6, Math.max(1, Math.round(absorbed)), false);
      if (e.shieldHp <= 0) {
        e.shieldHp = 0;
        e.stun = Math.max(e.stun, 1);
        e.shieldCd = 9;
        addPulse(run, e.x, e.y, e.r + 22, '#8fd8ff', 0.35);
      }
    }
    e.hp -= dmg;
    run.stats.damage += dmg + absorbed;
    // 攻击反馈：受击白闪 + 受击膨胀 + 漂浮伤害数字（暴击更大更金）
    if (dmg > 0) {
      e.flash = e.boss ? 0.08 : 0.12;
      e.pop = 1;
      // 命中方向只供绘制层使用；绝不写回敌人坐标。
      recordEnemyHitVisual(run, e, opts, dmg, crit);
      addDamageText(run, e.x, e.y - e.r - 6, dmg, crit);
      if (crit) addPulse(run, e.x, e.y, e.r + 14, '#ffd166', 0.18);
    }
    // 首领破防：受击积累过热，满 1 进入硬直 + 易伤
    if (e.boss && e.weakT <= 0 && dmg > 0) {
      e.heat = (e.heat || 0) + dmg / e.maxHp * 2.4;
      if (e.heat >= 1) {
        e.heat = 0;
        e.stun = Math.max(e.stun, 2.5);
        e.weakT = 4.5;
        addPulse(run, e.x, e.y, e.r * 2.4, '#7ee8f2', 0.5);
        run.shake = Math.max(run.shake || 0, 8);
      }
    }
    if (e.hp <= 0) {
      e.hp = 0;
      if (!e.dead) {
        e.dead = true;
        addEffect(run, { type: 'death', x: e.x, y: e.y, r: e.r, color: e.boss ? (e.color || '#fff') : (e.color || '#ffb35c'), t: 0, dur: e.boss ? 0.56 : 0.34, seed: e.id, boss: !!e.boss });
        run.stats.kills++;
        // 咖啡机：每击杀 50 个敌人回复 1 点生命
        const coffeeLv = getPassive(run, 'coffee');
        if (coffeeLv > 0 && run.stats.kills % 50 === 0) healPlayer(run, 1);
        // 精英词缀·爆裂：死亡先留 0.65s 红圈预警，再炸到豆沙
        if (e.affix === 'burst') {
          addHazard(run, { kind: 'zone', x: e.x, y: e.y, r: Math.max(40, e.r * 2.2), timer: 0.7, dmg: Math.round(e.dmg * 0.9) + 6, color: '#ff8a5c' });
        }
        // 精英词缀·分裂：死亡时炸出 2 只同类型小怪，场面压力不减
        if (e.affix === 'split') {
          for (let s = 0; s < 2; s++) {
            const a = rand(run) * Math.PI * 2;
            spawnEnemy(run, e.type, e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r,
              { hpMult: 0.32, speedMult: 1.2, summoned: true });
          }
          addPulse(run, e.x, e.y, e.r + 20, '#b7f0a8', 0.3);
        }
        if (e.elite) run.stats.eliteKills++;
        if (e.boss) {
          run.stats.bossKills++;
          run.bullets.length = 0;
          run.hazards.length = 0;
          dropXp(run, e.x, e.y, e.xp || 60);
          const finalBoss = !!e.final || (!!BOSS_DEFS[e.bossKey] && !!BOSS_DEFS[e.bossKey].final);
          addPickup(run, e.x + 14, e.y, 'heal', finalBoss ? 40 : 24);
          if (!finalBoss) {
            // 首领掉落 2 件一次性道具
            spawnItemDrop(run, e.x + 26, e.y, pick(run, ITEM_ORDER));
            spawnItemDrop(run, e.x - 22, e.y + 18, pick(run, ITEM_ORDER));
          }
          addPulse(run, e.x, e.y, e.r * 3.2, e.color || '#fff', 0.5);
          if (finalBoss) finishRun(run, true);
          else {
            // 进入下一节点：主题背景、小怪池、障碍布局与下一位首领说明同步切换
            const idx = typeof e.bossSlot === 'number' ? e.bossSlot : -1;
            if (idx >= 0 && run.node <= idx && idx + 1 < run.plan.length) {
              run.node = idx + 1;
              run.nodeChangedAt = run.time;
              run.nodeTheme = run.plan[run.node].theme;
              generateObstacles(run, run.nodeTheme, run.player.x, run.player.y);
            }
          }
        } else {
          if (e.crystal) {
            // 水晶被拆：播放碎晶脉冲；全部拆完时让首领破盾硬直
            addPulse(run, e.x, e.y, 70, '#8fe8ff', 0.35);
            const owner = e.crystalOwner ? run.enemies.find((en) => en.id === e.crystalOwner && en.hp > 0 && !en.dead) : null;
            if (owner && bossCrystalCount(run, owner) === 0) {
              owner.stun = Math.max(owner.stun, 1.2);
              owner.weakT = Math.max(owner.weakT, 2.6);
              addPulse(run, owner.x, owner.y, owner.r * 2.2, '#8fe8ff', 0.45);
            }
          }
          dropXp(run, e.x, e.y, e.xp || 1);
          if (e.elite) addPickup(run, e.x + 10, e.y, 'heal', 16);
          if (!e.summoned) {
            const dropChance = e.elite ? 0.24 : 0.003;
            if (rand(run) < dropChance) spawnItemDrop(run, e.x, e.y, pick(run, ITEM_ORDER));
          }
        }
      }
    }
    return dmg;
  }
  function damageEnemiesInRadius(run, x, y, radius, dmg, opts) {
    // 范围伤害同时打在可破坏落石上
    hurtRocksInRadius(run, x, y, radius, dmg);
    const arr = run.enemies.slice();
    const hitOpts = Object.assign({ sourceX: x, sourceY: y }, opts || {});
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e.hp <= 0 || e.dead) continue;
      if (dist2(e.x, e.y, x, y) <= (radius + e.r) * (radius + e.r)) damageEnemy(run, e, dmg, hitOpts);
    }
  }
  function hurtPlayer(run, amount) {
    const p = run.player;
    if (!p || run.stage !== 'playing' || p.invuln > 0) return false;
    p.hurtVisualAt = run.time;
    setPlayerVisual(run, 'hit', Math.atan2(p.facingY || 0, p.facingX || 1) + Math.PI, 0.26);
    if ((p.shield || 0) > 0) {
      p.shield--;
      p.invuln = 0.9;
      p.hurtFlash = 0.3;
      run.shake = Math.max(run.shake || 0, 7);
      addDamageText(run, p.x, p.y - 30, -Math.max(1, Math.round(amount)), false);
      addPulse(run, p.x, p.y, 110, '#b39ddb', 0.4);
      // 稳压器：护盾破碎时释放冲击
      const fuseLv = getPassive(run, 'fuse');
      if (fuseLv > 0) {
        damageEnemiesInRadius(run, p.x, p.y, 130 + 10 * fuseLv, 16 + 10 * fuseLv);
        addPulse(run, p.x, p.y, 130 + 10 * fuseLv, '#b39ddb', 0.45);
      }
      return true;
    }
    const dmg = Math.max(1, Math.round(amount));
    const rl = getLevel(run, 'rutice');
    if (p.hp - dmg <= 0 && rl >= 5 && run.revivesUsed < 1) {
      run.revivesUsed++;
      run.stats.revives++;
      p.hp = Math.ceil(p.maxHp * 0.35);
      p.invuln = 1.5; p.hurtFlash = 0.5;
      run.shake = Math.max(run.shake || 0, 14);
      addDamageText(run, p.x, p.y - 30, -dmg, false);
      run.bullets.length = 0;
      damageEnemiesInRadius(run, p.x, p.y, 230, 90, { ignoreMark: true });
      addPulse(run, p.x, p.y, 230, '#4dd0e1', 0.6);
      return true;
    }
    p.hp -= dmg;
    p.invuln = 0.55;
    p.hurtFlash = 0.25;
    run.shake = Math.max(run.shake || 0, dmg >= 30 ? 12 : 8);
    addDamageText(run, p.x, p.y - 30, -dmg, false);
    if (p.hp <= 0) { p.hp = 0; finishRun(run, false); }
    return true;
  }
  function gainXp(run, amount) {
    const p = run.player;
    const val = amount * p.xpMult;
    p.xp += val;
    run.stats.xp += val;
    let leveled = false;
    while (p.xp >= p.xpNext) {
      p.xp -= p.xpNext;
      p.level++;
      p.xpNext = xpNeed(p.level);
      run.stats.levelUps++;
      run.pendingLevelUps++;
      leveled = true;
    }
    if (leveled && run.stage === 'playing') openLevelUp(run);
  }

  // ---------------------------------------------------------------------------
  // 封闭竞技场与障碍物
  // ---------------------------------------------------------------------------
  function rndFor(seed) {
    let x = (seed >>> 0) || 0x9e3779b9;
    return function () {
      x ^= x << 13; x >>>= 0;
      x ^= x >>> 17; x >>>= 0;
      x ^= x << 5; x >>>= 0;
      return x / 4294967296;
    };
  }
  function rectsOverlap(a, b, gap) {
    const g = gap || 0;
    return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + g && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + g;
  }
  function generateObstacles(run, themeIdx, avoidX, avoidY) {
    run.obstacles = [];
    const rnd = rndFor((run.seed ^ ((run.node + 1) * 0x9e3779b1) ^ (themeIdx * 7919)) >>> 0);
    const cx = ARENA_W / 2, cy = ARENA_H / 2;
    let tries = 0;
    while (run.obstacles.length < 6 && tries++ < 80) {
      const w = 58 + rnd() * 74, h = 46 + rnd() * 60;
      const x = 120 + rnd() * (ARENA_W - 240), y = 120 + rnd() * (ARENA_H - 240);
      if (hypot(x - avoidX, y - avoidY) < 200) continue;
      if (hypot(x - cx, y - cy) < 160) continue;
      if (hypot(x - run.player.x, y - run.player.y) < 230) continue;
      const cand = { x, y, w, h };
      let bad = false;
      for (let i = 0; i < run.obstacles.length; i++) {
        if (rectsOverlap(cand, run.obstacles[i], 60)) { bad = true; break; }
        // 障碍之间保留可通行间隙：不要和另一个障碍在同一通道贴太近
      }
      if (bad) continue;
      run.obstacles.push({ id: run.nextId++, x, y, w, h, kind: 'terrain', ttl: 0, maxTtl: 0, color: THEMES[themeIdx] ? THEMES[themeIdx].accent : '#fff' });
    }
  }
  function circleHitsObstacle(run, x, y, r) {
    const arr = run.obstacles || [];
    for (let i = 0; i < arr.length; i++) {
      const o = arr[i];
      const qx = clamp(x, o.x - o.w / 2, o.x + o.w / 2);
      const qy = clamp(y, o.y - o.h / 2, o.y + o.h / 2);
      if ((x - qx) * (x - qx) + (y - qy) * (y - qy) < r * r) return true;
    }
    return false;
  }
  function pointHitsObstacle(run, x, y) {
    const arr = run.obstacles || [];
    for (let i = 0; i < arr.length; i++) {
      const o = arr[i];
      if (x > o.x - o.w / 2 && x < o.x + o.w / 2 && y > o.y - o.h / 2 && y < o.y + o.h / 2) return true;
    }
    return false;
  }
  // 带墙壁与障碍碰撞的移动：按轴分开尝试，撞墙/撞障碍就停在原坐标
  function moveEntity(run, ent, dx, dy, r, opts) {
    const ignoreObs = !!(opts && opts.ignoreObs);
    const noClamp = !!(opts && opts.noClamp);
    let nx = ent.x + dx;
    if (!noClamp) nx = clamp(nx, r, ARENA_W - r);
    if (!ignoreObs && circleHitsObstacle(run, nx, ent.y, r)) nx = ent.x;
    ent.x = nx;
    let ny = ent.y + dy;
    if (!noClamp) ny = clamp(ny, r, ARENA_H - r);
    if (!ignoreObs && circleHitsObstacle(run, ent.x, ny, r)) ny = ent.y;
    ent.y = ny;
  }
  function spawnBarrier(run, x, y, w, h, ttl, color, playerR) {
    const p = run.player;
    const pr = (playerR || 22) + 18;
    x = clamp(x, w / 2 + 26, ARENA_W - w / 2 - 26);
    y = clamp(y, h / 2 + 26, ARENA_H - h / 2 - 26);
    const cand = { x, y, w, h };
    // 不能盖住玩家 / 不能和其他障碍挤死
    const qx = clamp(p.x, x - w / 2, x + w / 2), qy = clamp(p.y, y - h / 2, y + h / 2);
    if ((p.x - qx) * (p.x - qx) + (p.y - qy) * (p.y - qy) < pr * pr) return null;
    for (let i = 0; i < run.obstacles.length; i++) {
      if (rectsOverlap(cand, run.obstacles[i], 14)) return null;
    }
    const o = { id: run.nextId++, x, y, w, h, kind: 'summon', ttl, maxTtl: ttl, color: color || '#ffd166' };
    run.obstacles.push(o);
    addPulse(run, x, y, Math.max(w, h) * 0.7, o.color, 0.35);
    return o;
  }
  // 可破坏落石（首领场地 debuff）：有血量，玩家攻击打碎才消失
  function spawnRockObstacle(run, x, y, hp, size) {
    const p = run.player;
    const w = size || 52, h = Math.round(w * 0.84);
    x = clamp(x, w / 2 + 26, ARENA_W - w / 2 - 26);
    y = clamp(y, h / 2 + 26, ARENA_H - h / 2 - 26);
    const qx = clamp(p.x, x - w / 2, x + w / 2), qy = clamp(p.y, y - h / 2, y + h / 2);
    if ((p.x - qx) * (p.x - qx) + (p.y - qy) * (p.y - qy) < (p.r + 14) * (p.r + 14)) return null;
    const cand = { x, y, w, h };
    for (let i = 0; i < run.obstacles.length; i++) {
      if (rectsOverlap(cand, run.obstacles[i], 8)) return null;
    }
    const o = {
      id: run.nextId++, x, y, w, h, kind: 'rock', ttl: 0, maxTtl: 0,
      hp: hp || 70, maxHp: hp || 70, color: '#b9c6e8', cd: 0, flash: 0, visualLandAt: run.time,
      seed: Math.floor(rand(run) * 1000),
    };
    run.obstacles.push(o);
    // 场上落石封顶：超出就让最老的一块先崩掉，避免把场地堵死
    const rocks = run.obstacles.filter((oo) => oo.kind === 'rock');
    if (rocks.length > 10) damageObstacle(run, rocks[0], 99999);
    return o;
  }
  function damageObstacle(run, o, dmg) {
    if (!o || o.kind !== 'rock' || o.hp <= 0) return false;
    o.hp -= dmg;
    o.flash = 0.1;
    if (o.hp <= 0) {
      const arr = run.obstacles || [];
      const idx = arr.indexOf(o);
      if (idx >= 0) arr.splice(idx, 1);
      addPulse(run, o.x, o.y, Math.max(o.w, o.h) * 0.8, '#cdd8f2', 0.35);
      addDamageText(run, o.x, o.y - 12, Math.max(1, Math.round(dmg)), false);
      run.shake = Math.max(run.shake || 0, 4);
      return true;
    }
    return false;
  }
  function hurtRocksInRadius(run, x, y, radius, dmg) {
    const arr = run.obstacles || [];
    for (let i = 0; i < arr.length; i++) {
      const o = arr[i];
      if (o.kind !== 'rock' || o.hp <= 0) continue;
      const qx = clamp(x, o.x - o.w / 2, o.x + o.w / 2);
      const qy = clamp(y, o.y - o.h / 2, o.y + o.h / 2);
      if ((x - qx) * (x - qx) + (y - qy) * (y - qy) <= radius * radius) damageObstacle(run, o, dmg);
    }
  }
  function hurtRocksInCone(run, x, y, ang, arc, range, dmg) {
    const arr = run.obstacles || [];
    for (let i = 0; i < arr.length; i++) {
      const o = arr[i];
      if (o.kind !== 'rock' || o.hp <= 0) continue;
      const dx = o.x - x, dy = o.y - y;
      const d = hypot(dx, dy);
      if (d > range + Math.max(o.w, o.h) / 2) continue;
      let da = Math.atan2(dy, dx) - ang;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      if (Math.abs(da) > arc + 0.35) continue;
      damageObstacle(run, o, dmg);
    }
  }
  function rockAt(run, x, y, r) {
    const arr = run.obstacles || [];
    for (let i = 0; i < arr.length; i++) {
      const o = arr[i];
      if (o.kind !== 'rock' || o.hp <= 0) continue;
      const qx = clamp(x, o.x - o.w / 2, o.x + o.w / 2);
      const qy = clamp(y, o.y - o.h / 2, o.y + o.h / 2);
      if ((x - qx) * (x - qx) + (y - qy) * (y - qy) <= r * r) return o;
    }
    return null;
  }
  function updateObstacles(run, dt) {
    const arr = run.obstacles || [];
    for (let i = arr.length - 1; i >= 0; i--) {
      const o = arr[i];
      if (o.kind === 'rock') {
        if (o.cd > 0) o.cd -= dt;
        if (o.flash > 0) o.flash -= dt;
        continue;
      }
      if (o.kind !== 'summon') continue;
      o.ttl -= dt;
      if (o.ttl <= 0) {
        addPulse(run, o.x, o.y, Math.max(o.w, o.h) * 0.6, o.color, 0.25);
        arr.splice(i, 1);
      }
    }
  }
  function themeIndexNow(run) { return clamp(run.nodeTheme || 0, 0, THEMES.length - 1); }

  // ---------------------------------------------------------------------------
  // 生成敌人
  // ---------------------------------------------------------------------------
  function scaleNow(run) {
    const t = run.time / 60;
    const df = DIFF_DEFS[run.difficulty] || DIFF_DEFS.normal;
    // 10 分钟局：按 10 分钟压缩经验与血量曲线，系数沿用原版节奏
    return {
      hp: (1 + t * 0.62 + Math.pow(t, 1.55) * 0.08) * df.hp,
      dmg: (1 + t * 0.16) * df.dmg,
    };
  }
  function pickEnemyType(run) {
    const pl = planAt(run, run.node);
    const bdef = pl && BOSS_DEFS[pl.key];
    const keys = (bdef && bdef.minions) || ['danmu', 'echo'];
    const weights = [6, 4];
    let total = 0;
    for (let i = 0; i < keys.length; i++) if (ENEMY_TYPES[keys[i]]) total += weights[i] || 4;
    let r = rand(run) * total;
    for (let i = 0; i < keys.length; i++) {
      if (!ENEMY_TYPES[keys[i]]) continue;
      r -= (weights[i] || 4);
      if (r <= 0) return keys[i];
    }
    return keys[0];
  }
  function spawnPoint(run) {
    const p = run.player;
    // 从封闭竞技场的四条边内侧刷出（不再围绕玩家刷在屏幕外）
    for (let t = 0; t < 10; t++) {
      const side = randInt(run, 4);
      let x, y;
      if (side === 0) { x = 50 + rand(run) * (ARENA_W - 100); y = 46; }
      else if (side === 1) { x = 50 + rand(run) * (ARENA_W - 100); y = ARENA_H - 46; }
      else if (side === 2) { x = 46; y = 50 + rand(run) * (ARENA_H - 100); }
      else { x = ARENA_W - 46; y = 50 + rand(run) * (ARENA_H - 100); }
      if (hypot(x - p.x, y - p.y) < 170) continue;
      if (circleHitsObstacle(run, x, y, 34)) continue;
      return { x, y };
    }
    return { x: 60, y: 60 };
  }
  // 小怪基础模板：按行为统一基础数值，避免随机到后期主题时在 0:00 就遇到高血量小怪
  const MINION_BASE = {
    basic: { hp: 12, speed: 66, dmg: 5, xp: 1 },
    pulse: { hp: 14, speed: 54, dmg: 6, xp: 1 },
    zigzag: { hp: 15, speed: 70, dmg: 6, xp: 1 },
    blink: { hp: 17, speed: 82, dmg: 6, xp: 2 },
    sprint: { hp: 17, speed: 78, dmg: 7, xp: 2 },
    charger: { hp: 20, speed: 64, dmg: 8, xp: 2 },
    shooter: { hp: 16, speed: 50, dmg: 6, xp: 2 },
    bomber: { hp: 16, speed: 68, dmg: 8, xp: 2 },
  };
  function spawnEnemy(run, typeKey, x, y, opts) {
    opts = opts || {};
    const def = ENEMY_TYPES[typeKey] || ENEMY_TYPES.danmu;
    const st = MINION_BASE[def.behavior] || MINION_BASE.basic;
    const sc = scaleNow(run);
    const mult = opts.elite ? 7 : 1;
    const hp = Math.round(st.hp * sc.hp * mult * (opts.hpMult || 1));
    const e = {
      id: run.nextId++, type: typeKey, x, y, r: def.r * (opts.elite ? 1.5 : 1),
      hp, maxHp: hp, speed: st.speed * (opts.elite ? 0.78 : 1) * (opts.speedMult || 1) * (1 + Math.min(0.3, run.time * 0.0005)),
      dmg: Math.max(1, Math.round(st.dmg * sc.dmg * (opts.elite ? 1.45 : 1))),
      xp: st.xp * (opts.elite ? 10 : 1) * (opts.xpMult || 1), color: def.color, label: def.label,
      elite: !!opts.elite, boss: false, marked: 0, stun: 0, hitCd: 0, orbitCd: 0, dead: false, summoned: !!opts.summoned,
      affix: null, omen: null, heat: 0, heatT: 0, weakT: 0,
      chill: 0, chillF: 0, blinkCd: null, atkCd: 1.2 + (run.nextId % 7) * 0.22, fuseT: 0, fuseOn: false, swordCd: 0,
      chargeState: 0, chargeT: 0, chargeCd: 0, chargeTx: 0, chargeTy: 0, chargeVx: 0, chargeVy: 0,
      chargeSpd: 0, chargeDur: 0, chargeCdMax: 3.2,
      shieldHp: 0, shieldMax: 0, shieldCd: 0,
    };
    // 精英随机词缀：冲锋 / 爆裂 / 护盾 / 分裂（可由 opts 强制指定，便于测试）
    if (e.elite) {
      const pool = ['charge', 'burst', 'shield', 'split'];
      e.affix = opts.affix || pool[randInt(run, pool.length)];
      if (e.affix === 'shield') { e.shieldMax = Math.round(e.maxHp * 0.3); e.shieldHp = e.shieldMax; }
      if (e.affix === 'charge') { e.chargeCd = 2.2; e.chargeCdMax = 3.4; }
    }
    run.enemies.push(e);
    return e;
  }
  function spawnBoss(run, key, slot) {
    const def = BOSS_DEFS[key];
    if (!def) return null;
    if (slot == null) {
      slot = 0;
      for (let i = 0; i < run.plan.length; i++) if (run.plan[i].key === key) { slot = i; break; }
    }
    const p = run.player;
    const df = DIFF_DEFS[run.difficulty] || DIFF_DEFS.normal;
    const mult = BOSS_SLOT_MULT[slot] || 1;
    const bossHp = Math.round(def.hp * mult * df.boss);
    const ang = rand(run) * Math.PI * 2;
    const x = clamp(p.x + Math.cos(ang) * 270, 90, ARENA_W - 90);
    const y = clamp(p.y + Math.sin(ang) * 200, 90, ARENA_H - 90);
    const e = {
      id: run.nextId++, type: 'boss_' + key, bossKey: key, boss: true, bossSlot: slot, bossTheme: def.theme,
      shape: def.shape || 'maw',
      x, y, r: def.r,
      hp: bossHp, maxHp: bossHp, speed: def.speed, dmg: Math.round(def.dmg * df.dmg * (0.85 + slot * 0.07)), xp: def.xp, color: def.color, label: def.label,
      elite: false, marked: 0, stun: 0, hitCd: 0, orbitCd: 0, dead: false, phase: 1,
      shootTimer: 1.5, summonTimer: 3.5, castCount: 0,
      affix: null, omen: null, heat: 0, heatT: 0, weakT: 0,
      chill: 0, chillF: 0, blinkCd: null, atkCd: 0, fuseT: 0, fuseOn: false, swordCd: 0,
      // 通用机制：冲锋撞 / 点名落点 / 破防硬直
      chargeState: 0, chargeT: 0, chargeCd: def.archetype === 'melee' ? 4.5 : 7.5, chargeTx: 0, chargeTy: 0, chargeVx: 0, chargeVy: 0,
      chargeSpd: 0, chargeDur: 0, chargeCdMax: def.archetype === 'melee' ? 5.5 : 8.5,
      nameCd: 5.5, sigT: 6, echoT: 0, echoQueue: [],
      sigTimer: def.mechanic === 'ender' ? 4.5 : 6, spawnedAt: run.time,
      absorbT: def.mechanic === 'ender' ? 7 : 0, absorbed: 0,
      laneN: 0, final: slot === run.plan.length - 1,
      shieldHp: 0, shieldMax: 0, shieldCd: 0,
    };
    run.enemies.push(e);
    addPulse(run, x, y, 100, def.color, 0.6);
    if (def.mechanic === 'crystals') spawnBossCrystals(run, e, 2);
    return e;
  }
  // 电场水晶（静电巨像）：水晶存活时本体减伤 75%，全部拆掉后破盾硬直
  function spawnBossCrystals(run, e, count) {
    if (!e.crystals) e.crystals = [];
    const baseA = rand(run) * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = baseA + (Math.PI * 2 * i) / count + (e.crystals.length * 1.3);
      const cx = clamp(e.x + Math.cos(a) * 150, 40, ARENA_W - 40);
      const cy = clamp(e.y + Math.sin(a) * 150, 40, ARENA_H - 40);
      const c = spawnEnemy(run, 'spark', cx, cy, { summoned: true });
      c.crystal = true;
      c.crystalOwner = e.id;
      c.label = '晶';
      c.color = '#8fe8ff';
      c.r = 15;
      c.speed = 0;
      c.dmg = Math.max(6, Math.round(e.dmg * 0.45));
      c.xp = 2;
      c.hp = c.maxHp = Math.max(50, Math.round(e.maxHp * 0.11));
      c.affix = null;
      c.elite = false;
      e.crystals.push(c.id);
    }
    addPulse(run, e.x, e.y, 110, '#8fe8ff', 0.4);
  }
  function bossCrystalCount(run, e) {
    if (!e || !e.crystals || !e.crystals.length) return 0;
    let n = 0;
    for (let i = 0; i < e.crystals.length; i++) {
      const id = e.crystals[i];
      for (let k = 0; k < run.enemies.length; k++) {
        const en = run.enemies[k];
        if (en.id === id && !en.dead && en.hp > 0) { n++; break; }
      }
    }
    return n;
  }
  // 待登场首领：登场前 20 秒开始给场上小怪挂「铺垫」词缀（弱化版机制）
  function pendingOmen(run) {
    for (let i = 0; i < run.plan.length; i++) {
      const b = run.plan[i];
      if (run.spawnedBosses[b.key]) continue;
      return run.time >= b.t - 20 ? b.key : null;
    }
    return null;
  }
  function spawnNormalAtEdge(run, elite) {
    const type = pickEnemyType(run);
    const pt = spawnPoint(run);
    const e = spawnEnemy(run, type, pt.x, pt.y, { elite: !!elite });
    if (elite) e.label = '精英·' + e.label;
    if (!e.summoned) {
      const omen = pendingOmen(run);
      if (omen) e.omen = omen;
    }
    return e;
  }

  // ---------------------------------------------------------------------------
  // 武器触发
  // ---------------------------------------------------------------------------
  function aimAngleToNearest(run, x, y) {
    const e = nearestEnemy(run, x, y);
    const p = run.player;
    if (e) return Math.atan2(e.y - y, e.x - x);
    return Math.atan2(p.facingY || 1, p.facingX || 0);
  }
  function triggerDousha(run, lv) {
    const f = FUSIONS.dousha, p = run.player;
    // 应援灯牌：额外竹笋（1~3 级 +1，4~5 级 +2）
    const gl = getPassive(run, 'glowstick');
    const extra = gl > 0 ? (gl >= 4 ? 2 : 1) : 0;
    const count = f.count[lv] + extra;
    const targets = nearestEnemies(run, p.x, p.y, count);
    const baseAngle = targets.length ? Math.atan2(targets[0].y - p.y, targets[0].x - p.x) : Math.atan2(p.facingY || 1, p.facingX || 0);
    for (let i = 0; i < count; i++) {
      let angle = baseAngle;
      if (targets[i]) angle = Math.atan2(targets[i].y - p.y, targets[i].x - p.x);
      else if (count > 1) angle = baseAngle + (i - (count - 1) / 2) * 0.16;
      addProjectile(run, {
        x: p.x, y: p.y, angle, speed: 520, dmg: f.dmg[lv], pierce: f.pierce[lv], r: 7,
        color: f.color, kind: 'bamboo', life: 1.8,
      });
    }
  }
  function triggerDongaili(run, lv) {
    const p = run.player;
    const count = [0, 1, 2, 2, 3, 4][lv];
    const dmg = [0, 20, 25, 31, 38, 46][lv];
    const pierce = [0, 2, 3, 4, 5, 6][lv];
    const base = aimAngleToNearest(run, p.x, p.y);
    for (let i = 0; i < count; i++) {
      const ang = base + (count > 1 ? (i - (count - 1) / 2) * 0.14 : 0);
      addProjectile(run, { x: p.x, y: p.y, angle: ang, speed: 430, dmg, pierce, r: 11, color: FUSIONS.dongaili.color, kind: 'wave', life: 1.6 });
    }
    run.casts.dongaili = (run.casts.dongaili || 0) + 1;
    if (lv >= 5 && run.casts.dongaili % 2 === 0) {
      for (let i = 0; i < 8; i++) {
        addProjectile(run, { x: p.x, y: p.y, angle: (Math.PI * 2 * i) / 8, speed: 330, dmg: 24, pierce: 1, r: 9, color: '#ffe8a3', kind: 'note', life: 1.8 });
      }
      addPulse(run, p.x, p.y, 90, '#ffd166', 0.35);
    }
  }
  function triggerXingxi(run, lv) {
    const p = run.player;
    const dmg = [0, 30, 40, 52, 66, 82][lv];
    const range = [0, 180, 200, 220, 250, 280][lv];
    const width = [0, 34, 36, 38, 42, 48][lv];
    const dashes = lv >= 5 ? 2 : 1;
    for (let d = 0; d < dashes; d++) {
      const tgt = nearestEnemy(run, p.x, p.y);
      let ang = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.atan2(p.facingY || 1, p.facingX || 0);
      if (d > 0) ang += Math.PI * 0.85;
      const x1 = p.x, y1 = p.y;
      const x2 = p.x + Math.cos(ang) * range, y2 = p.y + Math.sin(ang) * range;
      addDashFx(run, x1, y1, x2, y2, width, FUSIONS.xingxi.color, 0.24);
      const arr = run.enemies.slice();
      for (let i = 0; i < arr.length; i++) {
        const e = arr[i];
        if (e.hp <= 0 || e.dead) continue;
        if (segmentDist(e.x, e.y, x1, y1, x2, y2) <= width + e.r) {
          damageEnemy(run, e, dmg, { sourceX: x1, sourceY: y1 });
        }
      }
      p.x = clamp(x2, p.r, ARENA_W - p.r); p.y = clamp(y2, p.r, ARENA_H - p.r);
      p.invuln = Math.max(p.invuln, 0.4);
      if (run.stage === 'result') return;
    }
  }
  function segmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
    t = clamp(t, 0, 1);
    return hypot(px - (x1 + dx * t), py - (y1 + dy * t));
  }
  function triggerHaruka(run, lv) {
    const p = run.player;
    const radius = [0, 120, 138, 156, 176, 200][lv];
    let dmg = [0, 20, 27, 35, 45, 58][lv];
    let heal = [0, 2, 3, 4, 5, 7][lv];
    let stun = 0.28;
    run.casts.haruka = (run.casts.haruka || 0) + 1;
    const ult = lv >= 5 && run.casts.haruka % 3 === 0;
    if (ult) { dmg = 120; heal = 12; stun = 0.85; }
    const rr = ult ? radius * 1.5 : radius;
    const arr = run.enemies.slice();
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e.hp <= 0 || e.dead) continue;
      if (dist2(e.x, e.y, p.x, p.y) <= (rr + e.r) * (rr + e.r)) {
        damageEnemy(run, e, dmg, { sourceX: p.x, sourceY: p.y });
        if (!e.dead) e.stun = Math.max(e.stun, e.boss ? stun * 0.35 : stun);
      }
    }
    healPlayer(run, heal);
    addPulse(run, p.x, p.y, rr, ult ? '#b388ff' : FUSIONS.haruka.color, ult ? 0.6 : 0.38);
  }
  function triggerYuka(run, lv) {
    const p = run.player;
    const count = [0, 2, 3, 4, 5, 7][lv];
    const dmg = [0, 26, 34, 43, 54, 68][lv];
    const radius = [0, 54, 58, 62, 68, 78][lv];
    const targets = nearestEnemies(run, p.x, p.y, count);
    for (let i = 0; i < count; i++) {
      let x, y;
      if (targets[i]) { x = targets[i].x; y = targets[i].y; }
      else { const a = rand(run) * Math.PI * 2; const rr = 80 + rand(run) * 160; x = p.x + Math.cos(a) * rr; y = p.y + Math.sin(a) * rr; }
      // 预判一点移动
      if (targets[i]) { x += (rand(run) - 0.5) * 24; y += (rand(run) - 0.5) * 24; }
      run.zones.push({ x, y, r: radius, dmg, timer: 0.55, life: 0.55, color: FUSIONS.yuka.color, boss: lv >= 5, kind: 'exam' });
    }
  }
  function triggerAnwan(run, lv) {
    const p = run.player;
    const count = [0, 1, 1, 2, 2, 3][lv];
    const dmg = [0, 16, 21, 27, 34, 43][lv];
    const targets = nearestEnemies(run, p.x, p.y, count, (e) => !(e.marked > 0));
    const fallback = targets.length ? targets : nearestEnemies(run, p.x, p.y, count);
    for (let i = 0; i < count; i++) {
      const t = fallback[i] || fallback[0] || null;
      const ang = t ? Math.atan2(t.y - p.y, t.x - p.x) : Math.atan2(p.facingY || 1, p.facingX || 0);
      addProjectile(run, {
        x: p.x, y: p.y, angle: ang, speed: 330, dmg, pierce: 0, r: 8,
        color: FUSIONS.anwan.color, kind: 'mind', life: 2.6, targetId: t ? t.id : 0,
      });
    }
  }
  function triggerShengge(run, lv) {
    const p = run.player;
    let dmg = [0, 30, 38, 48, 60, 74][lv];
    let maxR = [0, 180, 205, 230, 260, 300][lv];
    let stun = 0;
    run.casts.shengge = (run.casts.shengge || 0) + 1;
    const ult = lv >= 5 && run.casts.shengge % 3 === 0;
    if (ult) { dmg = 130; maxR = 360; stun = 0.6; }
    run.rings.push({ x: p.x, y: p.y, r: 20, maxR, speed: 760, dmg, stun, hit: new Set(), color: ult ? '#ffe082' : FUSIONS.shengge.color });
  }
  function triggerRutice(run, lv) {
    const p = run.player;
    const heal = [0, 3, 4, 6, 8, 11][lv];
    const needles = [0, 2, 2, 3, 3, 4][lv];
    const ndmg = [0, 10, 14, 18, 24, 30][lv];
    healPlayer(run, heal);
    const targets = nearestEnemies(run, p.x, p.y, needles);
    for (let i = 0; i < needles; i++) {
      const t = targets[i] || targets[0];
      const ang = t ? Math.atan2(t.y - p.y, t.x - p.x) : Math.atan2(p.facingY || 1, p.facingX || 0);
      addProjectile(run, { x: p.x, y: p.y, angle: ang, speed: 500, dmg: ndmg, pierce: 0, r: 5, color: FUSIONS.rutice.color, kind: 'needle', life: 1.5 });
    }
  }
  function triggerQibao(run, lv) {
    const p = run.player;
    const dmg = [0, 16, 22, 29, 38, 50][lv];
    const radius = [0, 140, 160, 180, 205, 235][lv];
    const stun = [0, 0.35, 0.4, 0.45, 0.5, 0.7][lv];
    const arr = run.enemies.slice();
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e.hp <= 0 || e.dead) continue;
      if (dist2(e.x, e.y, p.x, p.y) <= (radius + e.r) * (radius + e.r)) {
        damageEnemy(run, e, dmg, { sourceX: p.x, sourceY: p.y });
        if (!e.dead) e.stun = Math.max(e.stun, e.boss ? stun * 0.35 : stun);
      }
    }
    addPulse(run, p.x, p.y, radius, '#ffd6e7', 0.32);
    if (lv >= 5) {
      // 吸附全场竹笋
      for (let i = 0; i < run.pickups.length; i++) {
        const g = run.pickups[i];
        if (g.type === 'xp') g.magnet = true;
      }
    }
  }
  function triggerLimoPulse(run, lv) {
    const p = run.player;
    const radius = [0, 0, 0, 0, 0, 172][lv] * 1.15;
    const arr = run.enemies.slice();
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e.hp <= 0 || e.dead) continue;
      if (dist2(e.x, e.y, p.x, p.y) <= (radius + e.r) * (radius + e.r)) damageEnemy(run, e, 55, { sourceX: p.x, sourceY: p.y });
    }
    addPulse(run, p.x, p.y, radius, '#7fd3ff', 0.35);
  }
  // ---- 我方武器卡：前方斩击 / 环绕旋剑 / 回旋飞剑（非弹幕式攻击） ----
  function triggerSlashWeapon(run, lv) {
    const p = run.player;
    const dmg = [0, 26, 36, 48, 62, 80][lv];
    const range = [0, 112, 124, 136, 148, 166][lv];
    const arc = [0, 0.95, 1.05, 1.15, 1.22, 1.35][lv];
    const tgt = nearestEnemy(run, p.x, p.y);
    const base = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);
    setPlayerVisual(run, 'slash', base, 0.3);
    const sweeps = lv >= 5 ? [base - 0.55, base + 0.55, base] : [base];
    const each = lv >= 5 ? Math.round(dmg * 0.72) : dmg;
    for (let s = 0; s < sweeps.length; s++) {
      const ang = sweeps[s];
      const half = s === sweeps.length - 1 && lv >= 5 ? arc * 1.15 : arc;
      addEffect(run, { type: 'slash', x: p.x, y: p.y, angle: ang, range: range, arc: half, color: '#9ef0c7', t: 0, dur: lv >= 5 ? 0.38 : 0.24, visualDur: 0.24, visualDelay: lv >= 5 ? [0, 0.06, 0.14][s] : 0, sweepIndex: s, heavySweep: lv >= 5 && s === 2 });
      const arr = run.enemies.slice();
      for (let i = 0; i < arr.length; i++) {
        const e = arr[i];
        if (e.hp <= 0 || e.dead) continue;
        const dx = e.x - p.x, dy = e.y - p.y;
        const d = hypot(dx, dy) || 1;
        if (d > range + e.r) continue;
        let da = Math.atan2(dy, dx) - ang;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        if (Math.abs(da) > half) continue;
        damageEnemy(run, e, each, { sourceX: p.x, sourceY: p.y });
        if (!e.dead && !e.boss) {
          // 挥砍击退：把普通小怪推出斩击范围
          e.x = clamp(e.x + Math.cos(ang) * 16, 14, ARENA_W - 14);
          e.y = clamp(e.y + Math.sin(ang) * 16, 14, ARENA_H - 14);
        }
        if (run.stage !== 'playing') return;
      }
      // 斩击也能劈开落石
      hurtRocksInCone(run, p.x, p.y, ang, half, range, each);
    }
  }
  function triggerBoomerangWeapon(run, lv) {
    const p = run.player;
    const count = [0, 1, 1, 1, 2, 3][lv];
    const dmg = [0, 28, 38, 50, 64, 84][lv];
    const targets = nearestEnemies(run, p.x, p.y, count);
    const base = targets[0] ? Math.atan2(targets[0].y - p.y, targets[0].x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1);
    for (let i = 0; i < count; i++) {
      let ang = base;
      if (targets[i]) ang = Math.atan2(targets[i].y - p.y, targets[i].x - p.x);
      else if (count > 1) ang = base + (i - (count - 1) / 2) * 0.35;
      addProjectile(run, { x: p.x, y: p.y, angle: ang, speed: 430, dmg, pierce: 0, r: 13, color: '#ffd166', kind: 'boomerang', life: 1.7 });
    }
  }

  function triggerChainLightning(run, lv) {
    const p = run.player;
    const jumps = [0, 2, 3, 4, 5, 6][lv];
    const dmg = [0, 22, 30, 40, 52, 68][lv];
    const visited = new Set();
    let srcX = p.x, srcY = p.y;
    for (let j = 0; j < jumps; j++) {
      const range = j === 0 ? 460 : 240;
      const tgt = nearestEnemy(run, srcX, srcY, (e) => !visited.has(e.id) && hypot(e.x - srcX, e.y - srcY) <= range + e.r);
      if (!tgt) break;
      if (j === 0) setPlayerVisual(run, 'cast', Math.atan2(tgt.y - srcY, tgt.x - srcX), 0.28);
      visited.add(tgt.id);
      addEffect(run, { type: 'zap', x: srcX, y: srcY, x2: tgt.x, y2: tgt.y, w: 4, color: '#7ee8ff', t: 0, dur: 0.2 + j * 0.035, visualDur: 0.2, visualDelay: j * 0.035, seed: tgt.id });
      addPulse(run, tgt.x, tgt.y, tgt.r + 12, '#7ee8ff', 0.16);
      damageEnemy(run, tgt, dmg, { sourceX: srcX, sourceY: srcY });
      if (run.stage !== 'playing') return;
      srcX = tgt.x; srcY = tgt.y;
    }
  }
  function triggerWhirlwind(run, lv) {
    const p = run.player;
    setPlayerVisual(run, 'whirl', Math.atan2(p.facingY || 0, p.facingX || 1), 0.32);
    const radius = [0, 78, 90, 102, 116, 132][lv];
    const dmg = [0, 24, 32, 42, 54, 70][lv];
    const arr = run.enemies.slice();
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e.hp <= 0 || e.dead) continue;
      if (dist2(e.x, e.y, p.x, p.y) <= (radius + e.r) * (radius + e.r)) {
        damageEnemy(run, e, dmg, { sourceX: p.x, sourceY: p.y });
        if (!e.dead && lv >= 5 && !e.boss) {
          const dx = e.x - p.x, dy = e.y - p.y, dd = hypot(dx, dy) || 1;
          e.x = clamp(e.x + (dx / dd) * 22, 16, ARENA_W - 16);
          e.y = clamp(e.y + (dy / dd) * 22, 16, ARENA_H - 16);
        }
        if (run.stage !== 'playing') return;
      }
    }
    hurtRocksInRadius(run, p.x, p.y, radius, dmg);
    addEffect(run, { type: 'slash', x: p.x, y: p.y, angle: run.time * 5, range: radius, arc: Math.PI, color: '#b7f0a8', t: 0, dur: 0.22, whirl: true });
    addPulse(run, p.x, p.y, radius, '#b7f0a8', 0.22);
  }
  function triggerFlamestrike(run, lv) {
    const p = run.player;
    const count = [0, 1, 1, 2, 2, 3][lv];
    const dmg = [0, 12, 16, 21, 27, 35][lv];
    const dur = [0, 2.4, 2.5, 2.6, 3.0, 3.4][lv];
    const radius = [0, 60, 66, 72, 78, 88][lv];
    const targets = nearestEnemies(run, p.x, p.y, count);
    const firstTarget = targets[0];
    setPlayerVisual(run, 'cast', firstTarget ? Math.atan2(firstTarget.y - p.y, firstTarget.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1), 0.3);
    for (let i = 0; i < count; i++) {
      let x, y;
      if (targets[i]) { x = targets[i].x; y = targets[i].y; }
      else {
        const a = rand(run) * Math.PI * 2, rr = 90 + rand(run) * 80;
        x = p.x + Math.cos(a) * rr; y = p.y + Math.sin(a) * rr;
      }
      x = clamp(x, 40, ARENA_W - 40); y = clamp(y, 40, ARENA_H - 40);
      if (circleHitsObstacle(run, x, y, 20)) { x = p.x; y = p.y; }
      run.zones.push({ x, y, r: radius, dmg, timer: 0.22, tick: 0.45, dur, maxDur: dur, life: dur, color: '#ff8a5c', burn: true, visualStartAt: run.time });
    }
  }
  function triggerFrostNova(run, lv) {
    const p = run.player;
    const directionTarget = nearestEnemy(run, p.x, p.y);
    setPlayerVisual(run, 'cast', directionTarget ? Math.atan2(directionTarget.y - p.y, directionTarget.x - p.x) : Math.atan2(p.facingY || 0, p.facingX || 1), 0.32);
    const radius = [0, 130, 148, 166, 186, 210][lv];
    const dmg = [0, 18, 24, 31, 40, 52][lv];
    const slow = [0, 0.35, 0.36, 0.37, 0.38, 0.4][lv];
    run.rings.push({
      x: p.x, y: p.y, r: 20, maxR: radius, speed: 560, dmg,
      stun: lv >= 5 ? 0.35 : 0, chillDur: lv >= 5 ? 2.6 : 1.8, chillF: slow,
      color: '#9fe8ff', hit: new Set(),
    });
  }

  const WEAPON_CD = {
    dongaili: [0, 1.55, 1.45, 1.35, 1.25, 1.15],
    xingxi: [0, 3.2, 3.0, 2.8, 2.6, 2.3],
    haruka: [0, 4.0, 3.7, 3.4, 3.1, 2.8],
    yuka: [0, 2.9, 2.7, 2.5, 2.3, 2.0],
    anwan: [0, 1.35, 1.22, 1.12, 1.02, 0.9],
    shengge: [0, 2.5, 2.35, 2.2, 2.05, 1.8],
    rutice: [0, 5.5, 5.2, 5.0, 4.8, 4.5],
    qibao: [0, 4.2, 4.0, 3.8, 3.6, 3.2],
  };
  const WEAPON_TRIGGER = {
    dousha: triggerDousha, dongaili: triggerDongaili, xingxi: triggerXingxi, haruka: triggerHaruka,
    yuka: triggerYuka, anwan: triggerAnwan, shengge: triggerShengge, rutice: triggerRutice, qibao: triggerQibao,
  };
  // 新武器卡冷却（orbit_sword 是持续环绕武器，没有冷却计时）
  const CARD_WEAPON_CD = {
    slash: [0, 1.15, 0.95, 0.95, 0.8, 0.72],
    boomerang: [0, 1.8, 1.65, 1.5, 1.35, 1.15],
    chain_lightning: [0, 2.2, 2.0, 1.8, 1.6, 1.4],
    whirlwind: [0, 1.6, 1.45, 1.3, 1.15, 1.0],
    flamestrike: [0, 5.2, 4.8, 4.4, 4.0, 3.4],
    frost_nova: [0, 5.2, 4.8, 4.4, 3.8, 3.2],
  };
  const CARD_WEAPON_TRIGGER = {
    slash: triggerSlashWeapon,
    boomerang: triggerBoomerangWeapon,
    chain_lightning: triggerChainLightning,
    whirlwind: triggerWhirlwind,
    flamestrike: triggerFlamestrike,
    frost_nova: triggerFrostNova,
  };

  function updateWeapons(run, dt) {
    const p = run.player;
    // 发射动作 / 跟班施法动作的计时衰减
    if (p.castT > 0) p.castT = Math.max(0, p.castT - dt);
    if (run.compCast && run.compCast.t > 0) {
      run.compCast.t = Math.max(0, run.compCast.t - dt);
      if (run.compCast.t <= 0) run.compCast = null;
    }
    // 功放音箱：固定周期的声波脉冲
    const ampLv = getPassive(run, 'amp');
    if (ampLv > 0) {
      let t = run.timers.amp == null ? 2.0 : run.timers.amp;
      t -= dt;
      while (t <= 0) {
        const rad = [0, 110, 124, 138, 154, 170][ampLv] || 110;
        const dmg = [0, 14, 20, 28, 38, 50][ampLv] || 14;
        damageEnemiesInRadius(run, p.x, p.y, rad, dmg);
        addPulse(run, p.x, p.y, rad, '#7ee8c8', 0.32);
        t += 6 * cdMult(run);
        if (run.stage !== 'playing') return;
      }
      run.timers.amp = t;
    }
    // 稳压器：周期补盾
    const fuseLv = getPassive(run, 'fuse');
    if (fuseLv > 0) {
      const iv = Math.round(40 - 3 * fuseLv);
      let t = run.timers.fuse == null ? iv : run.timers.fuse;
      t -= dt;
      if (t <= 0) {
        const cap = fuseLv >= 5 ? 3 : (fuseLv >= 3 ? 2 : 1);
        if ((p.shield || 0) < cap) {
          p.shield = (p.shield || 0) + 1;
          addPulse(run, p.x, p.y, 72, '#b39ddb', 0.32);
        }
        t = iv;
      }
      run.timers.fuse = t;
    }
    const limoLv = getLevel(run, 'limo');
    if (limoLv > 0) {
      const radius = [0, 95, 112, 130, 150, 172][limoLv];
      const dps = [0, 9, 13, 18, 24, 32][limoLv];
      const slow = [0, 0.15, 0.2, 0.25, 0.3, 0.38][limoLv];
      run.aura.r = radius; run.aura.slow = slow;
      const arr = run.enemies.slice();
      for (let i = 0; i < arr.length; i++) {
        const e = arr[i];
        if (e.hp <= 0 || e.dead) continue;
        if (dist2(e.x, e.y, p.x, p.y) <= (radius + e.r) * (radius + e.r)) damageEnemy(run, e, dps * dt, { ignoreMark: true, sourceX: p.x, sourceY: p.y });
      }
      const cdm = cdMult(run);
      if (limoLv >= 5) {
        let t = run.timers.limoPulse == null ? 2.6 * cdm : run.timers.limoPulse;
        t -= dt;
        while (t <= 0) { triggerLimoPulse(run, limoLv); t += 2.6 * cdm; if (run.stage !== 'playing') return; }
        run.timers.limoPulse = t;
      }
    } else { run.aura.r = 0; run.aura.slow = 0; }
    if (run.stage !== 'playing') return;

    // 露蒂丝环绕鸽鸽
    const rl = getLevel(run, 'rutice');
    if (rl > 0) {
      const orbits = [0, 1, 1, 2, 2, 3][rl];
      const odmg = [0, 12, 17, 23, 30, 38][rl];
      const orbitR = [0, 64, 68, 72, 76, 82][rl];
      const baseAng = run.time * 2.4;
      const arr = run.enemies.slice();
      for (let o = 0; o < orbits; o++) {
        const ang = baseAng + (Math.PI * 2 * o) / orbits;
        const ox = p.x + Math.cos(ang) * orbitR, oy = p.y + Math.sin(ang) * orbitR;
        for (let i = 0; i < arr.length; i++) {
          const e = arr[i];
          if (e.hp <= 0 || e.dead || e.orbitCd > 0) continue;
          if (dist2(e.x, e.y, ox, oy) <= (18 + e.r) * (18 + e.r)) {
            damageEnemy(run, e, odmg, { sourceX: ox, sourceY: oy });
            e.orbitCd = 0.5 * cdMult(run);
          }
        }
      }
    }
    if (run.stage !== 'playing') return;

    for (let wi = 0; wi < FUSION_ORDER.length; wi++) {
      const key = FUSION_ORDER[wi];
      if (key === 'limo') continue;
      const lv = getLevel(run, key);
      if (lv <= 0) continue;
      const cdTable = key === 'dousha' ? FUSIONS.dousha.cd : WEAPON_CD[key];
      if (!cdTable) continue;
      let t = run.timers[key] == null ? 0.45 : run.timers[key];
      t -= dt;
      let guard = 0;
      while (t <= 0 && guard++ < 5) {
        const trig = WEAPON_TRIGGER[key];
        if (trig) {
          // 每位同事独立记录绘制时间戳，同帧触发不会互相覆盖。
          if (key !== 'dousha') setCompanionVisual(run, key);
          trig(run, lv);
        }
        t += (cdTable[lv] || cdTable[cdTable.length - 1] || 1) * cdMult(run);
        if (run.stage !== 'playing') return;
      }
      run.timers[key] = t;
    }
    if (run.stage !== 'playing') return;

    // 新武器卡 · 旋刃飞剑：持续环绕切割（接触伤害，不是弹幕）
    const orbLv = getWeapon(run, 'orbit_sword');
    if (orbLv > 0) {
      const count = [0, 1, 1, 2, 2, 3][orbLv];
      const dmg = [0, 10, 14, 18, 23, 29][orbLv];
      const radius = [0, 68, 74, 82, 88, 94][orbLv];
      const spin = [0, 2.4, 2.6, 2.8, 3.2, 3.5][orbLv];
      const baseAng = run.time * spin;
      const arr = run.enemies.slice();
      for (let o = 0; o < count; o++) {
        const ang = baseAng + (Math.PI * 2 * o) / count;
        const ox = p.x + Math.cos(ang) * radius, oy = p.y + Math.sin(ang) * radius;
        for (let i = 0; i < arr.length; i++) {
          const e = arr[i];
          if (e.hp <= 0 || e.dead || (e.swordCd || 0) > 0) continue;
          if (dist2(e.x, e.y, ox, oy) <= (20 + e.r) * (20 + e.r)) {
            damageEnemy(run, e, dmg, { sourceX: ox, sourceY: oy });
            e.swordCd = (orbLv >= 5 ? 0.34 : 0.42) * cdMult(run);
            if (run.stage !== 'playing') return;
          }
        }
        // 旋刃飞剑也能削开落石（带冷却，避免同帧重复削）
        const roS = rockAt(run, ox, oy, 24);
        if (roS && (roS.cd || 0) <= 0) { damageObstacle(run, roS, dmg); roS.cd = 0.5; }
      }
    }
    // 新武器卡 · 竹光剑 / 回旋飞剑 / 连锁闪电 / 旋风斩 / 烈焰风暴 / 寒冰新星
    for (let ci = 0; ci < WEAPON_ORDER.length; ci++) {
      const key = WEAPON_ORDER[ci];
      if (key === 'orbit_sword') continue;
      const lv = getWeapon(run, key);
      if (lv <= 0) continue;
      const cdTable = CARD_WEAPON_CD[key];
      if (!cdTable) continue;
      let t = run.timers['w_' + key] == null ? 0.25 : run.timers['w_' + key];
      t -= dt;
      let guard = 0;
      while (t <= 0 && guard++ < 4) {
        const trig = CARD_WEAPON_TRIGGER[key];
        if (trig) trig(run, lv);
        t += (cdTable[lv] || cdTable[cdTable.length - 1] || 1) * cdMult(run);
        if (run.stage !== 'playing') return;
      }
      run.timers['w_' + key] = t;
    }
  }

  // ---------------------------------------------------------------------------
  // 更新循环
  // ---------------------------------------------------------------------------
  function updateRings(run, dt) {
    for (let i = run.rings.length - 1; i >= 0; i--) {
      const ring = run.rings[i];
      ring.r += ring.speed * dt;
      const arr = run.enemies.slice();
      for (let j = 0; j < arr.length; j++) {
        const e = arr[j];
        if (e.hp <= 0 || e.dead || ring.hit.has(e.id)) continue;
        const d = hypot(e.x - ring.x, e.y - ring.y);
        if (d <= ring.r + e.r && d >= ring.r - 44) {
          ring.hit.add(e.id);
          damageEnemy(run, e, ring.dmg, { sourceX: ring.x, sourceY: ring.y });
          if (!e.dead) {
            if (ring.stun > 0) e.stun = Math.max(e.stun, e.boss ? ring.stun * 0.35 : ring.stun);
            // 寒冰新星：冰环附带减速（首领效果减半）
            if (ring.chillF > 0) {
              e.chill = Math.max(e.chill || 0, ring.chillDur || 1.8);
              e.chillF = Math.max(e.chillF || 0, e.boss ? ring.chillF * 0.5 : ring.chillF);
            }
          }
          if (run.stage !== 'playing') return;
        }
      }
      if (ring.r >= ring.maxR) run.rings.splice(i, 1);
    }
  }
  function updateZones(run, dt) {
    for (let i = run.zones.length - 1; i >= 0; i--) {
      const z = run.zones[i];
      z.timer -= dt;
      if (z.burn) {
        // 持续伤害火池（烈焰风暴）：按 tick 反复灼烧范围内敌人
        z.dur -= dt;
        if (z.timer <= 0) {
          damageEnemiesInRadius(run, z.x, z.y, z.r, z.dmg);
          addPulse(run, z.x, z.y, z.r, z.color, 0.18);
          z.timer += (z.tick || 0.45);
          if (run.stage !== 'playing') return;
        }
        if (z.dur <= 0) run.zones.splice(i, 1);
        continue;
      }
      if (z.timer <= 0) {
        damageEnemiesInRadius(run, z.x, z.y, z.r, z.dmg);
        addPulse(run, z.x, z.y, z.r, z.color, 0.25);
        run.zones.splice(i, 1);
        if (run.stage !== 'playing') return;
      }
    }
  }
  function addRing(run, x, y, count, offset, speed, dmg, r, color, life) {
    for (let i = 0; i < count; i++) addBullet(run, x, y, offset + (Math.PI * 2 * i) / count, speed, dmg, r, color, life);
  }
  // 地面危险区（延迟爆炸）：首领点名落点 / 精英爆裂，倒计时后只对豆沙发作
  function addHazard(run, h) {
    h.kind = h.kind || 'zone';
    h.total = h.timer;
    h.age = 0;
    run.hazards.push(h);
    if (run.hazards.length > 48) run.hazards.shift();
    return h;
  }
  // 持续光束/指针（追踪光柱、钟摆指针）：先预警，再持续造成伤害
  function addBeam(run, h) {
    h.kind = 'beam';
    h.warm = h.warm || 0;
    h.dur = h.dur || 2;
    h.total = h.warm + h.dur;
    h.age = 0;
    run.hazards.push(h);
    if (run.hazards.length > 48) run.hazards.shift();
    return h;
  }
  // 扩散声浪（重低音脉冲）：预警后从 r0 扩到 r1，只在环带碰到豆沙时结算一次
  function addShock(run, h) {
    h.kind = 'shock';
    h.warm = h.warm || 0;
    h.dur = h.dur || 0.6;
    h.maxDur = h.dur;
    h.total = h.warm + h.dur;
    h.age = 0;
    h.hit = false;
    run.hazards.push(h);
    if (run.hazards.length > 48) run.hazards.shift();
    return h;
  }
  // 横/竖全场光带（Ender 式）：先预警再整条亮起，按整条带子判定
  function addLanes(run, orient, positions, width, warm, dur, dmg, color) {
    for (let i = 0; i < positions.length; i++) {
      const h = { kind: 'lanes', orient, pos: positions[i], width, warm, dur, maxDur: dur, dmg, color: color || '#ff5f7e', age: 0 };
      run.hazards.push(h);
    }
    while (run.hazards.length > 64) run.hazards.shift();
    run.shake = Math.max(run.shake || 0, 4);
  }
  // 正面扇形锥击（近战首领的挥砍/喷吐，参考 Frontal cone）
  function addCone(run, h) {
    h.kind = 'cone';
    h.warm = h.warm || 0;
    h.dur = h.dur || 0.25;
    h.total = h.warm + h.dur;
    h.age = 0;
    run.hazards.push(h);
    if (run.hazards.length > 64) run.hazards.shift();
    return h;
  }
  // 环绕光球（丢包饕餮等，参考 Moving orbs / Spawned objects）
  function addOrb(run, h) {
    h.kind = 'orb';
    h.ttl = h.ttl || 6;
    h.total = h.ttl;
    h.age = 0;
    run.hazards.push(h);
    if (run.hazards.length > 64) run.hazards.shift();
    return h;
  }
  // 安全内圈环形爆炸（参考 Safe inner circle）
  function addDonut(run, h) {
    h.kind = 'donut';
    h.warm = h.warm || 0;
    h.dur = h.dur || 0.35;
    h.total = h.warm + h.dur;
    h.age = 0;
    run.hazards.push(h);
    if (run.hazards.length > 64) run.hazards.shift();
    return h;
  }
  // 点阵地格（参考 Circle grid）：错峰引爆的方格圈
  function addCircleGrid(run, cx, cy, cells, spacing, r, timer, dmg, color, stagger) {
    const half = (cells - 1) / 2;
    for (let ix = 0; ix < cells; ix++) {
      for (let iy = 0; iy < cells; iy++) {
        const x = clamp(cx + (ix - half) * spacing, 34, ARENA_W - 34);
        const y = clamp(cy + (iy - half) * spacing, 34, ARENA_H - 34);
        addHazard(run, { kind: 'zone', x, y, r, timer: timer + (ix + iy) * (stagger || 0.12), dmg, color: color || '#ff9f43' });
      }
    }
  }
  function updateHazards(run, dt) {
    const p = run.player;
    for (let i = run.hazards.length - 1; i >= 0; i--) {
      const h = run.hazards[i];
      h.age += dt;
      if (h.kind === 'cone') {
        let ox = h.x, oy = h.y;
        if (h.ownerId) {
          let owner = null;
          for (let k = 0; k < run.enemies.length; k++) if (run.enemies[k].id === h.ownerId && !run.enemies[k].dead && run.enemies[k].hp > 0) { owner = run.enemies[k]; break; }
          if (!owner) { run.hazards.splice(i, 1); continue; }
          ox = owner.x; oy = owner.y;
        }
        h.x = ox; h.y = oy;
        if (h.warm > 0) { h.warm -= dt; continue; }
        h.dur -= dt;
        const dx = p.x - ox, dy = p.y - oy;
        const dist = hypot(dx, dy) || 1;
        let da = Math.atan2(dy, dx) - h.angle;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        if (dist <= h.range + p.r && Math.abs(da) <= h.arc) {
          hurtPlayer(run, h.dmg);
          if (run.stage !== 'playing') return;
        }
        if (h.dur <= 0) run.hazards.splice(i, 1);
        continue;
      }
      if (h.kind === 'orb') {
        let owner = null;
        for (let k = 0; k < run.enemies.length; k++) if (run.enemies[k].id === h.ownerId && !run.enemies[k].dead && run.enemies[k].hp > 0) { owner = run.enemies[k]; break; }
        if (!owner) { run.hazards.splice(i, 1); continue; }
        h.angle += (h.spin || 1.6) * dt;
        h.x = owner.x + Math.cos(h.angle) * (h.radius || 140);
        h.y = owner.y + Math.sin(h.angle) * (h.radius || 140);
        h.ttl -= dt;
        if (dist2(p.x, p.y, h.x, h.y) <= (h.r + p.r) * (h.r + p.r)) {
          hurtPlayer(run, h.dmg);
          if (run.stage !== 'playing') return;
        }
        if (h.ttl <= 0) run.hazards.splice(i, 1);
        continue;
      }
      if (h.kind === 'donut') {
        if (h.warm > 0) { h.warm -= dt; continue; }
        h.dur -= dt;
        const d = hypot(p.x - h.x, p.y - h.y);
        if (d >= h.inner && d <= h.outer + p.r * 0.4) {
          hurtPlayer(run, h.dmg);
          if (run.stage !== 'playing') return;
        }
        if (h.dur <= 0) run.hazards.splice(i, 1);
        continue;
      }
      if (h.kind === 'lanes') {
        if (h.warm > 0) { h.warm -= dt; continue; }
        h.dur -= dt;
        const half = h.width / 2;
        const inBand = h.orient === 'h' ? Math.abs(p.y - h.pos) <= half + p.r * 0.3 : Math.abs(p.x - h.pos) <= half + p.r * 0.3;
        if (inBand) {
          hurtPlayer(run, h.dmg);
          if (run.stage !== 'playing') return;
        }
        if (h.dur <= 0) run.hazards.splice(i, 1);
        continue;
      }
      if (h.kind === 'beam') {
        let owner = null;
        if (h.ownerId) {
          for (let k = 0; k < run.enemies.length; k++) {
            const en = run.enemies[k];
            if (en.id === h.ownerId && en.hp > 0 && !en.dead) { owner = en; break; }
          }
          if (!owner) { run.hazards.splice(i, 1); continue; }
        }
        const ox = owner ? owner.x : h.x, oy = owner ? owner.y : h.y;
        h.x = ox; h.y = oy;
        const aimDelta = () => {
          let da = Math.atan2(p.y - oy, p.x - ox) - h.angle;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          return da;
        };
        if (h.warm > 0) {
          h.warm -= dt;
          if (h.track && h.trackRate) h.angle += clamp(aimDelta(), -h.trackRate * dt, h.trackRate * dt);
          if (h.spin) h.angle += h.spin * dt;
          continue;
        }
        if (h.track && h.trackRate) h.angle += clamp(aimDelta(), -h.trackRate * 0.55 * dt, h.trackRate * 0.55 * dt);
        if (h.spin) h.angle += h.spin * dt;
        h.dur -= dt;
        const ex = ox + Math.cos(h.angle) * h.len, ey = oy + Math.sin(h.angle) * h.len;
        if (segmentDist(p.x, p.y, ox, oy, ex, ey) <= (h.width || 16) + p.r) {
          const hooked = hurtPlayer(run, h.dmg);
          if (run.stage !== 'playing') return;
          // 蛛丝牵引：命中后往首领方向拖拽一段
          if (hooked && h.pull && owner) {
            const dx = ox - p.x, dy = oy - p.y;
            const dd = hypot(dx, dy) || 1;
            const pull = Math.min(h.pull, Math.max(0, dd - owner.r - p.r - 8));
            if (pull > 0) moveEntity(run, p, (dx / dd) * pull, (dy / dd) * pull, p.r);
          }
        }
        if (h.dur <= 0) run.hazards.splice(i, 1);
        continue;
      }
      if (h.kind === 'shock') {
        if (h.warm > 0) { h.warm -= dt; continue; }
        h.dur -= dt;
        const prog = clamp(1 - h.dur / (h.maxDur || 0.6), 0, 1);
        const rad = h.r0 + (h.r1 - h.r0) * prog;
        if (!h.hit && Math.abs(hypot(p.x - h.x, p.y - h.y) - rad) <= 18 + p.r * 0.5) {
          if (hurtPlayer(run, h.dmg)) h.hit = true;
          if (run.stage !== 'playing') return;
        }
        if (h.dur <= 0) run.hazards.splice(i, 1);
        continue;
      }
      if (h.kind === 'rockfall') {
        // 落石预警：倒计时归零 → 巨石砸地，变成带血量的可破坏障碍
        h.timer -= dt;
        if (h.timer > 0) continue;
        run.hazards.splice(i, 1);
        spawnRockObstacle(run, h.x, h.y, h.hp, h.size);
        addPulse(run, h.x, h.y, h.r, h.color || '#cdd8f2', 0.32);
        run.shake = Math.max(run.shake || 0, 6);
        if (dist2(h.x, h.y, p.x, p.y) <= (h.r + p.r) * (h.r + p.r)) hurtPlayer(run, h.dmg);
        if (run.stage !== 'playing') return;
        continue;
      }
      if (h.kind === 'frostfloor') {
        // 冰霜地板：预警凝冰 → 生效期间踩到的豆沙移速大幅降低（无伤害）
        if (h.warm > 0) { h.warm -= dt; continue; }
        h.dur -= dt;
        if (dist2(p.x, p.y, h.x, h.y) <= h.r * h.r) p.frostT = Math.max(p.frostT || 0, 0.2);
        if (h.dur <= 0) run.hazards.splice(i, 1);
        continue;
      }
      h.timer -= dt;
      if (h.timer > 0) continue;
      run.hazards.splice(i, 1);
      addPulse(run, h.x, h.y, h.r, h.color || '#ff6b6b', 0.3);
      run.shake = Math.max(run.shake || 0, 5);
      if (dist2(h.x, h.y, p.x, p.y) <= (h.r + p.r) * (h.r + p.r)) {
        hurtPlayer(run, h.dmg);
        if (run.stage !== 'playing') return;
      }
    }
  }
  function updateProjectiles(run, dt) {
    const p = run.player;
    for (let i = run.projectiles.length - 1; i >= 0; i--) {
      const pr = run.projectiles[i];
      pr.age += dt; pr.life -= dt;
      if (pr.kind === 'mind') {
        let tgt = pr.targetId ? run.enemies.find((e) => e.id === pr.targetId && e.hp > 0 && !e.dead) : null;
        if (!tgt) {
          tgt = nearestEnemy(run, pr.x, pr.y);
          if (tgt) pr.targetId = tgt.id;
        }
        if (tgt) {
          const ang = Math.atan2(tgt.y - pr.y, tgt.x - pr.x);
          const turn = 5.2 * dt;
          let da = ang - pr.angle;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          pr.angle += clamp(da, -turn, turn);
          pr.vx = Math.cos(pr.angle) * pr.speed; pr.vy = Math.sin(pr.angle) * pr.speed;
        }
      }
      if (pr.kind === 'boomerang') {
        // 回旋飞剑：飞出一段后掉头回旋，回程重新判定一次
        if (pr.age > 0.52) {
          if (!pr.returned) { pr.returned = true; pr.hit.clear(); }
          const ang = Math.atan2(p.y - pr.y, p.x - pr.x);
          let da = ang - pr.angle;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          pr.angle += clamp(da, -7.5 * dt, 7.5 * dt);
          pr.vx = Math.cos(pr.angle) * 490;
          pr.vy = Math.sin(pr.angle) * 490;
          if (pr.age > 0.7 && dist2(pr.x, pr.y, p.x, p.y) < 26 * 26) { run.projectiles.splice(i, 1); continue; }
        }
      }
      const hitSourceX = pr.x, hitSourceY = pr.y;
      if (pr.vx || pr.vy) { pr.x += pr.vx * dt; pr.y += pr.vy * dt; }
      if (pr.life <= 0) { run.projectiles.splice(i, 1); continue; }
      // 玩家投射物撞上落石：把石头打掉血，回旋飞剑穿过去继续飞
      const roP = rockAt(run, pr.x, pr.y, pr.r);
      if (roP && (!pr.hitRocks || !pr.hitRocks.has(roP.id))) {
        if (!pr.hitRocks) pr.hitRocks = new Set();
        pr.hitRocks.add(roP.id);
        damageObstacle(run, roP, pr.dmg || 12);
        if (pr.kind !== 'boomerang' && !(pr.pierce > 0)) { run.projectiles.splice(i, 1); continue; }
      }
      if (pr.kind === 'bamboo' || pr.kind === 'wave' || pr.kind === 'note' || pr.kind === 'needle' || pr.kind === 'mind' || pr.kind === 'boomerang') {
        const arr = run.enemies.slice();
        let removed = false;
        for (let j = 0; j < arr.length; j++) {
          const e = arr[j];
          if (e.hp <= 0 || e.dead || pr.hit.has(e.id)) continue;
          if (dist2(e.x, e.y, pr.x, pr.y) > (e.r + pr.r) * (e.r + pr.r)) continue;
          pr.hit.add(e.id);
          if (pr.kind === 'mind') {
            const lv = getLevel(run, 'anwan') || 1;
            const already = e.marked > 0;
            const dmg = pr.dmg * (lv >= 5 && already ? 1.6 : 1);
            damageEnemy(run, e, dmg, { sourceX: hitSourceX, sourceY: hitSourceY });
            if (!e.dead) e.marked = Math.max(e.marked, 3.5);
          } else {
            damageEnemy(run, e, pr.dmg, { sourceX: hitSourceX, sourceY: hitSourceY });
          }
          if (run.stage !== 'playing') return;
          if (pr.kind === 'boomerang') {
            // 回旋飞剑不因命中而消失，去程/回程各切一次
          } else if (pr.pierce > 0) { pr.pierce--; if (pr.kind === 'needle') { removed = true; break; } }
          else { removed = true; break; }
        }
        if (removed) { run.projectiles.splice(i, 1); continue; }
      }
    }
  }
  function updateBullets(run, dt) {
    if (run.bulletFreeze > 0) return;
    const p = run.player;
    for (let i = run.bullets.length - 1; i >= 0; i--) {
      const b = run.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      const offArena = b.x < -60 || b.x > ARENA_W + 60 || b.y < -60 || b.y > ARENA_H + 60;
      if (b.life <= 0 || offArena || pointHitsObstacle(run, b.x, b.y)) {
        run.bullets.splice(i, 1); continue;
      }
      if (dist2(b.x, b.y, p.x, p.y) <= (b.r + p.r) * (b.r + p.r)) {
        if (p.invuln <= 0) {
          const hit = hurtPlayer(run, b.dmg);
          if (hit) { run.bullets.splice(i, 1); }
          if (run.stage !== 'playing') return;
        }
      }
    }
    for (let i = run.projectiles.length - 1; i >= 0; i--) {
      const pr = run.projectiles[i];
      for (let j = run.bullets.length - 1; j >= 0; j--) {
        const b = run.bullets[j];
        if (dist2(pr.x, pr.y, b.x, b.y) <= (pr.r + b.r) * (pr.r + b.r)) {
          // 玩家的投射物可以打掉部分弹幕（增加一点可玩性）
          run.bullets.splice(j, 1);
        }
      }
    }
  }
  // 精英词缀：冲锋（蓄力→直线冲刺）/ 护盾（周期回盾）
  function updateEliteAffix(run, e, dt) {
    if (e.affix === 'charge') {
      e.chargeCd -= dt;
      if (e.chargeState === 0 && e.chargeCd <= 0 && e.stun <= 0) {
        const p = run.player;
        const d = hypot(p.x - e.x, p.y - e.y) || 1;
        if (d < 120) { e.chargeCd = 0.6; } // 贴脸不冲锋，先拉开再冲
        else {
          e.chargeState = 1;
          e.chargeT = 0.7;                 // 蓄力时间：红线预警
          e.chargeT0 = 0.7;                // 仅供绘制层归一化本次预备动作
          e.chargeVx = (p.x - e.x) / d;     // 方向在蓄力开始时锁定，可以走位躲
          e.chargeVy = (p.y - e.y) / d;
          e.chargeSpd = e.speed * 3.6;
          e.chargeDur = 0.55;
          e.chargeCdMax = 3.4;
        }
      }
    } else if (e.affix === 'shield') {
      if (e.shieldHp <= 0) {
        e.shieldCd -= dt;
        if (e.shieldCd <= 0) {
          e.shieldMax = Math.round(e.maxHp * 0.3);
          e.shieldHp = e.shieldMax;
          addPulse(run, e.x, e.y, e.r + 18, '#8fd8ff', 0.35);
        }
      }
    }
  }
  // 铺垫词缀：下一位首领登场前 25 秒，场上的小怪先展示其弱化版机制
  // 铺垫词缀：下一位首领登场前 20 秒，场上的小怪先演示该首领的弱化版弹幕
  function updateOmen(run, e, dt) {
    if (e.omenT === undefined || e.omenT === null) e.omenT = 1.6 + rand(run) * 2.4;
    e.omenT -= dt;
    if (e.omenT > 0) return;
    const p = run.player;
    const d = hypot(p.x - e.x, p.y - e.y) || 1;
    if (d > 520 || run.bullets.length > 240) { e.omenT = 1.4; return; }
    e.omenT = 5.2;
    const ang = Math.atan2(p.y - e.y, p.x - e.x);
    const dmg = Math.max(4, Math.round(e.dmg * 0.7));
    const bdef = BOSS_DEFS[e.omen] || { pattern: 'ring', color: e.color || '#ffb35c' };
    const col = bdef.color || '#ffb35c';
    if (bdef.pattern === 'ring') {
      addRing(run, e.x, e.y, 4, e.id * 0.37, 108, dmg, 6, col, 4.5);
    } else if (bdef.pattern === 'fan') {
      for (let i = 0; i < 3; i++) addBullet(run, e.x, e.y, ang + (i - 1) * 0.2, 158, dmg, 6, col, 4.5);
    } else if (bdef.pattern === 'spiral') {
      for (let i = 0; i < 4; i++) addBullet(run, e.x, e.y, e.id * 0.5 + i * Math.PI / 2, 126, dmg, 6, col, 4.5);
    } else if (bdef.pattern === 'aimed') {
      addBullet(run, e.x, e.y, ang, 168, dmg, 6, col, 4.5);
      addBullet(run, e.x, e.y, ang + 0.12, 150, dmg, 6, col, 4.5);
    } else if (bdef.pattern === 'cross') {
      for (let i = 0; i < 4; i++) addBullet(run, e.x, e.y, (Math.PI * 2 * i) / 4 + e.id * 0.2, 118, dmg, 6, col, 4.5);
    } else {
      // 近战型首领的铺垫：慢速三段贴脸弹
      for (let i = 0; i < 3; i++) addBullet(run, e.x, e.y, ang + (i - 1) * 0.26, 142, dmg, 6, col, 4.5);
    }
  }
  function updateEnemies(run, dt) {
    const p = run.player;
    const aura = run.aura;
    const arr = run.enemies;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e.hp <= 0 || e.dead) continue;
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
      if (e.pop > 0) e.pop = Math.max(0, e.pop - dt * 6);
      if (e.marked > 0) e.marked = Math.max(0, e.marked - dt);
      if (e.hitCd > 0) e.hitCd = Math.max(0, e.hitCd - dt);
      if (e.orbitCd > 0) e.orbitCd = Math.max(0, e.orbitCd - dt);
      if (e.swordCd > 0) e.swordCd = Math.max(0, e.swordCd - dt);
      if (e.weakT > 0) e.weakT = Math.max(0, e.weakT - dt);
      if (e.chill > 0) e.chill = Math.max(0, e.chill - dt);
      if (e.affix && !e.boss) updateEliteAffix(run, e, dt);
      if (e.omen && !e.boss) updateOmen(run, e, dt);
      if (e.boss && e.stun <= 0) {
        updateBoss(run, e, dt);
        if (run.stage !== 'playing') return;
      }
      if (e.stun > 0) {
        e.stun = Math.max(0, e.stun - dt);
        // 硬直打断蓄力冲锋
        if (e.stun > 0 && e.chargeState) { e.chargeState = 0; e.chargeT = 0; }
      } else if (e.chargeState === 1) {
        // 蓄力：原地锁定方向，绘制层画预警红线
        e.chargeT -= dt;
        if (e.chargeT <= 0) { e.chargeState = 2; e.chargeT = e.chargeDur; }
      } else if (e.chargeState === 2) {
        // 冲刺：高速直线位移，撞到人靠接触伤害结算
        moveEntity(run, e, e.chargeVx * e.chargeSpd * dt, e.chargeVy * e.chargeSpd * dt, e.r * 0.7, { ignoreObs: e.boss });
        e.chargeT -= dt;
        if (e.chargeT <= 0) { e.chargeState = 0; e.chargeCd = e.chargeCdMax; }
      } else {
        const dx = p.x - e.x, dy = p.y - e.y;
        const d = hypot(dx, dy) || 1;
        let sf = 1;
        if (aura.slow > 0 && d <= aura.r + e.r && !e.boss) sf = 1 - aura.slow;
        else if (aura.slow > 0 && d <= aura.r + e.r && e.boss) sf = 1 - aura.slow * 0.4;
        if (e.chill > 0 && e.chillF > 0) sf *= 1 - (e.boss ? e.chillF * 0.5 : e.chillF);
        let mx = dx / d, my = dy / d;
        // 节点小怪的移动性格与攻击方式：与首领能力同主题
        const def = ENEMY_TYPES[e.type];
        const beh = def && def.behavior;
        let skipContact = false;
        if (e.crystal) {
          // 电场水晶静止不动，只作为可拆目标
        } else if (e.boss) {
          const bdef = BOSS_DEFS[e.bossKey];
          if (bdef && bdef.archetype === 'ranged') {
            // 远程首领：过近就后撤，中距离绕圈，太远才靠近
            if (d < 235) { mx = -mx; my = -my; }
            else if (d < 400) {
              const side = Math.sin(run.time * 0.8 + e.id) >= 0 ? 1 : -1;
              const nx = -my * side, ny = mx * side;
              mx = nx; my = ny; sf *= 0.85;
            }
          }
        } else if (beh === 'pulse') {
          sf *= 1 + 0.42 * Math.sin(run.time * 3.4 + e.id * 0.9);
        } else if (beh === 'zigzag') {
          const wob = Math.sin(run.time * 6.5 + e.id * 1.3) * 0.72;
          const cs = Math.cos(wob), sn = Math.sin(wob);
          const nx = mx * cs - my * sn;
          my = mx * sn + my * cs; mx = nx;
        } else if (beh === 'sprint') {
          const cyc = ((run.time + e.id * 0.37) % 2.2 + 2.2) % 2.2;
          sf *= cyc < 0.34 ? 2.35 : 0.62;
        } else if (beh === 'blink') {
          if (e.blinkCd == null) e.blinkCd = 1.4 + (e.id % 5) * 0.25;
          e.blinkCd -= dt;
          if (e.blinkCd <= 0 && d > 130) {
            e.blinkCd = 2.7;
            const hop = Math.min(90, d - 70);
            const nx = e.x + mx * hop, ny = e.y + my * hop;
            if (nx > 14 && nx < ARENA_W - 14 && ny > 14 && ny < ARENA_H - 14 && !circleHitsObstacle(run, nx, ny, e.r * 0.6)) { e.x = nx; e.y = ny; }
            addEffect(run, { type: 'pulse', x: e.x, y: e.y, r: e.r + 16, maxR: e.r + 16, t: 0, dur: 0.22, color: e.color });
          }
        } else if (beh === 'shooter') {
          // 远程小怪：保持距离，周期性点射（红色描边子弹）
          if (d < 190) { mx = -mx; my = -my; sf *= 0.8; }
          e.atkCd = (e.atkCd == null ? 1.5 : e.atkCd) - dt;
          if (e.atkCd <= 0 && d < 500 && run.bullets.length < 220) {
            e.atkCd = 2.7;
            addBullet(run, e.x, e.y, Math.atan2(dy, dx), 165, Math.max(4, Math.round(e.dmg * 0.55)), 5, e.color, 4.5);
          }
        } else if (beh === 'charger' && e.affix !== 'charge') {
          // 冲锋小怪：蓄力后直线突进（地面有红线预警）
          e.chargeCd = (e.chargeCd == null ? 1.2 : e.chargeCd) - dt;
          if (e.chargeCd <= 0) {
            if (d < 105) { e.chargeCd = 0.5; }
            else {
              e.chargeState = 1; e.chargeT = 0.62; e.chargeT0 = 0.62;
              e.chargeVx = mx; e.chargeVy = my;
              e.chargeSpd = e.speed * 4.0; e.chargeDur = 0.5; e.chargeCdMax = 3.2;
            }
          }
        } else if (beh === 'bomber') {
          if (e.fuseOn) {
            e.fuseT -= dt; sf = 0;
            if (e.fuseT <= 0) {
              addHazard(run, { kind: 'zone', x: e.x, y: e.y, r: 62, timer: 0.32, dmg: e.dmg + 4, color: '#ff8a5c' });
              addPulse(run, e.x, e.y, 64, '#ff8a5c', 0.28);
              damageEnemy(run, e, 1e9, { sourceX: e.x, sourceY: e.y });
              if (run.stage !== 'playing') return;
              skipContact = true;
            }
          } else if (d < 66) {
            e.fuseOn = true; e.fuseT = 0.55; sf = 0;
          } else sf *= 1.15;
        }
        if (skipContact) continue;
        if (d > p.r + e.r * 0.35 && sf > 0) {
          moveEntity(run, e, mx * e.speed * sf * dt, my * e.speed * sf * dt, e.r * 0.72, { ignoreObs: e.boss });
        }
      }
      // 接触伤害
      if (e.stun <= 0 && e.hitCd <= 0 && !e.dead && dist2(e.x, e.y, p.x, p.y) <= (e.r + p.r) * (e.r + p.r)) {
        const wasDash = e.chargeState === 2;
        hurtPlayer(run, e.dmg);
        // 冲锋撞到人就停，并给更长的接触冷却，避免一次冲刺连吃多段
        e.hitCd = wasDash ? 1.5 : (e.boss ? 0.8 : 0.85);
        if (wasDash) { e.chargeState = 0; e.chargeCd = e.chargeCdMax; }
        if (run.stage !== 'playing') return;
      }
    }
    run.enemies = arr.filter((e) => e.hp > 0 && !e.dead);
  }
  function updateBoss(run, e, dt) {
    const def = BOSS_DEFS[e.bossKey];
    const p = run.player;
    if (!def) return;
    // 最终首领加时暴走：避免绕场无限风筝
    const enrageAt = FINAL_BOSS_TIME + BOSS_OVERTIME;
    if (e.final && run.time > enrageAt) {
      e.speed = Math.min(300, (def.speed || 42) + (run.time - enrageAt) * 1.8);
    }
    // 终幕·安可的「幕障」：时间到后把吸收的伤害一次性返还（Ender 式）
    if (e.absorbT > 0) {
      e.absorbT -= dt;
      if (e.absorbT <= 0) {
        e.absorbT = 0;
        const burst = Math.round(e.absorbed || 0);
        e.absorbed = 0;
        if (burst > 0) {
          addPulse(run, e.x, e.y, e.r * 2.6, '#ffd6e7', 0.5);
          run.shake = Math.max(run.shake || 0, 8);
          damageEnemy(run, e, burst, { ignoreMark: true, sourceX: e.x, sourceY: e.y });
          if (run.stage !== 'playing') return;
        }
      }
    }
    if (e.phase === 1 && e.hp <= e.maxHp * 0.5) {
      e.phase = 2;
      e.sigTimer = Math.min(e.sigTimer == null ? 2 : e.sigTimer, 2.2);
      addPulse(run, e.x, e.y, e.r * 2.2, e.color, 0.5);
    }
    // 三阶段：25% 血进入「终阶」，弹幕更密 + 新招式齐开
    if (e.phase === 2 && e.hp <= e.maxHp * 0.25) {
      e.phase = 3;
      e.sigTimer = Math.min(e.sigTimer == null ? 1.5 : e.sigTimer, 1.6);
      addPulse(run, e.x, e.y, e.r * 3, e.color, 0.6);
      run.shake = Math.max(run.shake || 0, 9);
      e.heat = 0;
      e.chargeCd = Math.min(e.chargeCd, 2.5);
      e.nameCd = Math.min(e.nameCd, 2.5);
      // 水晶首领终阶再召 1 枚水晶
      if (def.mechanic === 'crystals' && bossCrystalCount(run, e) === 0) spawnBossCrystals(run, e, 1);
    }
    const fast = e.phase >= 3 ? 0.58 : (e.phase === 2 ? 0.72 : 1);
    // 回声巨喉的延迟回声：主声浪之后晚一拍再响
    if (e.echoQueue && e.echoQueue.length) {
      for (let i = e.echoQueue.length - 1; i >= 0; i--) {
        const q = e.echoQueue[i];
        q.t -= dt;
        if (q.t <= 0) {
          addRing(run, q.x, q.y, q.count, q.offset, q.speed, q.dmg, q.r, q.color, q.life);
          addPulse(run, q.x, q.y, 48, q.color, 0.22);
          e.echoQueue.splice(i, 1);
        }
      }
    }
    const melee = def.archetype === 'melee';
    // 冲锋撞：!! 预警蓄力 → 朝豆沙突进（近战型更勤更快）
    if (e.chargeState === 0) {
      e.chargeCd -= dt;
      if (e.chargeCd <= 0 && e.stun <= 0) {
        const dc = hypot(p.x - e.x, p.y - e.y) || 1;
        if (dc < (melee ? 95 : 130)) { e.chargeCd = 0.6; }
        else {
          e.chargeState = 1;
          e.chargeT = melee ? 0.75 : 1.0;
          e.chargeT0 = e.chargeT;           // 仅供绘制层归一化本次预备动作
          e.chargeVx = (p.x - e.x) / dc;
          e.chargeVy = (p.y - e.y) / dc;
          e.chargeSpd = melee ? 580 : 480;
          e.chargeDur = melee ? 0.64 : 0.68;
          e.chargeCdMax = melee ? (e.phase >= 3 ? 3.4 : (e.phase === 2 ? 4.8 : 6.0)) : (e.phase >= 3 ? 6.8 : (e.phase === 2 ? 8.4 : 9.8));
        }
      }
    }
    // 点名落点：在豆沙脚下生成 0.95s 延迟红圈（二阶段起）
    if (e.phase >= 2) {
      e.nameCd -= dt;
      if (e.nameCd <= 0) {
        e.nameCd = e.phase >= 3 ? 5.5 : 7.5;
        addHazard(run, { kind: 'zone', x: p.x, y: p.y, r: 54, timer: 0.95, dmg: Math.max(7, Math.round(e.dmg * 0.65)), color: e.color || '#ff6b6b' });
        addPulse(run, p.x, p.y, 54, e.color || '#ff6b6b', 0.35);
      }
    }
    // 首领招牌技
    const sigTable = {
      chaos: 8.2, grid: 8.0, tether: 8.8, orbs: 9.4, donut: 8.4, teleport: 9.8, shock: 7.4, beam_track: 10.0, beam_spin: 9.2,
      cleave: 5.8, walls: 11.0, meteor: 8.0, lanes: 8.8, ender: 6.8,
    };
    if (sigTable[def.mechanic]) {
      if (e.sigTimer == null) e.sigTimer = 6.2;
      e.sigTimer -= dt;
      if (e.sigTimer <= 0) {
        const pm = e.phase >= 3 ? 0.78 : (e.phase === 2 ? 0.9 : 1);
        e.sigTimer = sigTable[def.mechanic] * pm;
        const angP = Math.atan2(p.y - e.y, p.x - e.x);
        const m = def.mechanic;
        e.visualCastAt = run.time;
        e.visualCastKind = m;
        if (m === 'grid') {
          // 剧本暴君：3×3 字幕方格错峰落墨 + 随机乱码齐射（参考 Circle grid）
          addCircleGrid(run, p.x, p.y, 3, 112, e.phase >= 3 ? 44 : 38, 0.72, Math.max(7, Math.round(e.dmg * 0.6)), '#ff9f43', 0.1);
          const cnt = e.phase >= 3 ? 12 : (e.phase === 2 ? 9 : 6);
          for (let i = 0; i < cnt; i++) addBullet(run, e.x, e.y, angP + (rand(run) - 0.5) * Math.PI * 1.5, 150 + rand(run) * 50, 9, 6, def.color, 5);
        } else if (m === 'chaos') {
          // 失控乱码齐射
          const cnt = e.phase >= 3 ? 16 : (e.phase === 2 ? 12 : 9);
          for (let i = 0; i < cnt; i++) addBullet(run, e.x, e.y, angP + (rand(run) - 0.5) * Math.PI * 1.5, 145 + rand(run) * 55, 10, 6, def.color, 5);
        } else if (m === 'tether') {
          // 断线蛛后：蛛丝牵引，命中把豆沙往首领方向拖拽（参考 Tether）
          addBeam(run, {
            ownerId: e.id, angle: angP, len: 620, width: 10, warm: 0.85, dur: 1.5,
            track: true, trackRate: 1.9, pull: 70, dmg: Math.max(7, Math.round(e.dmg * 0.45)), color: '#c792ea',
          });
          if (e.phase >= 3) addBeam(run, {
            ownerId: e.id, angle: angP + Math.PI / 2, len: 520, width: 8, warm: 0.7, dur: 1.2,
            track: true, trackRate: 1.3, pull: 45, dmg: Math.max(6, Math.round(e.dmg * 0.38)), color: '#d7b8ff',
          });
          addPulse(run, e.x, e.y, 60, '#c792ea', 0.3);
        } else if (m === 'orbs') {
          // 丢包饕餮：放出环绕自身的丢包光球（参考 Moving orbs / Spawned objects）
          const cnt = e.phase >= 3 ? 5 : (e.phase === 2 ? 4 : 3);
          const baseA = rand(run) * Math.PI * 2;
          for (let i = 0; i < cnt; i++) {
            addOrb(run, {
              ownerId: e.id, angle: baseA + (Math.PI * 2 * i) / cnt, radius: 150, spin: 1.7,
              r: 13, dmg: Math.max(7, Math.round(e.dmg * 0.5)), ttl: 5.5, color: '#9fe8f5',
            });
          }
          addPulse(run, e.x, e.y, 120, '#9fe8f5', 0.35);
        } else if (m === 'donut') {
          // 重低音泰坦：安全内圈环形音爆（参考 Safe inner circle）
          addDonut(run, { x: p.x, y: p.y, inner: 92, outer: 255, warm: 0.95, dur: 0.35, dmg: Math.max(8, Math.round(e.dmg * 0.62)), color: def.color });
          addPulse(run, p.x, p.y, 92, '#8ef0a5', 0.4);
        } else if (m === 'teleport') {
          // 断线重连：闪现到豆沙 260 距离外 + 一圈信号
          addPulse(run, e.x, e.y, 72, def.color, 0.35);
          const a = rand(run) * Math.PI * 2;
          e.x = clamp(p.x + Math.cos(a) * 260, 70, ARENA_W - 70);
          e.y = clamp(p.y + Math.sin(a) * 260, 70, ARENA_H - 70);
          if (circleHitsObstacle(run, e.x, e.y, e.r * 0.5)) { e.x = clamp(p.x - Math.cos(a) * 220, 70, ARENA_W - 70); }
          if (e.chargeState) { e.chargeState = 0; e.chargeT = 0; }
          addRing(run, e.x, e.y, e.phase >= 3 ? 10 : 8, a, 155, 10, 6, def.color, 5);
          addPulse(run, e.x, e.y, 80, def.color, 0.4);
        } else if (m === 'shock') {
          // 重低音脉冲（扩散声浪）
          addShock(run, { x: e.x, y: e.y, r0: 30, r1: 230, warm: 0.55, dur: 0.55, dmg: Math.max(7, Math.round(e.dmg * 0.6)), color: def.color });
          addPulse(run, e.x, e.y, 44, def.color, 0.3);
          if (e.phase >= 2) addShock(run, { x: p.x, y: p.y, r0: 16, r1: 98, warm: 0.7, dur: 0.45, dmg: Math.max(6, Math.round(e.dmg * 0.5)), color: '#ffd6e7' });
        } else if (m === 'beam_track') {
          // 追踪光柱，终阶再添一道旋转副光
          addBeam(run, { ownerId: e.id, angle: angP, len: 820, width: e.phase >= 3 ? 24 : 20, warm: 0.95, dur: 2.3, track: true, trackRate: e.phase >= 3 ? 1.5 : 1.15, dmg: Math.max(8, Math.round(e.dmg * 0.65)), color: def.color });
          if (e.phase >= 3) addBeam(run, { ownerId: e.id, angle: angP + Math.PI / 2, len: 680, width: 14, warm: 0.8, dur: 2.2, spin: 1.35, dmg: Math.max(7, Math.round(e.dmg * 0.55)), color: '#fff0b0' });
        } else if (m === 'beam_spin') {
          // 钟摆指针：两道旋转光束绕本体扫场
          const dir = (Math.floor(e.castCount / 3) % 2 === 0) ? 1 : -1;
          const spin = (e.phase >= 3 ? 1.35 : 1.05) * dir;
          const baseA = angP + Math.PI / 2;
          addBeam(run, { ownerId: e.id, angle: baseA, len: 760, width: 15, warm: 0.85, dur: 2.9, spin, dmg: Math.max(8, Math.round(e.dmg * 0.68)), color: def.color });
          addBeam(run, { ownerId: e.id, angle: baseA + Math.PI, len: 760, width: 15, warm: 0.85, dur: 2.9, spin, dmg: Math.max(8, Math.round(e.dmg * 0.68)), color: '#7ee8f2' });
        } else if (m === 'cleave') {
          // 近战首领：正面扇形锥击（参考 Frontal cone），配合冲撞逼走位
          e.visualAttackAt = run.time;
          e.visualAttackWarm = 0.55; e.visualAttackDur = 0.22;
          addCone(run, {
            ownerId: e.id, angle: angP, arc: e.phase >= 3 ? 0.95 : 0.78, range: e.phase >= 3 ? 195 : 165,
            warm: 0.55, dur: 0.22, dmg: Math.max(8, Math.round(e.dmg * 0.82)), color: def.color,
          });
          addPulse(run, e.x + Math.cos(angP) * 60, e.y + Math.sin(angP) * 60, 80, def.color, 0.25);
          if (e.phase >= 3) {
            addCone(run, {
              ownerId: e.id, angle: angP - 0.55, arc: 0.6, range: 165,
              warm: 0.55, dur: 0.22, dmg: Math.max(7, Math.round(e.dmg * 0.6)), color: def.color,
            });
          }
        } else if (m === 'walls') {
          // 召唤临时障碍书墙/电场，限制走位；9 秒后消失
          const ttl = 9;
          const R = 138, ww = e.phase >= 3 ? 46 : 40, ll = e.phase >= 3 ? 136 : 116;
          const cand = [
            [p.x - R, p.y, ww, ll], [p.x + R, p.y, ww, ll],
            [p.x, p.y - R, ll, ww], [p.x, p.y + R, ll, ww],
          ];
          let made = 0;
          for (let i = 0; i < cand.length; i++) {
            const o = spawnBarrier(run, cand[i][0], cand[i][1], cand[i][2], cand[i][3], ttl, def.color);
            if (o) made++;
          }
          if (made === 0) addShock(run, { x: e.x, y: e.y, r0: 30, r1: 210, warm: 0.5, dur: 0.5, dmg: 8, color: def.color });
          if (e.phase >= 3) {
            spawnBarrier(run, p.x + 190, p.y + 110, 90, 38, ttl, def.color);
            spawnBarrier(run, p.x - 190, p.y - 110, 90, 38, ttl, def.color);
          }
        } else if (m === 'meteor') {
          // 落点火圈：在豆沙附近形成多点延迟爆炸
          const cnt = e.phase >= 3 ? 4 : (e.phase === 2 ? 3 : 2);
          for (let i = 0; i < cnt; i++) {
            const a = rand(run) * Math.PI * 2;
            const rr = i === 0 ? 30 : (60 + rand(run) * 110);
            addHazard(run, { kind: 'zone', x: clamp(p.x + Math.cos(a) * rr, 30, ARENA_W - 30), y: clamp(p.y + Math.sin(a) * rr, 30, ARENA_H - 30), r: 52, timer: 1.0, dmg: Math.max(8, Math.round(e.dmg * 0.85)), color: def.color });
          }
        } else if (m === 'lanes' || m === 'ender') {
          // 横/竖全场光带（Ender 式）：交替方向，避不开就掉血
          const orient = (e.laneN++ % 2 === 0) ? 'h' : 'v';
          const pc = orient === 'h' ? p.y : p.x;
          const maxC = (orient === 'h' ? ARENA_H : ARENA_W) - 50;
          const offs = [-150, 0, 150];
          const pos = [];
          for (let i = 0; i < offs.length; i++) {
            const v = clamp(pc + offs[i], 50, maxC);
            if (pos.indexOf(v) < 0) pos.push(v);
          }
          addLanes(run, orient, pos, e.phase >= 3 ? 52 : 46, 0.85, 0.85 + (e.phase >= 3 ? 0.2 : 0), Math.max(8, Math.round(e.dmg * 0.72)), m === 'ender' ? '#ff5f7e' : def.color);
          if (e.phase >= 3 && m === 'lanes') {
            const orient2 = orient === 'h' ? 'v' : 'h';
            const pc2 = orient2 === 'h' ? p.y : p.x;
            addLanes(run, orient2, [clamp(pc2, 50, (orient2 === 'h' ? ARENA_H : ARENA_W) - 50)], 42, 1.0, 0.8, Math.max(7, Math.round(e.dmg * 0.7)), '#ffd166');
          }
        }
      }
    }
    // 场地 debuff：推子蛮兽落石封场 / 终场时计冰霜地板减速
    if (def.field) {
      if (e.fieldT == null) e.fieldT = def.field === 'rocks' ? 5.5 : 6.5;
      e.fieldT -= dt;
      if (e.fieldT <= 0) {
        const pmF = e.phase >= 3 ? 0.78 : (e.phase === 2 ? 0.9 : 1);
        if (def.field === 'rocks') {
          e.fieldT = 9.5 * pmF;
          e.visualSlamAt = run.time;
          e.visualSlamWarm = 0.95;
          const cnt = e.phase >= 3 ? 5 : (e.phase === 2 ? 4 : 3);
          for (let i = 0; i < cnt; i++) {
            const a = rand(run) * Math.PI * 2;
            const rr = 130 + rand(run) * 250;
            addHazard(run, {
              kind: 'rockfall',
              x: clamp(p.x + Math.cos(a) * rr, 70, ARENA_W - 70),
              y: clamp(p.y + Math.sin(a) * rr, 70, ARENA_H - 70),
              r: 42, timer: 0.95, total: 0.95, dmg: Math.max(8, Math.round(e.dmg * 0.7)),
              hp: 54 + e.phase * 24, size: 46 + Math.round(rand(run) * 16), color: '#cdd8f2',
            });
          }
          addPulse(run, p.x, p.y, 130, '#cdd8f2', 0.3);
          run.shake = Math.max(run.shake || 0, 5);
        } else if (def.field === 'frostfloor') {
          e.fieldT = 8.5 * pmF;
          const cnt = e.phase >= 3 ? 3 : 2;
          for (let i = 0; i < cnt; i++) {
            const a = rand(run) * Math.PI * 2;
            const rr = i === 0 ? 0 : 80 + rand(run) * 150;
            addHazard(run, {
              kind: 'frostfloor',
              x: clamp(p.x + Math.cos(a) * rr, 90, ARENA_W - 90),
              y: clamp(p.y + Math.sin(a) * rr, 90, ARENA_H - 90),
              r: 92 + Math.round(rand(run) * 28), warm: 0.7, dur: 5.2, maxDur: 5.2, color: '#9fe8ff',
            });
          }
          addPulse(run, p.x, p.y, 90, '#9fe8ff', 0.3);
        }
      }
    }
    e.shootTimer -= dt;
    e.summonTimer -= dt;
    if (e.shootTimer <= 0) {
      const cd = def.archetype === 'melee' ? 2.4 : (def.archetype === 'ranged' ? 1.75 : 2.05);
      e.shootTimer += cd * fast;
      e.castCount++;
      const ang = Math.atan2(p.y - e.y, p.x - e.x);
      const pat = def.pattern;
      // 弹幕按 boss 的 pattern 数据驱动；所有敌方子弹都有红色描边
      if (pat === 'ring') {
        const n = e.phase >= 3 ? 18 : (e.phase >= 2 ? 14 : 10);
        const base = e.castCount * 0.12;
        addRing(run, e.x, e.y, n, base, 150, Math.round(9 + e.phase), 7, def.color, 5);
        if (def.mechanic === 'echo') {
          const echoes = e.phase >= 3 ? 2 : 1;
          if (!e.echoQueue) e.echoQueue = [];
          for (let k = 1; k <= echoes; k++) e.echoQueue.push({ t: 0.52 * k, x: e.x, y: e.y, count: n, offset: base + k * 0.18, speed: 132, dmg: 6, r: 7, color: k === 1 ? '#ffd166' : '#ffe0a3', life: 5 });
        }
      } else if (pat === 'fan') {
        const n = e.phase >= 2 ? 5 : 3;
        for (let i = 0; i < n; i++) addBullet(run, e.x, e.y, ang + (i - (n - 1) / 2) * 0.16, 225, Math.round(10 + e.phase * 1.5), 7, def.color, 5);
        if (e.phase >= 2) for (let i = 0; i < 2; i++) addBullet(run, e.x, e.y, ang + (i ? 0.65 : -0.65), 190, 11, 7, def.color, 5);
        if (def.mechanic === 'ender' && e.phase >= 2) for (let i = 0; i < 2; i++) addBullet(run, e.x, e.y, ang + (i ? 0.9 : -0.9), 165, 10, 6, '#ffd6e7', 5);
      } else if (pat === 'spiral') {
        const arms = e.phase >= 2 ? 4 : 3;
        const per = e.phase >= 2 ? 4 : 3;
        const base = e.castCount * 0.5;
        for (let a = 0; a < arms; a++) {
          const armBase = base + (Math.PI * 2 * a) / arms;
          for (let j = 0; j < per; j++) addBullet(run, e.x, e.y, armBase + j * 0.14, 170, Math.round(9 + e.phase * 1.2), 7, def.color, 5.5);
        }
        if (e.phase >= 2) for (let i = 0; i < 3; i++) addBullet(run, e.x, e.y, ang + (i - 1) * 0.16, 210, 11, 7, def.color, 5);
      } else if (pat === 'aimed') {
        const n = e.phase >= 3 ? 4 : (e.phase === 2 ? 3 : 2);
        for (let i = 0; i < n; i++) addBullet(run, e.x, e.y, ang + (i - (n - 1) / 2) * 0.12, 255, Math.round(10 + e.phase * 1.5), 7, def.color, 4.8);
        if (e.phase >= 2) for (let i = 0; i < 2; i++) addBullet(run, e.x, e.y, ang + Math.PI + (i ? 0.25 : -0.25), 180, 9, 6, def.color, 4.8);
      } else if (pat === 'cross') {
        const per = e.phase >= 2 ? 3 : 2;
        const base = e.castCount * 0.45;
        for (let a = 0; a < 4; a++) {
          const armBase = base + (Math.PI / 2) * a;
          for (let j = 0; j < per; j++) addBullet(run, e.x, e.y, armBase + j * 0.12, 168, 11, 7, def.color, 5.2);
        }
        if (e.phase >= 2) for (let i = 0; i < 2; i++) addBullet(run, e.x, e.y, ang + (i ? 0.2 : -0.2), 225, 12, 7, def.color, 5);
      }
      // pattern === 'none'：纯近战首领不播弹幕，靠冲撞 / 斩击 / 召唤施压
    }
    if (e.summonTimer <= 0) {
      const stBase = def.archetype === 'melee' ? 6.8 : (def.archetype === 'ranged' ? 5.8 : 6.2);
      e.summonTimer += stBase * fast;
      const alive = aliveEnemies(run).length;
      if (alive < MAX_ENEMIES - 6) {
        const minions = def.minions || ['danmu', 'echo'];
        const around = (type, count, radius) => {
          for (let i = 0; i < count; i++) {
            const a = rand(run) * Math.PI * 2;
            const nx = clamp(e.x + Math.cos(a) * radius, 24, ARENA_W - 24);
            const ny = clamp(e.y + Math.sin(a) * radius, 24, ARENA_H - 24);
            spawnEnemy(run, type, nx, ny, { summoned: true });
          }
        };
        around(minions[0], e.phase >= 3 ? 4 : (e.phase >= 2 ? 3 : 2), 70);
        if (e.phase >= 2) around(minions[1] || minions[0], e.phase >= 3 ? 2 : 1, 84);
      }
    }
  }

  function updatePickups(run, dt) {
    const p = run.player;
    // 七宝拾取范围 / 经验加成 + 监听耳返支援卡
    const qb = getLevel(run, 'qibao');
    const ear = getPassive(run, 'earpiece');
    p.pickup = (72 + (qb > 0 ? [0, 0.2, 0.4, 0.6, 0.8, 1.0][qb] * 72 : 0)) * (1 + 0.15 * ear);
    p.xpMult = (1 + (qb > 0 ? [0, 0, 0.05, 0.08, 0.14, 0.2][qb] : 0)) * (1 + 0.08 * ear);
    for (let i = run.pickups.length - 1; i >= 0; i--) {
      const g = run.pickups[i];
      g.life += dt;
      const dx = p.x - g.x, dy = p.y - g.y;
      const d = hypot(dx, dy) || 1;
      const inRange = g.magnet || d <= p.pickup;
      // 小幅磁吸：击杀点掉落的竹笋在 2.4 倍拾取范围内会缓缓飞向豆沙
      const pull = inRange || (g.type === 'xp' && d <= p.pickup * 2.4);
      if (pull) {
        const sp = g.magnet ? 620 : (inRange ? Math.min(420, 280 + g.life * 80) : 300);
        if (d > 12) { g.x += (dx / d) * sp * dt; g.y += (dy / d) * sp * dt; }
        else {
          if (g.type === 'heal') healPlayer(run, g.value || 10);
          else gainXp(run, g.value || 1);
          run.pickups.splice(i, 1);
          if (run.stage !== 'playing') return;
          continue;
        }
      }
      // 竹笋不自然消失，避免玩家被追着跑时经验全浪费
    }
  }
  // 区域环境事件（参考 Azeroth Survivors 的区域专属威胁，每个主题一套节奏）
  function updateZoneEvents(run, dt) {
    if (run.time < (run.zoneEventAt || 0) || run.time >= FINAL_BOSS_TIME - 4) return;
    for (let i = 0; i < run.enemies.length; i++) {
      const e = run.enemies[i];
      if (e.boss && e.hp > 0 && !e.dead) { run.zoneEventAt = run.time + 8; return; }
    }
    const th = themeIndexNow(run);
    const p = run.player;
    const dmg = Math.max(4, Math.round(4 + run.time * 0.009));
    let label = '';
    if (th === 0) {
      label = '回声震荡';
      for (let i = 0; i < 3; i++) {
        const a = rand(run) * Math.PI * 2, rr = 55 + rand(run) * 85;
        addHazard(run, { kind: 'zone', x: clamp(p.x + Math.cos(a) * rr, 36, ARENA_W - 36), y: clamp(p.y + Math.sin(a) * rr, 36, ARENA_H - 36), r: 44, timer: 0.9, dmg, color: '#ffb35c' });
      }
    } else if (th === 1) {
      label = '落字方格';
      addCircleGrid(run, p.x, p.y, 2, 105, 40, 0.85, dmg, '#ff9f43', 0.12);
    } else if (th === 2) {
      label = '断网扫描';
      const orient = rand(run) < 0.5 ? 'h' : 'v';
      const maxC = (orient === 'h' ? ARENA_H : ARENA_W) - 50;
      const pos = clamp(orient === 'h' ? p.y : p.x, 50, maxC);
      addLanes(run, orient, [pos], 44, 0.95, 0.55, dmg, '#7ee0ff');
    } else if (th === 3) {
      label = '节拍震点';
      for (let i = 0; i < 3; i++) {
        const a = rand(run) * Math.PI * 2, rr = 60 + rand(run) * 90;
        addHazard(run, { kind: 'zone', x: clamp(p.x + Math.cos(a) * rr, 36, ARENA_W - 36), y: clamp(p.y + Math.sin(a) * rr, 36, ARENA_H - 36), r: 46, timer: 0.95, dmg, color: '#f78fb3' });
      }
    } else if (th === 4) {
      label = '追光交叉';
      addLanes(run, 'h', [clamp(p.y, 50, ARENA_H - 50)], 42, 0.9, 0.5, dmg, '#ffd166');
      addLanes(run, 'v', [clamp(p.x, 50, ARENA_W - 50)], 42, 1.7, 0.5, dmg, '#ffd166');
    } else {
      label = '整点钟声';
      const base = rand(run) * Math.PI * 2;
      for (let i = 0; i < 4; i++) {
        const a = base + (Math.PI / 2) * i;
        addHazard(run, { kind: 'zone', x: clamp(p.x + Math.cos(a) * 105, 36, ARENA_W - 36), y: clamp(p.y + Math.sin(a) * 105, 36, ARENA_H - 36), r: 44, timer: 0.95, dmg, color: '#7ee8f2' });
      }
    }
    run.zoneEventAt = run.time + 30 + rand(run) * 10;
    run.zoneEventText = label;
    run.zoneEventUntil = run.time + 2.6;
    run.zoneEvents = (run.zoneEvents || 0) + 1;
    run.shake = Math.max(run.shake || 0, 3);
  }
  function updateSpawning(run, dt) {
    if (run.time >= FINAL_BOSS_TIME) return;
    let bossAlive = false;
    for (let i = 0; i < run.enemies.length; i++) {
      if (run.enemies[i].boss && run.enemies[i].hp > 0 && !run.enemies[i].dead) { bossAlive = true; break; }
    }
    const df = DIFF_DEFS[run.difficulty] || DIFF_DEFS.normal;
    // 10 分钟快节奏：开场就进怪潮
    const interval = Math.max(0.28, 0.72 - run.time * 0.00075) * (bossAlive ? 1.85 : 1) / df.spawn;
    run.nextSpawn -= dt;
    let guard = 0;
    while (run.nextSpawn <= 0 && guard++ < 6) {
      run.nextSpawn += interval;
      if (run.enemies.length >= MAX_ENEMIES) continue;
      const batch = Math.min(5, 1 + Math.floor(run.time / 60));
      for (let i = 0; i < batch && run.enemies.length < MAX_ENEMIES; i++) spawnNormalAtEdge(run, false);
    }
    if (run.time >= run.nextEliteTime && run.time < FINAL_BOSS_TIME - 8) {
      run.nextEliteTime += 38;
      if (run.enemies.length < MAX_ENEMIES - 2) spawnNormalAtEdge(run, true);
    }
  }
  function updateEffects(run, dt) {
    for (let i = run.effects.length - 1; i >= 0; i--) {
      const fx = run.effects[i];
      fx.t += dt;
      if (fx.t >= fx.dur) run.effects.splice(i, 1);
    }
  }

  // 冲刺（Shift）：短距离位移 + 无敌帧，冷却受滑板鞋影响
  function dashStats(run) {
    const lv = getPassive(run, 'dash_boots');
    return { cd: 4.0 * (1 - Math.min(0.5, 0.1 * lv)), dist: 180 * (1 + 0.06 * lv), dur: 0.17 };
  }
  function tryDash(run, dx, dy) {
    if (!run || run.stage !== 'playing') return false;
    const p = run.player;
    if (!p || p.dashCd > 0 || p.dashT > 0) return false;
    let l = hypot(dx || 0, dy || 0);
    if (l < 0.05) { dx = p.facingX || 1; dy = p.facingY || 0; l = hypot(dx, dy) || 1; }
    dx /= l; dy /= l;
    const st = dashStats(run);
    p.dashT = st.dur;
    p.dashVx = dx * st.dist / st.dur;
    p.dashVy = dy * st.dist / st.dur;
    p.dashCd = st.cd;
    p.invuln = Math.max(p.invuln || 0, 0.34);
    p.dashHit = new Set();
    p.facingX = dx; p.facingY = dy;
    addEffect(run, {
      type: 'dash', x1: p.x, y1: p.y,
      x2: clamp(p.x + dx * st.dist, p.r, ARENA_W - p.r),
      y2: clamp(p.y + dy * st.dist, p.r, ARENA_H - p.r),
      w: 18, color: '#8fd8ff', t: 0, dur: 0.22,
    });
    addPulse(run, p.x, p.y, 42, '#8fd8ff', 0.22);
    return true;
  }
  function step(run, dt, input) {
    if (!run || run.stage !== 'playing') return run;
    dt = Math.max(0, Math.min(0.05, Number(dt) || 0));
    if (dt <= 0) return run;
    run.time += dt;
    const p = run.player;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    if (p.overdrive > 0) p.overdrive = Math.max(0, p.overdrive - dt);
    if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
    if (p.frostT > 0) p.frostT = Math.max(0, p.frostT - dt);
    if (run.bulletFreeze > 0) run.bulletFreeze = Math.max(0, run.bulletFreeze - dt);
    const th = getPassive(run, 'thermos');
    if (th > 0 && p.hp > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + 0.25 * th * dt);
    // 冲刺位移（覆盖普通移动）或普通移动（节拍器支援卡提高移速）
    if (p.dashT > 0) {
      const phaseLv = getPassive(run, 'dash_phase');
      moveEntity(run, p, p.dashVx * dt, p.dashVy * dt, p.r, { ignoreObs: phaseLv > 0 });
      if (phaseLv > 0) {
        const dmg = [0, 16, 22, 29, 37, 48][phaseLv];
        const arr = run.enemies.slice();
        for (let i = 0; i < arr.length; i++) {
          const e = arr[i];
          if (e.hp <= 0 || e.dead) continue;
          if (!p.dashHit) p.dashHit = new Set();
          if (p.dashHit.has(e.id)) continue;
          if (dist2(e.x, e.y, p.x, p.y) <= (e.r + p.r + 22) * (e.r + p.r + 22)) {
            p.dashHit.add(e.id);
            damageEnemy(run, e, dmg, { sourceX: p.x, sourceY: p.y });
            if (!e.dead) {
              e.chill = Math.max(e.chill || 0, 1.1);
              e.chillF = Math.max(e.chillF || 0, 0.3);
            }
            if (run.stage !== 'playing') return run;
          }
        }
      }
      p.dashT -= dt;
      if (p.dashT <= 0) {
        p.dashT = 0; p.dashVx = 0; p.dashVy = 0;
        const novaLv = getPassive(run, 'dash_nova');
        if (novaLv > 0) {
          const dmg = [0, 24, 34, 46, 60, 78][novaLv], rad = [0, 96, 108, 120, 136, 152][novaLv];
          damageEnemiesInRadius(run, p.x, p.y, rad, dmg);
          addPulse(run, p.x, p.y, rad, '#ffd166', 0.32);
          if (run.stage !== 'playing') return run;
        }
      }
    } else {
      let ix = Number(input && input.x) || 0, iy = Number(input && input.y) || 0;
      const il = hypot(ix, iy);
      if (il > 1) { ix /= il; iy /= il; }
      if (il > 0.01) {
        const moveMult = (1 + 0.08 * getPassive(run, 'metronome')) * (p.frostT > 0 ? 0.55 : 1);
        moveEntity(run, p, ix * p.speed * moveMult * dt, iy * p.speed * moveMult * dt, p.r);
        p.facingX = ix / Math.min(1, il); p.facingY = iy / Math.min(1, il);
      }
    }
    // 首领排程（每局 5 个节点）
    for (let i = 0; i < run.schedule.length; i++) {
      const b = run.schedule[i];
      if (run.time >= b.t && !run.spawnedBosses[b.key]) {
        run.spawnedBosses[b.key] = true;
        // 玩家没能在下一位首领登场前击杀前一只时，节点仍随新首领强制切换
        if (run.node < i) {
          run.node = i; run.nodeChangedAt = run.time;
          run.nodeTheme = run.plan[i].theme;
          generateObstacles(run, run.nodeTheme, run.player.x, run.player.y);
        }
        spawnBoss(run, b.key, i);
        // 铺垫结束：场上的「前兆」小怪卸掉词缀，机制正式由首领接管
        for (let j = 0; j < run.enemies.length; j++) {
          if (run.enemies[j].omen === b.key) run.enemies[j].omen = null;
        }
      }
    }
    updateSpawning(run, dt);
    updateZoneEvents(run, dt);
    updateWeapons(run, dt);
    if (run.stage !== 'playing') return run;
    updateRings(run, dt);
    if (run.stage !== 'playing') return run;
    updateZones(run, dt);
    if (run.stage !== 'playing') return run;
    updateHazards(run, dt);
    if (run.stage !== 'playing') return run;
    updateProjectiles(run, dt);
    if (run.stage !== 'playing') return run;
    updateBullets(run, dt);
    if (run.stage !== 'playing') return run;
    updateEnemies(run, dt);
    if (run.stage !== 'playing') return run;
    updateObstacles(run, dt);
    updatePickups(run, dt);
    if (run.stage !== 'playing') return run;
    updateItemDrops(run, dt);
    updateEffects(run, dt); // 保持短特效不积压
    // 受击反馈与漂浮伤害数字的衰放
    if (run.shake > 0) run.shake = Math.max(0, run.shake - dt * 30);
    if (run.damageTexts && run.damageTexts.length) {
      for (let i = run.damageTexts.length - 1; i >= 0; i--) {
        const d = run.damageTexts[i];
        d.t += dt;
        d.y -= 42 * dt;
        d.x += (d.drift || 0) * dt;
        if (d.t >= d.dur) run.damageTexts.splice(i, 1);
      }
    }
    return run;
  }

  // 供调试/测试使用的快照
  function snapshot(run) {
    if (!run) return null;
    return {
      time: +run.time.toFixed(2), stage: run.stage,
      hp: Math.ceil(run.player.hp), maxHp: run.player.maxHp, level: run.player.level,
      xp: Math.floor(run.player.xp), xpNext: run.player.xpNext,
      kills: run.stats.kills, eliteKills: run.stats.eliteKills, bossKills: run.stats.bossKills,
      enemies: run.enemies.length, bullets: run.bullets.length, pickups: run.pickups.length,
      upgrades: Object.assign({}, run.upgrades), passives: Object.assign({}, run.passives), weapons: Object.assign({}, run.weapons),
      items: run.items.slice(), itemDrops: run.itemDrops.length, shield: run.player.shield || 0,
      itemsDropped: run.stats.itemsDropped || 0, itemsUsed: run.stats.itemsUsed || 0,
      bulletFreeze: +(+run.bulletFreeze || 0).toFixed(2),
      bosses: run.schedule.filter((b) => run.spawnedBosses[b.key]).map((b) => b.key),
      node: run.node, nodeName: (THEMES[themeIndexNow(run)] || THEMES[0]).name,
      plan: run.plan.map((p) => p.key), obstacles: run.obstacles.length,
      result: run.result,
    };
  }

  const FUSION_ICON_KEYS = ['dousha', 'dongaili', 'xingxi', 'limo', 'haruka', 'yuka', 'anwan', 'shengge', 'rutice', 'qibao'];

  // 小怪专属配件：按名牌身份补 2.5D 道具（弹幕条 / 回声弧 / 獠牙 / 翅膀 / 齿轮 …）
  const MINION_PROP = {
    // 回声前厅
    danmu(g, x, cy, rr) {
      // 弹幕：头顶飘过的两行弹幕条
      g.fillStyle = 'rgba(255,255,255,.72)';
      g.fillRect(x - rr * 0.7, cy - rr * 2.0, rr * 1.4, rr * 0.24);
      g.fillRect(x - rr * 0.35, cy - rr * 1.62, rr * 1.05, rr * 0.22);
    },
    echo(g, x, cy, rr) {
      // 回声：身侧两道回声弧
      g.strokeStyle = 'rgba(255,255,255,.7)';
      for (let k = 0; k < 2; k++) {
        g.beginPath(); g.arc(x - rr * 0.9, cy, rr * (0.55 + k * 0.38), -0.95, 0.95); g.stroke();
      }
    },
    howler(g, x, cy, rr) {
      // 啸叫：面前的三道声浪
      g.strokeStyle = 'rgba(255,255,255,.75)';
      for (let k = 0; k < 3; k++) {
        g.lineWidth = Math.max(1.5, rr * (0.14 - k * 0.03));
        g.beginPath(); g.arc(x + rr * 1.0, cy - rr * 0.3, rr * (0.4 + k * 0.3), -1.0, 1.0); g.stroke();
      }
      g.lineWidth = Math.max(1.5, rr * 0.12);
    },
    mawlet(g, x, cy, rr) {
      // 低音口：下缘两颗獠牙
      g.fillStyle = '#fff6e8';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(x + s * rr * 0.62, cy + rr * 0.5);
        g.lineTo(x + s * rr * 0.86, cy + rr * 0.5);
        g.lineTo(x + s * rr * 0.74, cy + rr * 0.92);
        g.closePath(); g.fill();
      }
    },
    wisp(g, x, cy, rr) {
      // 啸叫灵：头顶一簇灵火
      const fg = g.createLinearGradient(0, cy - rr * 2.1, 0, cy - rr * 1.35);
      fg.addColorStop(0, 'rgba(255,255,255,.95)'); fg.addColorStop(1, 'rgba(255,214,163,.25)');
      g.fillStyle = fg;
      g.beginPath();
      g.moveTo(x, cy - rr * 2.15);
      g.quadraticCurveTo(x + rr * 0.4, cy - rr * 1.7, x + rr * 0.16, cy - rr * 1.35);
      g.quadraticCurveTo(x, cy - rr * 1.5, x - rr * 0.16, cy - rr * 1.35);
      g.quadraticCurveTo(x - rr * 0.4, cy - rr * 1.7, x, cy - rr * 2.15);
      g.fill();
    },
    // 提词回廊
    zi(g, x, cy, rr, feet) {
      // 乱码字：脚下的下划线
      g.strokeStyle = 'rgba(255,255,255,.65)';
      g.lineWidth = Math.max(2, rr * 0.16);
      g.beginPath(); g.moveTo(x - rr * 0.9, feet + rr * 0.2); g.lineTo(x + rr * 0.9, feet + rr * 0.2); g.stroke();
      g.lineWidth = Math.max(1.5, rr * 0.12);
    },
    fenhao(g, x, cy, rr) {
      // 标点：头顶的分号点尾
      g.fillStyle = 'rgba(255,255,255,.8)';
      g.beginPath(); g.arc(x + rr * 0.75, cy - rr * 1.45, rr * 0.16, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.8)';
      g.beginPath(); g.moveTo(x + rr * 0.75, cy - rr * 1.15); g.quadraticCurveTo(x + rr * 1.05, cy - rr * 0.9, x + rr * 0.8, cy - rr * 0.68); g.stroke();
    },
    redpen(g, x, cy, rr) {
      // 红笔：笔尖朝上的蘸墨笔头
      g.fillStyle = '#ff5f6d';
      g.beginPath();
      g.moveTo(x, cy - rr * 1.95);
      g.lineTo(x + rr * 0.3, cy - rr * 1.35);
      g.lineTo(x - rr * 0.3, cy - rr * 1.35);
      g.closePath(); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(x, cy - rr * 1.6, rr * 0.07, 0, Math.PI * 2); g.fill();
    },
    glyph(g, x, cy, rr) {
      // 符咒：头顶的方符
      g.fillStyle = '#ffe08a';
      g.fillRect(x - rr * 0.36, cy - rr * 1.95, rr * 0.72, rr * 0.95);
      g.strokeStyle = '#c25b3a'; g.lineWidth = Math.max(1.2, rr * 0.09);
      g.strokeRect(x - rr * 0.36, cy - rr * 1.95, rr * 0.72, rr * 0.95);
      g.beginPath();
      g.moveTo(x - rr * 0.18, cy - rr * 1.75); g.lineTo(x + rr * 0.18, cy - rr * 1.75);
      g.moveTo(x, cy - rr * 1.75); g.lineTo(x, cy - rr * 1.5);
      g.moveTo(x - rr * 0.18, cy - rr * 1.3); g.lineTo(x + rr * 0.18, cy - rr * 1.3);
      g.stroke();
    },
    // 断线机房
    packet(g, x, cy, rr) {
      // 数据包：身侧拖尾的两个比特方块
      g.fillStyle = 'rgba(120,240,255,.8)';
      g.fillRect(x - rr * 1.7, cy - rr * 0.7, rr * 0.34, rr * 0.34);
      g.fillRect(x - rr * 2.1, cy - rr * 0.2, rr * 0.26, rr * 0.26);
    },
    wenhao(g, x, cy, rr) {
      // 问号：环绕身体的不确定虚线圈
      g.strokeStyle = 'rgba(255,255,255,.55)';
      g.setLineDash([5, 6]); g.lineDashOffset = -run.time * 14;
      g.beginPath(); g.ellipse(x, cy, rr * 1.28, rr * 1.18, 0, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
    },
    spark(g, x, cy, rr) {
      // 火花：头顶的闪电
      g.fillStyle = '#fff2a8';
      g.beginPath();
      g.moveTo(x + rr * 0.1, cy - rr * 2.1);
      g.lineTo(x - rr * 0.35, cy - rr * 1.5);
      g.lineTo(x - rr * 0.02, cy - rr * 1.5);
      g.lineTo(x - rr * 0.2, cy - rr * 0.95);
      g.lineTo(x + rr * 0.38, cy - rr * 1.62);
      g.lineTo(x + rr * 0.05, cy - rr * 1.62);
      g.closePath(); g.fill();
    },
    drop(g, x, cy, rr) {
      // 丢包：头顶悬着的水滴
      g.fillStyle = 'rgba(159,232,245,.9)';
      g.beginPath();
      g.moveTo(x, cy - rr * 2.1);
      g.quadraticCurveTo(x + rr * 0.34, cy - rr * 1.6, x + rr * 0.34, cy - rr * 1.4);
      g.arc(x, cy - rr * 1.4, rr * 0.34, 0, Math.PI);
      g.quadraticCurveTo(x - rr * 0.34, cy - rr * 1.6, x, cy - rr * 2.1);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.2; g.stroke();
    },
    coil(g, x, cy, rr) {
      // 线圈：身侧的两道螺旋
      g.strokeStyle = 'rgba(110,231,255,.85)';
      for (let k = 0; k < 2; k++) {
        g.beginPath();
        g.arc(x + rr * 0.9, cy - rr * 0.5, rr * (0.45 + k * 0.3), -2.2, 1.1);
        g.stroke();
      }
    },
    // 混音熔炉
    yin(g, x, cy, rr) {
      // 音符：头顶右侧的八分音符
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = Math.max(1.6, rr * 0.13);
      g.beginPath(); g.moveTo(x + rr * 0.7, cy - rr * 1.25); g.lineTo(x + rr * 0.7, cy - rr * 1.95); g.stroke();
      g.beginPath(); g.moveTo(x + rr * 0.7, cy - rr * 1.95); g.quadraticCurveTo(x + rr * 1.15, cy - rr * 1.8, x + rr * 1.05, cy - rr * 1.4); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.beginPath(); g.ellipse(x + rr * 0.45, cy - rr * 1.2, rr * 0.24, rr * 0.18, -0.3, 0, Math.PI * 2); g.fill();
    },
    xuan(g, x, cy, rr) {
      // 旋钮：头顶右侧的刻度盘 + 指针
      g.strokeStyle = 'rgba(255,255,255,.75)';
      g.beginPath(); g.arc(x + rr * 0.85, cy - rr * 1.5, rr * 0.42, Math.PI * 0.9, Math.PI * 2.15); g.stroke();
      g.lineWidth = Math.max(1.8, rr * 0.14);
      g.beginPath();
      g.moveTo(x + rr * 0.85, cy - rr * 1.5);
      g.lineTo(x + rr * 0.85 + Math.cos(run.time * 2 + rr) * rr * 0.36, cy - rr * 1.5 + Math.sin(run.time * 2 + rr) * rr * 0.36);
      g.stroke();
      g.lineWidth = Math.max(1.5, rr * 0.12);
    },
    fader(g, x, cy, rr) {
      // 推子：身侧的竖直滑轨 + 推钮
      g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = Math.max(2, rr * 0.14);
      g.beginPath(); g.moveTo(x - rr * 1.45, cy - rr * 1.0); g.lineTo(x - rr * 1.45, cy + rr * 0.6); g.stroke();
      g.fillStyle = '#ff7aa8';
      const ky = cy - rr * 0.2 + Math.sin(run.time * 1.6 + rr) * rr * 0.5;
      g.fillRect(x - rr * 1.68, ky - rr * 0.16, rr * 0.46, rr * 0.32);
    },
    disc(g, x, cy, rr) {
      // 唱片：身体外圈的纹路环 + 中心标
      g.strokeStyle = 'rgba(255,255,255,.55)';
      g.lineWidth = Math.max(1.2, rr * 0.08);
      g.beginPath(); g.ellipse(x, cy, rr * 1.22, rr * 1.1, 0, 0, Math.PI * 2); g.stroke();
      g.setLineDash([4, 7]); g.lineDashOffset = run.time * 12;
      g.beginPath(); g.ellipse(x, cy, rr * 1.1, rr * 1.0, 0, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
    },
    sub(g, x, cy, rr) {
      // 震动：身侧的扬声器声浪
      g.strokeStyle = 'rgba(255,95,158,.9)';
      for (let k = 0; k < 3; k++) {
        g.lineWidth = Math.max(1.5, rr * (0.13 - k * 0.03));
        g.beginPath(); g.arc(x - rr * 1.0, cy + rr * 0.2, rr * (0.35 + k * 0.3), -1.1, 1.1); g.stroke();
      }
      g.lineWidth = Math.max(1.5, rr * 0.12);
    },
    // 午夜舞台
    e(g, x, cy, rr) {
      // 飞蛾：背后的两片翅膀
      g.fillStyle = 'rgba(255,241,196,.85)';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.ellipse(x + s * rr * 1.05, cy - rr * 0.7, rr * 0.55, rr * 0.42, s * 0.5, 0, Math.PI * 2);
        g.fill();
      }
    },
    ying(g, x, cy, rr, feet) {
      // 影子：脚边拖出的暗色尖影
      g.fillStyle = 'rgba(20,16,52,.6)';
      for (let k = -1; k <= 1; k++) {
        g.beginPath();
        g.moveTo(x + k * rr * 0.55 - rr * 0.3, feet - rr * 0.1);
        g.lineTo(x + k * rr * 0.55 + rr * 0.3, feet - rr * 0.1);
        g.lineTo(x + k * rr * 0.7, feet + rr * 0.42);
        g.closePath(); g.fill();
      }
    },
    curtain(g, x, cy, rr) {
      // 幕布：头顶的波浪帷幔
      g.fillStyle = 'rgba(179,136,255,.9)';
      g.beginPath();
      g.moveTo(x - rr * 1.1, cy - rr * 1.25);
      for (let k = 0; k < 4; k++) {
        const x0 = x - rr * 1.1 + k * rr * 0.55;
        g.quadraticCurveTo(x0 + rr * 0.275, cy - rr * (k % 2 ? 1.85 : 1.6), x0 + rr * 0.55, cy - rr * 1.25);
      }
      g.lineTo(x + rr * 1.1, cy - rr * 1.55);
      g.lineTo(x - rr * 1.1, cy - rr * 1.55);
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.2; g.stroke();
    },
    glare(g, x, cy, rr) {
      // 眩光：头顶放射的短光线
      g.strokeStyle = 'rgba(255,229,138,.9)';
      for (let k = 0; k < 7; k++) {
        const a = -Math.PI * 0.95 + k * (Math.PI * 0.9 / 6);
        g.beginPath();
        g.moveTo(x + Math.cos(a) * rr * 1.2, cy - rr * 0.5 + Math.sin(a) * rr * 1.2);
        g.lineTo(x + Math.cos(a) * rr * 1.6, cy - rr * 0.5 + Math.sin(a) * rr * 1.6);
        g.stroke();
      }
    },
    // 下播钟楼
    zhen(g, x, cy, rr) {
      // 指针：头顶的时针 + 轴心
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = Math.max(2, rr * 0.15);
      g.beginPath(); g.moveTo(x, cy - rr * 1.3); g.lineTo(x + rr * 0.5, cy - rr * 1.95); g.stroke();
      g.fillStyle = '#7ee8f2';
      g.beginPath(); g.arc(x, cy - rr * 1.3, rr * 0.16, 0, Math.PI * 2); g.fill();
    },
    ling(g, x, cy, rr) {
      // 铃铛：罩住天线的铃身 + 底沿
      g.fillStyle = 'rgba(77,208,225,.9)';
      g.beginPath();
      g.moveTo(x - rr * 0.85, cy - rr * 0.95);
      g.quadraticCurveTo(x, cy - rr * 2.1, x + rr * 0.85, cy - rr * 0.95);
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.4; g.stroke();
      g.fillStyle = '#ffe08a';
      g.beginPath(); g.arc(x, cy - rr * 0.8, rr * 0.16, 0, Math.PI * 2); g.fill();
    },
    gear(g, x, cy, rr) {
      // 齿轮：身体外圈的齿
      g.fillStyle = shadeHex('#ffd166', 0.9);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + run.time * 0.6;
        const cxk = x + Math.cos(a) * rr * 1.12, cyk = cy + Math.sin(a) * rr * 1.12;
        g.save();
        g.translate(cxk, cyk); g.rotate(a + Math.PI / 2);
        g.beginPath(); g.rect(-rr * 0.16, -rr * 0.14, rr * 0.32, rr * 0.28); g.fill();
        g.restore();
      }
    },
    scythe(g, x, cy, rr) {
      // 镰刀：身侧的弯刃 + 短柄
      g.strokeStyle = '#8a5a3b'; g.lineWidth = Math.max(2.4, rr * 0.18); g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x - rr * 1.0, cy + rr * 0.55);
      g.lineTo(x - rr * 1.35, cy - rr * 0.75);
      g.stroke();
      g.strokeStyle = '#f2f6ff'; g.lineWidth = Math.max(2.4, rr * 0.17);
      g.beginPath();
      g.moveTo(x - rr * 1.35, cy - rr * 0.75);
      g.quadraticCurveTo(x - rr * 0.55, cy - rr * 1.35, x + rr * 0.35, cy - rr * 1.15);
      g.stroke();
      g.lineCap = 'round';
    },
  };
  const api = {
    VIEW_W, VIEW_H, FINAL_BOSS_TIME, BOSS_TIMES, ARENA_W, ARENA_H,
    BOSS_DEFS, ALL_BOSSES, THEMES, BOSS_SLOT_MULT, WEAPON_ORDER, WEAPONS,
    FUSION_ORDER, FUSIONS, ENEMY_TYPES, DIFF_ORDER, DIFF_DEFS,
    ITEM_ORDER, ITEM_DEFS, PASSIVE_ORDER, PASSIVES, MAX_ITEM_SLOTS,
    createRun, step, chooseUpgrade, useItem, spawnItemDrop, snapshot, xpNeed, gainXp, finishRun,
    // 供测试/调试：直接驱动刷怪与伤害，不影响正常游戏路径
    spawnEnemy, spawnBoss, spawnNormalAtEdge, damageEnemy, generateObstacles, tryDash, dashStats,
    damageObstacle, spawnRockObstacle, hurtRocksInRadius, hurtRocksInCone, rockAt,
    // 供测试/调试：2.5D 形象覆盖清单（小怪配件 / 合体卡图标）
    MINION_PROP, FUSION_ICON_KEYS,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SurvivorRogue = api;

  // ---------------------------------------------------------------------------
  // 浏览器：最小化 Canvas UI + 轻量 DOM 覆盖层
  // ---------------------------------------------------------------------------
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const IMG_BASE = (function () {
    const b = String(window.SITE_BASE || '/').replace(/\/+$/, '');
    return b + '/assets/images/card-rogue/';
  })();
  const SURV_BASE = String(window.SITE_BASE || '/').replace(/\/+$/, '') + '/assets/images/survivor/';
  const SURV_VFX = {
    fireball: 'vfx/spell-fx/fireball.png',
    fireSigil: 'vfx/spell-fx/sign-of-fire.png',
    fireSlash: 'vfx/spell-fx/fire-slash.png',
    blueColumn: 'vfx/spell-fx/blue-column.png',
    lightningBall: 'vfx/spell-fx/lightning-ball.png',
    iceParticles: 'vfx/particle-sheets/particlefx_14.webp',
    frostParticles: 'vfx/particle-sheets/particlefx_08.webp',
    impactStrip: 'vfx/explosions/explosion-3.png',
    flameSheet: 'vfx/particle-sheets/particlefx_10.webp',
    spark: 'vfx/kenney-particles/Rotated/spark_05_rotated.webp',
    searchCone: 'vfx/kenney-light-masks/cone_composed_a.webp',
    cosmicTime: 'vfx/cosmic-time/cosmic-time-strip.png',
  };
  const SURV_VFX_STRIPS = {
    fireball: { path: SURV_VFX.fireball, frames: 20, fw: 184, fh: 85 },
    fireSigil: { path: SURV_VFX.fireSigil, frames: 20, fw: 177, fh: 156 },
    blueColumn: { path: SURV_VFX.blueColumn, frames: 22, fw: 98, fh: 203 },
    lightningBall: { path: SURV_VFX.lightningBall, frames: 20, fw: 56, fh: 65 },
    fireSlash: { path: SURV_VFX.fireSlash, frames: 35, fw: 186, fh: 83 },
    impactStrip: { path: SURV_VFX.impactStrip, frames: 16, fw: 80, fh: 80 },
    cosmicTime: { path: SURV_VFX.cosmicTime, frames: 25, fw: 150, fh: 150 },
  };
  const SURV_IMAGE_CACHE = Object.create(null);
  const SCENE_LAYER_CACHE = { theme: -1, canvas: null };
  const WALL_TILE_CACHE = [], WALL_PATTERN_CACHE = [];
  function survImage(rel) {
    if (!rel || typeof window === 'undefined' || typeof document === 'undefined' || typeof Image === 'undefined') return null;
    let entry = SURV_IMAGE_CACHE[rel];
    if (entry) return entry.img;
    try {
      const img = new Image();
      entry = SURV_IMAGE_CACHE[rel] = { img, failed: false };
      img.onload = function () {
        entry.failed = false;
        if (typeof floorCache !== 'undefined') {
          for (let i = 0; i < MAP_ART.length; i++) {
            if (MAP_ART[i].floor === rel || MAP_ART[i].wall === rel) {
              floorCache[i] = null; floorPatterns[i] = null;
              WALL_TILE_CACHE[i] = null; WALL_PATTERN_CACHE[i] = null;
            }
          }
          for (let i = 0; i < SCENE_DECOR.length; i++) {
            if (SCENE_DECOR[i].some((item) => item.path === rel)) {
              SCENE_LAYER_CACHE.canvas = null; SCENE_LAYER_CACHE.theme = -1; break;
            }
          }
        }
        const choices = typeof run !== 'undefined' && run ? run.upgradeChoices : null;
        const box = document.getElementById('sv-choices');
        if (choices && box && !box.hidden) {
          const cvs = box.querySelectorAll('canvas.sv-choice-artback');
          for (let i = 0; i < cvs.length; i++) {
            const ch = choices[Number(cvs[i].getAttribute('data-art'))];
            if (ch && CARD_ART[ch.key] === rel) drawCardArtBackground(cvs[i], rel);
          }
        }
      };
      img.onerror = function () { entry.failed = true; };
      img.decoding = 'async';
      img.src = SURV_BASE + encodeURI(rel);
      return img;
    } catch (e) {
      SURV_IMAGE_CACHE[rel] = { img: null, failed: true };
      return null;
    }
  }
  function preloadSurvivorAssets() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const paths = [];
    Object.keys(ENEMY_SPRITE).forEach((key) => paths.push(ENEMY_SPRITE[key].path));
    Object.keys(BOSS_SPRITE).forEach((key) => paths.push(BOSS_SPRITE[key].path));
    MAP_ART.forEach((m) => { paths.push(m.floor, m.wall); });
    SCENE_DECOR.forEach((items) => items.forEach((item) => paths.push(item.path)));
    Object.keys(SURV_VFX).forEach((key) => paths.push(SURV_VFX[key]));
    Object.keys(CARD_ART).forEach((key) => paths.push(CARD_ART[key]));
    const unique = Array.from(new Set(paths));
    for (let i = 0; i < unique.length; i++) survImage(unique[i]);
  }
  function drawSurvStrip(g, strip, t, dur, x, y, w, h, alpha) {
    if (!strip || !(dur > 0)) return false;
    const img = survImage(strip.path);
    if (!img || !img.complete || !img.naturalWidth) return false;
    const frame = Math.min(strip.frames - 1, Math.max(0, Math.floor(clamp(t / dur, 0, 1) * strip.frames)));
    g.save();
    if (alpha != null) g.globalAlpha *= alpha;
    g.drawImage(img, frame * strip.fw, 0, strip.fw, strip.fh, x, y, w, h);
    g.restore();
    return true;
  }
  function drawSurvParticle(g, path, frame, x, y, w, h, alpha) {
    const img = survImage(path);
    if (!img || !img.complete || !img.naturalWidth) return false;
    const cell = 128, f = ((frame % 64) + 64) % 64;
    g.save(); g.globalAlpha *= alpha == null ? 1 : alpha;
    g.drawImage(img, (f % 8) * cell, Math.floor(f / 8) * cell, cell, cell, x, y, w, h);
    g.restore();
    return true;
  }
  const faceImg = (function () {
    const img = new Image();
    img.src = IMG_BASE + 'face-dousha.webp';
    return img;
  })();
  // 豆沙全身立牌（2.5D 贴地小人）
  const playerStandee = (function () {
    const img = new Image();
    img.src = IMG_BASE + 'standee/dousha-0.webp';
    return img;
  })();
  const companionImgs = {};
  function companionImg(file) {
    if (!file) return null;
    if (!companionImgs[file]) {
      const img = new Image();
      img.src = IMG_BASE + file;
      companionImgs[file] = img;
    }
    return companionImgs[file];
  }

  let active = false;
  let run = null;
  let rafId = 0;
  let lastTs = 0;
  let uiBound = false;
  let keys = {};
  let pointer = null;
  let inputVec = { x: 0, y: 0 };
  // 视野尺寸（按容器分辨率动态计算；引擎默认 960x600）
  let viewW = VIEW_W, viewH = VIEW_H;
  // 同事跟随队列：记录豆沙走过的轨迹，合体同事排队跟在身后（2.5D 跟随）
  let followTrail = [];
  let compPts = [];
  let bestScore = 0;
  try { bestScore = parseInt(localStorage.getItem('survivor_best') || '0', 10) || 0; } catch (e) { bestScore = 0; }
  let selectedDiff = 'normal';
  try {
    const savedDiff = localStorage.getItem('survivor_diff') || '';
    if (DIFF_DEFS[savedDiff]) selectedDiff = savedDiff;
  } catch (e) {}
  let lastHud = '';
  let lastFusions = '';
  let lastItems = '';
  let resultShownFor = null;

  function $(id) { return document.getElementById(id); }
  function setText(el, text) {
    if (!el) return;
    const s = String(text);
    if (el.textContent === s) return;
    el.textContent = s;
  }
  function ensureDom() {
    if ($('sv-canvas')) return true;
    const host = $('game-survivor');
    if (!host) return false;
    host.innerHTML = [
      '<div id="sv-app">',
      '  <div class="game-hud">',
      '    <span class="hud-chip"><span class="hud-label">时间</span><span class="hud-num" id="sv-time">00:00</span></span>',
      '    <span class="hud-chip"><span class="hud-label">等级</span><span class="hud-num" id="sv-level">1</span></span>',
      '    <span class="hud-chip"><span class="hud-label">击杀</span><span class="hud-num" id="sv-kills">0</span></span>',
      '    <span class="hud-chip best"><span class="hud-label">最高</span><span class="hud-num" id="sv-best">0</span></span>',
      '  </div>',
      '  <div class="sv-stage">',
      '    <canvas id="sv-canvas" width="960" height="600"></canvas>',
      '    <div id="sv-stick" class="sv-stick" hidden><i></i></div>',
      '    <button type="button" id="sv-dash-btn" class="sv-dash-btn" hidden>冲刺</button>',
      '    <div id="sv-choices" class="sv-overlay" hidden></div>',
      '    <div id="sv-result" class="sv-overlay" hidden></div>',
      '    <div id="sv-title" class="sv-overlay"></div>',
      '  </div>',
      '  <div id="sv-fusions" class="sv-fusions"></div>',
      '  <div id="sv-items" class="sv-items" hidden></div>',
      '  <p class="game-tip">WASD / 方向键移动，Shift 冲刺（手机点右下冲刺钮）；红边子弹是敌方弹幕，带障碍与墙壁的场地可按 4~7 使用道具</p>',
      '</div>',
    ].join('');
    return true;
  }

  function ensureStyle() {
    if ($('sv-style')) return;
    const st = document.createElement('style');
    st.id = 'sv-style';
    st.textContent = `
      #game-survivor.game-instance:not(#game-merge) {
        position: relative; flex: 1 1 auto; align-self: stretch;
        width: auto; max-width: none; min-width: 0; height: auto; min-height: 0;
        margin: -12px -16px -16px; padding: 12px 16px 16px;
        border: 0; border-radius: 0; box-shadow: none; backdrop-filter: none;
        background: transparent; display: flex;
      }
      #sv-app { display: flex; flex-direction: column; gap: 8px; flex: 1 1 auto; min-height: 0; width: 100%; }
      #game-survivor .game-hud { flex-wrap: wrap; gap: 6px; }
      #game-survivor .sv-stage { position: relative; flex: 1 1 auto; min-height: 200px; width: 100%; max-width: none; margin: 0; border-radius: 16px; overflow: hidden; background: #0d1328; cursor: crosshair; box-shadow: 0 14px 34px rgba(2,6,20,.4), inset 0 0 0 1px rgba(255,255,255,.12); }
      #game-survivor .sv-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
      .sv-stick { position: absolute; z-index: 6; width: 116px; height: 116px; margin: -58px 0 0 -58px; border-radius: 50%; border: 2px solid rgba(255,255,255,.45); background: rgba(13,20,46,.38); pointer-events: none; }
      .sv-stick[hidden] { display: none !important; }
      .sv-stick i { position: absolute; left: 50%; top: 50%; width: 50px; height: 50px; margin: -25px 0 0 -25px; border-radius: 50%; background: rgba(255,255,255,.55); border: 2px solid rgba(255,255,255,.85); box-shadow: 0 2px 8px rgba(0,0,0,.35); will-change: transform; }
      .sv-dash-btn { position: absolute; right: 14px; bottom: 14px; z-index: 5; border: 2px solid #7ee8ff; border-radius: 999px; background: rgba(15, 26, 54, .88); color: #dff6ff; font: inherit; font-weight: 700; font-size: .86em; padding: 8px 16px; cursor: pointer; touch-action: manipulation; box-shadow: 0 4px 14px rgba(4,12,30,.5); }
      .sv-dash-btn:hover:not(:disabled) { background: rgba(30, 52, 92, .95); }
      .sv-dash-btn:disabled { opacity: .55; cursor: default; }
      .sv-dash-btn[hidden] { display: none !important; }
      .sv-overlay { position: absolute; inset: 0; z-index: 4; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(6, 10, 26, .72); color: #f4f7ff; overflow: auto; }
      .sv-overlay[hidden] { display: none !important; }
      .sv-panel { width: min(620px, 100%); text-align: center; }
      .sv-choice-panel { width: min(1120px, 100%); max-height: 100%; overflow: auto; padding: 18px; border: 1px solid rgba(176,207,255,.25); border-radius: 20px; background: linear-gradient(145deg, rgba(14,24,52,.96), rgba(20,25,48,.94)); box-shadow: 0 18px 48px rgba(0,0,0,.42), inset 0 1px rgba(255,255,255,.08); }
      .sv-panel h3 { margin: 0 0 6px; font-size: 1.25em; color: #fff; }
      .sv-panel p { margin: 0 0 10px; color: #c7d4f4; font-size: .9em; line-height: 1.5; }
      .sv-actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
      .sv-btn { border: 0; border-radius: 999px; padding: 10px 24px; font: inherit; font-weight: 700; cursor: pointer; color: #172341; background: linear-gradient(135deg, #ffe7a0, #ffb8d2); box-shadow: 0 8px 22px rgba(255, 150, 190, .25); }
      .sv-btn:hover { filter: brightness(1.06); }
      .sv-btn.secondary { color: #f4f7ff; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.28); box-shadow: none; }
      .sv-choice-list { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-top: 14px; }
      .sv-choice { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; gap: 9px; align-items: stretch; text-align: left; min-width: 0; min-height: 224px; width: 100%; padding: 14px; border-radius: 17px; border: 2px solid var(--c, #ffd166); background: linear-gradient(145deg, rgba(32,45,79,.98), rgba(13,21,45,.98)); color: #f4f7ff; cursor: pointer; font: inherit; box-shadow: inset 0 1px rgba(255,255,255,.18), 0 9px 24px rgba(0,0,0,.28); transition: transform .14s ease, box-shadow .14s ease, filter .14s ease; scroll-snap-align: center; }
      .sv-choice::before { content: ""; position: absolute; z-index: -1; inset: 0; pointer-events: none; opacity: .46; background: radial-gradient(circle at 95% 0, color-mix(in srgb, var(--c, #ffd166) 24%, transparent), transparent 48%), repeating-linear-gradient(135deg, transparent 0 17px, rgba(255,255,255,.025) 17px 19px); }
      .sv-choice::after { content: ""; position: absolute; z-index: 0; left: 8px; top: 8px; width: 18px; height: 18px; border-left: 2px solid rgba(255,255,255,.55); border-top: 2px solid rgba(255,255,255,.55); border-radius: 5px 0 0; pointer-events: none; }
      .sv-choice > * { position: relative; z-index: 1; }
      .sv-choice:hover { transform: translateY(-3px); filter: brightness(1.08); box-shadow: inset 0 1px rgba(255,255,255,.24), 0 14px 28px rgba(0,0,0,.36); }
      .sv-choice:focus-visible { outline: 3px solid #fff4bd; outline-offset: 3px; transform: translateY(-2px); }
      #game-survivor .sv-choice canvas.sv-choice-artback { position: absolute !important; inset: 0; z-index: 0 !important; width: 100%; height: 100%; display: block; border-radius: inherit; opacity: .18; pointer-events: none; }
      .sv-choice-art { display: flex; align-items: center; gap: 12px; min-height: 72px; padding: 5px 4px 8px; border-bottom: 1px solid rgba(255,255,255,.17); }
      .sv-choice-icon { flex: none; width: 66px; height: 66px; border-radius: 14px; display: grid; place-items: center; color: #111a33; font-weight: 800; background: rgba(8,12,28,.4); box-shadow: inset 0 0 0 1px rgba(255,255,255,.24), 0 5px 12px rgba(0,0,0,.18); overflow: hidden; }
      /* 卡面 canvas 图标：特异性需压过 #game-survivor .sv-stage canvas 的全屏规则 */
      #game-survivor .sv-stage canvas.sv-choice-icon { position: static; inset: auto; flex: none; width: 66px; height: 66px; display: block; border-radius: 14px; background: rgba(8,12,28,.36); box-shadow: inset 0 0 0 1px rgba(255,255,255,.24), 0 5px 12px rgba(0,0,0,.18); }
      .sv-choice-body { min-width: 0; display: flex; flex-direction: column; gap: 5px; }
      .sv-choice-title { font-weight: 800; font-size: 1em; line-height: 1.3; }
      .sv-choice-meta { color: #ffd166; font-size: .78em; font-weight: 700; letter-spacing: .02em; }
      .sv-choice-desc { color: #d5def2; font-size: .82em; line-height: 1.5; }
      .sv-choice-tag { position: absolute !important; right: 12px; top: 12px; flex: none; align-self: center; font-size: .74em; font-weight: 800; padding: 4px 9px; border-radius: 999px; border: 1px solid rgba(255,255,255,.34); background: rgba(6,12,28,.68); color: #fff; white-space: nowrap; }
      .sv-choice[data-theme="ice"] { color: #15304b; border-color: #b8efff; background: linear-gradient(145deg,#effcff 0%,#b5e9f8 54%,#77b9d8 100%); box-shadow: inset 0 0 0 1px rgba(255,255,255,.72), 0 9px 24px rgba(31,111,156,.22); }
      .sv-choice[data-theme="ice"]::before { opacity: .62; background: repeating-linear-gradient(45deg,transparent 0 18px,rgba(255,255,255,.28) 18px 20px),radial-gradient(circle at 82% 18%,rgba(255,255,255,.8),transparent 34%); }
      .sv-choice[data-theme="ice"]::after { border-color: #529cc0; }
      .sv-choice[data-theme="ice"] .sv-choice-title,.sv-choice[data-theme="ice"] .sv-choice-desc { color: #16344e; }
      .sv-choice[data-theme="ice"] .sv-choice-meta { color: #28688b; }
      .sv-choice[data-theme="fire"] { border-color: #ff9b59; background: linear-gradient(145deg,#622b33,#381c2c 60%,#241a31); }
      .sv-choice[data-theme="fire"]::before { background: radial-gradient(ellipse at 70% 0,rgba(255,118,48,.4),transparent 55%),repeating-linear-gradient(155deg,transparent 0 20px,rgba(255,179,93,.09) 20px 22px); }
      .sv-choice[data-theme="lightning"] { border-color: #ffe66d; background: linear-gradient(145deg,#193a68,#16233f 62%,#252247); }
      .sv-choice[data-theme="lightning"]::before { opacity: .7; background: repeating-linear-gradient(125deg,transparent 0 22px,rgba(255,231,96,.14) 22px 24px,transparent 24px 38px),radial-gradient(circle at 18% 0,rgba(104,222,255,.28),transparent 45%); }
      .sv-choice[data-theme="physical"] { border-color: #85e7bf; background: linear-gradient(145deg,#1d514c,#183a3e 55%,#172b39); }
      .sv-choice[data-theme="physical"]::before { background: repeating-linear-gradient(72deg,transparent 0 26px,rgba(179,255,210,.08) 26px 28px),linear-gradient(120deg,rgba(71,190,142,.22),transparent 56%); }
      .sv-choice[data-theme="metal"] { border-color: #a9d8ff; background: linear-gradient(145deg,#37597c,#233a5b 54%,#1a2947); }
      .sv-choice[data-theme="metal"]::before { background: linear-gradient(112deg,transparent 28%,rgba(221,246,255,.2) 32%,transparent 38%),repeating-linear-gradient(0deg,transparent 0 20px,rgba(184,221,255,.08) 20px 22px); }
      .sv-choice[data-theme="support"] { border-style: dashed; background: linear-gradient(145deg,#333354,#202948 58%,#17223d); }
      .sv-choice[data-theme^="fusion-"] { border-color: var(--c, #ffd166); }
      .sv-choice[data-theme="fusion-dousha"] { background: linear-gradient(145deg,#315335,#1e3d39 56%,#182b36); }
      .sv-choice[data-theme="fusion-dongaili"] { background: linear-gradient(145deg,#5b4b2c,#3c3040 58%,#252943); }
      .sv-choice[data-theme="fusion-xingxi"] { background: linear-gradient(145deg,#694134,#3e3036 60%,#25273a); }
      .sv-choice[data-theme="fusion-limo"] { background: linear-gradient(145deg,#444080,#292d59 60%,#1c2947); }
      .sv-choice[data-theme="fusion-haruka"] { background: linear-gradient(145deg,#dff9ff,#9ed8ec 58%,#719bbf); color:#17324c; }
      .sv-choice[data-theme="fusion-yuka"] { background: linear-gradient(145deg,#673c50,#422f4c 60%,#26314d); }
      .sv-choice[data-theme="fusion-anwan"] { background: linear-gradient(145deg,#493875,#292e5a 60%,#1a2e4a); }
      .sv-choice[data-theme="fusion-shengge"] { background: linear-gradient(145deg,#773f70,#493358 60%,#272b4c); }
      .sv-choice[data-theme="fusion-rutice"] { background: linear-gradient(145deg,#4a5664,#323e59 58%,#252d48); }
      .sv-choice[data-theme="fusion-qibao"] { background: linear-gradient(145deg,#74475e,#4b344f 57%,#282d4b); }
      .sv-choice[data-theme="fusion-haruka"] .sv-choice-title,.sv-choice[data-theme="fusion-haruka"] .sv-choice-desc { color:#17324c; }
      .sv-choice-tag kbd { font: inherit; }
      .sv-fusions { display: flex; flex-wrap: wrap; gap: 5px; justify-content: center; min-height: 22px; font-size: .78em; color: #c7d4f4; }
      .sv-fusion-chip { padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.06); white-space: nowrap; }
      .sv-passive-chip { border-style: dashed; background: rgba(126,224,255,.07); }
      .sv-items { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; align-items: center; min-height: 26px; }
      .sv-items[hidden] { display: none !important; }
      .sv-items-label { font-size: .76em; color: #aebfe6; }
      .sv-item-btn { display: inline-flex; align-items: center; gap: 5px; border: 1.5px solid var(--c, #ffd166); border-radius: 999px; background: rgba(17, 26, 54, .94); color: #f4f7ff; padding: 3px 10px; font: inherit; font-size: .78em; cursor: pointer; }
      .sv-item-btn:hover, .sv-item-btn:focus-visible { background: rgba(38, 54, 96, .98); transform: translateY(-1px); }
      .sv-item-btn b { font-weight: 700; }
      .sv-item-icon { font-size: 1.02em; line-height: 1; }
      .sv-item-key { color: #aebfe6; font-size: .86em; margin-left: 1px; }
      .sv-stats-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 12px auto; max-width: 420px; }
      .sv-stat { background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.12); border-radius: 10px; padding: 8px; text-align: center; }
      .sv-stat span { display: block; color: #aebfe6; font-size: .78em; }
      .sv-stat b { display: block; margin-top: 2px; font-size: 1.06em; color: #fff; }
      .sv-title-line { color: #ffd166; font-size: .9em; margin: 6px 0 10px; }
      .sv-title-fusions { font-size: .8em; color: #c7d4f4; line-height: 1.7; margin-bottom: 10px; }
      .sv-diffs { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin: 4px 0 4px; }
      .sv-diff-btn { border: 1px solid rgba(255,255,255,.25); background: rgba(255,255,255,.06); color: #dfe8ff; border-radius: 999px; padding: 5px 16px; font: inherit; font-size: .84em; cursor: pointer; }
      .sv-diff-btn:hover { background: rgba(255,255,255,.14); }
      .sv-diff-btn.active { color: #172341; font-weight: 800; background: linear-gradient(135deg, #ffe7a0, #ffb8d2); border-color: transparent; }
      .sv-diff-note { color: #aebfe6; font-size: .78em; margin: 0 0 10px; min-height: 1.2em; }
      @media (max-height: 650px) { .sv-overlay { padding: 8px; } .sv-choice { padding: 6px 9px; } .sv-choice-desc { font-size: .76em; } }
      @media (max-width: 820px) { .sv-choice-list { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @media (max-width: 560px) { .sv-choice-list { display: flex; overflow-x: auto; gap: 12px; padding: 3px 2px 12px; scroll-snap-type: x mandatory; } .sv-choice { flex: 0 0 min(82vw, 310px); min-height: 218px; } .sv-choice-panel { padding: 12px; } }
      @media (pointer: coarse) { #game-survivor .game-tip { display: none; } #game-survivor .sv-stage { cursor: default; } }
      @media (max-width: 900px) { #game-survivor.game-instance:not(#game-merge) { margin: -10px -12px -16px; padding: 10px 12px 16px; } }
      @media (max-width: 600px) { #game-survivor.game-instance:not(#game-merge) { margin: -8px -8px calc(-12px - env(safe-area-inset-bottom)); padding: 8px 8px calc(12px + env(safe-area-inset-bottom)); } #game-survivor .hud-chip { padding: 4px 10px; font-size: .86em; } }
    `;
    document.head.appendChild(st);
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  function updateHud(force) {
    if (!run) return;
    const p = run.player;
    // 冲刺按钮（手机端可点；电脑按 Shift）
    const dashBtn = $('sv-dash-btn');
    if (dashBtn) {
      if (run.stage !== 'playing') dashBtn.hidden = true;
      else {
        dashBtn.hidden = false;
        const ready = p.dashCd <= 0 && p.dashT <= 0;
        const label = ready ? '冲刺' : (p.dashCd > 0 ? '冲刺 ' + p.dashCd.toFixed(1) + 's' : '冲刺中');
        if (dashBtn.textContent !== label) dashBtn.textContent = label;
        dashBtn.disabled = !ready;
      }
    }
    const sig = [Math.floor(run.time), p.level, run.stats.kills, bestScore].join('|');
    if (force || sig !== lastHud) {
      lastHud = sig;
      const GM = window.__gameModal || {};
      const put = (id, val) => {
        const el = $(id); if (!el) return;
        if (GM.setNum) GM.setNum(el, val); else el.textContent = String(val);
      };
      put('sv-time', fmtTime(Math.min(run.time, FINAL_BOSS_TIME + 120)));
      put('sv-level', p.level);
      put('sv-kills', run.stats.kills);
      put('sv-best', bestScore);
    }
    const fSig = FUSION_ORDER.map((k) => k + (run.upgrades[k] || 0)).join(',') + '|' + PASSIVE_ORDER.map((k) => k + (run.passives[k] || 0)).join(',') + '|W' + WEAPON_ORDER.map((k) => k + (run.weapons[k] || 0)).join(',');
    if (force || fSig !== lastFusions) {
      lastFusions = fSig;
      const wrap = $('sv-fusions');
      if (wrap) {
        wrap.innerHTML = '';
        const activeF = FUSION_ORDER.filter((k) => (run.upgrades[k] || 0) > 0);
        activeF.forEach((k) => {
          const f = FUSIONS[k];
          const sp = document.createElement('span');
          sp.className = 'sv-fusion-chip';
          sp.style.borderColor = f.color;
          sp.innerHTML = '<b style="color:' + f.color + '">' + esc(f.short) + '</b> ' + esc(f.partner) + ' Lv.' + run.upgrades[k];
          wrap.appendChild(sp);
        });
        const activeP = PASSIVE_ORDER.filter((k) => getPassive(run, k) > 0);
        activeP.forEach((k) => {
          const pd = PASSIVES[k];
          const sp = document.createElement('span');
          sp.className = 'sv-fusion-chip sv-passive-chip';
          sp.style.borderColor = pd.color;
          sp.innerHTML = '<b style="color:' + pd.color + '">' + esc(pd.short) + '</b> ' + esc(pd.name) + ' Lv.' + getPassive(run, k);
          wrap.appendChild(sp);
        });
        WEAPON_ORDER.filter((k) => (run.weapons[k] || 0) > 0).forEach((k) => {
          const wd = WEAPONS[k];
          const sp = document.createElement('span');
          sp.className = 'sv-fusion-chip';
          sp.style.borderColor = wd.color;
          sp.innerHTML = '<b style="color:' + wd.color + '">' + esc(wd.short) + '</b> ' + esc(wd.name) + ' Lv.' + run.weapons[k];
          wrap.appendChild(sp);
        });
      }
    }
    const itemSig = (run.items || []).join(',');
    if (force || itemSig !== lastItems) {
      lastItems = itemSig;
      renderItems();
    }
  }
  function renderItems() {
    const wrap = $('sv-items'); if (!wrap) return;
    if (!run || !run.items || !run.items.length) { wrap.hidden = true; wrap.innerHTML = ''; return; }
    wrap.hidden = false;
    wrap.innerHTML = '<span class="sv-items-label">一次性道具</span>' + run.items.map((key, i) => {
      const d = ITEM_DEFS[key];
      return '<button type="button" class="sv-item-btn" data-item-index="' + i + '" style="--c:' + d.color + '" title="' + esc(d.desc) + '"><span class="sv-item-icon">' + d.icon + '</span><b>' + esc(d.name) + '</b><span class="sv-item-key">' + (i + 4) + '</span></button>';
    }).join('');
    wrap.querySelectorAll('.sv-item-btn').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        const idx = Number(btn.getAttribute('data-item-index'));
        try { btn.blur(); } catch (e) {}
        useItemUI(idx);
      });
    });
  }
  function doDash() {
    if (!run || run.stage !== 'playing') return;
    const inp = readInput();
    let dx = inp.x, dy = inp.y;
    if (hypot(dx, dy) < 0.05) { dx = run.player.facingX || 1; dy = run.player.facingY || 0; }
    if (tryDash(run, dx, dy)) {
      lastHud = '';
      updateHud(true);
      draw();
    }
  }
  function useItemUI(index) {
    if (!run) return;
    const res = useItem(run, index);
    if (!res || !res.ok) return;
    lastHud = ''; lastFusions = ''; lastItems = '__used__';
    updateHud(true);
    draw();
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function showTitle() {
    const tEl = $('sv-title'); if (!tEl) return;
    tEl.hidden = false;
    const dbTitle = $('sv-dash-btn'); if (dbTitle) dbTitle.hidden = true;
    $('sv-choices').hidden = true; $('sv-result').hidden = true;
    tEl.innerHTML =
      '<div class="sv-panel">' +
      '<h3>豆沙幸存者 · 同事合体</h3>' +
      '<p>10 分钟 5 个节点：6 个主题场景随机抽 5 个，每节点随机 1 位首领（20 位：近战 / 远程 / 混合，各有专属 2.5D 形象）。Shift 冲刺带无敌帧，场地有墙、障碍与区域事件；推子蛮兽会砸落可打碎的落石，终场时计会凝出减速冰面。红边子弹是敌方弹幕。</p>' +
      '<div class="sv-title-line">升级三选一 = 合体卡 / 设备支援卡 15 张（含 3 张冲刺联动卡） / 技能武器卡 7 张（竹光剑·旋刃·回旋飞剑·连锁闪电·旋风斩·烈焰风暴·寒冰新星），卡面与技能都有 2.5D 形象</div>' +
      '<div class="sv-title-fusions">' + THEMES.map((n, i) => {
        return '<span style="color:' + n.accent + '">' + esc(n.name) + '</span>';
      }).join(' → ') + '（每局随机 5 个）' +
      ' · <span style="color:#ffd166">20 位首领随机 5 位</span></div>' +
      '<div class="sv-title-fusions">' + FUSION_ORDER.map((k) => {
        const f = FUSIONS[k];
        return '<span style="color:' + f.color + '">' + esc(f.partner) + '</span>' + (k === 'dousha' ? '·竹笋连发' : '·' + esc(f.skill));
      }).join('　') + '</div>' +
      '<div class="sv-diffs">' + DIFF_ORDER.map((id) => {
        const d = DIFF_DEFS[id];
        return '<button type="button" class="sv-diff-btn' + (id === selectedDiff ? ' active' : '') + '" data-diff="' + id + '" aria-pressed="' + (id === selectedDiff) + '">' + esc(d.name) + '</button>';
      }).join('') + '</div>' +
      '<p class="sv-diff-note" id="sv-diff-note">' + esc((DIFF_DEFS[selectedDiff] || DIFF_DEFS.normal).note) + '</p>' +
      '<button type="button" class="sv-btn" id="sv-start-btn">开始直播</button>' +
      '</div>';
    const btn = $('sv-start-btn');
    if (btn) btn.addEventListener('click', () => { try { btn.blur(); } catch (e) {} startRun(); });
    tEl.querySelectorAll('.sv-diff-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-diff');
        if (!DIFF_DEFS[id]) return;
        selectedDiff = id;
        try { localStorage.setItem('survivor_diff', id); } catch (e) {}
        try { b.blur(); } catch (e) {}
        showTitle();
      });
    });
  }

  function startRun() {
    const tEl = $('sv-title'); if (tEl) tEl.hidden = true;
    const cEl = $('sv-choices'); if (cEl) cEl.hidden = true;
    const rEl = $('sv-result'); if (rEl) rEl.hidden = true;
    run = createRun({ difficulty: selectedDiff });
    run.viewW = viewW; run.viewH = viewH;
    resultShownFor = null;
    lastHud = ''; lastFusions = ''; lastItems = '';
    keys = {}; pointer = null; inputVec = { x: 0, y: 0 };
    followTrail = []; compPts = [];
    hideStick();
    updateHud(true);
    draw();
  }

  // ---------- 卡牌 2.5D 形象：升级三选一的卡面图标（canvas 立体绘制） ----------
  // 合体卡专属图标：按技能描述画出对应形象（竹笋 / 唢呐 / 冲撞 / 低气压 / 拍肚皮 / 考场 / 读心 / 高音 / 鸽鸽 / 合影）
  function drawFusionIcon(g, key, cx, cy, color) {
    const shadow = (rx, ry, dy) => {
      g.fillStyle = 'rgba(4,8,22,.42)';
      g.beginPath(); g.ellipse(cx, cy + (dy == null ? 28 : dy), rx, ry, 0, 0, Math.PI * 2); g.fill();
    };
    const bambooAt = (bx, by, sc, rot) => {
      g.save(); g.translate(bx, by); g.rotate(rot); g.scale(sc, sc);
      const bg = g.createLinearGradient(-9, 0, 13, 0);
      bg.addColorStop(0, '#5aa832'); bg.addColorStop(0.55, '#9ee86a'); bg.addColorStop(1, '#e6ffb8');
      g.fillStyle = bg;
      g.beginPath(); g.moveTo(13, 0); g.quadraticCurveTo(2, -6.5, -8, -5.5); g.lineTo(-10, 0); g.lineTo(-8, 5.5); g.quadraticCurveTo(2, 6.5, 13, 0); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#6fbf3f';
      g.beginPath(); g.moveTo(-9, -2); g.lineTo(-15, -6.5); g.lineTo(-9.5, 0.5); g.closePath(); g.fill();
      g.restore();
    };
    switch (key) {
      case 'dousha': {
        // 竹笋连发：两枚竹笋 + 速度线
        shadow(30, 9, 30);
        g.strokeStyle = 'rgba(126,224,129,.6)'; g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.moveTo(cx - 40, cy + 6); g.lineTo(cx - 20, cy + 6); g.moveTo(cx - 44, cy + 16); g.lineTo(cx - 28, cy + 16); g.stroke();
        bambooAt(cx - 4, cy - 6, 1.7, -0.18);
        bambooAt(cx + 8, cy + 16, 1.4, 0.12);
        return true;
      }
      case 'dongaili': {
        // 人形唢呐：喇叭口 + 扩散声波
        shadow(28, 9, 30);
        for (let k = 0; k < 3; k++) {
          g.globalAlpha = 0.95 - k * 0.26;
          g.strokeStyle = k === 1 ? '#ffffff' : color; g.lineWidth = 4 - k;
          g.beginPath(); g.arc(cx + 4, cy + 4, 14 + k * 9, -1.0, 1.0); g.stroke();
        }
        g.globalAlpha = 1;
        const hg = g.createLinearGradient(cx - 34, 0, cx - 6, 0);
        hg.addColorStop(0, '#8a5a3b'); hg.addColorStop(1, '#ffe9b0');
        g.fillStyle = hg;
        g.beginPath(); g.moveTo(cx - 6, cy - 6); g.lineTo(cx - 34, cy - 17); g.lineTo(cx - 34, cy + 25); g.lineTo(cx - 6, cy + 14); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.8; g.stroke();
        g.fillStyle = '#5aa832'; g.fillRect(cx - 10, cy - 4, 5, 16);
        return true;
      }
      case 'xingxi': {
        // 山猪王冲撞：猪鼻 + 冲撞速度线
        shadow(30, 9, 30);
        g.strokeStyle = 'rgba(255,138,101,.7)'; g.lineWidth = 4; g.lineCap = 'round';
        g.beginPath(); g.moveTo(cx - 42, cy - 8); g.lineTo(cx - 18, cy - 8); g.moveTo(cx - 46, cy + 4); g.lineTo(cx - 24, cy + 4); g.stroke();
        g.save(); g.translate(cx + 6, cy + 2); g.rotate(0.12);
        const sg = g.createRadialGradient(-6, -8, 3, 0, 0, 28);
        sg.addColorStop(0, shadeHex(color, 1.4)); sg.addColorStop(1, shadeHex(color, 0.75));
        g.fillStyle = sg;
        g.beginPath(); g.ellipse(0, 0, 26, 22, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.stroke();
        // 猪鼻
        g.fillStyle = shadeHex(color, 1.5);
        g.beginPath(); g.ellipse(6, 6, 12, 9, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(90,30,20,.55)'; g.lineWidth = 1.6; g.stroke();
        g.fillStyle = '#7a2e33';
        g.beginPath(); g.ellipse(2, 6, 2.2, 3.2, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(10, 6, 2.2, 3.2, 0, 0, Math.PI * 2); g.fill();
        // 眼睛
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(-8, -6, 5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#141a33';
        g.beginPath(); g.arc(-6.6, -6, 2.4, 0, Math.PI * 2); g.fill();
        g.restore();
        return true;
      }
      case 'limo': {
        // 社恐低气压：乌云 + 下垂雨点
        shadow(28, 9, 30);
        const cg = g.createLinearGradient(0, cy - 26, 0, cy + 6);
        cg.addColorStop(0, '#6f86c9'); cg.addColorStop(1, '#3d4f8f');
        g.fillStyle = cg;
        g.beginPath();
        g.arc(cx - 12, cy - 6, 13, Math.PI * 0.9, Math.PI * 1.9);
        g.arc(cx + 2, cy - 14, 15, Math.PI * 1.1, Math.PI * 2.05);
        g.arc(cx + 18, cy - 5, 12, Math.PI * 1.2, Math.PI * 0.5);
        g.lineTo(cx - 22, cy + 4);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.6; g.stroke();
        for (let k = 0; k < 4; k++) {
          g.strokeStyle = '#8fb8ff'; g.lineWidth = 2.4; g.lineCap = 'round';
          const dx = cx - 18 + k * 12;
          g.beginPath(); g.moveTo(dx, cy + 10); g.lineTo(dx - 2, cy + 22 + (k % 2) * 5); g.stroke();
        }
        return true;
      }
      case 'haruka': {
        // 海豹拍肚皮：圆肚 + 拍击涟漪
        shadow(28, 9, 30);
        const bgd = g.createRadialGradient(cx - 8, cy - 12, 4, cx, cy + 4, 30);
        bgd.addColorStop(0, '#ffffff'); bgd.addColorStop(1, '#b9c6e8');
        g.fillStyle = bgd;
        g.beginPath(); g.ellipse(cx, cy + 2, 26, 24, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2; g.stroke();
        // 肚皮高光
        g.fillStyle = 'rgba(255,255,255,.75)';
        g.beginPath(); g.ellipse(cx + 2, cy + 8, 15, 13, 0, 0, Math.PI * 2); g.fill();
        // 眼睛 + 鳍
        g.fillStyle = '#141a33';
        g.beginPath(); g.arc(cx - 9, cy - 8, 3, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(cx + 9, cy - 8, 3, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#93a5d6';
        g.beginPath(); g.ellipse(cx - 24, cy + 2, 8, 5, -0.6, 0, Math.PI * 2); g.fill();
        // 拍击涟漪
        g.strokeStyle = 'rgba(199,146,234,.9)'; g.lineWidth = 2.4;
        for (let k = 0; k < 3; k++) {
          g.globalAlpha = 0.9 - k * 0.25;
          g.beginPath(); g.arc(cx + 20, cy + 12, 8 + k * 7, -0.9, 0.9); g.stroke();
        }
        g.globalAlpha = 1;
        return true;
      }
      case 'yuka': {
        // 期末考场：课桌 + 考卷
        shadow(30, 9, 30);
        // 桌面
        const dg = g.createLinearGradient(0, cy - 4, 0, cy + 18);
        dg.addColorStop(0, '#e8b98a'); dg.addColorStop(1, '#a5713f');
        g.fillStyle = dg;
        g.beginPath();
        g.moveTo(cx - 34, cy + 2); g.lineTo(cx + 30, cy - 8);
        g.lineTo(cx + 34, cy + 8); g.lineTo(cx - 30, cy + 18);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.6; g.stroke();
        // 桌腿
        g.strokeStyle = '#7d5230'; g.lineWidth = 4;
        g.beginPath(); g.moveTo(cx - 24, cy + 16); g.lineTo(cx - 26, cy + 34); g.moveTo(cx + 24, cy + 8); g.lineTo(cx + 27, cy + 27); g.stroke();
        // 考卷
        g.save(); g.translate(cx - 2, cy - 6); g.rotate(-0.16);
        g.fillStyle = '#fffdf5';
        g.beginPath(); g.rect(-19, -14, 38, 27); g.fill();
        g.strokeStyle = 'rgba(240,98,146,.9)'; g.lineWidth = 1.6; g.stroke();
        g.strokeStyle = 'rgba(90,120,180,.6)'; g.lineWidth = 1.2;
        for (let k = 0; k < 3; k++) {
          g.beginPath(); g.moveTo(-13, -7 + k * 7); g.lineTo(k === 2 ? 2 : 13, -7 + k * 7); g.stroke();
        }
        g.strokeStyle = '#ff4d6d'; g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(4, 4); g.lineTo(9, 9); g.lineTo(16, -2); g.stroke();
        g.restore();
        return true;
      }
      case 'anwan': {
        // 心理侧写：睁眼 + 侧写虚线
        shadow(28, 9, 30);
        g.setLineDash([5, 5]); g.lineDashOffset = -16;
        g.strokeStyle = 'rgba(179,157,219,.85)'; g.lineWidth = 2.4;
        g.beginPath(); g.arc(cx, cy, 33, -2.4, 0.9); g.stroke();
        g.setLineDash([]);
        g.fillStyle = '#ffffff';
        g.beginPath(); g.moveTo(cx - 30, cy); g.quadraticCurveTo(cx, cy - 24, cx + 32, cy); g.quadraticCurveTo(cx, cy + 24, cx - 30, cy); g.closePath(); g.fill();
        g.strokeStyle = color; g.lineWidth = 2.6; g.stroke();
        g.fillStyle = color;
        g.beginPath(); g.arc(cx + 5, cy, 13, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#141a33';
        g.beginPath(); g.arc(cx + 9, cy, 6.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(cx + 3, cy - 5, 3.4, 0, Math.PI * 2); g.fill();
        return true;
      }
      case 'shengge': {
        // 高音连击：麦克风 + 扩散高音环
        shadow(28, 9, 30);
        for (let k = 0; k < 3; k++) {
          g.globalAlpha = 0.9 - k * 0.26;
          g.strokeStyle = k === 1 ? '#ffffff' : color; g.lineWidth = 3.6 - k;
          g.beginPath(); g.arc(cx + 8, cy - 4, 15 + k * 9, -1.1, 1.1); g.stroke();
        }
        g.globalAlpha = 1;
        g.save(); g.translate(cx - 12, cy + 2); g.rotate(-0.35);
        const mg = g.createLinearGradient(-8, -20, 8, 0);
        mg.addColorStop(0, '#ffffff'); mg.addColorStop(1, '#9aa4c2');
        g.fillStyle = mg;
        g.beginPath(); g.ellipse(0, -10, 11, 13, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(20,26,51,.6)'; g.lineWidth = 1.6; g.stroke();
        g.strokeStyle = '#5b6485'; g.lineWidth = 1;
        g.beginPath(); g.arc(0, -10, 7, -0.6, 1.9); g.stroke();
        g.fillStyle = '#3d4463';
        g.fillRect(-4, 2, 8, 12);
        g.fillStyle = '#2b3150';
        g.beginPath(); g.roundRect ? g.roundRect(-8, 12, 16, 7, 3) : g.rect(-8, 12, 16, 7); g.fill();
        g.restore();
        return true;
      }
      case 'rutice': {
        // 鸽鸽上线：小白鸽 + 连环吊针
        shadow(28, 9, 30);
        // 吊针（斜穿）
        g.save(); g.translate(cx + 14, cy - 14); g.rotate(0.8);
        g.fillStyle = '#eafcff'; g.fillRect(-3, -16, 6, 20);
        g.strokeStyle = color; g.lineWidth = 1.4; g.strokeRect(-3, -16, 6, 20);
        g.fillStyle = color; g.fillRect(-5, -19, 10, 4);
        g.strokeStyle = '#ffffff'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(0, 4); g.lineTo(0, 16); g.stroke();
        g.restore();
        // 白鸽
        const pg = g.createRadialGradient(cx - 8, cy - 10, 3, cx, cy + 2, 26);
        pg.addColorStop(0, '#ffffff'); pg.addColorStop(1, '#cfd8ea');
        g.fillStyle = pg;
        g.beginPath(); g.ellipse(cx - 2, cy + 4, 24, 17, -0.15, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1.8; g.stroke();
        // 翅膀
        g.fillStyle = '#e3e9f6';
        g.beginPath(); g.ellipse(cx - 6, cy + 3, 13, 9, -0.5, 0, Math.PI * 2); g.fill();
        // 头 + 喙 + 眼
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(cx + 17, cy - 8, 9, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1.6; g.stroke();
        g.fillStyle = '#ffb35c';
        g.beginPath(); g.moveTo(cx + 25, cy - 9); g.lineTo(cx + 33, cy - 6); g.lineTo(cx + 25, cy - 4); g.closePath(); g.fill();
        g.fillStyle = '#141a33';
        g.beginPath(); g.arc(cx + 19, cy - 10, 2.2, 0, Math.PI * 2); g.fill();
        // 尾羽
        g.fillStyle = '#e3e9f6';
        g.beginPath(); g.moveTo(cx - 24, cy + 2); g.lineTo(cx - 36, cy - 4); g.lineTo(cx - 24, cy + 9); g.closePath(); g.fill();
        return true;
      }
      case 'qibao': {
        // 合影闪光：拍立得相机 + 闪光星芒
        shadow(30, 9, 30);
        // 闪光星芒
        const fl = g.createRadialGradient(cx + 4, cy - 22, 2, cx + 4, cy - 22, 30);
        fl.addColorStop(0, 'rgba(255,255,255,.98)'); fl.addColorStop(0.4, 'rgba(255,214,231,.75)'); fl.addColorStop(1, 'rgba(255,214,231,0)');
        g.fillStyle = fl;
        g.beginPath(); g.arc(cx + 4, cy - 22, 30, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#ffffff'; g.lineWidth = 2;
        g.beginPath();
        for (let s = 0; s < 4; s++) {
          const a = 0.785 + s * Math.PI / 2;
          g.moveTo(cx + 4 + Math.cos(a) * 8, cy - 22 + Math.sin(a) * 8);
          g.lineTo(cx + 4 + Math.cos(a) * 26, cy - 22 + Math.sin(a) * 26);
        }
        g.stroke();
        // 相机机身
        g.save(); g.translate(cx, cy + 8); g.rotate(-0.08);
        const camg = g.createLinearGradient(0, -18, 0, 18);
        camg.addColorStop(0, shadeHex(color, 1.35)); camg.addColorStop(1, shadeHex(color, 0.7));
        g.fillStyle = camg;
        if (g.roundRect) { g.beginPath(); g.roundRect(-30, -18, 60, 36, 7); g.fill(); }
        else g.fillRect(-30, -18, 60, 36);
        g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2.2;
        if (g.roundRect) { g.beginPath(); g.roundRect(-30, -18, 60, 36, 7); g.stroke(); }
        // 镜头
        g.fillStyle = '#2b3150';
        g.beginPath(); g.arc(0, 1, 13, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.stroke();
        g.fillStyle = '#8fd8ff';
        g.beginPath(); g.arc(-3, -2, 5, 0, Math.PI * 2); g.fill();
        // 取景器 + 快门
        g.fillStyle = 'rgba(255,255,255,.9)';
        g.fillRect(-24, -14, 12, 8);
        g.fillStyle = '#ffe08a';
        g.beginPath(); g.arc(21, -11, 5, 0, Math.PI * 2); g.fill();
        // 吐出的照片
        g.fillStyle = '#fffdf5';
        g.fillRect(-16, 18, 34, 16);
        g.strokeStyle = 'rgba(240,98,146,.8)'; g.lineWidth = 1.4; g.strokeRect(-16, 18, 34, 16);
        g.restore();
        return true;
      }
    }
    return false;
  }
  function drawCardIcon(cv, ch) {
    if (!cv || !cv.getContext) return;
    const g = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const s = W / 92;
    g.clearRect(0, 0, W, H);
    g.save();
    g.scale(s, s);
    const cx = 46, cy = 48;
    const color = (ch && ch.color) || '#ffd166';
    const shadow = (rx, ry, dy) => {
      g.fillStyle = 'rgba(4,8,22,.42)';
      g.beginPath(); g.ellipse(cx, cy + (dy == null ? 28 : dy), rx, ry, 0, 0, Math.PI * 2); g.fill();
    };
    const round = (x, y, w, h, r) => {
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    };
    const key = ch && ch.key;
    try {
      // ---------------- 武器 / 技能卡 ----------------
      if (key === 'slash') {
        g.save(); g.translate(cx, cy + 6); g.rotate(0.62);
        drawSword25D(g, 66, 6.5);
        g.restore();
      } else if (key === 'orbit_sword') {
        g.save(); g.translate(cx, cy + 4);
        g.strokeStyle = 'rgba(143,216,255,.8)'; g.lineWidth = 2.5;
        g.setLineDash([6, 5]); g.lineDashOffset = -22;
        g.beginPath(); g.ellipse(0, 2, 34, 13, -0.35, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        g.rotate(0.18);
        drawSword25D(g, 56, 5.5);
        g.restore();
      } else if (key === 'boomerang') {
        shadow(26, 9, 30);
        g.save(); g.translate(cx, cy + 2); g.rotate(-0.35);
        const bg = g.createLinearGradient(-26, -26, 26, 26);
        bg.addColorStop(0, '#ffeab5'); bg.addColorStop(1, '#e8a33d');
        g.lineCap = 'round';
        g.strokeStyle = bg; g.lineWidth = 12;
        g.beginPath(); g.moveTo(-24, -22); g.lineTo(0, 4); g.lineTo(6, -26); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(-22, -24); g.lineTo(0, 0); g.stroke();
        g.restore();
      } else if (key === 'chain_lightning') {
        const glow = g.createRadialGradient(cx, cy, 2, cx, cy, 36);
        glow.addColorStop(0, 'rgba(126,232,255,.5)'); glow.addColorStop(1, 'rgba(126,232,255,0)');
        g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, 36, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#eafcff';
        g.shadowColor = '#7ee8ff'; g.shadowBlur = 16;
        g.beginPath();
        g.moveTo(cx + 8, cy - 32); g.lineTo(cx - 16, cy + 2); g.lineTo(cx - 2, cy + 2);
        g.lineTo(cx - 10, cy + 32); g.lineTo(cx + 18, cy - 6); g.lineTo(cx + 3, cy - 6);
        g.closePath(); g.fill();
        g.shadowBlur = 0;
        g.fillStyle = '#7ee8ff';
        for (const p of [[-26, -18], [26, 20], [24, -24]]) {
          g.beginPath(); g.arc(cx + p[0], cy + p[1], 3, 0, Math.PI * 2); g.fill();
        }
      } else if (key === 'whirlwind') {
        shadow(28, 9, 30);
        for (let k = 0; k < 3; k++) {
          const yy = cy + 22 - k * 15, rw = 30 - k * 7;
          g.strokeStyle = k === 2 ? 'rgba(233,255,240,.95)' : 'rgba(150,225,160,.85)';
          g.lineWidth = 5 - k;
          g.lineCap = 'round';
          g.beginPath(); g.ellipse(cx, yy, rw, rw * 0.4, 0, 0.35, Math.PI * 1.95); g.stroke();
        }
        g.save(); g.translate(cx + 18, cy - 24); g.rotate(1.0);
        drawSword25D(g, 34, 3.6);
        g.restore();
      } else if (key === 'flamestrike') {
        g.fillStyle = 'rgba(64,22,14,.85)';
        g.beginPath(); g.ellipse(cx, cy + 22, 31, 11, 0, 0, Math.PI * 2); g.fill();
        const fh = 56;
        const fg = g.createLinearGradient(0, cy + 22, 0, cy + 22 - fh);
        fg.addColorStop(0, 'rgba(255,244,190,1)');
        fg.addColorStop(0.4, 'rgba(255,150,60,.95)');
        fg.addColorStop(1, 'rgba(255,60,40,.1)');
        g.fillStyle = fg;
        g.beginPath();
        g.moveTo(cx - 21, cy + 22);
        g.quadraticCurveTo(cx - 14, cy - 6, cx - 3, cy + 4 - fh);
        g.quadraticCurveTo(cx + 3, cy - 14, cx + 11, cy - 2);
        g.quadraticCurveTo(cx + 23, cy + 6, cx + 21, cy + 22);
        g.closePath(); g.fill();
        const ig = g.createLinearGradient(0, cy + 22, 0, cy - 8);
        ig.addColorStop(0, 'rgba(255,255,235,.95)'); ig.addColorStop(1, 'rgba(255,210,120,0)');
        g.fillStyle = ig;
        g.beginPath();
        g.moveTo(cx - 9, cy + 22);
        g.quadraticCurveTo(cx - 5, cy + 4, cx, cy - 6);
        g.quadraticCurveTo(cx + 6, cy + 6, cx + 9, cy + 22);
        g.closePath(); g.fill();
      } else if (key === 'frost_nova') {
        const glow = g.createRadialGradient(cx, cy, 2, cx, cy, 36);
        glow.addColorStop(0, 'rgba(190,242,255,.55)'); glow.addColorStop(1, 'rgba(190,242,255,0)');
        g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, 36, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#eafcff'; g.lineWidth = 4; g.lineCap = 'round';
        g.shadowColor = '#9fe8ff'; g.shadowBlur = 10;
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          g.beginPath(); g.moveTo(cx, cy);
          g.lineTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30); g.stroke();
          const bx = cx + Math.cos(a) * 19, by = cy + Math.sin(a) * 19;
          for (const sp of [-1, 1]) {
            g.beginPath(); g.moveTo(bx, by);
            g.lineTo(bx + Math.cos(a + sp * 0.62) * 11, by + Math.sin(a + sp * 0.62) * 11);
            g.stroke();
          }
        }
        g.shadowBlur = 0;
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(cx, cy, 6.5, 0, Math.PI * 2); g.fill();
      // ---------------- 设备支援卡 ----------------
      } else if (key === 'lamp') {
        shadow(24, 8, 30);
        g.fillStyle = '#39415f';
        g.beginPath(); g.ellipse(cx - 16, cy + 26, 13, 5, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#4a5578'; g.lineWidth = 5; g.lineCap = 'round';
        g.beginPath(); g.moveTo(cx - 16, cy + 24); g.lineTo(cx - 6, cy - 4); g.lineTo(cx + 8, cy - 16); g.stroke();
        g.fillStyle = '#ffd166';
        g.beginPath(); g.moveTo(cx + 2, cy - 26); g.lineTo(cx + 26, cy - 8); g.lineTo(cx + 6, cy - 1); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; g.stroke();
        g.globalAlpha = 0.35; g.fillStyle = '#ffe7a0';
        g.beginPath(); g.moveTo(cx + 8, cy - 3); g.lineTo(cx + 32, cy + 26); g.lineTo(cx - 4, cy + 26); g.closePath(); g.fill();
        g.globalAlpha = 1;
      } else if (key === 'director') {
        shadow(26, 8, 30);
        g.fillStyle = '#2b3352';
        round(cx - 27, cy - 2, 54, 28, 4); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.5; g.stroke();
        g.save(); g.translate(cx - 25, cy - 3); g.rotate(-0.44);
        g.fillStyle = '#f4f7ff'; g.fillRect(0, -11, 52, 11);
        g.fillStyle = '#172341';
        for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(k * 11, -11); g.lineTo(k * 11 + 6, -11); g.lineTo(k * 11 + 1, 0); g.lineTo(k * 11 - 5, 0); g.closePath(); g.fill(); }
        g.restore();
        g.fillStyle = '#8fd8ff';
        g.fillRect(cx - 20, cy + 6, 26, 4);
        g.fillStyle = 'rgba(255,255,255,.6)';
        g.fillRect(cx - 20, cy + 14, 36, 3);
      } else if (key === 'metronome') {
        shadow(22, 8, 30);
        const tg = g.createLinearGradient(cx - 22, 0, cx + 22, 0);
        tg.addColorStop(0, '#6b76a3'); tg.addColorStop(0.5, '#454f78'); tg.addColorStop(1, '#2b3352');
        g.fillStyle = tg;
        g.beginPath(); g.moveTo(cx, cy - 28); g.lineTo(cx + 21, cy + 26); g.lineTo(cx - 21, cy + 26); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.5; g.stroke();
        g.strokeStyle = '#ffd166'; g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.moveTo(cx, cy + 22); g.lineTo(cx + 7, cy - 22); g.stroke();
        g.fillStyle = '#ffe08a';
        g.beginPath(); g.arc(cx + 4, cy - 2, 5.5, 0, Math.PI * 2); g.fill();
      } else if (key === 'crit') {
        shadow(26, 9, 30);
        g.fillStyle = '#39415f';
        g.beginPath(); g.ellipse(cx, cy + 10, 31, 22, 0, 0, Math.PI * 2); g.fill();
        const rings = [['#f4f7ff', 27], ['#ff6b6b', 21], ['#f4f7ff', 14], ['#ff6b6b', 7.5]];
        for (const rg of rings) {
          g.fillStyle = rg[0];
          g.beginPath(); g.ellipse(cx, cy, rg[1], rg[1] * 0.72, 0, 0, Math.PI * 2); g.fill();
        }
        g.strokeStyle = '#ffd166'; g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.moveTo(cx - 36, cy - 22); g.lineTo(cx + 6, cy + 2); g.stroke();
        g.fillStyle = '#ffd166';
        g.beginPath(); g.moveTo(cx + 14, cy + 6); g.lineTo(cx + 2, cy + 6); g.lineTo(cx + 10, cy - 4); g.closePath(); g.fill();
      } else if (key === 'thermos') {
        shadow(16, 6, 30);
        const cg = g.createLinearGradient(cx - 15, 0, cx + 15, 0);
        cg.addColorStop(0, '#9fb0d8'); cg.addColorStop(0.45, '#e8eefb'); cg.addColorStop(1, '#7f8cb2');
        g.fillStyle = cg;
        round(cx - 15, cy - 22, 30, 48, 8); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#4a5578';
        round(cx - 12, cy - 30, 24, 11, 4); g.fill();
        g.fillStyle = 'rgba(255,255,255,.55)';
        g.fillRect(cx - 9, cy - 14, 4, 30);
        g.fillStyle = '#ff9cc2';
        g.fillRect(cx - 15, cy + 4, 30, 5);
      } else if (key === 'earpiece') {
        shadow(24, 8, 30);
        g.strokeStyle = '#8fd8ff'; g.lineWidth = 6; g.lineCap = 'round';
        g.beginPath(); g.arc(cx, cy - 2, 23, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2;
        g.beginPath(); g.arc(cx, cy - 2, 23, Math.PI * 1.15, Math.PI * 1.55); g.stroke();
        for (const s2 of [-1, 1]) {
          const pg = g.createLinearGradient(cx + s2 * 23 - 8, 0, cx + s2 * 23 + 8, 0);
          pg.addColorStop(0, '#cfe9f5'); pg.addColorStop(1, '#8fb6cc');
          g.fillStyle = pg;
          round(cx + s2 * 23 - 8, cy - 6, 16, 26, 7); g.fill();
          g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; g.stroke();
        }
      } else if (key === 'glowstick') {
        shadow(22, 8, 30);
        g.save(); g.translate(cx, cy); g.rotate(-0.72);
        g.shadowColor = '#8ef0a5'; g.shadowBlur = 18;
        const gg = g.createLinearGradient(0, -32, 0, 32);
        gg.addColorStop(0, '#f0fff5'); gg.addColorStop(1, '#4fd98a');
        g.fillStyle = gg;
        round(-7.5, -32, 15, 58, 7.5); g.fill();
        g.shadowBlur = 0;
        g.fillStyle = '#2b3352';
        round(-7.5, 14, 15, 18, 5); g.fill();
        g.fillStyle = 'rgba(255,255,255,.75)';
        g.fillRect(-3.5, -26, 3, 34);
        g.restore();
      } else if (key === 'amp') {
        shadow(26, 8, 30);
        const ag = g.createLinearGradient(0, cy - 28, 0, cy + 26);
        ag.addColorStop(0, '#4a5578'); ag.addColorStop(1, '#232942');
        g.fillStyle = ag;
        round(cx - 25, cy - 28, 50, 52, 6); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#141a33';
        g.beginPath(); g.arc(cx, cy + 9, 13, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#ff7aa8'; g.lineWidth = 3;
        g.beginPath(); g.arc(cx, cy + 9, 13, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#8fd8ff';
        g.beginPath(); g.arc(cx, cy + 9, 5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffd166';
        g.beginPath(); g.arc(cx - 12, cy - 16, 4.5, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(cx + 2, cy - 16, 4.5, 0, Math.PI * 2); g.fill();
      } else if (key === 'cooler') {
        shadow(20, 7, 30);
        const kg = g.createLinearGradient(cx - 21, 0, cx + 21, 0);
        kg.addColorStop(0, '#dfe8ff'); kg.addColorStop(0.5, '#f8fbff'); kg.addColorStop(1, '#aebbe0');
        g.fillStyle = kg;
        round(cx - 21, cy - 30, 42, 56, 7); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.5; g.stroke();
        g.strokeStyle = '#8fb6cc'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx - 21, cy - 2); g.lineTo(cx + 21, cy - 2); g.stroke();
        g.fillStyle = '#4a5578';
        g.fillRect(cx + 12, cy - 22, 5, 14);
        g.fillStyle = '#7ee0ff';
        g.font = 'bold 20px "Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('❄', cx - 4, cy + 13);
      } else if (key === 'fuse') {
        shadow(20, 7, 30);
        const fg2 = g.createLinearGradient(cx - 12, 0, cx + 12, 0);
        fg2.addColorStop(0, '#9fb0d8'); fg2.addColorStop(0.5, '#eef3ff'); fg2.addColorStop(1, '#7f8cb2');
        g.fillStyle = fg2;
        round(cx - 12, cy - 24, 24, 46, 7); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#4a5578';
        g.fillRect(cx - 14, cy - 30, 28, 9);
        g.fillRect(cx - 14, cy + 19, 28, 9);
        g.fillStyle = '#ffd166';
        g.shadowColor = '#ffd166'; g.shadowBlur = 12;
        g.beginPath();
        g.moveTo(cx + 3, cy - 16); g.lineTo(cx - 8, cy + 1); g.lineTo(cx - 1, cy + 1);
        g.lineTo(cx - 5, cy + 17); g.lineTo(cx + 9, cy - 3); g.lineTo(cx + 1, cy - 3);
        g.closePath(); g.fill();
        g.shadowBlur = 0;
      } else if (key === 'editor') {
        shadow(28, 8, 30);
        g.save(); g.translate(cx, cy + 2); g.rotate(-0.14);
        const eg = g.createLinearGradient(0, -24, 0, 24);
        eg.addColorStop(0, '#454f78'); eg.addColorStop(1, '#232942');
        g.fillStyle = eg;
        round(-32, -22, 64, 44, 5); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#eef3ff';
        for (let k = -2; k <= 2; k++) { round(k * 12 - 4, -19, 8, 7, 1.5); g.fill(); round(k * 12 - 4, 12, 8, 7, 1.5); g.fill(); }
        g.fillStyle = '#8fd8ff';
        g.fillRect(-26, -8, 20, 16);
        g.fillStyle = '#ffd166';
        g.fillRect(-2, -8, 20, 16);
        g.restore();
      } else if (key === 'coffee') {
        shadow(20, 7, 30);
        g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = 2.5; g.lineCap = 'round';
        for (const off of [-7, 5]) {
          g.beginPath();
          g.moveTo(cx + off, cy - 16);
          g.quadraticCurveTo(cx + off - 5, cy - 24, cx + off, cy - 32);
          g.stroke();
        }
        const cup = g.createLinearGradient(cx - 17, 0, cx + 17, 0);
        cup.addColorStop(0, '#f4f7ff'); cup.addColorStop(1, '#c3cde8');
        g.fillStyle = cup;
        g.beginPath();
        g.moveTo(cx - 17, cy - 12); g.lineTo(cx + 17, cy - 12);
        g.lineTo(cx + 13, cy + 22); g.lineTo(cx - 13, cy + 22);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#8a5a3b';
        g.beginPath(); g.ellipse(cx, cy - 12, 17, 5.5, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#f4f7ff'; g.lineWidth = 5;
        g.beginPath(); g.arc(cx + 19, cy + 2, 9, -1.2, 1.2); g.stroke();
        g.fillStyle = '#ff9cc2';
        g.fillRect(cx - 14, cy + 6, 28, 6);
      } else if (key === 'dash_boots') {
        shadow(28, 9, 30);
        g.strokeStyle = 'rgba(126,232,255,.75)'; g.lineWidth = 3; g.lineCap = 'round';
        for (let k = 0; k < 3; k++) {
          g.beginPath(); g.moveTo(cx - 34 + k * 4, cy - 6 + k * 9); g.lineTo(cx - 16 + k * 4, cy - 6 + k * 9); g.stroke();
        }
        const sh = g.createLinearGradient(0, cy - 20, 0, cy + 24);
        sh.addColorStop(0, '#7ee8c8'); sh.addColorStop(1, '#37b58f');
        g.fillStyle = sh;
        g.beginPath();
        g.moveTo(cx - 18, cy - 20);
        g.lineTo(cx + 6, cy - 20);
        g.quadraticCurveTo(cx + 12, cy - 4, cx + 28, cy + 8);
        g.lineTo(cx + 28, cy + 18);
        g.lineTo(cx - 20, cy + 18);
        g.quadraticCurveTo(cx - 26, cy + 4, cx - 18, cy - 20);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#f4f7ff';
        round(cx - 22, cy + 16, 52, 8, 4); g.fill();
        g.fillStyle = '#ffd166';
        g.beginPath(); g.moveTo(cx - 14, cy - 16); g.lineTo(cx + 2, cy - 6); g.lineTo(cx - 12, cy - 4); g.closePath(); g.fill();
      } else if (key === 'dash_nova') {
        shadow(26, 9, 30);
        for (let k = 0; k < 3; k++) {
          g.globalAlpha = 0.25 + k * 0.25;
          g.fillStyle = '#ffd166';
          g.beginPath(); g.ellipse(cx - 24 + k * 12, cy + 4 - k * 3, 12 - k * 2, 15 - k * 2, 0, 0, Math.PI * 2); g.fill();
        }
        g.globalAlpha = 1;
        const ng = g.createRadialGradient(cx + 10, cy - 4, 2, cx + 10, cy - 4, 24);
        ng.addColorStop(0, '#fff7dd'); ng.addColorStop(1, '#ffb84d');
        g.fillStyle = ng;
        g.beginPath(); g.ellipse(cx + 12, cy + 2, 14, 18, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.8; g.stroke();
        g.strokeStyle = '#ffe7a0'; g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.moveTo(cx + 34, cy - 18); g.lineTo(cx + 44, cy - 26); g.moveTo(cx + 32, cy - 4); g.lineTo(cx + 46, cy - 6); g.stroke();
      } else if (key === 'dash_phase') {
        shadow(26, 9, 30);
        const pg2 = g.createLinearGradient(cx - 24, cy - 28, cx + 20, cy + 26);
        pg2.addColorStop(0, 'rgba(216,196,255,.95)'); pg2.addColorStop(1, 'rgba(130,96,220,.85)');
        g.fillStyle = pg2;
        g.beginPath();
        g.moveTo(cx - 6, cy - 28);
        g.quadraticCurveTo(cx + 24, cy - 18, cx + 20, cy + 16);
        g.quadraticCurveTo(cx + 6, cy + 28, cx - 10, cy + 22);
        g.quadraticCurveTo(cx - 4, cy + 4, cx - 16, cy - 8);
        g.quadraticCurveTo(cx - 4, cy - 16, cx - 6, cy - 28);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.6; g.stroke();
        g.globalAlpha = 0.5; g.fillStyle = '#b39ddb';
        g.beginPath(); g.ellipse(cx - 24, cy + 6, 9, 14, -0.3, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(cx - 2, cy - 26, 7, 0, Math.PI * 2); g.fill();
      // ---------------- 一次性道具 / 补给 ----------------
      } else if (ch && ch.generic) {
        shadow(20, 7, 30);
        const cup = g.createLinearGradient(cx - 17, 0, cx + 17, 0);
        cup.addColorStop(0, '#ffd9e6'); cup.addColorStop(1, '#f7a8c4');
        g.fillStyle = cup;
        round(cx - 17, cy - 16, 34, 40, 6); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.8; g.stroke();
        g.fillStyle = '#ff9cc2';
        round(cx - 19, cy - 22, 38, 9, 4); g.fill();
        g.fillStyle = '#ffffff';
        g.fillRect(cx + 3, cy - 34, 4, 14);
        g.fillStyle = 'rgba(255,255,255,.6)';
        g.fillRect(cx - 11, cy - 8, 4, 24);
        g.fillStyle = '#8a5a3b';
        g.beginPath(); g.ellipse(cx, cy - 4, 13, 5, 0, 0, Math.PI * 2); g.fill();
      // ---------------- 合体卡：专属技能形象 ----------------
      } else if (FUSION_ICON_KEYS.indexOf(key) >= 0 && drawFusionIcon(g, key, cx, cy, color)) {
        // 已绘制专属合体图标
      // ---------------- 合体卡兜底：2.5D 立牌卡 chip ----------------
      } else {
        shadow(30, 10, 32);
        const w = 56, h = 66;
        g.fillStyle = shadeHex(color, 0.48);
        round(cx - w / 2, cy - h / 2 + 8, w, h, 11); g.fill();
        const top = g.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
        top.addColorStop(0, shadeHex(color, 1.4));
        top.addColorStop(1, shadeHex(color, 0.92));
        g.fillStyle = top;
        round(cx - w / 2, cy - h / 2, w, h, 11); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2.5; g.stroke();
        g.fillStyle = 'rgba(10,14,32,.3)';
        round(cx - w / 2 + 8, cy - h / 2 + 8, w - 16, h - 24, 7); g.fill();
        g.font = '900 32px "Microsoft YaHei",sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 5; g.strokeStyle = 'rgba(10,14,32,.65)';
        g.strokeText(ch.short || '?', cx, cy - 6);
        g.fillStyle = '#ffffff';
        g.fillText(ch.short || '?', cx, cy - 6);
        g.fillStyle = 'rgba(255,255,255,.9)';
        g.fillRect(cx - 14, cy + 20, 28, 4);
      }
    } catch (err) {
      if (typeof console !== 'undefined') console.error('survivor card icon', key, err);
    }
    g.restore();
  }
  function drawCardArtBackground(cv, path) {
    if (!cv || !path) return false;
    const img = survImage(path);
    if (!img || !img.complete || !img.naturalWidth || !img.naturalHeight) return false;
    const g = cv.getContext('2d');
    if (!g) return false;
    const scale = Math.max(cv.width / img.naturalWidth, cv.height / img.naturalHeight);
    const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(img, (cv.width - dw) / 2, (cv.height - dh) / 2, dw, dh);
    return true;
  }

  function showChoices() {
    if (!run || run.stage !== 'levelup') return;
    const dashBtn0 = $('sv-dash-btn'); if (dashBtn0) dashBtn0.hidden = true;
    const box = $('sv-choices'); if (!box) return;
    box.hidden = false;
    const choices = run.upgradeChoices || [];
    const tagOf = (ch) => {
      if (ch.generic) return '补给';
      if (ch.kind === 'weapon') return ch.ultimate ? '终极武装' : (ch.isNew ? '新武器' : '武器 Lv.' + ch.level);
      if (ch.kind === 'passive') return ch.isNew ? '设备支援' : (ch.ultimate ? '满级支援' : '支援 Lv.' + ch.level);
      return ch.ultimate ? '终极合体' : (ch.isNew ? '新合体' : 'Lv.' + ch.level);
    };
    const themeOf = (ch) => {
      if (ch.generic || ch.kind === 'passive') return 'support';
      if (ch.key === 'frost_nova' || ch.key === 'haruka') return 'ice';
      if (ch.key === 'flamestrike') return 'fire';
      if (ch.key === 'chain_lightning') return 'lightning';
      if (ch.key === 'slash' || ch.key === 'whirlwind') return 'physical';
      if (ch.key === 'orbit_sword' || ch.key === 'boomerang') return 'metal';
      if (ch.kind === 'fusion' && FUSIONS[ch.key]) return 'fusion-' + ch.key;
      return 'support';
    };
    const artOf = (ch) => CARD_ART[ch.key] || null;
    box.innerHTML = '<div class="sv-panel sv-choice-panel"><h3>升级！选择合体 / 武器 / 支援卡</h3><p>当前等级 ' + run.player.level + ' · 按 1 / 2 / 3 或点击选择</p><div class="sv-choice-list">' +
      choices.map((ch, i) => {
        const tag = tagOf(ch);
        return '<button type="button" class="sv-choice" data-ci="' + i + '" data-theme="' + esc(themeOf(ch)) + '" aria-keyshortcuts="' + (i + 1) + '" style="--c:' + ch.color + '">' +
          (artOf(ch) ? '<canvas class="sv-choice-artback" width="600" height="448" data-art="' + i + '" aria-hidden="true"></canvas>' : '') +
          '<span class="sv-choice-art"><canvas class="sv-choice-icon" width="92" height="92" data-icon="' + i + '" aria-hidden="true"></canvas></span>' +
          '<span class="sv-choice-body"><span class="sv-choice-title">' + (i + 1) + '. ' + esc(ch.title) + (ch.skill ? ' · ' + esc(ch.skill) : '') + '</span>' +
          '<span class="sv-choice-meta">' + esc(tag) + '</span>' +
          '<span class="sv-choice-desc">' + esc(ch.desc) + '</span></span>' +
          '<span class="sv-choice-tag" aria-hidden="true"><kbd>' + (i + 1) + '</kbd></span></button>';
      }).join('') + '</div></div>';
    box.querySelectorAll('canvas.sv-choice-artback').forEach((cv) => {
      const idx = Number(cv.getAttribute('data-art'));
      drawCardArtBackground(cv, artOf(choices[idx]));
    });
    // 逐张绘制 2.5D 卡面形象
    box.querySelectorAll('canvas.sv-choice-icon').forEach((cv) => {
      const idx = Number(cv.getAttribute('data-icon'));
      drawCardIcon(cv, choices[idx]);
    });
    box.querySelectorAll('.sv-choice').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.ci);
        try { btn.blur(); } catch (e) {}
        pickChoice(idx);
      });
    });
  }
  function pickChoice(idx) {
    if (!run || run.stage !== 'levelup') return;
    const res = chooseUpgrade(run, idx);
    if (!res.ok) return;
    if (run.stage === 'levelup') { showChoices(); updateHud(true); return; }
    const box = $('sv-choices'); if (box) box.hidden = true;
    keys = {}; inputVec = { x: 0, y: 0 };
    lastHud = ''; lastFusions = '';
    updateHud(true);
  }

  function showResult() {
    if (!run || run.stage !== 'result' || !run.result) return;
    if (resultShownFor === run.result) return;
    resultShownFor = run.result;
    const R = run.result;
    if (R.score > bestScore) {
      bestScore = R.score;
      try { localStorage.setItem('survivor_best', String(bestScore)); } catch (e) {}
      if (window.__gameModal && typeof window.__gameModal.refreshBest === 'function') {
        try { window.__gameModal.refreshBest(); } catch (e) {}
      }
    }
    updateHud(true);
    const box = $('sv-result'); if (!box) return;
    const dbEl = $('sv-dash-btn'); if (dbEl) dbEl.hidden = true;
    const cEl = $('sv-choices'); if (cEl) cEl.hidden = true;
    const itemsEl = $('sv-items'); if (itemsEl) { itemsEl.hidden = true; itemsEl.innerHTML = ''; }
    lastItems = '';
    box.hidden = false;
    const fusionText = R.upgrades.filter((u) => u.level > 0).map((u) => FUSIONS[u.key].partner + 'Lv.' + u.level).join(' ');
    const passiveText = (R.passives || []).map((p) => PASSIVES[p.key] ? PASSIVES[p.key].name + 'Lv.' + p.level : '').filter(Boolean).join(' ');
    const weaponText = (R.weapons || []).map((w) => WEAPONS[w.key] ? WEAPONS[w.key].name + 'Lv.' + w.level : '').filter(Boolean).join(' ');
    const R_plan = (run.plan || []).map((pp, i) => (i === run.node ? '▶' : '') + (BOSS_DEFS[pp.key] ? BOSS_DEFS[pp.key].name : '')).join(' → ');
    box.innerHTML = '<div class="sv-panel">' +
      '<h3>' + (R.victory ? '顺利下播！' : '豆沙倒下了……') + '</h3>' +
      '<p>' + (R.victory ? '10:00 内闯过 5 个节点，击败终场首领，豆沙和同事们成功收工！' : '别灰心，下次升级记得多和同事合体。') + '</p>' +
      '<div class="sv-title-fusions">路线：' + esc(R_plan) + '</div>' +
      '<div class="sv-stats-grid">' +
      '<div class="sv-stat"><span>存活时间</span><b>' + fmtTime(R.time) + '</b></div>' +
      '<div class="sv-stat"><span>击杀</span><b>' + R.kills + '</b></div>' +
      '<div class="sv-stat"><span>等级</span><b>Lv.' + R.level + '</b></div>' +
      '<div class="sv-stat"><span>本局得分</span><b>' + R.score.toLocaleString('zh-CN') + '</b></div>' +
      '</div>' +
      '<p style="margin-top:6px">难度：<b style="color:#ffd166">' + esc(R.diffName || '标准') + '</b> · 合体：' + esc(fusionText || '豆沙本尊') +
      (passiveText ? ' · 支援：' + esc(passiveText) : '') + (weaponText ? ' · 武器：' + esc(weaponText) : '') + '</p>' +
      '<div class="sv-actions">' +
      '<button type="button" class="sv-btn" id="sv-submit-btn">提交上榜</button>' +
      '<button type="button" class="sv-btn secondary" id="sv-restart-btn">再来一局</button>' +
      '</div>' +
      '</div>';
    const btn = $('sv-restart-btn');
    if (btn) btn.addEventListener('click', () => { try { btn.blur(); } catch (e) {} startRun(); });
    const submitBtn = $('sv-submit-btn');
    if (submitBtn) submitBtn.addEventListener('click', () => { try { submitBtn.blur(); } catch (e) {} openSubmitScore(); });
    resultShownFor = run.result;
  }

  function openSubmitScore() {
    if (!run || !run.result) return;
    const R = run.result;
    const LB = window.LidoushaLeaderboard;
    if (!LB || typeof LB.showResult !== 'function') return;
    const stats = [
      { label: '最终得分', value: R.score },
      { label: '难度', value: R.diffName || '标准' },
      { label: '存活时间', value: fmtTime(R.time) },
      { label: '击败首领', value: (R.bossKills || 0) + ' / ' + (run.plan ? run.plan.length : 5) },
      { label: '等级 / 击杀', value: 'Lv.' + R.level + ' · ' + R.kills },
    ];
    try {
      LB.showResult({
        game: 'survivor',
        icon: '🎋',
        heading: R.victory ? '顺利下播！' : '豆沙倒下了……',
        badge: R.victory ? '通关' : '止步 ' + fmtTime(R.time),
        score: R.score,
        stats: stats,
        restartText: '再来一局',
        extra: {
          label: (R.diffName || '标准') + ' · ' + (R.victory ? '通关' : '存活'),
          timeMs: Math.round(R.time * 1000),
          victory: R.victory ? 1 : 0,
          diff: R.difficulty || 'normal',
          level: R.level,
          kills: R.kills,
        },
        onRestart: function () { startRun(); },
      });
    } catch (e) {
      if (typeof console !== 'undefined') console.error('survivor showResult', e);
    }
  }

  // ---------- 绘制 ----------
  let ctx = null;
  let canvas = null;
  const COLORS = { bg1: '#0b1126', bg2: '#131d3c', grid: 'rgba(130,160,255,.08)' };
  // 全屏自适应：按舞台容器尺寸设置画布像素与逻辑视野（等比缩放，宽屏多看两侧，竖屏多看上下）
  function resizeCanvas() {
    if (!canvas) return;
    const stage = canvas.parentElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.max(1, Math.round(rect.width * dpr));
    const bh = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    const aspect = rect.width / rect.height;
    let h = 600, w = h * aspect;
    if (w < 720) { w = 720; h = w / aspect; } // 竖屏手机：保证横向视野，纵向多看
    viewW = w; viewH = h;
    if (run) { run.viewW = w; run.viewH = h; }
  }
  function draw() {
    if (!canvas) return;
    if (!ctx) ctx = canvas.getContext('2d');
    const g = ctx;
    const W = viewW, H = viewH;
    // 按容器像素缩放（高分屏 dpr + 全屏自适应视野）
    g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    // 背景（不随屏幕震动位移）
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, COLORS.bg1); grad.addColorStop(1, COLORS.bg2);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    if (!run) {
      drawTitleScene(g, W, H);
      return;
    }
    const p = run.player;
    const themeIdx = themeIndexNow(run);
    // 镜头限制在封闭竞技场内（靠边时能看到四周墙壁）
    const camX = ARENA_W <= W ? (ARENA_W - W) / 2 : clamp(p.x - W / 2, 0, ARENA_W - W);
    const camY = ARENA_H <= H ? (ARENA_H - H) / 2 : clamp(p.y - H / 2, 0, ARENA_H - H);
    const sx = (x) => x - camX, sy = (y) => y - camY;
    g.save();
    // 受击屏幕震动（只震世界层，HUD 保持稳定）
    if (run.shake > 0) g.translate(Math.sin(run.time * 83.1) * run.shake * 0.5, Math.sin(run.time * 117.7 + 1.3) * run.shake * 0.5);
    // 记录豆沙轨迹，供合体同事排队跟随
    followTrail.unshift({ x: p.x, y: p.y, t: run.time });
    if (followTrail.length > 240) followTrail.length = 240;
    // 节点主题地面（离屏预渲染图案，随镜头平移）+ 节点氛围 + 暗角
    drawFloor(g, W, H, camX, camY, themeIdx, run.time);
    // 竞技场边界墙（封闭场地）
    drawArena(g, sx, sy, W, H, themeIdx);
    // Theme dressing lives on a cached world layer beneath live actors, warnings and projectiles.
    drawSceneDecor(g, camX, camY, themeIdx);
    // 考场区域 / 烈焰风暴火池（2.5D 火焰）
    for (let i = 0; i < run.zones.length; i++) {
      const z = run.zones[i];
      const zx = sx(z.x), zy = sy(z.y);
      if (zx + z.r < -80 || zx - z.r > W + 80 || zy + z.r < -80 || zy - z.r > H + 80) continue;
      if (z.burn) {
        const ignitionAge = Math.max(0, run.time - (z.visualStartAt == null ? run.time : z.visualStartAt));
        if (ignitionAge < 0.22) {
          // 现有 0.22s 伤害预备计时复用作贴地预警，不延迟或修改伤害结算。
          const warn = easeOutCubic(ignitionAge / 0.22);
          g.save(); g.globalAlpha = 0.22 + 0.28 * Math.sin(warn * Math.PI);
          g.fillStyle = 'rgba(255,111,72,.25)';
          g.beginPath(); g.ellipse(zx, zy, z.r * (0.72 + warn * 0.28), z.r * (0.72 + warn * 0.28) * 0.42, 0, 0, Math.PI * 2); g.fill();
          drawSurvStrip(g, SURV_VFX_STRIPS.fireSigil, ignitionAge, .22, zx - z.r * .46, zy - z.r * .29, z.r * .92, z.r * .58, .22);
          g.globalAlpha = 0.8; g.strokeStyle = '#ffc08a'; g.lineWidth = 2;
          g.setLineDash([6, 5]); g.lineDashOffset = -run.time * 24;
          g.beginPath(); g.ellipse(zx, zy, z.r * (0.72 + warn * 0.28), z.r * (0.72 + warn * 0.28) * 0.42, 0, 0, Math.PI * 2); g.stroke();
          g.setLineDash([]);
          g.strokeStyle = '#ffbd84'; g.lineWidth = 1.4; g.globalAlpha = (0.45 + 0.35 * Math.abs(Math.sin(run.time * 17))) * 0.8;
          for (let k = 0; k < 5; k++) {
            const a = k * Math.PI * .4 + run.time * .18;
            const rx = Math.cos(a) * z.r * .5, ry = Math.sin(a) * z.r * .21;
            g.beginPath(); g.moveTo(zx + rx, zy + ry);
            g.lineTo(zx + rx + Math.cos(a + .28) * 5, zy + ry + Math.sin(a + .28) * 2);
            g.lineTo(zx + rx + Math.cos(a - .18) * 9, zy + ry + Math.sin(a - .18) * 4); g.stroke();
          }
          for (let k = 0; k < 5; k++) {
            const a = k * 1.256 + run.time * 3;
            const sp = (ignitionAge * 2.4 + k * 0.16) % 1;
            const sxp = zx + Math.cos(a) * z.r * 0.45;
            const syp = zy + Math.sin(a) * z.r * 0.2 - sp * 20;
            g.globalAlpha = (1 - sp) * 0.7; g.fillStyle = '#ffd98a';
            g.beginPath(); g.arc(sxp, syp, 1.5 + warn, 0, Math.PI * 2); g.fill();
          }
          g.restore();
          continue;
        }
        // 2.5D 火池：焦土底 + 沿圈跳动的火舌 + 中心火焰 + 飞散火星
        g.save();
        const ph = run.time * 6 + i * 2.1;
        const life = z.maxDur ? clamp(z.dur / z.maxDur, 0, 1) : 1;
        // 焦痕 → 双层火圈 → 舌焰/核心 → 余烬；每层形状不同，保持火池边界可辨。
        g.globalAlpha = 0.76 * (0.72 + 0.28 * life);
        const grd = g.createRadialGradient(zx, zy, 3, zx, zy, z.r);
        grd.addColorStop(0, 'rgba(79,20,23,.82)');
        grd.addColorStop(0.48, 'rgba(97,29,25,.72)');
        grd.addColorStop(0.78, 'rgba(190,55,34,.48)');
        grd.addColorStop(1, 'rgba(82,20,24,.12)');
        g.fillStyle = grd;
        g.beginPath(); g.ellipse(zx, zy, z.r, z.r * 0.42, 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = .52 * (0.55 + .45 * life); g.strokeStyle = '#8f2d2b'; g.lineWidth = 7;
        g.beginPath(); g.ellipse(zx, zy, z.r * .9, z.r * .38, 0, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = .74 * (0.5 + .5 * life); g.strokeStyle = '#ff8b42'; g.lineWidth = 3.5;
        g.beginPath(); g.ellipse(zx, zy, z.r * .72, z.r * .3, 0, .1, Math.PI * 1.9); g.stroke();
        g.globalAlpha = 1;
        // 火舌
        const tongues = Math.max(7, Math.round(z.r / 8));
        for (let k = 0; k < tongues; k++) {
          const a = (k / tongues) * Math.PI * 2;
          const wob = Math.sin(ph * 1.7 + k * 2.1);
          const fx = zx + Math.cos(a) * z.r * 0.8;
          const fy = zy + Math.sin(a) * z.r * 0.8 * 0.72;
          const fh = (16 + 10 * wob + 6 * Math.sin(ph * 2.3 + k)) * (0.6 + 0.4 * life);
          const fw = 7 + 2.5 * wob;
          const fg = g.createLinearGradient(0, fy, 0, fy - fh);
          fg.addColorStop(0, 'rgba(255,244,190,.95)');
          fg.addColorStop(0.32, 'rgba(255,173,66,.94)');
          fg.addColorStop(0.72, 'rgba(235,76,37,.78)');
          fg.addColorStop(1, 'rgba(120,27,24,0)');
          g.fillStyle = fg;
          g.beginPath();
          g.moveTo(fx - fw, fy);
          g.quadraticCurveTo(fx - fw * 0.4, fy - fh * 0.55, fx, fy - fh);
          g.quadraticCurveTo(fx + fw * 0.4, fy - fh * 0.55, fx + fw, fy);
          g.closePath(); g.fill();
          // 内芯火星与外层窄火舌错相，固定数量且仅由时间和 zone 索引驱动。
          const iw = fw * .34, ih = fh * .62;
          g.globalAlpha = .52 + .26 * Math.sin(ph * 2 + k);
          g.fillStyle = '#fff0b0'; g.beginPath();
          g.moveTo(fx - iw, fy); g.quadraticCurveTo(fx - iw * .4, fy - ih * .55, fx, fy - ih);
          g.quadraticCurveTo(fx + iw * .4, fy - ih * .55, fx + iw, fy); g.closePath(); g.fill();
          g.globalAlpha = 1;
        }
        // 中心主火舌
        {
          const fh = (44 + 12 * Math.sin(ph * 2.1)) * (0.6 + 0.4 * life);
          const fg = g.createLinearGradient(0, zy, 0, zy - fh);
          fg.addColorStop(0, 'rgba(255,255,229,.98)');
          fg.addColorStop(0.28, 'rgba(255,211,113,.96)');
          fg.addColorStop(0.65, 'rgba(250,109,48,.84)');
          fg.addColorStop(1, 'rgba(190,45,33,0)');
          g.fillStyle = fg;
          g.beginPath();
          g.moveTo(zx - 15, zy + 4);
          g.quadraticCurveTo(zx - 8, zy - fh * 0.5, zx + 1, zy - fh);
          g.quadraticCurveTo(zx + 9, zy - fh * 0.5, zx + 15, zy + 4);
          g.closePath(); g.fill();
        }
        const flameDur = z.maxDur || 1, flameAge = clamp(flameDur - z.dur, 0, flameDur);
        drawSurvStrip(g, SURV_VFX_STRIPS.fireball, flameAge, flameDur, zx - z.r * .42, zy - z.r * .58, z.r * .84, z.r * .72, .24);
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI * .5 + ph * .08;
          const ex = zx + Math.cos(a) * z.r * .56, ey = zy + Math.sin(a) * z.r * .22;
          drawSurvParticle(g, SURV_VFX.flameSheet, Math.floor(ph * 1.7 + k * 11), ex - 7, ey - 11, 14, 14, .28 * life);
        }
        // 飞散火星
        for (let k = 0; k < 8; k++) {
          const sp = ((ph * 0.42 + k * 0.137) % 1);
          const ex = zx + Math.sin(ph * 0.9 + k * 2.4) * z.r * 0.55;
          const ey = zy - sp * (38 + (k % 3) * 9) + Math.cos(ph * 1.3 + k) * 3;
          g.globalAlpha = (1 - sp) * 0.9;
          g.fillStyle = k % 3 === 0 ? '#fff1b1' : '#ffb34d';
          g.beginPath(); g.ellipse(ex, ey, Math.max(.7, 1.9 - sp * 1.2), Math.max(1, 2.7 - sp), .2, 0, Math.PI * 2); g.fill();
          g.globalAlpha *= .35; g.strokeStyle = '#ffd27b'; g.lineWidth = 1;
          g.beginPath(); g.moveTo(ex, ey + 3); g.lineTo(ex - Math.sin(ph + k) * 2, ey + 7); g.stroke();
        }
        g.globalAlpha = .18; g.fillStyle = '#ffbe6b';
        g.beginPath(); g.ellipse(zx, zy - 8, z.r * .27, 10, 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 0.9; g.strokeStyle = 'rgba(255,196,128,.85)'; g.lineWidth = 2;
        g.beginPath(); g.ellipse(zx, zy, z.r, z.r * 0.42, 0, 0, Math.PI * 2); g.stroke();
        g.restore();
        continue;
      }
      if (z.kind === 'exam') {
        // 2.5D 期末考场：粉色考场胶带 + 考卷纸 + 收卷倒计时
        g.save();
        const prog = clamp((z.life - z.timer) / 0.55, 0, 1);
        // 考场地面（椭圆透视）
        g.globalAlpha = 0.55;
        g.fillStyle = 'rgba(240,98,146,.3)';
        g.beginPath(); g.ellipse(zx, zy, z.r, z.r * 0.66, 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 0.95;
        g.strokeStyle = z.color; g.lineWidth = 3;
        g.beginPath(); g.ellipse(zx, zy, z.r, z.r * 0.66, 0, 0, Math.PI * 2); g.stroke();
        // 四角考场标记
        g.lineWidth = 2.4; g.strokeStyle = '#ffffff';
        for (let k = 0; k < 4; k++) {
          const a = 0.785 + k * Math.PI / 2;
          const cxk = zx + Math.cos(a) * z.r * 0.92, cyk = zy + Math.sin(a) * z.r * 0.6;
          g.beginPath();
          g.moveTo(cxk - Math.cos(a) * 7, cyk - Math.sin(a) * 5);
          g.lineTo(cxk, cyk);
          g.lineTo(cxk - Math.sin(a) * 7, cyk + Math.cos(a) * 5);
          g.stroke();
        }
        // 中央考卷（微透视纸张）
        const pw = Math.min(46, z.r * 0.8), ph = pw * 0.72;
        const lift = 4 + (1 - prog) * 8;
        g.globalAlpha = 0.96;
        g.fillStyle = 'rgba(4,8,22,.3)';
        g.beginPath(); g.ellipse(zx, zy + 5, pw * 0.6, ph * 0.3, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fffdf5';
        g.beginPath();
        g.moveTo(zx - pw / 2, zy - lift - ph / 2);
        g.lineTo(zx + pw / 2, zy - lift - ph / 2);
        g.lineTo(zx + pw / 2, zy - lift + ph / 2);
        g.lineTo(zx - pw / 2, zy - lift + ph / 2);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(240,98,146,.8)'; g.lineWidth = 1.4; g.stroke();
        // 卷面横线 + 红笔批改
        g.strokeStyle = 'rgba(90,120,180,.55)'; g.lineWidth = 1;
        for (let k = 0; k < 3; k++) {
          g.beginPath();
          g.moveTo(zx - pw * 0.34, zy - lift - ph * 0.22 + k * ph * 0.24);
          g.lineTo(zx + pw * (k === 2 ? 0.1 : 0.34), zy - lift - ph * 0.22 + k * ph * 0.24);
          g.stroke();
        }
        g.strokeStyle = '#ff4d6d'; g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(zx - pw * 0.3, zy - lift + ph * 0.26);
        g.lineTo(zx - pw * 0.16, zy - lift + ph * 0.38);
        g.lineTo(zx + pw * 0.06, zy - lift + ph * 0.14);
        g.stroke();
        // 收卷倒计时：外圈进度环
        g.globalAlpha = 0.9;
        g.strokeStyle = '#ffffff'; g.lineWidth = 2.5;
        g.beginPath(); g.ellipse(zx, zy, z.r * 0.99, z.r * 0.65, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - prog)); g.stroke();
        g.restore();
        continue;
      }
      g.save();
      g.globalAlpha = 0.18; g.fillStyle = z.color;
      g.beginPath(); g.ellipse(zx, zy, z.r, z.r * 0.42, 0, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.9; g.strokeStyle = z.color; g.lineWidth = 2;
      g.beginPath(); g.ellipse(zx, zy, z.r, z.r * 0.42, 0, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
    // 竹笋 / 奶茶（2.5D 贴地小物）
    for (let i = 0; i < run.pickups.length; i++) {
      const gemp = run.pickups[i];
      const x = sx(gemp.x), y = sy(gemp.y);
      const big = gemp.value >= 15;
      const bob = Math.sin(run.time * 5 + i * 1.3) * 2;
      g.save();
      g.fillStyle = 'rgba(4,8,22,.35)';
      g.beginPath(); g.ellipse(x, y + 6, big ? 9 : 6, big ? 3.4 : 2.4, 0, 0, Math.PI * 2); g.fill();
      if (gemp.type === 'heal') {
        // 奶茶杯：杯身 + 盖 + 吸管
        const cw = big ? 11 : 9, ch = big ? 15 : 12;
        g.fillStyle = '#ffd9e6';
        if (g.roundRect) { g.beginPath(); g.roundRect(x - cw / 2, y - ch + bob, cw, ch, 3); g.fill(); }
        else g.fillRect(x - cw / 2, y - ch + bob, cw, ch);
        g.fillStyle = '#ff9cc2';
        g.fillRect(x - cw / 2, y - ch + bob, cw, 4);
        g.fillStyle = '#ffffff';
        g.fillRect(x + 1, y - ch - 4 + bob, 2.5, 7);
        g.globalAlpha = 0.4; g.fillStyle = '#ffffff';
        g.fillRect(x - cw / 2 + 2, y - ch + 5 + bob, 2.5, ch - 8);
      } else {
        // 竹笋：锥形笋身 + 高光 + 叶尖
        const hh = big ? 15 : 10, ww = big ? 9 : 6.5;
        const grd = g.createLinearGradient(x - ww, y, x + ww, y - hh);
        grd.addColorStop(0, '#7ed957'); grd.addColorStop(1, '#d7ff9e');
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(x, y - hh + bob);
        g.quadraticCurveTo(x + ww, y - hh * 0.35 + bob, x + ww * 0.7, y + bob);
        g.lineTo(x - ww * 0.7, y + bob);
        g.quadraticCurveTo(x - ww, y - hh * 0.35 + bob, x, y - hh + bob);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1; g.stroke();
        g.globalAlpha = 0.7; g.fillStyle = '#3f8f2f';
        g.beginPath(); g.moveTo(x, y - hh + bob); g.lineTo(x + 2.5, y - hh * 0.45 + bob); g.lineTo(x - 1, y - hh * 0.5 + bob); g.closePath(); g.fill();
      }
      g.restore();
    }
    // 一次性道具掉落：2.5D 贴地徽章（阴影 + 侧壁 + 顶面 + 图标）
    for (let i = 0; i < run.itemDrops.length; i++) {
      const d = run.itemDrops[i];
      const def = ITEM_DEFS[d.key];
      const x = sx(d.x), y = sy(d.y);
      const pulse = 1 + Math.sin(run.time * 6 + i) * 0.1;
      const R = 13 * pulse;
      g.save();
      // 落地光晕
      g.globalAlpha = 0.2 + 0.1 * Math.sin(run.time * 5 + i);
      g.fillStyle = def.color;
      g.beginPath(); g.ellipse(x, y + 3, R * 1.9, R * 0.9, 0, 0, Math.PI * 2); g.fill();
      // 阴影
      g.globalAlpha = 0.4; g.fillStyle = 'rgba(4,8,22,.5)';
      g.beginPath(); g.ellipse(x, y + R * 0.7, R * 1.0, R * 0.4, 0, 0, Math.PI * 2); g.fill();
      // 侧壁（挤出厚度）
      g.globalAlpha = 1;
      const side = g.createLinearGradient(0, y, 0, y + R * 0.9);
      side.addColorStop(0, shadeHex(def.color, 0.7)); side.addColorStop(1, shadeHex(def.color, 0.35));
      g.fillStyle = side;
      g.beginPath(); g.ellipse(x, y + R * 0.3, R, R * 0.9, 0, 0, Math.PI); g.fill();
      g.fillRect(x - R, y, R * 2, R * 0.3);
      // 顶面
      const top = g.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.1, x, y, R * 1.2);
      top.addColorStop(0, shadeHex(def.color, 1.5)); top.addColorStop(1, shadeHex(def.color, 0.95));
      g.fillStyle = top;
      g.beginPath(); g.ellipse(x, y, R, R * 0.9, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.stroke();
      // 图标
      g.font = Math.round(R * 1.25) + 'px "Apple Color Emoji","Segoe UI Emoji",sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(def.icon, x, y + 1);
      g.restore();
    }
    // 光圈 / 冲刺 / 声波 / 脉冲
    let deathFxDrawn = 0;
    for (let i = 0; i < run.effects.length; i++) {
      const fx = run.effects[i];
      if (fx.type === 'pulse') {
        const prog = clamp(fx.t / fx.dur, 0, 1);
        const rad = fx.maxR * (0.35 + 0.65 * prog);
        g.save();
        if (fx.color === FUSIONS.haruka.color) {
          g.globalAlpha = (1 - prog) * .16; g.fillStyle = '#baf1ff';
          g.beginPath(); g.ellipse(sx(fx.x), sy(fx.y), rad * .82, rad * .82 * .42, 0, 0, Math.PI * 2); g.fill();
          g.globalAlpha = (1 - prog) * .78; g.strokeStyle = '#dffaff'; g.lineWidth = 2.4 * (1 - prog) + .8;
          g.beginPath();
          for (let k = 0; k <= 20; k++) {
            const a = k * Math.PI * 2 / 20;
            const jag = k % 2 ? .92 : 1.03;
            const px = sx(fx.x) + Math.cos(a) * rad * jag;
            const py = sy(fx.y) + Math.sin(a) * rad * jag * .42;
            if (!k) g.moveTo(px,py); else g.lineTo(px,py);
          }
          g.stroke();
          g.globalAlpha = (1 - prog) * .85; g.fillStyle = '#effcff';
          for (let k = 0; k < 7; k++) {
            const a = k * Math.PI * 2 / 7 + .18;
            const px = sx(fx.x) + Math.cos(a) * rad * .78;
            const py = sy(fx.y) + Math.sin(a) * rad * .78 * .42;
            g.beginPath(); g.moveTo(px,py - 5); g.lineTo(px + 2.5,py); g.lineTo(px,py + 5); g.lineTo(px - 2.5,py); g.closePath(); g.fill();
          }
        } else {
          g.globalAlpha = 1 - prog; g.strokeStyle = fx.color || '#fff'; g.lineWidth = 4 * (1 - prog) + 1;
          g.beginPath(); g.ellipse(sx(fx.x), sy(fx.y), rad, rad * 0.42, 0, 0, Math.PI * 2); g.stroke();
        }
        g.restore();
      } else if (fx.type === 'dash') {
        const prog = clamp(fx.t / fx.dur, 0, 1);
        g.save(); g.globalAlpha = 0.75 * (1 - prog); g.strokeStyle = fx.color; g.lineWidth = fx.w * (1 - prog * 0.6); g.lineCap = 'round';
        g.beginPath(); g.moveTo(sx(fx.x1), sy(fx.y1)); g.lineTo(sx(fx.x2), sy(fx.y2)); g.stroke(); g.restore();
      } else if (fx.type === 'death') {
        if (deathFxDrawn++ >= 32) continue;
        const x = sx(fx.x), y = sy(fx.y), prog = clamp(fx.t / fx.dur, 0, 1);
        if (x + fx.r * 3 < 0 || x - fx.r * 3 > W || y + fx.r * 3 < 0 || y - fx.r * 3 > H) continue;
        const fade = 1 - prog, pop = easeOutCubic(Math.min(1, prog * 2.4));
        g.save();
        drawSurvStrip(g, SURV_VFX_STRIPS.impactStrip, fx.t, fx.dur, x - fx.r * 1.15, y - fx.r * 1.15, fx.r * 2.3, fx.r * 2.3, fx.boss ? .28 : .18);
        g.globalAlpha = fade * (fx.boss ? .48 : .3); g.strokeStyle = fx.color; g.lineWidth = fx.boss ? 5 : 2.5;
        g.beginPath(); g.ellipse(x, y + fx.r * .46, fx.r * (.3 + pop * 1.25), fx.r * (.3 + pop * 1.25) * .42, 0, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = fade * (fx.boss ? .92 : .78); g.strokeStyle = '#fff4d8'; g.lineWidth = fx.boss ? 2.3 : 1.4; g.lineCap = 'round';
        const bits = fx.boss ? 9 : 5;
        for (let k = 0; k < bits; k++) {
          const a = ((fx.seed || 1) * .31 + k * Math.PI * 2 / bits);
          const dist = fx.r * (.24 + pop * (.62 + (k % 3) * .11));
          const px = x + Math.cos(a) * dist, py = y + Math.sin(a) * dist * .54 - pop * (4 + (k % 2) * 4);
          g.beginPath(); g.moveTo(px - Math.cos(a) * 2, py - Math.sin(a) * 1.2);
          g.lineTo(px + Math.cos(a) * (3 + fade * 4), py + Math.sin(a) * (2 + fade * 2)); g.stroke();
          g.fillStyle = fx.color; g.globalAlpha = fade * .56;
          g.beginPath(); g.arc(px, py, Math.max(.8, fx.r * (fx.boss ? .055 : .045) * fade), 0, Math.PI * 2); g.fill();
          g.globalAlpha = fade * (fx.boss ? .92 : .78); g.strokeStyle = '#fff4d8';
        }
        if (fx.boss) {
          g.globalAlpha = fade * .62; g.strokeStyle = '#fff7de'; g.lineWidth = 2;
          for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + .3; g.beginPath(); g.moveTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3); g.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13); g.stroke(); }
        }
        g.restore();
      } else if (fx.type === 'zap') {
        // 锯齿闪电：分段随机折线 + 三层描边 + 分叉小枝（按 seed 逐帧稳定）
        const zapAge = fx.t - (fx.visualDelay || 0);
        if (zapAge < 0) continue;
        const prog = clamp(zapAge / (fx.visualDur || fx.dur), 0, 1);
        const ax = sx(fx.x), ay = sy(fx.y), bx = sx(fx.x2), by = sy(fx.y2);
        const ddx = bx - ax, ddy = by - ay;
        const len = Math.hypot(ddx, ddy) || 1;
        const nx = -ddy / len, ny = ddx / len;
        const segs = Math.max(4, Math.min(14, Math.round(len / 26)));
        let rnd = (((fx.seed || 1) * 9301 + 49297) % 233280 + 233280) % 233280;
        const rand01 = () => { rnd = (rnd * 9301 + 49297) % 233280; return rnd / 233280; };
        const pts = [];
        for (let s = 0; s <= segs; s++) {
          const tt = s / segs;
          const off = (s === 0 || s === segs) ? 0 : (rand01() - 0.5) * 30 * Math.sin(Math.PI * tt);
          pts.push([ax + ddx * tt + nx * off, ay + ddy * tt + ny * off]);
        }
        const strokePath = () => {
          g.beginPath();
          g.moveTo(pts[0][0], pts[0][1]);
          for (let s = 1; s < pts.length; s++) g.lineTo(pts[s][0], pts[s][1]);
          g.stroke();
        };
        g.save();
        g.lineJoin = 'round'; g.lineCap = 'round';
        g.globalAlpha = (1 - prog) * 0.55;
        g.strokeStyle = 'rgba(126,232,255,.75)'; g.lineWidth = fx.w * 3.4; strokePath();
        g.globalAlpha = 1 - prog;
        g.strokeStyle = fx.color; g.lineWidth = fx.w + 1.4; strokePath();
         g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(2, fx.w * 0.48); strokePath();
        // 分叉小枝
        g.globalAlpha = (1 - prog) * 0.85;
        g.strokeStyle = fx.color; g.lineWidth = Math.max(1.4, fx.w * 0.5);
        for (let s = 1; s < pts.length - 1; s++) {
          if (rand01() > 0.6) {
            const p0 = pts[s];
            const ba = Math.atan2(by - p0[1], bx - p0[0]) + (rand01() - 0.5) * 1.7;
            const bl = 12 + rand01() * 16;
            g.beginPath();
            g.moveTo(p0[0], p0[1]);
            g.lineTo(p0[0] + Math.cos(ba) * bl, p0[1] + Math.sin(ba) * bl);
            g.stroke();
          }
        }
        // 小型落点电火花与起点电弧，数目固定且几何由 seed 决定。
        g.globalAlpha = (1 - prog) * .78; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.lineCap = 'round';
        for (let k = 0; k < 5; k++) {
          const a = (fx.seed % 97) * .11 + k * Math.PI * .4;
          const bl = 4 + rand01() * 7;
          g.beginPath(); g.moveTo(bx + Math.cos(a) * 2, by + Math.sin(a) * 2);
          g.lineTo(bx + Math.cos(a) * bl, by + Math.sin(a) * bl); g.stroke();
        }
        drawSurvStrip(g, SURV_VFX_STRIPS.lightningBall, zapAge, fx.visualDur || fx.dur, bx - 12, by - 12, 24, 24, .48 * (1 - prog));
        g.globalAlpha = (1 - prog) * .5; g.strokeStyle = fx.color; g.lineWidth = 1.4;
        g.beginPath(); g.arc(ax, ay, 4 + prog * 4, -.7, .7); g.stroke();
        g.restore();
      }
    }
    for (let i = 0; i < run.rings.length; i++) {
      const r = run.rings[i];
      g.save();
      if (r.chillF > 0) {
        // 2.5D 冰环：锯齿冰晶环 + 内外霜光
        const rx = r.r, ry = r.r * 0.42;
        const iceFill = g.createRadialGradient(sx(r.x), sy(r.y), Math.max(2, rx * .16), sx(r.x), sy(r.y), Math.max(4, rx));
        iceFill.addColorStop(0, 'rgba(217,249,255,.13)');
        iceFill.addColorStop(.72, 'rgba(118,210,246,.08)');
        iceFill.addColorStop(1, 'rgba(92,184,227,0)');
        g.fillStyle = iceFill; g.beginPath(); g.ellipse(sx(r.x), sy(r.y), rx, ry, 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = .3; g.strokeStyle = '#dffaff'; g.lineWidth = 1.4;
        g.beginPath(); g.ellipse(sx(r.x), sy(r.y), rx * .72, ry * .72, 0, .18, Math.PI * 1.72); g.stroke();
        const segs = 30;
        const path = () => {
          g.beginPath();
          for (let s = 0; s <= segs; s++) {
            const a = (s / segs) * Math.PI * 2;
            const jag = (s % 2 === 0 ? 1 : 0.87) * (1 + 0.04 * Math.sin(s * 3 + run.time * 12));
            const px = sx(r.x) + Math.cos(a) * r.r * jag;
            const py = sy(r.y) + Math.sin(a) * r.r * jag * 0.42;
            if (s === 0) g.moveTo(px, py); else g.lineTo(px, py);
          }
          g.closePath();
        };
        g.globalAlpha = 0.5; g.strokeStyle = '#7fd8ff'; g.lineWidth = 11; path(); g.stroke();
        g.globalAlpha = 0.95; g.strokeStyle = '#d9f7ff'; g.lineWidth = 5; path(); g.stroke();
        g.globalAlpha = 0.9; g.strokeStyle = '#ffffff'; g.lineWidth = 1.6; path(); g.stroke();
        // 外缘冰晶棱与反向霜迹，使用固定角度，不新增粒子状态。
        g.fillStyle = '#eafcff';
        for (let s = 0; s < 8; s++) {
          const a = (s / 8) * Math.PI * 2 + run.time * 0.3;
          const px = sx(r.x) + Math.cos(a) * r.r, py = sy(r.y) + Math.sin(a) * r.r * 0.42;
          const nx = Math.cos(a), ny = Math.sin(a);
          g.globalAlpha = .45; g.strokeStyle = '#9fe8ff'; g.lineWidth = 1.4;
          g.beginPath(); g.moveTo(px - nx * 9 + ny * 3, py - ny * 4 - nx * 3); g.lineTo(px - nx * 2, py - ny * 1); g.stroke();
          g.globalAlpha = .9; g.fillStyle = s % 2 ? '#eafcff' : '#b9f1ff';
          g.beginPath();
          g.moveTo(px + nx * 9, py + ny * 9);
          g.lineTo(px - ny * 5 - nx * 4, py + nx * 5 - ny * 2);
          g.lineTo(px + ny * 5 - nx * 4, py - nx * 5 - ny * 2);
          g.closePath(); g.fill();
        }
        for (let s = 0; s < 6; s++) {
          const a = s * Math.PI / 3 + run.time * .24;
          const px = sx(r.x) + Math.cos(a) * r.r * .88, py = sy(r.y) + Math.sin(a) * r.r * .88 * .42;
          drawSurvParticle(g, SURV_VFX.iceParticles, Math.floor(run.time * 7 + s * 9), px - 8, py - 8, 16, 16, .28);
        }
        g.globalAlpha = 1;
      } else {
        g.strokeStyle = r.color; g.globalAlpha = 0.78; g.lineWidth = 7;
        g.beginPath(); g.ellipse(sx(r.x), sy(r.y), r.r, r.r * 0.42, 0, 0, Math.PI * 2); g.stroke();
      }
      g.restore();
    }
    // 社恐低气压光环（地面层）
    if (run.aura && run.aura.r > 0) {
      g.save();
      const pressure = .5 + .5 * Math.sin(run.time * 2.8);
      g.globalAlpha = .7 + pressure * .3;
      g.beginPath(); g.ellipse(sx(p.x), sy(p.y), run.aura.r, run.aura.r * 0.42, 0, 0, Math.PI * 2);
      g.fillStyle = 'rgba(110,198,255,.07)'; g.fill();
      g.strokeStyle = 'rgba(110,198,255,.34)'; g.lineWidth = 1.5; g.stroke();
      g.globalAlpha = .13 + pressure * .07; g.strokeStyle = '#b7c9ff'; g.lineWidth = 5;
      g.beginPath(); g.ellipse(sx(p.x), sy(p.y), run.aura.r * (.78 + pressure * .04), run.aura.r * (.78 + pressure * .04) * .42, 0, .35, 2.65); g.stroke();
      g.globalAlpha = .14 + pressure * .09; g.fillStyle = '#7fd3ff';
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3 + run.time * .18;
        const px = sx(p.x) + Math.cos(a) * run.aura.r * (.7 + pressure * .04);
        const py = sy(p.y) + Math.sin(a) * run.aura.r * (.7 + pressure * .04) * .42;
        g.beginPath(); g.arc(px, py, 1.4 + pressure, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
      g.restore();
    }
    // 角色层：豆沙、合体同事、障碍物、敌人按地面 y 排序绘制，形成 2.5D 遮挡关系
    drawMechanics(g, run, sx, sy);
    const chars = [];
    for (let i = 0; i < run.obstacles.length; i++) {
      const o = run.obstacles[i];
      const ox = sx(o.x), oy = sy(o.y);
      if (ox < -180 || ox > W + 180 || oy < -180 || oy > H + 180) continue;
      chars.push({ y: o.y + o.h / 2, kind: 'o', o, ox, oy });
    }
    for (let i = 0; i < run.enemies.length; i++) {
      const e = run.enemies[i];
      if (e.hp <= 0 || e.dead) continue;
      const ex = sx(e.x), ey = sy(e.y);
      if (ex < -120 || ex > W + 120 || ey < -120 || ey > H + 120) continue;
      chars.push({ y: e.y + e.r * 0.8, kind: 'e', e, x: ex, ey });
    }
    // 合体同事：紧贴豆沙身后排队跟随（按时间取轨迹点，帧率无关）
    const activeCols = FUSION_ORDER.filter((k) => k !== 'dousha' && (run.upgrades[k] || 0) > 0);
    if (activeCols.length !== compPts.length) compPts = [];
    let trailIdx = 0;
    activeCols.forEach((k, i) => {
      const f = FUSIONS[k];
      // 身后 0.08s 起、每位再错开 0.065s
      const want = run.time - (0.08 + i * 0.065);
      let tx, ty;
      while (trailIdx < followTrail.length - 1 && followTrail[trailIdx].t > want) trailIdx++;
      if (followTrail.length > trailIdx + 1 && followTrail[0].t - followTrail[followTrail.length - 1].t > 0.05) {
        tx = followTrail[trailIdx].x; ty = followTrail[trailIdx].y;
      } else {
        tx = p.x - (p.facingX || 1) * (34 + i * 12); ty = p.y - (p.facingY || 0) * (34 + i * 12);
      }
      // 沿移动方向垂直错开，排成豆沙身后的小队
      let dx = p.x - tx, dy = p.y - ty;
      const len = Math.hypot(dx, dy);
      if (len > 0.001) { dx /= len; dy /= len; }
      else { dx = p.facingX || 1; dy = p.facingY || 0; }
      const side = (i % 2 ? 1 : -1) * (16 + Math.floor(i / 2) * 12);
      tx += -dy * side; ty += dx * side;
      let cp = compPts[i];
      if (!cp) { cp = compPts[i] = { x: tx, y: ty }; }
      cp.x += (tx - cp.x) * 0.3;
      cp.y += (ty - cp.y) * 0.3;
      chars.push({ y: cp.y + COMP_H / 2, kind: 'c', cp, f, i, key: k });
    });
    chars.push({ y: p.y + PLAYER_H / 2, kind: 'p' });
    const orbLvDraw = getWeapon(run, 'orbit_sword');
    // 扫击与环绕剑加入相同脚底深度队列，远侧先画、近侧后画。
    for (let i = 0; i < run.effects.length; i++) {
      const fx = run.effects[i];
      if (fx.type === 'slash' && fx.t < fx.dur) {
        chars.push({ y: fx.y + 0.01, kind: 'slash', fx });
      }
    }
    if (orbLvDraw > 0) {
      const count = [0, 1, 1, 2, 2, 3][orbLvDraw];
      const radius = [0, 68, 74, 82, 88, 94][orbLvDraw];
      const spin = [0, 2.4, 2.6, 2.8, 3.2, 3.5][orbLvDraw];
      for (let o = 0; o < count; o++) {
        const a = run.time * spin + (Math.PI * 2 * o) / count;
        const ox = p.x + Math.cos(a) * radius, oy = p.y + Math.sin(a) * radius;
        chars.push({ y: oy + 0.02, kind: 'orbSword', x: ox, yWorld: oy, angle: a });
      }
    }
    const rlDraw = getLevel(run, 'rutice');
    if (rlDraw > 0) {
      const count = [0, 1, 1, 2, 2, 3][rlDraw];
      const radius = [0, 64, 68, 72, 76, 82][rlDraw];
      for (let o = 0; o < count; o++) {
        const a = run.time * 2.4 + (Math.PI * 2 * o) / count;
        const ox = p.x + Math.cos(a) * radius, oy = p.y + Math.sin(a) * radius;
        chars.push({ y: oy + 0.02, kind: 'orbitBird', x: ox, yWorld: oy, far: oy < p.y, angle: a, phase: o });
      }
    }
    // 常规友方弹丸随脚底深度排序；专属投射物仍沿用下方完整造型绘制。
    for (let i = 0; i < run.projectiles.length; i++) {
      const pr = run.projectiles[i];
      if (pr.kind === 'shot') chars.push({ y: pr.y + pr.r * 0.3, kind: 'depthProjectile', pr });
    }
    chars.sort((a, b) => a.y - b.y);
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i];
      if (c.kind === 'e') drawEnemy(g, c.e, c.x, c.ey);
      else if (c.kind === 'c') drawCompanion(g, sx(c.cp.x), sy(c.cp.y), c.f, c.i, c.key);
      else if (c.kind === 'o') drawObstacle(g, c.o, c.ox, c.oy, themeIdx, run.time);
      else if (c.kind === 'slash') drawSlashEffect(g, c.fx, sx, sy);
      else if (c.kind === 'orbSword') drawOrbitSword(g, sx(c.x), sy(c.yWorld), c.angle, c.yWorld < p.y);
      else if (c.kind === 'orbitBird') drawOrbitBird(g, sx(c.x), sy(c.yWorld), c.far, c.angle, c.phase, c.x, c.yWorld);
      else if (c.kind === 'depthProjectile') drawDepthProjectile(g, c.pr, sx, sy);
      else drawPlayer(g, p, sx(p.x), sy(p.y));
    }
    // 新武器卡 · 旋刃飞剑：环绕豆沙旋转的实体剑
    // 玩家投射物：按种类画专属 2.5D 形象 + 运动拖尾（不带红边）
    for (let i = 0; i < run.projectiles.length; i++) {
      const pr = run.projectiles[i];
      if (pr.kind === 'shot') continue;
      const x = sx(pr.x), y = sy(pr.y);
      const ang = Math.atan2(pr.vy, pr.vx);
      const spd = Math.hypot(pr.vx, pr.vy) || 1;
      g.save();
      // 运动拖尾：沿飞行反方向渐隐
      const returning = pr.kind === 'boomerang' && pr.age > 0.52;
      const tl = clamp(12 + spd * 0.045 + pr.r, 18, 46) * (returning ? 1.16 : 0.9 + Math.min(0.35, pr.age * 0.12));
      g.globalAlpha = returning ? 0.58 : 0.4;
      const tg = g.createLinearGradient(x, y, x - (pr.vx / spd) * tl, y - (pr.vy / spd) * tl);
      tg.addColorStop(0, pr.color); tg.addColorStop(1, 'rgba(255,255,255,0)');
      g.strokeStyle = tg; g.lineWidth = Math.max(2, pr.r * 0.7); g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - (pr.vx / spd) * tl, y - (pr.vy / spd) * tl); g.stroke();
      g.globalAlpha = 1;
      if (pr.kind === 'boomerang') {
        // 回旋飞剑：V 形回旋镖高速旋转
        g.translate(x, y); g.rotate(pr.age * 16);
        g.scale(1 + Math.min(0.22, spd / 2200), 1 - Math.min(0.08, spd / 6000));
        g.shadowColor = 'rgba(255,209,102,.85)'; g.shadowBlur = 8;
        g.strokeStyle = pr.color; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(-12, -9); g.lineTo(0, 1); g.lineTo(12, -9); g.stroke();
        g.shadowBlur = 0;
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(-10, -9); g.lineTo(0, -0.5); g.lineTo(10, -9); g.stroke();
        if (pr.age >= 0.52 && pr.age < 0.62) {
          const turnK = 1 - (pr.age - 0.52) / 0.1;
          g.globalAlpha = turnK * 0.9; g.fillStyle = '#fff6cf';
          g.beginPath(); g.arc(0, 0, 5 + 6 * turnK, 0, Math.PI * 2); g.fill();
        }
      } else if (pr.kind === 'bamboo') {
        // 竹笋连发：锥形笋身 + 笋壳纹 + 根部小叶
        g.translate(x, y); g.rotate(ang);
        const bg = g.createLinearGradient(-9, 0, 13, 0);
        bg.addColorStop(0, '#5aa832'); bg.addColorStop(0.55, '#9ee86a'); bg.addColorStop(1, '#e6ffb8');
        g.fillStyle = bg;
        g.beginPath();
        g.moveTo(13, 0);
        g.quadraticCurveTo(2, -6.5, -8, -5.5);
        g.lineTo(-10, 0);
        g.lineTo(-8, 5.5);
        g.quadraticCurveTo(2, 6.5, 13, 0);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.2; g.stroke();
        g.strokeStyle = 'rgba(56,116,36,.7)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(-3, -4.6); g.lineTo(-1.6, 4.6); g.moveTo(3, -4); g.lineTo(4.4, 4); g.stroke();
        g.fillStyle = '#6fbf3f';
        g.beginPath(); g.moveTo(-9, -2); g.lineTo(-15, -6.5); g.lineTo(-9.5, 0.5); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(-9, 2); g.lineTo(-15, 6.5); g.lineTo(-9.5, -0.5); g.closePath(); g.fill();
      } else if (pr.kind === 'wave') {
        // 人形唢呐声波：朝飞行方向扩散的三道弧 + 喇叭口
        g.translate(x, y); g.rotate(ang);
        for (let k = 0; k < 3; k++) {
          g.globalAlpha = 0.9 - k * 0.28;
          g.strokeStyle = k === 1 ? '#ffffff' : pr.color;
          g.lineWidth = 3.4 - k * 0.8;
          g.beginPath(); g.arc(-4 + k * 7, 0, 8 + k * 6, -0.85, 0.85); g.stroke();
        }
        g.globalAlpha = 1;
        g.fillStyle = '#ffe9b0';
        g.beginPath(); g.moveTo(-6, -5); g.lineTo(-14, -9); g.lineTo(-14, 9); g.lineTo(-6, 5); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1; g.stroke();
      } else if (pr.kind === 'note') {
        // 全员合唱音符：八分音符摇摆飞行
        g.translate(x, y); g.rotate(Math.sin(pr.age * 7) * 0.25);
        g.fillStyle = pr.color;
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.2;
        g.beginPath(); g.ellipse(-3.5, 5.5, 5.5, 4.4, -0.3, 0, Math.PI * 2); g.fill(); g.stroke();
        g.strokeStyle = pr.color; g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(1.6, 5); g.lineTo(1.6, -9); g.stroke();
        g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(1.6, -9); g.quadraticCurveTo(9, -6.5, 8, 0.5); g.stroke();
        g.fillStyle = '#ffffff'; g.globalAlpha = 0.75;
        g.beginPath(); g.ellipse(-5, 4.2, 1.8, 1.3, -0.3, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
      } else if (pr.kind === 'mind') {
        // 读心弹：睁着的眼睛，瞳孔看向前方
        g.translate(x, y); g.rotate(ang);
        g.fillStyle = '#ffffff';
        g.beginPath(); g.moveTo(-10, 0); g.quadraticCurveTo(0, -8.5, 11, 0); g.quadraticCurveTo(0, 8.5, -10, 0); g.closePath(); g.fill();
        g.strokeStyle = pr.color; g.lineWidth = 1.8; g.stroke();
        g.fillStyle = pr.color;
        g.beginPath(); g.arc(2, 0, 4.6, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#141a33';
        g.beginPath(); g.arc(3.4, 0, 2.3, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(1.6, -1.6, 1.2, 0, Math.PI * 2); g.fill();
      } else if (pr.kind === 'needle') {
        // 连环吊针：针管 + 针座 + 针头液滴
        g.translate(x, y); g.rotate(ang);
        g.fillStyle = '#eafcff';
        if (g.roundRect) { g.beginPath(); g.roundRect(-9, -2.6, 13, 5.2, 2); g.fill(); g.strokeStyle = pr.color; g.lineWidth = 1.4; g.beginPath(); g.roundRect(-9, -2.6, 13, 5.2, 2); g.stroke(); }
        else { g.fillRect(-9, -2.6, 13, 5.2); }
        g.fillStyle = pr.color; g.fillRect(-11.5, -4, 3, 8);
        g.strokeStyle = '#ffffff'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(4, 0); g.lineTo(13, 0); g.stroke();
        g.fillStyle = pr.color;
        g.beginPath(); g.arc(14, 0, 1.8, 0, Math.PI * 2); g.fill();
      } else {
        g.fillStyle = pr.color;
        g.beginPath(); g.arc(x, y, pr.r, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5; g.stroke();
        g.globalAlpha = 0.28; g.beginPath(); g.arc(x, y, pr.r + 4, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    // 敌方子弹：全部带醒目红色描边 + 深红暗影，和己方攻击一眼区分
    for (let i = 0; i < run.bullets.length; i++) {
      const b = run.bullets[i];
      const x = sx(b.x), y = sy(b.y);
      g.save();
      g.shadowColor = 'rgba(255,32,70,.8)'; g.shadowBlur = 6;
      g.fillStyle = b.color; g.beginPath(); g.arc(x, y, b.r, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 3; g.strokeStyle = '#ff2448'; g.beginPath(); g.arc(x, y, b.r, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 1.1; g.strokeStyle = 'rgba(255,255,255,.72)'; g.beginPath(); g.arc(x, y, Math.max(1, b.r - 2.4), 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(x - b.r * 0.26, y - b.r * 0.26, Math.min(2, b.r * 0.27), 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // 漂浮伤害数字（按伤害大小显示不同字号，暴击更大更金）
    drawDamageTexts(g, sx, sy);
    g.restore();
    // 受击红色晕影（攻击反馈）
    if (p.hurtFlash > 0) {
      const a = clamp(p.hurtFlash / 0.3, 0, 1);
      const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.62);
      vg.addColorStop(0, 'rgba(255,60,90,0)');
      vg.addColorStop(1, 'rgba(255,60,90,' + (0.4 * a).toFixed(3) + ')');
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
    }
    // 屏幕 UI：血条 / 经验条 / Boss 血条 / 提示
    drawCanvasHud(g, W, H);
  }
  // ---- 2.5D 角色尺寸与贴地立牌 ----
  const PLAYER_H = 76;   // 豆沙立牌高度
  const COMP_H = 60;     // 跟班同事立牌高度
  const standeeBoxes = new WeakMap();
  // 立牌素材的有效内容包围盒（去掉四周透明留白），只算一次
  function standeeBox(img) {
    if (!img || !img.complete || !img.naturalWidth) return null;
    if (standeeBoxes.has(img)) return standeeBoxes.get(img);
    let box = null;
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let minX = c.width, minY = c.height, maxX = -1, maxY = -1;
      for (let y = 0; y < c.height; y++) {
        const row = y * c.width;
        for (let xx = 0; xx < c.width; xx++) {
          if (d[(row + xx) * 4 + 3] > 16) {
            if (xx < minX) minX = xx;
            if (xx > maxX) maxX = xx;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX >= 0) box = { sx: minX, sy: minY, sw: maxX - minX + 1, sh: maxY - minY + 1 };
    } catch (err) { box = null; }
    standeeBoxes.set(img, box);
    return box;
  }
  // 以中心 (x, cy) 绘制立牌，返回是否成功
  function drawStandee(g, img, x, cy, h) {
    const box = standeeBox(img);
    if (!box) return false;
    const w = h * (box.sw / box.sh);
    g.drawImage(img, box.sx, box.sy, box.sw, box.sh, x - w / 2, cy - h / 2, w, h);
    return true;
  }
  // ---- 节点主题地面（离屏预渲染一次，每个节点一套风格） ----
  const FLOOR_SIZE = 256;
  const floorCache = [], floorPatterns = [];
  const FLOOR_META = [
    { accent: '#ffb35c', vignette: 'rgba(8,10,30,.58)' },  // 0 回声前厅：吸音棉面板
    { accent: '#ff9f43', vignette: 'rgba(30,16,8,.52)' },   // 1 提词回廊：字幕卡地板
    { accent: '#7ee0ff', vignette: 'rgba(3,18,26,.56)' },   // 2 断线机房：电路板
    { accent: '#f78fb3', vignette: 'rgba(24,6,30,.55)' },   // 3 混音熔炉：霓虹舞池
    { accent: '#ffd166', vignette: 'rgba(12,8,34,.55)' },   // 4 午夜舞台：星点木台
    { accent: '#4dd0e1', vignette: 'rgba(6,10,22,.58)' },   // 5 下播钟楼：黄铜钟面
  ];
  function shadeHex(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    const gg = Math.min(255, Math.round(((n >> 8) & 255) * f));
    const b = Math.min(255, Math.round((n & 255) * f));
    return 'rgb(' + r + ',' + gg + ',' + b + ')';
  }
  function buildFloor(idx) {
    const S = FLOOR_SIZE;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const x = c.getContext('2d');
    let seed = 20261224 + idx * 7919;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const tile = (px, py, w, h, col, top) => {
      const grd = x.createLinearGradient(px, py, px, py + h);
      grd.addColorStop(0, shadeHex(col, top || 1.1));
      grd.addColorStop(1, shadeHex(col, (top || 1.1) * 0.82));
      x.fillStyle = grd; x.fillRect(px, py, w, h);
    };
    const floorImg = survImage(MAP_ART[idx].floor);
    if (floorImg && floorImg.complete && floorImg.naturalWidth >= 512 && floorImg.naturalHeight >= 384) {
      // 64px Wang autotile sheet: use only its center-compatible set, chosen by fixed theme/cell hash.
      // One fixed center material per theme avoids a high-contrast chessboard while preserving seamless repeats.
      const baseTile = [13, 14, 13, 14, 13, 14][idx] || 13;
      x.save(); x.imageSmoothingEnabled = false;
      for (let ty = 0; ty < S / 64; ty++) for (let tx = 0; tx < S / 64; tx++) {
        const sx = (baseTile % 8) * 64, sy = ((baseTile / 8) | 0) * 64;
        x.drawImage(floorImg, sx, sy, 64, 64, tx * 64, ty * 64, 64, 64);
      }
      x.globalAlpha = .4; x.fillStyle = 'rgba(5,9,24,1)'; x.fillRect(0, 0, S, S);
      x.globalAlpha = .1; x.fillStyle = MAP_ART[idx].tint; x.fillRect(0, 0, S, S);
      x.restore();
      return c;
    }
    if (idx === 0) {
      // 回声前厅：深蓝吸音棉面板，交错的斜纹楔形
      x.fillStyle = '#151c33'; x.fillRect(0, 0, S, S);
      const base = ['#2e3a5c', '#293453', '#334066', '#2b3758'];
      for (let ty = 0; ty < 4; ty++) {
        for (let tx = 0; tx < 4; tx++) {
          const px = tx * 64 + 3, py = ty * 64 + 3, w = 58, h = 58;
          tile(px, py, w, h, base[(tx + ty * 3) % 4], 1.12);
          x.save(); x.beginPath(); x.rect(px, py, w, h); x.clip();
          x.strokeStyle = 'rgba(10,14,32,.32)'; x.lineWidth = 5;
          const dir = ((tx + ty) & 1) ? 1 : -1;
          for (let k = -h; k < w + h; k += 13) {
            x.beginPath();
            if (dir > 0) { x.moveTo(px + k, py); x.lineTo(px + k + h, py + h); }
            else { x.moveTo(px + k, py + h); x.lineTo(px + k + h, py); }
            x.stroke();
          }
          x.restore();
          x.strokeStyle = 'rgba(255,255,255,.07)'; x.lineWidth = 1; x.strokeRect(px + 0.5, py + 0.5, w - 1, h - 1);
          x.fillStyle = 'rgba(255,179,92,.4)'; x.beginPath(); x.arc(px + 9, py + 9, 1.8, 0, Math.PI * 2); x.fill();
        }
      }
    } else if (idx === 1) {
      // 提词回廊：暖棕字幕卡格，细横线像未读完的台词
      x.fillStyle = '#221816'; x.fillRect(0, 0, S, S);
      const base = ['#4b362c', '#443027', '#533c30', '#48332a'];
      for (let ty = 0; ty < 4; ty++) {
        for (let tx = 0; tx < 4; tx++) {
          const px = tx * 64 + 3, py = ty * 64 + 3, w = 58, h = 58;
          tile(px, py, w, h, base[(tx * 2 + ty) % 4], 1.08);
          x.fillStyle = 'rgba(255,214,150,.16)';
          for (let k = 0; k < 4; k++) x.fillRect(px + 8, py + 12 + k * 11, 20 + rnd() * 28, 2);
          x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 1; x.strokeRect(px + 0.5, py + 0.5, w - 1, h - 1);
          x.fillStyle = 'rgba(255,200,120,.13)';
          x.beginPath(); x.moveTo(px + w - 14, py); x.lineTo(px + w, py); x.lineTo(px + w, py + 14); x.closePath(); x.fill();
        }
      }
    } else if (idx === 2) {
      // 断线机房：深青电路板，走线与焊点
      x.fillStyle = '#071a21'; x.fillRect(0, 0, S, S);
      const base = ['#0e313c', '#0c2b36', '#113945', '#0b2832'];
      for (let ty = 0; ty < 4; ty++) {
        for (let tx = 0; tx < 4; tx++) {
          const px = tx * 64 + 2, py = ty * 64 + 2, w = 60, h = 60;
          tile(px, py, w, h, base[(tx + ty * 2) % 4], 1.1);
          x.strokeStyle = 'rgba(78,205,196,.26)'; x.lineWidth = 2;
          x.beginPath(); x.moveTo(px + 6, py + 16); x.lineTo(px + 22, py + 16); x.lineTo(px + 32, py + 26); x.lineTo(px + 54, py + 26); x.stroke();
          x.beginPath(); x.moveTo(px + 14, py + 50); x.lineTo(px + 30, py + 50); x.lineTo(px + 38, py + 42); x.stroke();
          x.fillStyle = 'rgba(126,224,255,.42)';
          x.beginPath(); x.arc(px + 6, py + 16, 2.2, 0, Math.PI * 2); x.fill();
          x.beginPath(); x.arc(px + 54, py + 26, 2.2, 0, Math.PI * 2); x.fill();
          x.beginPath(); x.arc(px + 38, py + 42, 2.2, 0, Math.PI * 2); x.fill();
          x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(px, py + h - 1, w, 1);
        }
      }
    } else if (idx === 3) {
      // 混音熔炉：紫红霓虹舞池格 + 黑胶唱纹
      x.fillStyle = '#170d20'; x.fillRect(0, 0, S, S);
      for (let ty = 0; ty < 8; ty++) {
        for (let tx = 0; tx < 8; tx++) {
          tile(tx * 32, ty * 32, 32, 32, ((tx + ty) & 1) ? '#3a1b46' : '#251331', 1.08);
        }
      }
      x.strokeStyle = 'rgba(247,143,179,.24)'; x.lineWidth = 1.5;
      for (let k = 0; k <= 8; k++) {
        x.beginPath(); x.moveTo(k * 32, 0); x.lineTo(k * 32, S); x.stroke();
        x.beginPath(); x.moveTo(0, k * 32); x.lineTo(S, k * 32); x.stroke();
      }
      x.strokeStyle = 'rgba(247,143,179,.13)'; x.lineWidth = 2;
      for (let r = 34; r <= 108; r += 18) { x.beginPath(); x.arc(128, 128, r, 0, Math.PI * 2); x.stroke(); }
      x.fillStyle = 'rgba(255,214,231,.22)'; x.beginPath(); x.arc(128, 128, 7, 0, Math.PI * 2); x.fill();
    } else if (idx === 4) {
      // 午夜舞台：深紫木板舞台 + 星点
      x.fillStyle = '#161029'; x.fillRect(0, 0, S, S);
      const base = ['#2c2246', '#332851', '#292042', '#372b58'];
      for (let row = 0; row < 8; row++) {
        const col = base[row % base.length];
        tile(0, row * 32, S, 32, col, 1.08);
        x.fillStyle = 'rgba(0,0,0,.24)'; x.fillRect(0, row * 32, S, 2);
        x.fillStyle = 'rgba(0,0,0,.18)';
        for (let k = 0; k < 4; k++) {
          const sx = ((row % 2) ? 32 : 0) + k * 64 + 8;
          x.fillRect(sx, row * 32, 2, 32);
        }
        x.fillStyle = 'rgba(255,255,255,.035)'; x.fillRect(0, row * 32 + 6, S, 1);
      }
      for (let i = 0; i < 16; i++) {
        x.fillStyle = 'rgba(255,224,150,' + (0.16 + rnd() * 0.25).toFixed(2) + ')';
        x.beginPath(); x.arc(rnd() * S, rnd() * S, 0.8 + rnd() * 1.3, 0, Math.PI * 2); x.fill();
      }
    } else {
      // 下播钟楼：石板地 + 黄铜钟面刻度
      x.fillStyle = '#12141c'; x.fillRect(0, 0, S, S);
      const base = ['#2c3140', '#272c3a', '#333949', '#262b38'];
      for (let ty = 0; ty < 8; ty++) {
        for (let tx = 0; tx < 8; tx++) {
          const px = tx * 32 + 2, py = ty * 32 + 2, w = 28, h = 28;
          tile(px, py, w, h, base[(tx * 3 + ty * 5) % 4], 1.1);
          x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 1; x.strokeRect(px + 0.5, py + 0.5, w - 1, h - 1);
        }
      }
      x.strokeStyle = 'rgba(255,214,102,.18)'; x.lineWidth = 2.5;
      for (let r = 58; r <= 118; r += 30) { x.beginPath(); x.arc(128, 128, r, 0, Math.PI * 2); x.stroke(); }
      x.strokeStyle = 'rgba(255,214,102,.26)'; x.lineWidth = 2;
      for (let k = 0; k < 12; k++) {
        const a = (Math.PI * 2 * k) / 12;
        x.beginPath();
        x.moveTo(128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98);
        x.lineTo(128 + Math.cos(a) * 112, 128 + Math.sin(a) * 112);
        x.stroke();
      }
      x.fillStyle = 'rgba(255,214,102,.28)';
      x.beginPath(); x.moveTo(128, 128); x.lineTo(128, 68); x.lineTo(136, 128); x.closePath(); x.fill();
      x.beginPath(); x.moveTo(128, 128); x.lineTo(182, 148); x.lineTo(128, 136); x.closePath(); x.fill();
    }
    return c;
  }
  function buildSceneDecor(idx) {
    const items = SCENE_DECOR[idx] || [];
    const images = [];
    for (let i = 0; i < items.length; i++) {
      const img = survImage(items[i].path);
      if (!img || !img.complete || !img.naturalWidth) {
        const cached = SURV_IMAGE_CACHE[items[i].path];
        if (!cached || !cached.failed) return null;
        images.push(null);
        continue;
      }
      images.push(img);
    }
    const c = document.createElement('canvas');
    c.width = ARENA_W; c.height = ARENA_H;
    const x = c.getContext('2d');
    if (!x) return null;
    for (let i = 0; i < items.length; i++) {
      const d = items[i], img = images[i];
      if (!img) continue;
      const worldX = ARENA_W * d.x, groundY = ARENA_H * d.y;
      const dw = d.w, dh = d.h;
      let sx = d.sx || 0, sy = d.sy || 0, sw = d.sw || img.naturalWidth, sh = d.sh || img.naturalHeight;
      if (d.frames > 1) {
        const frame = 0; // cache a clean first frame; ambient floor animation is drawn separately.
        sx = (frame % d.cols) * d.sw; sy = ((frame / d.cols) | 0) * d.sh; sw = d.sw; sh = d.sh;
      }
      x.save(); x.globalAlpha = d.alpha == null ? .68 : d.alpha;
      if (d.flat) {
        x.globalAlpha *= .56;
        x.beginPath(); x.ellipse(worldX, groundY + 1, dw * .5, dh * .17, 0, 0, Math.PI * 2);
        const rg = x.createRadialGradient(worldX, groundY, 1, worldX, groundY, dw * .52);
        rg.addColorStop(0, 'rgba(255,230,173,.14)'); rg.addColorStop(1, 'rgba(255,230,173,0)');
        x.fillStyle = rg; x.fill();
        x.drawImage(img, sx, sy, sw, sh, worldX - dw / 2, groundY - dh / 2, dw, dh);
      } else {
        x.fillStyle = 'rgba(3,6,16,.22)';
        x.beginPath(); x.ellipse(worldX, groundY + 2, dw * .38, Math.max(2, dh * .075), 0, 0, Math.PI * 2); x.fill();
        const smoothing = x.imageSmoothingEnabled;
        x.imageSmoothingEnabled = !!d.pixel;
        x.drawImage(img, sx, sy, sw, sh, worldX - dw / 2, groundY - dh, dw, dh);
        x.imageSmoothingEnabled = smoothing;
        if (d.light) {
          const light = x.createRadialGradient(worldX, groundY - dh * .6, 1, worldX, groundY - dh * .3, dw * .75);
          light.addColorStop(0, d.light); light.addColorStop(1, 'rgba(255,255,255,0)');
          x.globalAlpha *= .12; x.fillStyle = light; x.beginPath(); x.arc(worldX, groundY - dh * .3, dw * .75, 0, Math.PI * 2); x.fill();
        }
      }
      x.restore();
    }
    // Soft local theme lights add depth without painting over the arena centre.
    for (let i = 0; i < 2; i++) {
      const lx = ARENA_W * (i ? .84 : .16), ly = ARENA_H * (i ? .22 : .78);
      const glow = x.createRadialGradient(lx, ly, 2, lx, ly, 190);
      glow.addColorStop(0, MAP_ART[idx].tint); glow.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = glow; x.fillRect(lx - 190, ly - 190, 380, 380);
    }
    return c;
  }
  function drawSceneDecor(g, camX, camY, idx) {
    let c = SCENE_LAYER_CACHE.theme === idx ? SCENE_LAYER_CACHE.canvas : null;
    if (!c) {
      c = buildSceneDecor(idx);
      if (!c) return;
      SCENE_LAYER_CACHE.theme = idx; SCENE_LAYER_CACHE.canvas = c;
    }
    g.save(); g.drawImage(c, -camX, -camY, ARENA_W, ARENA_H); g.restore();
  }
  function getWallTile(idx) {
    if (WALL_TILE_CACHE[idx]) return WALL_TILE_CACHE[idx];
    const img = survImage(MAP_ART[idx].wall);
    if (!img || !img.complete || img.naturalWidth < 512 || img.naturalHeight < 384) return null;
    const tile = document.createElement('canvas'); tile.width = 64; tile.height = 64;
    const x = tile.getContext('2d');
    if (!x) return null;
    const ids = [13, 14, 21, 22], ti = ids[idx % ids.length];
    x.imageSmoothingEnabled = false;
    x.drawImage(img, (ti % 8) * 64, ((ti / 8) | 0) * 64, 64, 64, 0, 0, 64, 64);
    x.fillStyle = 'rgba(5,9,24,.24)'; x.fillRect(0, 0, 64, 64);
    WALL_TILE_CACHE[idx] = tile;
    return tile;
  }
  function drawFloor(g, W, H, camX, camY, nodeIndex, time) {
    const idx = clamp(Number(nodeIndex) || 0, 0, THEMES.length - 1);
    let fc = floorCache[idx];
    if (!fc) { fc = floorCache[idx] = buildFloor(idx); floorPatterns[idx] = null; }
    let pat = floorPatterns[idx];
    if (!pat) pat = floorPatterns[idx] = g.createPattern(fc, 'repeat');
    const S = FLOOR_SIZE;
    const ox = -(((camX % S) + S) % S), oy = -(((camY % S) + S) % S);
    g.save();
    g.translate(ox, oy);
    g.fillStyle = pat;
    g.fillRect(-S, -S, W + S * 2, H + S * 2);
    g.restore();
    // 节点氛围层（轻量、不消耗随机数）
    const t = Number(time) || 0;
    if (idx === 0) {
      g.save(); g.globalAlpha = 0.075; g.strokeStyle = '#ffb35c'; g.lineWidth = 2;
      const rr = 70 + (t * 26) % 95;
      g.beginPath(); g.arc(W * 0.16, H * 0.24, rr, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(W * 0.86, H * 0.8, rr * 1.25, 0, Math.PI * 2); g.stroke();
      g.restore();
    } else if (idx === 1) {
      g.save(); g.globalAlpha = 0.085; g.fillStyle = '#ffd28a';
      for (let i = 0; i < 8; i++) {
        const x = ((i * 131 + 40) % (W + 160)) - 80;
        const y = ((i * 73 + t * (i % 2 ? 10 : -7)) % (H + 80) + H + 80) % (H + 80) - 40;
        g.fillRect(x, y, 34 + (i * 17) % 42, 2.5);
      }
      g.restore();
    } else if (idx === 2) {
      g.save(); g.globalAlpha = 0.055; g.fillStyle = '#7ee0ff';
      const sy = (t * 18) % (H + 80) - 40;
      g.fillRect(0, sy, W, 2);
      for (let i = 0; i < 10; i++) {
        const x = (i * 109 + 23) % W, y = (i * 67 + 31) % H;
        g.globalAlpha = 0.09 + 0.07 * Math.max(0, Math.sin(t * 3 + i * 1.7));
        g.fillRect(x, y, 7, 7);
      }
      g.restore();
    } else if (idx === 3) {
      g.save();
      const beat = 0.04 + 0.035 * Math.max(0, Math.sin(t * 3.2));
      const vg2 = g.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H) * 0.62);
      vg2.addColorStop(0, 'rgba(247,143,179,' + beat.toFixed(3) + ')');
      vg2.addColorStop(1, 'rgba(247,143,179,0)');
      g.fillStyle = vg2; g.fillRect(0, 0, W, H);
      g.restore();
    } else if (idx === 4) {
      g.save(); g.globalAlpha = 0.11;
      const cx = W * (0.5 + 0.32 * Math.sin(t * 0.45));
      const cy = H * (0.42 + 0.18 * Math.cos(t * 0.33));
      const lg = g.createRadialGradient(cx, cy, 10, cx, cy, Math.min(W, H) * 0.55);
      lg.addColorStop(0, '#ffe6a3'); lg.addColorStop(1, 'rgba(255,230,163,0)');
      g.fillStyle = lg; g.fillRect(0, 0, W, H);
      g.restore();
    } else if (idx === 5) {
      g.save(); g.globalAlpha = 0.08; g.strokeStyle = '#4dd0e1'; g.lineWidth = 2;
      const a = Math.sin(t * 1.2) * 1.1;
      const cx = W / 2, cy = H / 2 + 20;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(a) * Math.max(W, H) * 0.7, cy + Math.cos(a) * Math.max(W, H) * 0.7); g.stroke();
      g.beginPath(); g.arc(cx, cy, 90, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(cx, cy, 180, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
    // 四周压暗（每个节点不同色调）+ 主题色极淡覆盖
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(8,10,24,0)');
    vg.addColorStop(1, FLOOR_META[idx].vignette);
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    g.save(); g.globalAlpha = 0.05; g.fillStyle = FLOOR_META[idx].accent; g.fillRect(0, 0, W, H); g.restore();
  }
  // 竞技场边界墙：墙外压暗，墙内描边和节点主题色一致
  function drawArena(g, sx, sy, W, H, themeIdx) {
    const th = THEMES[themeIdx] || THEMES[0];
    const x0 = sx(0), y0 = sy(0), x1 = sx(ARENA_W), y1 = sy(ARENA_H);
    g.save();
    // 墙外区域压成深色，明确"场地有边界"
    g.fillStyle = 'rgba(5,8,18,.92)';
    if (y0 > 0) g.fillRect(0, 0, W, y0);
    if (y1 < H) g.fillRect(0, y1, W, H - y1);
    if (x0 > 0) g.fillRect(0, Math.max(0, y0), x0, Math.min(H, y1) - Math.max(0, y0));
    if (x1 < W) g.fillRect(x1, Math.max(0, y0), W - x1, Math.min(H, y1) - Math.max(0, y0));
    const wallTile = getWallTile(themeIdx);
    if (wallTile) {
      g.save(); g.imageSmoothingEnabled = false; g.globalAlpha = .72;
      const worldX0 = Math.max(0, Math.floor((-x0) / 64) * 64);
      const worldX1 = Math.min(ARENA_W, Math.ceil((W - x0) / 64) * 64);
      if (y0 > -64 && y0 < H + 64) {
        for (let wx = worldX0; wx < worldX1; wx += 64) {
          const xx = sx(wx);
          if (xx > -64 && xx < W) {
            g.drawImage(wallTile, xx, y0 - 31, 64, 64);
            g.drawImage(wallTile, xx, y1 - 33, 64, 64);
          }
        }
      }
      const worldY0 = Math.max(0, Math.floor((-y0) / 64) * 64);
      const worldY1 = Math.min(ARENA_H, Math.ceil((H - y0) / 64) * 64);
      if (x0 > -64 && x0 < W + 64) {
        for (let wy = worldY0; wy < worldY1; wy += 64) {
          const yy = sy(wy);
          if (yy > -64 && yy < H) {
            g.drawImage(wallTile, x0 - 31, yy, 64, 64);
            g.drawImage(wallTile, x1 - 33, yy, 64, 64);
          }
        }
      }
      g.restore();
    }
    // 墙面
    g.lineWidth = 14; g.strokeStyle = 'rgba(14,18,34,.95)';
    g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    g.lineWidth = 4; g.strokeStyle = th.accent; g.globalAlpha = 0.7;
    g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    g.globalAlpha = 0.35; g.lineWidth = 1.5;
    g.strokeRect(x0 + 10, y0 + 10, x1 - x0 - 20, y1 - y0 - 20);
    g.restore();
  }
  // 2.5D 可破坏落石：不规则石块 + 裂纹 + 血条
  function drawRock(g, o, cx, cy, time, noShadow) {
    const w = o.w, h = o.h;
    g.save();
    if (!noShadow) {
      g.fillStyle = 'rgba(3,6,16,.42)';
      g.beginPath(); g.ellipse(cx + 3, cy + h / 2 + 3, w * 0.58, Math.max(7, h * 0.18), 0, 0, Math.PI * 2); g.fill();
    }
    const landAge = o.visualLandAt == null ? 99 : Math.max(0, run.time - o.visualLandAt);
    if (!noShadow && landAge < .34) {
      const impact = 1 - landAge / .34;
      g.globalAlpha = impact * .48; g.strokeStyle = '#eaf5ff'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(cx, cy + h * .48, w * (.28 + (1 - impact) * .44), h * (.12 + (1 - impact) * .1), 0, 0, Math.PI * 2); g.stroke();
    }
    if (!noShadow && landAge < .28) {
      const settle = Math.sin(landAge * 42) * Math.exp(-landAge * 12) * .055;
      g.translate(cx, cy); g.scale(1, 1 + settle); g.translate(-cx, -cy);
    }
    const seed = o.seed || 7;
    const n = 9;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      const jitter = 0.8 + (((seed * 37 + i * 53) % 100) / 100) * 0.32;
      pts.push([cx + Math.cos(a) * (w / 2) * jitter, cy + Math.sin(a) * (h / 2) * jitter]);
    }
    const trace = () => {
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < n; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.closePath();
    };
    const bx = cx - w / 2, by = cy - h / 2;
    const grd = g.createLinearGradient(0, by, 0, by + h);
    grd.addColorStop(0, '#aab8de'); grd.addColorStop(0.5, '#7f8cb2'); grd.addColorStop(1, '#4e5779');
    g.fillStyle = grd; trace(); g.fill();
    // 顶面受光
    g.globalAlpha = 0.4; g.fillStyle = '#dfe8ff';
    g.beginPath();
    g.ellipse(cx - w * 0.08, cy - h * 0.24, w * 0.34, h * 0.24, -0.2, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    // 裂纹
    g.strokeStyle = 'rgba(28,34,58,.6)'; g.lineWidth = Math.max(1.4, w * 0.035);
    for (let i = 0; i < 3; i++) {
      const a0 = ((seed + i * 137) % 360) * Math.PI / 180;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a0) * w * 0.28, cy + Math.sin(a0) * h * 0.3);
      g.lineTo(cx + Math.cos(a0 + 0.5) * w * 0.46, cy + Math.sin(a0 + 0.5) * h * 0.42);
      g.stroke();
    }
    g.globalAlpha = .3; g.strokeStyle = '#e2e8f4'; g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const xx = cx - w * .28 + ((seed * (i + 3) * 17) % 54) / 100 * w;
      const yy = cy - h * .2 + ((seed + i * 31) % 37) / 100 * h;
      g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + (i % 2 ? -1 : 1) * w * .12, yy + h * .08); g.lineTo(xx + w * .06, yy + h * .18); g.stroke();
    }
    g.globalAlpha = 1;
    // 描边
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.8;
    trace(); g.stroke();
    // 受击闪白
    if (o.flash > 0) {
      g.globalAlpha = clamp(o.flash / 0.1, 0, 1) * 0.75;
      g.fillStyle = '#ffffff'; trace(); g.fill();
      g.globalAlpha = 1;
    }
    // 血条：被打掉血才显示
    if (o.hp < o.maxHp) {
      const bw = Math.max(34, w * 0.9), bh = 5;
      const hy = cy - h * 0.72 - 10;
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(cx - bw / 2, hy, bw, bh);
      g.fillStyle = '#ffd166';
      g.fillRect(cx - bw / 2, hy, bw * clamp(o.hp / o.maxHp, 0, 1), bh);
    }
    g.restore();
  }
  // 6 个主题、每个 3 个稳定变体。只读 obstacle id，绘制不消耗游戏 RNG。
  function drawTerrainObstacle(g, o, cx, cy, themeIdx, time) {
    const w = o.w, h = o.h, bx = cx - w / 2, by = cy - h / 2;
    const variant = ((o.id || 0) % 3 + 3) % 3;
    const accents = ['#ffb35c', '#ff9f43', '#7ee0ff', '#f78fb3', '#ffd166', '#4dd0e1'];
    const accent = accents[themeIdx] || '#ffb35c';
    const topH = Math.min(20, Math.max(10, h * 0.22));
    const front = ['#343b58', '#4b3b3a', '#263d58', '#54374c', '#534837', '#294851'][themeIdx] || '#343b58';
    g.save();
    g.fillStyle = 'rgba(3,6,16,.43)';
    g.beginPath(); g.ellipse(cx + 3, cy + h * 0.52, w * 0.56, Math.max(6, h * 0.16), 0, 0, Math.PI * 2); g.fill();
    // 正面、暗侧与独立顶面，保持障碍现有碰撞轮廓和地面脚底。
    const fg = g.createLinearGradient(0, by, 0, by + h);
    fg.addColorStop(0, shadeHex(front, 1.18)); fg.addColorStop(1, shadeHex(front, 0.56));
    g.fillStyle = fg; g.fillRect(bx, by, w, h);
    g.fillStyle = 'rgba(5,9,22,.27)'; g.fillRect(bx + w * 0.76, by, w * 0.24, h);
    g.fillStyle = '#202943';
    g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + w * 0.12, by - topH); g.lineTo(bx + w * 0.9, by - topH); g.lineTo(bx + w, by); g.closePath(); g.fill();
    const tg = g.createLinearGradient(0, by - topH, 0, by + 3);
    tg.addColorStop(0, shadeHex(accent, 0.76)); tg.addColorStop(1, shadeHex(front, 1.36));
    g.fillStyle = tg;
    g.beginPath(); g.moveTo(bx + 2, by); g.lineTo(bx + w * 0.12, by - topH + 2); g.lineTo(bx + w * 0.9, by - topH + 2); g.lineTo(bx + w - 2, by); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(239,247,255,.52)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(bx + 2, by); g.lineTo(bx + w * 0.12, by - topH + 2); g.lineTo(bx + w * 0.9, by - topH + 2); g.lineTo(bx + w - 2, by); g.stroke();
    const inset = Math.max(5, w * 0.08), fy = by + 7, fh = Math.max(14, h - 14);
    g.fillStyle = 'rgba(7,12,28,.32)'; g.fillRect(bx + inset, fy, w - inset * 2, fh);
    g.strokeStyle = 'rgba(255,255,255,.17)'; g.lineWidth = 1;
    g.strokeRect(bx + inset, fy, w - inset * 2, fh);
    // Theme prop drawing: 2-3 readable silhouettes per arena.
    if (themeIdx === 0 && variant === 0) { // acoustic foam panel
      g.save(); g.beginPath(); g.rect(bx + inset, fy, w - inset * 2, fh); g.clip();
      g.fillStyle = 'rgba(255,255,255,.11)';
      for (let k = -h; k < w + h; k += 12) { g.beginPath(); g.moveTo(bx + k, fy + fh); g.lineTo(bx + k + fh * 0.55, fy); g.lineTo(bx + k + fh * 0.8, fy); g.lineTo(bx + k + 6, fy + fh); g.closePath(); g.fill(); }
      g.restore();
      g.fillStyle = accent; g.fillRect(bx + inset, fy + 3, 3, fh - 6);
    } else if (themeIdx === 0 && variant === 1) { // speaker cabinet
      const r = Math.min(w, h) * 0.25;
      g.fillStyle = '#151d32'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = accent; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r * 0.82, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#65748c'; g.beginPath(); g.arc(cx, cy, r * 0.36, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffe4a0'; g.beginPath(); g.arc(bx + w * 0.22, fy + 6, 2.2, 0, Math.PI * 2); g.fill();
    } else if (themeIdx === 0) { // mini mixing board
      g.strokeStyle = accent; g.lineWidth = 1.5;
      for (let k = 0; k < 4; k++) {
        const px = bx + inset + 8 + k * (w - inset * 2 - 16) / 4;
        g.beginPath(); g.moveTo(px, fy + 6); g.lineTo(px, fy + fh - 5); g.stroke();
        g.fillStyle = '#e6d9bb'; g.beginPath(); g.arc(px, fy + 9 + ((o.id + k * 7) % Math.max(6, fh - 16)), 2.5, 0, Math.PI * 2); g.fill();
      }
    } else if (themeIdx === 1 && variant === 0) { // stacked manuscript pages
      for (let k = 2; k >= 0; k--) {
        g.fillStyle = ['#f0dfb8', '#d7c49d', '#fff0cc'][k];
        g.beginPath(); g.moveTo(bx + inset + 5 + k * 3, fy + 5 + k * 3); g.lineTo(bx + w - inset - 5, fy + 5 + k * 3); g.lineTo(bx + w - inset - 9, fy + fh - 5 - k * 2); g.lineTo(bx + inset + 5 + k * 3, fy + fh - 5 - k * 2); g.closePath(); g.fill();
        g.strokeStyle = '#80694b'; g.lineWidth = 0.8;
        for (let j = 0; j < 3; j++) { g.beginPath(); g.moveTo(bx + inset + 10, fy + 12 + j * 7 + k * 3); g.lineTo(bx + w - inset - 14, fy + 12 + j * 7 + k * 3); g.stroke(); }
      }
    } else if (themeIdx === 1 && variant === 1) { // scroll / cue-card rack
      g.strokeStyle = '#d7b87b'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(bx + inset + 5, fy + 6); g.lineTo(bx + inset + 5, fy + fh - 5); g.moveTo(bx + w - inset - 5, fy + 6); g.lineTo(bx + w - inset - 5, fy + fh - 5); g.stroke();
      g.fillStyle = '#f1dfb8'; g.fillRect(bx + inset + 9, fy + 9, w - inset * 2 - 18, fh - 18);
      g.strokeStyle = '#ab7154'; g.lineWidth = 1;
      for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(bx + inset + 13, fy + 15 + k * 7); g.lineTo(bx + w - inset - 13, fy + 15 + k * 7); g.stroke(); }
      g.fillStyle = accent; g.beginPath(); g.arc(bx + w - inset - 8, fy + fh - 8, 3, 0, Math.PI * 2); g.fill();
    } else if (themeIdx === 1) { // inkstone / calligraphy tablet
      g.fillStyle = '#242339'; g.fillRect(bx + inset + 5, fy + 4, w - inset * 2 - 10, fh - 8);
      g.strokeStyle = '#d7bf8a'; g.lineWidth = 1.5; g.strokeRect(bx + inset + 5, fy + 4, w - inset * 2 - 10, fh - 8);
      g.fillStyle = '#ede0bd'; g.font = 'bold ' + Math.max(12, Math.round(h * 0.24)) + 'px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('文', cx, cy);
    } else if (themeIdx === 2 && variant === 0) { // server rack
      g.fillStyle = '#172536'; g.fillRect(bx + inset + 4, fy + 4, w - inset * 2 - 8, fh - 8);
      for (let k = 0; k < 4; k++) {
        const yy = fy + 8 + k * (fh - 15) / 4;
        g.fillStyle = '#425e75'; g.fillRect(bx + inset + 8, yy, w - inset * 2 - 16, 5);
        g.fillStyle = k % 2 ? '#7ee0ff' : '#8df0c0'; g.beginPath(); g.arc(bx + w - inset - 12, yy + 2.5, 1.8, 0, Math.PI * 2); g.fill();
      }
    } else if (themeIdx === 2 && variant === 1) { // switch/router port bank
      g.fillStyle = '#111d31'; g.fillRect(bx + inset + 4, fy + 8, w - inset * 2 - 8, fh - 16);
      for (let k = 0; k < 5; k++) {
        const xx = bx + inset + 10 + k * (w - inset * 2 - 20) / 5;
        g.strokeStyle = '#92cde8'; g.strokeRect(xx, fy + 13, 7, Math.max(8, fh * .36));
        g.fillStyle = k % 2 ? '#7ee0ff' : '#ffb35c'; g.beginPath(); g.arc(xx + 3.5, fy + fh - 11, 1.8, 0, Math.PI * 2); g.fill();
      }
    } else if (themeIdx === 2) { // data cable box
      g.strokeStyle = '#62bdd8'; g.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        const yy = fy + 8 + k * (fh - 16) / 3;
        g.beginPath(); g.moveTo(bx + inset + 5, yy); g.lineTo(cx - 8, yy); g.quadraticCurveTo(cx, yy, cx + 2, yy + 8); g.lineTo(bx + w - inset - 5, yy + 8); g.stroke();
      }
      g.fillStyle = '#f5dc82'; g.beginPath(); g.arc(cx, cy, 3, 0, Math.PI * 2); g.fill();
    } else if (themeIdx === 3 && variant === 0) { // stacked woofer speakers
      for (let s = -1; s <= 1; s++) {
        const y0 = cy + s * Math.min(13, h * .14), r = Math.min(10, w * .12);
        g.fillStyle = '#11192b'; g.beginPath(); g.arc(cx, y0, r, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#d8799e'; g.lineWidth = 1.6; g.beginPath(); g.arc(cx, y0, r * .74, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#c9b2c0'; g.beginPath(); g.arc(cx, y0, r * .24, 0, Math.PI * 2); g.fill();
      }
    } else if (themeIdx === 3 && variant === 1) { // mixer faders and knobs
      g.strokeStyle = '#f2a0bc'; g.lineWidth = 1.2;
      for (let k = 0; k < 4; k++) {
        const xx = bx + inset + 8 + k * (w - inset * 2 - 16) / 4;
        g.beginPath(); g.moveTo(xx, fy + 7); g.lineTo(xx, fy + fh - 6); g.stroke();
        g.fillStyle = '#f6d590'; g.fillRect(xx - 2.5, fy + 10 + ((o.id + k * 5) % Math.max(6, fh - 18)), 5, 4);
        g.fillStyle = '#d97b9e'; g.beginPath(); g.arc(xx, fy + 5, 2.5, 0, Math.PI * 2); g.fill();
      }
    } else if (themeIdx === 3) { // vinyl case
      const r = Math.min(w, h) * .34;
      g.fillStyle = '#151628'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#e4a4c1'; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, r * .82, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(cx, cy, r * .58, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#ffd166'; g.beginPath(); g.arc(cx, cy, 3, 0, Math.PI * 2); g.fill();
    } else if (themeIdx === 4 && variant === 0) { // stage curtain folds
      g.fillStyle = '#a3456b';
      for (let k = 0; k < 5; k++) {
        const xx = bx + inset + 5 + k * (w - inset * 2 - 10) / 5;
        g.beginPath(); g.moveTo(xx, fy + 3); g.quadraticCurveTo(xx + 5, cy, xx, fy + fh - 3); g.lineTo(xx + 6, fy + fh - 3); g.quadraticCurveTo(xx + 11, cy, xx + 6, fy + 3); g.closePath(); g.fill();
      }
      g.strokeStyle = '#ffd166'; g.lineWidth = 1; g.beginPath(); g.moveTo(bx + inset, fy + 5); g.lineTo(bx + w - inset, fy + 5); g.stroke();
    } else if (themeIdx === 4 && variant === 1) { // spotlight lamp bank
      g.fillStyle = '#141d31'; g.fillRect(bx + inset + 4, fy + 5, w - inset * 2 - 8, fh - 10);
      for (let k = 0; k < 3; k++) {
        const xx = bx + inset + 12 + k * (w - inset * 2 - 24) / 3;
        g.fillStyle = k % 2 ? '#fff1b7' : '#f7d46b'; g.beginPath(); g.arc(xx, fy + 9, 3.5, 0, Math.PI * 2); g.fill();
        g.globalAlpha = .24; g.fillStyle = '#fff4bd'; g.beginPath(); g.moveTo(xx - 2, fy + 12); g.lineTo(xx - 7, fy + fh - 8); g.lineTo(xx + 7, fy + fh - 8); g.closePath(); g.fill(); g.globalAlpha = 1;
      }
    } else if (themeIdx === 4) { // flight case with corner guards
      g.strokeStyle = '#d5bd85'; g.lineWidth = 2; g.strokeRect(bx + inset + 5, fy + 6, w - inset * 2 - 10, fh - 12);
      for (let s = -1; s <= 1; s += 2) for (let q = -1; q <= 1; q += 2) {
        g.fillStyle = '#f1d78c'; g.fillRect(cx + s * (w * .5 - inset - 5) - 2, cy + q * (h * .5 - 10) - 2, 4, 4);
      }
    } else if (themeIdx === 5 && variant === 0) { // brass gear housing
      const r = Math.min(w, h) * .31;
      g.save(); g.translate(cx, cy);
      g.fillStyle = '#b28b42';
      for (let k = 0; k < 12; k++) { g.save(); g.rotate(k * Math.PI / 6); g.fillRect(-2.2, -r - 3, 4.4, 7); g.restore(); }
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#263746'; g.beginPath(); g.arc(0, 0, r * .56, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#f5d77f'; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, r * .78, 0, Math.PI * 2); g.stroke();
      g.restore();
    } else if (themeIdx === 5 && variant === 1) { // hourglass
      g.strokeStyle = '#efcf78'; g.lineWidth = 2.5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx - w * .2, fy + 5); g.lineTo(cx + w * .2, fy + 5); g.moveTo(cx - w * .2, fy + fh - 5); g.lineTo(cx + w * .2, fy + fh - 5);
      g.moveTo(cx - w * .16, fy + 7); g.quadraticCurveTo(cx - 1, cy, cx + 1, cy); g.quadraticCurveTo(cx + w * .16, fy + fh - 7, cx + w * .16, fy + fh - 7);
      g.moveTo(cx + w * .16, fy + 7); g.quadraticCurveTo(cx + 1, cy, cx - 1, cy); g.quadraticCurveTo(cx - w * .16, fy + fh - 7, cx - w * .16, fy + fh - 7); g.stroke();
      g.fillStyle = '#7ee8f2'; g.beginPath(); g.moveTo(cx - 6, cy + 2); g.lineTo(cx + 6, cy + 2); g.lineTo(cx + 8, fy + fh - 7); g.lineTo(cx - 8, fy + fh - 7); g.closePath(); g.fill();
    } else { // clock plinth and pendulum
      g.fillStyle = '#121d2c'; g.beginPath(); g.arc(cx, fy + 12, Math.min(13, w * .16), 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#f0d477'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, fy + 12, Math.min(10, w * .13), 0, Math.PI * 2); g.stroke();
      const swing = Math.sin(time * 2.4 + (o.id || 0)) * .45;
      g.strokeStyle = '#f7e6a4'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, fy + 20); g.lineTo(cx + Math.sin(swing) * 7, fy + fh - 8); g.stroke();
      g.fillStyle = accent; g.beginPath(); g.arc(cx + Math.sin(swing) * 7, fy + fh - 7, 3.5, 0, Math.PI * 2); g.fill();
    }
    // Palette-coloured edge rivets and top glint tie the props to their stage.
    g.fillStyle = accent;
    for (let s = -1; s <= 1; s += 2) {
      g.beginPath(); g.arc(cx + s * (w * .5 - 5), by + h - 6, 1.8, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = .42; g.strokeStyle = '#ffffff'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(bx + 4, by + 1); g.lineTo(bx + w - 5, by + 1); g.stroke();
    g.restore();
  }
  // 2.5D 障碍物：永久地形块 / 首领召唤的临时屏障 / 可破坏落石
  function drawObstacle(g, o, cx, cy, themeIdx, time) {
    if (o.kind === 'rock') { drawRock(g, o, cx, cy, time); return; }
    const th = THEMES[themeIdx] || THEMES[0];
    const w = o.w, h = o.h;
    const summon = o.kind === 'summon';
    const col = summon ? (o.color || '#ffd166') : th.accent;
    if (!summon) { drawTerrainObstacle(g, o, cx, cy, themeIdx, time); return; }
    g.save();
    // 脚底阴影
    g.fillStyle = 'rgba(3,6,16,.4)';
    g.beginPath(); g.ellipse(cx + 4, cy + h / 2 + 4, w * 0.56, Math.max(6, h * 0.16), 0, 0, Math.PI * 2); g.fill();
    const topH = Math.min(26, Math.max(10, h * 0.3));
    const bx = cx - w / 2, by = cy - h / 2;
    // 顶面
    g.fillStyle = summon ? 'rgba(30,26,48,.95)' : '#3b4462';
    if (g.roundRect) { g.beginPath(); g.roundRect(bx, by - topH, w, topH + 8, 6); g.fill(); }
    else g.fillRect(bx, by - topH, w, topH + 8);
    // 正面
    const grd = g.createLinearGradient(0, by, 0, by + h);
    if (summon) { grd.addColorStop(0, shadeHex(col, 0.52)); grd.addColorStop(1, shadeHex(col, 0.26)); }
    else { grd.addColorStop(0, '#3a4160'); grd.addColorStop(1, '#232942'); }
    g.fillStyle = grd;
    if (g.roundRect) { g.beginPath(); g.roundRect(bx, by, w, h, 7); g.fill(); }
    else g.fillRect(bx, by, w, h);
    // 顶部亮边与边框
    g.strokeStyle = summon ? col : 'rgba(255,255,255,.25)';
    g.lineWidth = summon ? 2.5 : 1.5;
    g.globalAlpha = summon ? (0.65 + 0.3 * Math.sin(time * 7)) : 0.7;
    if (g.roundRect) { g.beginPath(); g.roundRect(bx, by, w, h, 7); g.stroke(); }
    else g.strokeRect(bx, by, w, h);
    g.globalAlpha = 1;
    // 主题纹饰：召唤屏障带警示斜纹和剩余时间条
    if (summon) {
      g.save();
      if (g.roundRect) { g.beginPath(); g.roundRect(bx + 2, by + 2, w - 4, h - 4, 5); g.clip(); }
      g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 5;
      for (let k = -h; k < w + h; k += 18) { g.beginPath(); g.moveTo(bx + k, by + h); g.lineTo(bx + k + h, by); g.stroke(); }
      g.restore();
      // 召唤书墙与提词回廊同主题；其他临时屏障也保留所属地图的设备/材质纹记。
      if (themeIdx === 1) {
        g.fillStyle = 'rgba(250,229,185,.82)';
        for (let k = 0; k < 3; k++) {
          const px = bx + 8 + k * Math.max(12, (w - 20) / 3);
          g.fillRect(px, by + 8, Math.max(7, w * .17), h - 16);
          g.strokeStyle = 'rgba(75,49,41,.75)'; g.lineWidth = 1;
          for (let line = 0; line < 3; line++) { g.beginPath(); g.moveTo(px + 2, by + 14 + line * 8); g.lineTo(px + Math.max(7, w * .17) - 2, by + 14 + line * 8); g.stroke(); }
        }
      } else if (themeIdx === 2) {
        g.fillStyle = 'rgba(20,34,52,.75)';
        for (let k = 0; k < 3; k++) { g.fillRect(bx + 8, by + 8 + k * Math.max(10, h / 4), w - 16, 5); g.fillStyle = k % 2 ? '#7ee0ff' : 'rgba(20,34,52,.75)'; g.beginPath(); g.arc(bx + w - 12, by + 10 + k * Math.max(10, h / 4), 2, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(20,34,52,.75)'; }
      } else {
        g.globalAlpha = .72; g.strokeStyle = col; g.lineWidth = 1.5;
        for (let k = 0; k < 3; k++) {
          const yy = by + 10 + k * Math.max(10, h / 4);
          g.beginPath(); g.moveTo(bx + 8, yy); g.lineTo(bx + w * .38, yy); g.lineTo(bx + w * .55, yy + 5); g.lineTo(bx + w - 8, yy + 5); g.stroke();
        }
        g.globalAlpha = 1;
      }
      const ratio = clamp((o.ttl || 0) / (o.maxTtl || 1), 0, 1);
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(bx + 6, by - topH - 8, w - 12, 4);
      g.fillStyle = col; g.fillRect(bx + 6, by - topH - 8, (w - 12) * ratio, 4);
    } else {
      // 地形块：石砖/台面纹理
      g.fillStyle = 'rgba(255,255,255,.08)';
      g.fillRect(bx + 8, by + 6, w - 16, 2.5);
      g.fillStyle = 'rgba(0,0,0,.22)';
      g.fillRect(bx + 8, by + h - 10, w - 16, 3);
      g.fillStyle = 'rgba(255,255,255,.06)';
      g.beginPath(); g.arc(bx + w * 0.3, by + h * 0.45, 3, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(bx + w * 0.7, by + h * 0.62, 2.5, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  // 2.5D 贴地阴影（y 为脚底位置）
  function drawShadow(g, x, y, rx) {
    const ry = Math.max(3, rx * 0.34);
    g.save();
    g.fillStyle = 'rgba(4,8,22,.16)';
    g.beginPath(); g.ellipse(x, y, rx * 1.22, ry * 1.3, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(4,8,22,.42)';
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  function dmgFontSize(v, crit) {
    let s = v < 25 ? 15 : v < 100 ? 19 : v < 400 ? 24 : v < 1500 ? 30 : 36;
    if (crit) s += 6;
    return s;
  }
  function drawDamageTexts(g, sx, sy) {
    const arr = run && run.damageTexts;
    if (!arr || !arr.length) return;
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (let i = 0; i < arr.length; i++) {
      const d = arr[i];
      const prog = clamp(d.t / d.dur, 0, 1);
      const alpha = prog < 0.65 ? 1 : 1 - (prog - 0.65) / 0.35;
      const size = dmgFontSize(d.v, d.crit);
      // 出现瞬间放大再回落，打击感更强
      const pop = 1 + 0.6 * Math.max(0, 1 - prog * 5);
      g.globalAlpha = alpha;
      g.font = '900 ' + Math.round(size * pop) + 'px "Microsoft YaHei", sans-serif';
      const x = sx(d.x), y = sy(d.y) - prog * 20;
      const label = (d.player ? '-' : '') + d.v + (d.crit ? '!' : '');
      g.lineWidth = Math.max(3, Math.round(size * 0.24));
      g.strokeStyle = 'rgba(10,14,32,.9)';
      if (d.crit) { g.shadowColor = 'rgba(255,180,60,.85)'; g.shadowBlur = 10; }
      g.strokeText(label, x, y);
      g.fillStyle = d.player ? '#ff5f7e' : (d.crit ? '#ffd166' : '#ffffff');
      g.fillText(label, x, y);
      g.shadowBlur = 0;
    }
    g.restore();
  }
  // 机制地面层：延迟爆炸预警 / 冲锋蓄力红线（首领与精英词缀）
  function drawMechanics(g, run, sx, sy) {
    const t = run.time;
    const hazards = run.hazards || [];
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      const x = sx(h.x), y = sy(h.y);
      const col = h.color || '#ff6b6b';
      if (h.kind === 'cone') {
        // 正面扇形锥击：预警半透明扇形 → 亮起
        const ox = sx(h.x), oy = sy(h.y);
        g.save();
        g.beginPath();
        g.moveTo(ox, oy);
        g.arc(ox, oy, h.range || 160, h.angle - (h.arc || 0.8), h.angle + (h.arc || 0.8));
        g.closePath();
        if (h.warm > 0) {
          const blink = 0.35 + 0.55 * Math.abs(Math.sin(t * 18));
          g.globalAlpha = blink * 0.2; g.fillStyle = col; g.fill();
          g.globalAlpha = blink; g.strokeStyle = col; g.lineWidth = 2.5; g.setLineDash([10, 7]); g.stroke();
        } else {
          g.globalAlpha = 0.45; g.fillStyle = col; g.fill();
          g.globalAlpha = 0.95; g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke();
        }
        g.restore();
        continue;
      }
      if (h.kind === 'orb') {
        // 环绕光球（红边提示敌方危险物）
        g.save();
        g.shadowColor = 'rgba(255,40,80,.75)'; g.shadowBlur = 12;
        g.fillStyle = col; g.beginPath(); g.arc(x, y, h.r || 13, 0, Math.PI * 2); g.fill();
        g.shadowBlur = 0;
        g.lineWidth = 3; g.strokeStyle = '#ff2448'; g.stroke();
        g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(x - (h.r || 13) * 0.25, y - (h.r || 13) * 0.25, 3, 0, Math.PI * 2); g.fill();
        g.restore();
        continue;
      }
      if (h.kind === 'donut') {
        // 安全内圈环形爆炸：外圈伤害带 + 绿色安全内圈
        g.save();
        const inner = h.inner || 90, outer = h.outer || 240;
        const annulus = () => {
          g.beginPath();
          g.arc(x, y, outer, 0, Math.PI * 2);
          g.arc(x, y, inner, 0, Math.PI * 2, true);
          g.closePath();
        };
        if (h.warm > 0) {
          const blink = 0.35 + 0.55 * Math.abs(Math.sin(t * 16));
          g.globalAlpha = blink * 0.22; g.fillStyle = col; annulus(); g.fill();
          g.globalAlpha = blink; g.strokeStyle = col; g.lineWidth = 3; g.setLineDash([12, 8]); g.lineDashOffset = -t * 40;
          g.beginPath(); g.arc(x, y, outer, 0, Math.PI * 2); g.stroke();
          g.beginPath(); g.arc(x, y, inner, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
        } else {
          g.globalAlpha = 0.5; g.fillStyle = col; annulus(); g.fill();
          g.globalAlpha = 0.95; g.strokeStyle = '#ffffff'; g.lineWidth = 3;
          g.beginPath(); g.arc(x, y, outer, 0, Math.PI * 2); g.stroke();
          g.beginPath(); g.arc(x, y, inner, 0, Math.PI * 2); g.stroke();
        }
        // 安全内圈绿色提示
        g.globalAlpha = 0.7 + 0.25 * Math.sin(t * 6);
        g.strokeStyle = '#8ef0a5'; g.lineWidth = 2.5; g.setLineDash([6, 6]);
        g.beginPath(); g.arc(x, y, inner, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        g.restore();
        continue;
      }
      if (h.kind === 'lanes') {
        // 横/竖全场光带：预警闪烁 → 亮起伤害
        const ax0 = sx(0), ax1 = sx(ARENA_W), ay0 = sy(0), ay1 = sy(ARENA_H);
        const half = (h.width || 46) / 2;
        g.save();
        const active = h.warm <= 0;
        if (!active) {
          const blink = 0.35 + 0.55 * Math.abs(Math.sin(t * 16));
          g.globalAlpha = blink * 0.2; g.fillStyle = '#ff2448';
          if (h.orient === 'h') g.fillRect(ax0, sy(h.pos) - half, ax1 - ax0, half * 2);
          else g.fillRect(sx(h.pos) - half, ay0, half * 2, ay1 - ay0);
          g.globalAlpha = blink; g.strokeStyle = '#ff2448'; g.lineWidth = 3; g.setLineDash([18, 12]); g.lineDashOffset = -t * 60;
          g.beginPath();
          if (h.orient === 'h') { g.moveTo(ax0, sy(h.pos) - half); g.lineTo(ax1, sy(h.pos) - half); g.moveTo(ax0, sy(h.pos) + half); g.lineTo(ax1, sy(h.pos) + half); }
          else { g.moveTo(sx(h.pos) - half, ay0); g.lineTo(sx(h.pos) - half, ay1); g.moveTo(sx(h.pos) + half, ay0); g.lineTo(sx(h.pos) + half, ay1); }
          g.stroke(); g.setLineDash([]);
        } else {
          g.globalAlpha = 0.32 + 0.08 * Math.sin(t * 30); g.fillStyle = col;
          if (h.orient === 'h') g.fillRect(ax0, sy(h.pos) - half, ax1 - ax0, half * 2);
          else g.fillRect(sx(h.pos) - half, ay0, half * 2, ay1 - ay0);
          g.globalAlpha = 0.9; g.strokeStyle = '#ffffff'; g.lineWidth = 2.5;
          g.beginPath();
          if (h.orient === 'h') { g.moveTo(ax0, sy(h.pos) - half); g.lineTo(ax1, sy(h.pos) - half); g.moveTo(ax0, sy(h.pos) + half); g.lineTo(ax1, sy(h.pos) + half); }
          else { g.moveTo(sx(h.pos) - half, ay0); g.lineTo(sx(h.pos) - half, ay1); g.moveTo(sx(h.pos) + half, ay0); g.lineTo(sx(h.pos) + half, ay1); }
          g.stroke();
        }
        g.restore();
        continue;
      }
      if (h.kind === 'beam') {
        const ex = x + Math.cos(h.angle) * h.len, ey = y + Math.sin(h.angle) * h.len;
        g.save();
        if (h.warm > 0) {
          // 预警：闪烁的细线与危险带边界
          const blink = 0.35 + 0.55 * Math.abs(Math.sin(t * 16));
          g.globalAlpha = blink * 0.55;
          g.strokeStyle = col; g.lineWidth = (h.width || 16) * 1.4;
          g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
          g.globalAlpha = blink;
          g.lineWidth = 2; g.setLineDash([12, 8]); g.lineDashOffset = -t * 40;
          g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
          g.setLineDash([]);
          g.beginPath(); g.arc(x, y, 14 + 4 * Math.sin(t * 12), 0, Math.PI * 2); g.stroke();
        } else {
          // 激活：外层辉光 + 内层亮芯
          g.lineCap = 'round';
          g.globalAlpha = 0.26; g.strokeStyle = col; g.lineWidth = (h.width || 16) * 2.6;
          g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
          g.globalAlpha = 0.68; g.lineWidth = (h.width || 16) * 1.3;
          g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
          g.globalAlpha = 0.95; g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(3, (h.width || 16) * 0.35);
          g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
          g.globalAlpha = 0.5; g.strokeStyle = col; g.lineWidth = 4;
          g.beginPath(); g.arc(x, y, 22 + 5 * Math.sin(t * 20), 0, Math.PI * 2); g.stroke();
          // Five low-alpha light beads travel along the active core; warning phase above stays untouched.
          for (let k = 0; k < 5; k++) {
            const u = (run.time * .72 + k * .21 + (h.ownerId || 0) * .013) % 1;
            const px = x + (ex - x) * u, py = y + (ey - y) * u;
            const sz = 1.6 + (k % 2) * .6;
            g.globalAlpha = .3 + .28 * (1 - u); g.fillStyle = '#fff9df';
            g.beginPath(); g.arc(px, py, sz, 0, Math.PI * 2); g.fill();
            g.globalAlpha = .34; g.strokeStyle = col; g.lineWidth = 1;
            g.beginPath(); g.moveTo(px - Math.cos(h.angle + Math.PI / 2) * 4, py - Math.sin(h.angle + Math.PI / 2) * 4);
            g.lineTo(px + Math.cos(h.angle + Math.PI / 2) * 4, py + Math.sin(h.angle + Math.PI / 2) * 4); g.stroke();
          }
        }
        g.restore();
        continue;
      }
      if (h.kind === 'shock') {
        g.save();
        if (h.warm > 0) {
          // 预警：外圈危险边界 + 本体蓄力环
          const blink = 0.4 + 0.5 * Math.abs(Math.sin(t * 14));
          g.globalAlpha = 0.12; g.fillStyle = col;
          g.beginPath(); g.arc(x, y, h.r1, 0, Math.PI * 2); g.fill();
          g.globalAlpha = blink; g.strokeStyle = col; g.lineWidth = 2.5;
          g.setLineDash([10, 7]); g.lineDashOffset = -t * 32;
          g.beginPath(); g.arc(x, y, h.r1, 0, Math.PI * 2); g.stroke();
          g.setLineDash([]);
          g.beginPath(); g.arc(x, y, h.r0 + 6 * Math.sin(t * 12), 0, Math.PI * 2); g.stroke();
        } else {
          const prog = clamp(1 - h.dur / (h.maxDur || 0.6), 0, 1);
          const rad = h.r0 + (h.r1 - h.r0) * prog;
          g.globalAlpha = 0.75 * (1 - prog * 0.55);
          g.strokeStyle = col; g.lineWidth = 12;
          g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.stroke();
          g.globalAlpha = 0.7; g.strokeStyle = '#ffffff'; g.lineWidth = 3;
          g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.stroke();
          g.globalAlpha = 0.09; g.fillStyle = col;
          g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
        }
        g.restore();
        continue;
      }
      if (h.kind === 'rockfall') {
        // 落石预警：地面目标圈 + 从高处坠落的巨石（2.5D）
        const k = clamp(h.timer / (h.total || 1), 0, 1);
        const size = h.size || 50;
        g.save();
        const blink = 0.4 + 0.5 * Math.abs(Math.sin(t * 16));
        // 地面落点圈（透视椭圆）
        g.globalAlpha = blink * 0.28; g.fillStyle = '#ff5f7e';
        g.beginPath(); g.ellipse(x, y, h.r, h.r * 0.6, 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = blink; g.strokeStyle = '#ff5f7e'; g.lineWidth = 2.5;
        g.setLineDash([9, 7]); g.lineDashOffset = -t * 44;
        g.beginPath(); g.ellipse(x, y, h.r, h.r * 0.6, 0, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        g.globalAlpha = blink * .4; g.strokeStyle = '#ffc4a0'; g.lineWidth = 1.4;
        for (let k = 0; k < 5; k++) {
          const a = k * Math.PI * 2 / 5 + (h.x + h.y) * .003;
          const r0 = h.r * (.2 + (k % 2) * .12), r1 = h.r * (.58 + (k % 3) * .06);
          g.beginPath(); g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0 * .6);
          g.lineTo(x + Math.cos(a + .08) * (r0 + r1) * .5, y + Math.sin(a + .08) * (r0 + r1) * .3);
          g.lineTo(x + Math.cos(a - .05) * r1, y + Math.sin(a - .05) * r1 * .6); g.stroke();
        }
        // 落点收缩提示
        g.globalAlpha = blink * 0.9; g.strokeStyle = '#ffffff'; g.lineWidth = 2;
        g.beginPath(); g.ellipse(x, y, h.r * (0.3 + 0.7 * k), h.r * 0.6 * (0.3 + 0.7 * k), 0, 0, Math.PI * 2); g.stroke();
        // 石块本体：高度随倒计时下降
        const drop = k * 170;
        const sc = 1 - k * 0.22;
        const rw = size * sc, rh = size * 0.84 * sc;
        g.globalAlpha = 1;
        g.fillStyle = 'rgba(3,6,16,.35)';
        g.beginPath(); g.ellipse(x, y + 4, rw * 0.6 * (1.2 - k * 0.45), rh * 0.24, 0, 0, Math.PI * 2); g.fill();
        drawRock(g, { w: rw, h: rh, seed: Math.round(h.x + h.y), hp: 1, maxHp: 1, flash: 0 }, x, y - drop, t, true);
        g.restore();
        continue;
      }
      if (h.kind === 'frostfloor') {
        // 冰霜地板：预警凝冰 → 生效的 2.5D 冰面
        g.save();
        const active = h.warm <= 0;
        const rx = h.r, ry = h.r * 0.66;
        if (!active) {
          const blink = 0.4 + 0.5 * Math.abs(Math.sin(t * 14));
          g.globalAlpha = blink * 0.25; g.fillStyle = '#9fe8ff';
          g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
          g.globalAlpha = blink; g.strokeStyle = '#dff8ff'; g.lineWidth = 2.5;
          g.setLineDash([10, 8]); g.lineDashOffset = -t * 36;
          g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.stroke();
          g.setLineDash([]);
          g.globalAlpha = blink * 0.9; g.fillStyle = '#ffffff';
          g.font = 'bold 14px "Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText('❄', x, y);
        } else {
          const remain = clamp(h.dur / (h.maxDur || 1), 0, 1);
          const grd = g.createRadialGradient(x, y, 6, x, y, rx);
          grd.addColorStop(0, 'rgba(230,250,255,.92)');
          grd.addColorStop(0.6, 'rgba(150,225,255,.72)');
          grd.addColorStop(1, 'rgba(110,200,255,.45)');
          g.globalAlpha = 0.92; g.fillStyle = grd;
          g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
          g.globalAlpha = 1; g.strokeStyle = '#ffffff'; g.lineWidth = 2.5;
          g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.stroke();
          // 冰裂纹
          g.globalAlpha = 0.75; g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.5;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + 0.3;
            const r2 = rx * (0.35 + ((i * 37) % 50) / 120);
            g.beginPath();
            g.moveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 5);
            g.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2 * 0.66);
            g.stroke();
          }
          // 飘落雪花
          g.globalAlpha = 0.9; g.fillStyle = '#ffffff'; g.font = '13px sans-serif';
          g.textAlign = 'center'; g.textBaseline = 'middle';
          for (let i = 0; i < 6; i++) {
            const a = i * 1.05 + t * 0.5;
            const rr3 = rx * (0.4 + (i % 3) * 0.2);
            g.fillText('❄', x + Math.cos(a) * rr3, y + Math.sin(a) * rr3 * 0.66);
          }
          // 剩余时间弧
          g.globalAlpha = 0.9; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3;
          g.beginPath(); g.ellipse(x, y, rx + 4, ry + 3, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remain); g.stroke();
        }
        g.restore();
        continue;
      }
      const k = clamp(h.timer / (h.total || 1), 0, 1);
      g.save();
      // 固定危险区底色 + 呼吸闪烁
      g.fillStyle = col;
      g.globalAlpha = 0.13 + 0.07 * Math.sin(t * 14);
      g.beginPath(); g.arc(x, y, h.r, 0, Math.PI * 2); g.fill();
      // 倒计时收缩块：时间越少圈越小，归零即爆炸
      g.globalAlpha = 0.3;
      g.beginPath(); g.arc(x, y, h.r * k, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.95;
      g.strokeStyle = col; g.lineWidth = 2.5;
      g.setLineDash([7, 5]); g.lineDashOffset = -t * 30;
      g.beginPath(); g.arc(x, y, h.r, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      g.restore();
    }
    // 自爆小怪的引信圈
    const arr = run.enemies;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (!e.fuseOn || e.hp <= 0 || e.dead) continue;
      const x = sx(e.x), y = sy(e.y);
      const k = clamp(1 - (e.fuseT || 0) / 0.55, 0, 1);
      g.save();
      g.globalAlpha = 0.28 + 0.25 * Math.abs(Math.sin(t * 24));
      g.fillStyle = '#ff8a5c';
      g.beginPath(); g.arc(x, y, 62, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.95; g.strokeStyle = '#ff5f3c'; g.lineWidth = 3;
      g.setLineDash([8, 6]); g.lineDashOffset = -t * 50;
      g.beginPath(); g.arc(x, y, 62, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      g.strokeStyle = '#ffffff'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, 62 * k, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
    // 冲锋蓄力：方向红线 + 落点圈 + !! 警示
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e.chargeState !== 1 || e.hp <= 0 || e.dead) continue;
      const x = sx(e.x), y = sy(e.y);
      const len = (e.chargeSpd || 0) * (e.chargeDur || 0);
      const ex = x + e.chargeVx * len, ey = y + e.chargeVy * len;
      const blink = 0.4 + 0.6 * Math.abs(Math.sin(t * 18));
      g.save();
      g.globalAlpha = blink;
      g.strokeStyle = e.boss ? '#ff5f7e' : '#ff9c5c';
      g.lineWidth = e.boss ? 7 : 4.5;
      g.setLineDash([13, 9]); g.lineDashOffset = -t * 46;
      g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
      g.setLineDash([]);
      g.lineWidth = 3;
      g.beginPath(); g.arc(ex, ey, e.boss ? 24 : 15, 0, Math.PI * 2); g.stroke();
      g.restore();
      if (e.boss) {
        g.save();
        g.globalAlpha = blink;
        g.fillStyle = '#ff5f7e';
        g.font = '900 24px "Microsoft YaHei",sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 5; g.strokeStyle = 'rgba(10,14,32,.85)';
        g.strokeText('!!', x, y - e.r - 34);
        g.fillText('!!', x, y - e.r - 34);
        g.restore();
      }
    }
  }
  // ---------- 2.5D 形象：武器剑体 / 首领剪影 / 小怪表情 / 寒冰特效 ----------
  // 竹光剑：刀身沿 -y 方向，柄在 +y 端（供斩击特效与卡牌图标复用）
  function drawSword25D(g, len, wide) {
    const w = wide || Math.max(4, len * 0.11);
    const bg = g.createLinearGradient(-w, 0, w, 0);
    bg.addColorStop(0, '#9fc6da'); bg.addColorStop(0.4, '#f8feff'); bg.addColorStop(1, '#b9d8e8');
    g.fillStyle = bg;
    g.beginPath();
    g.moveTo(0, -len / 2);
    g.lineTo(w * 0.9, -len / 2 + len * 0.13);
    g.lineTo(w * 0.7, len / 2 - len * 0.22);
    g.lineTo(-w * 0.7, len / 2 - len * 0.22);
    g.lineTo(-w * 0.9, -len / 2 + len * 0.13);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = Math.max(1, len * 0.015); g.stroke();
    g.fillStyle = '#ffd166';
    g.fillRect(-w * 1.7, len / 2 - len * 0.24, w * 3.4, Math.max(3, len * 0.05));
    g.fillStyle = '#2c3352';
    g.fillRect(-w * 0.5, len / 2 - len * 0.19, w, len * 0.19);
    g.fillStyle = '#8fd8ff';
    g.fillRect(-w * 0.68, len / 2 - len * 0.03, w * 1.36, Math.max(2, len * 0.035));
  }
  function drawSlashEffect(g, fx, sx, sy) {
    const delay = fx.visualDelay || 0;
    if (fx.t < delay) return;
    const age = Math.max(0, fx.t - delay);
    const prog = clamp(age / (fx.visualDur || fx.dur), 0, 1);
    if (prog >= 1) return;
    const burst = easeOutCubic(Math.min(1, prog * 1.28));
    const recover = prog > 0.72 ? easeOutBack((prog - 0.72) / 0.28) : 0;
    const rr = fx.range * (0.58 + burst * 0.44 + recover * 0.025) * (fx.heavySweep ? 1.12 : 1);
    const arc = fx.arc * (0.14 + burst * 0.86);
    const x = sx(fx.x), y = sy(fx.y);
    g.save();
    g.translate(x, y); g.rotate(fx.angle); g.scale(1, 0.43); g.translate(-fx.range * 0.2, 0);
    g.lineCap = 'round';
    if (fx.whirl) {
      // 三道偏心风痕压成地面椭圆，近侧更亮。
      for (let k = 0; k < 3; k++) {
        g.globalAlpha = (0.34 - k * 0.07) * (1 - prog);
        g.strokeStyle = k === 1 ? '#ffffff' : (fx.color || '#b7f0a8');
        g.lineWidth = 8 - k * 2;
        const radius = rr * (0.48 + k * 0.18);
        const spin = burst * 4.5;
        g.beginPath(); g.ellipse(0, 0, radius, radius * 0.78, spin, -1.05, 1.38); g.stroke();
        g.beginPath(); g.ellipse(0, 0, radius, radius * 0.78, spin + Math.PI, 1.9, 4.25); g.stroke();
      }
      for (let s = 0; s < 3; s++) {
        const a = (s / 3) * Math.PI * 2 + burst * 5.2;
        g.save();
        g.translate(Math.cos(a) * rr * 0.78, Math.sin(a) * rr * 0.34);
        g.rotate(a + Math.PI);
        g.globalAlpha = (0.9 - s * 0.12) * (1 - prog * 0.65);
        drawSword25D(g, Math.min(64, fx.range * 0.58), Math.max(3, fx.range * 0.045));
        g.restore();
      }
    } else {
      const start = -arc * 0.9, end = arc * 0.9;
      const glow = Math.max(0, 1 - prog * 0.88);
      g.globalAlpha = 0.27 * glow; g.strokeStyle = fx.color || '#9ef0c7'; g.lineWidth = 18;
      g.beginPath(); g.arc(0, 0, rr * 0.84, start, end); g.stroke();
      g.globalAlpha = 0.84 * glow; g.strokeStyle = fx.color || '#9ef0c7'; g.lineWidth = fx.heavySweep ? 9 : 7;
      g.beginPath(); g.arc(0, 0, rr * 0.84, start, end); g.stroke();
      g.globalAlpha = 0.92 * glow; g.strokeStyle = '#ffffff'; g.lineWidth = 2.2;
      g.beginPath(); g.arc(0, 0, rr * 0.84, start, end); g.stroke();
      // 剑体沿肩侧偏心扫出；起手短促，末端微过冲后收光。
      const localA = (burst * 2 - 1) * arc * 0.82 + (1 - prog) * 0.12;
      g.save();
      g.translate(Math.cos(localA) * rr * 0.76, Math.sin(localA) * rr * 0.76);
      g.rotate(localA + Math.PI);
      g.globalAlpha = 0.95 * glow;
      drawSword25D(g, Math.min(fx.heavySweep ? 116 : 92, fx.range * (fx.heavySweep ? 0.86 : 0.72)), Math.max(4, fx.range * 0.052));
      g.restore();
    }
    g.restore();
  }
  function drawOrbitSword(g, x, y, angle, farSide) {
    const k = farSide ? 0.9 : 1;
    g.save(); g.translate(x, y); g.rotate(angle + Math.PI / 2); g.globalAlpha = farSide ? 0.68 : 1;
    g.fillStyle = '#8fd8ff';
    g.beginPath(); g.ellipse(0, 0, 5.5 * k, 17 * k, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d9f4ff';
    g.beginPath(); g.moveTo(0, -22 * k); g.lineTo(5 * k, -2 * k); g.lineTo(2 * k, 13 * k); g.lineTo(-2 * k, 13 * k); g.lineTo(-5 * k, -2 * k); g.closePath(); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 1.1; g.stroke();
    g.fillStyle = '#ffd166'; g.fillRect(-7 * k, 10 * k, 14 * k, 3 * k);
    g.fillStyle = '#8fd8ff'; g.fillRect(-2 * k, 13 * k, 4 * k, 7 * k);
    g.restore();
  }
  function drawOrbitBird(g, x, y, farSide, angle, phase, worldX, worldY) {
    const size = farSide ? 0.78 : 1;
    const t = run ? run.time : 0;
    const bob = Math.sin(t * 9 + phase * 2.1) * (farSide ? 1.25 : 2.1);
    const flap = Math.sin(t * 18 + phase * 2.7);
    // Keep the sticker-like front view, with a small deterministic bank toward its tangent.
    const bank = Math.sin((angle || 0) + Math.PI / 2) * .12 + Math.sin(t * 2.6 + phase) * .035;
    let peck = 0;
    if (run && run.enemies) {
      for (let i = 0; i < run.enemies.length; i++) {
        const e = run.enemies[i];
        if (e.hp <= 0 || e.dead || !(e.orbitCd > 0)) continue;
        const dx = e.x - worldX, dy = e.y - worldY;
        if (dx * dx + dy * dy < (e.r + 28) * (e.r + 28)) peck = Math.max(peck, clamp(e.orbitCd / 0.5, 0, 1));
      }
    }
    g.save();
    // 阴影投影固定在轨道接触点；身体升高时投影稍缩，但不随 bob 上移。
    g.globalAlpha = farSide ? 0.12 : 0.2;
    g.fillStyle = '#07101f';
    g.beginPath(); g.ellipse(x, y + 8, 14 * size * (1 - bob * 0.025), 3.8 * size, 0, 0, Math.PI * 2); g.fill();
    g.translate(x, y - bob);
    g.rotate(bank - peck * .07);
    g.scale(size, size);
    g.globalAlpha = farSide ? 0.76 : 1;
    // Short, light motion streaks follow the real tangent; the projected shadow stays anchored.
    const tangent = (angle || 0) + Math.PI / 2;
    g.globalAlpha *= .23; g.strokeStyle = '#c9e6f4'; g.lineWidth = 1.4; g.lineCap = 'round';
    for (let k = 0; k < 2; k++) {
      const back = 13 + k * 4;
      g.beginPath(); g.moveTo(-Math.cos(tangent) * back, -Math.sin(tangent) * back * .5 + k * 2);
      g.lineTo(-Math.cos(tangent) * (back + 5), -Math.sin(tangent) * (back + 5) * .5 + k * 2); g.stroke();
    }
    // Three rounded tail feathers fan below the body.
    g.globalAlpha = farSide ? .72 : .92; g.fillStyle = '#5c748e';
    for (let k = -1; k <= 1; k++) {
      g.save(); g.translate(k * 3.4, 8); g.rotate(k * .12);
      g.beginPath(); g.ellipse(0, 2, 3.3, 6.2, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // Paired side wings flap while remaining visible around the round body silhouette.
    for (let s = -1; s <= 1; s += 2) {
      g.save(); g.translate(s * 8.5, 1); g.rotate(s * (.12 + flap * .28 + peck * .18));
      const wg = g.createLinearGradient(0, -6, s * 7, 7);
      wg.addColorStop(0, '#b8c9d9'); wg.addColorStop(.55, '#8299b1'); wg.addColorStop(1, '#4e6681');
      g.fillStyle = wg;
      g.beginPath(); g.ellipse(s * 1.4, s * 2.3, 6.4, 8, s * -.2, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(230,244,255,.7)'; g.lineWidth = .9; g.stroke();
      g.globalAlpha *= .62; g.strokeStyle = '#e2eff8'; g.lineWidth = .7;
      for (let f = 0; f < 3; f++) {
        g.beginPath(); g.moveTo(s * 1, s * (1 + f * 1.2)); g.lineTo(s * (5 + f * .6), s * (3 + f * 1.7)); g.stroke();
      }
      g.restore();
    }
    // Chubby gray-blue body: bright crown, shaded rim and a pale belly patch.
    const body = g.createRadialGradient(-5, -6, 1, 1, 2, 19);
    body.addColorStop(0, '#dbe6ef'); body.addColorStop(.34, '#a7b9cc'); body.addColorStop(.72, '#788fa8'); body.addColorStop(1, '#455e79');
    g.fillStyle = body;
    g.beginPath(); g.ellipse(0, 1, 14.5, 12.2, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(229,243,255,.84)'; g.lineWidth = 1.15; g.stroke();
    g.globalAlpha = .46; g.fillStyle = '#e9f2f8';
    g.beginPath(); g.ellipse(0, 6, 9.2, 5, 0, 0, Math.PI); g.fill();
    g.globalAlpha = 1;
    // Thick linked gold chain wraps the lower neck and reads at game scale.
    g.strokeStyle = '#98601f'; g.lineWidth = 4.4;
    g.beginPath(); g.arc(0, -3, 11, .13, 3.01); g.stroke();
    g.strokeStyle = '#dfa83c'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, -3, 10.2, .14, 3.0); g.stroke();
    g.fillStyle = '#ffdc78';
    for (let k = 0; k < 11; k++) {
      const a = .16 + k * .28;
      const cx = Math.cos(a) * 10.5, cy = -3 + Math.sin(a) * 10.5;
      g.beginPath(); g.ellipse(cx, cy, 1.8, 1.4, a * .5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#fff0ad'; g.lineWidth = .65; g.stroke();
    }
    // 头部和翘羽。
    const head = g.createRadialGradient(-2, -14, 1, 0, -8, 10);
    head.addColorStop(0, '#f0f5fa'); head.addColorStop(.56, '#aebfd0'); head.addColorStop(1, '#71879e');
    g.fillStyle = head; g.beginPath(); g.arc(0, -7.5, 8.3, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(240,248,255,.84)'; g.lineWidth = 0.9; g.stroke();
    g.strokeStyle = '#8fa7c0'; g.lineWidth = 1.8; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-2, -14); g.quadraticCurveTo(-4, -21, -8, -19); g.moveTo(1, -15); g.quadraticCurveTo(2, -22, -2, -21); g.moveTo(4, -14); g.quadraticCurveTo(8, -20, 6, -22); g.stroke();
    // Big front-facing sunglasses match the supplied pigeon reference; the beak remains visible below.
    g.fillStyle = '#101826';
    if (g.roundRect) { g.beginPath(); g.roundRect(-8, -11.2, 7.2, 5.6, 1.8); g.fill(); g.beginPath(); g.roundRect(.8, -11.2, 7.2, 5.6, 1.8); g.fill(); }
    else { g.fillRect(-8, -11.2, 7.2, 5.6); g.fillRect(.8, -11.2, 7.2, 5.6); }
    g.fillStyle = '#252f3d'; g.fillRect(-1, -9.2, 2, 1.1);
    g.strokeStyle = 'rgba(236,248,255,.88)'; g.lineWidth = .85;
    g.beginPath(); g.moveTo(-6.8, -10.2); g.lineTo(-3.2, -10.2); g.moveTo(2.2, -10.2); g.lineTo(5.8, -10.2); g.stroke();
    g.fillStyle = '#efb747'; g.beginPath(); g.moveTo(-2.2, -4.4); g.lineTo(2.2, -4.4); g.lineTo(0, -.7); g.closePath(); g.fill();
    // 命中时亮翅和短促啄击星芒，依据既有 orbitCd，不增加计时。
    if (peck > 0) {
      g.globalAlpha = peck * 0.85; g.strokeStyle = '#fff2b0'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(16, -8); g.lineTo(20, -11); g.moveTo(17, -4); g.lineTo(22, -4); g.moveTo(16, 0); g.lineTo(20, 3); g.stroke();
      g.globalAlpha = peck * 0.36; g.fillStyle = '#fff2b0'; g.beginPath(); g.arc(19, -4.5, 3 + peck * 2, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  function drawDepthProjectile(g, pr, sx, sy) {
    const x = sx(pr.x), y = sy(pr.y);
    const speed = Math.hypot(pr.vx, pr.vy) || 1;
    const dx = pr.vx / speed, dy = pr.vy / speed;
    const tail = clamp(13 + speed * 0.045, 18, 42) + pr.r;
    g.save();
    const grad = g.createLinearGradient(x, y, x - dx * tail, y - dy * tail);
    grad.addColorStop(0, pr.color || '#7ee081');
    grad.addColorStop(0.35, 'rgba(255,255,255,.62)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalAlpha = 0.74; g.strokeStyle = grad; g.lineWidth = Math.max(2, pr.r * 0.82); g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - dx * tail, y - dy * tail); g.stroke();
    g.globalAlpha = 1; g.translate(x, y); g.rotate(Math.atan2(dy, dx));
    g.fillStyle = pr.color || '#7ee081';
    g.beginPath(); g.ellipse(0, 0, pr.r * 1.28, pr.r * 0.78, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.3; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(pr.r * 0.32, -pr.r * 0.2, pr.r * 0.28, pr.r * 0.2, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  function drawEnemySprite(g, e, x, feet, spec) {
    if (!spec) return 0;
    const img = survImage(spec.path);
    if (!img || !img.complete || !img.naturalWidth) return 0;
    const h = e.elite ? clamp(e.r * 3.35, 62, 76) : clamp(e.r * 3.4, 42, 58);
    const w = h;
    const idle = e.stun > 0 || e.crystal || e.fuseOn || e.chargeState === 1;
    const fps = e.chargeState === 2 ? Math.max(8, spec.fps || 5) : (e.speed > 76 ? spec.fps || 5 : Math.min(4, spec.fps || 3));
    const frame = idle ? 0 : ((Math.floor(run.time * fps + e.id * 0.37) % 12) + 12) % 12;
    const oldSmooth = g.imageSmoothingEnabled;
    g.save(); g.imageSmoothingEnabled = false;
    g.drawImage(img, (frame % 4) * 80, Math.floor(frame / 4) * 80, 80, 80, x - w / 2, feet - h, w, h);
    g.restore(); g.imageSmoothingEnabled = oldSmooth;
    if (e.elite) {
      // Thin status rim supplements the sprite silhouette without repainting its face.
      g.save(); g.globalAlpha = .34 + .12 * Math.sin(run.time * 4 + e.id);
      g.strokeStyle = e.affix === 'shield' ? '#8fd8ff' : '#ffe08a'; g.lineWidth = 1.7;
      g.beginPath(); g.ellipse(x, feet - h * .48, w * .52, h * .46, 0, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
    return h;
  }
  function drawBossSprite(g, e, x, feet, spec) {
    if (!spec) return 0;
    const img = survImage(spec.path);
    if (!img || !img.complete || !img.naturalWidth || !img.naturalHeight) return 0;
    const h = clamp(e.r * 3.45, 122, 200);
    const w = clamp(h * img.naturalWidth / img.naturalHeight, 112, 230);
    const oldSmooth = g.imageSmoothingEnabled;
    g.save(); g.imageSmoothingEnabled = !spec.pixel;
    g.drawImage(img, x - w / 2, feet - h, w, h);
    g.restore(); g.imageSmoothingEnabled = oldSmooth;
    // Restrained colored rim keeps a boss readable while leaving telegraphs dominant.
    g.save(); g.globalAlpha = .2 + .05 * Math.sin(run.time * 3 + e.id);
    g.strokeStyle = (BOSS_VISUALS[e.bossKey] && BOSS_VISUALS[e.bossKey].accent) || e.color || '#fff';
    g.lineWidth = 2; g.beginPath(); g.ellipse(x, feet - h * .48, w * .46, h * .45, 0, Math.PI * .08, Math.PI * .92); g.stroke();
    g.restore();
    return h;
  }
  function bossBodyGrad(g, x, cy, rr, col) {
    const grd = g.createRadialGradient(x - rr * 0.4, cy - rr * 0.5, rr * 0.1, x, cy + rr * 0.1, rr * 1.55);
    grd.addColorStop(0, shadeHex(col, 1.5));
    grd.addColorStop(0.5, shadeHex(col, 1.0));
    grd.addColorStop(1, shadeHex(col, 0.44));
    return grd;
  }
  function bossGlowEyes(g, x, y, rr, col, gap) {
    g.save();
    g.fillStyle = '#ffffff';
    g.shadowColor = col; g.shadowBlur = 10;
    const gw = rr * 0.22, gh = rr * 0.13;
    g.beginPath(); g.roundRect ? g.roundRect(x - (gap || rr * 0.3) - gw, y, gw * 2, gh, gh / 2) : g.rect(x - (gap || rr * 0.3) - gw, y, gw * 2, gh); g.fill();
    g.beginPath(); g.roundRect ? g.roundRect(x + (gap || rr * 0.3) - gw, y, gw * 2, gh, gh / 2) : g.rect(x + (gap || rr * 0.3) - gw, y, gw * 2, gh); g.fill();
    g.restore();
  }
  // 首领 2.5D 剪影：巨像 / 兽 / 蛛 / 巨口 / 法袍 / 翼 / 机械
  const BOSS_SHAPE_BODY = {
    golem(g, e, x, cy, rr, col) {
      const w = rr * 1.7, h = rr * 1.9;
      g.save();
      // 腿
      g.fillStyle = shadeHex(col, 0.52);
      if (g.roundRect) {
        g.beginPath(); g.roundRect(x - w * 0.36, cy + h * 0.16, w * 0.27, h * 0.36, rr * 0.14); g.fill();
        g.beginPath(); g.roundRect(x + w * 0.09, cy + h * 0.16, w * 0.27, h * 0.36, rr * 0.14); g.fill();
      } else { g.fillRect(x - w * 0.36, cy + h * 0.16, w * 0.27, h * 0.36); g.fillRect(x + w * 0.09, cy + h * 0.16, w * 0.27, h * 0.36); }
      // 手臂
      const armW = w * 0.3;
      g.fillStyle = shadeHex(col, 0.68);
      for (const s of [-1, 1]) {
        const ax = s < 0 ? x - w / 2 - armW * 0.7 : x + w / 2 - armW * 0.3;
        if (g.roundRect) { g.beginPath(); g.roundRect(ax, cy - h * 0.3, armW, h * 0.7, armW * 0.42); g.fill(); }
        else g.fillRect(ax, cy - h * 0.3, armW, h * 0.7);
      }
      // 躯干
      const grd = bossBodyGrad(g, x, cy - h * 0.06, rr, col);
      g.fillStyle = grd;
      if (g.roundRect) { g.beginPath(); g.roundRect(x - w / 2, cy - h * 0.44, w, h * 0.78, rr * 0.3); g.fill(); }
      else g.fillRect(x - w / 2, cy - h * 0.44, w, h * 0.78);
      // 顶面高光
      g.fillStyle = 'rgba(255,255,255,.26)';
      if (g.roundRect) { g.beginPath(); g.roundRect(x - w * 0.38, cy - h * 0.4, w * 0.76, h * 0.1, rr * 0.12); g.fill(); }
      // 胸口能量核
      const core = g.createRadialGradient(x, cy - h * 0.03, 1, x, cy - h * 0.03, rr * 0.55);
      core.addColorStop(0, '#ffffff'); core.addColorStop(0.35, col); core.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = core;
      g.beginPath(); g.arc(x, cy - h * 0.03, rr * 0.55, 0, Math.PI * 2); g.fill();
      // 发光眼缝
      bossGlowEyes(g, x, cy - h * 0.3, rr, col, rr * 0.3);
      // 描边 + 接触暗面
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 2;
      if (g.roundRect) { g.beginPath(); g.roundRect(x - w / 2, cy - h * 0.44, w, h * 0.78, rr * 0.3); g.stroke(); }
      g.globalAlpha = 0.26; g.fillStyle = '#060a18';
      g.beginPath(); g.ellipse(x, cy + h * 0.34, w * 0.5, rr * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    },
    beast(g, e, x, cy, rr, col) {
      const bw = rr * 1.95, bh = rr * 1.3;
      g.save();
      g.lineCap = 'round';
      // 四肢
      g.fillStyle = shadeHex(col, 0.58);
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        g.beginPath(); g.ellipse(x + s * bw * 0.32, cy + bh * 0.4 + t * 3, rr * 0.2, rr * 0.32, 0, 0, Math.PI * 2); g.fill();
      }
      // 尾巴
      g.strokeStyle = shadeHex(col, 0.78); g.lineWidth = rr * 0.24;
      g.beginPath(); g.moveTo(x - bw * 0.44, cy - rr * 0.1);
      g.quadraticCurveTo(x - bw * 0.78, cy - rr * 0.5, x - bw * 0.7, cy - rr * 1.0); g.stroke();
      // 身体
      g.fillStyle = bossBodyGrad(g, x, cy, rr * 1.1, col);
      g.beginPath(); g.ellipse(x, cy, bw / 2, bh / 2, 0, 0, Math.PI * 2); g.fill();
      // 头（前上方）+ 耳
      const hx = x + bw * 0.28, hy = cy - bh * 0.4;
      g.fillStyle = shadeHex(col, 0.7);
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(hx + s * rr * 0.3, hy - rr * 0.45);
        g.lineTo(hx + s * rr * 0.58, hy - rr * 1.15);
        g.lineTo(hx + s * rr * 0.02, hy - rr * 0.75);
        g.closePath(); g.fill();
      }
      g.fillStyle = bossBodyGrad(g, hx, hy, rr * 0.8, col);
      g.beginPath(); g.arc(hx, hy, rr * 0.8, 0, Math.PI * 2); g.fill();
      // 吻部与鼻
      g.fillStyle = shadeHex(col, 1.3);
      g.beginPath(); g.ellipse(hx + rr * 0.48, hy + rr * 0.24, rr * 0.38, rr * 0.28, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#141a33';
      g.beginPath(); g.arc(hx + rr * 0.74, hy + rr * 0.18, rr * 0.1, 0, Math.PI * 2); g.fill();
      // 眼
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(hx + rr * 0.16, hy - rr * 0.1, rr * 0.17, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(hx - rr * 0.3, hy - rr * 0.08, rr * 0.15, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#141a33';
      g.beginPath(); g.arc(hx + rr * 0.22, hy - rr * 0.08, rr * 0.08, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(hx - rr * 0.26, hy - rr * 0.06, rr * 0.07, 0, Math.PI * 2); g.fill();
      // 顶面高光 + 接触暗面
      g.globalAlpha = 0.3; g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(x - rr * 0.3, cy - rr * 0.4, rr * 0.6, rr * 0.24, -0.3, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.26; g.fillStyle = '#060a18';
      g.beginPath(); g.ellipse(x, cy + bh * 0.5, bw * 0.44, rr * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    },
    spider(g, e, x, cy, rr, col) {
      g.save();
      g.lineCap = 'round';
      // 八条腿（两节折线）
      g.strokeStyle = shadeHex(col, 0.7); g.lineWidth = Math.max(2.5, rr * 0.16);
      for (let i = 0; i < 4; i++) {
        const s = i < 2 ? -1 : 1;
        const off = (i % 2) * 0.5 - 0.25;
        const baseX = x + s * rr * 0.45, baseY = cy + off * rr * 0.5;
        const kneeX = x + s * rr * 1.35, kneeY = cy - rr * 0.55 + off * rr * 0.8;
        const footX = x + s * rr * 1.75, footY = cy + rr * 0.7 + off * rr * 0.5;
        g.beginPath(); g.moveTo(baseX, baseY); g.quadraticCurveTo(kneeX, kneeY, footX, footY); g.stroke();
      }
      // 腹部
      g.fillStyle = bossBodyGrad(g, x - rr * 0.4, cy, rr, col);
      g.beginPath(); g.ellipse(x - rr * 0.45, cy + rr * 0.1, rr * 0.85, rr * 0.72, 0, 0, Math.PI * 2); g.fill();
      // 头胸部
      g.fillStyle = bossBodyGrad(g, x + rr * 0.6, cy - rr * 0.1, rr * 0.7, col);
      g.beginPath(); g.arc(x + rr * 0.6, cy - rr * 0.05, rr * 0.62, 0, Math.PI * 2); g.fill();
      // 毒牙
      g.fillStyle = '#ffffff';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(x + rr * 0.85 + s * rr * 0.14, cy + rr * 0.3);
        g.lineTo(x + rr * 0.95 + s * rr * 0.1, cy + rr * 0.68);
        g.lineTo(x + rr * 0.72 + s * rr * 0.16, cy + rr * 0.4);
        g.closePath(); g.fill();
      }
      // 眼睛组
      g.fillStyle = '#ffffff';
      for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
        g.beginPath(); g.arc(x + rr * 0.5 + s * (0.16 + k * 0.2) * rr, cy - rr * 0.34 - k * rr * 0.08, rr * 0.12, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#141a33';
      for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
        g.beginPath(); g.arc(x + rr * 0.52 + s * (0.16 + k * 0.2) * rr, cy - rr * 0.33 - k * rr * 0.08, rr * 0.06, 0, Math.PI * 2); g.fill();
      }
      // 顶面高光 + 接触暗面
      g.globalAlpha = 0.3; g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(x - rr * 0.5, cy - rr * 0.35, rr * 0.5, rr * 0.2, -0.2, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.24; g.fillStyle = '#060a18';
      g.beginPath(); g.ellipse(x, cy + rr * 0.8, rr * 1.1, rr * 0.26, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    },
    maw(g, e, x, cy, rr, col) {
      g.save();
      const R = rr * 1.15;
      // 外壳身体
      g.fillStyle = bossBodyGrad(g, x, cy, R, col);
      g.beginPath(); g.arc(x, cy, R, 0, Math.PI * 2); g.fill();
      // 巨口（张开的暗腔）
      const mouth = g.createRadialGradient(x, cy + rr * 0.15, rr * 0.1, x, cy + rr * 0.15, rr * 0.85);
      mouth.addColorStop(0, '#2a0d16'); mouth.addColorStop(1, '#12060d');
      g.fillStyle = mouth;
      g.beginPath(); g.ellipse(x, cy + rr * 0.2, rr * 0.82, rr * 0.62, 0, 0, Math.PI * 2); g.fill();
      // 上下獠牙
      g.fillStyle = '#fff6e2';
      const teeth = 6;
      for (let i = 0; i < teeth; i++) {
        const tx = x - rr * 0.7 + (i + 0.5) * (rr * 1.4 / teeth);
        const dTop = 1 - Math.abs(i - (teeth - 1) / 2) / teeth;
        g.beginPath();
        g.moveTo(tx - rr * 0.1, cy - rr * 0.3);
        g.lineTo(tx, cy - rr * 0.3 + rr * 0.34 * (0.6 + dTop));
        g.lineTo(tx + rr * 0.1, cy - rr * 0.3);
        g.closePath(); g.fill();
        g.beginPath();
        g.moveTo(tx - rr * 0.1, cy + rr * 0.68);
        g.lineTo(tx, cy + rr * 0.68 - rr * 0.3 * (0.6 + dTop));
        g.lineTo(tx + rr * 0.1, cy + rr * 0.68);
        g.closePath(); g.fill();
      }
      // 眼睛
      bossGlowEyes(g, x, cy - rr * 0.72, rr, col, rr * 0.36);
      // 顶面高光
      g.globalAlpha = 0.32; g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(x - rr * 0.34, cy - rr * 0.72, rr * 0.5, rr * 0.2, -0.3, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(x, cy, R, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 0.26; g.fillStyle = '#060a18';
      g.beginPath(); g.ellipse(x, cy + R * 0.86, R * 0.8, rr * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    },
    robe(g, e, x, cy, rr, col) {
      g.save();
      const w = rr * 1.7, h = rr * 2.0;
      // 袍摆（下宽上窄 + 破边）
      const grd = g.createLinearGradient(x - w / 2, cy - h * 0.5, x + w / 2, cy + h * 0.5);
      grd.addColorStop(0, shadeHex(col, 1.35));
      grd.addColorStop(0.5, shadeHex(col, 0.95));
      grd.addColorStop(1, shadeHex(col, 0.5));
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(x - w * 0.3, cy - h * 0.42);
      g.lineTo(x + w * 0.3, cy - h * 0.42);
      g.lineTo(x + w * 0.5, cy + h * 0.42);
      for (let i = 4; i >= 0; i--) {
        const fx = x - w * 0.5 + (i / 4) * w;
        g.lineTo(fx + (i % 2 ? w * 0.06 : -w * 0.04), cy + h * (0.42 + (i % 2 ? 0.08 : 0)));
      }
      g.closePath(); g.fill();
      // 兜帽
      g.fillStyle = bossBodyGrad(g, x, cy - h * 0.5, rr * 0.8, col);
      g.beginPath(); g.arc(x, cy - h * 0.5, rr * 0.72, 0, Math.PI * 2); g.fill();
      // 帽内暗面
      g.fillStyle = 'rgba(8,10,24,.85)';
      g.beginPath(); g.ellipse(x, cy - h * 0.47, rr * 0.46, rr * 0.5, 0, 0, Math.PI * 2); g.fill();
      // 发光双眼
      g.fillStyle = '#ffffff';
      g.shadowColor = col; g.shadowBlur = 12;
      for (const s of [-1, 1]) {
        g.beginPath(); g.ellipse(x + s * rr * 0.2, cy - h * 0.48, rr * 0.11, rr * 0.14, 0, 0, Math.PI * 2); g.fill();
      }
      g.shadowBlur = 0;
      // 袍面纹饰
      g.globalAlpha = 0.4; g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x, cy - h * 0.24); g.lineTo(x, cy + h * 0.3); g.stroke();
      g.globalAlpha = 1;
      // 肩部高光 + 接触暗面
      g.globalAlpha = 0.3; g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(x - rr * 0.3, cy - h * 0.6, rr * 0.36, rr * 0.16, -0.4, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.26; g.fillStyle = '#060a18';
      g.beginPath(); g.ellipse(x, cy + h * 0.44, w * 0.5, rr * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    },
    winged(g, e, x, cy, rr, col) {
      g.save();
      const flap = Math.sin(run.time * 4 + e.id) * rr * 0.2;
      // 双翼
      for (const s of [-1, 1]) {
        g.fillStyle = shadeHex(col, s < 0 ? 0.72 : 0.6);
        g.beginPath();
        g.moveTo(x + s * rr * 0.3, cy - rr * 0.2);
        g.quadraticCurveTo(x + s * rr * 1.7, cy - rr * 1.3 - flap, x + s * rr * 1.9, cy - rr * 0.2 - flap);
        g.quadraticCurveTo(x + s * rr * 1.4, cy - rr * 0.35, x + s * rr * 1.25, cy + rr * 0.35);
        g.quadraticCurveTo(x + s * rr * 0.9, cy + rr * 0.1, x + s * rr * 0.3, cy + rr * 0.35);
        g.closePath(); g.fill();
        g.globalAlpha = 0.35; g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(x + s * rr * 0.4, cy - rr * 0.25);
        g.quadraticCurveTo(x + s * rr * 1.4, cy - rr * 1.05 - flap, x + s * rr * 1.6, cy - rr * 0.35 - flap);
        g.closePath(); g.fill();
        g.globalAlpha = 1; g.fillStyle = shadeHex(col, s < 0 ? 0.72 : 0.6);
      }
      // 尾羽
      g.fillStyle = shadeHex(col, 0.75);
      for (let i = -1; i <= 1; i++) {
        g.beginPath();
        g.moveTo(x - rr * 0.3, cy + rr * 0.3);
        g.quadraticCurveTo(x - rr * 1.0 + i * rr * 0.3, cy + rr * 0.9, x - rr * 1.3 + i * rr * 0.45, cy + rr * 1.15);
        g.quadraticCurveTo(x - rr * 0.85 + i * rr * 0.3, cy + rr * 0.6, x - rr * 0.2, cy + rr * 0.55);
        g.closePath(); g.fill();
      }
      // 身体
      g.fillStyle = bossBodyGrad(g, x, cy, rr, col);
      g.beginPath(); g.ellipse(x, cy, rr * 0.78, rr * 0.9, 0, 0, Math.PI * 2); g.fill();
      // 头 + 喙
      const hx = x + rr * 0.5, hy = cy - rr * 0.85;
      g.fillStyle = bossBodyGrad(g, hx, hy, rr * 0.5, col);
      g.beginPath(); g.arc(hx, hy, rr * 0.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffd166';
      g.beginPath();
      g.moveTo(hx + rr * 0.35, hy - rr * 0.08);
      g.lineTo(hx + rr * 0.78, hy + rr * 0.08);
      g.lineTo(hx + rr * 0.34, hy + rr * 0.2);
      g.closePath(); g.fill();
      // 冠羽
      g.strokeStyle = shadeHex(col, 1.35); g.lineWidth = rr * 0.12; g.lineCap = 'round';
      g.beginPath(); g.moveTo(hx - rr * 0.1, hy - rr * 0.42); g.quadraticCurveTo(hx - rr * 0.3, hy - rr * 0.9, hx - rr * 0.6, hy - rr * 0.95); g.stroke();
      // 眼
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(hx + rr * 0.16, hy - rr * 0.1, rr * 0.12, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#141a33'; g.beginPath(); g.arc(hx + rr * 0.2, hy - rr * 0.1, rr * 0.06, 0, Math.PI * 2); g.fill();
      // 接触暗面
      g.globalAlpha = 0.24; g.fillStyle = '#060a18';
      g.beginPath(); g.ellipse(x, cy + rr * 1.0, rr * 0.8, rr * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    },
    machine(g, e, x, cy, rr, col) {
      g.save();
      const w = rr * 1.75, h = rr * 1.85;
      // 侧板 / 支脚
      g.fillStyle = shadeHex(col, 0.5);
      if (g.roundRect) {
        g.beginPath(); g.roundRect(x - w / 2 - rr * 0.22, cy - h * 0.3, rr * 0.26, h * 0.7, rr * 0.08); g.fill();
        g.beginPath(); g.roundRect(x + w / 2 - rr * 0.04, cy - h * 0.3, rr * 0.26, h * 0.7, rr * 0.08); g.fill();
        g.beginPath(); g.roundRect(x - w * 0.34, cy + h * 0.34, w * 0.24, h * 0.2, rr * 0.08); g.fill();
        g.beginPath(); g.roundRect(x + w * 0.1, cy + h * 0.34, w * 0.24, h * 0.2, rr * 0.08); g.fill();
      }
      // 机体
      const grd = bossBodyGrad(g, x, cy - h * 0.05, rr, col);
      g.fillStyle = grd;
      if (g.roundRect) { g.beginPath(); g.roundRect(x - w / 2, cy - h * 0.46, w, h * 0.86, rr * 0.24); g.fill(); }
      else g.fillRect(x - w / 2, cy - h * 0.46, w, h * 0.86);
      // 顶面高光
      g.fillStyle = 'rgba(255,255,255,.3)';
      if (g.roundRect) { g.beginPath(); g.roundRect(x - w * 0.4, cy - h * 0.42, w * 0.8, h * 0.1, rr * 0.1); g.fill(); }
      // 正面大圆（扬声器 / 钟面）
      g.fillStyle = 'rgba(10,14,32,.7)';
      g.beginPath(); g.arc(x, cy - h * 0.04, rr * 0.62, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(x, cy - h * 0.04, rr * 0.62, 0, Math.PI * 2); g.stroke();
      // 面盘内容：同心环 + 指针/振膜
      g.globalAlpha = 0.85;
      g.strokeStyle = col; g.lineWidth = 3;
      g.beginPath(); g.arc(x, cy - h * 0.04, rr * 0.4, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
      g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.lineCap = 'round';
      const pa = run.time * 1.6 + e.id;
      g.beginPath(); g.moveTo(x, cy - h * 0.04);
      g.lineTo(x + Math.cos(pa) * rr * 0.4, cy - h * 0.04 + Math.sin(pa) * rr * 0.4); g.stroke();
      g.beginPath(); g.moveTo(x, cy - h * 0.04);
      g.lineTo(x + Math.cos(pa * 0.35) * rr * 0.28, cy - h * 0.04 + Math.sin(pa * 0.35) * rr * 0.28); g.stroke();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(x, cy - h * 0.04, rr * 0.07, 0, Math.PI * 2); g.fill();
      // 顶部警示灯
      g.fillStyle = '#ffd166';
      g.shadowColor = '#ffd166'; g.shadowBlur = 10;
      g.beginPath(); g.arc(x, cy - h * 0.5, rr * 0.14, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0;
      // 描边 + 接触暗面
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 2;
      if (g.roundRect) { g.beginPath(); g.roundRect(x - w / 2, cy - h * 0.46, w, h * 0.86, rr * 0.24); g.stroke(); }
      g.globalAlpha = 0.26; g.fillStyle = '#060a18';
      g.beginPath(); g.ellipse(x, cy + h * 0.44, w * 0.48, rr * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    },
  };
  function drawBossWeaponPose(g, e, x, cy, rr, cfg, time) {
    if (!cfg.weapon) return;
    const p = run.player;
    const defaultAim = p ? Math.atan2(p.y - e.y, p.x - e.x) : 0;
    const aim = e.chargeState ? Math.atan2(e.chargeVy || 0, e.chargeVx || 1) : defaultAim;
    const prepDur = e.chargeT0 > 0 ? e.chargeT0 : 0.75;
    const prep = e.chargeState === 1 ? clamp(1 - (e.chargeT || 0) / prepDur, 0, 1) : 0;
    const rush = e.chargeState === 2 ? 1 : 0;
    const attackAge = e.visualAttackAt == null ? 99 : time - e.visualAttackAt;
    const attackWarm = e.visualAttackWarm || .55;
    const attackDur = e.visualAttackDur || .22;
    const attackWind = attackAge >= 0 && attackAge < attackWarm ? easeOutCubic(attackAge / attackWarm) : 0;
    const swingAge = attackAge - attackWarm;
    const swing = swingAge >= 0 && swingAge < attackDur ? Math.sin(clamp(swingAge / attackDur, 0, 1) * Math.PI) : 0;
    const slamAge = e.visualSlamAt == null ? 99 : time - e.visualSlamAt;
    const slamWarm = e.visualSlamWarm || .95;
    const slamWind = slamAge >= 0 && slamAge < slamWarm ? easeOutCubic(slamAge / slamWarm) : 0;
    const slamAgeStrike = slamAge - slamWarm;
    const slam = slamAgeStrike >= 0 && slamAgeStrike < .28 ? Math.sin(clamp(slamAgeStrike / .28, 0, 1) * Math.PI) : 0;
    const windBack = Math.max(prep * 0.62, attackWind * .72, slamWind * .8);
    const raise = Math.max(slam, prep * 0.4, attackWind * .42, slamWind * .7);
    const armCol = cfg.material === 'granite' || cfg.material === 'paperstone' ? shadeHex(e.color || '#b9c6e8', 0.76) : shadeHex(e.color || '#ffb35c', 0.72);
    const wristY = cy + rr * (0.32 - raise * 0.68);
    // Broad shoulder-to-wrist strokes and palms make melee silhouettes read as armed bodies, not recoloured orbs.
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const side of [-1, 1]) {
      const shoulderX = x + side * rr * 0.54;
      const wristX = x + side * rr * (0.92 + rush * 0.32 + swing * 0.18);
      const sy0 = cy - rr * 0.04;
      const wy0 = wristY + (side < 0 ? -swing * rr * 0.22 : swing * rr * 0.08);
      g.strokeStyle = shadeHex(e.color || '#ffb35c', 0.58); g.lineWidth = Math.max(5, rr * 0.28);
      g.beginPath(); g.moveTo(shoulderX, sy0); g.quadraticCurveTo(x + side * rr * 0.93, cy + rr * (0.18 - raise * 0.22), wristX, wy0); g.stroke();
      const palm = Math.max(5, rr * 0.22);
      const gauntlet = g.createRadialGradient(wristX - palm * .3, wy0 - palm * .35, 1, wristX, wy0, palm * 1.4);
      gauntlet.addColorStop(0, '#f2e7d2'); gauntlet.addColorStop(.28, armCol); gauntlet.addColorStop(1, shadeHex(e.color || '#ffb35c', .42));
      g.fillStyle = gauntlet; g.beginPath(); g.ellipse(wristX, wy0, palm * 1.05, palm * .8, aim, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.4; g.stroke();
      // Three claw tips are a clear beast/hound tell; other bosses retain segmented armored fingers.
      if (cfg.weapon === 'claw') {
        g.strokeStyle = cfg.accent; g.lineWidth = Math.max(1.7, rr * .07);
        for (let k = -1; k <= 1; k++) {
          g.beginPath(); g.moveTo(wristX + Math.cos(aim) * palm * .7, wy0 + k * 2);
          g.lineTo(wristX + Math.cos(aim) * palm * 1.4, wy0 + k * 4 - 2); g.stroke();
        }
      } else {
        g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 1.1;
        g.beginPath(); g.moveTo(wristX - palm * .5, wy0); g.lineTo(wristX + palm * .5, wy0); g.stroke();
      }
    }
    // Dominant hand tool points toward the player; only its pose changes, never the boss's real attack vector.
    const handX = x + rr * (0.92 + rush * .3), handY = wristY + swing * rr * .08;
    const toolAngle = aim + (windBack - rush * .18 - swing * 1.05) * (cfg.weapon === 'scythe' || cfg.weapon === 'twinScythe' ? -1 : 1);
    g.save(); g.translate(handX, handY); g.rotate(toolAngle);
    if (cfg.weapon === 'redpen') {
      g.strokeStyle = '#532e37'; g.lineWidth = rr * .16; g.beginPath(); g.moveTo(-rr * .22, 0); g.lineTo(rr * 1.12, 0); g.stroke();
      g.fillStyle = '#ff4358'; g.beginPath(); g.moveTo(rr * 1.12, 0); g.lineTo(rr * .84, -rr * .13); g.lineTo(rr * .84, rr * .13); g.closePath(); g.fill();
      g.strokeStyle = '#ffe4b2'; g.lineWidth = rr * .07; g.beginPath(); g.moveTo(-rr * .02, -rr * .12); g.lineTo(rr * .12, rr * .12); g.stroke();
    } else if (cfg.weapon === 'stonefader') {
      g.strokeStyle = '#654c49'; g.lineWidth = rr * .22; g.beginPath(); g.moveTo(-rr * .3, 0); g.lineTo(rr * .78, 0); g.stroke();
      g.fillStyle = '#6e7885'; g.beginPath(); g.moveTo(rr * .55, -rr * .3); g.lineTo(rr * 1.2, -rr * .38); g.lineTo(rr * 1.36, 0); g.lineTo(rr * 1.17, rr * .38); g.lineTo(rr * .58, rr * .28); g.closePath(); g.fill();
      g.strokeStyle = '#c9d2d7'; g.lineWidth = 1.8; g.stroke();
      g.strokeStyle = '#434b59'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(rr * .82, -rr * .2); g.lineTo(rr * .94, 0); g.lineTo(rr * .76, rr * .13); g.stroke();
    } else if (cfg.weapon === 'scythe' || cfg.weapon === 'twinScythe') {
      g.strokeStyle = '#59415c'; g.lineWidth = rr * .16; g.beginPath(); g.moveTo(-rr * .24, 0); g.lineTo(rr * .83, 0); g.stroke();
      g.strokeStyle = cfg.accent; g.lineWidth = rr * .14; g.beginPath(); g.moveTo(rr * .45, 0); g.quadraticCurveTo(rr * .9, -rr * .8, rr * 1.52, -rr * .72); g.quadraticCurveTo(rr * 1.18, -rr * .16, rr * .62, -rr * .18); g.stroke();
      g.strokeStyle = '#fff4fc'; g.lineWidth = Math.max(1.2, rr * .035); g.stroke();
    } else if (cfg.weapon === 'mic') {
      g.strokeStyle = '#292a3d'; g.lineWidth = rr * .13; g.beginPath(); g.moveTo(-rr * .22, 0); g.lineTo(rr * .82, 0); g.stroke();
      g.fillStyle = '#d7e3ed'; g.beginPath(); g.ellipse(rr * .95, 0, rr * .25, rr * .18, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = cfg.accent; g.lineWidth = 1.4; g.beginPath(); g.arc(rr * .95, 0, rr * .16, -1.2, 1.2); g.stroke();
    } else if (cfg.weapon === 'tablet') {
      g.fillStyle = '#473b5d'; g.fillRect(-rr * .18, -rr * .46, rr * .36, rr * .92);
      g.strokeStyle = cfg.accent; g.lineWidth = 2; g.strokeRect(-rr * .18, -rr * .46, rr * .36, rr * .92);
      g.strokeStyle = '#f1e7c7'; g.lineWidth = 1;
      for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(-rr * .1, -rr * .25 + k * rr * .2); g.lineTo(rr * .1, -rr * .25 + k * rr * .2); g.stroke(); }
    } else if (cfg.weapon === 'gauntlet' || cfg.weapon === 'bassarms') {
      g.strokeStyle = cfg.accent; g.lineWidth = Math.max(2, rr * .08);
      for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(rr * .6, 0, rr * (.18 + k * .1), -.9, .9); g.stroke(); }
    }
    if (cfg.weapon === 'redpen' && swing > 0) {
      drawSurvStrip(g, SURV_VFX_STRIPS.fireSlash, swingAge, attackDur, -rr * .05, -rr * .32, rr * 1.6, rr * .64, .22 * swing);
    }
    g.restore(); g.restore();
  }
  function drawBossSignature(g, e, x, cy, rr, feet) {
    const cfg = BOSS_VISUALS[e.bossKey];
    if (!cfg) return;
    const p = run.player;
    const col = cfg.accent || e.color || '#ffd166';
    const ph = run.time * 2.4 + (e.id % 37) * .31;
    const bob = Math.sin(ph) * rr * .025;
    const castAge = e.visualCastAt == null ? 99 : run.time - e.visualCastAt;
    const castK = castAge >= 0 && castAge < .5 ? 1 - castAge / .5 : 0;
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    if (castK > 0) {
      // Brief chest/crest focus marks an actual signature trigger without masking its ground warning.
      g.globalAlpha = castK * .32; g.strokeStyle = col; g.lineWidth = Math.max(1.5, rr * .045);
      g.beginPath(); g.ellipse(x, cy - rr * .12, rr * (.28 + (1 - castK) * .12), rr * .2, 0, -.2, Math.PI * 1.65); g.stroke();
      g.globalAlpha = castK * .36; g.fillStyle = '#fff4cf';
      g.beginPath(); g.arc(x, cy - rr * .12, Math.max(1.5, rr * .06), 0, Math.PI * 2); g.fill();
    }
    if (cfg.prop === 'clock') {
      drawSurvStrip(g, SURV_VFX_STRIPS.cosmicTime, run.time % 2, 2, x - rr * 1.05, cy - rr * 1.05, rr * 2.1, rr * 2.1, .2);
    }
    switch (cfg.prop) {
      case 'throat': case 'woofer': // gaping vocal organ with resonance lip
        g.globalAlpha = .48 + .18 * Math.sin(ph * 2); g.strokeStyle = col; g.lineWidth = Math.max(2, rr * .07);
        for (let k = 0; k < 2; k++) { g.beginPath(); g.ellipse(x, cy + rr * .2, rr * (.92 + k * .15), rr * (.43 + k * .08), 0, .1, Math.PI - .1); g.stroke(); }
        g.globalAlpha = .9; g.fillStyle = '#f7d98f';
        for (let k = 0; k < 5; k++) { const tx = x - rr * .56 + k * rr * .28; g.beginPath(); g.moveTo(tx - 2, cy - rr * .18); g.lineTo(tx, cy + rr * .04); g.lineTo(tx + 2, cy - rr * .18); g.closePath(); g.fill(); }
        break;
      case 'fang': case 'firecollar':
        g.fillStyle = shadeHex(col, .8);
        for (let k = 0; k < 5; k++) { const xx = x - rr * .8 + k * rr * .4; const yy = cy - rr * .55 + Math.sin(ph + k) * rr * .04; g.beginPath(); g.moveTo(xx - rr * .12, yy); g.lineTo(xx, yy - rr * (.34 + (k % 2) * .12)); g.lineTo(xx + rr * .12, yy + rr * .06); g.closePath(); g.fill(); }
        if (cfg.prop === 'firecollar') { g.strokeStyle = '#ffb34d'; g.lineWidth = rr * .11; g.beginPath(); g.ellipse(x + rr * .27, cy - rr * .29, rr * .61, rr * .34, -.22, 3.2, 6.1); g.stroke(); }
        break;
      case 'sonar': case 'echo':
        g.globalAlpha = .34 + .14 * Math.sin(ph * 2); g.strokeStyle = col; g.lineWidth = 2;
        for (let k = 0; k < 3; k++) { const r = rr * (.76 + k * .13 + .025 * Math.sin(ph + k)); g.beginPath(); g.ellipse(x, cy, r, r * .78, 0, .1 + k * .05, Math.PI * 1.1 - k * .06); g.stroke(); }
        break;
      case 'script': case 'crown':
        g.fillStyle = '#c99f57'; g.beginPath(); g.moveTo(x - rr * .65, cy - rr * .83); g.lineTo(x - rr * .6, cy - rr * 1.35); g.lineTo(x - rr * .2, cy - rr * 1.02); g.lineTo(x, cy - rr * 1.46); g.lineTo(x + rr * .18, cy - rr * 1.03); g.lineTo(x + rr * .62, cy - rr * 1.32); g.lineTo(x + rr * .62, cy - rr * .78); g.closePath(); g.fill();
        g.strokeStyle = '#fff0bd'; g.lineWidth = 1.4; g.stroke();
        g.fillStyle = '#f4e3bf'; g.fillRect(x - rr * 1.04, cy - rr * .18, rr * .33, rr * .72);
        g.fillStyle = '#8d644a'; g.fillRect(x - rr * .97, cy - rr * .08, rr * .2, 2); g.fillRect(x - rr * .97, cy + rr * .03, rr * .2, 2);
        break;
      case 'stamp': case 'plume':
        g.fillStyle = '#7f3643'; g.beginPath(); g.moveTo(x - rr * .73, cy - rr * .57); g.lineTo(x - rr * .47, cy - rr * 1.07); g.lineTo(x - rr * .15, cy - rr * .55); g.closePath(); g.fill();
        g.strokeStyle = '#ff4d5e'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - rr * .45, cy - rr * .65); g.quadraticCurveTo(x - rr * .8, cy - rr * 1.3, x - rr * .98, cy - rr * 1.18); g.stroke();
        g.fillStyle = '#ffd2a2'; g.beginPath(); g.arc(x, cy + rr * .02, rr * .14, 0, Math.PI * 2); g.fill();
        break;
      case 'footnote': case 'bookshield':
        g.fillStyle = '#493b5e'; g.beginPath(); g.moveTo(x - rr * 1.1, cy - rr * .48); g.lineTo(x - rr * .52, cy - rr * .62); g.lineTo(x - rr * .5, cy + rr * .48); g.lineTo(x - rr * 1.08, cy + rr * .35); g.closePath(); g.fill();
        g.strokeStyle = col; g.lineWidth = 2; g.stroke();
        g.strokeStyle = '#eee3c5'; g.lineWidth = 1;
        for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x - rr * 1.0, cy - rr * .26 + k * rr * .17); g.lineTo(x - rr * .63, cy - rr * .31 + k * rr * .17); g.stroke(); }
        break;
      case 'web': case 'spinner':
        g.strokeStyle = 'rgba(220,249,255,.74)'; g.lineWidth = 1.15;
        for (let ray = 0; ray < 8; ray++) { const a = ray * Math.PI / 4 + ph * .06; g.beginPath(); g.moveTo(x, cy); g.lineTo(x + Math.cos(a) * rr * 1.2, cy + Math.sin(a) * rr * .8); g.stroke(); }
        for (let ring = 1; ring <= 3; ring++) { g.beginPath(); for (let ray = 0; ray <= 8; ray++) { const a = ray * Math.PI / 4 + ph * .06; const px = x + Math.cos(a) * rr * ring * .3, py = cy + Math.sin(a) * rr * ring * .22; if (!ray) g.moveTo(px,py); else g.lineTo(px,py); } g.stroke(); }
        break;
      case 'packet': case 'packetMaw':
        for (let k = 0; k < 3; k++) {
          const a = ph * .2 + k * Math.PI * 2 / 3, px = x + Math.cos(a) * rr * .9, py = cy - rr * .12 + Math.sin(a) * rr * .47;
          g.fillStyle = k % 2 ? '#f5e89b' : '#9fe8f5'; g.fillRect(px - 4, py - 4, 8, 8);
          g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1; g.strokeRect(px - 4, py - 4, 8, 8);
        }
        break;
      case 'coil': case 'tesla':
        g.strokeStyle = col; g.lineWidth = Math.max(2, rr * .075);
        for (const side of [-1,1]) {
          const bx = x + side * rr * .78;
          for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(bx, cy + (k - 1.5) * rr * .18, rr * .22, rr * .12, 0, 0, Math.PI * 2); g.stroke(); }
          g.fillStyle = '#f6edce'; g.beginPath(); g.arc(bx, cy - rr * .4, rr * .09, 0, Math.PI * 2); g.fill();
        }
        break;
      case 'horns': case 'equalizer':
        g.fillStyle = shadeHex(e.color || '#f78fb3', .78);
        for (const side of [-1,1]) { g.beginPath(); g.moveTo(x + side * rr * .35, cy - rr * .62); g.quadraticCurveTo(x + side * rr * .7, cy - rr * 1.48, x + side * rr * 1.0, cy - rr * 1.08); g.lineTo(x + side * rr * .57, cy - rr * .35); g.closePath(); g.fill(); }
        for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? '#fff0bd' : col; g.fillRect(x - rr * .43 + k * rr * .27, cy + rr * .08, rr * .1, rr * (.23 + ((k + 1) % 3) * .11)); }
        break;
      case 'fader': case 'rockcrown':
        // Craggy brow and mixer-slider chest make this specific golem read as the boulder/slider brute.
        g.fillStyle = '#66717e';
        for (let k = -2; k <= 2; k++) { const xx = x + k * rr * .31; g.beginPath(); g.moveTo(xx - rr * .16, cy - rr * .57); g.lineTo(xx - rr * .08, cy - rr * (1.0 + (k % 2 ? .13 : 0))); g.lineTo(xx + rr * .16, cy - rr * .62); g.closePath(); g.fill(); }
        g.fillStyle = '#161e30'; g.fillRect(x - rr * .44, cy - rr * .1, rr * .88, rr * .32);
        g.fillStyle = '#ff92b1'; g.fillRect(x - rr * .05 + Math.sin(ph) * rr * .18, cy - rr * .08, rr * .1, rr * .28);
        break;
      case 'groove': case 'recordcrest':
        g.fillStyle = '#202434'; g.beginPath(); g.arc(x, cy - rr * .8, rr * .47, 0, Math.PI * 2); g.fill();
        g.strokeStyle = col; g.lineWidth = 1.3; for (let k = 1; k <= 3; k++) { g.beginPath(); g.arc(x, cy - rr * .8, rr * (.14 + k * .08), 0, Math.PI * 2); g.stroke(); }
        g.fillStyle = '#f8d77e'; g.beginPath(); g.arc(x, cy - rr * .8, rr * .07, 0, Math.PI * 2); g.fill();
        break;
      case 'dualsub': case 'bassarms':
        for (const side of [-1,1]) { const xx = x + side * rr * .78; g.fillStyle = '#172234'; g.beginPath(); g.arc(xx, cy + rr * .04, rr * .35, 0, Math.PI * 2); g.fill(); g.strokeStyle = col; g.lineWidth = 2.3; g.beginPath(); g.arc(xx, cy + rr * .04, rr * .26, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#b7c8d8'; g.beginPath(); g.arc(xx, cy + rr * .04, rr * .09, 0, Math.PI * 2); g.fill(); }
        break;
      case 'searchlamp':
        g.save(); g.translate(x, cy - rr * .44); g.rotate(p ? Math.atan2(p.y - e.y, p.x - e.x) : 0);
        g.fillStyle = '#c8a651'; g.fillRect(-rr * .12, -rr * .5, rr * .24, rr * .36);
        g.fillStyle = '#fff2ad'; g.beginPath(); g.moveTo(rr * .1, -rr * .48); g.lineTo(rr * .48, -rr * .72); g.lineTo(rr * .48, -rr * .1); g.lineTo(rr * .1, -rr * .27); g.closePath(); g.fill();
        g.globalAlpha = .18; g.fillStyle = '#fff2ad'; g.beginPath(); g.moveTo(rr * .48, -rr * .72); g.lineTo(rr * 1.6, -rr * 1.08); g.lineTo(rr * 1.6, rr * .2); g.lineTo(rr * .48, -rr * .1); g.closePath(); g.fill();
        const cone = survImage(SURV_VFX.searchCone);
        if (cone && cone.complete && cone.naturalWidth) { g.globalAlpha = .12; g.drawImage(cone, rr * .42, -rr * .72, rr * 1.25, rr * .92); }
        g.restore(); break;
      case 'curtain': case 'veil': case 'finale': case 'splitveil':
        g.fillStyle = shadeHex(e.color || '#b388ff', .62);
        for (let side = -1; side <= 1; side += 2) {
          const sway = Math.sin(ph + side) * rr * .06;
          g.beginPath(); g.moveTo(x + side * rr * .48, cy - rr * .45); g.quadraticCurveTo(x + side * rr * 1.18, cy + sway, x + side * rr * 1.02, cy + rr * 1.1); g.lineTo(x + side * rr * .7, cy + rr * .84); g.quadraticCurveTo(x + side * rr * .88, cy + rr * .2, x + side * rr * .48, cy - rr * .45); g.closePath(); g.fill();
        }
        g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, cy - rr * .42); g.lineTo(x, cy + rr * .65); g.stroke();
        break;
      case 'prism': case 'crosshair':
        g.fillStyle = '#fff0b0'; g.beginPath(); g.arc(x, cy - rr * .52, rr * .18, 0, Math.PI * 2); g.fill();
        g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(x, cy - rr * .52, rr * .34, ph, ph + Math.PI * 1.6); g.stroke();
        g.globalAlpha = .65; g.strokeStyle = '#fff5cb'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x - rr * .55, cy - rr * .52); g.lineTo(x + rr * .55, cy - rr * .52); g.moveTo(x, cy - rr); g.lineTo(x, cy - rr * .04); g.stroke();
        break;
      case 'clock':
        g.fillStyle = '#172839'; g.beginPath(); g.arc(x, cy - rr * .12, rr * .56, 0, Math.PI * 2); g.fill();
        g.strokeStyle = col; g.lineWidth = 2.4; g.beginPath(); g.arc(x, cy - rr * .12, rr * .5, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = '#e9f4e8'; g.lineWidth = 2; g.beginPath(); g.moveTo(x,cy-rr*.12); g.lineTo(x+Math.cos(ph)*rr*.3,cy-rr*.12+Math.sin(ph)*rr*.3); g.moveTo(x,cy-rr*.12); g.lineTo(x+Math.cos(ph*.18)*rr*.42,cy-rr*.12+Math.sin(ph*.18)*rr*.42); g.stroke();
        for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; g.beginPath(); g.arc(x + Math.cos(a) * rr * .63, cy - rr * .12 + Math.sin(a) * rr * .63, 2.5, 0, Math.PI * 2); g.fill(); }
        break;
    }
    drawBossWeaponPose(g, e, x, cy + bob, rr, cfg, run.time);
    // Slam afterglow is local to the brute and stays below priority telegraph layers.
    if (cfg.prop === 'rockcrown' && e.visualSlamAt != null) {
      const age = run.time - e.visualSlamAt;
      if (age >= 0 && age < .48) {
        const k = 1 - age / .48;
        g.globalAlpha = .38 * k; g.strokeStyle = '#ffe2bd'; g.lineWidth = 2;
        for (let s = -1; s <= 1; s++) { g.beginPath(); g.moveTo(x + s * rr * .35, feet + 1); g.lineTo(x + s * rr * (1.1 + (1-k) * .5), feet + rr * .15); g.stroke(); }
      }
    }
    g.restore();
  }
  // 小怪 2.5D 表情：看向豆沙的眼睛 + 按行为加装配件
  function drawMinionFace(g, e, x, cy, rr, feet) {
    const et = ENEMY_TYPES[e.type];
    const behavior = (et && et.behavior) || 'basic';
    g.save();
    g.lineWidth = Math.max(1.5, rr * 0.12);
    g.lineCap = 'round';
    if (behavior === 'charger') {
      g.fillStyle = shadeHex(e.color || '#ff9f43', 0.72);
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(x + s * rr * 0.58, cy - rr * 0.66);
        g.lineTo(x + s * rr * 0.92, cy - rr * 1.32);
        g.lineTo(x + s * rr * 0.2, cy - rr * 0.92);
        g.closePath(); g.fill();
      }
    } else if (behavior === 'zigzag') {
      g.fillStyle = shadeHex(e.color || '#ffc078', 0.68);
      g.beginPath();
      for (let i = -2; i <= 2; i++) {
        const px = x + i * rr * 0.3;
        g.moveTo(px - rr * 0.13, cy - rr * 0.74);
        g.lineTo(px, cy - rr * (1.24 + (i % 2 ? 0.12 : 0)));
        g.lineTo(px + rr * 0.13, cy - rr * 0.74);
      }
      g.fill();
    } else if (behavior === 'pulse') {
      g.strokeStyle = 'rgba(255,255,255,.75)';
      g.beginPath(); g.moveTo(x, cy - rr * 0.85); g.lineTo(x, cy - rr * 1.4); g.stroke();
      g.fillStyle = '#ffffff';
      g.globalAlpha = 0.55 + 0.45 * Math.sin(run.time * 8 + e.id);
      g.beginPath(); g.arc(x, cy - rr * 1.5, rr * 0.2, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    } else if (behavior === 'blink') {
      g.strokeStyle = 'rgba(255,255,255,.6)';
      g.setLineDash([4, 4]); g.lineDashOffset = -run.time * 20;
      g.beginPath(); g.ellipse(x, cy - rr * 1.1, rr * 0.6, rr * 0.22, 0, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
    } else if (behavior === 'sprint') {
      g.fillStyle = 'rgba(255,255,255,.5)';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(x + s * rr * 0.88, cy - rr * 0.15);
        g.lineTo(x + s * rr * 1.5, cy - rr * 0.5);
        g.lineTo(x + s * rr * 1.32, cy + rr * 0.25);
        g.closePath(); g.fill();
      }
    } else if (behavior === 'bomber') {
      g.strokeStyle = '#ffe08a'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x, cy - rr * 0.85); g.quadraticCurveTo(x + rr * 0.3, cy - rr * 1.2, x + rr * 0.12, cy - rr * 1.4); g.stroke();
      g.fillStyle = '#ffd166';
      g.globalAlpha = 0.55 + 0.45 * Math.sin(run.time * 14 + e.id);
      g.beginPath(); g.arc(x + rr * 0.12, cy - rr * 1.46, rr * 0.2, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    } else if (behavior === 'shooter') {
      const fx = run.player && run.player.x > e.x ? 1 : -1;
      g.fillStyle = shadeHex(e.color || '#ffd6a3', 0.74);
      g.beginPath(); g.ellipse(x + fx * rr * 0.95, cy, rr * 0.3, rr * 0.24, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(10,14,32,.7)';
      g.beginPath(); g.arc(x + fx * rr * 1.08, cy, rr * 0.1, 0, Math.PI * 2); g.fill();
    }
    // 类型专属配件：与名牌身份相符的 2.5D 道具（弹幕条 / 獠牙 / 翅膀 / 齿轮 …）
    const prop = MINION_PROP[e.type];
    if (prop) prop(g, x, cy, rr, feet);
    // 眼白 + 瞳孔（看向豆沙）
    let dx = 1, dy = 0;
    if (run.player) {
      dx = run.player.x - e.x; dy = run.player.y - e.y;
      const dd = Math.hypot(dx, dy) || 1; dx /= dd; dy /= dd;
    }
    const ex = rr * 0.34, ey = cy - rr * 0.26, er = Math.max(2.6, rr * 0.27);
    for (const s of [-1, 1]) {
      g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(x + s * ex, ey, er, er * 1.12, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#141a33';
      g.beginPath(); g.arc(x + s * ex + dx * er * 0.4, ey + dy * er * 0.4, er * 0.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.beginPath(); g.arc(x + s * ex + dx * er * 0.4 - er * 0.2, ey + dy * er * 0.4 - er * 0.22, er * 0.18, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  // 寒冰减速：脚下冰面 + 冰裂纹 + 冰晶 + 身体冰蓝罩
  function drawChillFrost(g, e, x, cy, rr, feet) {
    g.save();
    g.globalAlpha = 0.6 + 0.2 * Math.sin(run.time * 7);
    g.fillStyle = 'rgba(150,230,255,.55)';
    g.beginPath(); g.ellipse(x, feet, rr * 1.2, rr * 0.44, 0, 0, Math.PI * 2); g.fill();
    const chillK = clamp((e.chill || 0) / 1.8, .22, 1);
    g.globalAlpha = .12 + .12 * chillK; g.fillStyle = '#d8f8ff';
    g.beginPath(); g.ellipse(x - rr * .12, cy - rr * .2, rr * .66, rr * .34, -.12, Math.PI, Math.PI * 2); g.fill();
    g.globalAlpha = 0.95; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5;
    g.beginPath(); g.ellipse(x, feet, rr * 1.2, rr * 0.44, 0, 0, Math.PI * 2); g.stroke();
    g.globalAlpha = 0.7; g.lineWidth = 1;
    for (let k = 0; k < 4; k++) {
      const a = k * 1.57 + 0.6;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * rr * 0.2, feet + Math.sin(a) * rr * 0.08);
      g.lineTo(x + Math.cos(a) * rr * 1.0, feet + Math.sin(a) * rr * 0.36);
      g.stroke();
    }
    // Frozen impact facets: broken crystalline plates stay on the contact plane.
    g.globalAlpha = .48 + .2 * chillK; g.strokeStyle = '#e8fbff'; g.lineWidth = 1.1;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + (e.id % 7) * .23;
      const r0 = rr * (.22 + (k % 2) * .08), r1 = rr * (.86 + (k % 3) * .04);
      const x0 = x + Math.cos(a) * r0, y0 = feet + Math.sin(a) * r0 * .42;
      const x1 = x + Math.cos(a) * r1, y1 = feet + Math.sin(a) * r1 * .42;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
      g.lineTo(x + Math.cos(a + .13) * r1 * .72, feet + Math.sin(a + .13) * r1 * .72 * .42); g.stroke();
    }
    g.globalAlpha = 1; g.fillStyle = '#eafcff';
    for (let k = 0; k < 5; k++) {
      const a = run.time * 0.5 + k * 1.256 + (e.id % 13) * 0.4;
      const cx2 = x + Math.cos(a) * rr * 1.05, cy2 = feet + Math.sin(a) * rr * 0.38;
      g.beginPath();
      g.moveTo(cx2, cy2 - rr * 0.4);
      g.lineTo(cx2 + rr * 0.13, cy2);
      g.lineTo(cx2 - rr * 0.13, cy2);
      g.closePath(); g.fill();
    }
    if (e.id % 3 === 0) {
      for (let k = 0; k < 2; k++) {
        const a = run.time * .7 + e.id * .19 + k * Math.PI;
        const px = x + Math.cos(a) * rr * .72, py = feet + Math.sin(a) * rr * .28;
        drawSurvParticle(g, SURV_VFX.frostParticles, Math.floor(run.time * 4 + e.id + k * 23), px - 7, py - 7, 14, 14, .25 * chillK);
      }
    }
    g.globalAlpha = 0.2; g.fillStyle = '#9fe8ff';
    g.beginPath(); g.arc(x, cy, rr, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  // 敌人：2.5D 贴地 token —— 脚底阴影 + 体积渐变 + 接触暗面 + 上下浮动
  // 首领按 shape 画专属剪影（巨像 / 兽 / 蛛 / 口 / 法袍 / 翼 / 机械），小怪画眼睛与行为特征
  function drawEnemy(g, e, x, y) {
    const rr = e.r * (e.pop > 0 ? 1 + 0.07 * e.pop : 1);
    const bob = Math.sin(run.time * 6 + (e.id % 97) * 0.65) * 1.6;
    const hit = e.hitVisual;
    const hitAge = hit ? Math.max(0, run.time - hit.at) : 99;
    const hitK = hitAge < 0.2 ? 1 - hitAge / 0.2 : 0;
    const hlen = Math.hypot(hit ? hit.dx : 0, hit ? hit.dy : 0) || 1;
    const hdx = hit ? hit.dx / hlen : 0, hdy = hit ? hit.dy / hlen : 0;
    let faderLift = 0;
    if (e.bossKey === 'fader_brute' && e.visualSlamAt != null) {
      const slamAge = run.time - e.visualSlamAt;
      if (slamAge >= 0 && slamAge < .72) faderLift = e.r * .045 * easeOutCubic(slamAge / .72);
      else if (slamAge < .95) faderLift = e.r * .045 - e.r * .23 * easeOutCubic((slamAge - .72) / .23);
      else if (slamAge < 1.16) faderLift = -e.r * .185 * (1 - easeOutCubic((slamAge - .95) / .21));
    }
    const cy = y + bob + hdy * hitK * 1.5 + faderLift; // 立牌位移只在绘制层，脚底阴影仍固定
    const feet = y + e.r * 0.92;     // 固定贴地脚底，浮动不带偏移
    const col = e.color || '#ff6b6b';
    drawShadow(g, x, feet, e.r * 0.95);
    g.save();
    // 冲锋预备压低重心；受击沿来源方向短促挤压，再快速回正。
    if (e.chargeState === 1) {
      const prepDur = e.chargeT0 > 0 ? e.chargeT0 : 0.75;
      const prep = clamp(1 - (e.chargeT || 0) / prepDur, 0, 1);
      g.translate(x, cy); g.rotate((e.chargeVy || 0) * 0.1 - (e.chargeVx || 0) * 0.08); g.scale(1.04, 1 - prep * 0.055); g.translate(-x, -cy);
    }
    if (hitK > 0) {
      const ha = Math.atan2(hdy, hdx);
      g.translate(x + hdx * hitK * 1.4, cy + hdy * hitK * 1.4);
      g.rotate(ha); g.scale(1 - hitK * 0.075, 1 + hitK * 0.045); g.rotate(-ha);
      g.translate(-x, -cy);
    }
    const bossSpriteHeight = e.boss ? drawBossSprite(g, e, x, feet, BOSS_SPRITE[e.bossKey]) : 0;
    const minionSpriteHeight = !e.boss ? drawEnemySprite(g, e, x, feet, ENEMY_SPRITE[e.type]) : 0;
    const bossDetailR = bossSpriteHeight ? Math.max(rr, bossSpriteHeight * .42) : rr;
    const shaped = e.boss && e.shape && BOSS_SHAPE_BODY[e.shape];
    if (bossSpriteHeight) {
      // Sprite is the sole body silhouette; procedural signature pieces stay as mechanic overlays.
      drawBossSignature(g, e, x, cy, bossDetailR, feet);
    } else if (shaped) {
      BOSS_SHAPE_BODY[e.shape](g, e, x, cy, rr, col, feet);
      drawBossSignature(g, e, x, cy, rr, feet);
    } else if (!minionSpriteHeight) {
    // 1) 体积：左上受光、右下压暗的球体渐变
    const grd = g.createRadialGradient(x - rr * 0.36, cy - rr * 0.44, rr * 0.12, x, cy + rr * 0.1, rr * 1.28);
    grd.addColorStop(0, shadeHex(col, 1.55));
    grd.addColorStop(0.45, shadeHex(col, 1.0));
    grd.addColorStop(1, shadeHex(col, 0.48));
    g.fillStyle = grd;
    g.beginPath(); g.arc(x, cy, rr, 0, Math.PI * 2); g.fill();
    // 2) 底部接触暗面：贴地的重量感
    g.globalAlpha = 0.26; g.fillStyle = '#060a18';
    g.beginPath(); g.ellipse(x, cy + rr * 0.66, rr * 0.76, rr * 0.28, 0, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
    // 3) 顶部高光 + 左上边缘光
    g.globalAlpha = 0.3; g.fillStyle = '#ffffff';
    g.beginPath(); g.ellipse(x - rr * 0.26, cy - rr * 0.48, rr * 0.44, rr * 0.24, -0.35, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 0.35; g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1.5, rr * 0.09);
    g.beginPath(); g.arc(x, cy, rr - g.lineWidth * 0.5, Math.PI * 1.02, Math.PI * 1.72); g.stroke();
    g.globalAlpha = 1;
    // 4) 描边：普通 / 精英 / 首领
    g.lineWidth = e.boss ? 4 : (e.elite ? 3 : 1.5);
    g.strokeStyle = e.boss ? '#fff2b2' : (e.elite ? '#ffe08a' : 'rgba(255,255,255,.5)');
      g.beginPath(); g.arc(x, cy, rr, 0, Math.PI * 2); g.stroke();
    }
    // 小怪的 2.5D 表情与行为特征（眼睛 + 按行为加装配件）
    if (!e.boss && !minionSpriteHeight) drawMinionFace(g, e, x, cy, rr, feet);
    // 寒冰减速：脚下结出冰面与冰晶，身体泛出冰蓝
    if (e.chill > 0) drawChillFrost(g, e, x, cy, rr, feet);
    // 终幕·安可的「幕障」护盾环 / 静电巨像的水晶力场环
    if (e.boss && (e.absorbT > 0 || (e.crystals && e.crystals.length && bossCrystalCount(run, e) > 0))) {
      g.save();
      const ringCol = e.absorbT > 0 ? '#7ee8f2' : '#8fe8ff';
      g.globalAlpha = 0.35 + 0.25 * Math.abs(Math.sin(run.time * 5));
      g.strokeStyle = ringCol; g.lineWidth = 10;
      g.beginPath(); g.arc(x, cy, bossDetailR + 14, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 0.9; g.lineWidth = 3; g.strokeStyle = '#ffffff';
      g.setLineDash([10, 7]); g.lineDashOffset = -run.time * 40;
      g.beginPath(); g.arc(x, cy, bossDetailR + 14, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
    // 5) 精英护盾：环绕的蓝色盾条
    if (e.shieldHp > 0 && e.shieldMax > 0) {
      g.strokeStyle = '#8fd8ff'; g.lineWidth = 4;
      g.beginPath();
      g.arc(x, cy, rr + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(e.shieldHp / e.shieldMax, 0, 1));
      g.stroke();
      g.lineWidth = 1.5; g.strokeStyle = 'rgba(143,216,255,.4)';
      g.beginPath(); g.arc(x, cy, rr + 6, 0, Math.PI * 2); g.stroke();
    }
    if (e.flash > 0) {
      // 局部方向高光，不再整只怪/异形首领盖白圆。
      const hitR = bossSpriteHeight ? bossSpriteHeight * .42 : rr;
      const hx = x + hdx * hitR * 0.66, hy = cy + hdy * hitR * 0.48;
      const fa = Math.min(1, e.flash / 0.12) * (e.boss ? 0.42 : 0.7);
      g.globalAlpha = fa;
      g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(hx, hy, hitR * (e.boss ? 0.24 : 0.34), hitR * 0.17, Math.atan2(hdy, hdx), 0, Math.PI * 2); g.fill();
      if (hitK > 0) {
        const spark = survImage(SURV_VFX.spark);
        if (spark && spark.complete && spark.naturalWidth) {
          g.save(); g.globalAlpha = hitK * (hit.heavy ? .46 : .24); g.translate(hx, hy); g.rotate(Math.atan2(hdy, hdx));
          g.drawImage(spark, -10, -5, 20, 10); g.restore();
        }
        g.globalAlpha = hitK * (e.boss ? 0.6 : 0.85);
        g.strokeStyle = hit.heavy ? '#fff1bb' : '#ffffff'; g.lineWidth = e.boss ? 2 : 1.6; g.lineCap = 'round';
        for (let k = -1; k <= 1; k++) {
          const ox = -hdy * k * hitR * 0.13, oy = hdx * k * hitR * 0.13;
          g.beginPath(); g.moveTo(hx + ox, hy + oy);
          g.lineTo(hx + ox + hdx * Math.max(8, hitR * .2 + k * k * 2), hy + oy + hdy * Math.max(6, hitR * .14 + k * k * 2)); g.stroke();
        }
        if (hit.heavy) {
          g.globalAlpha = hitK * (e.boss ? .48 : .7); g.strokeStyle = '#fff4d0'; g.lineWidth = e.boss ? 1.8 : 1.3;
          g.beginPath(); g.moveTo(hx - 5, hy); g.lineTo(hx + 5, hy); g.moveTo(hx, hy - 4); g.lineTo(hx, hy + 4); g.stroke();
        }
      }
      g.globalAlpha = 1;
    }
    if (e.marked > 0) {
      g.strokeStyle = '#d7b8ff'; g.lineWidth = 2; g.setLineDash([4, 4]);
      g.beginPath(); g.arc(x, cy, bossDetailR + 5, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    }
    // 6) 铺垫词缀：登场前小怪带首领同色虚线圈 + ⚠
    if (e.omen && BOSS_DEFS[e.omen]) {
      g.save();
      g.globalAlpha = 0.75 + 0.25 * Math.sin(run.time * 7);
      g.strokeStyle = BOSS_DEFS[e.omen].color || '#ffb35c';
      g.lineWidth = 2; g.setLineDash([5, 5]); g.lineDashOffset = -run.time * 22;
      g.beginPath(); g.ellipse(x, feet, e.r * 1.05, e.r * 0.4, 0, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      g.font = '11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('⚠', x + rr * 0.7, cy - rr * 0.95);
      g.restore();
    }
    // 7) 名牌：浅底深字，压在身体下缘
    const label = e.label;
    g.font = 'bold ' + Math.max(10, Math.min(20, rr * 0.72)) + 'px "Microsoft YaHei",sans-serif';
    const lw = g.measureText(label).width + 10;
    const ly = bossSpriteHeight ? feet - bossSpriteHeight * .17 : cy + rr * 0.34;
    g.fillStyle = 'rgba(250,252,255,.78)';
    g.beginPath();
    if (g.roundRect) g.roundRect(x - lw / 2, ly - rr * 0.3, lw, rr * 0.6, rr * 0.3);
    else g.rect(x - lw / 2, ly - rr * 0.3, lw, rr * 0.6);
    g.fill();
    g.fillStyle = '#10162e';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, x, ly + 0.5);
    // 8) 精英词缀徽章
    if (e.elite && e.affix) {
      const badge = { charge: '⚡', burst: '💥', shield: '🛡', split: '⧉' }[e.affix];
      if (badge) {
        const bx = x + rr * 0.78, by = cy - rr * 0.78;
        g.fillStyle = 'rgba(16,22,46,.92)';
        g.beginPath(); g.arc(bx, by, 9, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#ffe08a'; g.lineWidth = 1.5; g.stroke();
        g.font = '11px sans-serif'; g.fillStyle = '#ffe08a';
        g.fillText(badge, bx, by + 0.5);
      }
    }
    // 9) 血条：精英 / 首领
    if (e.elite || e.boss) {
      const w = Math.max(42, bossSpriteHeight ? bossSpriteHeight * 1.18 : rr * 2.2), h = 5;
      const hy = bossSpriteHeight ? feet - bossSpriteHeight - 12 : cy - rr - 12;
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x - w / 2, hy, w, h);
      g.fillStyle = e.boss ? '#ffe08a' : '#ff9cc2';
      g.fillRect(x - w / 2, hy, w * clamp(e.hp / e.maxHp, 0, 1), h);
      // 首领破防易伤：青色易伤刻度
      if (e.boss && e.weakT > 0) {
        g.strokeStyle = '#7ee8f2'; g.lineWidth = 1.5;
        g.strokeRect(x - w / 2 - 1.5, hy - 1.5, w + 3, h + 3);
      }
    }
    if (e.stun > 0) {
      g.font = '12px sans-serif'; g.fillText('💫', x + rr * 0.8, cy - rr * 0.8);
    }
    g.restore();
  }
  // 合体同事：紧贴豆沙身后的 2.5D 跟班立牌
  function drawCompanion(g, x, y, f, i, key) {
    const img = companionImg(f.face);
    const feetY = y + COMP_H / 2;
    drawShadow(g, x, feetY, COMP_H * 0.26);
    const action = run.compVisuals && run.compVisuals[key];
    const age = action ? run.time - action.startAt : 99;
    const cast = action ? clamp(1 - age / action.dur, 0, 1) : 0;
    const phase = action ? clamp(age / action.dur, 0, 1) : 1;
    const smooth = easeOutCubic(phase);
    const bob = Math.sin(run.time * 4.5 + i * 1.7) * 0.75;
    let squash = 1, stretch = 1, lean = 0, recoil = 0;
    if (cast > 0) {
      if (key === 'xingxi') { // 下沉蓄力，随后前倾冲出
        squash = 0.93 + 0.09 * smooth; stretch = 1.05 - 0.08 * smooth; lean = -0.15 * cast; recoil = 5 * smooth;
      } else if (key === 'dongaili' || key === 'shengge') { // 吸气后仰，再压向目标
        squash = 0.96 + 0.07 * Math.sin(smooth * Math.PI); stretch = 1 + 0.07 * (1 - smooth); lean = 0.16 * (1 - smooth) - 0.13 * smooth; recoil = -3 * (1 - smooth) + 4 * smooth;
      } else if (key === 'haruka') { // 向下压缩后回弹，不做直上直下跳
        squash = 0.9 + 0.1 * smooth; stretch = 1.06 - 0.05 * smooth; recoil = 2 * smooth;
      } else if (key === 'yuka') { // 盖印式下压
        squash = phase < 0.48 ? 1 - 0.1 * (phase / 0.48) : 0.9 + 0.1 * smooth; stretch = 1.04;
      } else if (key === 'anwan') { lean = -0.1 * (1 - smooth); recoil = 5 * smooth; }
      else if (key === 'qibao') { squash = 1.03; lean = -0.04; }
      else if (key === 'rutice') { lean = -0.08 * smooth; recoil = 4 * smooth; }
      else { squash = 0.95 + 0.05 * smooth; recoil = 3 * smooth; }
    }
    const aim = run.player ? Math.atan2(run.player.facingY || 0, run.player.facingX || 1) : 0;
    g.save(); g.translate(x + Math.cos(aim) * recoil, y + bob);
    g.rotate(lean); g.scale(squash, stretch);
    if (!drawStandee(g, img, 0, 0, COMP_H)) {
      // 素材未就绪：圆形头像兜底
      const r = 15;
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
      g.fillStyle = f.color; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.8; g.stroke();
      g.fillStyle = '#111a33'; g.font = 'bold 13px "Microsoft YaHei",sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(f.short, 0, 0.5);
    }
    g.restore();
    // 技能身份对应不同动作提示，不再共用起跳；高光短促且不覆盖危险预警。
    if (cast > 0) {
      const fdx = Math.cos(aim), fdy = Math.sin(aim);
      const fx = x + fdx * COMP_H * 0.3, fy = y + bob - COMP_H * 0.12 + fdy * 10;
      g.save();
      if (key === 'qibao') {
        const groundY = feetY, beamX = fx + fdx * 4;
        const beamK = phase < .38 ? 0 : (phase < .64 ? (phase - .38) / .26 : 1 - (phase - .64) / .36);
        const bk = clamp(beamK, 0, 1);
        // 摆框锁定 → 地面闪光斑 → 上升光柱 → 收束；不覆盖危险区的红色轮廓。
        g.globalAlpha = phase < .42 ? .26 : .18 * (1 - phase);
        g.strokeStyle = '#fff4bd'; g.lineWidth = 1.8;
        g.beginPath(); g.rect(fx - 9, fy - 8, 18, 16); g.stroke();
        g.beginPath(); g.moveTo(fx - 13, fy); g.lineTo(fx - 7, fy); g.moveTo(fx + 7, fy); g.lineTo(fx + 13, fy); g.stroke();
        g.globalAlpha = (.22 + bk * .18) * cast; g.fillStyle = '#ffe8a3';
        g.beginPath(); g.ellipse(beamX, groundY, 8 + bk * 9, 3 + bk * 3, 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = (.52 * (1 - phase * .42)) * (bk > 0 ? 1 : 0);
        const beamH = COMP_H * (.45 + bk * 1.2), topY = groundY - beamH;
        const bw = 4 + bk * 6;
        const outer = g.createLinearGradient(0, topY, 0, groundY);
        outer.addColorStop(0, 'rgba(255,244,190,0)'); outer.addColorStop(.55, 'rgba(255,228,147,.18)'); outer.addColorStop(1, 'rgba(255,226,139,.42)');
        g.fillStyle = outer;
        g.beginPath(); g.moveTo(beamX - bw * .5, topY); g.lineTo(beamX + bw * .5, topY); g.lineTo(beamX + bw, groundY); g.lineTo(beamX - bw, groundY); g.closePath(); g.fill();
        drawSurvStrip(g, SURV_VFX_STRIPS.blueColumn, phase, 1, beamX - bw * 1.35, topY, bw * 2.7, beamH, .16 * bk);
        const core = g.createLinearGradient(0, topY, 0, groundY);
        core.addColorStop(0, 'rgba(255,255,255,.02)'); core.addColorStop(.56, 'rgba(255,250,226,.5)'); core.addColorStop(1, 'rgba(255,255,245,.94)');
        g.globalAlpha = .78 * bk; g.fillStyle = core;
        g.beginPath(); g.moveTo(beamX - bw * .18, topY + beamH * .08); g.lineTo(beamX + bw * .18, topY + beamH * .08); g.lineTo(beamX + bw * .28, groundY); g.lineTo(beamX - bw * .28, groundY); g.closePath(); g.fill();
        g.globalAlpha = .68 * bk; g.strokeStyle = '#fff9df'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(beamX, topY + 2); g.lineTo(beamX, groundY - 1); g.stroke();
        drawSurvStrip(g, SURV_VFX_STRIPS.impactStrip, phase, 1, beamX - 13, groundY - 18, 26, 26, .26 * bk);
        for (let k = 0; k < 5; k++) {
          const rise = (run.time * 1.4 + k * .19 + i * .13) % 1;
          const px = beamX + Math.sin(run.time * 2 + k * 2.4 + i) * bw * .58;
          const py = groundY - rise * beamH;
          g.globalAlpha = (1 - rise) * .5 * bk; g.fillStyle = k % 2 ? '#fff7ce' : '#ffe07b';
          g.beginPath(); g.arc(px, py, 1 + (1 - rise), 0, Math.PI * 2); g.fill();
        }
      } else if (key === 'haruka') {
        const iceR = 16 + smooth * 18;
        g.globalAlpha = 0.18 * (1 - phase); g.fillStyle = '#9fe8ff';
        g.beginPath(); g.ellipse(x, feetY, iceR, (5 + smooth * 6), 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 0.72 * (1 - phase); g.strokeStyle = '#d7f8ff'; g.lineWidth = 2;
        g.beginPath(); g.ellipse(x, feetY, iceR, 5 + smooth * 6, 0, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = .7 * (1 - phase); g.strokeStyle = '#f2feff'; g.lineWidth = 1.2;
        for (let k = 0; k < 7; k++) {
          const a = k * Math.PI * 2 / 7 + .13;
          const px = x + Math.cos(a) * iceR, py = feetY + Math.sin(a) * iceR * .42;
          g.beginPath(); g.moveTo(px - Math.cos(a) * 5, py - Math.sin(a) * 2.1);
          g.lineTo(px + Math.cos(a) * 6, py + Math.sin(a) * 2.5);
          g.moveTo(px, py); g.lineTo(px + Math.cos(a + .7) * 4, py + Math.sin(a + .7) * 1.7); g.stroke();
          g.fillStyle = '#eafcff'; g.beginPath(); g.moveTo(px + Math.cos(a) * 4, py + Math.sin(a) * 1.7); g.lineTo(px - Math.sin(a) * 2, py + Math.cos(a) * 1.2); g.lineTo(px + Math.sin(a) * 2, py - Math.cos(a) * 1.2); g.closePath(); g.fill();
        }
      } else if (key === 'limo') {
        g.globalAlpha = 0.18 + 0.2 * Math.sin(run.time * 8); g.strokeStyle = f.color; g.lineWidth = 2;
        g.beginPath(); g.ellipse(x, feetY, COMP_H * 0.48, COMP_H * 0.18, 0, 0, Math.PI * 2); g.stroke();
      } else {
        g.globalAlpha = cast * (phase < 0.2 ? 0.42 : 0.75);
        g.strokeStyle = f.color || '#ffd166'; g.lineWidth = key === 'shengge' ? 3 : 2;
        for (let k = 0; k < (key === 'shengge' ? 3 : 2); k++) {
          const rr2 = 9 + k * 7 + smooth * 6;
          g.beginPath(); g.ellipse(fx + fdx * k * 6, fy + fdy * k * 4, rr2, rr2 * 0.42, aim, -0.8, 0.8); g.stroke();
        }
      }
      g.restore();
    }
  }
  function drawTitleScene(g, W, H) {
    // 简单竹林剪影（按视野宽度铺开）
    const cols = Math.max(8, Math.round(W / 120));
    const step = W / cols;
    g.save();
    for (let i = 0; i < cols; i++) {
      const x = step * i + step * 0.5 + (i % 2) * step * 0.16;
      g.fillStyle = 'rgba(126,224,129,.07)'; g.fillRect(x, 0, 10, H);
      g.fillStyle = 'rgba(126,224,129,.1)';
      for (let y = 60; y < H; y += 118) { g.beginPath(); g.ellipse(x + 30, y, 28, 7, -0.5, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(x - 22, y + 52, 24, 6, 0.5, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  }
  function drawPlayer(g, p, x, y) {
    const feetY = y + PLAYER_H / 2;
    drawShadow(g, x, feetY, PLAYER_H * 0.26);
    const slots = p.visualActions || {};
    const actionOrder = ['hit', 'slash', 'whirl', 'cast', 'shot'];
    const priority = { hit: 100, slash: 80, whirl: 70, cast: 60, shot: 20 };
    let act = null, actPriority = -1;
    for (let i = 0; i < actionOrder.length; i++) {
      const candidate = slots[actionOrder[i]];
      if (!candidate || !(candidate.dur > 0)) continue;
      const age = run.time - candidate.startAt;
      if (age < 0 || age >= candidate.dur) continue;
      const score = priority[candidate.kind] || 0;
      if (score > actPriority) { act = candidate; actPriority = score; }
    }
    // 旧存档/外部调试字段兜底；新增分槽状态始终为可选。
    if (!act && p.visualAction && p.visualAction.dur > 0 && run.time - p.visualAction.startAt < p.visualAction.dur) act = p.visualAction;
    const age = act ? Math.max(0, run.time - act.startAt) : (p.castT > 0 ? 0.18 - p.castT : 99);
    const dur = act ? act.dur : 0.18;
    const t = clamp(age / dur, 0, 1);
    const attack = act ? Math.max(0, 1 - t) : clamp(p.castT / 0.18, 0, 1);
    const angle = act ? act.angle : (p.castAng || 0);
    const shotAct = slots.shot;
    const shotAge = shotAct ? run.time - shotAct.startAt : (p.castT > 0 ? 0.18 - p.castT : 99);
    const shotDur = shotAct ? shotAct.dur : 0.18;
    const shotValid = shotAct && shotAge >= 0 && shotAge < shotDur;
    const shotT = shotValid ? clamp(shotAge / shotDur, 0, 1) : (p.castT > 0 ? clamp(1 - p.castT / 0.18, 0, 1) : 1);
    const shotActive = shotT < 1;
    const shotAngle = shotAct && shotActive ? shotAct.angle : (p.castAng || 0);
    const burst = easeOutCubic(Math.min(1, t * 1.35));
    const recoil = attack > 0 ? (-4.2 * (1 - burst) + 1.6 * Math.sin(Math.PI * burst)) : 0;
    const dash = p.dashT > 0 ? clamp(1 - p.dashT / 0.17, 0, 1) : 0;
    const dashA = Math.atan2(p.dashVy || p.facingY || 0, p.dashVx || p.facingX || 1);
    const walk = Math.sin(run.time * 8) * (Math.abs(p.dashVx || 0) + Math.abs(p.dashVy || 0) > 0 ? 1.25 : 0.45);
    const compression = attack > 0 && t < 0.2 ? 1 - 0.055 * (1 - t / 0.2) : 1;
    const lean = attack > 0 ? Math.sin(burst * Math.PI) * 0.075 : 0;
    g.save();
    g.translate(x, y + walk);
    // 冲刺残影仅属于画面：锚点、碰撞和影子都留在真实脚底位置。
    if (dash > 0) {
      const dx = Math.cos(dashA), dy = Math.sin(dashA);
      for (let k = 2; k >= 1; k--) {
        g.save(); g.translate(-dx * (8 + k * 5) * (1 - dash * 0.25), -dy * (5 + k * 3));
        g.rotate(dashA); g.scale(0.94, 1.08); g.rotate(-dashA);
        g.globalAlpha = 0.10 + 0.06 * (2 - k);
        drawStandee(g, playerStandee, 0, 0, PLAYER_H);
        g.restore();
      }
    }
    g.translate(Math.cos(angle) * recoil, Math.sin(angle) * recoil * 0.55);
    if (dash > 0) { g.rotate(dashA); g.scale(0.94, 1.08); g.rotate(-dashA); }
    g.rotate(lean); g.scale(compression, 1 / compression);
    // 豆沙全身立牌贴地站立；动作只作用于绘制变换。
    const ok = drawStandee(g, playerStandee, 0, 0, PLAYER_H);
    if (!ok) {
      g.beginPath(); g.arc(0, 0, 21, 0, Math.PI * 2); g.fillStyle = '#ffe8b0'; g.fill();
      g.lineWidth = 3; g.strokeStyle = p.invuln > 0 ? '#ffffff' : '#ffb8d2'; g.stroke();
      g.save();
      g.beginPath(); g.arc(0, 0, 17, 0, Math.PI * 2); g.clip();
      if (faceImg && faceImg.complete && faceImg.naturalWidth > 0) {
        g.drawImage(faceImg, -17, -17, 34, 34);
      } else {
        g.fillStyle = '#7ee081'; g.fillRect(-17, -17, 34, 34);
        g.fillStyle = '#152340'; g.font = 'bold 18px "Microsoft YaHei",sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('豆', 0, 1);
      }
      g.restore();
    }
    // 射击爆发帧是最亮点，随后迅速收尖，不做渐淡大圆。
    if (shotActive) {
      const side = (p.visualShotSeq || 0) % 2 ? 1 : -1;
      const shotBurst = easeOutCubic(Math.min(1, shotT * 1.35));
      const mfx = Math.cos(shotAngle) * (31 + shotBurst * 2);
      const mfy = Math.sin(shotAngle) * 19 - 3 + side * 2;
      const flash = Math.max(0, 1 - Math.abs(shotT - 0.24) / 0.34);
      const mr = 3 + 8 * flash * (1 - shotT * 0.6);
      g.save();
      g.globalAlpha = flash;
      g.translate(mfx, mfy); g.rotate(shotAngle); g.scale(1.45, 0.72);
      g.fillStyle = '#fff4bd';
      g.beginPath(); g.moveTo(mr * 1.8, 0); g.lineTo(-mr * 0.55, -mr * 0.45); g.lineTo(-mr * 0.2, 0); g.lineTo(-mr * 0.55, mr * 0.45); g.closePath(); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(-mr * 0.55, 0); g.lineTo(mr * 1.35, 0); g.stroke();
      // 身后两条后坐速度线
      g.globalAlpha = (1 - shotT) * 0.48; g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.5;
      g.beginPath();
      for (let s = -1; s <= 1; s += 2) {
        const px = -Math.cos(shotAngle) * 25 - Math.sin(shotAngle) * 7 * s;
        const py = -Math.sin(shotAngle) * 15 + Math.cos(shotAngle) * 5 * s;
        g.moveTo(px, py); g.lineTo(px - Math.cos(shotAngle) * 11 * (1 - shotT), py - Math.sin(shotAngle) * 7 * (1 - shotT));
      }
      g.stroke();
      g.restore();
    }
    if ((p.shield || 0) > 0) {
      g.strokeStyle = '#b39ddb'; g.lineWidth = 3; g.globalAlpha = 0.85;
      g.beginPath(); g.ellipse(0, 0, PLAYER_H * 0.4, PLAYER_H * 0.46, 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
    }
    if (p.hurtFlash > 0) {
      g.fillStyle = 'rgba(255,80,110,' + (0.22 * p.hurtFlash / 0.25).toFixed(3) + ')';
      g.beginPath(); g.ellipse(0, 0, PLAYER_H * 0.4, PLAYER_H * 0.46, 0, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  function drawBar(g, x, y, w, h, ratio, bg, fill, border) {
    g.fillStyle = bg; g.fillRect(x, y, w, h);
    g.fillStyle = fill; g.fillRect(x, y, w * clamp(ratio, 0, 1), h);
    g.strokeStyle = border || 'rgba(255,255,255,.55)'; g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
  }
  function drawCanvasHud(g, W, H) {
    if (!run) return;
    const p = run.player;
    // 左下：生命 / 经验
    const bw = 250, hpY = H - 62, xpY = H - 38;
    g.save();
    drawBar(g, 18, hpY, bw, 16, p.hp / p.maxHp, 'rgba(7,12,28,.78)', p.hp / p.maxHp < 0.3 ? '#ff5f7e' : '#ff86a8', 'rgba(255,255,255,.65)');
    g.fillStyle = '#fff'; g.font = 'bold 12px "Microsoft YaHei",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('生命 ' + Math.ceil(p.hp) + ' / ' + p.maxHp, 24, hpY + 8.5);
    drawBar(g, 18, xpY, bw, 9, p.xp / p.xpNext, 'rgba(7,12,28,.78)', '#8ef0a5', 'rgba(255,255,255,.45)');
    g.fillStyle = '#eaf6ff'; g.font = '11px "Microsoft YaHei",sans-serif';
    g.fillText('Lv.' + p.level + ' · 竹笋 ' + Math.floor(p.xp) + ' / ' + p.xpNext, 18 + bw + 10, xpY + 4.5);
    if ((p.shield || 0) > 0) {
      g.fillStyle = '#d7c4f7'; g.font = 'bold 12px "Microsoft YaHei",sans-serif';
      g.fillText('🛡 护盾 ×' + p.shield, 24, hpY - 10);
    }
    // 冲刺状态（Shift / 手机按钮）
    const dashReady = p.dashCd <= 0 && p.dashT <= 0;
    g.fillStyle = dashReady ? '#7ee8ff' : '#8b9cc4';
    g.font = 'bold 12px "Microsoft YaHei",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(dashReady ? '⚡ 冲刺就绪 (Shift)' : '⚡ 冲刺 ' + p.dashCd.toFixed(1) + 's', 18 + bw + 10, hpY + 8);
    // boss 血条
    let boss = null;
    for (let i = 0; i < run.enemies.length; i++) { const e = run.enemies[i]; if (e.boss && e.hp > 0 && !e.dead) { boss = e; break; } }
    if (boss) {
      const bx = W / 2 - 190, by = 16;
      const def = BOSS_DEFS[boss.bossKey];
      g.fillStyle = '#fff'; g.font = 'bold 14px "Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText((def.name || '首领') + (boss.phase >= 3 ? ' · 终阶' : boss.phase === 2 ? ' · 狂暴' : '') + '  ' + Math.ceil(boss.hp) + ' / ' + boss.maxHp, W / 2, by + 7);
      drawBar(g, bx, by + 18, 380, 13, boss.hp / boss.maxHp, 'rgba(7,12,28,.8)', def.color || '#ff6b6b', 'rgba(255,255,255,.7)');
      // 破防易伤窗口提示
      if (boss.weakT > 0) {
        g.fillStyle = '#7ee8f2'; g.font = 'bold 12px "Microsoft YaHei",sans-serif';
        g.fillText('破防易伤 ' + boss.weakT.toFixed(1) + 's', W / 2 + 208, by + 24);
      }
      // 幕障吸收（终幕·安可）
      if (boss.absorbT > 0) {
        g.fillStyle = '#7ee8f2'; g.font = 'bold 12px "Microsoft YaHei",sans-serif';
        g.fillText('幕障吸收 ' + Math.round(boss.absorbed || 0) + ' · ' + boss.absorbT.toFixed(1) + 's 后返还', W / 2, by + 43);
      }
      // 电场水晶护盾（静电巨像）
      if (boss.crystals && boss.crystals.length) {
        const cn = bossCrystalCount(run, boss);
        if (cn > 0) {
          g.fillStyle = '#8fe8ff'; g.font = 'bold 12px "Microsoft YaHei",sans-serif';
          g.fillText('电场水晶 ×' + cn + ' · 本体减伤 60%（先拆水晶）', W / 2, by + 43);
        }
      }
      // 首领在屏幕外时画边缘指示箭头
      const camX = ARENA_W <= W ? (ARENA_W - W) / 2 : clamp(p.x - W / 2, 0, ARENA_W - W);
      const camY = ARENA_H <= H ? (ARENA_H - H) / 2 : clamp(p.y - H / 2, 0, ARENA_H - H);
      const bsx = boss.x - camX, bsy = boss.y - camY;
      if (bsx < 20 || bsx > W - 20 || bsy < 20 || bsy > H - 20) {
        const ang = Math.atan2(bsy - H / 2, bsx - W / 2);
        const dx = Math.cos(ang), dy = Math.sin(ang);
        const tx = dx !== 0 ? (W / 2 - 34) / Math.abs(dx) : 1e9;
        const ty = dy !== 0 ? (H / 2 - 34) / Math.abs(dy) : 1e9;
        const t = Math.min(tx, ty);
        g.save();
        g.translate(W / 2 + dx * t, H / 2 + dy * t);
        g.rotate(ang);
        g.fillStyle = def.color || '#ff6b6b';
        g.beginPath(); g.moveTo(15, 0); g.lineTo(-9, -10); g.lineTo(-9, 10); g.closePath(); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
        g.restore();
      }
    } else {
      // 下一位首领登场预警（参考主流幸存者的 BOSS INCOMING 提示）
      let nextBoss = null;
      for (let i = 0; i < run.schedule.length; i++) {
        const b = run.schedule[i];
        if (!run.spawnedBosses[b.key]) { nextBoss = b; break; }
      }
      if (nextBoss) {
        const remain = nextBoss.t - run.time;
        if (remain <= 12 && remain > 0) {
          const def = BOSS_DEFS[nextBoss.key];
          g.save();
          g.globalAlpha = 0.55 + Math.sin(run.time * 9) * 0.45;
          g.fillStyle = '#ffb35c'; g.font = 'bold 16px "Microsoft YaHei",sans-serif';
          g.textAlign = 'center'; g.textBaseline = 'top';
          g.fillText('⚠ ' + (def.name || '首领') + ' 即将登场 · ' + Math.ceil(remain) + 's', W / 2, 46);
          g.globalAlpha = 0.85;
          g.fillStyle = '#dfe8ff'; g.font = '12px "Microsoft YaHei",sans-serif';
          g.fillText((def.tagline || '') + ' — ' + (def.desc || ''), W / 2, 70);
          g.restore();
        }
      }
    }
    // 生存进度 + 当前节点（左上角，避开首领血条）
    const node = THEMES[themeIndexNow(run)] || THEMES[0];
    const plan = planAt(run, run.node) || { key: 'echo_maw', theme: 0 };
    const bossCount = run.plan ? run.plan.length : 5;
    g.fillStyle = node.accent || '#eaf6ff'; g.font = 'bold 12px "Microsoft YaHei",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText('节点 ' + (run.node + 1) + '/' + bossCount + ' · ' + node.name, 18, 12);
    if (run.time < FINAL_BOSS_TIME) {
      g.fillStyle = 'rgba(234,246,255,.78)'; g.font = '12px "Microsoft YaHei",sans-serif';
      g.fillText('距离终场 ' + fmtTime(FINAL_BOSS_TIME - run.time), 18, 29);
    } else {
      g.fillStyle = '#ffe08a'; g.font = 'bold 12px "Microsoft YaHei",sans-serif';
      g.fillText('最终战：击败终场首领！', 18, 29);
    }
    if ((run.bulletFreeze || 0) > 0) {
      g.fillStyle = '#9feaff'; g.font = 'bold 12px "Microsoft YaHei",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText('🔇 静音中 ' + run.bulletFreeze.toFixed(1) + 's', 18, 46);
    }
    // 区域环境事件提示
    if (run.zoneEventText && run.zoneEventUntil > run.time) {
      g.save();
      g.globalAlpha = 0.6 + 0.35 * Math.sin(run.time * 8);
      g.fillStyle = node.accent || '#ffb35c'; g.font = 'bold 14px "Microsoft YaHei",sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'top';
      g.fillText('⚠ 区域事件 · ' + run.zoneEventText, W / 2, 44);
      g.restore();
    }
    // 换场横幅：进入新节点时显示节点名与下一位首领提示
    const sinceNode = run.time - (run.nodeChangedAt || 0);
    const bossIntro = boss && typeof boss.spawnedAt === 'number' ? run.time - boss.spawnedAt : 99;
    if (sinceNode >= 0 && sinceNode < 3.4 && bossIntro >= 3.6) {
      const a = sinceNode > 2.6 ? Math.max(0, 1 - (sinceNode - 2.6) / 0.8) : 1;
      const slide = Math.min(1, sinceNode / 0.25);
      g.save();
      g.globalAlpha = a;
      g.fillStyle = 'rgba(8,12,28,.72)';
      const nw = 520, nh = 54, nx = W / 2 - nw / 2, ny = 62 + (1 - slide) * -8;
      if (g.roundRect) { g.beginPath(); g.roundRect(nx, ny, nw, nh, 14); g.fill(); }
      else g.fillRect(nx, ny, nw, nh);
      g.strokeStyle = node.accent || '#ffd166'; g.lineWidth = 1.5;
      if (g.roundRect) { g.beginPath(); g.roundRect(nx, ny, nw, nh, 14); g.stroke(); }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#ffffff'; g.font = 'bold 16px "Microsoft YaHei",sans-serif';
      g.fillText('节点 ' + (run.node + 1) + '/' + bossCount + ' · ' + node.name, W / 2, ny + 18);
      const nb = BOSS_DEFS[plan.key];
      g.fillStyle = '#c7d4f4'; g.font = '12px "Microsoft YaHei",sans-serif';
      g.fillText('下一位首领：' + (nb ? nb.name + '（' + (nb.archetype === 'melee' ? '近战型' : nb.archetype === 'ranged' ? '远程型' : '混合型') + '）「' + nb.tagline + '」' : ''), W / 2, ny + 38);
      g.restore();
    }
    // 首领登场说明：3.6 秒内展示名字、招式与应对
    if (boss && bossIntro >= 0 && bossIntro < 3.6) {
      const def = BOSS_DEFS[boss.bossKey];
      if (def) {
        const a = bossIntro > 2.8 ? Math.max(0, 1 - (bossIntro - 2.8) / 0.8) : 1;
        g.save();
        g.globalAlpha = a;
        const bw2 = Math.min(660, W - 40), bh2 = 50, bx2 = W / 2 - bw2 / 2, by2 = boss.absorbT > 0 ? 86 : 58;
        g.fillStyle = 'rgba(8,12,28,.76)';
        if (g.roundRect) { g.beginPath(); g.roundRect(bx2, by2, bw2, bh2, 12); g.fill(); }
        else g.fillRect(bx2, by2, bw2, bh2);
        g.strokeStyle = def.color || '#ff6b6b'; g.lineWidth = 1.5;
        if (g.roundRect) { g.beginPath(); g.roundRect(bx2, by2, bw2, bh2, 12); g.stroke(); }
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#ffffff'; g.font = 'bold 15px "Microsoft YaHei",sans-serif';
        g.fillText(def.name + ' · ' + (def.archetype === 'melee' ? '近战型' : def.archetype === 'ranged' ? '远程型' : '混合型') + '「' + (def.tagline || '') + '」', W / 2, by2 + 16);
        g.fillStyle = '#c7d4f4'; g.font = '11.5px "Microsoft YaHei",sans-serif';
        g.fillText(def.desc || '', W / 2, by2 + 35);
        g.restore();
      }
    }
    g.restore();
  }

  // ---------- 输入 / 生命周期 ----------
  function readInput() {
    let x = 0, y = 0;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (keys.KeyW || keys.ArrowUp) y -= 1;
    if (keys.KeyS || keys.ArrowDown) y += 1;
    if (pointer && pointer.active) {
      const dx = pointer.cx - pointer.ox, dy = pointer.cy - pointer.oy;
      const d = hypot(dx, dy);
      const reach = pointer.touch ? 52 : 46;
      if (d > 8) { const m = Math.min(1, d / reach); x += (dx / d) * m; y += (dy / d) * m; }
    }
    const l = hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    inputVec.x = x; inputVec.y = y;
    return inputVec;
  }
  function onKeyDown(e) {
    if (!active) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return;
    if (window.LidoushaLeaderboard && typeof window.LidoushaLeaderboard.hasOverlay === 'function' && window.LidoushaLeaderboard.hasOverlay()) return;
    const code = e.code;
    if (e.key === 'Escape') return;
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      if (run && run.stage === 'playing') { e.preventDefault(); if (!e.repeat) doDash(); }
      return;
    }
    if (code === 'Enter' || code === 'Space') {
      if (!run && $('sv-title') && !$('sv-title').hidden) { e.preventDefault(); startRun(); return; }
      if (run && run.stage === 'result') { e.preventDefault(); startRun(); return; }
      if (run && run.stage === 'levelup') { e.preventDefault(); pickChoice(0); return; }
    }
    if (run && run.stage !== 'result' && /^[4-7]$/.test(e.key)) { e.preventDefault(); useItemUI(Number(e.key) - 4); return; }
    if (run && run.stage === 'levelup' && /^[1-3]$/.test(e.key)) { e.preventDefault(); pickChoice(Number(e.key) - 1); return; }
    if (keys[code] !== true) keys[code] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(code) >= 0) e.preventDefault();
  }
  function onKeyUp(e) { keys[e.code] = false; }
  // 手机虚拟摇杆：触摸点作为摇杆基座，手指推动圆头移动
  function showStick(cx, cy) {
    const st = $('sv-stick');
    if (!st || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    st.hidden = false;
    st.style.left = (cx - rect.left) + 'px';
    st.style.top = (cy - rect.top) + 'px';
    moveKnob(0, 0);
  }
  function moveKnob(dx, dy) {
    const st = $('sv-stick');
    if (!st || st.hidden) return;
    const k = st.firstElementChild;
    if (!k) return;
    const d = hypot(dx, dy);
    const m = d > 0 ? Math.min(1, d / 52) * 33 : 0;
    k.style.transform = 'translate(' + (d > 0 ? (dx / d) * m : 0).toFixed(1) + 'px,' + (d > 0 ? (dy / d) * m : 0).toFixed(1) + 'px)';
  }
  function hideStick() {
    const st = $('sv-stick');
    if (st) st.hidden = true;
  }
  function onPointerDown(e) {
    if (!active) return;
    if (!canvas) return;
    if (e.button != null && e.button !== 0 && e.pointerType === 'mouse') return;
    const touch = e.pointerType !== 'mouse';
    pointer = { active: true, touch, pointerId: e.pointerId, ox: e.clientX, oy: e.clientY, cx: e.clientX, cy: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    if (touch) showStick(e.clientX, e.clientY);
    e.preventDefault();
  }
  function onPointerMove(e) {
    if (!pointer || !pointer.active || pointer.pointerId !== e.pointerId) return;
    pointer.cx = e.clientX; pointer.cy = e.clientY;
    if (pointer.touch) moveKnob(e.clientX - pointer.ox, e.clientY - pointer.oy);
  }
  function onPointerUp(e) {
    if (pointer && pointer.pointerId === e.pointerId) { pointer.active = false; hideStick(); }
  }
  function bindUI() {
    if (uiBound) return;
    canvas = $('sv-canvas');
    if (!canvas) return;
    uiBound = true;
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const dashBtn = $('sv-dash-btn');
    if (dashBtn) {
      dashBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        try { dashBtn.blur(); } catch (err) {}
        doDash();
      });
    }
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('blur', () => { keys = {}; if (pointer) pointer.active = false; hideStick(); });
    // 全屏自适应：容器尺寸变化（转屏、窗口缩放、弹窗布局）时重算画布
    try {
      const stage = canvas.parentElement;
      if (stage && typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => { try { resizeCanvas(); } catch (err) {} });
        ro.observe(stage);
      } else {
        window.addEventListener('resize', resizeCanvas);
      }
    } catch (err) { window.addEventListener('resize', resizeCanvas); }
    window.addEventListener('orientationchange', resizeCanvas);
  }
  function frame(ts) {
    if (!active) return;
    rafId = requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 0.08) dt = 0.08;
    if (run && run.stage === 'playing') {
      if (run.viewW !== viewW) { run.viewW = viewW; run.viewH = viewH; }
      step(run, dt, readInput());
      if (run.stage === 'levelup') showChoices();
      if (run.stage === 'result') showResult();
      updateHud(false);
    }
    try { draw(); } catch (e) { /* 绘制失败不打断游戏循环 */ }
  }
  function openUI() {
    if (!ensureDom()) return;
    ensureStyle();
    preloadSurvivorAssets();
    bindUI();
    active = true;
    run = null;
    keys = {}; pointer = null; inputVec = { x: 0, y: 0 };
    bestScore = 0;
    try { bestScore = parseInt(localStorage.getItem('survivor_best') || '0', 10) || 0; } catch (e) {}
    try {
      const savedDiff = localStorage.getItem('survivor_diff') || '';
      if (DIFF_DEFS[savedDiff]) selectedDiff = savedDiff;
    } catch (e) {}
    const putText = (id, val) => { const el = $(id); if (el) el.textContent = String(val); };
    putText('sv-time', '00:00');
    putText('sv-level', '1');
    putText('sv-kills', '0');
    putText('sv-best', bestScore);
    const fusionWrap = $('sv-fusions'); if (fusionWrap) fusionWrap.innerHTML = '';
    const itemsWrap = $('sv-items'); if (itemsWrap) { itemsWrap.hidden = true; itemsWrap.innerHTML = ''; }
    lastHud = ''; lastFusions = ''; lastItems = ''; resultShownFor = null;
    followTrail = []; compPts = [];
    showTitle();
    updateHud(true);
    resizeCanvas();
    draw();
    if (rafId) cancelAnimationFrame(rafId);
    lastTs = 0;
    rafId = requestAnimationFrame(frame);
    // 弹窗布局稳定后再算一次，避免动画期间尺寸不准
    requestAnimationFrame(() => { try { resizeCanvas(); draw(); } catch (e) {} });
  }
  function closeUI() {
    active = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    keys = {}; pointer = null;
    hideStick();
  }

  function boot() {
    if (!ensureDom()) return;
    ensureStyle();
    bindUI();
    window.__gameHooks = window.__gameHooks || {};
    window.__gameHooks.survivor = function (action) {
      if (action === 'open') openUI();
      else if (action === 'close') closeUI();
      // 仅本地或 ?dev=1 时暴露当前局，便于肉眼验证机制（线上返回 undefined）
      else if (action === 'run') {
        const dev = location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.search.indexOf('dev=1') >= 0;
        return dev ? run : undefined;
      }
    };
    if (typeof window.__gameHookReady === 'function') {
      try { window.__gameHookReady('survivor'); } catch (e) {}
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
