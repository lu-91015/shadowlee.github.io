/* 豆沙幸存者 · 同事合体（幸存者肉鸽）
 * 极简 UI 的幸存者玩法：豆沙在竹林直播间被弹幕和直播事故包围，升级时选择与同事合体。
 * 引擎不依赖 DOM，可在 Node 下 require 做自动仿真。
 */
(function (global) {
  'use strict';

  const VIEW_W = 960;
  const VIEW_H = 600;
  const FINAL_BOSS_TIME = 900; // 15:00 终场时计（参考主流幸存者 15~30 分钟一局）
  const BOSS_OVERTIME = 90; // 最终首领出场 90 秒后开始暴走，避免无限风筝
  const MAX_ENEMIES = 260;
  const MAX_PICKUPS = 500;
  // 六个节点：每个节点从换场开始、到该节点首领战结束；背景、小怪与首领机制成一套
  // 2:00 回声巨喉 → 4:30 剧本暴君 → 7:00 断线蛛后 → 9:30 过载混音魔 → 12:00 午夜追光者 → 15:00 终场时计
  const BOSS_SCHEDULE = [
    { t: 120, key: 'mic' },
    { t: 270, key: 'prompter' },
    { t: 420, key: 'router' },
    { t: 570, key: 'mixer' },
    { t: 720, key: 'spotlight' },
    { t: FINAL_BOSS_TIME, key: 'alarm' },
  ];
  const DIFF_ORDER = ['easy', 'normal', 'hard'];
  const DIFF_DEFS = {
    easy: { id: 'easy', name: '休闲', hp: 0.8, dmg: 0.8, spawn: 0.85, boss: 0.78, score: 0.85, note: '敌人更少更脆，适合第一次开播' },
    normal: { id: 'normal', name: '标准', hp: 1, dmg: 1, spawn: 1, boss: 1, score: 1, note: '标准直播间，撑到 15:00 准时下播' },
    hard: { id: 'hard', name: '噩梦', hp: 1.3, dmg: 1.25, spawn: 1.2, boss: 1.3, score: 1.3, note: '弹幕如潮、首领更硬，结算分数 ×1.3' },
  };

  // ---------------------------------------------------------------------------
  // 一次性道具（低概率掉落，拾取后点击或按 4~7 使用）与设备支援卡
  // 参考 VS 的地面道具（鸡腿/时停/清屏/磁铁）与 Survivor.io 的补给/进化思路
  // ---------------------------------------------------------------------------
  const MAX_ITEM_SLOTS = 4;
  const MAX_ITEM_DROPS = 12;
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
  const PASSIVE_ORDER = ['lamp', 'director', 'metronome', 'crit', 'thermos', 'earpiece', 'glowstick', 'amp', 'cooler', 'fuse', 'editor', 'coffee'];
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
  // 节点专属小怪（每个首领两套小怪，机制与其能力主题一致；已移除「盒」类敌人）
  const ENEMY_TYPES = {
    // 节点 1 回声前厅：弹幕与回声团（回声巨喉）
    danmu:  { label: '弹', color: '#58b7ff', hp: 16, speed: 68, dmg: 6, r: 11, xp: 1, behavior: 'basic' },
    echo:   { label: '回', color: '#ffb35c', hp: 20, speed: 56, dmg: 6, r: 12, xp: 1, behavior: 'pulse' },
    // 节点 2 提词回廊：乱码字与标点（剧本暴君）
    zi:     { label: '字', color: '#ffc078', hp: 24, speed: 74, dmg: 8, r: 13, xp: 2, behavior: 'zigzag' },
    fenhao: { label: '；', color: '#b39ddb', hp: 30, speed: 60, dmg: 9, r: 14, xp: 2, behavior: 'basic' },
    // 节点 3 断线机房：数据包与丢包问号（断线蛛后）
    packet: { label: '包', color: '#4dd0e1', hp: 28, speed: 88, dmg: 9, r: 12, xp: 2, behavior: 'blink' },
    wenhao: { label: '？', color: '#8fb8ff', hp: 34, speed: 56, dmg: 11, r: 15, xp: 3, behavior: 'pulse' },
    // 节点 4 混音熔炉：音符与旋钮（过载混音魔）
    yin:    { label: '音', color: '#f78fb3', hp: 34, speed: 70, dmg: 12, r: 14, xp: 3, behavior: 'zigzag' },
    xuan:   { label: '旋', color: '#c792ea', hp: 42, speed: 46, dmg: 14, r: 17, xp: 4, behavior: 'pulse' },
    // 节点 5 午夜舞台：飞蛾与影子（午夜追光者）
    e:      { label: '蛾', color: '#ffd166', hp: 40, speed: 82, dmg: 13, r: 13, xp: 4, behavior: 'sprint' },
    ying:   { label: '影', color: '#9d8cff', hp: 48, speed: 54, dmg: 15, r: 16, xp: 5, behavior: 'blink' },
    // 节点 6 下播钟楼：指针与铃铛（终场时计）
    zhen:   { label: '针', color: '#7ee8f2', hp: 48, speed: 84, dmg: 15, r: 14, xp: 4, behavior: 'sprint' },
    ling:   { label: '铃', color: '#4dd0e1', hp: 58, speed: 42, dmg: 17, r: 19, xp: 5, behavior: 'pulse' },
  };

  // 重新设计的首领名（不再依赖直播间梗）：名字 + 机制短句 + 说明，用于 HUD 与登场提示
  const BOSS_DEFS = {
    mic: {
      name: '回声巨喉', label: '回声', color: '#ffb35c', hp: 3400, speed: 44, dmg: 15, r: 40, xp: 130, touchCd: 0.8,
      tagline: '声浪回响 · 延迟回声', desc: '每一圈声浪都会晚一拍再响一次，看准间隙穿过去。小怪：弹幕、回声团。',
    },
    prompter: {
      name: '剧本暴君', label: '剧本', color: '#ff9f43', hp: 9000, speed: 40, dmg: 17, r: 44, xp: 210, touchCd: 0.8,
      tagline: '字幕扇形 · 乱码齐射', desc: '扇形字幕与失控乱码交替扫射，二阶段还会在脚下落墨。小怪：乱码字、标点。',
    },
    router: {
      name: '断线蛛后', label: '断线', color: '#7ee0ff', hp: 16500, speed: 38, dmg: 18, r: 46, xp: 290, touchCd: 0.8,
      tagline: '旋转信号 · 断线重连', desc: '旋转信号臂封走位，还会断线重连闪现到身边。小怪：数据包、丢包问号。',
    },
    mixer: {
      name: '过载混音魔', label: '混音', color: '#f78fb3', hp: 25000, speed: 40, dmg: 18, r: 48, xp: 360, touchCd: 0.8,
      tagline: '节拍音浪 · 重低音脉冲', desc: '旋转音律之间砸下扩散的重低音脉冲，别被声浪边缘扫到。小怪：音符、旋钮。',
    },
    spotlight: {
      name: '午夜追光者', label: '追光', color: '#ffd166', hp: 33000, speed: 42, dmg: 19, r: 50, xp: 430, touchCd: 0.8,
      tagline: '追踪光柱 · 聚光落点', desc: '放出一道缓慢追踪豆沙的光柱，被锁定后立刻横向拉开。小怪：飞蛾、影子。',
    },
    alarm: {
      name: '终场时计', label: '时计', color: '#4dd0e1', hp: 47000, speed: 42, dmg: 20, r: 52, xp: 560, touchCd: 0.8, final: true,
      tagline: '钟摆指针 · 加时暴走', desc: '两根钟摆指针绕着本体旋转，拖到加时后越转越快。小怪：指针、铃铛。',
    },
  };

  // 节点 = 从换场开始到节点末尾的首领战；背景风格、小怪池与首领一一对应
  const NODES = [
    { key: 'mic', name: '回声前厅', boss: 'mic', accent: '#ffb35c', desc: '吸音棉包覆的录音前厅，声浪在四壁之间来回弹跳。', minions: [['danmu', 6], ['echo', 4]] },
    { key: 'prompter', name: '提词回廊', boss: 'prompter', accent: '#ff9f43', desc: '永不翻页的字幕长廊，错字与标点四处乱窜。', minions: [['zi', 6], ['fenhao', 4]] },
    { key: 'router', name: '断线机房', boss: 'router', accent: '#7ee0ff', desc: '信号忽明忽暗的机房，数据包与丢包问号闪烁穿梭。', minions: [['packet', 6], ['wenhao', 4]] },
    { key: 'mixer', name: '混音熔炉', boss: 'mixer', accent: '#f78fb3', desc: '过载轰鸣的混音熔炉，音符与旋钮踩着重低音逼近。', minions: [['yin', 6], ['xuan', 4]] },
    { key: 'spotlight', name: '午夜舞台', boss: 'spotlight', accent: '#ffd166', desc: '追光游移的午夜舞台，飞蛾扑光、影子随行。', minions: [['e', 6], ['ying', 4]] },
    { key: 'alarm', name: '下播钟楼', boss: 'alarm', accent: '#4dd0e1', desc: '最后一班的钟楼，指针疾走、铃铛回响。', minions: [['zhen', 6], ['ling', 4]] },
  ];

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
        x: 0, y: 0, r: 16, hp: 120, maxHp: 120, speed: 218,
        level: 1, xp: 0, xpNext: xpNeed(1), pickup: 72, xpMult: 1,
        invuln: 0, hurtFlash: 0, facingX: 1, facingY: 0, overdrive: 0,
      },
      upgrades: {}, passives: {}, timers: {}, casts: {},
      node: 0, nodeChangedAt: 0, // 当前节点与最近换场时间（背景、小怪池随节点切换）
      enemies: [], projectiles: [], bullets: [], pickups: [], effects: [], zones: [], rings: [],
      hazards: [], // 地面预警：延迟爆炸圈 / 旋转光束（首领与词缀机制）
      spawnedBosses: {}, pendingOmenKey: null, // 已登场首领 / 铺垫中的下一位首领
      items: [], itemDrops: [], bulletFreeze: 0,
      damageTexts: [], shake: 0, viewW: 0, viewH: 0,
      stats: { kills: 0, eliteKills: 0, bossKills: 0, damage: 0, xp: 0, levelUps: 0, revives: 0, itemsDropped: 0, itemsUsed: 0 },
      nextSpawn: 0.5, nextEliteTime: 45, revivesUsed: 0,
      aura: { r: 0, slow: 0 }, result: null,
    };
    FUSION_ORDER.forEach((k) => { run.upgrades[k] = 0; });
    PASSIVE_ORDER.forEach((k) => { run.passives[k] = 0; });
    run.player.shield = 0;
    run.upgrades.dousha = 1;
    run.timers.dousha = 0.35;
    run.casts = {};
    return run;
  }

  function getFusion(key) { return FUSIONS[key] || null; }
  function getLevel(run, key) { return run && run.upgrades ? (run.upgrades[key] || 0) : 0; }
  function getPassive(run, key) { return run && run.passives ? (run.passives[key] || 0) : 0; }
  function cdMult(run) {
    const base = Math.max(0.55, 1 - 0.07 * getPassive(run, 'director'));
    return Math.max(0.35, base * (run && run.player && run.player.overdrive > 0 ? 0.5 : 1));
  }
  function rollChoices(run) {
    const owned = [];
    const fresh = [];
    const passives = [];
    FUSION_ORDER.forEach((key) => {
      const lv = getLevel(run, key);
      if (lv >= FUSIONS[key].max) return;
      if (lv > 0) owned.push(key); else fresh.push(key);
    });
    PASSIVE_ORDER.forEach((key) => {
      if (getPassive(run, key) < PASSIVES[key].max) passives.push(key);
    });
    shuffle(run, owned);
    shuffle(run, fresh);
    shuffle(run, passives);
    const picked = [];
    // 先保证有 2 张合体卡（优先已有合体 + 新同事），第三张有概率刷出设备支援卡
    if (owned.length) picked.push(owned.pop());
    if (fresh.length) picked.push(fresh.pop());
    while (picked.length < 2 && (owned.length || fresh.length)) {
      if (owned.length && (!fresh.length || rand(run) < 0.55)) picked.push(owned.pop());
      else if (fresh.length) picked.push(fresh.pop());
      else picked.push(owned.pop());
    }
    if (picked.length >= 2 && passives.length && run.player.level >= 3 && rand(run) < 0.45) {
      picked.push(passives.pop());
    }
    while (picked.length < 3 && (owned.length || fresh.length)) {
      if (owned.length && (!fresh.length || rand(run) < 0.55)) picked.push(owned.pop());
      else if (fresh.length) picked.push(fresh.pop());
      else picked.push(owned.pop());
    }
    while (picked.length < 3 && passives.length) picked.push(passives.pop());
    // 如果可用选项不足 3 个（几乎不会发生），补通用强化
    while (picked.length < 3) picked.push('__heal_' + picked.length);
    shuffle(run, picked);
    return picked.map((key) => {
      if (key.indexOf('__heal_') === 0) {
        return { key: 'heal', generic: true, level: 1, isNew: false, title: '奶茶续命', desc: '回复 25 点生命，最大生命 +8。', color: '#f7b267', short: '奶' };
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
    run.result = {
      victory: !!victory, time: +run.time.toFixed(2), level: p.level, kills: run.stats.kills,
      eliteKills: run.stats.eliteKills, bossKills: run.stats.bossKills, score,
      difficulty: df.id, diffName: df.name, scoreMult: df.score,
      upgrades: active, passives: activePassives, revives: run.stats.revives,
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
        damageEnemy(run, e, dmg);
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
    // 精英护盾：先吸收，破盾瞬间硬直 1 秒
    let absorbed = 0;
    if (e.shieldHp > 0) {
      absorbed = Math.min(e.shieldHp, dmg);
      e.shieldHp -= absorbed;
      dmg -= absorbed;
      e.flash = Math.max(e.flash || 0, 0.1);
      e.pop = 1;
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
          dropXp(run, e.x, e.y, e.xp || 60);
          const finalBoss = !!BOSS_DEFS[e.bossKey] && BOSS_DEFS[e.bossKey].final;
          addPickup(run, e.x + 14, e.y, 'heal', finalBoss ? 40 : 24);
          if (!finalBoss) spawnItemDrop(run, e.x + 26, e.y, pick(run, ITEM_ORDER));
          addPulse(run, e.x, e.y, e.r * 3.2, e.color || '#fff', 0.5);
          if (finalBoss) finishRun(run, true);
          else {
            // 进入下一节点：背景、小怪池与下一位首领说明同步切换
            let idx = -1;
            for (let bi = 0; bi < BOSS_SCHEDULE.length; bi++) if (BOSS_SCHEDULE[bi].key === e.bossKey) { idx = bi; break; }
            if (idx >= 0 && run.node <= idx && idx + 1 < NODES.length) {
              run.node = idx + 1;
              run.nodeChangedAt = run.time;
            }
          }
        } else {
          dropXp(run, e.x, e.y, e.xp || 1);
          if (e.elite) addPickup(run, e.x + 10, e.y, 'heal', 16);
          if (!e.summoned) {
            const dropChance = e.elite ? 0.07 : 0.0008;
            if (rand(run) < dropChance) spawnItemDrop(run, e.x, e.y, pick(run, ITEM_ORDER));
          }
        }
      }
    }
    return dmg;
  }
  function damageEnemiesInRadius(run, x, y, radius, dmg, opts) {
    const arr = run.enemies.slice();
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e.hp <= 0 || e.dead) continue;
      if (dist2(e.x, e.y, x, y) <= (radius + e.r) * (radius + e.r)) damageEnemy(run, e, dmg, opts);
    }
  }
  function hurtPlayer(run, amount) {
    const p = run.player;
    if (!p || run.stage !== 'playing' || p.invuln > 0) return false;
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
  // 生成敌人
  // ---------------------------------------------------------------------------
  function scaleNow(run) {
    const t = run.time / 60;
    const df = DIFF_DEFS[run.difficulty] || DIFF_DEFS.normal;
    return {
      hp: (1 + t * 0.55 + Math.pow(t, 1.6) * 0.065) * df.hp,
      dmg: (1 + t * 0.16) * df.dmg,
    };
  }
  function pickEnemyType(run) {
    const node = NODES[run.node] || NODES[0];
    let total = 0;
    for (let i = 0; i < node.minions.length; i++) {
      if (ENEMY_TYPES[node.minions[i][0]]) total += node.minions[i][1];
    }
    let r = rand(run) * total;
    for (let i = 0; i < node.minions.length; i++) {
      const k = node.minions[i][0];
      if (!ENEMY_TYPES[k]) continue;
      r -= node.minions[i][1];
      if (r <= 0) return k;
    }
    return node.minions[0][0];
  }
  function spawnPoint(run) {
    const p = run.player;
    const hw = (run.viewW || VIEW_W) / 2 + 60, hh = (run.viewH || VIEW_H) / 2 + 60;
    let x, y;
    const side = randInt(run, 4);
    if (side === 0) { x = p.x + (rand(run) * 2 - 1) * hw; y = p.y - hh; }
    else if (side === 1) { x = p.x + (rand(run) * 2 - 1) * hw; y = p.y + hh; }
    else if (side === 2) { x = p.x - hw; y = p.y + (rand(run) * 2 - 1) * hh; }
    else { x = p.x + hw; y = p.y + (rand(run) * 2 - 1) * hh; }
    return { x, y };
  }
  function spawnEnemy(run, typeKey, x, y, opts) {
    opts = opts || {};
    const def = ENEMY_TYPES[typeKey] || ENEMY_TYPES.danmu;
    const sc = scaleNow(run);
    const mult = opts.elite ? 7 : 1;
    const hp = Math.round(def.hp * sc.hp * mult * (opts.hpMult || 1));
    const e = {
      id: run.nextId++, type: typeKey, x, y, r: def.r * (opts.elite ? 1.5 : 1),
      hp, maxHp: hp, speed: def.speed * (opts.elite ? 0.78 : 1) * (opts.speedMult || 1) * (1 + Math.min(0.3, run.time * 0.0005)),
      dmg: Math.max(1, Math.round(def.dmg * sc.dmg * (opts.elite ? 1.45 : 1))),
      xp: def.xp * (opts.elite ? 10 : 1), color: def.color, label: def.label,
      elite: !!opts.elite, boss: false, marked: 0, stun: 0, hitCd: 0, orbitCd: 0, dead: false, summoned: !!opts.summoned,
      affix: null, omen: null, heat: 0, heatT: 0, weakT: 0,
      chill: 0, chillF: 0, blinkCd: null,
      chargeState: 0, chargeT: 0, chargeCd: 0, chargeTx: 0, chargeTy: 0, chargeVx: 0, chargeVy: 0,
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
  function spawnBoss(run, key) {
    const def = BOSS_DEFS[key];
    if (!def) return null;
    const p = run.player;
    const df = DIFF_DEFS[run.difficulty] || DIFF_DEFS.normal;
    const bossHp = Math.round(def.hp * df.boss);
    const ang = rand(run) * Math.PI * 2;
    const x = p.x + Math.cos(ang) * ((run.viewW || VIEW_W) / 2 + 70);
    const y = p.y + Math.sin(ang) * ((run.viewH || VIEW_H) / 2 + 50);
    const e = {
      id: run.nextId++, type: 'boss_' + key, bossKey: key, boss: true, x, y, r: def.r,
      hp: bossHp, maxHp: bossHp, speed: def.speed, dmg: Math.round(def.dmg * df.dmg), xp: def.xp, color: def.color, label: def.label,
      elite: false, marked: 0, stun: 0, hitCd: 0, orbitCd: 0, dead: false, phase: 1,
      shootTimer: 1.5, summonTimer: 3.5, castCount: 0,
      affix: null, omen: null, heat: 0, heatT: 0, weakT: 0,
      // 通用新机制：冲锋撞 / 点名落点 / 破防硬直
      chargeState: 0, chargeT: 0, chargeCd: 6.5, chargeTx: 0, chargeTy: 0, chargeVx: 0, chargeVy: 0,
      chargeSpd: 0, chargeDur: 0, chargeCdMax: 6.5,
      nameCd: 5.5, sigT: 6, echoT: 0, echoQueue: [],
      sigTimer: 6, spawnedAt: run.time,
      shieldHp: 0, shieldMax: 0, shieldCd: 0,
    };
    run.enemies.push(e);
    addPulse(run, x, y, 100, def.color, 0.6);
    return e;
  }
  // 待登场首领：登场前 25 秒开始给场上小怪挂「铺垫」词缀（弱化版机制）
  function pendingOmen(run) {
    for (let i = 0; i < BOSS_SCHEDULE.length; i++) {
      const b = BOSS_SCHEDULE[i];
      if (run.spawnedBosses[b.key]) continue;
      return run.time >= b.t - 25 ? b.key : null;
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
          damageEnemy(run, e, dmg);
        }
      }
      p.x = x2; p.y = y2;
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
        damageEnemy(run, e, dmg);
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
      run.zones.push({ x, y, r: radius, dmg, timer: 0.55, life: 0.55, color: FUSIONS.yuka.color, boss: lv >= 5 });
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
        damageEnemy(run, e, dmg);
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
      if (dist2(e.x, e.y, p.x, p.y) <= (radius + e.r) * (radius + e.r)) damageEnemy(run, e, 55);
    }
    addPulse(run, p.x, p.y, radius, '#7fd3ff', 0.35);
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

  function updateWeapons(run, dt) {
    const p = run.player;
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
        if (dist2(e.x, e.y, p.x, p.y) <= (radius + e.r) * (radius + e.r)) damageEnemy(run, e, dps * dt, { ignoreMark: true });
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
            damageEnemy(run, e, odmg);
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
        if (trig) trig(run, lv);
        t += (cdTable[lv] || cdTable[cdTable.length - 1] || 1) * cdMult(run);
        if (run.stage !== 'playing') return;
      }
      run.timers[key] = t;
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
          damageEnemy(run, e, ring.dmg);
          if (!e.dead && ring.stun > 0) e.stun = Math.max(e.stun, e.boss ? ring.stun * 0.35 : ring.stun);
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
  function updateHazards(run, dt) {
    const p = run.player;
    for (let i = run.hazards.length - 1; i >= 0; i--) {
      const h = run.hazards[i];
      h.age += dt;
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
          hurtPlayer(run, h.dmg);
          if (run.stage !== 'playing') return;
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
      if (pr.vx || pr.vy) { pr.x += pr.vx * dt; pr.y += pr.vy * dt; }
      if (pr.life <= 0) { run.projectiles.splice(i, 1); continue; }
      if (pr.kind === 'bamboo' || pr.kind === 'wave' || pr.kind === 'note' || pr.kind === 'needle' || pr.kind === 'mind') {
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
            damageEnemy(run, e, dmg);
            if (!e.dead) e.marked = Math.max(e.marked, 3.5);
          } else {
            damageEnemy(run, e, pr.dmg);
          }
          if (run.stage !== 'playing') return;
          if (pr.pierce > 0) { pr.pierce--; if (pr.kind === 'needle') { removed = true; break; } }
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
      if (b.life <= 0 || b.x < p.x - 1200 || b.x > p.x + 1200 || b.y < p.y - 900 || b.y > p.y + 900) {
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
  function updateOmen(run, e, dt) {
    if (e.omenT === undefined || e.omenT === null) e.omenT = 1.6 + rand(run) * 2.4;
    e.omenT -= dt;
    if (e.omenT > 0) return;
    const p = run.player;
    const d = hypot(p.x - e.x, p.y - e.y) || 1;
    // 离豆沙太远或子弹已经很多时先缓一拍，避免无意义的弹幕浪费
    if (d > 500 || run.bullets.length > 240) { e.omenT = 1.4; return; }
    e.omenT = 5.2;
    const ang = Math.atan2(p.y - e.y, p.x - e.x);
    const dmg = Math.max(4, Math.round(e.dmg * 0.7));
    const k = e.omen;
    if (k === 'mic') {
      // 回声巨喉：慢速声波环
      for (let i = 0; i < 4; i++) addBullet(run, e.x, e.y, (Math.PI * 2 * i) / 4 + e.id * 0.37, 108, dmg, 6, '#ffb35c', 4.5);
    } else if (k === 'prompter') {
      // 剧本暴君：朝豆沙的三连字幕
      for (let i = 0; i < 3; i++) addBullet(run, e.x, e.y, ang + (i - 1) * 0.2, 158, dmg, 6, '#ffc078', 4.5);
    } else if (k === 'router') {
      // 断线蛛后：两路旋转信号
      for (let i = 0; i < 2; i++) addBullet(run, e.x, e.y, e.id * 0.5 + i * Math.PI, 132, dmg, 6, '#7ee0ff', 4.5);
    } else if (k === 'mixer') {
      // 过载混音魔：四向旋钮
      for (let i = 0; i < 4; i++) addBullet(run, e.x, e.y, (Math.PI * 2 * i) / 4 + e.id * 0.21, 124, dmg, 6, '#f78fb3', 4.5);
    } else if (k === 'spotlight') {
      // 午夜追光者：一发略带追踪的光点
      addBullet(run, e.x, e.y, ang, 168, dmg, 6, '#ffd166', 4.5);
    } else if (k === 'alarm') {
      // 终场时计：报时铃声扇形
      for (let i = 0; i < 3; i++) addBullet(run, e.x, e.y, ang + (i - 1) * 0.26, 146, dmg, 6, '#7ee8f2', 4.5);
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
        e.x += e.chargeVx * e.chargeSpd * dt;
        e.y += e.chargeVy * e.chargeSpd * dt;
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
        // 节点小怪的移动性格：与首领能力同主题
        const def = ENEMY_TYPES[e.type];
        const beh = def && def.behavior;
        if (beh === 'pulse') {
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
            e.x += mx * hop; e.y += my * hop;
            addEffect(run, { type: 'pulse', x: e.x, y: e.y, r: e.r + 16, maxR: e.r + 16, t: 0, dur: 0.22, color: e.color });
          }
        }
        if (d > p.r + e.r * 0.35) {
          e.x += mx * e.speed * sf * dt;
          e.y += my * e.speed * sf * dt;
        }
      }
      // 接触伤害
      if (e.stun <= 0 && e.hitCd <= 0 && dist2(e.x, e.y, p.x, p.y) <= (e.r + p.r) * (e.r + p.r)) {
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
    // 最终首领加时暴走：避免绕场无限风筝刷分
    const enrageAt = FINAL_BOSS_TIME + BOSS_OVERTIME;
    if (def.final && run.time > enrageAt) {
      e.speed = Math.min(280, (def.speed || 42) + (run.time - enrageAt) * 1.6);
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
    // 冲锋撞：!! 预警蓄力 → 朝豆沙当前位置高速突进（终阶更勤）
    if (e.chargeState === 0) {
      e.chargeCd -= dt;
      if (e.chargeCd <= 0 && e.stun <= 0) {
        const dc = hypot(p.x - e.x, p.y - e.y) || 1;
        // 贴脸时不冲锋（否则必中），先缓一拍拉开距离
        if (dc < 110) { e.chargeCd = 0.6; }
        else {
          e.chargeState = 1;
          e.chargeT = 0.85;
          e.chargeVx = (p.x - e.x) / dc;
          e.chargeVy = (p.y - e.y) / dc;
          e.chargeSpd = 560;
          e.chargeDur = 0.8;
          e.chargeCdMax = e.phase >= 3 ? 5 : (e.phase === 2 ? 6.5 : 8);
        }
      }
    }
    // 点名落点：在豆沙脚下生成 0.95s 延迟红圈，逼走位（二阶段起）
    if (e.phase >= 2) {
      e.nameCd -= dt;
      if (e.nameCd <= 0) {
        e.nameCd = e.phase >= 3 ? 5.5 : 7.5;
        addHazard(run, { kind: 'zone', x: p.x, y: p.y, r: 54, timer: 0.95, dmg: Math.max(7, Math.round(e.dmg * 0.75)), color: e.color || '#ff6b6b' });
        addPulse(run, p.x, p.y, 54, e.color || '#ff6b6b', 0.35);
      }
    }
    // 首领招牌技（每只首领独有；参考 Brotato 的阶段技与 HoloCure 的预警/光束/冲撞）
    const sigTable = { prompter: 7.6, router: 9.2, mixer: 6.8, spotlight: 9.5, alarm: 8.6 };
    if (sigTable[e.bossKey]) {
      if (e.sigTimer == null) e.sigTimer = 6.5;
      e.sigTimer -= dt;
      if (e.sigTimer <= 0) {
        const phaseMult = e.phase >= 3 ? 0.78 : (e.phase === 2 ? 0.9 : 1);
        e.sigTimer = sigTable[e.bossKey] * phaseMult;
        const angP = Math.atan2(p.y - e.y, p.x - e.x);
        if (e.bossKey === 'prompter') {
          // 剧本暴君：失控乱码齐射（随机角度打散走位）
          const cnt = e.phase >= 3 ? 16 : (e.phase === 2 ? 12 : 9);
          for (let i = 0; i < cnt; i++) {
            addBullet(run, e.x, e.y, angP + (rand(run) - 0.5) * Math.PI * 1.5, 145 + rand(run) * 55, 10, 6, '#ffc078', 5);
          }
        } else if (e.bossKey === 'router') {
          // 断线蛛后：断线重连——闪现到豆沙 260 距离外，落点放一圈信号
          addPulse(run, e.x, e.y, 72, '#7ee0ff', 0.35);
          const a = rand(run) * Math.PI * 2;
          e.x = p.x + Math.cos(a) * 260; e.y = p.y + Math.sin(a) * 260;
          if (e.chargeState) { e.chargeState = 0; e.chargeT = 0; }
          addRing(run, e.x, e.y, e.phase >= 3 ? 10 : 8, a, 155, 10, 6, '#7ee0ff', 5);
          addPulse(run, e.x, e.y, 80, '#b8f1ff', 0.4);
        } else if (e.bossKey === 'mixer') {
          // 过载混音魔：重低音脉冲（扩散声浪），二阶段起额外在豆沙脚下砸一下
          addShock(run, { x: e.x, y: e.y, r0: 30, r1: 230, warm: 0.55, dur: 0.55, dmg: Math.max(7, Math.round(e.dmg * 0.7)), color: '#f78fb3' });
          addPulse(run, e.x, e.y, 44, '#f78fb3', 0.3);
          if (e.phase >= 2) addShock(run, { x: p.x, y: p.y, r0: 16, r1: 98, warm: 0.7, dur: 0.45, dmg: Math.max(6, Math.round(e.dmg * 0.6)), color: '#ffd6e7' });
        } else if (e.bossKey === 'spotlight') {
          // 午夜追光者：缓慢追踪豆沙的光柱，终阶再添一道旋转副光
          addBeam(run, { ownerId: e.id, angle: angP, len: 820, width: e.phase >= 3 ? 24 : 20, warm: 0.95, dur: 2.3, track: true, trackRate: e.phase >= 3 ? 1.5 : 1.15, dmg: Math.max(8, Math.round(e.dmg * 0.85)), color: '#ffd166' });
          if (e.phase >= 3) addBeam(run, { ownerId: e.id, angle: angP + Math.PI / 2, len: 680, width: 14, warm: 0.8, dur: 2.2, spin: 1.35, dmg: Math.max(7, Math.round(e.dmg * 0.7)), color: '#fff0b0' });
        } else if (e.bossKey === 'alarm') {
          // 终场时计：钟摆指针——两道旋转光束绕本体扫场
          const dir = (Math.floor(e.castCount / 3) % 2 === 0) ? 1 : -1;
          const spin = (e.phase >= 3 ? 1.35 : 1.05) * dir;
          const baseA = angP + Math.PI / 2;
          addBeam(run, { ownerId: e.id, angle: baseA, len: 760, width: 15, warm: 0.85, dur: 2.9, spin, dmg: Math.max(8, Math.round(e.dmg * 0.8)), color: '#4dd0e1' });
          addBeam(run, { ownerId: e.id, angle: baseA + Math.PI, len: 760, width: 15, warm: 0.85, dur: 2.9, spin, dmg: Math.max(8, Math.round(e.dmg * 0.8)), color: '#7ee8f2' });
        }
      }
    }
    e.shootTimer -= dt;
    e.summonTimer -= dt;
    if (e.shootTimer <= 0) {
      const cdTable = { mic: 2.15, prompter: 1.65, router: 2.0, mixer: 2.25, spotlight: 1.9, alarm: 1.65 };
      e.shootTimer += (cdTable[e.bossKey] || 2) * fast;
      e.castCount++;
      const ang = Math.atan2(p.y - e.y, p.x - e.x);
      if (e.bossKey === 'mic') {
        // 回声巨喉：一圈圈声波，二阶段起每圈晚一拍再响一次
        const n = e.phase >= 3 ? 18 : (e.phase >= 2 ? 14 : 10);
        const base = e.castCount * 0.12;
        addRing(run, e.x, e.y, n, base, 150, 10, 7, '#ffb35c', 5);
        const echoes = e.phase >= 3 ? 2 : (e.phase >= 2 ? 1 : 1);
        if (!e.echoQueue) e.echoQueue = [];
        for (let k = 1; k <= echoes; k++) {
          e.echoQueue.push({
            t: 0.52 * k, x: e.x, y: e.y, count: n, offset: base + k * 0.18,
            speed: 132, dmg: 6, r: 7, color: k === 1 ? '#ffd166' : '#ffe0a3', life: 5,
          });
        }
      } else if (e.bossKey === 'prompter') {
        // 剧本暴君：扇形滚动的字幕条
        const n = e.phase >= 2 ? 5 : 3;
        for (let i = 0; i < n; i++) addBullet(run, e.x, e.y, ang + (i - (n - 1) / 2) * 0.16, 225, 12, 7, '#ffc078', 5);
        if (e.phase >= 2) for (let i = 0; i < 2; i++) addBullet(run, e.x, e.y, ang + (i ? 0.65 : -0.65), 190, 11, 7, '#ffc078', 5);
      } else if (e.bossKey === 'router') {
        // 断线蛛后：旋转的四路信号波纹
        const arms = e.phase >= 2 ? 4 : 3;
        const per = e.phase >= 2 ? 4 : 3;
        const base = e.castCount * 0.5;
        for (let a = 0; a < arms; a++) {
          const armBase = base + (Math.PI * 2 * a) / arms;
          for (let j = 0; j < per; j++) addBullet(run, e.x, e.y, armBase + j * 0.14, 170, 11, 7, '#7ee0ff', 5.5);
        }
        if (e.phase >= 2) for (let i = 0; i < 3; i++) addBullet(run, e.x, e.y, ang + (i - 1) * 0.16, 210, 12, 7, '#b8f1ff', 5);
      } else if (e.bossKey === 'mixer') {
        // 过载混音魔：旋转的音律旋钮与粉色推子
        const n = e.phase >= 2 ? 18 : 14;
        for (let i = 0; i < n; i++) addBullet(run, e.x, e.y, (Math.PI * 2 * i) / n + e.castCount * 0.2, 145, 11, 7, '#f78fb3', 5.5);
        if (e.castCount % 2 === 0) for (let i = 0; i < 6; i++) addBullet(run, e.x, e.y, -e.castCount * 0.35 + (Math.PI * 2 * i) / 6, 195, 10, 6, '#ffd6e7', 5);
        if (e.phase >= 2) for (let i = 0; i < 2; i++) addBullet(run, e.x, e.y, ang + (i ? 0.4 : -0.4), 220, 13, 8, '#ffe0ef', 5);
      } else if (e.bossKey === 'spotlight') {
        // 午夜追光者：光圈 + 追踪光束
        const n = e.phase >= 2 ? 16 : 12;
        for (let i = 0; i < n; i++) addBullet(run, e.x, e.y, (Math.PI * 2 * i) / n + (e.castCount % 2) * 0.2, 160, 11, 7, '#ffd166', 5.5);
        const k = e.phase >= 2 ? 5 : 3;
        for (let i = 0; i < k; i++) addBullet(run, e.x, e.y, ang + (i - (k - 1) / 2) * 0.17, 215, 12, 7, '#fff0b0', 5);
      } else if (e.bossKey === 'alarm') {
        // 终场时计：报时铃声圈 + 指针追踪
        const n = e.phase >= 2 ? 16 : 12;
        for (let i = 0; i < n; i++) addBullet(run, e.x, e.y, (Math.PI * 2 * i) / n + rand(run) * 0.15, 165, 13, 8, '#7ee8f2', 5);
        const k = e.phase >= 2 ? 5 : 3;
        for (let i = 0; i < k; i++) addBullet(run, e.x, e.y, ang + (i - (k - 1) / 2) * 0.14, 235, 13, 7, '#4dd0e1', 5);
      }
    }
    if (e.summonTimer <= 0) {
      const stTable = { mic: 5.2, prompter: 5.8, router: 5.0, mixer: 5.2, spotlight: 5.0, alarm: 5.0 };
      e.summonTimer += (stTable[e.bossKey] || 5) * fast;
      const alive = aliveEnemies(run).length;
      if (alive < MAX_ENEMIES - 6) {
        const around = (type, count, radius) => {
          for (let i = 0; i < count; i++) {
            const a = rand(run) * Math.PI * 2;
            spawnEnemy(run, type, e.x + Math.cos(a) * radius, e.y + Math.sin(a) * radius, { summoned: true });
          }
        };
        // 召来的小怪与首领能力同主题
        if (e.bossKey === 'mic') {
          around('echo', e.phase >= 2 ? 3 : 2, 70);
          around('danmu', 2, 80);
        } else if (e.bossKey === 'prompter') {
          around('zi', e.phase >= 2 ? 4 : 3, 70);
          if (e.phase >= 2) around('fenhao', 1, 80);
        } else if (e.bossKey === 'router') {
          around('packet', e.phase >= 2 ? 4 : 3, 70);
          if (e.phase >= 2) around('wenhao', 1, 80);
        } else if (e.bossKey === 'mixer') {
          around('yin', e.phase >= 2 ? 6 : 4, 70);
          if (e.phase >= 2) around('xuan', 1, 80);
        } else if (e.bossKey === 'spotlight') {
          around('e', e.phase >= 2 ? 3 : 2, 70);
          around('ying', e.phase >= 2 ? 2 : 1, 80);
        } else if (e.bossKey === 'alarm') {
          around('zhen', e.phase >= 2 ? 3 : 2, 70);
          around('ling', e.phase >= 3 ? 2 : 1, 80);
        }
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
  function updateSpawning(run, dt) {
    if (run.time >= FINAL_BOSS_TIME) return;
    let bossAlive = false;
    for (let i = 0; i < run.enemies.length; i++) {
      if (run.enemies[i].boss && run.enemies[i].hp > 0 && !run.enemies[i].dead) { bossAlive = true; break; }
    }
    const df = DIFF_DEFS[run.difficulty] || DIFF_DEFS.normal;
    // 前期节奏加快：开场就有约 1.6 只/秒，2 分钟后逐步进入弹幕潮
    const interval = Math.max(0.22, 0.62 - run.time * 0.00045) * (bossAlive ? 1.35 : 1) / df.spawn;
    run.nextSpawn -= dt;
    let guard = 0;
    while (run.nextSpawn <= 0 && guard++ < 6) {
      run.nextSpawn += interval;
      if (run.enemies.length >= MAX_ENEMIES) continue;
      const batch = Math.min(4, 1 + Math.floor(run.time / 80));
      for (let i = 0; i < batch && run.enemies.length < MAX_ENEMIES; i++) spawnNormalAtEdge(run, false);
    }
    if (run.time >= run.nextEliteTime && run.time < FINAL_BOSS_TIME - 8) {
      run.nextEliteTime += 45;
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

  function step(run, dt, input) {
    if (!run || run.stage !== 'playing') return run;
    dt = Math.max(0, Math.min(0.05, Number(dt) || 0));
    if (dt <= 0) return run;
    run.time += dt;
    const p = run.player;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    if (p.overdrive > 0) p.overdrive = Math.max(0, p.overdrive - dt);
    if (run.bulletFreeze > 0) run.bulletFreeze = Math.max(0, run.bulletFreeze - dt);
    const th = getPassive(run, 'thermos');
    if (th > 0 && p.hp > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + 0.25 * th * dt);
    // 移动（节拍器支援卡提高移速）
    let ix = Number(input && input.x) || 0, iy = Number(input && input.y) || 0;
    const il = hypot(ix, iy);
    if (il > 1) { ix /= il; iy /= il; }
    if (il > 0.01) {
      const moveMult = 1 + 0.08 * getPassive(run, 'metronome');
      p.x += ix * p.speed * moveMult * dt;
      p.y += iy * p.speed * moveMult * dt;
      p.facingX = ix / Math.min(1, il); p.facingY = iy / Math.min(1, il);
    }
    // 首领排程
    for (let i = 0; i < BOSS_SCHEDULE.length; i++) {
      const b = BOSS_SCHEDULE[i];
      if (run.time >= b.t && !run.spawnedBosses[b.key]) {
        run.spawnedBosses[b.key] = true;
        // 玩家没能在下一位首领登场前击杀前一只时，节点仍随新首领强制切换
        if (run.node < i) { run.node = i; run.nodeChangedAt = run.time; }
        spawnBoss(run, b.key);
        // 铺垫结束：场上的「前兆」小怪卸掉词缀，机制正式由首领接管
        for (let j = 0; j < run.enemies.length; j++) {
          if (run.enemies[j].omen === b.key) run.enemies[j].omen = null;
        }
      }
    }
    updateSpawning(run, dt);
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
      upgrades: Object.assign({}, run.upgrades), passives: Object.assign({}, run.passives),
      items: run.items.slice(), itemDrops: run.itemDrops.length, shield: run.player.shield || 0,
      itemsDropped: run.stats.itemsDropped || 0, itemsUsed: run.stats.itemsUsed || 0,
      bulletFreeze: +(+run.bulletFreeze || 0).toFixed(2),
      bosses: BOSS_SCHEDULE.filter((b) => run.spawnedBosses[b.key]).map((b) => b.key),
      node: run.node, nodeName: (NODES[run.node] || NODES[0]).name,
      result: run.result,
    };
  }

  const api = {
    VIEW_W, VIEW_H, FINAL_BOSS_TIME, BOSS_SCHEDULE, NODES, FUSION_ORDER, FUSIONS, ENEMY_TYPES, BOSS_DEFS, DIFF_ORDER, DIFF_DEFS,
    ITEM_ORDER, ITEM_DEFS, PASSIVE_ORDER, PASSIVES, MAX_ITEM_SLOTS,
    createRun, step, chooseUpgrade, useItem, spawnItemDrop, snapshot, xpNeed, gainXp, finishRun,
    // 供测试/调试：直接驱动刷怪与伤害，不影响正常游戏路径
    spawnEnemy, spawnBoss, spawnNormalAtEdge, damageEnemy,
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
      '    <div id="sv-choices" class="sv-overlay" hidden></div>',
      '    <div id="sv-result" class="sv-overlay" hidden></div>',
      '    <div id="sv-title" class="sv-overlay"></div>',
      '  </div>',
      '  <div id="sv-fusions" class="sv-fusions"></div>',
      '  <div id="sv-items" class="sv-items" hidden></div>',
      '  <p class="game-tip">WASD / 方向键移动，手机触屏拖出摇杆；自动攻击，升级三选一；稀有道具点击或按 4~7 使用</p>',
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
      .sv-overlay { position: absolute; inset: 0; z-index: 4; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(6, 10, 26, .72); color: #f4f7ff; overflow: auto; }
      .sv-overlay[hidden] { display: none !important; }
      .sv-panel { width: min(620px, 100%); text-align: center; }
      .sv-panel h3 { margin: 0 0 6px; font-size: 1.25em; color: #fff; }
      .sv-panel p { margin: 0 0 10px; color: #c7d4f4; font-size: .9em; line-height: 1.5; }
      .sv-actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
      .sv-btn { border: 0; border-radius: 999px; padding: 10px 24px; font: inherit; font-weight: 700; cursor: pointer; color: #172341; background: linear-gradient(135deg, #ffe7a0, #ffb8d2); box-shadow: 0 8px 22px rgba(255, 150, 190, .25); }
      .sv-btn:hover { filter: brightness(1.06); }
      .sv-btn.secondary { color: #f4f7ff; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.28); box-shadow: none; }
      .sv-choice-list { display: grid; gap: 8px; margin-top: 10px; }
      .sv-choice { display: flex; gap: 10px; align-items: flex-start; text-align: left; width: 100%; padding: 9px 12px; border-radius: 12px; border: 2px solid var(--c, #ffd166); background: rgba(17, 26, 54, .96); color: #f4f7ff; cursor: pointer; font: inherit; }
      .sv-choice:hover, .sv-choice:focus-visible { background: rgba(31, 44, 84, .98); transform: translateY(-1px); }
      .sv-choice-icon { flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; color: #111a33; font-weight: 800; background: var(--c, #ffd166); }
      .sv-choice-body { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .sv-choice-title { font-weight: 700; font-size: .98em; }
      .sv-choice-meta { color: #ffd166; font-size: .8em; }
      .sv-choice-desc { color: #c4d1ef; font-size: .82em; line-height: 1.45; }
      .sv-choice-tag { margin-left: auto; flex: none; align-self: center; font-size: .72em; padding: 3px 7px; border-radius: 999px; background: rgba(255, 255, 255, .1); color: #dbe6ff; white-space: nowrap; }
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
    const fSig = FUSION_ORDER.map((k) => k + (run.upgrades[k] || 0)).join(',') + '|' + PASSIVE_ORDER.map((k) => k + (run.passives[k] || 0)).join(',');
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
    $('sv-choices').hidden = true; $('sv-result').hidden = true;
    tEl.innerHTML =
      '<div class="sv-panel">' +
      '<h3>豆沙幸存者 · 同事合体</h3>' +
      '<p>穿过六个风格各异的直播节点，每个节点的小怪都与末尾首领的能力同主题。保护豆沙，升级时选卡，撑到 15:00 击败终场时计。</p>' +
      '<div class="sv-title-line">升级三选一 = 豆沙 × 同事合体 / 12 张设备支援卡；5 级解锁终极形态；稀有掉落道具点击或按 4~7 使用</div>' +
      '<div class="sv-title-fusions">' + NODES.map((n, i) => {
        const bd = BOSS_DEFS[n.boss];
        return '<span style="color:' + n.accent + '">' + (i + 1) + '·' + esc(n.name) + '</span>→' + esc(bd ? bd.name : '');
      }).join('　') + '</div>' +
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

  function showChoices() {
    if (!run || run.stage !== 'levelup') return;
    const box = $('sv-choices'); if (!box) return;
    box.hidden = false;
    const choices = run.upgradeChoices || [];
    box.innerHTML = '<div class="sv-panel"><h3>升级！选择合体或支援卡</h3><p>当前等级 ' + run.player.level + ' · 按 1 / 2 / 3 或点击选择</p><div class="sv-choice-list">' +
      choices.map((ch, i) => {
        const tag = ch.generic ? '补给' : (ch.kind === 'passive' ? (ch.isNew ? '设备支援' : (ch.ultimate ? '满级支援' : '支援 Lv.' + ch.level)) : (ch.ultimate ? '终极合体' : (ch.isNew ? '新合体' : 'Lv.' + ch.level)));
        return '<button type="button" class="sv-choice" data-ci="' + i + '" style="--c:' + ch.color + '">' +
          '<span class="sv-choice-icon">' + esc(ch.short) + '</span>' +
          '<span class="sv-choice-body"><span class="sv-choice-title">' + (i + 1) + '. ' + esc(ch.title) + (ch.skill ? ' · ' + esc(ch.skill) : '') + '</span>' +
          '<span class="sv-choice-meta">' + esc(tag) + '</span>' +
          '<span class="sv-choice-desc">' + esc(ch.desc) + '</span></span>' +
          '<span class="sv-choice-tag">' + (i === 0 ? '1' : i === 1 ? '2' : '3') + '</span></button>';
      }).join('') + '</div></div>';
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
    const cEl = $('sv-choices'); if (cEl) cEl.hidden = true;
    const itemsEl = $('sv-items'); if (itemsEl) { itemsEl.hidden = true; itemsEl.innerHTML = ''; }
    lastItems = '';
    box.hidden = false;
    const fusionText = R.upgrades.filter((u) => u.level > 0).map((u) => FUSIONS[u.key].partner + 'Lv.' + u.level).join(' ');
    const passiveText = (R.passives || []).map((p) => PASSIVES[p.key] ? PASSIVES[p.key].name + 'Lv.' + p.level : '').filter(Boolean).join(' ');
    box.innerHTML = '<div class="sv-panel">' +
      '<h3>' + (R.victory ? '顺利下播！' : '豆沙倒下了……') + '</h3>' +
      '<p>' + (R.victory ? '撑到 15:00，击败终场时计，豆沙和同事们成功收工！' : '别灰心，下次升级记得多和同事合体。') + '</p>' +
      '<div class="sv-stats-grid">' +
      '<div class="sv-stat"><span>存活时间</span><b>' + fmtTime(R.time) + '</b></div>' +
      '<div class="sv-stat"><span>击杀</span><b>' + R.kills + '</b></div>' +
      '<div class="sv-stat"><span>等级</span><b>Lv.' + R.level + '</b></div>' +
      '<div class="sv-stat"><span>本局得分</span><b>' + R.score.toLocaleString('zh-CN') + '</b></div>' +
      '</div>' +
      '<p style="margin-top:6px">难度：<b style="color:#ffd166">' + esc(R.diffName || '标准') + '</b> · 合体：' + esc(fusionText || '豆沙本尊') +
      (passiveText ? ' · 支援：' + esc(passiveText) : '') + '</p>' +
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
      { label: '击败首领', value: (R.bossKills || 0) + ' / ' + BOSS_SCHEDULE.length },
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
    const camX = p.x - W / 2, camY = p.y - H / 2;
    const sx = (x) => x - camX, sy = (y) => y - camY;
    g.save();
    // 受击屏幕震动（只震世界层，HUD 保持稳定）
    if (run.shake > 0) g.translate((Math.random() - 0.5) * run.shake, (Math.random() - 0.5) * run.shake);
    // 记录豆沙轨迹，供合体同事排队跟随
    followTrail.unshift({ x: p.x, y: p.y, t: run.time });
    if (followTrail.length > 240) followTrail.length = 240;
    // 节点主题地面（离屏预渲染图案，随镜头平移）+ 节点氛围 + 暗角
    drawFloor(g, W, H, camX, camY, run.node, run.time);
    // 考场区域
    for (let i = 0; i < run.zones.length; i++) {
      const z = run.zones[i];
      const zx = sx(z.x), zy = sy(z.y);
      g.save();
      g.globalAlpha = 0.18; g.fillStyle = z.color;
      g.beginPath(); g.arc(zx, zy, z.r, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.9; g.strokeStyle = z.color; g.lineWidth = 2;
      g.beginPath(); g.arc(zx, zy, z.r, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
    // 竹笋 / 奶茶
    for (let i = 0; i < run.pickups.length; i++) {
      const gemp = run.pickups[i];
      const x = sx(gemp.x), y = sy(gemp.y);
      if (gemp.type === 'heal') {
        g.fillStyle = '#ff9cc2'; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+', x, y + 0.5);
      } else {
        g.fillStyle = '#a6f78b'; g.beginPath(); g.arc(x, y, gemp.value >= 15 ? 7 : 4, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(x - 1.5, y - 1.5, 1.4, 0, Math.PI * 2); g.fill();
      }
    }
    // 一次性道具掉落
    for (let i = 0; i < run.itemDrops.length; i++) {
      const d = run.itemDrops[i];
      const def = ITEM_DEFS[d.key];
      const x = sx(d.x), y = sy(d.y);
      const pulse = 1 + Math.sin(run.time * 6 + i) * 0.12;
      g.save();
      g.globalAlpha = 0.22; g.fillStyle = def.color;
      g.beginPath(); g.arc(x, y, 22 * pulse, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1; g.beginPath(); g.arc(x, y, 12.5 * pulse, 0, Math.PI * 2);
      g.fillStyle = def.color; g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#111a33'; g.font = 'bold 13px "Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(def.short, x, y + 0.5);
      g.restore();
    }
    // 光圈 / 冲刺 / 声波 / 脉冲
    for (let i = 0; i < run.effects.length; i++) {
      const fx = run.effects[i];
      if (fx.type === 'pulse') {
        const prog = clamp(fx.t / fx.dur, 0, 1);
        g.save(); g.globalAlpha = 1 - prog; g.strokeStyle = fx.color || '#fff'; g.lineWidth = 4 * (1 - prog) + 1;
        g.beginPath(); g.arc(sx(fx.x), sy(fx.y), fx.maxR * (0.35 + 0.65 * prog), 0, Math.PI * 2); g.stroke(); g.restore();
      } else if (fx.type === 'dash') {
        const prog = clamp(fx.t / fx.dur, 0, 1);
        g.save(); g.globalAlpha = 0.75 * (1 - prog); g.strokeStyle = fx.color; g.lineWidth = fx.w * (1 - prog * 0.6); g.lineCap = 'round';
        g.beginPath(); g.moveTo(sx(fx.x1), sy(fx.y1)); g.lineTo(sx(fx.x2), sy(fx.y2)); g.stroke(); g.restore();
      }
    }
    for (let i = 0; i < run.rings.length; i++) {
      const r = run.rings[i];
      g.save(); g.strokeStyle = r.color; g.globalAlpha = 0.78; g.lineWidth = 7;
      g.beginPath(); g.arc(sx(r.x), sy(r.y), r.r, 0, Math.PI * 2); g.stroke(); g.restore();
    }
    // 社恐低气压光环（地面层）
    if (run.aura && run.aura.r > 0) {
      g.save();
      g.beginPath(); g.arc(sx(p.x), sy(p.y), run.aura.r, 0, Math.PI * 2);
      g.fillStyle = 'rgba(110,198,255,.07)'; g.fill();
      g.strokeStyle = 'rgba(110,198,255,.34)'; g.lineWidth = 1.5; g.stroke();
      g.restore();
    }
    // 角色层：豆沙、合体同事、敌人按地面 y 排序绘制，形成 2.5D 遮挡关系
    drawMechanics(g, run, sx, sy);
    const chars = [];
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
      chars.push({ y: cp.y + COMP_H / 2, kind: 'c', cp, f, i });
    });
    chars.push({ y: p.y + PLAYER_H / 2, kind: 'p' });
    chars.sort((a, b) => a.y - b.y);
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i];
      if (c.kind === 'e') drawEnemy(g, c.e, c.x, c.ey);
      else if (c.kind === 'c') drawCompanion(g, sx(c.cp.x), sy(c.cp.y), c.f, c.i);
      else drawPlayer(g, p, sx(p.x), sy(p.y));
    }
    // 露蒂丝环绕鸽鸽
    const rl = getLevel(run, 'rutice');
    if (rl > 0) {
      const orbits = [0, 1, 1, 2, 2, 3][rl];
      const orbitR = [0, 64, 68, 72, 76, 82][rl];
      for (let o = 0; o < orbits; o++) {
        const a = run.time * 2.4 + (Math.PI * 2 * o) / orbits;
        const ox = sx(p.x + Math.cos(a) * orbitR), oy = sy(p.y + Math.sin(a) * orbitR);
        g.save(); g.fillStyle = FUSIONS.rutice.color; g.beginPath(); g.arc(ox, oy, 10, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#e8fdff'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#10213a'; g.font = 'bold 10px "Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('鸽', ox, oy + 0.5); g.restore();
      }
    }
    // 玩家投射物
    for (let i = 0; i < run.projectiles.length; i++) {
      const pr = run.projectiles[i];
      const x = sx(pr.x), y = sy(pr.y);
      g.save();
      g.fillStyle = pr.color;
      g.beginPath(); g.arc(x, y, pr.r, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.35; g.beginPath(); g.arc(x, y, pr.r + 4, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // 敌方子弹
    for (let i = 0; i < run.bullets.length; i++) {
      const b = run.bullets[i];
      const x = sx(b.x), y = sy(b.y);
      g.save(); g.fillStyle = b.color; g.beginPath(); g.arc(x, y, b.r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; g.stroke(); g.restore();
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
  function drawFloor(g, W, H, camX, camY, nodeIndex, time) {
    const idx = clamp(Number(nodeIndex) || 0, 0, NODES.length - 1);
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
    // 冲锋蓄力：方向红线 + 落点圈 + !! 警示
    const arr = run.enemies;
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
  // 敌人：2.5D 贴地 token —— 脚底阴影 + 体积渐变 + 接触暗面 + 上下浮动
  function drawEnemy(g, e, x, y) {
    const rr = e.r * (e.pop > 0 ? 1 + 0.16 * e.pop : 1);
    const bob = Math.sin(run.time * 6 + (e.id % 97) * 0.65) * 1.6;
    const cy = y + bob;              // 身体中心（带浮动）
    const feet = y + e.r * 0.92;     // 固定贴地脚底，浮动不带偏移
    const col = e.color || '#ff6b6b';
    drawShadow(g, x, feet, e.r * 0.95);
    g.save();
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
      g.fillStyle = 'rgba(255,255,255,' + (0.75 * Math.min(1, e.flash / 0.12)).toFixed(3) + ')';
      g.beginPath(); g.arc(x, cy, rr, 0, Math.PI * 2); g.fill();
    }
    if (e.marked > 0) {
      g.strokeStyle = '#d7b8ff'; g.lineWidth = 2; g.setLineDash([4, 4]);
      g.beginPath(); g.arc(x, cy, rr + 5, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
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
    const ly = cy + rr * 0.34;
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
      const w = Math.max(42, rr * 2.2), h = 5;
      const hy = cy - rr - 12;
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
  function drawCompanion(g, x, y, f, i) {
    const img = companionImg(f.face);
    const feetY = y + COMP_H / 2;
    drawShadow(g, x, feetY, COMP_H * 0.26);
    const bob = Math.sin(run.time * 5 + i * 1.7) * 1.6;
    g.save();
    if (!drawStandee(g, img, x, y + bob, COMP_H)) {
      // 素材未就绪：圆形头像兜底
      const r = 15;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = f.color; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.8; g.stroke();
      g.fillStyle = '#111a33'; g.font = 'bold 13px "Microsoft YaHei",sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(f.short, x, y + 0.5);
    }
    g.restore();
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
    g.save();
    const feetY = y + PLAYER_H / 2;
    drawShadow(g, x, feetY, PLAYER_H * 0.26);
    g.translate(0, Math.sin(run.time * 6) * 1.6); // 走路浮动
    // 豆沙全身立牌贴地站立
    const ok = drawStandee(g, playerStandee, x, y, PLAYER_H);
    if (!ok) {
      g.beginPath(); g.arc(x, y, 21, 0, Math.PI * 2); g.fillStyle = '#ffe8b0'; g.fill();
      g.lineWidth = 3; g.strokeStyle = p.invuln > 0 ? '#ffffff' : '#ffb8d2'; g.stroke();
      g.save();
      g.beginPath(); g.arc(x, y, 17, 0, Math.PI * 2); g.clip();
      if (faceImg && faceImg.complete && faceImg.naturalWidth > 0) {
        g.drawImage(faceImg, x - 17, y - 17, 34, 34);
      } else {
        g.fillStyle = '#7ee081'; g.fillRect(x - 17, y - 17, 34, 34);
        g.fillStyle = '#152340'; g.font = 'bold 18px "Microsoft YaHei",sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('豆', x, y + 1);
      }
      g.restore();
    }
    if ((p.shield || 0) > 0) {
      g.strokeStyle = '#b39ddb'; g.lineWidth = 3; g.globalAlpha = 0.85;
      g.beginPath(); g.ellipse(x, y, PLAYER_H * 0.4, PLAYER_H * 0.46, 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
    }
    if (p.hurtFlash > 0) {
      g.fillStyle = 'rgba(255,80,110,' + (0.4 * p.hurtFlash / 0.25).toFixed(3) + ')';
      g.beginPath(); g.ellipse(x, y, PLAYER_H * 0.44, PLAYER_H * 0.5, 0, 0, Math.PI * 2); g.fill();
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
      // 首领在屏幕外时画边缘指示箭头
      const camX = p.x - W / 2, camY = p.y - H / 2;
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
      for (let i = 0; i < BOSS_SCHEDULE.length; i++) {
        const b = BOSS_SCHEDULE[i];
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
    const node = NODES[run.node] || NODES[0];
    g.fillStyle = node.accent || '#eaf6ff'; g.font = 'bold 12px "Microsoft YaHei",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText('节点 ' + (run.node + 1) + '/' + NODES.length + ' · ' + node.name, 18, 12);
    if (run.time < FINAL_BOSS_TIME) {
      g.fillStyle = 'rgba(234,246,255,.78)'; g.font = '12px "Microsoft YaHei",sans-serif';
      g.fillText('距离终场时计 ' + fmtTime(FINAL_BOSS_TIME - run.time), 18, 29);
    } else {
      g.fillStyle = '#ffe08a'; g.font = 'bold 12px "Microsoft YaHei",sans-serif';
      g.fillText('最终战：击败终场时计！', 18, 29);
    }
    if ((run.bulletFreeze || 0) > 0) {
      g.fillStyle = '#9feaff'; g.font = 'bold 12px "Microsoft YaHei",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText('🔇 静音中 ' + run.bulletFreeze.toFixed(1) + 's', 18, 46);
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
      g.fillText('节点 ' + (run.node + 1) + '/' + NODES.length + ' · ' + node.name, W / 2, ny + 18);
      const nb = BOSS_DEFS[node.boss];
      g.fillStyle = '#c7d4f4'; g.font = '12px "Microsoft YaHei",sans-serif';
      g.fillText('下一位首领：' + (nb ? nb.name + '「' + nb.tagline + '」' : ''), W / 2, ny + 38);
      g.restore();
    }
    // 首领登场说明：3.6 秒内展示名字、招式与应对
    if (boss && bossIntro >= 0 && bossIntro < 3.6) {
      const def = BOSS_DEFS[boss.bossKey];
      if (def) {
        const a = bossIntro > 2.8 ? Math.max(0, 1 - (bossIntro - 2.8) / 0.8) : 1;
        g.save();
        g.globalAlpha = a;
        const bw2 = Math.min(640, W - 40), bh2 = 50, bx2 = W / 2 - bw2 / 2, by2 = 58;
        g.fillStyle = 'rgba(8,12,28,.76)';
        if (g.roundRect) { g.beginPath(); g.roundRect(bx2, by2, bw2, bh2, 12); g.fill(); }
        else g.fillRect(bx2, by2, bw2, bh2);
        g.strokeStyle = def.color || '#ff6b6b'; g.lineWidth = 1.5;
        if (g.roundRect) { g.beginPath(); g.roundRect(bx2, by2, bw2, bh2, 12); g.stroke(); }
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#ffffff'; g.font = 'bold 15px "Microsoft YaHei",sans-serif';
        g.fillText(def.name + '「' + (def.tagline || '') + '」', W / 2, by2 + 16);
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
