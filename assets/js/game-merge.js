/**
 * 合成天下 · 豆沙版 - 基于开源 suikagame (MIT) 改造
 * 物理掉落 + 相同表情合并
 * 借鉴 GUGU 合成大鸽鸽的：全屏舞台、技能能量、图鉴、结算与昵称排行榜
 */
(function () {
  'use strict';
  const base = (window.SITE_BASE || '/').replace(/\/$/, '');

  // 12 阶：前 11 阶每局随机挑表情，阶段名直接用对应表情包名称；第 12 阶固定为「嚼大果」
  const FIXED_TOP_EMOTES = [{ file: 'other_嚼大果.gif', name: '嚼大果' }];
  const MERGE_SAVE_KEY = 'panda_merge_save_v1';
  const MERGE_ROGUE_SAVE_KEY = 'panda_merge_rogue_save_v1';
  const MERGE_MODE_KEY = 'panda_merge_mode_v1';
  const MERGE_HIGH_KEY = 'panda_merge_high_score';
  const MERGE_ROGUE_HIGH_KEY = 'panda_merge_rogue_high_score';

  // ============================================================
  // 任务 5：合成天下 · Roguelike 模式数据与规则
  // 最终分数上限 = 22,966,160；基础分可持续增长，卡牌倍率无上限叠加，最终按分数上限截断。
  // 不再享受经典模式“合成加成”。
  // ============================================================
  // 卡牌数值不设上限：倍率、即时得分、技能得分、技能槽、护盾、间隔、技能概率均可无限叠加
  const ROGUE_MAX_SCORE = 22966160;
  const ROGUE_CARD_MULT_CAP_BP = 30000;       // 卡牌倍率加成上限 +300%
  const ROGUE_CARD_INTERVAL_BASE = 25;        // 每 25 次合成触发三选一
  const ROGUE_CARD_INTERVAL_MIN = 10;         // 最多减少到每 10 次合成
  const ROGUE_SKILL_SLOTS_BASE = 4;
  const ROGUE_SKILL_SLOTS_MAX = 6;
  const ROGUE_LEGENDARY_MAX = 2;              // 每局最多出现 2 张传说卡
  const ROGUE_SHIELD_MAX = 3;
  const ROGUE_CONTRACT_MS = 10000;
  const ROGUE_CONTRACT_NEED = 3;
  const ROGUE_CONTRACT_PENALTY = 200;
  const ROGUE_LEAP_CD_MS = 10000;
  const ROGUE_AEGIS_CD_MS = 25000;
  const ROGUE_ACTIVE_CHARGE_BASE = 5;         // 每个主动技能基础可用次数上限
  const ROGUE_ACTIVE_LEARN_CHARGES = 2;       // 新学会主动技能时获得的次数
  const ROGUE_ACTIVE_MERGE_CHARGES = 1;       // 携带主动技能的球每次参与合成补充的次数
  const ROGUE_SHRINK_MIN_FACTOR = 0.4;        // 豆沙体型最小保留 40%
  const ROGUE_INSTANT_UPGRADE_RATE = 1.5;     // 立即得分卡重复选择：每次升级 ×1.5
  const ROGUE_INSTANT_SCORE_CAP_BP = 15000;   // 即时得分卡加成上限 +150%
  const ROGUE_SKILL_SCORE_CAP_BP = 30000;     // 主动技能直接得分加成上限 +300%（仅传说卡）
  const ROGUE_SKILL_CHANCE_MAX = 0.60;        // 卡牌提升后的技能觉醒概率上限 60%
  const ROGUE_FRUIT_MIN_SCALE = 0.35;         // 单球/当前阶级缩小后的最低体型比例

  const ROGUE_CARD_RARITY_PROB = { normal: 0.60, rare: 0.25, epic: 0.12, legend: 0.03 };
  const ROGUE_RARITY_META = {
    normal: { label: '普通', color: '#4f86f7', soft: '#e8f0ff' },
    rare: { label: '稀有', color: '#7c5cff', soft: '#efeaff' },
    epic: { label: '史诗', color: '#d63fa0', soft: '#ffe9f6' },
    legend: { label: '传说', color: '#e08a00', soft: '#fff4d6' },
  };

  // 卡牌表：20 普通 / 16 稀有 / 19 史诗 / 7 传说（每张均可在局内叠加）
  // 防溢出护盾只出现在史诗及以上；传说包含「单阶级缩小」和「全体缩小」两类。
  // 间隔缩减仅稀有 -1 / 史诗 -2；主动次数上限仅稀有 +1 / 史诗 +2（随机一个已学主动技能，且需更高阶级解锁）。
  // 技能觉醒概率由卡牌加算提升；仅传说卡可提升所有主动技能的得分；即时得分/技能得分各有专属加成卡。 
  const ROGUE_CARDS = [
    // ---- 普通 20 ----
    { id: 'n_snack_1', rarity: 'normal', name: '豆沙小灶', desc: '每次合成额外 +4 基础分', effect: { flatEvery: 4 } },
    { id: 'n_snack_2', rarity: 'normal', name: '竹笋加餐', desc: '每次合成额外 +6 基础分', effect: { flatEvery: 6 } },
    { id: 'n_low_1', rarity: 'normal', name: '顺手一捏', desc: '合成 1~3 阶时额外 +3 基础分', effect: { flatTier: { min: 1, max: 3, value: 3 } } },
    { id: 'n_low_2', rarity: 'normal', name: '轻拿轻放', desc: '合成 1~4 阶时额外 +5 基础分', effect: { flatTier: { min: 1, max: 4, value: 5 } } },
    { id: 'n_mid_1', rarity: 'normal', name: '熊掌轻拍', desc: '合成 4~6 阶时额外 +8 基础分', effect: { flatTier: { min: 4, max: 6, value: 8 } } },
    { id: 'n_mid_2', rarity: 'normal', name: '稳稳叠高', desc: '合成 5~7 阶时额外 +10 基础分', effect: { flatTier: { min: 5, max: 7, value: 10 } } },
    { id: 'n_mult_1', rarity: 'normal', name: '玻璃擦亮', desc: '卡牌倍率 +4%', effect: { multBp: 400 } },
    { id: 'n_mult_2', rarity: 'normal', name: '小确幸', desc: '卡牌倍率 +5%', effect: { multBp: 500 } },
    { id: 'n_mult_3', rarity: 'normal', name: '竹叶书签', desc: '卡牌倍率 +6%', effect: { multBp: 600 } },
    { id: 'n_mult_4', rarity: 'normal', name: '甜甜豆沙', desc: '卡牌倍率 +7%', effect: { multBp: 700 } },
    { id: 'n_instant_1', rarity: 'normal', name: '第一口', desc: '立即 +60 基础分（重复选择每级 ×1.5）', effect: { instant: 60 } },
    { id: 'n_instant_2', rarity: 'normal', name: '蜂蜜蘸料', desc: '立即 +100 基础分（重复选择每级 ×1.5）', effect: { instant: 100 } },
    { id: 'n_up_1', rarity: 'normal', name: '熟能生巧', desc: '重复技能额外升级概率 +8%', effect: { upgradePct: 8 } },
    { id: 'n_up_2', rarity: 'normal', name: '默契搭档', desc: '重复技能额外升级概率 +10%', effect: { upgradePct: 10 } },
    { id: 'n_slot_1', rarity: 'normal', name: '小口袋', desc: '每球技能槽 +1（可叠加）', effect: { skillSlots: 1 } },
    { id: 'n_mid_3', rarity: 'normal', name: '回甘', desc: '合成 2~4 阶时额外 +4 基础分', effect: { flatTier: { min: 2, max: 4, value: 4 } } },
    { id: 'n_free_1', rarity: 'normal', name: '灵光一现', desc: '接下来 1 次合成额外获得 1 次技能抽取', effect: { freeSkill: 1 } },
    { id: 'n_tier_hi', rarity: 'normal', name: '高处风景', desc: '合成 6 阶及以上时额外 +12 基础分', effect: { flatTier: { min: 6, max: 12, value: 12 } } },
    { id: 'n_top_1', rarity: 'normal', name: '顶层礼花', desc: '双沙合璧时额外 +80 基础分', effect: { topPairBonus: 80 } },
    { id: 'n_skill_1', rarity: 'normal', name: '竹叶启示', desc: '6 阶及以上合成时技能觉醒概率 +1%（可叠加）', effect: { skillChancePct: 1 } },
    // ---- 稀有 16 ----
    { id: 'r_snack', rarity: 'rare', name: '大份豆沙', desc: '每次合成额外 +12 基础分', effect: { flatEvery: 12 } },
    { id: 'r_mult_1', rarity: 'rare', name: '琥珀糖', desc: '卡牌倍率 +10%', effect: { multBp: 1000 } },
    { id: 'r_mult_2', rarity: 'rare', name: '金边竹叶', desc: '卡牌倍率 +12%', effect: { multBp: 1200 } },
    { id: 'r_tier_hi', rarity: 'rare', name: '竹海回响', desc: '合成 7 阶及以上时额外 +30 基础分', effect: { flatTier: { min: 7, max: 12, value: 30 } } },
    { id: 'r_instant', rarity: 'rare', name: '蜂蜜罐', desc: '立即 +500 基础分（重复选择每级 ×1.5）', effect: { instant: 500 } },
    { id: 'r_cooldown', rarity: 'rare', name: '连锁反应', desc: '卡牌触发间隔 -1 次', effect: { intervalDelta: 1 } },
    { id: 'r_upgrade', rarity: 'rare', name: '熟练工', desc: '重复技能额外升级概率 +15%', effect: { upgradePct: 15 } },
    { id: 'r_slot', rarity: 'rare', name: '技能扩容', desc: '每球技能槽 +1（可叠加）', effect: { skillSlots: 1 } },
    { id: 'r_bamboo_drum', rarity: 'rare', name: '竹筒蓄能', desc: '随机 1 个已学会的主动技能使用次数上限 +1，并补充 2 次次数（需达到 6 阶后解锁）', minMaxTier: 6, effect: { randomActiveCap: 1, randomActiveRefill: 2 } },
    { id: 'r_skill_1', rarity: 'rare', name: '灵光乍现', desc: '6 阶及以上合成时技能觉醒概率 +2%（可叠加）', effect: { skillChancePct: 2 } },
    { id: 'r_top', rarity: 'rare', name: '双喜临门', desc: '双沙合璧时额外 +150 基础分', effect: { topPairBonus: 150 } },
    { id: 'r_lucky', rarity: 'rare', name: '幸运竹签', desc: '每次合成 25% 概率额外 +30 基础分（可叠加）', effect: { chanceFlat: { chancePct: 25, value: 30 } } },
    { id: 'r_tidy', rarity: 'rare', name: '整理达人', desc: '合成出的新球携带主动技能时额外 +20 基础分', effect: { skillCarryBonus: 20 } },
    { id: 'r_double', rarity: 'rare', name: '双份豆沙', desc: '每次合成 30% 概率额外 +60 基础分（可叠加）', effect: { chanceFlat: { chancePct: 30, value: 60 } } },
    { id: 'r_instant_master', rarity: 'rare', name: '甜品细品', desc: '立即得分卡获得的分数 +20%（可叠加，无上限）；直接得分流派加成', effect: { instantBp: 2000 } },
    { id: 'r_shrink_link', rarity: 'rare', name: '玲珑心', desc: '场上每有 1 只被缩小的豆沙（含迷你球），每次合成额外 +8 基础分（按合成前场上数量）', effect: { shrunkBallBonus: 8 } },
    // ---- 史诗 19（防溢出护盾从史诗起） ----
    { id: 'e_snack', rarity: 'epic', name: '竹林盛宴', desc: '每次合成额外 +25 基础分', effect: { flatEvery: 25 } },
    { id: 'e_mult', rarity: 'epic', name: '黄金熊掌', desc: '卡牌倍率 +20%', effect: { multBp: 2000 } },
    { id: 'e_instant', rarity: 'epic', name: '星光祝福', desc: '立即 +2000 基础分（重复选择每级 ×1.5）', effect: { instant: 2000 } },
    { id: 'e_upgrade', rarity: 'epic', name: '大师手感', desc: '重复技能额外升级概率 +25%', effect: { upgradePct: 25 } },
    { id: 'e_cooldown', rarity: 'epic', name: '时间沙漏', desc: '卡牌触发间隔 -2 次', effect: { intervalDelta: 2 } },
    { id: 'e_free', rarity: 'epic', name: '天赋觉醒', desc: '接下来 3 次合成各额外获得 1 次技能抽取', effect: { freeSkill: 3 } },
    { id: 'e_shield', rarity: 'epic', name: '厚玻璃', desc: '防溢出护盾 +1（可叠加）', effect: { shield: 1 } },
    { id: 'e_focus', rarity: 'epic', name: '竹简心法', desc: '随机 1 个已学会的主动技能使用次数上限 +2（需达到 8 阶后解锁）', minMaxTier: 8, effect: { randomActiveCap: 2 } },
    { id: 'e_skill_1', rarity: 'epic', name: '顿悟', desc: '6 阶及以上合成时技能觉醒概率 +5%（可叠加）', effect: { skillChancePct: 5 } },
    { id: 'e_resonance', rarity: 'epic', name: '共鸣', desc: '合成双方拥有相同主动技能时，每个重复技能额外 +25 基础分', effect: { overlapFlat: 25 } },
    { id: 'e_absorb', rarity: 'epic', name: '拾荒', desc: '每次合成 20% 概率额外获得 1 次技能抽取（可叠加，最高 100%）', effect: { extraSkillRollPct: 20 } },
    { id: 'e_scholar', rarity: 'epic', name: '博学', desc: '每次合成额外推进 1 次卡牌进度', effect: { mergeProgress: 1 } },
    { id: 'e_leap', rarity: 'epic', name: '跃迁契约', desc: '同阶合成且 10 秒冷却就绪时新球直接升 2 阶；激活后每 10 秒须合成 3 次，否则扣 200 基础分', effect: { leap: 1 } },
    { id: 'e_instant_master', rarity: 'epic', name: '蜜糖风暴', desc: '立即得分卡获得的分数 +35%（可叠加，无上限）；直接得分流派加成', effect: { instantBp: 3500 } },
    { id: 'e_shrink_field', rarity: 'epic', name: '缩小领域', desc: '场上每有 1 只被缩小的豆沙（含迷你球），每次合成额外 +20 基础分（按合成前场上数量）', effect: { shrunkBallBonus: 20 } },
    { id: 'e_shrink_burst', rarity: 'epic', name: '微缩爆裂', desc: '当被缩小的豆沙参与合成时，本次合成基础分 ×2（含卡牌合成加分）', effect: { shrunkMergeDouble: 1 } },
    { id: 'e_card_combo', rarity: 'epic', name: '连锁领悟', desc: '每完成 10 次合成，卡牌进度额外 +1（可叠加）', effect: { everyMergesCardProgress: 1 } },
    { id: 'e_offer_extra', rarity: 'epic', name: '四象抽牌', desc: '卡牌三选一额外多 1 个选项（可叠加，四选一/五选一…）', effect: { cardOfferExtra: 1 } },
    { id: 'e_merge_milestone', rarity: 'epic', name: '千锤百炼', desc: '本局每完成 100 次合成，每次合成额外 +20 基础分（可叠加升级 ×2）', effect: { mergesMilestoneFlat: 20 } },
    // ---- 传说 7 ----
    { id: 'l_mult', rarity: 'legend', name: '豆沙之王', desc: '卡牌倍率 +35%', effect: { multBp: 3500 } },
    { id: 'l_snack', rarity: 'legend', name: '永恒竹海', desc: '每次合成额外 +60 基础分', effect: { flatEvery: 60 } },
    { id: 'l_instant', rarity: 'legend', name: '天选之人', desc: '立即 +8000 基础分；每次选择升级，每级效果 ×1.5（各即时分卡独立升级）', effect: { instant: 8000 } },
    { id: 'l_shrink_all', rarity: 'legend', name: '微缩豆沙', desc: '所有豆沙体型 -12%（含之后合成的球，可叠加，最低保留 40%）', effect: { shrinkAllPct: 12 } },
    { id: 'l_shrink_tier', rarity: 'legend', name: '阶层微缩', desc: '选择一个已解锁阶级，该阶豆沙体型 -30%（含之后合成的该阶球，可叠加，最低保留 40%）', effect: { shrinkTierPct: 30, chooseTier: true } },
    { id: 'l_phoenix', rarity: 'legend', name: '涅槃', desc: '即将溢出判负时清空最上方 3 只球并免除失败（每张 1 次，可叠加）', effect: { phoenix: 1 } },
    { id: 'l_skill_master', rarity: 'legend', name: '技能大师', desc: '所有主动技能直接获得的分数 +100%（可叠加，无上限；仅传说卡）；技能得分流派核心', effect: { skillScoreBp: 10000 } },
  ];
  const ROGUE_CARD_BY_ID = Object.fromEntries(ROGUE_CARDS.map(c => [c.id, c]));

  function isRogueFlatUpgradeCard(card) {
    const eff = (card && card.effect) || {};
    return !!(eff.flatEvery || eff.flatTier || eff.topPairBonus || eff.chanceFlat
      || eff.skillCarryBonus || eff.overlapFlat || eff.shrunkBallBonus || eff.mergesMilestoneFlat);
  }

  // 技能表：全部为主动技能，共 25 个；挂在球上，可同时持有多个
  // 被动效果已转移到卡牌；技能在左侧面板手动释放，消耗「使用次数」。
  // 永久类主动技能「永恒凝缩」（10阶解锁）与「万物归微」（11阶解锁）更难解锁。
  const ROGUE_SKILL_DEFS = {
    // ---- 普通 · 主动 7 ----
    sprout: { id: 'sprout', type: 'active', rarity: 'normal', name: '竹笋破土', char: '芽', maxLv: 5, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '给场上所有球向上的冲力（冲力 5 + 2×等级），可松动堆叠' },
    snackRain: { id: 'snackRain', type: 'active', rarity: 'normal', name: '天降小食', char: '降', maxLv: 5, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '在罐中额外生成 1 只 min(3, 等级) 阶豆沙' },
    focus: { id: 'focus', type: 'active', rarity: 'normal', name: '静心竹露', char: '静', maxLv: 5, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '推进 2×等级 次卡牌进度' },
    shrinkBall: { id: 'shrinkBall', type: 'active', rarity: 'normal', name: '竹叶微缩', char: '缩', maxLv: 4, target: 'single', trigger: '左侧主动释放（消耗 1 次使用次数），点击一只豆沙', desc: '将点击的一只豆沙缩小 25 + 5×等级%（本局对该球持续生效，最低保留 35% 体型），并额外 +15×等级 基础分' },
    shrinkTwo: { id: 'shrinkTwo', type: 'active', rarity: 'normal', name: '双叶微缩', char: '双', maxLv: 4, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '随机缩小当前场上 2 只豆沙 20 + 4×等级%（本局对这两球持续生效，最低保留 35% 体型），并额外 +10×等级 技能分' },
    shake: { id: 'shake', type: 'active', rarity: 'normal', name: '竹篮轻摇', char: '摇', maxLv: 4, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '把场上所有豆沙随机换到安全位置，并额外 +10×等级 基础分' },
    gather: { id: 'gather', type: 'active', rarity: 'normal', name: '竹风聚拢', char: '聚', maxLv: 4, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '给全场豆沙向罐子中央的推力（推力 2 + 等级），帮助碰撞合成' },
    // ---- 稀有 · 主动 7 ----
    harvest: { id: 'harvest', type: 'active', rarity: 'rare', name: '竹叶丰收', char: '丰', maxLv: 4, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '按当前最高阶获得 40×等级×最高阶数 基础分' },
    bond: { id: 'bond', type: 'active', rarity: 'rare', name: '定向合成', char: '合', maxLv: 4, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '自动将场上最高阶的一对同阶球合到一起，并额外 +25×等级 基础分' },
    promote: { id: 'promote', type: 'active', rarity: 'rare', name: '点沙成金', char: '金', maxLv: 4, target: 'single', trigger: '左侧主动释放（消耗 1 次使用次数），点击一只豆沙', desc: '将点击的豆沙提升 1 阶（最高 12 阶），并额外 +15×等级 基础分' },
    skillSurge: { id: 'skillSurge', type: 'active', rarity: 'rare', name: '灵光涌动', char: '灵', maxLv: 4, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '接下来 等级 次合成各额外获得 1 次技能抽取' },
    feast: { id: 'feast', type: 'active', rarity: 'rare', name: '豆沙盛宴', char: '宴', maxLv: 4, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '按场上豆沙数量获得 20×等级×豆沙数 基础分' },
    shrinkTierNow: { id: 'shrinkTierNow', type: 'active', rarity: 'rare', name: '阶层凝缩', char: '阶', maxLv: 4, target: 'single', trigger: '左侧主动释放（消耗 1 次使用次数），点击该阶级任意一只豆沙', desc: '将当前场上该阶级的所有豆沙缩小 25 + 5×等级%（仅当前场上该阶球，最低保留 35% 体型），并额外 +20×等级 基础分' },
    shrinkDeep: { id: 'shrinkDeep', type: 'active', rarity: 'rare', name: '重压凝缩', char: '压', maxLv: 4, target: 'single', trigger: '左侧主动释放（消耗 1 次使用次数），点击一只豆沙', desc: '将点击的一只豆沙大幅缩小 40 + 5×等级%（本局对该球持续生效，最低保留 35% 体型），并额外 +20×等级 技能分' },
    // ---- 史诗 · 主动 7 ----
    inspire: { id: 'inspire', type: 'active', rarity: 'epic', name: '天赐灵感', char: '感', maxLv: 3, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '立即开启一次卡牌三选一（不占卡牌进度），并推进 1×等级 次卡牌进度' },
    targetRise: { id: 'targetRise', type: 'active', rarity: 'epic', name: '定向拔节', char: '拔', maxLv: 3, target: 'single', trigger: '左侧主动释放（消耗 1 次使用次数），点击一只豆沙', desc: '将点击的豆沙提升 2 阶（最高 12 阶），并额外 +40×等级 基础分' },
    aegisBurst: { id: 'aegisBurst', type: 'active', rarity: 'epic', name: '竹叶屏障', char: '障', maxLv: 3, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '立即获得 2 层防溢出护盾（上限 3），并推进 2×等级 次卡牌进度' },
    snackStorm: { id: 'snackStorm', type: 'active', rarity: 'epic', name: '天降大餐', char: '餐', maxLv: 3, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '在罐中额外生成 2 只 min(4, 等级 + 1) 阶豆沙' },
    swap: { id: 'swap', type: 'active', rarity: 'epic', name: '豆沙交换', char: '换', maxLv: 4, target: 'swap', trigger: '左侧主动释放（消耗 1 次使用次数），依次点击两只豆沙', desc: '交换任意两只豆沙的位置，并额外 +15×等级 基础分' },
    shrinkAllNow: { id: 'shrinkAllNow', type: 'active', rarity: 'epic', name: '万象凝缩', char: '万', maxLv: 3, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '将当前场上所有豆沙缩小 15 + 5×等级%（仅当前场上球，最低保留 35% 体型），并额外 +30×等级 技能分' },
    shrinkTopTier: { id: 'shrinkTopTier', type: 'active', rarity: 'epic', name: '巅峰微缩', char: '峰', maxLv: 3, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '将当前场上最高阶级的所有豆沙缩小 30 + 5×等级%（仅当前场上该阶球，最低保留 35% 体型），并额外 +40×等级 技能分' },
    // ---- 传说 · 主动 4 ----
    ascend: { id: 'ascend', type: 'active', rarity: 'legend', name: '万象拔节', char: '升', maxLv: 2, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '将场上低于最高阶 2 阶的所有球提升 1 阶（Lv.2 提升 2 阶，最高 12 阶）' },
    spawnMax: { id: 'spawnMax', type: 'active', rarity: 'legend', name: '天降巨沙', char: '巨', maxLv: 2, trigger: '左侧主动释放（消耗 1 次使用次数）', desc: '在罐中生成 1 只当前场上最高阶级的豆沙（无豆沙时生成 1 阶），并额外 +150×等级 基础分' },
    eternalShrink: { id: 'eternalShrink', type: 'active', rarity: 'legend', name: '永恒凝缩', char: '恒', maxLv: 2, target: 'single', minTier: 10, trigger: '左侧主动释放（消耗 1 次使用次数），点击该阶级任意一只豆沙；需最高合成达到 10 阶后解锁', desc: '使该阶级所有豆沙（含之后合成的该阶球）永久缩小 20 + 5×等级%（可叠加，最低保留 40% 体型），并额外 +40×等级 基础分' },
    eternalAll: { id: 'eternalAll', type: 'active', rarity: 'legend', name: '万物归微', char: '微', maxLv: 2, minTier: 11, trigger: '左侧主动释放（消耗 1 次使用次数）；需最高合成达到 11 阶后解锁', desc: '所有豆沙（含之后合成的球）永久缩小 10 + 5×等级%（可叠加，最低保留 40% 体型），并额外 +60×等级 技能分' },
  };
  const ROGUE_SKILL_BY_RARITY = Object.values(ROGUE_SKILL_DEFS).reduce((map, skill) => {
    (map[skill.rarity] || (map[skill.rarity] = [])).push(skill);
    return map;
  }, {});

  function rogueSkillCarryChance(tier) {
    if (tier >= 12) return 0.70;
    if (tier === 11) return 0.60;
    if (tier === 10) return 0.50;
    if (tier === 9) return 0.40;
    if (tier === 8) return 0.30;
    if (tier === 7) return 0.20;
    if (tier === 6) return 0.10;
    return 0;
  }
  function rogueSkillRarityWeights(tier) {
    if (tier >= 9) return { normal: 25, rare: 30, epic: 33, legend: 12 };
    if (tier === 8) return { normal: 45, rare: 35, epic: 17, legend: 3 };
    return { normal: 65, rare: 25, epic: 9, legend: 1 };
  }
  function roguePickWeighted(map, rng = Math.random) {
    const entries = Object.entries(map).filter(([, w]) => w > 0);
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    if (!total) return entries.length ? entries[0][0] : '';
    let roll = rng() * total;
    for (const [key, weight] of entries) {
      roll -= weight;
      if (roll < 0) return key;
    }
    return entries[entries.length - 1][0];
  }
  function roguePickRarity(rng = Math.random) {
    return roguePickWeighted(ROGUE_CARD_RARITY_PROB, rng);
  }
  function rogueSkillRarity(skill) {
    return ROGUE_RARITY_META[skill && skill.rarity] || ROGUE_RARITY_META.normal;
  }
  function rogueSanitizeSkills(raw, slots) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    const maxSlots = Math.max(1, Math.trunc(Number(slots)) || ROGUE_SKILL_SLOTS_BASE);
    for (const entry of raw) {
      if (!entry) continue;
      const id = typeof entry === 'string' ? entry : entry.id;
      const def = ROGUE_SKILL_DEFS[id];
      if (!def) continue;
      const lv = clamp(Math.trunc(Number(entry.lv) || 1), 1, def.maxLv);
      const prev = out.find(s => s.id === id);
      if (prev) prev.lv = Math.min(def.maxLv, Math.max(prev.lv, lv) + 1);
      else if (out.length < maxSlots) out.push({ id, lv });
      else {
        const target = out.slice().sort((a, b) => (ROGUE_SKILL_DEFS[b.id].maxLv - b.lv) - (ROGUE_SKILL_DEFS[a.id].maxLv - a.lv))[0];
        if (target) target.lv = Math.min(ROGUE_SKILL_DEFS[target.id].maxLv, target.lv + 1);
      }
    }
    return out;
  }

  /**
   * 每局随机挑等级用的表情：
   *  - 只用非 gif 文件名（与原来一致，第一帧参与匹配）；
   *  - 相似度特征在构建时预计算到 window.EMOTE_MERGE_META.features，
   *    开局挑选不再下载大图，只给最终选中的 11 张加载压缩后的 medium WebP（每张约 5~50KB）；
   *  - 名字过滤、白底过滤、相似度阈值都和原来完全一致；
   *  - 动态上传、没有预置特征的表情才回退到运行时下载计算。
   */
  const LevelPicker = (() => {
    const featureCache = new Map();   // file -> Promise<{ img, dh, grid, white } | null>
    const imageCache = new Map();     // file -> Promise<HTMLImageElement | null>
    const cv = document.createElement('canvas');
    const cx = cv.getContext('2d', { willReadFrequently: true });

    const meta = () => window.EMOTE_MERGE_META || {};
    const assetOf = (file) => (meta().assets || {})[file] || null;
    const assetUrl = (rel) => `${base}/assets/images/emotes/${rel}`;
    function mediumUrl(file) {
      const a = assetOf(file);
      return assetUrl(a && a.m ? a.m : file);
    }

    function cropRect(img) {
      const iw = img.naturalWidth, ih = img.naturalHeight, side = Math.min(iw, ih);
      return [(iw - side) / 2, ih > iw ? (ih - side) * 0.3 : (ih - side) / 2, side, side];
    }
    function sample(img, w, h) {
      // 先缩到 64×64 再缩小，避免大图直接缩成几个像素时取样太粗
      cv.width = 64; cv.height = 64;
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(img, ...cropRect(img), 0, 0, 64, 64);
      if (w === 64) return cx.getImageData(0, 0, 64, 64).data;
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      const tc = tmp.getContext('2d', { willReadFrequently: true });
      tc.imageSmoothingQuality = 'high';
      tc.drawImage(cv, 0, 0, w, h);
      return tc.getImageData(0, 0, w, h).data;
    }
    const gray = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

    function computeFeatures(img) {
      const d9 = sample(img, 9, 8);
      let dh = '';
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) dh += gray(d9, (r * 9 + c) * 4) > gray(d9, (r * 9 + c + 1) * 4) ? '1' : '0';
      const d4 = sample(img, 4, 4);
      const grid = [];
      for (let k = 0; k < 16; k++) grid.push(d4[k * 4], d4[k * 4 + 1], d4[k * 4 + 2]);
      const d32 = sample(img, 32, 32);
      let white = 0;
      for (let k = 0; k < 1024; k++) if (gray(d32, k * 4) > 235) white++;
      return { dh, grid, white: white / 1024 };
    }

    function presetFeatures(item) {
      const p = (meta().features || {})[item.file];
      if (p && p.d && Array.isArray(p.g)) {
        return { dh: p.d, grid: p.g, white: Number(p.w) || 0 };
      }
      return null;
    }

    // 加载游戏里要显示的压缩图；medium 不存在时回退原图
    function loadGameImage(file) {
      if (imageCache.has(file)) return imageCache.get(file);
      const p = new Promise((resolve) => {
        let settled = false;
        let timer = null;
        const finish = (img) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          resolve(img);
        };
        timer = setTimeout(() => finish(null), 9000);
        const trySrc = (src, fallback) => {
          const img = new Image();
          img.onload = () => finish(img);
          img.onerror = () => {
            if (fallback && !settled) trySrc(fallback, null);
            else finish(null);
          };
          img.src = src;
        };
        const medium = mediumUrl(file);
        const orig = assetUrl(file);
        trySrc(medium, medium !== orig ? orig : null);
      });
      imageCache.set(file, p);
      return p;
    }

    function features(item) {
      if (featureCache.has(item.file)) return featureCache.get(item.file);
      const p = new Promise((resolve) => {
        const img = new Image();
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          if (!ok) return resolve(null);
          try {
            resolve({ img, ...computeFeatures(img) });
          } catch (e) {
            resolve({ img, dh: null, grid: null, white: 0 });   // 读不了像素就当作不相似
          }
        };
        img.onload = () => finish(true);
        img.onerror = () => finish(false);
        setTimeout(() => finish(img.complete && img.naturalWidth > 0), 8000);
        img.src = assetUrl(item.file);
      });
      featureCache.set(item.file, p);
      return p;
    }

    const baseName = (n) => String(n || '').replace(/\s*[（(]\d+[）)]\s*[！!]?$/, '');
    function similar(a, b) {
      if (baseName(a.name) && baseName(a.name) === baseName(b.name)) return true;
      if (!a.f.dh || !b.f.dh) return false;
      let ham = 0;
      for (let k = 0; k < 64; k++) if (a.f.dh[k] !== b.f.dh[k]) ham++;
      let sq = 0;
      for (let k = 0; k < 48; k++) sq += (a.f.grid[k] - b.f.grid[k]) ** 2;
      const col = Math.sqrt(sq / 16);
      return ham <= 14 || (ham <= 19 && col <= 30);
    }

    async function pick(n, fixedItems = []) {
      const fixed = Array.isArray(fixedItems) ? fixedItems : [];
      const fixedFiles = new Set(fixed.map(i => i.file));
      const randomCount = Math.max(0, n - fixed.length);
      const items = ((window.EMOTE_META || {}).items || []).filter(i =>
        i.file && !/\.gif$/i.test(i.file) && !fixedFiles.has(i.file));
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      const chosen = [], skipped = [];
      for (let i = 0; i < items.length && chosen.length < randomCount; i++) {
        const item = items[i];
        let f = presetFeatures(item);
        if (!f) {
          const runtime = await features(item);
          if (!runtime) continue;
          f = runtime;
        }
        const cand = { file: item.file, name: item.name, f };
        if (f.white > 0.76 || chosen.some(c => similar(c, cand))) { skipped.push(cand); continue; }
        chosen.push(cand);
      }
      // 极端情况（表情太少）：放宽条件，用被跳过的补齐
      while (chosen.length < randomCount && skipped.length) chosen.push(skipped.shift());
      while (chosen.length < randomCount) chosen.push({ file: '', name: '', f: null });
      // 固定阶（如第 12 阶嚼大果）不参与随机挑选，放在最后
      const ordered = chosen.slice(0, randomCount).concat(fixed.map(item => ({ file: item.file, name: item.name || '', f: null })));
      // 只下载最终选中的 12 张压缩图（彼此并行）
      return Promise.all(ordered.map(async (cand) => {
        const img = cand.file ? await loadGameImage(cand.file) : null;
        return { file: cand.file, name: cand.name, img };
      }));
    }

    return { pick, loadGameImage };
  })();

  const gameLogger = {
    info: (msg) => console.log('[合成天下]', msg),
    warning: (msg) => console.warn('[合成天下]', msg),
    error: (msg) => console.error('[合成天下]', msg)
  };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  class PandaMergeGame {
    constructor(canvasId = 'merge-canvas') {
      this.canvas = document.getElementById(canvasId);
      if (!this.canvas) {
        gameLogger.error('Canvas not found: ' + canvasId);
        return;
      }
      this.ctx = this.canvas.getContext('2d');
      const GM = window.__gameModal || {};
      this.FONT = GM.FONT || "'Fredoka', 'Microsoft YaHei', 'Segoe UI', sans-serif";
      this.setNum = (el, v) => { if (!el) return; if (GM.setNum) GM.setNum(el, v); else el.textContent = v; };

      // HUD / 面板元素
      this.scoreEl = document.getElementById('merge-score');
      this.bestEl = document.getElementById('merge-best');
      this.mergesEl = document.getElementById('merge-merges');
      this.highestEl = document.getElementById('merge-highest');
      this.saveStatusEl = document.getElementById('merge-save-status');
      this.multiplierEl = document.getElementById('merge-multiplier');
      this.bonusOwnEl = document.getElementById('merge-bonus-own');
      this.bonusRateEl = document.getElementById('merge-bonus-rate');
      this.nextEl = document.getElementById('merge-next');
      this.nextNameEl = document.getElementById('merge-next-name');
      this.atlasEl = document.getElementById('merge-atlas');
      this.atlasCountEl = document.getElementById('merge-atlas-count');
      this.loadingEl = document.getElementById('merge-loading');
      this.dangerBadge = document.getElementById('merge-danger-badge');
      this.dangerTimer = document.getElementById('merge-danger-timer');
      this.toastEl = document.getElementById('merge-toast');
      this.skillBanner = document.getElementById('merge-skill-banner');
      this.skillBannerText = document.getElementById('merge-skill-banner-text');
      this.skillCancelBtn = document.getElementById('merge-skill-cancel');
      this.energyTextEl = document.getElementById('merge-energy-text');
      this.energySubEl = document.getElementById('merge-energy-sub');
      this.energySegs = Array.from(document.querySelectorAll('#merge-energy-bar .merge-energy-seg'));
      this.skillBtns = Array.from(document.querySelectorAll('.merge-skill-btn'));

      // 弹窗元素
      this.chooseModal = document.getElementById('merge-choose-modal');
      this.chooseGrid = document.getElementById('merge-choose-grid');
      this.chooseCancelBtn = document.getElementById('merge-choose-cancel');
      this.resultModal = document.getElementById('merge-result-modal');
      this.resultTitleEl = document.getElementById('merge-result-title');
      this.resultImgEl = document.getElementById('merge-result-img');
      this.resultTierEl = document.getElementById('merge-result-tier');
      this.resultScoreEl = document.getElementById('merge-result-score');
      this.resultMergesEl = document.getElementById('merge-result-merges');
      this.resultBestEl = document.getElementById('merge-result-best');
      this.resultTimeEl = document.getElementById('merge-result-time');
      this.resultCapTimeEl = document.getElementById('merge-result-captime');
      this.resultTopMergesEl = document.getElementById('merge-result-topmerges');
      this.endRunBtn = document.getElementById('merge-end-btn');
      this.endRunArmedUntil = 0;
      this.endRunConfirmTimer = null;
      this.newRecordEl = document.getElementById('merge-new-record');
      this.nicknameInput = document.getElementById('merge-nickname');
      this.submitBtn = document.getElementById('merge-submit');
      this.feedbackEl = document.getElementById('merge-submit-feedback');
      this.resultAgainBtn = document.getElementById('merge-again');
      this.resultLbBtn = document.getElementById('merge-result-lb');
      this.lbOpenBtn = document.getElementById('merge-lb-open');
      this.lbModal = document.getElementById('leaderboard-modal');
      this.lbCloseBtn = document.getElementById('lb-close');
      this.lbTabs = Array.from(document.querySelectorAll('#leaderboard-modal .lb-tab'));
      this.lbStatusEl = document.getElementById('lb-status');
      this.lbListEl = document.getElementById('lb-list');
      this.lbNoteEl = document.getElementById('lb-note');

      // 肉鸽模式 / 三选一卡牌 DOM
      this.bonusLabelEl = document.getElementById('merge-bonus-label');
      this.bonusCardEl = document.getElementById('merge-bonus-card');
      this.skillCardEl = document.querySelector('#game-merge .merge-skill-card');
      this.gameRootEl = document.getElementById('game-merge');
      this.modeToggleBtn = document.getElementById('merge-mode-toggle');
      this.rogueCardEl = document.getElementById('merge-rogue-card');
      this.rogueShieldsEl = document.getElementById('merge-rogue-shields');
      this.rogueStatsEl = document.getElementById('merge-rogue-stats');
      this.rogueActiveListEl = document.getElementById('merge-rogue-active-list');
      this.rogueBonusListEl = document.getElementById('merge-rogue-bonus-list');
      this.rogueBonusCardEl = document.getElementById('merge-rogue-bonus-card');
      this.rogueBonusCountEl = document.getElementById('merge-rogue-bonus-count');
      this.rogueTooltipEl = document.getElementById('merge-rogue-tooltip');
      this.rogueTooltipAnchor = null;
      this.rogueDeckEl = document.getElementById('merge-rogue-deck');
      this.rogueContractEl = document.getElementById('merge-rogue-contract');
      this.cardModal = document.getElementById('merge-card-modal');
      this.cardChoicesEl = document.getElementById('merge-card-choices');
      this.cardSubEl = document.getElementById('merge-card-sub');
      this.resultDeckEl = document.getElementById('merge-result-deck');

      // 12 个等级的外观（大小 / 描边色 / 分数）固定；前 11 阶随机挑表情，第 12 阶固定嚼大果
      const radii = [20, 25, 32, 40, 50, 62, 76, 92, 110, 132, 158, 180];
      const colors = ['#ffb3c7', '#ff8fb3', '#f59ad0', '#d6a4f0', '#b3a8ff', '#8fb0ff', '#6f9bff', '#4f86f7', '#2f6fed', '#2353c9', '#13204a', '#f4a11d'];
      // 高阶合成的基础分提升更明显，鼓励往高阶合成而不是只靠大量低阶合成 / 删除
      const points = [2, 5, 12, 24, 45, 80, 135, 220, 360, 580, 920, 1450];
      this.emoteTypes = Array.from({ length: radii.length }, (_, idx) => ({
        name: '',
        radius: radii[idx],
        color: colors[idx],
        points: points[idx],
        img: null,
        file: '',
      }));
      this.levelsReady = false;
      this.pickToken = 0;

      this.fruits = [];
      this.nextFruit = null;
      this.containerWidth = this.canvas.width;
      this.containerHeight = this.canvas.height;
      this.containerLeft = 0;
      this.containerRight = this.canvas.width;
      this.containerBottom = this.canvas.height;
      this.nextFruitX = this.canvas.width / 2;
      this.score = 0;
      this.mode = 'classic';
      try {
        if (localStorage.getItem(MERGE_MODE_KEY) === 'rogue') this.mode = 'rogue';
      } catch (e) { this.mode = 'classic'; }
      this.highScore = this.readBestScore(this.mode);

      this.merges = 0;
      this.maxType = 0;
      this.drops = 0;
      this.energy = 0;
      this.MAX_ENERGY = 5;
      this.ENERGY_PER = 20;
      this.queued = undefined;

      // 肉鸽模式状态（与经典模式的 energy / 原合成加成完全隔离）
      this.rogueBase = 0;
      this.rogueDeck = [];
      this.rogueShields = 0;
      this.rogueSkillSlotsBonus = 0;
      this.rogueFreeSkillRolls = 0;
      this.rogueLegendarySeen = 0;
      this.cardProgress = 0;
      this.rogueContract = null;
      this.leapReadyAt = 0;
      this.aegisReadyAt = 0;
      this.rogueActives = {};
      this.rogueShrink = { allPct: 0, tierPct: {} };
      this.pendingShrinkCard = null;
      this.roguePhoenixUsed = 0;
      this.rogueTarget = null;
      this.cardChoices = [];
      this.lastContractHud = '';
      this.runTimeMs = 0;
      this.capTimeMs = 0;
      this.topTierMerges = 0;

      this.skillMode = null;     // 'remove' | 'swap' | null
      this.swapFirst = null;
      this.pointer = null;
      this.skillCosts = { choose: 1, remove: 4, shake: 3, swap: 2 };

      this.lastDropTime = 0;
      this.DROP_COOLDOWN = 225;   // 两次掉落之间的最短间隔（旧版 450ms，现为 2 倍频率）
      this.OVER_FRAMES = 300;     // 球在危险线上方停留约 5 秒才判负
      this.gameOver = false;
      this.resultShown = false;
      this.newRecord = false;
      this.danger = 0;
      this.shake = 0;
      this.mergeEffects = [];
      this.isPaused = false;
      this.toastTimer = null;
      this.lbToken = 0;
      this.lbScope = 'all';
      this.restoring = false;
      this.saveAccum = 0;
      this.savedAt = null;

      // 测试：下降速度与掉落频率约为旧版 2 倍（重力 0.15→0.30、初速 1→2、最大下落速度 13→26）
      this.gravity = 0.3;
      this.friction = 0.22;
      this.maxSpeedX = 7;
      this.maxSpeedY = 26;
      this.dropZoneHeight = 100;

      this.bgCanvas = this.makeBackgroundCanvas();

      this.bindUI();
      this.applyModeUi();
      this.setupEventListeners();
      this.init(false);   // 页面加载时不去挑图，第一次打开游戏时才挑（省流量）

      this.STEP = 1000 / 60;      // 固定 60Hz 物理步长，高刷屏下速度不变
      this.acc = 0;
      this.lastFrameTime = performance.now();
      this.boundLoop = this.gameLoop.bind(this);
      requestAnimationFrame(this.boundLoop);
      gameLogger.info('游戏初始化完成');
    }

    makeBackgroundCanvas() {
      const W = this.containerWidth, H = this.containerHeight;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');

      // 玻璃罐底色：薰衣草 → 冰蓝
      const lg = g.createLinearGradient(0, 0, 0, H);
      lg.addColorStop(0, '#fbf5ff');
      lg.addColorStop(0.45, '#eaf2ff');
      lg.addColorStop(1, '#d5e3ff');
      g.fillStyle = lg;
      g.fillRect(0, 0, W, H);

      const blob = (x, y, r, color) => {
        const rg = g.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, color);
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = rg;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      };
      blob(60, 110, 165, 'rgba(255, 194, 222, 0.5)');
      blob(330, 190, 180, 'rgba(183, 207, 255, 0.55)');
      blob(200, 520, 230, 'rgba(199, 182, 246, 0.42)');

      // 固定种子的小星星 / 小圆点，避免每次重绘闪烁
      let seed = 20260617;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      for (let i = 0; i < 24; i++) {
        const x = rnd() * W, y = rnd() * H * 0.88, r = 1.4 + rnd() * 2.4;
        g.save();
        g.translate(x, y);
        g.rotate(rnd() * Math.PI);
        g.globalAlpha = 0.32 + rnd() * 0.4;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(0, -r * 1.8);
        g.quadraticCurveTo(r * 0.3, -r * 0.3, r * 1.8, 0);
        g.quadraticCurveTo(r * 0.3, r * 0.3, 0, r * 1.8);
        g.quadraticCurveTo(-r * 0.3, r * 0.3, -r * 1.8, 0);
        g.quadraticCurveTo(-r * 0.3, -r * 0.3, 0, -r * 1.8);
        g.fill();
        g.restore();
      }

      // 角落的白色小爪印
      const paw = (x, y, s, rot, alpha) => {
        g.save();
        g.translate(x, y);
        g.rotate(rot);
        g.fillStyle = `rgba(255,255,255,${alpha})`;
        g.beginPath();
        g.ellipse(0, s * 0.22, s * 0.44, s * 0.36, 0, 0, Math.PI * 2);
        g.fill();
        [[-0.48, -0.28], [-0.16, -0.48], [0.2, -0.46], [0.5, -0.2]].forEach(([tx, ty]) => {
          g.beginPath();
          g.ellipse(tx * s, ty * s, s * 0.16, s * 0.2, 0, 0, Math.PI * 2);
          g.fill();
        });
        g.restore();
      };
      paw(44, 548, 26, -0.42, 0.42);
      paw(356, 536, 30, 0.5, 0.38);
      paw(344, 72, 18, 0.18, 0.34);
      paw(62, 444, 16, -0.3, 0.28);

      // 底部淡淡的竹叶剪影
      g.save();
      g.fillStyle = 'rgba(104, 160, 150, 0.12)';
      const leaf = (x, y, rot, len, wid) => {
        g.save();
        g.translate(x, y);
        g.rotate(rot);
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(len * 0.5, -wid, len, 0);
        g.quadraticCurveTo(len * 0.5, wid, 0, 0);
        g.fill();
        g.restore();
      };
      leaf(4, 590, -0.9, 86, 13);
      leaf(10, 596, -0.45, 70, 11);
      leaf(396, 596, -Math.PI + 0.9, 86, 13);
      leaf(390, 600, -Math.PI + 0.45, 68, 10);
      g.restore();

      // 玻璃罐两侧高光 + 底部内阴影
      const leftHi = g.createLinearGradient(0, 0, 28, 0);
      leftHi.addColorStop(0, 'rgba(255,255,255,0.55)');
      leftHi.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = leftHi;
      g.fillRect(0, 0, 28, H);
      const rightHi = g.createLinearGradient(W - 24, 0, W, 0);
      rightHi.addColorStop(0, 'rgba(255,255,255,0)');
      rightHi.addColorStop(1, 'rgba(255,255,255,0.4)');
      g.fillStyle = rightHi;
      g.fillRect(W - 24, 0, 24, H);
      const bottomShade = g.createLinearGradient(0, H - 70, 0, H);
      bottomShade.addColorStop(0, 'rgba(60, 70, 130, 0)');
      bottomShade.addColorStop(1, 'rgba(60, 70, 130, 0.1)');
      g.fillStyle = bottomShade;
      g.fillRect(0, H - 70, W, 70);

      return c;
    }

    readBestScore(mode) {
      const key = mode === 'rogue' ? MERGE_ROGUE_HIGH_KEY : MERGE_HIGH_KEY;
      try { return parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (e) { return 0; }
    }

    saveKey() {
      return this.mode === 'rogue' ? MERGE_ROGUE_SAVE_KEY : MERGE_SAVE_KEY;
    }

    isRogue() {
      return this.mode === 'rogue';
    }

    highKey(mode = this.mode) {
      return mode === 'rogue' ? MERGE_ROGUE_HIGH_KEY : MERGE_HIGH_KEY;
    }

    leaderboardGame() {
      return this.isRogue() ? 'merge_rogue' : 'merge';
    }

    rogueDeckCounts() {
      const counts = new Map();
      for (const id of this.rogueDeck || []) counts.set(id, (counts.get(id) || 0) + 1);
      return counts;
    }

    rogueDeckEffectCount(effectKey) {
      let n = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect[effectKey]) n++;
      }
      return n;
    }

    rogueCardMergeProgress() {
      let total = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.mergeProgress) total += card.effect.mergeProgress;
      }
      return total;
    }

    rogueExtraSkillRollPct() {
      let pct = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.extraSkillRollPct) pct += card.effect.extraSkillRollPct;
      }
      return Math.min(100, pct);
    }

    rogueCardBonusBp() {
      let total = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.multBp) total += card.effect.multBp;
      }
      return total;
    }

    rogueMultiplier() {
      return (10000 + this.rogueCardBonusBp()) / 10000;
    }

    // 肉鸽阶位成长：最高解锁阶级越高，所有基础分获取越快（1 阶 ×1，每高 1 阶 +800%）
    rogueGrowthMultiplier() {
      const idx = clamp(Math.trunc(Number(this.maxType) || 0), 0, this.emoteTypes.length - 1);
      return 1 + idx * 8;
    }

    addRogueScoreGain(raw) {
      const value = Math.max(0, Number(raw) || 0);
      if (value <= 0) return 0;
      return this.addRogueBase(Math.floor(value * this.rogueGrowthMultiplier()));
    }

    formatRunDuration(ms) {
      const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
      const h = Math.floor(total / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = total % 60;
      if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      return `${m}:${String(s).padStart(2, '0')}`;
    }

    rogueSkillSlots() {
      let bonus = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.skillSlots) bonus += card.effect.skillSlots;
      }
      return ROGUE_SKILL_SLOTS_BASE + bonus;
    }

    rogueCardInterval() {
      let delta = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.intervalDelta) delta += card.effect.intervalDelta;
      }
      return Math.max(1, ROGUE_CARD_INTERVAL_BASE - delta);
    }

    rogueUpgradeChance() {
      let pct = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.upgradePct) pct += card.effect.upgradePct;
      }
      return Math.min(1, pct / 100);
    }

    // 卡牌提供的技能觉醒概率加成（百分点，6 阶起加算）
    rogueSkillChanceBonusPct() {
      let pct = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.skillChancePct) pct += card.effect.skillChancePct;
      }
      return pct;
    }

    rogueSkillChance(tier) {
      const base = rogueSkillCarryChance(tier);
      if (base <= 0) return 0;
      return base + this.rogueSkillChanceBonusPct() / 100;
    }

    // 立即得分卡：每张卡独立计算重复选择等级，第一次原值，之后每次 ×1.5；同时受即时得分卡加成
    rogueInstantCardValue(cardOrId, ownedCount = 0) {
      const card = typeof cardOrId === 'string' ? ROGUE_CARD_BY_ID[cardOrId] : cardOrId;
      const base = Number(card && card.effect && card.effect.instant) || 0;
      if (base <= 0) return 0;
      const lv = Math.max(0, Math.trunc(Number(ownedCount) || 0));
      return Math.floor(base * Math.pow(ROGUE_INSTANT_UPGRADE_RATE, lv));
    }

    rogueInstantScoreBonusBp() {
      let bp = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.instantBp) bp += card.effect.instantBp;
      }
      return bp;
    }

    rogueInstantCardGain(cardOrId, ownedCount = 0) {
      const raw = this.rogueInstantCardValue(cardOrId, ownedCount);
      if (raw <= 0) return 0;
      return Math.floor(raw * (10000 + this.rogueInstantScoreBonusBp()) / 10000);
    }

    // 技能得分流派：仅传说卡「技能大师」提供所有主动技能直接得分的倍率加成
    rogueSkillScoreBonusBp() {
      let bp = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.skillScoreBp) bp += card.effect.skillScoreBp;
      }
      return bp;
    }

    addRogueSkillBase(delta) {
      const raw = Number(delta) || 0;
      if (raw <= 0) return 0;
      const bp = this.rogueSkillScoreBonusBp();
      return this.addRogueScoreGain(Math.floor(raw * (10000 + bp) / 10000));
    }

    rogueInstantOwnedCount(cardOrId) {
      const id = typeof cardOrId === 'string' ? cardOrId : (cardOrId && cardOrId.id);
      if (!id) return 0;
      let n = 0;
      for (const owned of this.rogueDeck || []) if (owned === id) n++;
      return n;
    }

    // 技能在当前等级下的实际效果文本（用于悬停提示与正反馈）
    rogueSkillEffectText(id, lv = 1) {
      const def = ROGUE_SKILL_DEFS[id];
      if (!def) return '';
      const level = clamp(Math.trunc(Number(lv) || 1), 1, def.maxLv);
      switch (id) {
        case 'sprout': return `全场球向上冲力 ${5 + 2 * level}`;
        case 'snackRain': return `额外生成 1 只 ${Math.min(3, level)} 阶豆沙`;
        case 'focus': return `推进 ${2 * level} 次卡牌进度`;
        case 'shrinkBall': return `点击的单球缩小 ${25 + 5 * level}%，额外 +${15 * level} 技能分`;
        case 'shrinkTwo': return `随机 2 只场上豆沙缩小 ${20 + 4 * level}%，额外 +${10 * level} 技能分`;
        case 'shake': return `全场豆沙随机换位，额外 +${10 * level} 技能分`;
        case 'gather': return `向罐子中央推力 ${2 + level}`;
        case 'harvest': return `获得 ${40 * level}×当前最高阶数 技能分`;
        case 'bond': return `最高阶同阶一对自动合到一起，额外 +${25 * level} 技能分`;
        case 'promote': return `点击的豆沙提升 1 阶，额外 +${15 * level} 技能分`;
        case 'skillSurge': return `接下来 ${level} 次合成各额外获得 1 次技能抽取`;
        case 'feast': return `获得 ${20 * level}×场上豆沙数 技能分`;
        case 'shrinkTierNow': return `当前场上该阶所有豆沙缩小 ${25 + 5 * level}%，额外 +${20 * level} 技能分`;
        case 'shrinkDeep': return `点击的单球大幅缩小 ${40 + 5 * level}%，额外 +${20 * level} 技能分`;
        case 'inspire': return `立即开启一次三选一，并推进 ${level} 次卡牌进度`;
        case 'targetRise': return `点击的豆沙提升 2 阶，额外 +${40 * level} 技能分`;
        case 'aegisBurst': return `获得 2 层护盾（上限 3），推进 ${2 * level} 次卡牌进度`;
        case 'snackStorm': return `额外生成 2 只 ${Math.min(4, level + 1)} 阶豆沙`;
        case 'swap': return `交换两只豆沙位置，额外 +${15 * level} 技能分`;
        case 'shrinkAllNow': return `当前场上所有豆沙缩小 ${15 + 5 * level}%，额外 +${30 * level} 技能分`;
        case 'shrinkTopTier': return `当前场上最高阶全部豆沙缩小 ${30 + 5 * level}%，额外 +${40 * level} 技能分`;
        case 'ascend': return `低于最高阶至少 2 阶的球提升 ${clamp(level, 1, 2)} 阶`;
        case 'spawnMax': return `生成 1 只当前最高阶豆沙，额外 +${150 * level} 技能分`;
        case 'eternalShrink': return `该阶豆沙永久缩小 ${20 + 5 * level}%，额外 +${40 * level} 技能分`;
        case 'eternalAll': return `所有豆沙永久缩小 ${10 + 5 * level}%，额外 +${60 * level} 技能分`;
        default: return def.desc;
      }
    }

    // ---------- 肉鸽主动技能：使用次数（每个技能独立上限） ----------
    rogueActiveChargeCap(id) {
      const rec = id && this.rogueActives ? this.rogueActives[id] : null;
      const bonus = rec ? Math.max(0, Math.trunc(Number(rec.capBonus) || 0)) : 0;
      return ROGUE_ACTIVE_CHARGE_BASE + bonus;
    }

    ensureRogueActive(id, lv = 1) {
      const def = ROGUE_SKILL_DEFS[id];
      if (!def || def.type !== 'active') return null;
      if (!this.rogueActives || typeof this.rogueActives !== 'object') this.rogueActives = {};
      let rec = this.rogueActives[id];
      const safeLv = clamp(Math.trunc(Number(lv) || 1), 1, def.maxLv);
      if (!rec || typeof rec !== 'object') {
        rec = { lv: safeLv, charges: 0, capBonus: 0 };
        this.rogueActives[id] = rec;
      } else {
        rec.lv = Math.max(clamp(Math.trunc(Number(rec.lv) || 1), 1, def.maxLv), safeLv);
        rec.capBonus = Math.max(0, Math.trunc(Number(rec.capBonus) || 0));
        rec.charges = clamp(Math.trunc(Number(rec.charges) || 0), 0, this.rogueActiveChargeCap(id));
      }
      return rec;
    }

    addRogueActiveCharges(id, lv, delta) {
      const rec = this.ensureRogueActive(id, lv);
      if (!rec) return null;
      const cap = this.rogueActiveChargeCap(id);
      rec.charges = clamp(rec.charges + Math.max(0, Math.trunc(Number(delta) || 0)), 0, cap);
      return rec;
    }

    refillRogueActives(amount, targetId = null) {
      const add = Math.max(0, Math.trunc(Number(amount) || 0));
      if (!add) return;
      for (const id of Object.keys(this.rogueActives || {})) {
        if (targetId && id !== targetId) continue;
        const rec = this.rogueActives[id];
        const def = ROGUE_SKILL_DEFS[id];
        if (!rec || !def || def.type !== 'active') continue;
        const cap = this.rogueActiveChargeCap(id);
        rec.charges = clamp((Number(rec.charges) || 0) + add, 0, cap);
      }
    }

    // 增加技能次数卡：随机选中一个已学会的主动技能，只提升该技能上限并补充次数
    applyRandomActiveChargeCard(card) {
      const eff = (card && card.effect) || {};
      const addCap = Math.max(0, Math.trunc(Number(eff.randomActiveCap) || 0));
      const addRefill = Math.max(0, Math.trunc(Number(eff.randomActiveRefill) || 0));
      if (!addCap && !addRefill) return null;
      const ownedIds = Object.keys(this.rogueActives || {}).filter(id => {
        const def = ROGUE_SKILL_DEFS[id];
        return def && def.type === 'active' && this.rogueActives[id];
      });
      let id = ownedIds.length ? ownedIds[Math.floor(Math.random() * ownedIds.length)] : '';
      if (!id) {
        const all = Object.values(ROGUE_SKILL_DEFS).filter(def => def.type === 'active');
        const def = all[Math.floor(Math.random() * all.length)] || ROGUE_SKILL_DEFS.sprout;
        id = def.id;
        this.ensureRogueActive(id, 1);
      }
      const rec = this.ensureRogueActive(id, 1);
      if (!rec) return null;
      if (addCap) rec.capBonus = Math.max(0, Math.trunc(Number(rec.capBonus) || 0)) + addCap;
      const cap = this.rogueActiveChargeCap(id);
      if (addRefill) rec.charges = clamp((Number(rec.charges) || 0) + addRefill, 0, cap);
      else rec.charges = clamp(Number(rec.charges) || 0, 0, cap);
      return { id, def: ROGUE_SKILL_DEFS[id], capBonus: rec.capBonus, refill: addRefill, cap };
    }

    // 携带主动技能的球每次参与合成：该技能补充 1 次使用次数；新学/升级的主动技能同步最高等级
    syncRogueActivesFromMerge(parentSkills, newSkills) {
      const lvEntries = new Map();
      const charged = new Map();
      const collect = (list, charging) => {
        for (const s of list || []) {
          if (!s) continue;
          const def = ROGUE_SKILL_DEFS[s.id];
          if (!def || def.type !== 'active') continue;
          const lv = clamp(Math.trunc(Number(s.lv) || 1), 1, def.maxLv);
          lvEntries.set(s.id, Math.max(lvEntries.get(s.id) || 0, lv));
          if (charging) charged.set(s.id, Math.max(charged.get(s.id) || 0, lv));
        }
      };
      collect(parentSkills, true);
      collect(newSkills, false);
      for (const [id, lv] of lvEntries) this.ensureRogueActive(id, lv);
      for (const [id, lv] of charged) this.addRogueActiveCharges(id, lv, ROGUE_ACTIVE_MERGE_CHARGES);
    }

    // ---------- 肉鸽传说卡 / 主动技能：豆沙体型缩小 ----------
    rogueRadiusFactor(type) {
      const shrink = this.rogueShrink || {};
      const allPct = Math.max(0, Number(shrink.allPct) || 0);
      const tierPct = shrink.tierPct && typeof shrink.tierPct === 'object'
        ? Math.max(0, Number(shrink.tierPct[type]) || 0)
        : 0;
      return clamp(1 - (allPct + tierPct) / 100, ROGUE_SHRINK_MIN_FACTOR, 1);
    }

    effectiveRadius(type) {
      const t = this.emoteTypes[type];
      if (!t) return 20;
      if (!this.isRogue()) return t.radius;
      return Math.max(6, t.radius * this.rogueRadiusFactor(type));
    }

    fruitScale(fruit) {
      return clamp(Number(fruit && fruit.scale) || 1, 0.2, 1);
    }

    effectiveFruitRadius(fruit) {
      if (!fruit) return 20;
      return Math.max(6, this.effectiveRadius(fruit.type) * this.fruitScale(fruit));
    }

    fruitIsMini(fruit) {
      if (!fruit) return false;
      const t = this.emoteTypes[fruit.type];
      if (!t) return false;
      return this.effectiveFruitRadius(fruit) <= t.radius * ROGUE_FRUIT_MIN_SCALE + 0.01;
    }

    fruitIsShrunk(fruit) {
      if (!fruit || !this.isRogue()) return false;
      return this.fruitIsMini(fruit) || this.fruitScale(fruit) < 0.999 || this.rogueRadiusFactor(fruit.type) < 0.999;
    }

    refreshFruitRadius(fruit) {
      if (!fruit || fruit.toRemove) return;
      const r = this.effectiveFruitRadius(fruit);
      fruit.radius = r;
      fruit.x = clamp(fruit.x, this.containerLeft + r, this.containerRight - r);
      fruit.y = clamp(fruit.y, r, this.containerBottom - r);
    }

    applyFruitShrink(fruits, factor) {
      const mul = clamp(Number(factor) || 1, 0.05, 1);
      for (const fruit of fruits || []) {
        if (!fruit || fruit.toRemove) continue;
        fruit.scale = Math.max(ROGUE_FRUIT_MIN_SCALE, Math.min(1, this.fruitScale(fruit) * mul));
        this.refreshFruitRadius(fruit);
        fruit.pop = Math.max(fruit.pop || 0, 0.5);
        fruit.overFrames = 0;
      }
      return fruits ? fruits.length : 0;
    }

    refreshRogueRadii() {
      for (const fruit of this.fruits || []) {
        if (!fruit || fruit.toRemove) continue;
        this.refreshFruitRadius(fruit);
      }
      if (this.nextFruit) {
        const r = this.effectiveRadius(this.nextFruit.type);
        this.nextFruit.radius = r;
        this.nextFruitX = clamp(this.nextFruitX, r, this.containerWidth - r);
        this.nextFruit.x = this.nextFruitX;
      }
    }

    applyRogueShrinkCard(card, tierIndex) {
      if (!card || !card.effect) return;
      if (!this.rogueShrink || typeof this.rogueShrink !== 'object') this.rogueShrink = { allPct: 0, tierPct: {} };
      const shrink = this.rogueShrink;
      if (!shrink.tierPct || typeof shrink.tierPct !== 'object') shrink.tierPct = {};
      if (card.effect.shrinkAllPct) {
        shrink.allPct = clamp((Number(shrink.allPct) || 0) + Number(card.effect.shrinkAllPct), 0, 200);
      }
      if (card.effect.shrinkTierPct && tierIndex !== undefined && tierIndex !== null) {
        const key = String(tierIndex);
        shrink.tierPct[key] = clamp((Number(shrink.tierPct[key]) || 0) + Number(card.effect.shrinkTierPct), 0, 200);
      }
      this.refreshRogueRadii();
    }

    recalcRogueScore() {
      // 基础分不再单独封顶，只保留最终分数 22,966,160 的硬上限
      const base = clamp(Number(this.rogueBase) || 0, 0, ROGUE_MAX_SCORE);
      const multBp = 10000 + this.rogueCardBonusBp();
      const next = Math.floor(base * multBp / 10000);
      this.score = Math.max(0, Math.min(ROGUE_MAX_SCORE, next));
      if (this.isRogue() && this.score >= ROGUE_MAX_SCORE && !this.capTimeMs) {
        this.capTimeMs = Math.max(1, Math.round(Number(this.runTimeMs) || 0));
      }
      return this.score;
    }

    addRogueBase(delta) {
      const before = this.score;
      this.rogueBase = clamp((Number(this.rogueBase) || 0) + Number(delta || 0), 0, ROGUE_MAX_SCORE);
      this.recalcRogueScore();
      return this.score - before;
    }

    rogueCardMergeBonus(newType, isTopPair, ctx = {}) {
      const tier = (Number(newType) || 0) + 1;
      let bonus = 0;
      const shrunkSet = new Set();
      for (const f of this.fruits || []) {
        if (f && !f.toRemove && this.fruitIsShrunk(f)) shrunkSet.add(f);
      }
      for (const f of [ctx && ctx.fruitA, ctx && ctx.fruitB]) {
        if (f && this.fruitIsShrunk(f)) shrunkSet.add(f);
      }
      const shrunkCount = shrunkSet.size;
      const counts = this.rogueDeckCounts();
      for (const [id, count] of counts) {
        const card = ROGUE_CARD_BY_ID[id];
        const effect = card && card.effect;
        if (!effect) continue;
        const flatScale = isRogueFlatUpgradeCard(card) ? Math.pow(2, Math.max(0, count - 1)) : count;
        if (effect.flatEvery) bonus += effect.flatEvery * flatScale;
        if (effect.flatTier && tier >= effect.flatTier.min && tier <= effect.flatTier.max) bonus += effect.flatTier.value * flatScale;
        if (isTopPair && effect.topPairBonus) bonus += effect.topPairBonus * flatScale;
        if (effect.chanceFlat) {
          const chance = clamp(Number(effect.chanceFlat.chancePct) || 0, 0, 100);
          if (chance > 0 && Math.random() * 100 < chance) bonus += (Number(effect.chanceFlat.value) || 0) * flatScale;
        }
        if (effect.skillCarryBonus && ctx && ctx.hasSkill) bonus += effect.skillCarryBonus * flatScale;
        if (effect.overlapFlat && ctx && Number(ctx.overlap) > 0) bonus += effect.overlapFlat * flatScale * Number(ctx.overlap);
        if (effect.shrunkBallBonus) bonus += effect.shrunkBallBonus * flatScale * shrunkCount;
        if (effect.mergesMilestoneFlat) bonus += effect.mergesMilestoneFlat * flatScale * Math.floor((Number(this.merges) || 0) / 100);
      }
      return bonus;
    }

    rogueCardOfferCount() {
      let extra = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.cardOfferExtra) extra += card.effect.cardOfferExtra;
      }
      return 3 + Math.max(0, Math.trunc(extra));
    }

    rogueCardMergeTickProgress() {
      if (!this.merges || this.merges % 10 !== 0) return 0;
      let total = 0;
      for (const id of this.rogueDeck || []) {
        const card = ROGUE_CARD_BY_ID[id];
        if (card && card.effect && card.effect.everyMergesCardProgress) total += card.effect.everyMergesCardProgress;
      }
      return total;
    }

    flatCardDescAtLevel(card, levelCount = 1) {
      const eff = (card && card.effect) || {};
      const scale = Math.pow(2, Math.max(0, Math.trunc(Number(levelCount) || 1) - 1));
      const parts = [];
      if (eff.flatEvery) parts.push(`每次合成额外 +${eff.flatEvery * scale} 基础分`);
      if (eff.flatTier) parts.push(`合成 ${eff.flatTier.min}~${eff.flatTier.max} 阶时额外 +${eff.flatTier.value * scale} 基础分`);
      if (eff.topPairBonus) parts.push(`双沙合璧时额外 +${eff.topPairBonus * scale} 基础分`);
      if (eff.chanceFlat) parts.push(`每次合成 ${eff.chanceFlat.chancePct}% 概率额外 +${eff.chanceFlat.value * scale} 基础分`);
      if (eff.skillCarryBonus) parts.push(`合成出的新球携带主动技能时额外 +${eff.skillCarryBonus * scale} 基础分`);
      if (eff.overlapFlat) parts.push(`每个重复主动技能额外 +${eff.overlapFlat * scale} 基础分`);
      if (eff.shrunkBallBonus) parts.push(`场上每有 1 只被缩小的豆沙，每次合成额外 +${eff.shrunkBallBonus * scale} 基础分`);
      if (eff.mergesMilestoneFlat) parts.push(`本局每完成 100 次合成，每次合成额外 +${eff.mergesMilestoneFlat * scale} 基础分（当前已达成 ${Math.floor((Number(this.merges) || 0) / 100)} 层）`);
      return parts.join('；');
    }

    rogueCardOfferPreview(card) {
      const owned = this.rogueInstantOwnedCount(card.id);
      const eff = (card && card.effect) || {};
      if (eff.instant) {
        const gain = this.rogueInstantCardGain(card, owned);
        const bp = this.rogueInstantScoreBonusBp();
        const extra = bp > 0 ? `，含即时加成 +${Math.round(bp / 100)}%` : '';
        return {
          text: `立即 +${gain.toLocaleString('zh-CN')} 基础分${owned > 0
            ? `（Lv.${owned} → Lv.${owned + 1}，每级 ×1.5${extra}）`
            : `（重复选择升级，每级 ×1.5${extra}）`}`,
          upgrade: owned > 0,
          nextLv: owned + 1,
        };
      }
      if (isRogueFlatUpgradeCard(card)) {
        const txt = this.flatCardDescAtLevel(card, owned + 1);
        return {
          text: `${txt}${owned > 0
            ? `（Lv.${owned} → Lv.${owned + 1}，每级 ×2）`
            : '（重复选择升级，每级 ×2）'}`,
          upgrade: owned > 0,
          nextLv: owned + 1,
        };
      }
      return { text: card.desc, upgrade: false, nextLv: owned + 1 };
    }

    rogueShrunkMergeDoubleActive() {
      return (this.rogueDeck || []).some(id => {
        const card = ROGUE_CARD_BY_ID[id];
        return !!(card && card.effect && card.effect.shrunkMergeDouble);
      });
    }

    deckSummary(maxLen = 240) {
      const counts = this.rogueDeckCounts();
      const parts = [];
      for (const [id, count] of counts) {
        const card = ROGUE_CARD_BY_ID[id];
        if (!card) continue;
        if (count > 1) {
          const upgradeable = !!(card.effect && (card.effect.instant || isRogueFlatUpgradeCard(card)));
          parts.push(upgradeable ? `${card.name} Lv.${count}` : `${card.name}×${count}`);
        } else {
          parts.push(card.name);
        }
      }
      const text = parts.join('、');
      if (!maxLen || text.length <= maxLen) return text;
      return text.slice(0, Math.max(0, maxLen - 1)) + '…';
    }

    applyModeUi() {
      const rogue = this.isRogue();
      if (this.gameRootEl) {
        this.gameRootEl.classList.toggle('rogue-mode', rogue);
        this.gameRootEl.dataset.mode = this.mode;
      }
      if (this.skillCardEl) this.skillCardEl.hidden = rogue;
      if (this.rogueCardEl) this.rogueCardEl.hidden = !rogue;
      if (this.rogueBonusCardEl) this.rogueBonusCardEl.hidden = !rogue;
      if (this.modeToggleBtn) {
        this.modeToggleBtn.textContent = rogue ? '🎲 切回经典' : '🎲 肉鸽模式';
        this.modeToggleBtn.classList.toggle('rogue', rogue);
        this.modeToggleBtn.setAttribute('aria-pressed', String(rogue));
        this.modeToggleBtn.title = rogue
          ? '当前为 Roguelike 模式（独立榜单）：点击切回经典模式'
          : '当前为经典模式：点击切换到 Roguelike 模式（独立榜单）';
      }
      if (this.bonusCardEl) {
        this.bonusCardEl.title = rogue
          ? `肉鸽模式不享受经典合成加成；卡牌倍率加法叠加，上限 ×4.0（+300%）。分数上限 ${ROGUE_MAX_SCORE.toLocaleString('zh-CN')}`
          : '当前场上最高阶豆沙达到第 4 阶起，每高一阶所有合成得分 ×2；删除高阶球倍率会下降';
      }
      if (this.bonusLabelEl) this.bonusLabelEl.textContent = rogue ? '肉鸽 · 卡牌倍率' : '当前合成加成';
      this.renderRoguePanel();
    }

    toggleMode() {
      const next = this.isRogue() ? 'classic' : 'rogue';
      if (!this.gameOver) this.saveGame();
      this.mode = next;
      try { localStorage.setItem(MERGE_MODE_KEY, next); } catch (e) {}
      this.highScore = this.readBestScore(next);
      this.applyModeUi();
      const saved = this.readSavedGame();
      if (saved && (saved.mode || 'classic') === next) this.resumeFromSave(saved);
      else this.init(true);
      this.showToast(next === 'rogue' ? '已进入肉鸽模式：被动自动生效，主动技能在左侧点击释放' : '已切回经典模式');
    }

    bindUI() {
      const clickSound = () => { if (window.__gameSound) window.__gameSound.play('click'); };

      if (this.modeToggleBtn) {
        this.modeToggleBtn.addEventListener('click', () => {
          clickSound();
          this.toggleMode();
        });
      }
      if (this.endRunBtn) {
        this.endRunBtn.addEventListener('click', () => {
          clickSound();
          this.requestEndRun();
        });
      }
      this.skillBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          clickSound();
          this.useSkill(btn.dataset.skill);
        });
      });
      if (this.skillCancelBtn) this.skillCancelBtn.addEventListener('click', () => this.cancelSkill());
      if (this.chooseCancelBtn) this.chooseCancelBtn.addEventListener('click', () => this.closeChoose());
      if (this.chooseModal) {
        this.chooseModal.addEventListener('click', (e) => { if (e.target === this.chooseModal) this.closeChoose(); });
      }
      if (this.resultAgainBtn) {
        this.resultAgainBtn.addEventListener('click', () => {
          clickSound();
          this.restart();
        });
      }
      if (this.resultLbBtn) this.resultLbBtn.addEventListener('click', () => this.openLeaderboard());
      if (this.lbOpenBtn) this.lbOpenBtn.addEventListener('click', () => this.openLeaderboard());
      if (this.lbCloseBtn) this.lbCloseBtn.addEventListener('click', () => { if (this.lbModal) this.lbModal.hidden = true; });
      if (this.lbModal) {
        this.lbModal.addEventListener('click', (e) => { if (e.target === this.lbModal) this.lbModal.hidden = true; });
      }
      this.lbTabs.forEach(tab => {
        tab.addEventListener('click', () => {
          clickSound();
          this.lbScope = tab.dataset.scope === 'week' ? 'week' : 'all';
          this.updateLbTabs();
          this.loadLeaderboard();
        });
      });
      if (this.submitBtn) this.submitBtn.addEventListener('click', () => this.submitScore());
      window.addEventListener('resize', () => this.hideRogueTooltip());
      window.addEventListener('scroll', () => this.hideRogueTooltip(), true);
      document.addEventListener('pointerdown', (e) => {
        if (!this.rogueTooltipEl || this.rogueTooltipEl.hidden) return;
        const target = e && e.target;
        if (target && target.closest && target.closest('.merge-rogue-skill-chip, .merge-rogue-active-btn')) return;
        this.hideRogueTooltip();
      });
      if (this.nicknameInput) {
        this.nicknameInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            this.submitScore();
          }
        });
      }
    }

    pickLevelImages() {
      const token = ++this.pickToken;
      this.levelsReady = false;
      if (this.loadingEl) this.loadingEl.hidden = false;
      this.updateEnergy();
      LevelPicker.pick(this.emoteTypes.length, FIXED_TOP_EMOTES).then(picked => {
        if (token !== this.pickToken) return;   // 期间又开了新局，丢弃
        picked.forEach((p, i) => {
          this.emoteTypes[i].img = p.img;
          this.emoteTypes[i].file = p.file;
          this.emoteTypes[i].name = p.name || (p.file ? p.file.replace(/\.[^.]+$/, '') : `Lv.${i + 1}`);
        });
        this.levelsReady = true;
        if (this.loadingEl) this.loadingEl.hidden = true;
        this.updateHud();
        this.updateNextHud();
        this.renderAtlas();
        this.updateEnergy();
        gameLogger.info('本局表情：' + picked.map(p => p.name).join(' / '));
      });
    }

    setupEventListeners() {
      const posFromEvent = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        return {
          x: (e.clientX - rect.left) * (this.canvas.width / rect.width),
          y: (e.clientY - rect.top) * (this.canvas.height / rect.height),
        };
      };
      this.posFromEvent = posFromEvent;

      const aim = (e) => {
        const p = posFromEvent(e);
        this.pointer = p;
        if (this.skillMode || this.rogueTarget) return;
        if (this.gameOver || !this.nextFruit || this.isPaused) return;
        const r = this.nextFruit.radius;
        this.nextFruitX = clamp(p.x, r, this.containerWidth - r);
        this.nextFruit.x = this.nextFruitX;
      };
      // pointer 事件同时覆盖鼠标和触屏：手指按下 / 拖动时也能瞄准
      this.canvas.addEventListener('pointermove', aim);
      this.canvas.addEventListener('pointerdown', aim);
      this.canvas.addEventListener('pointerleave', () => { this.pointer = null; });

      this.canvas.addEventListener('click', (e) => {
        const p = posFromEvent(e);
        if (this.gameOver) return;
        if (this.cardModal && !this.cardModal.hidden) return;
        if (this.isPaused) { this.togglePause(); return; }
        if (!this.levelsReady) return;
        if (this.rogueTarget) { this.handleRogueTargetClick(p); return; }
        if (this.skillMode) { this.handleSkillClick(p); return; }
        this.dropFruit();
      });

      // 键盘：方向键瞄准 / 空格掉落 / P 暂停 / R 重开 / Esc 取消技能
      window.addEventListener('keydown', (e) => {
        if (!this.isOpen()) return;
        const chooseOpen = this.chooseModal && !this.chooseModal.hidden;
        const lbOpen = this.lbModal && !this.lbModal.hidden;
        const cardOpen = this.cardModal && !this.cardModal.hidden;
        if (e.key === 'Escape' && (chooseOpen || lbOpen || this.skillMode || this.rogueTarget)) {
          if (chooseOpen) this.closeChoose();
          else if (lbOpen) this.lbModal.hidden = true;
          else this.cancelSkill();
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (cardOpen) {
          if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') e.preventDefault();
          return;
        }
        if (window.__gameModal && !window.__gameModal.wantsKeys('merge', e)) return;
        if (chooseOpen || lbOpen) return;
        if (e.key === 'p' || e.key === 'P') {
          e.preventDefault();
          this.togglePause();
          return;
        }
        if (this.gameOver) {
          if (e.key === 'r' || e.key === 'R') { e.preventDefault(); this.restart(); }
          return;
        }
        if (this.isPaused) return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          this.moveAim(-26);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          this.moveAim(26);
        } else if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          if (this.nextFruit) this.dropFruit();
        } else if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          this.restart();
        }
      }, true);

      window.addEventListener('blur', () => {
        if (!this.isOpen()) return;
        if (!this.gameOver && !this.isPaused && this.resultModal && this.resultModal.hidden && (!this.cardModal || this.cardModal.hidden)) {
          this.togglePause();
        }
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.isOpen() && !this.gameOver && !this.isPaused && (!this.cardModal || this.cardModal.hidden)) {
          this.togglePause();
        }
        if (document.hidden && this.isOpen()) this.saveGame();
      });
      window.addEventListener('pagehide', () => {
        if (this.isOpen()) this.saveGame();
      });
    }

    isOpen() {
      return !window.__gameModal || window.__gameModal.current() === 'merge';
    }

    onClose() {
      this.saveGame();
      this.hideRogueTooltip();
      this.resetEndRunButton();
      this.skillMode = null;
      this.rogueTarget = null;
      this.swapFirst = null;
      this.updateSkillBanner();
      if (this.chooseModal) this.chooseModal.hidden = true;
      if (this.lbModal) this.lbModal.hidden = true;
      if (this.resultModal) this.resultModal.hidden = true;
      if (this.cardModal) this.cardModal.hidden = true;
    }

    init(pick = true) {
      if (pick) this.clearSavedGame();
      if (pick) {
        this.pickLevelImages();
      } else {
        this.levelsReady = false;
        if (this.loadingEl) this.loadingEl.hidden = true;
      }
      this.restoring = false;
      this.saveAccum = 0;
      this.savedAt = null;
      this.updateSaveStatus(false);
      this.score = 0;
      this.fruits = [];
      this.gameOver = false;
      this.resultShown = false;
      this.newRecord = false;
      this.mergeEffects = [];
      this.isPaused = false;
      this.merges = 0;
      this.maxType = 0;
      this.drops = 0;
      this.energy = 0;
      this.queued = undefined;
      this.skillMode = null;
      this.swapFirst = null;
      this.pointer = null;
      this.lastDropTime = 0;
      this.danger = 0;
      this.shake = 0;
      this.acc = 0;
      this.rogueBase = 0;
      this.rogueDeck = [];
      this.rogueShields = 0;
      this.rogueFreeSkillRolls = 0;
      this.rogueLegendarySeen = 0;
      this.cardProgress = 0;
      this.rogueContract = null;
      this.leapReadyAt = 0;
      this.aegisReadyAt = 0;
      this.rogueActives = {};
      this.rogueShrink = { allPct: 0, tierPct: {} };
      this.pendingShrinkCard = null;
      this.roguePhoenixUsed = 0;
      this.rogueTarget = null;
      this.cardChoices = [];
      this.lastContractHud = '';
      this.runTimeMs = 0;
      this.capTimeMs = 0;
      this.topTierMerges = 0;
      this.resetEndRunButton();
      this.nextFruitX = this.containerWidth / 2;
      if (this.resultModal) this.resultModal.hidden = true;
      if (this.chooseModal) this.chooseModal.hidden = true;
      if (this.lbModal) this.lbModal.hidden = true;
      if (this.cardModal) this.cardModal.hidden = true;
      if (this.feedbackEl) { this.feedbackEl.hidden = true; this.feedbackEl.textContent = ''; }
      this.updateSkillBanner();
      this.updateEnergy();
      this.createNextFruit();
      this.applyModeUi();
      this.updateHud();
      this.renderAtlas();
      gameLogger.info('游戏重新开始');
    }

    restart() {
      this.init(true);
    }

    // ---------- 自动保存 / 恢复 ----------
    updateSaveStatus(saved) {
      if (!this.saveStatusEl) return;
      if (saved && this.savedAt) {
        const pad = (n) => String(n).padStart(2, '0');
        const t = this.savedAt;
        this.saveStatusEl.textContent = `进度已自动保存 ${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
        this.saveStatusEl.classList.add('saved');
      } else {
        this.saveStatusEl.textContent = '进度自动保存在本机';
        this.saveStatusEl.classList.remove('saved');
      }
    }

    serializeSavedGame() {
      if (!this.levelsReady || !this.nextFruit) return null;
      const rogue = this.isRogue();
      const now = performance.now();
      const data = {
        v: 1,
        mode: this.mode,
        ts: Date.now(),
        levels: this.emoteTypes.map(t => ({ file: t.file || '', name: t.name || '' })),
        score: this.score,
        merges: this.merges,
        maxType: this.maxType,
        drops: this.drops,
        energy: this.energy,
        queued: this.queued,
        nextFruit: {
          type: this.nextFruit.type,
          x: this.nextFruit.x,
          skills: Array.isArray(this.nextFruit.skills) ? this.nextFruit.skills.map(s => ({ id: s.id, lv: s.lv })) : [],
        },
        fruits: this.fruits
          .filter(f => !f.toRemove)
          .map(f => ({
            type: f.type,
            x: Math.round(f.x * 100) / 100,
            y: Math.round(f.y * 100) / 100,
            vx: Math.round((f.vx || 0) * 100) / 100,
            vy: Math.round((f.vy || 0) * 100) / 100,
            skills: rogue && Array.isArray(f.skills) ? f.skills.map(s => ({ id: s.id, lv: s.lv })) : undefined,
            scale: rogue ? Math.round(this.fruitScale(f) * 1000) / 1000 : undefined,
          })),
      };
      if (rogue) {
        const c = this.rogueContract;
        const actives = {};
        for (const [id, rec] of Object.entries(this.rogueActives || {})) {
          const def = ROGUE_SKILL_DEFS[id];
          if (!def || def.type !== 'active' || !rec) continue;
          actives[id] = {
            lv: clamp(Math.trunc(Number(rec.lv) || 1), 1, def.maxLv),
            charges: clamp(Math.trunc(Number(rec.charges) || 0), 0, this.rogueActiveChargeCap(id)),
            capBonus: Math.max(0, Math.trunc(Number(rec.capBonus) || 0)),
          };
        }
        data.rogue = {
          base: this.rogueBase,
          deck: this.rogueDeck.slice(),
          shields: this.rogueShields,
          freeSkillRolls: this.rogueFreeSkillRolls,
          legendarySeen: this.rogueLegendarySeen,
          cardProgress: this.cardProgress,
          leapCooldownMs: Math.max(0, (this.leapReadyAt || 0) - now),
          aegisCooldownMs: Math.max(0, (this.aegisReadyAt || 0) - now),
          contract: c && c.active ? {
            remainingMs: Math.max(0, Number(c.remainingMs) || 0),
            progress: c.progress,
            need: c.need,
            penalty: c.penalty,
          } : null,
          actives,
          shrink: {
            allPct: Math.max(0, Number(this.rogueShrink && this.rogueShrink.allPct) || 0),
            tierPct: Object.fromEntries(Object.entries((this.rogueShrink && this.rogueShrink.tierPct) || {})
              .map(([k, v]) => [String(k), Math.max(0, Number(v) || 0)])),
          },
          phoenixUsed: Math.max(0, Math.trunc(Number(this.roguePhoenixUsed) || 0)),
          elapsedMs: Math.max(0, Math.round(Number(this.runTimeMs) || 0)),
          capTimeMs: Math.max(0, Math.round(Number(this.capTimeMs) || 0)),
          topTierMerges: Math.max(0, Math.trunc(Number(this.topTierMerges) || 0)),
          pendingCards: this.cardChoices.length ? this.cardChoices.map(card => card.id) : [],
        };
      }
      return data;
    }

    readSavedGame() {
      try {
        const raw = localStorage.getItem(this.saveKey());
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (!data || data.v !== 1) return null;
        if (!Array.isArray(data.levels) || data.levels.length !== this.emoteTypes.length) return null;
        if (!data.nextFruit || !Number.isFinite(Number(data.nextFruit.type))) return null;
        if (!Array.isArray(data.fruits)) return null;
        return data;
      } catch (e) {
        return null;
      }
    }

    clearSavedGame() {
      try { localStorage.removeItem(this.saveKey()); } catch (e) {}
    }

    saveGame() {
      if (!this.levelsReady || this.gameOver || this.restoring) return;
      const cardOpen = !!(this.cardModal && !this.cardModal.hidden) || this.cardChoices.length > 0;
      if (this.score <= 0 && this.fruits.length === 0 && this.drops === 0 && !cardOpen) return;
      const data = this.serializeSavedGame();
      if (!data) return;
      try {
        localStorage.setItem(this.saveKey(), JSON.stringify(data));
        this.savedAt = new Date();
        this.updateSaveStatus(true);
      } catch (e) {}
    }

    loadSavedImages(levels) {
      return Promise.all(levels.map((item) => {
        const file = item && item.file;
        return file ? LevelPicker.loadGameImage(file) : Promise.resolve(null);
      }));
    }

    open() {
      const desired = window.__mergeDesiredMode;
      window.__mergeDesiredMode = null;
      if ((desired === 'classic' || desired === 'rogue') && desired !== this.mode) {
        if (!this.gameOver) this.saveGame();
        this.mode = desired;
        try { localStorage.setItem(MERGE_MODE_KEY, desired); } catch (e) {}
        this.highScore = this.readBestScore(desired);
        this.applyModeUi();
        const saved = this.readSavedGame();
        if (saved && (saved.mode || 'classic') === desired) this.resumeFromSave(saved);
        else this.init(true);
        this.showToast(desired === 'rogue' ? '已进入肉鸽模式' : '已进入经典模式');
        return;
      }
      const saved = this.readSavedGame();
      if (saved) this.resumeFromSave(saved);
      else this.init(true);
    }

    resumeFromSave(data) {
      const token = ++this.pickToken;
      this.restoring = true;
      this.levelsReady = false;
      this.updateEnergy();
      if (this.loadingEl) this.loadingEl.hidden = false;
      this.loadSavedImages(data.levels).then((images) => {
        if (token !== this.pickToken) return;
        images.forEach((img, i) => {
          const item = data.levels[i] || {};
          const t = this.emoteTypes[i];
          t.file = item.file || '';
          t.name = item.name || (item.file ? item.file.replace(/\.[^.]+$/, '') : `Lv.${i + 1}`);
          t.img = img;
        });
        const maxType = clamp(parseInt(data.maxType, 10) || 0, 0, this.emoteTypes.length - 1);
        this.score = Math.max(0, parseInt(data.score, 10) || 0);
        this.merges = Math.max(0, parseInt(data.merges, 10) || 0);
        this.maxType = maxType;
        this.drops = Math.max(0, parseInt(data.drops, 10) || 0);
        this.energy = clamp(parseInt(data.energy, 10) || 0, 0, this.MAX_ENERGY);
        const queued = parseInt(data.queued, 10);
        this.queued = (queued >= 0 && queued < this.emoteTypes.length) ? queued : 0;
        const rogue = this.isRogue();
        const savedRogue = rogue && data.rogue && typeof data.rogue === 'object' ? data.rogue : {};
        const now = performance.now();
        this.rogueBase = 0;
        this.rogueDeck = [];
        this.rogueShields = 0;
        this.rogueFreeSkillRolls = 0;
        this.rogueLegendarySeen = 0;
        this.cardProgress = 0;
        this.rogueContract = null;
        this.leapReadyAt = 0;
        this.aegisReadyAt = 0;
        this.rogueActives = {};
        this.rogueShrink = { allPct: 0, tierPct: {} };
        this.pendingShrinkCard = null;
        this.roguePhoenixUsed = 0;
        this.rogueTarget = null;
        this.runTimeMs = 0;
        this.capTimeMs = 0;
        this.topTierMerges = 0;
        this.resetEndRunButton();
        this.cardChoices = [];
        let pendingChoices = [];
        if (rogue) {
          this.rogueBase = clamp(Number(savedRogue.base) || 0, 0, ROGUE_MAX_SCORE);
          this.rogueDeck = Array.isArray(savedRogue.deck) ? savedRogue.deck.filter(id => ROGUE_CARD_BY_ID[id]) : [];
          this.rogueShields = Math.max(0, Math.trunc(Number(savedRogue.shields) || 0));
          this.rogueFreeSkillRolls = Math.max(0, Math.trunc(Number(savedRogue.freeSkillRolls) || 0));
          this.rogueLegendarySeen = Math.max(0, Math.trunc(Number(savedRogue.legendarySeen) || 0));
          this.cardProgress = Math.max(0, Math.trunc(Number(savedRogue.cardProgress) || 0));
          this.leapReadyAt = now + Math.max(0, Number(savedRogue.leapCooldownMs) || 0);
          this.aegisReadyAt = now + Math.max(0, Number(savedRogue.aegisCooldownMs) || 0);
          const savedShrink = savedRogue.shrink && typeof savedRogue.shrink === 'object' ? savedRogue.shrink : {};
          const tierPct = {};
          if (savedShrink.tierPct && typeof savedShrink.tierPct === 'object') {
            for (const [k, v] of Object.entries(savedShrink.tierPct)) {
              const idx = Math.trunc(Number(k));
              const pct = clamp(Number(v) || 0, 0, 200);
              if (idx >= 0 && idx < this.emoteTypes.length && pct > 0) tierPct[String(idx)] = pct;
            }
          }
          this.rogueShrink = { allPct: clamp(Number(savedShrink.allPct) || 0, 0, 200), tierPct };
          this.roguePhoenixUsed = Math.max(0, Math.trunc(Number(savedRogue.phoenixUsed) || 0));
          this.runTimeMs = Math.max(0, Number(savedRogue.elapsedMs) || 0);
          this.capTimeMs = Math.max(0, Number(savedRogue.capTimeMs) || 0);
          this.topTierMerges = Math.max(0, Math.trunc(Number(savedRogue.topTierMerges) || 0));
          const savedActives = savedRogue.actives && typeof savedRogue.actives === 'object' ? savedRogue.actives : {};
          for (const [id, rec] of Object.entries(savedActives)) {
            const def = ROGUE_SKILL_DEFS[id];
            if (!def || def.type !== 'active' || !rec) continue;
            const liveRec = this.ensureRogueActive(id, rec.lv);
            if (liveRec) liveRec.capBonus = Math.max(0, Math.trunc(Number(rec.capBonus) || 0));
            this.addRogueActiveCharges(id, rec.lv, Number(rec.charges) || 0);
          }
          if (savedRogue.contract && typeof savedRogue.contract === 'object') {
            const c = savedRogue.contract;
            this.rogueContract = {
              active: true,
              remainingMs: Math.max(0, Number(c.remainingMs) || 0),
              progress: Math.max(0, Math.trunc(Number(c.progress) || 0)),
              need: Math.max(1, Math.trunc(Number(c.need) || ROGUE_CONTRACT_NEED)),
              penalty: Math.max(0, Math.trunc(Number(c.penalty) || ROGUE_CONTRACT_PENALTY)),
            };
          }
          if (Array.isArray(savedRogue.pendingCards)) {
            pendingChoices = savedRogue.pendingCards.map(id => ROGUE_CARD_BY_ID[id]).filter(Boolean);
          }
        }
        const nfType = clamp(Math.trunc(Number(data.nextFruit.type)) || 0, 0, this.emoteTypes.length - 1);
        const nt = this.emoteTypes[nfType];
        const nfRadius = this.effectiveRadius(nfType);
        const savedX = Number(data.nextFruit.x);
        const nextX = Number.isFinite(savedX) ? clamp(savedX, nfRadius, this.containerWidth - nfRadius) : this.containerWidth / 2;
        this.nextFruitX = nextX;
        this.nextFruit = {
          type: nfType, x: nextX, y: 54, vx: 0, vy: 0, radius: nfRadius, color: nt.color, pop: 0,
          skills: rogue ? rogueSanitizeSkills(data.nextFruit.skills, this.rogueSkillSlots()) : [],
        };
        const savedNow = performance.now();
        this.fruits = data.fruits.map((f) => {
          if (!f || !Number.isFinite(Number(f.type))) return null;
          const ti = Math.trunc(Number(f.type));
          if (ti < 0 || ti >= this.emoteTypes.length) return null;
          const tt = this.emoteTypes[ti];
          const scale = rogue ? clamp(Number(f.scale) || 1, 0.2, 1) : 1;
          const fr = Math.max(6, this.effectiveRadius(ti) * scale);
          let x = Number(f.x);
          let y = Number(f.y);
          if (!Number.isFinite(x)) x = this.containerWidth / 2;
          if (!Number.isFinite(y)) y = this.containerHeight / 2;
          x = clamp(x, fr, this.containerWidth - fr);
          y = clamp(y, fr, this.containerHeight - fr);
          return {
            type: ti,
            x,
            y,
            vx: clamp(Number(f.vx) || 0, -this.maxSpeedX, this.maxSpeedX),
            vy: clamp(Number(f.vy) || 0, -this.maxSpeedY, this.maxSpeedY),
            radius: fr,
            color: tt.color,
            scale,
            pop: 0,
            bornAt: savedNow - 2000,
            skills: rogue ? rogueSanitizeSkills(f.skills, this.rogueSkillSlots()) : [],
          };
        }).filter(Boolean);
        if (rogue) {
          const seenBalls = [this.nextFruit, ...this.fruits];
          for (const ball of seenBalls) {
            for (const s of (ball && ball.skills) || []) {
              const def = s && ROGUE_SKILL_DEFS[s.id];
              if (def && def.type === 'active') this.ensureRogueActive(s.id, s.lv);
            }
          }
          this.recalcRogueScore();
        }
        this.gameOver = false;
        this.resultShown = false;
        this.newRecord = false;
        this.mergeEffects = [];
        this.isPaused = false;
        this.restoring = false;
        this.skillMode = null;
        this.swapFirst = null;
        this.pointer = null;
        this.lastDropTime = 0;
        this.danger = 0;
        this.shake = 0;
        this.acc = 0;
        this.saveAccum = 0;
        this.levelsReady = true;
        if (this.loadingEl) this.loadingEl.hidden = true;
        if (this.resultModal) this.resultModal.hidden = true;
        if (this.chooseModal) this.chooseModal.hidden = true;
        if (this.lbModal) this.lbModal.hidden = true;
        if (this.cardModal) this.cardModal.hidden = true;
        if (this.feedbackEl) { this.feedbackEl.hidden = true; this.feedbackEl.textContent = ''; }
        this.updateSkillBanner();
        this.updateEnergy();
        this.updateNextHud();
        this.applyModeUi();
        this.updateHud();
        this.renderAtlas();
        this.savedAt = new Date();
        this.updateSaveStatus(true);
        if (pendingChoices.length) this.openRogueCardModal(pendingChoices);
        this.showToast(this.score > 0 ? `已恢复上次进度（${this.score} 分）` : '已恢复上次进度');
        gameLogger.info('已恢复自动保存的进度');
      });
    }

    getBoardTopType() {
      let top = -1;
      for (const fruit of this.fruits) {
        if (fruit.toRemove) continue;
        if (fruit.type > top) top = fruit.type;
      }
      return top;
    }

    getScoreMultiplier(extraType) {
      if (this.isRogue()) return 1; // 肉鸽模式不享受经典“合成加成”
      let top = this.getBoardTopType();
      if (typeof extraType === 'number' && extraType > top) top = extraType;
      // 按当前场上拥有的最高阶豆沙计算：第 4 阶起 ×2，之后每高一阶再 ×2；删除高阶球会立刻降低倍率
      const steps = Math.max(0, top - 2);
      return Math.pow(2, steps);
    }

    updateHud() {
      if (this.endRunBtn) this.endRunBtn.disabled = !this.levelsReady || this.gameOver || this.resultShown;
      if (this.isRogue()) {
        this.recalcRogueScore();
        this.setNum(this.scoreEl, this.score);
        this.setNum(this.bestEl, Math.max(this.highScore, this.score));
        if (this.mergesEl) this.setNum(this.mergesEl, this.merges);
        if (this.highestEl) this.highestEl.textContent = (this.emoteTypes[this.maxType] && this.emoteTypes[this.maxType].name) || '—';
        if (this.multiplierEl) this.multiplierEl.textContent = `×${this.rogueMultiplier().toFixed(2)}`;
        if (this.bonusOwnEl) {
          const interval = this.rogueCardInterval();
          const left = Math.max(0, interval - this.cardProgress);
          const text = `卡组 ${this.rogueDeck.length} 张 · 下一张还差 ${left} 次合成`;
          this.bonusOwnEl.textContent = text;
          this.bonusOwnEl.title = text;
        }
        if (this.bonusRateEl) this.bonusRateEl.textContent = `基础分 ${this.rogueBase.toLocaleString('zh-CN')}`;
        return;
      }
      this.setNum(this.scoreEl, this.score);
      this.setNum(this.bestEl, Math.max(this.highScore, this.score));
      if (this.mergesEl) this.setNum(this.mergesEl, this.merges);
      if (this.highestEl) this.highestEl.textContent = (this.emoteTypes[this.maxType] && this.emoteTypes[this.maxType].name) || '—';
      const top = this.getBoardTopType();
      const multiplier = this.getScoreMultiplier();
      if (this.multiplierEl) this.multiplierEl.textContent = `×${multiplier}`;
      if (this.bonusOwnEl) {
        if (top >= 0) {
          const t = this.emoteTypes[top];
          const text = `当前拥有：第 ${top + 1} 阶${t && t.name ? ' · ' + t.name : ''}`;
          this.bonusOwnEl.textContent = text;
          this.bonusOwnEl.title = text;
        } else {
          this.bonusOwnEl.textContent = '当前拥有：场上还没有豆沙';
          this.bonusOwnEl.removeAttribute('title');
        }
      }
      if (this.bonusRateEl) this.bonusRateEl.textContent = `获得 ×${multiplier} 分数倍率`;
    }

    updateEnergy() {
      if (this.isRogue()) {
        this.updateSkillBanner();
        return;
      }
      const full = clamp(this.energy, 0, this.MAX_ENERGY);
      if (this.energyTextEl) this.energyTextEl.textContent = `${full} / ${this.MAX_ENERGY} 费`;
      this.energySegs.forEach((seg, i) => {
        seg.classList.toggle('on', i < full);
        seg.classList.toggle('full', i < full && full >= this.MAX_ENERGY);
      });
      if (this.energySubEl) {
        const remain = this.ENERGY_PER - (this.drops % this.ENERGY_PER);
        this.energySubEl.textContent = this.energy >= this.MAX_ENERGY
          ? '能量已满，随便用！'
          : `再投 ${remain} 只 +1 费`;
      }
      const chooseOpen = this.chooseModal && !this.chooseModal.hidden;
      this.skillBtns.forEach(btn => {
        const cost = parseInt(btn.dataset.cost || '0', 10);
        const skill = btn.dataset.skill;
        const active = (skill === 'choose' && chooseOpen) || this.skillMode === skill;
        btn.disabled = this.gameOver || !this.levelsReady || this.energy < cost;
        btn.classList.toggle('ready', !btn.disabled && !active);
        btn.classList.toggle('active', active);
      });
    }

    updateSkillBanner() {
      if (!this.skillBanner) return;
      if (this.rogueTarget) {
        this.skillBanner.hidden = false;
        const def = ROGUE_SKILL_DEFS[this.rogueTarget.id];
        let text = '';
        if (this.rogueTarget.id === 'swap') {
          text = this.rogueTarget.first
            ? '再点击另一只豆沙完成交换（消耗 1 次使用次数）'
            : '点击第一只豆沙进行交换（消耗 1 次使用次数）';
        } else if (this.rogueTarget.id === 'shrinkTierNow') {
          text = '点击某阶级的一只豆沙，缩小当前场上该阶级全部豆沙（消耗 1 次使用次数）';
        } else if (this.rogueTarget.id === 'eternalShrink') {
          text = '点击某阶级的一只豆沙，使该阶级豆沙永久缩小（消耗 1 次使用次数）';
        } else {
          text = `点击一只豆沙释放「${def ? def.name : '技能'}」（消耗 1 次使用次数）`;
        }
        if (this.skillBannerText) this.skillBannerText.textContent = text;
        return;
      }
      if (this.isRogue() || !this.skillMode) {
        this.skillBanner.hidden = true;
        return;
      }
      this.skillBanner.hidden = false;
      let text = '';
      if (this.skillMode === 'remove') text = '点击一只豆沙没收它（消耗 4 费）';
      else if (this.skillMode === 'swap') {
        text = this.swapFirst ? '再点击另一只豆沙互换位置（消耗 2 费）' : '点击第一只豆沙（消耗 2 费）';
      }
      if (this.skillBannerText) this.skillBannerText.textContent = text;
    }

    createNextFruit() {
      // 正在手上的是 nextFruit；HUD 里预告的是再下一个（queued）
      if (this.queued === undefined) this.queued = Math.floor(Math.random() * 3);
      const fruitIndex = this.queued;
      this.queued = Math.floor(Math.random() * 3);
      this.updateNextHud();
      const type = this.emoteTypes[fruitIndex];
      const radius = this.effectiveRadius(fruitIndex);
      this.nextFruitX = clamp(this.nextFruitX, radius, this.containerWidth - radius);
      this.nextFruit = {
        type: fruitIndex,
        x: this.nextFruitX,
        y: 54,
        vx: 0,
        vy: 0,
        radius,
        color: type.color,
        pop: 0,
      };
    }

    updateNextHud() {
      if (!this.nextEl || this.queued === undefined) return;
      const t = this.emoteTypes[this.queued];
      if (t.img && t.img.src) {
        if (this.nextEl.getAttribute('src') !== t.img.src) this.nextEl.src = t.img.src;
        this.nextEl.style.visibility = 'visible';
      } else {
        this.nextEl.removeAttribute('src');
        this.nextEl.style.visibility = 'hidden';
      }
      if (this.nextNameEl) this.nextNameEl.textContent = t.name || '—';
    }

    renderAtlas() {
      if (!this.atlasEl) return;
      this.atlasEl.innerHTML = '';
      this.emoteTypes.forEach((t, i) => {
        const node = document.createElement('div');
        node.className = 'merge-atlas-node';
        if (i <= this.maxType) node.classList.add('unlocked');
        if (i === this.maxType) node.classList.add('current');
        node.title = `${i + 1} 阶 · ${t.name || '—'}`;
        const thumb = document.createElement('span');
        thumb.className = 'merge-atlas-thumb';
        if (t.img && t.img.src) {
          const im = document.createElement('img');
          im.src = t.img.src;
          im.alt = t.name || '';
          im.draggable = false;
          thumb.appendChild(im);
        } else {
          thumb.textContent = String(i + 1);
        }
        const name = document.createElement('span');
        name.className = 'merge-atlas-name';
        name.textContent = t.name || '—';
        node.append(thumb, name);
        this.atlasEl.appendChild(node);
      });
      if (this.atlasCountEl) this.atlasCountEl.textContent = `${this.maxType + 1} / ${this.emoteTypes.length} 阶`;
    }

    renderRoguePanel() {
      if (!this.rogueCardEl) return;
      if (!this.isRogue()) { this.hideRogueTooltip(); return; }
      this.hideRogueTooltip();
      if (this.rogueShieldsEl) this.rogueShieldsEl.textContent = `🛡 ${this.rogueShields}`;
      if (this.rogueStatsEl) {
        const interval = this.rogueCardInterval();
        const left = Math.max(0, interval - this.cardProgress);
        this.rogueStatsEl.textContent = `卡牌进度 ${Math.min(this.cardProgress, interval)}/${interval}（还差 ${left} 次合成） · 技能槽 ${this.rogueSkillSlots()} · 基础分 ${this.rogueBase.toLocaleString('zh-CN')}`;
      }
      this.renderRogueActives();
      this.renderRogueBonuses();
      if (this.rogueDeckEl) {
        const summary = this.deckSummary(0);
        this.rogueDeckEl.textContent = `卡组（${this.rogueDeck.length}）：${summary || '尚未选牌'}`;
        this.rogueDeckEl.title = summary || `每 ${this.rogueCardInterval()} 次合成触发三选一卡牌`;
      }
      this.updateRogueContractHud();
    }

    renderRogueBonuses() {
      const el = this.rogueBonusListEl;
      if (!el) return;
      el.innerHTML = '';
      const sum = {
        multBp: 0, intervalDelta: 0, skillSlots: 0,
        upgradePct: 0, skillChancePct: 0, flatEvery: 0, topPairBonus: 0, shield: 0,
        chanceCards: 0, skillCarryBonus: 0, overlapFlat: 0, extraSkillRollPct: 0,
        mergeProgress: 0, leapCount: 0, phoenixCount: 0,
        shrunkBallBonus: 0, shrunkMergeDouble: 0,
        comboEvery10: 0, offerExtra: 0, mergesMilestoneFlat: 0,
      };
      const instantCounts = new Map();
      for (const [id, count] of this.rogueDeckCounts()) {
        const card = ROGUE_CARD_BY_ID[id];
        const eff = card && card.effect;
        if (!eff) continue;
        const flatScale = isRogueFlatUpgradeCard(card) ? Math.pow(2, Math.max(0, count - 1)) : count;
        if (eff.multBp) sum.multBp += eff.multBp * count;
        if (eff.intervalDelta) sum.intervalDelta += eff.intervalDelta * count;
        if (eff.skillSlots) sum.skillSlots += eff.skillSlots * count;
        if (eff.upgradePct) sum.upgradePct += eff.upgradePct * count;
        if (eff.skillChancePct) sum.skillChancePct += eff.skillChancePct * count;
        if (eff.flatEvery) sum.flatEvery += eff.flatEvery * flatScale;
        if (eff.topPairBonus) sum.topPairBonus += eff.topPairBonus * flatScale;
        if (eff.shield) sum.shield += eff.shield * count;
        if (eff.chanceFlat) sum.chanceCards += count;
        if (eff.skillCarryBonus) sum.skillCarryBonus += eff.skillCarryBonus * flatScale;
        if (eff.overlapFlat) sum.overlapFlat += eff.overlapFlat * flatScale;
        if (eff.extraSkillRollPct) sum.extraSkillRollPct += eff.extraSkillRollPct * count;
        if (eff.mergeProgress) sum.mergeProgress += eff.mergeProgress * count;
        if (eff.leap) sum.leapCount += count;
        if (eff.phoenix) sum.phoenixCount += count;
        if (eff.shrunkBallBonus) sum.shrunkBallBonus += eff.shrunkBallBonus * flatScale;
        if (eff.shrunkMergeDouble) sum.shrunkMergeDouble += count;
        if (eff.everyMergesCardProgress) sum.comboEvery10 += eff.everyMergesCardProgress * count;
        if (eff.cardOfferExtra) sum.offerExtra += eff.cardOfferExtra * count;
        if (eff.mergesMilestoneFlat) sum.mergesMilestoneFlat += eff.mergesMilestoneFlat * flatScale;
        if (eff.instant) instantCounts.set(id, count);
      }
      const items = [];
      const add = (text, title, tone = '') => items.push({ text, title, tone });
      if (sum.multBp > 0) {
        add(`倍率 +${Math.round(sum.multBp / 100)}%`, `当前卡牌倍率 ×${this.rogueMultiplier().toFixed(2)}（无上限叠加）`, 'gold');
      }
      const growth = this.rogueGrowthMultiplier();
      if (growth > 1) add(`阶位成长 ×${growth}`, `当前最高解锁第 ${this.maxType + 1} 阶：所有基础分获取 ×${growth}（每高 1 阶 +800%，1 阶 ×1，12 阶 ×89）`, 'gold');
      if (sum.intervalDelta > 0) {
        const interval = this.rogueCardInterval();
        add(`间隔 -${ROGUE_CARD_INTERVAL_BASE - interval}（每 ${interval} 次）`, `每 ${interval} 次合成触发三选一；基础 25 次，最低 10 次`, 'blue');
      }
      const slots = this.rogueSkillSlots();
      if (slots > ROGUE_SKILL_SLOTS_BASE) add(`技能槽 +${slots - ROGUE_SKILL_SLOTS_BASE}（${slots}）`, `每球可携带技能槽 ${slots}（无上限叠加）`, 'blue');
      for (const [id, rec] of Object.entries(this.rogueActives || {})) {
        const def = ROGUE_SKILL_DEFS[id];
        if (!def || def.type !== 'active' || !rec) continue;
        const capBonus = Math.max(0, Math.trunc(Number(rec.capBonus) || 0));
        if (capBonus > 0) add(`${def.name} 次数上限 +${capBonus}（${this.rogueActiveChargeCap(id)}）`, `卡牌随机强化了「${def.name}」的使用次数上限 +${capBonus}`, 'pink');
      }
      if (sum.upgradePct > 0) add(`重复升级 +${sum.upgradePct}%`, `合成双方携带相同技能时，额外升级概率 +${sum.upgradePct}%`, 'pink');
      if (sum.skillChancePct > 0) {
        const percent = (tier) => Math.round(this.rogueSkillChance(tier) * 100);
        add(`技能觉醒 +${sum.skillChancePct}%`, `6 阶及以上觉醒概率加算 +${sum.skillChancePct}%（可无限叠加）\n当前：6阶 ${percent(6)}% / 7阶 ${percent(7)}% / 8阶 ${percent(8)}% / 9阶+ ${percent(9)}%`, 'violet');
      }
      const instantBp = this.rogueInstantScoreBonusBp();
      if (instantBp > 0) add(`即时得分 +${Math.round(instantBp / 100)}%`, `立即得分卡获得的分数 +${Math.round(instantBp / 100)}%（可无限叠加）；直接得分流派加成`, 'gold');
      const skillBp = this.rogueSkillScoreBonusBp();
      if (skillBp > 0) add(`技能得分 +${Math.round(skillBp / 100)}%`, `所有主动技能直接获得的分数 +${Math.round(skillBp / 100)}%（仅传说卡「技能大师」提供，可无限叠加）；技能得分流派核心`, 'pink');
      if (sum.flatEvery > 0) add(`每次合成 +${sum.flatEvery} 分`, `每次合成额外 +${sum.flatEvery} 基础分`, 'gold');
      if (sum.topPairBonus > 0) add(`双沙合璧 +${sum.topPairBonus} 分`, `双沙合璧时额外 +${sum.topPairBonus} 基础分`, 'gold');
      if (sum.chanceCards > 0) add(`概率加分 ×${sum.chanceCards}`, `每次合成按概率额外加分（幸运竹签 / 双份豆沙，可叠加）`, 'gold');
      if (sum.skillCarryBonus > 0) add(`带技能球 +${sum.skillCarryBonus} 分`, `合成出的新球携带主动技能时额外 +${sum.skillCarryBonus} 基础分`, 'pink');
      if (sum.overlapFlat > 0) add(`共鸣 +${sum.overlapFlat}/重复技能`, `双方拥有相同主动技能时，每个重复技能额外 +${sum.overlapFlat} 基础分`, 'pink');
      if (sum.extraSkillRollPct > 0) add(`额外觉醒 +${Math.min(100, sum.extraSkillRollPct)}%`, `每次合成 ${Math.min(100, sum.extraSkillRollPct)}% 概率额外获得 1 次技能抽取`, 'violet');
      if (sum.mergeProgress > 0) add(`卡牌进度 +${sum.mergeProgress}/次合成`, `每次合成额外推进 ${sum.mergeProgress} 次卡牌进度`, 'blue');
      if (sum.comboEvery10 > 0) add(`每10次合成 进度 +${sum.comboEvery10}`, `每完成 10 次合成，卡牌进度额外 +${sum.comboEvery10}（可叠加）`, 'blue');
      if (sum.offerExtra > 0) add(`卡牌 ${3 + sum.offerExtra} 选一`, `卡牌选择额外多 ${sum.offerExtra} 个选项（可叠加）`, 'violet');
      if (sum.mergesMilestoneFlat > 0) {
        const layers = Math.floor((Number(this.merges) || 0) / 100);
        add(`千锤百炼 +${sum.mergesMilestoneFlat * layers}/次`, `本局每完成 100 次合成，每次合成额外 +${sum.mergesMilestoneFlat} 基础分；当前 ${layers} 层（${layers * 100} 次合成）`, 'gold');
      }
      if (sum.leapCount > 0) add(`跃迁契约 ×${sum.leapCount}`, `同阶合成且 10 秒冷却就绪时新球直接升 2 阶`, 'pink');
      if (sum.phoenixCount > 0) add(`涅槃 ×${sum.phoenixCount}（剩余 ${Math.max(0, sum.phoenixCount - (this.roguePhoenixUsed || 0))} 次）`, `即将溢出时清空最上方 3 只球免除失败（每张 1 次）`, 'gold');
      if (sum.shield > 0) add(`护盾卡 +${sum.shield}（当前 ${this.rogueShields}）`, `当前防溢出护盾 ${this.rogueShields} 层（可无限叠加）`, 'blue');
      const shrink = this.rogueShrink || {};
      if ((Number(shrink.allPct) || 0) > 0) add(`全体缩小 -${Math.round(Number(shrink.allPct))}%`, `所有豆沙体型缩小 ${Math.round(Number(shrink.allPct))}%，最低保留 40%`, 'green');
      for (const [key, pct] of Object.entries(shrink.tierPct || {})) {
        const p = Math.round(Number(pct) || 0);
        if (p <= 0) continue;
        const idx = Number(key);
        add(`${idx + 1}阶缩小 -${p}%`, `第 ${idx + 1} 阶豆沙体型缩小 ${p}%（可叠加，最低保留 40%）`, 'green');
      }
      const aliveNow = (this.fruits || []).filter(f => f && !f.toRemove);
      const shrunkNow = aliveNow.filter(f => this.fruitIsShrunk(f)).length;
      const miniNow = aliveNow.filter(f => this.fruitIsMini(f)).length;
      if (sum.shrunkBallBonus > 0) add(`缩小联动 +${sum.shrunkBallBonus}/球（当前 ${shrunkNow} 球）`, `每有 1 只被缩小的豆沙（含迷你球），每次合成额外 +${sum.shrunkBallBonus} 基础分；按合成前场上数量，当前合计 +${sum.shrunkBallBonus * shrunkNow}`, 'green');
      if (sum.shrunkMergeDouble > 0) add(`缩小球合成 ×2`, `被缩小的豆沙参与合成时，本次合成基础分 ×2（含卡牌合成加分）`, 'pink');
      if (miniNow > 0) add(`迷你球 ×${miniNow}`, `缩小到极限体型的迷你球更轻更滑，会朝同阶豆沙滚动钻入缝隙`, 'gold');
      if ((Number(this.rogueFreeSkillRolls) || 0) > 0) add(`免费觉醒 ×${this.rogueFreeSkillRolls}`, `接下来 ${this.rogueFreeSkillRolls} 次合成额外获得 1 次技能抽取`, 'violet');
      for (const [id, count] of instantCounts) {
        const card = ROGUE_CARD_BY_ID[id];
        if (!card) continue;
        const next = this.rogueInstantCardGain(card, count);
        add(`${card.name} Lv.${count}（下次 +${next.toLocaleString('zh-CN')}）`, `重复选择升级：第 1 次 +${card.effect.instant.toLocaleString('zh-CN')}，之后每级 ×1.5；已持有 Lv.${count}，并受即时得分加成影响`, 'gold');
      }
      if (!items.length) {
        if (this.rogueBonusCountEl) this.rogueBonusCountEl.textContent = '0 项';
        const empty = document.createElement('div');
        empty.className = 'merge-rogue-empty';
        empty.textContent = '选牌获得的加成会实时汇总在这里，越叠越强！';
        el.appendChild(empty);
        return;
      }
      if (this.rogueBonusCountEl) this.rogueBonusCountEl.textContent = `${items.length} 项`;
      for (const item of items) {
        const chip = document.createElement('div');
        chip.className = `merge-rogue-bonus-chip${item.tone ? ` tone-${item.tone}` : ''}`;
        chip.textContent = item.text;
        chip.title = item.title || item.text;
        el.appendChild(chip);
      }
    }

    bindRogueTooltip(anchor, buildContent, opts = {}) {
      if (!anchor || typeof buildContent !== 'function') return;
      const show = () => {
        const data = buildContent();
        if (data) this.showRogueTooltip(anchor, data);
      };
      const hide = () => { if (this.rogueTooltipAnchor === anchor) this.hideRogueTooltip(); };
      anchor.addEventListener('mouseenter', show);
      anchor.addEventListener('mouseleave', hide);
      anchor.addEventListener('focus', show);
      anchor.addEventListener('blur', hide);
      if (opts.clickToggle) {
        anchor.addEventListener('click', (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          if (this.rogueTooltipAnchor === anchor && this.rogueTooltipEl && !this.rogueTooltipEl.hidden) this.hideRogueTooltip();
          else show();
        });
      }
    }

    showRogueTooltip(anchor, data) {
      const tip = this.rogueTooltipEl;
      if (!tip || !anchor || !data) return;
      tip.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'merge-rogue-tooltip-head';
      const icon = document.createElement('span');
      icon.className = `merge-rogue-tooltip-icon rarity-${data.rarity || 'normal'}`;
      icon.textContent = data.char || '✨';
      const titleWrap = document.createElement('div');
      titleWrap.className = 'merge-rogue-tooltip-title-wrap';
      const title = document.createElement('div');
      title.className = 'merge-rogue-tooltip-title';
      title.textContent = data.title || '';
      const badge = document.createElement('div');
      badge.className = 'merge-rogue-tooltip-badge';
      badge.textContent = data.badge || '';
      titleWrap.append(title, badge);
      head.append(icon, titleWrap);
      tip.appendChild(head);
      for (const line of data.lines || []) {
        const row = document.createElement('div');
        row.className = 'merge-rogue-tooltip-line';
        row.textContent = line;
        tip.appendChild(row);
      }
      if (data.now) {
        const now = document.createElement('div');
        now.className = 'merge-rogue-tooltip-now';
        now.textContent = `当前效果：${data.now}`;
        tip.appendChild(now);
      }
      tip.hidden = false;
      this.rogueTooltipAnchor = anchor;
      this.positionRogueTooltip(anchor);
    }

    positionRogueTooltip(anchor) {
      const tip = this.rogueTooltipEl;
      if (!tip || !anchor) return;
      const rect = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: 0, top: 0, right: 0, width: 0, height: 0 };
      const tr = tip.getBoundingClientRect ? tip.getBoundingClientRect() : { width: 260, height: 120 };
      const vw = Number(window.innerWidth) || 1280;
      const vh = Number(window.innerHeight) || 800;
      const w = Number(tr.width) || 260;
      const h = Number(tr.height) || 120;
      const gap = 10;
      let left = rect.right + gap;
      if (left + w > vw - 8) left = rect.left - w - gap;
      if (left < 8) left = clamp(rect.left, 8, Math.max(8, vw - w - 8));
      let top = rect.top + ((rect.height || 0) - h) / 2;
      top = clamp(top, 8, Math.max(8, vh - h - 8));
      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.round(top)}px`;
    }

    hideRogueTooltip() {
      this.rogueTooltipAnchor = null;
      if (this.rogueTooltipEl && !this.rogueTooltipEl.hidden) this.rogueTooltipEl.hidden = true;
    }

    renderRogueActives() {
      const el = this.rogueActiveListEl;
      if (!el) return;
      el.innerHTML = '';
      const order = { legend: 0, epic: 1, rare: 2, normal: 3 };
      const records = Object.entries(this.rogueActives || {})
        .map(([id, rec]) => ({ def: ROGUE_SKILL_DEFS[id], rec }))
        .filter(item => item.def && item.def.type === 'active' && item.rec);
      if (!records.length) {
        const empty = document.createElement('div');
        empty.className = 'merge-rogue-empty';
        empty.textContent = '尚未学会主动技能：6 阶起合成有概率觉醒主动技能（首只掉落球也会带 1 个普通主动技能），在左侧手动释放并消耗使用次数；鼠标悬停可查看效果。传说永久类技能需最高合成达到 10 阶后才可解锁。';
        el.appendChild(empty);
        return;
      }
      records.sort((a, b) => (order[a.def.rarity] - order[b.def.rarity]) || (String(a.def.name).localeCompare(String(b.def.name))));
      const blocked = this.gameOver || this.isPaused || !this.levelsReady;
      for (const { def, rec } of records) {
        const rarity = ROGUE_RARITY_META[def.rarity] || ROGUE_RARITY_META.normal;
        const cap = this.rogueActiveChargeCap(def.id);
        const charges = clamp(Math.trunc(Number(rec.charges) || 0), 0, cap);
        const lv = clamp(Math.trunc(Number(rec.lv) || 1), 1, def.maxLv);
        const targeting = !!(this.rogueTarget && this.rogueTarget.id === def.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `merge-rogue-active-btn rarity-${def.rarity}${charges <= 0 ? ' empty' : ''}${targeting ? ' targeting' : ''}`;
        btn.dataset.active = def.id;
        btn.disabled = blocked || charges <= 0;
        btn.setAttribute('aria-pressed', String(targeting));
        btn.setAttribute('aria-label', `${def.name} 主动技能 Lv.${lv}，${rarity.label}，剩余 ${charges}/${cap} 次。当前效果：${this.rogueSkillEffectText(def.id, lv)}`);
        const icon = document.createElement('span');
        icon.className = 'merge-rogue-active-icon';
        icon.textContent = def.char;
        const main = document.createElement('span');
        main.className = 'merge-rogue-active-main';
        const head = document.createElement('span');
        head.className = 'merge-rogue-active-head';
        const name = document.createElement('span');
        name.className = 'merge-rogue-active-name';
        name.textContent = `${def.name} Lv.${lv}`;
        const tag = document.createElement('span');
        tag.className = 'merge-rogue-active-tag';
        tag.textContent = rarity.label;
        head.append(name, tag);
        const desc = document.createElement('span');
        desc.className = 'merge-rogue-active-desc';
        desc.textContent = def.desc;
        main.append(head, desc);
        const badge = document.createElement('span');
        badge.className = 'merge-rogue-active-charges';
        badge.textContent = `×${charges}`;
        btn.append(icon, main, badge);
        btn.addEventListener('click', () => this.useRogueActive(def.id));
        this.bindRogueTooltip(btn, () => ({
          title: `${def.name} Lv.${lv}`,
          badge: `${rarity.label} · 主动 · 剩余 ${charges}/${cap}`,
          char: def.char,
          rarity: def.rarity,
          lines: [`释放：${def.trigger}`, `效果：${def.desc}`],
          now: this.rogueSkillEffectText(def.id, lv),
        }));
        el.appendChild(btn);
      }
    }

    updateRogueContractHud() {
      if (!this.rogueContractEl) return;
      const c = this.rogueContract && this.rogueContract.active && this.isRogue() ? this.rogueContract : null;
      let text = '';
      let urgent = false;
      if (c) {
        const remainMs = Math.max(0, Number(c.remainingMs) || 0);
        const left = Math.max(0, c.need - c.progress);
        text = `跃迁契约：${(remainMs / 1000).toFixed(1)}s 内再合成 ${left} 次，否则 -${c.penalty} 基础分`;
        urgent = left > 0 && remainMs <= 3500;
      }
      const key = text + '|' + (urgent ? '1' : '0');
      if (key === this.lastContractHud) return;
      this.lastContractHud = key;
      this.rogueContractEl.hidden = !text;
      this.rogueContractEl.textContent = text;
      this.rogueContractEl.classList.toggle('urgent', urgent);
    }

    tickRogueContract(dt) {
      const c = this.rogueContract;
      if (!c || !c.active || !this.isRogue()) return;
      c.remainingMs = Math.max(0, (Number(c.remainingMs) || 0) - (Number(dt) || 0));
      if (c.remainingMs <= 0) {
        if (c.progress < c.need) {
          this.addRogueBase(-c.penalty);
          this.playSound('cancel');
          this.showToast(`跃迁契约违约：-${c.penalty} 基础分！`);
          this.updateHud();
        }
        c.progress = 0;
        c.remainingMs = ROGUE_CONTRACT_MS;
        this.lastContractHud = '';
        this.renderRoguePanel();
      }
      this.updateRogueContractHud();
    }

    makeSkill(id, lv = 1) {
      const def = ROGUE_SKILL_DEFS[id];
      if (!def) return null;
      return { id, lv: clamp(Math.trunc(Number(lv) || 1), 1, def.maxLv) };
    }

    grantSkillToSet(skills, id, lv = 1) {
      const def = ROGUE_SKILL_DEFS[id];
      if (!def || !Array.isArray(skills)) return null;
      const res = (() => {
        const found = skills.find(s => s && s.id === id);
        if (found) {
          const before = found.lv;
          found.lv = Math.min(def.maxLv, Math.max(1, found.lv) + 1);
          return { id, lv: found.lv, added: false, upgraded: found.lv !== before };
        }
        if (skills.length < this.rogueSkillSlots()) {
          const skill = { id, lv: clamp(Math.trunc(Number(lv) || 1), 1, def.maxLv) };
          skills.push(skill);
          return { id, lv: skill.lv, added: true, upgraded: false };
        }
        const target = skills.slice().sort((a, b) => {
          const da = ROGUE_SKILL_DEFS[a.id], db = ROGUE_SKILL_DEFS[b.id];
          const roomA = da ? da.maxLv - a.lv : 0, roomB = db ? db.maxLv - b.lv : 0;
          return roomB - roomA;
        })[0];
        if (!target) return null;
        const td = ROGUE_SKILL_DEFS[target.id];
        const before = target.lv;
        target.lv = Math.min(td ? td.maxLv : 1, target.lv + 1);
        return { id: target.id, lv: target.lv, added: false, upgraded: target.lv !== before };
      })();
      if (!res) return null;
      if (def.type === 'active' && res.id === id) {
        // 新学会主动技能：立刻获得 2 次使用次数；重复觉醒则补充 1 次
        this.addRogueActiveCharges(id, res.lv, res.added ? ROGUE_ACTIVE_LEARN_CHARGES : ROGUE_ACTIVE_MERGE_CHARGES);
      }
      return res;
    }

    pickRogueSkillDef(tier) {
      const weights = rogueSkillRarityWeights(tier);
      const unlockTier = Math.max(0, this.maxType + 1);
      const eligible = (def) => !!(def && def.type === 'active' && (!def.minTier || unlockTier >= def.minTier));
      const eligibleWeights = {};
      for (const [rarity, weight] of Object.entries(weights)) {
        const pool = (ROGUE_SKILL_BY_RARITY[rarity] || []).filter(eligible);
        if (pool.length) eligibleWeights[rarity] = weight;
      }
      const rarity = roguePickWeighted(eligibleWeights) || 'normal';
      const pool = (ROGUE_SKILL_BY_RARITY[rarity] || []).filter(eligible);
      const fallbackPool = pool.length ? pool : Object.values(ROGUE_SKILL_DEFS).filter(eligible);
      const picked = fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
      return picked || ROGUE_SKILL_DEFS.sprout;
    }

    rogueCardEligible(card) {
      if (!card) return false;
      if (card.minMaxTier && (this.maxType + 1) < card.minMaxTier) return false;
      return true;
    }

    inheritRogueSkills(fruitA, fruitB) {
      const map = new Map();
      const collect = (skills, side) => {
        for (const s of skills || []) {
          if (!s) continue;
          const def = ROGUE_SKILL_DEFS[s.id];
          if (!def) continue;
          const entry = map.get(s.id) || { id: s.id, levels: [], sides: new Set() };
          entry.levels.push(clamp(Math.trunc(Number(s.lv) || 1), 1, def.maxLv));
          entry.sides.add(side);
          map.set(s.id, entry);
        }
      };
      collect(fruitA && fruitA.skills, 'a');
      collect(fruitB && fruitB.skills, 'b');
      let overlap = 0;
      const extraChance = this.rogueUpgradeChance();
      const order = { legend: 0, epic: 1, rare: 2, normal: 3 };
      const skills = [];
      for (const entry of map.values()) {
        const def = ROGUE_SKILL_DEFS[entry.id];
        let lv = Math.max(...entry.levels);
        if (entry.sides.size >= 2) {
          overlap++;
          lv = Math.min(def.maxLv, lv + 1);
          if (extraChance > 0 && Math.random() < extraChance) lv = Math.min(def.maxLv, lv + 1);
        }
        skills.push({ id: entry.id, lv });
      }
      skills.sort((a, b) => {
        const da = ROGUE_SKILL_DEFS[a.id], db = ROGUE_SKILL_DEFS[b.id];
        return (order[da.rarity] - order[db.rarity]) || (b.lv - a.lv);
      });
      const slots = this.rogueSkillSlots();
      if (skills.length > slots) skills.length = slots;
      return { skills, overlap };
    }

    resolveRogueMergeType(fruitA, fruitB, now) {
      const maxIndex = this.emoteTypes.length - 1;
      const baseNewType = fruitA.type + 1;
      const hasLeap = this.rogueDeckEffectCount('leap') > 0;
      if (hasLeap && fruitA.type + 2 <= maxIndex && now >= (this.leapReadyAt || 0)) {
        const newType = fruitA.type + 2;
        this.leapReadyAt = now + ROGUE_LEAP_CD_MS;
        if (!this.rogueContract || !this.rogueContract.active) {
          this.rogueContract = {
            active: true,
            remainingMs: ROGUE_CONTRACT_MS,
            progress: 0,
            need: ROGUE_CONTRACT_NEED,
            penalty: ROGUE_CONTRACT_PENALTY,
          };
        }
        this.showToast(`跃迁契约触发：直接合成到 ${newType + 1} 阶！`);
        return { newType, leaped: true };
      }
      return { newType: baseNewType, leaped: false };
    }

    rollRogueMergeSkill(newType, skills) {
      const tier = newType + 1;
      const draws = [];
      if (this.rogueFreeSkillRolls > 0) {
        this.rogueFreeSkillRolls--;
        draws.push({ forced: true });
      }
      const chance = this.rogueSkillChance(tier);
      if (chance > 0 && Math.random() < chance) draws.push({ forced: false });
      const extraPct = this.rogueExtraSkillRollPct();
      if (extraPct > 0 && Math.random() * 100 < extraPct) draws.push({ forced: false, extra: true });
      const learned = [];
      for (const draw of draws) {
        const def = this.pickRogueSkillDef(tier);
        if (!def) continue;
        const res = this.grantSkillToSet(skills, def.id, 1);
        if (res) learned.push({ def, res, forced: draw.forced, extra: !!draw.extra });
      }
      return learned;
    }

    rollRogueCardChoices() {
      const choices = [];
      const used = new Set();
      const offerCount = this.rogueCardOfferCount();
      let legendsThisOffer = 0;
      for (let slot = 0; slot < offerCount; slot++) {
        let card = null;
        for (let attempt = 0; attempt < 16 && !card; attempt++) {
          const rarity = roguePickRarity();
          const pool = ROGUE_CARDS.filter(c => c.rarity === rarity && !used.has(c.id) && this.rogueCardEligible(c));
          if (pool.length) card = pool[Math.floor(Math.random() * pool.length)];
        }
        if (!card) {
          const any = ROGUE_CARDS.filter(c => !used.has(c.id) && this.rogueCardEligible(c));
          if (!any.length) break;
          card = any[Math.floor(Math.random() * any.length)];
        }
        if (!card) break;
        used.add(card.id);
        if (card.rarity === 'legend') {
          legendsThisOffer++;
          this.rogueLegendarySeen++;
        }
        choices.push(card);
      }
      return choices;
    }

    renderRogueCardModal() {
      if (!this.cardModal || !this.cardChoicesEl) return;
      this.cardChoicesEl.innerHTML = '';
      this.cardChoices.forEach((card, index) => {
        const rarity = ROGUE_RARITY_META[card.rarity] || ROGUE_RARITY_META.normal;
        const preview = this.rogueCardOfferPreview(card);
        const descText = preview.text;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `merge-card-choice rarity-${card.rarity}`;
        btn.style.setProperty('--rarity-color', rarity.color);
        btn.style.setProperty('--rarity-soft', rarity.soft);
        btn.setAttribute('aria-label', `${rarity.label}卡牌 ${card.name}：${descText}`);
        const top = document.createElement('span');
        top.className = 'merge-card-choice-top';
        const badge = document.createElement('span');
        badge.className = 'merge-card-rarity';
        badge.textContent = rarity.label;
        const art = document.createElement('span');
        art.className = 'merge-card-choice-art';
        art.textContent = card.rarity === 'legend' ? '🌟' : card.rarity === 'epic' ? '💎' : card.rarity === 'rare' ? '✨' : '🍀';
        top.append(badge, art);
        const name = document.createElement('strong');
        name.className = 'merge-card-choice-name';
        name.textContent = card.name;
        const desc = document.createElement('span');
        desc.className = 'merge-card-choice-desc';
        desc.textContent = descText;
        const hint = document.createElement('span');
        hint.className = 'merge-card-choice-hint';
        if (preview.upgrade) {
          hint.textContent = `点击升级 → Lv.${preview.nextLv}`;
          hint.classList.add('upgrade');
        } else {
          hint.textContent = '点击选择';
        }
        btn.append(top, name, desc, hint);
        btn.addEventListener('click', () => this.pickRogueCard(index));
        this.cardChoicesEl.appendChild(btn);
      });
      if (this.cardSubEl) {
        this.cardSubEl.textContent = `每 ${this.rogueCardInterval()} 次合成触发${this.cardChoices.length}选一 · 固定加分卡重复选择升级 ×2，其余卡牌效果均可无限叠加`;
      }
    }

    openRogueCardModal(choices) {
      if (this.rogueTarget) this.cancelRogueTargeting(true);
      this.cardChoices = Array.isArray(choices) ? choices.filter(Boolean) : [];
      this.pendingShrinkCard = null;
      this.hideRogueTooltip();
      if (!this.cardChoices.length) return;
      this.renderRogueCardModal();
      if (this.cardModal) this.cardModal.hidden = false;
      this.playSound('energy');
      this.updateHud();
    }

    maybeTriggerRogueCard() {
      if (!this.isRogue() || this.gameOver) return false;
      if (this.cardModal && !this.cardModal.hidden) return false;
      const interval = this.rogueCardInterval();
      if (this.cardProgress < interval) return false;
      this.cardProgress -= interval;
      this.openRogueCardModal(this.rollRogueCardChoices());
      this.saveGame();
      return true;
    }

    pickRogueCard(index) {
      if (this.gameOver) return;
      const card = this.cardChoices[index];
      if (!card) return;
      if (card.effect && card.effect.chooseTier) {
        this.pendingShrinkCard = card;
        this.renderShrinkTierPicker(card);
        return;
      }
      this.finishPickRogueCard(card);
    }

    renderShrinkTierPicker(card) {
      if (!this.cardModal || !this.cardChoicesEl || !card) return;
      const maxIndex = clamp(this.maxType, 0, this.emoteTypes.length - 1);
      const pct = Number(card.effect && card.effect.shrinkTierPct) || 30;
      this.cardChoicesEl.innerHTML = '';
      for (let i = 0; i <= maxIndex; i++) {
        const t = this.emoteTypes[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'merge-card-choice merge-shrink-tier-choice rarity-legend';
        btn.dataset.tier = String(i);
        btn.setAttribute('aria-label', `缩小 ${i + 1} 阶豆沙体型`);
        const top = document.createElement('span');
        top.className = 'merge-card-choice-top';
        const badge = document.createElement('span');
        badge.className = 'merge-card-rarity';
        badge.textContent = `第 ${i + 1} 阶`;
        const art = document.createElement('span');
        art.className = 'merge-card-choice-art';
        art.textContent = '🔍';
        top.append(badge, art);
        const name = document.createElement('strong');
        name.className = 'merge-card-choice-name';
        name.textContent = `${(t && t.name) || `豆沙 ${i + 1}`} · ${i + 1} 阶`;
        const desc = document.createElement('span');
        desc.className = 'merge-card-choice-desc';
        desc.textContent = `该阶所有豆沙体型 -${pct}%（含之后合成的该阶球）`;
        const hint = document.createElement('span');
        hint.className = 'merge-card-choice-hint';
        hint.textContent = '点击选择该阶级';
        btn.append(top, name, desc, hint);
        btn.addEventListener('click', () => this.confirmShrinkTier(i));
        this.cardChoicesEl.appendChild(btn);
      }
      if (this.cardSubEl) {
        this.cardSubEl.textContent = `「${card.name}」：选择 1 个已解锁阶级（1~${maxIndex + 1} 阶），该阶豆沙体型 -${pct}%（可叠加，最低保留 40%）`;
      }
      this.playSound('click');
    }

    confirmShrinkTier(tierIndex) {
      const card = this.pendingShrinkCard;
      const idx = Math.trunc(Number(tierIndex));
      const maxIndex = clamp(this.maxType, 0, this.emoteTypes.length - 1);
      if (!card || !card.effect || !card.effect.chooseTier) return;
      if (!Number.isFinite(idx) || idx < 0 || idx > maxIndex) {
        this.showToast('请选择当前已解锁的阶级');
        return;
      }
      this.pendingShrinkCard = null;
      this.finishPickRogueCard(card, { tierIndex: idx });
    }

    finishPickRogueCard(card, opts = {}) {
      if (!card) return;
      const eff = card.effect || {};
      const instantOwned = eff.instant ? this.rogueInstantOwnedCount(card.id) : 0;
      const instantGain = eff.instant ? this.rogueInstantCardGain(card, instantOwned) : 0;
      this.rogueDeck.push(card.id);
      if (instantGain > 0) this.addRogueScoreGain(instantGain);
      if (eff.shield) this.rogueShields += eff.shield;
      if (eff.freeSkill) this.rogueFreeSkillRolls += eff.freeSkill;
      if (eff.multBp) this.recalcRogueScore();
      let chargeResult = null;
      if (eff.randomActiveCap || eff.randomActiveRefill) chargeResult = this.applyRandomActiveChargeCard(card);
      if (eff.shrinkAllPct || eff.shrinkTierPct) this.applyRogueShrinkCard(card, opts.tierIndex);
      const extra = eff.shrinkTierPct && opts.tierIndex !== undefined ? `（${opts.tierIndex + 1} 阶）` : '';
      const instantText = instantGain > 0 ? ` Lv.${instantOwned + 1}，立即 +${instantGain.toLocaleString('zh-CN')} 基础分` : '';
      const chargeText = chargeResult ? `，${chargeResult.def.name} 次数上限 +${chargeResult.capBonus}${chargeResult.refill ? ` 并补充 ${chargeResult.refill} 次` : ''}` : '';
      this.pendingShrinkCard = null;
      this.cardChoices = [];
      if (this.cardModal) this.cardModal.hidden = true;
      this.playSound('victory');
      this.showToast(`获得卡牌「${card.name}」${extra}${instantText}${chargeText}`);
      this.updateHud();
      this.renderRoguePanel();
      this.saveGame();
    }

    tryRogueRevive() {
      if (!this.isRogue()) return false;
      const alive = this.fruits.filter(f => !f.toRemove);
      const phoenixUses = this.rogueDeckEffectCount('phoenix');
      if (this.roguePhoenixUsed < phoenixUses) {
        this.roguePhoenixUsed++;
        const removeSet = new Set(alive.sort((a, b) => a.y - b.y).slice(0, 3));
        this.fruits = this.fruits.filter(f => !removeSet.has(f));
        for (const f of removeSet) {
          const target = this.emoteTypes[f.type];
          if (target) this.addMergeEffect(f.x, f.y, target, '涅槃！', '#f59e0b');
        }
        for (const f of this.fruits) f.overFrames = 0;
        this.playSound('victory');
        this.showToast(`涅槃发动！清空最上方 3 只球（剩余 ${Math.max(0, phoenixUses - this.roguePhoenixUsed)} 次）`);
        this.saveGame();
        this.renderRoguePanel();
        return true;
      }
      if (this.rogueShields > 0) {
        this.rogueShields--;
        const removeSet = new Set(alive.sort((a, b) => a.y - b.y).slice(0, 2));
        this.fruits = this.fruits.filter(f => !removeSet.has(f));
        for (const f of removeSet) {
          const target = this.emoteTypes[f.type];
          if (target) this.addMergeEffect(f.x, f.y, target, '护盾！', '#4f86f7');
        }
        for (const f of this.fruits) f.overFrames = 0;
        this.playSound('skill');
        this.showToast('防溢出护盾挡下溢出，清空最上方 2 只球');
        this.saveGame();
        this.renderRoguePanel();
        return true;
      }
      return false;
    }

    showToast(msg) {
      if (!this.toastEl) return;
      this.toastEl.textContent = msg;
      this.toastEl.hidden = false;
      this.toastEl.classList.remove('show');
      void this.toastEl.offsetWidth;
      this.toastEl.classList.add('show');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => { this.toastEl.hidden = true; }, 1900);
    }

    playSound(name, value) {
      if (window.__gameSound) window.__gameSound.play(name, value);
    }

    moveAim(dx) {
      if (this.skillMode || this.rogueTarget || !this.nextFruit || this.gameOver || this.isPaused) return;
      const r = this.nextFruit.radius;
      this.nextFruitX = clamp(this.nextFruitX + dx, r, this.containerWidth - r);
      this.nextFruit.x = this.nextFruitX;
    }

    dropFruit() {
      if (this.gameOver || !this.nextFruit || this.isPaused || !this.levelsReady || this.skillMode || this.rogueTarget) return;
      if (this.cardModal && !this.cardModal.hidden) return;
      const now = performance.now();
      if (now - this.lastDropTime < this.DROP_COOLDOWN) return;
      this.lastDropTime = now;
      const held = this.nextFruit;
      let starterLearned = null;
      if (this.isRogue() && this.drops === 0 && (!held.skills || !held.skills.length)) {
        const pool = ROGUE_SKILL_BY_RARITY.normal;
        const def = pool[Math.floor(Math.random() * pool.length)] || ROGUE_SKILL_DEFS.sprout;
        held.skills = [this.makeSkill(def.id, 1)].filter(Boolean);
        this.ensureRogueActive(def.id, 1);
        this.addRogueActiveCharges(def.id, 1, ROGUE_ACTIVE_LEARN_CHARGES);
        starterLearned = def;
      }
      this.fruits.push({
        type: held.type,
        x: held.x,
        y: held.y,
        vx: 0,
        vy: 2,
        radius: held.radius,
        color: held.color,
        pop: 0,
        bornAt: now,
        skills: Array.isArray(held.skills) ? held.skills.map(s => ({ id: s.id, lv: s.lv })) : [],
      });
      this.createNextFruit();
      this.drops++;
      if (!this.isRogue() && this.drops % this.ENERGY_PER === 0 && this.energy < this.MAX_ENERGY) {
        this.energy = Math.min(this.MAX_ENERGY, this.energy + 1);
        this.playSound('energy');
        this.showToast('豆沙能量 +1！');
      } else if (starterLearned) {
        this.showToast(`起始主动技能「${starterLearned.name}」已挂在球上，可在左侧面板释放`);
      }
      this.playSound('drop');
      this.updateEnergy();
      this.updateHud();
      if (this.isRogue()) this.renderRoguePanel();
      this.saveGame();
    }

    togglePause() {
      if (this.gameOver) return;
      this.isPaused = !this.isPaused;
      if (this.isPaused && (this.skillMode || this.rogueTarget)) this.cancelSkill();
      gameLogger.info(this.isPaused ? '游戏暂停' : '游戏继续');
    }

    // ---------- 技能 ----------
    useSkill(name) {
      if (this.isRogue()) {
        this.showToast('肉鸽模式的技能挂在球上，被动自动生效，主动技能请在左侧面板点击释放');
        return;
      }
      if (this.gameOver || !this.levelsReady || this.isPaused) return;
      const cost = this.skillCosts[name];
      if (!cost) return;

      if (name === 'choose') {
        if (this.chooseModal && !this.chooseModal.hidden) { this.closeChoose(); return; }
        if (this.energy < cost) { this.showToast('能量不够啦，再投几只豆沙吧'); this.playSound('cancel'); return; }
        this.openChoose();
        return;
      }

      if (name === 'remove' || name === 'swap') {
        if (this.energy < cost) { this.showToast('能量不够啦，再投几只豆沙吧'); this.playSound('cancel'); return; }
        if (this.fruits.length === 0) { this.showToast('场上还没有豆沙可以操作'); return; }
        if (this.skillMode === name) { this.cancelSkill(); return; }
        this.skillMode = name;
        this.swapFirst = null;
        this.playSound('click');
        this.updateSkillBanner();
        this.updateEnergy();
        return;
      }

      if (name === 'shake') {
        if (this.energy < cost) { this.showToast('能量不够啦，再投几只豆沙吧'); this.playSound('cancel'); return; }
        if (this.fruits.length === 0) { this.showToast('场上还没有豆沙可以摇'); return; }
        this.energy -= cost;
        this.randomizeFruitPositions();
        this.shake = 10;
        this.playSound('skill');
        this.showToast('摇一摇！豆沙们换位置啦');
        this.updateEnergy();
        this.saveGame();
      }
    }

    // ---------- 肉鸽 · 主动技能（左侧面板手动释放） ----------
    useRogueActive(id) {
      if (!this.isRogue()) return false;
      if (this.gameOver || !this.levelsReady || this.isPaused) return false;
      const chooseOpen = this.chooseModal && !this.chooseModal.hidden;
      const lbOpen = this.lbModal && !this.lbModal.hidden;
      const cardOpen = this.cardModal && !this.cardModal.hidden;
      const sharedOverlay = window.LidoushaLeaderboard && typeof window.LidoushaLeaderboard.hasOverlay === 'function' && window.LidoushaLeaderboard.hasOverlay();
      if (chooseOpen || lbOpen || cardOpen || sharedOverlay) return false;
      const def = ROGUE_SKILL_DEFS[id];
      if (!def || def.type !== 'active') return false;
      const rec = this.rogueActives && this.rogueActives[id];
      if (!rec || (Number(rec.charges) || 0) <= 0) {
        this.showToast('使用次数不足：让携带该技能的球参与合成可补充次数');
        this.playSound('cancel');
        return false;
      }
      if (def.target) {
        if (this.rogueTarget && this.rogueTarget.id === id) {
          this.cancelSkill();
          return false;
        }
        const alive = this.fruits.filter(f => !f.toRemove);
        if (def.target === 'swap' && alive.length < 2) {
          this.showToast('场上至少需要两只豆沙才能交换');
          this.playSound('cancel');
          return false;
        }
        if (!alive.length) {
          this.showToast('场上还没有豆沙');
          this.playSound('cancel');
          return false;
        }
        if (this.rogueTarget) this.cancelRogueTargeting(true);
        this.rogueTarget = { id, first: null };
        this.playSound('click');
        this.updateSkillBanner();
        this.renderRoguePanel();
        return true;
      }
      if (this.rogueTarget) this.cancelRogueTargeting(true);
      const lv = clamp(Math.trunc(Number(rec.lv) || 1), 1, def.maxLv);
      const outcome = this.applyRogueActiveEffect(def, lv);
      if (!outcome || !outcome.ok) {
        if (outcome && outcome.msg) this.showToast(outcome.msg);
        this.playSound('cancel');
        return false;
      }
      rec.charges = Math.max(0, rec.charges - 1);
      if (outcome.msg) this.showToast(outcome.msg);
      this.playSound('skill');
      this.updateHud();
      if (outcome.openCard) {
        this.openRogueCardModal(this.rollRogueCardChoices());
      } else if (outcome.checkCard) {
        this.maybeTriggerRogueCard();
      }
      this.renderRoguePanel();
      this.saveGame();
      return true;
    }

    spawnRogueBonusFruit(typeIndex) {
      const idx = clamp(Math.trunc(Number(typeIndex) || 0), 0, this.emoteTypes.length - 1);
      const t = this.emoteTypes[idx];
      const r = this.effectiveRadius(idx);
      const b = this.randomPlaceBounds({ radius: r });
      let bestX = (b.minX + b.maxX) / 2;
      let bestY = (b.minY + b.maxY) / 2;
      let bestGap = -Infinity;
      for (let attempt = 0; attempt < 30; attempt++) {
        const x = b.minX + Math.random() * Math.max(0, b.maxX - b.minX);
        const y = b.minY + Math.random() * Math.max(0, b.maxY - b.minY);
        let gap = Infinity;
        for (const f of this.fruits) {
          if (!f || f.toRemove) continue;
          const d = Math.hypot(x - f.x, y - f.y) - (r + f.radius);
          if (d < gap) gap = d;
        }
        if (gap > bestGap) { bestGap = gap; bestX = x; bestY = y; }
        if (gap >= 6) break;
      }
      const fruit = {
        type: idx,
        x: clamp(bestX, this.containerLeft + r, this.containerRight - r),
        y: clamp(bestY, r, this.containerBottom - r),
        vx: 0,
        vy: 0.5,
        radius: r,
        color: t.color,
        pop: 0.4,
        bornAt: performance.now() - 1000,
        skills: [],
      };
      this.fruits.push(fruit);
      return fruit;
    }

    applyRogueActiveEffect(def, lv) {
      switch (def.id) {
        case 'sprout': {
          const alive = this.fruits.filter(f => !f.toRemove);
          if (!alive.length) return { ok: false, msg: '场上还没有豆沙' };
          const impulse = 5 + 2 * lv;
          for (const f of alive) {
            f.vy = clamp((f.vy || 0) - impulse, -this.maxSpeedY, this.maxSpeedY);
            f.vx = clamp((f.vx || 0) + (Math.random() - 0.5) * 2, -this.maxSpeedX, this.maxSpeedX);
            f.overFrames = 0;
          }
          this.shake = Math.max(this.shake || 0, 6);
          return { ok: true, msg: `竹笋破土！全场豆沙向上弹起（冲力 ${impulse}）` };
        }
        case 'snackRain': {
          const tierIndex = clamp(Math.min(3, lv) - 1, 0, this.emoteTypes.length - 1);
          const spawned = this.spawnRogueBonusFruit(tierIndex);
          if (!spawned) return { ok: false, msg: '罐子满了，无法再生成豆沙' };
          const name = this.emoteTypes[tierIndex] && this.emoteTypes[tierIndex].name;
          return { ok: true, msg: `天降小食！生成 1 只 ${tierIndex + 1} 阶${name ? '「' + name + '」' : '豆沙'}` };
        }
        case 'focus': {
          const delta = 2 * lv;
          this.cardProgress += delta;
          return { ok: true, checkCard: true, msg: `静心竹露！卡牌进度 +${delta}` };
        }
        case 'shrinkTwo': {
          const alive = this.fruits.filter(f => !f.toRemove);
          if (!alive.length) return { ok: false, msg: '场上还没有豆沙' };
          const pct = 20 + 4 * lv;
          const shuffled = alive.slice();
          for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = tmp;
          }
          const targets = shuffled.slice(0, 2);
          this.applyFruitShrink(targets, 1 - pct / 100);
          const bonus = 10 * lv;
          this.addRogueSkillBase(bonus);
          return { ok: true, msg: `双叶微缩！随机 ${targets.length} 只豆沙缩小 ${pct}%，额外 +${bonus} 技能分` };
        }
        case 'shake': {
          const alive = this.fruits.filter(f => !f.toRemove);
          if (!alive.length) return { ok: false, msg: '场上还没有豆沙' };
          this.randomizeFruitPositions();
          const bonus = 10 * lv;
          this.addRogueSkillBase(bonus);
          return { ok: true, msg: `竹篮轻摇！全场豆沙重新落位，额外 +${bonus} 技能分` };
        }
        case 'gather': {
          const alive = this.fruits.filter(f => !f.toRemove);
          if (!alive.length) return { ok: false, msg: '场上还没有豆沙' };
          const cx = this.containerLeft + (this.containerRight - this.containerLeft) / 2;
          const force = 2 + lv;
          for (const f of alive) {
            const dir = cx === f.x ? 0 : (cx > f.x ? 1 : -1);
            const scale = 0.5 + Math.abs(cx - f.x) / Math.max(1, this.containerWidth);
            f.vx = clamp((f.vx || 0) + dir * force * scale, -this.maxSpeedX, this.maxSpeedX);
            f.overFrames = 0;
          }
          return { ok: true, msg: `竹风聚拢！全场豆沙被推向罐子中央（推力 ${force}）` };
        }
        case 'harvest': {
          const top = this.getBoardTopType();
          if (top < 0) return { ok: false, msg: '场上还没有豆沙' };
          const tier = top + 1;
          const bonus = 40 * lv * tier;
          this.addRogueSkillBase(bonus);
          return { ok: true, msg: `竹叶丰收！获得 ${bonus} 技能分` };
        }
        case 'bond': {
          const alive = this.fruits.filter(f => !f.toRemove);
          let pair = null;
          for (let t = this.emoteTypes.length - 1; t >= 0 && !pair; t--) {
            const same = alive.filter(f => f.type === t);
            if (same.length >= 2) pair = [same[0], same[1]];
          }
          if (!pair) return { ok: false, msg: '场上没有两只同阶豆沙可定向合成' };
          const [a, b] = pair;
          const maxR = Math.max(a.radius, b.radius);
          const x = clamp((a.x + b.x) / 2, this.containerLeft + maxR, this.containerRight - maxR);
          const y = clamp((a.y + b.y) / 2, maxR, this.containerBottom - maxR);
          a.x = b.x = x;
          a.y = b.y = y;
          a.vx = a.vy = b.vx = b.vy = 0;
          a.overFrames = 0;
          b.overFrames = 0;
          const bonus = 25 * lv;
          this.addRogueSkillBase(bonus);
          const tierName = this.emoteTypes[a.type] && this.emoteTypes[a.type].name;
          return { ok: true, msg: `定向合成！${tierName ? '「' + tierName + '」' : '最高阶豆沙'}自动合到一起，额外 +${bonus} 技能分` };
        }
        case 'skillSurge': {
          this.rogueFreeSkillRolls += lv;
          return { ok: true, msg: `灵光涌动！接下来 ${lv} 次合成各额外获得 1 次技能抽取` };
        }
        case 'feast': {
          const alive = this.fruits.filter(f => !f.toRemove);
          if (!alive.length) return { ok: false, msg: '场上还没有豆沙' };
          const bonus = 20 * lv * alive.length;
          this.addRogueSkillBase(bonus);
          return { ok: true, msg: `豆沙盛宴！场上 ${alive.length} 只豆沙，获得 ${bonus} 技能分` };
        }
        case 'inspire': {
          const progress = lv;
          this.cardProgress += progress;
          return { ok: true, openCard: true, msg: `天赐灵感！立即三选一，卡牌进度 +${progress}` };
        }
        case 'aegisBurst': {
          this.rogueShields += 2;
          const delta = 2 * lv;
          this.cardProgress += delta;
          return { ok: true, checkCard: true, msg: `竹叶屏障！护盾 ${this.rogueShields}，卡牌进度 +${delta}` };
        }
        case 'snackStorm': {
          const tierIndex = clamp(Math.min(4, lv + 1) - 1, 0, this.emoteTypes.length - 1);
          this.spawnRogueBonusFruit(tierIndex);
          this.spawnRogueBonusFruit(tierIndex);
          const name = this.emoteTypes[tierIndex] && this.emoteTypes[tierIndex].name;
          return { ok: true, msg: `天降大餐！生成 2 只 ${tierIndex + 1} 阶${name ? '「' + name + '」' : '豆沙'}` };
        }
        case 'shrinkAllNow': {
          const alive = this.fruits.filter(f => !f.toRemove);
          if (!alive.length) return { ok: false, msg: '场上还没有豆沙' };
          const pct = 15 + 5 * lv;
          this.applyFruitShrink(alive, 1 - pct / 100);
          const bonus = 30 * lv;
          this.addRogueSkillBase(bonus);
          return { ok: true, msg: `万象凝缩！当前场上 ${alive.length} 只豆沙缩小 ${pct}%，额外 +${bonus} 技能分` };
        }
        case 'shrinkTopTier': {
          const alive = this.fruits.filter(f => !f.toRemove);
          const top = this.getBoardTopType();
          if (!alive.length || top < 0) return { ok: false, msg: '场上还没有豆沙' };
          const pct = 30 + 5 * lv;
          const targets = alive.filter(f => f.type === top);
          this.applyFruitShrink(targets, 1 - pct / 100);
          const bonus = 40 * lv;
          this.addRogueSkillBase(bonus);
          return { ok: true, msg: `巅峰微缩！最高阶（${top + 1} 阶）${targets.length} 只豆沙缩小 ${pct}%，额外 +${bonus} 技能分` };
        }
        case 'eternalAll': {
          const pct = 10 + 5 * lv;
          if (!this.rogueShrink || typeof this.rogueShrink !== 'object') this.rogueShrink = { allPct: 0, tierPct: {} };
          this.rogueShrink.allPct = clamp((Number(this.rogueShrink.allPct) || 0) + pct, 0, 200);
          this.refreshRogueRadii();
          const bonus = 60 * lv;
          this.addRogueSkillBase(bonus);
          return { ok: true, msg: `万物归微！所有豆沙永久缩小 ${pct}%，额外 +${bonus} 技能分` };
        }
        case 'ascend': {
          const alive = this.fruits.filter(f => !f.toRemove);
          if (!alive.length) return { ok: false, msg: '场上还没有豆沙' };
          const highest = Math.max(...alive.map(f => f.type));
          const maxIndex = this.emoteTypes.length - 1;
          const delta = clamp(lv, 1, 2);
          let changed = 0;
          for (const f of alive) {
            if (f.type > highest - 2 || f.type >= maxIndex) continue;
            const newType = Math.min(maxIndex, f.type + delta);
            if (newType <= f.type) continue;
            f.type = newType;
            f.color = this.emoteTypes[newType].color;
            this.refreshFruitRadius(f);
            f.pop = Math.max(f.pop || 0, 0.55);
            f.overFrames = 0;
            if (newType > this.maxType) {
              this.maxType = newType;
              this.renderAtlas();
            }
            changed++;
          }
          if (!changed) return { ok: false, msg: '没有低于最高阶 2 阶的豆沙可拔节' };
          return { ok: true, msg: `万象拔节！${changed} 只豆沙提升了 ${delta} 阶` };
        }
        case 'spawnMax': {
          const alive = this.fruits.filter(f => !f.toRemove);
          const maxIndex = this.emoteTypes.length - 1;
          const top = alive.length ? Math.max(...alive.map(f => f.type)) : clamp(this.maxType || 0, 0, maxIndex);
          const spawned = this.spawnRogueBonusFruit(top);
          if (!spawned) return { ok: false, msg: '罐子满了，无法再生成豆沙' };
          const bonus = 150 * lv;
          this.addRogueSkillBase(bonus);
          const name = this.emoteTypes[top] && this.emoteTypes[top].name;
          return { ok: true, msg: `天降巨沙！生成 1 只 ${top + 1} 阶${name ? '「' + name + '」' : '豆沙'}，额外 +${bonus} 技能分` };
        }
        default:
          return { ok: false, msg: '未知的主动技能' };
      }
    }

    cancelRogueTargeting(silent = false) {
      if (!this.rogueTarget) return;
      this.rogueTarget = null;
      if (!silent) this.playSound('cancel');
      this.updateSkillBanner();
      if (this.isRogue() && this.rogueCardEl) this.renderRoguePanel();
    }

    promoteRogueFruitTier(fruit, delta) {
      if (!fruit) return 0;
      const maxIndex = this.emoteTypes.length - 1;
      const oldType = fruit.type;
      const newType = Math.min(maxIndex, oldType + delta);
      if (newType <= oldType) return 0;
      fruit.type = newType;
      fruit.color = this.emoteTypes[newType].color;
      this.refreshFruitRadius(fruit);
      fruit.pop = Math.max(fruit.pop || 0, 0.6);
      fruit.overFrames = 0;
      if (newType > this.maxType) {
        this.maxType = newType;
        this.renderAtlas();
      }
      return newType - oldType;
    }

    finishRogueTargetSkill(def, rec, msg, bonus = 0) {
      if (!def || !rec) return false;
      rec.charges = Math.max(0, rec.charges - 1);
      if (bonus > 0) this.addRogueSkillBase(bonus);
      this.rogueTarget = null;
      this.playSound('skill');
      this.showToast(msg);
      this.updateHud();
      this.updateSkillBanner();
      this.renderRoguePanel();
      this.saveGame();
      return true;
    }

    handleRogueTargetClick(pos) {
      if (!this.rogueTarget) return;
      if (!this.isRogue() || this.gameOver || !this.levelsReady || this.isPaused) {
        this.cancelSkill();
        return;
      }
      const target = this.rogueTarget;
      const def = ROGUE_SKILL_DEFS[target.id];
      const rec = this.rogueActives && this.rogueActives[target.id];
      if (!def || !rec || (Number(rec.charges) || 0) <= 0) {
        this.showToast('使用次数不足：让携带该技能的球参与合成可补充次数');
        this.cancelSkill();
        return;
      }
      if (target.first && (target.first.toRemove || !this.fruits.includes(target.first))) {
        this.showToast('目标豆沙已合成，请重新释放技能');
        this.cancelRogueTargeting(true);
        return;
      }
      const idx = this.hitFruit(pos.x, pos.y);
      if (idx < 0) { this.showToast('请点击场上的豆沙'); return; }
      const fruit = this.fruits[idx];
      const lv = clamp(Math.trunc(Number(rec.lv) || 1), 1, def.maxLv);

      if (target.id === 'swap') {
        if (!target.first) {
          target.first = fruit;
          fruit.pop = Math.max(fruit.pop || 0, 0.5);
          this.playSound('click');
          this.updateSkillBanner();
          return;
        }
        if (target.first === fruit) { this.showToast('要选两只不同的豆沙哦'); return; }
        const a = target.first;
        const b = fruit;
        const ax = a.x, ay = a.y, bx = b.x, by = b.y;
        this.placeFruitInBounds(a, bx, by, true);
        this.placeFruitInBounds(b, ax, ay, true);
        a.vx = a.vy = b.vx = b.vy = 0;
        a.pop = Math.max(a.pop || 0, 0.45);
        b.pop = Math.max(b.pop || 0, 0.45);
        this.settleSwapOverlaps(a, b);
        const bonus = 15 * lv;
        this.finishRogueTargetSkill(def, rec, `豆沙交换！两只豆沙互换位置，额外 +${bonus} 技能分`, bonus);
        return;
      }

      if (target.id === 'promote' || target.id === 'targetRise') {
        const delta = target.id === 'promote' ? 1 : 2;
        const gained = this.promoteRogueFruitTier(fruit, delta);
        if (!gained) { this.showToast('这只豆沙已经是最高阶啦'); return; }
        const bonus = (target.id === 'promote' ? 15 : 40) * lv;
        const name = (this.emoteTypes[fruit.type] && this.emoteTypes[fruit.type].name) || '豆沙';
        this.finishRogueTargetSkill(def, rec, `${def.name}！一只豆沙提升 ${gained} 阶为「${name}」，额外 +${bonus} 技能分`, bonus);
        return;
      }

      if (target.id === 'shrinkBall') {
        const pct = 25 + 5 * lv;
        const before = fruit.radius;
        this.applyFruitShrink([fruit], 1 - pct / 100);
        const bonus = 15 * lv;
        this.finishRogueTargetSkill(def, rec, `竹叶微缩！该豆沙缩小 ${pct}%（${Math.round(before)}→${Math.round(fruit.radius)}），额外 +${bonus} 技能分`, bonus);
        return;
      }

      if (target.id === 'shrinkDeep') {
        const pct = 40 + 5 * lv;
        const before = fruit.radius;
        this.applyFruitShrink([fruit], 1 - pct / 100);
        const bonus = 20 * lv;
        this.finishRogueTargetSkill(def, rec, `重压凝缩！该豆沙大幅缩小 ${pct}%（${Math.round(before)}→${Math.round(fruit.radius)}），额外 +${bonus} 技能分`, bonus);
        return;
      }

      if (target.id === 'shrinkTierNow') {
        const pct = 25 + 5 * lv;
        const tierIndex = fruit.type;
        const targets = this.fruits.filter(f => !f.toRemove && f.type === tierIndex);
        this.applyFruitShrink(targets, 1 - pct / 100);
        const bonus = 20 * lv;
        this.finishRogueTargetSkill(def, rec, `阶层凝缩！${tierIndex + 1} 阶场上 ${targets.length} 只豆沙缩小 ${pct}%，额外 +${bonus} 技能分`, bonus);
        return;
      }

      if (target.id === 'eternalShrink') {
        const pct = 20 + 5 * lv;
        const tierIndex = fruit.type;
        if (!this.rogueShrink || typeof this.rogueShrink !== 'object') this.rogueShrink = { allPct: 0, tierPct: {} };
        if (!this.rogueShrink.tierPct || typeof this.rogueShrink.tierPct !== 'object') this.rogueShrink.tierPct = {};
        const key = String(tierIndex);
        this.rogueShrink.tierPct[key] = clamp((Number(this.rogueShrink.tierPct[key]) || 0) + pct, 0, 200);
        this.refreshRogueRadii();
        const bonus = 40 * lv;
        this.finishRogueTargetSkill(def, rec, `永恒凝缩！${tierIndex + 1} 阶豆沙永久缩小 ${pct}%，额外 +${bonus} 技能分`, bonus);
        return;
      }
      this.cancelSkill();
    }

    cancelSkill() {
      if (!this.skillMode && !this.rogueTarget) return;
      const hadRogue = !!this.rogueTarget;
      this.skillMode = null;
      this.swapFirst = null;
      this.rogueTarget = null;
      this.playSound('cancel');
      this.updateSkillBanner();
      this.updateEnergy();
      if (hadRogue && this.isRogue()) this.renderRoguePanel();
    }

    openChoose() {
      if (!this.chooseModal || !this.chooseGrid) return;
      this.chooseGrid.innerHTML = '';
      for (let i = 0; i < Math.min(3, this.emoteTypes.length); i++) {
        const t = this.emoteTypes[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'merge-choose-item';
        const thumb = document.createElement('span');
        thumb.className = 'merge-choose-thumb';
        if (t.img && t.img.src) {
          const img = document.createElement('img');
          img.src = t.img.src;
          img.alt = t.name;
          img.draggable = false;
          thumb.appendChild(img);
        } else {
          thumb.textContent = String(i + 1);
        }
        const nm = document.createElement('span');
        nm.className = 'merge-choose-name';
        nm.textContent = t.name;
        btn.append(thumb, nm);
        btn.addEventListener('click', () => {
          if (this.energy < 1) { this.showToast('能量不够啦'); return; }
          this.energy -= 1;
          this.queued = i;
          this.updateNextHud();
          this.closeChoose();
          this.playSound('skill');
          this.showToast(`下一个就决定是「${t.name}」了！`);
          this.updateEnergy();
          this.saveGame();
        });
        this.chooseGrid.appendChild(btn);
      }
      this.chooseModal.hidden = false;
      this.updateEnergy();
    }

    closeChoose() {
      if (this.chooseModal) this.chooseModal.hidden = true;
      this.updateEnergy();
    }

    hitFruit(x, y) {
      for (let i = this.fruits.length - 1; i >= 0; i--) {
        const f = this.fruits[i];
        if (f.toRemove) continue;
        const dx = f.x - x, dy = f.y - y;
        const r = f.radius + 5;
        if (dx * dx + dy * dy <= r * r) return i;
      }
      return -1;
    }

    handleSkillClick(pos) {
      const idx = this.hitFruit(pos.x, pos.y);
      if (idx < 0) { this.showToast('点一只豆沙试试'); return; }
      const f = this.fruits[idx];

      if (this.skillMode === 'remove') {
        if (this.energy < this.skillCosts.remove) { this.showToast('能量不够啦'); this.cancelSkill(); return; }
        this.energy -= this.skillCosts.remove;
        this.fruits.splice(idx, 1);
        this.mergeEffects.push({
          x: f.x, y: f.y, radius: f.radius, color: f.color, alpha: 1,
          particles: [], text: '没收！', textY: f.y - f.radius * 0.35,
        });
        this.skillMode = null;
        this.swapFirst = null;
        this.playSound('skill');
        this.showToast(`没收了一只「${(this.emoteTypes[f.type] && this.emoteTypes[f.type].name) || f.name || '豆沙'}」`);
        this.updateSkillBanner();
        this.updateEnergy();
        this.updateHud();
        this.saveGame();
        return;
      }

      if (this.skillMode === 'swap') {
        if (this.energy < this.skillCosts.swap) { this.showToast('能量不够啦'); this.cancelSkill(); return; }
        if (!this.swapFirst) {
          this.swapFirst = f;
          this.playSound('click');
          this.updateSkillBanner();
          return;
        }
        if (this.swapFirst === f) { this.showToast('要选两只不同的豆沙哦'); return; }
        const a = this.swapFirst, b = f;
        const ax = a.x, ay = a.y, bx = b.x, by = b.y;
        // 换位只交换位置，不继承对方速度；按各自半径收进容器内，避免大球被塞进角落时挤出墙外
        this.placeFruitInBounds(a, bx, by, true);
        this.placeFruitInBounds(b, ax, ay, true);
        a.vx = a.vy = b.vx = b.vy = 0;
        a.pop = Math.max(a.pop || 0, 0.45);
        b.pop = Math.max(b.pop || 0, 0.45);
        this.settleSwapOverlaps(a, b);
        this.energy -= this.skillCosts.swap;
        this.skillMode = null;
        this.swapFirst = null;
        this.playSound('skill');
        this.showToast('换位成功！');
        this.updateSkillBanner();
        this.updateEnergy();
        this.updateHud();
        this.saveGame();
      }
    }

    // ---------- 特效 ----------
    addMergeEffect(x, y, target, text, color) {
      const count = Math.min(18, 8 + Math.floor(target.radius / 12));
      const particles = Array.from({ length: count }, () => {
        const a = Math.random() * Math.PI * 2;
        const sp = 1.2 + Math.random() * 3.4;
        return {
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 1.2,
          r: 1.5 + Math.random() * 2.6,
          color: Math.random() < 0.5 ? (color || target.color) : '#ff8fb3',
        };
      });
      this.mergeEffects.push({
        x, y,
        radius: target.radius,
        color: color || target.color,
        alpha: 1,
        particles,
        text: text || `+${target.points}`,
        textY: y - target.radius * 0.35,
      });
    }

    resetEndRunButton() {
      this.endRunArmedUntil = 0;
      if (this.endRunConfirmTimer) {
        clearTimeout(this.endRunConfirmTimer);
        this.endRunConfirmTimer = null;
      }
      if (this.endRunBtn) {
        this.endRunBtn.classList.remove('confirm');
        this.endRunBtn.textContent = '🏁 结束本局';
      }
    }

    requestEndRun() {
      if (!this.levelsReady || this.gameOver || this.resultShown) return;
      const now = performance.now();
      if (this.endRunArmedUntil && now < this.endRunArmedUntil) {
        this.endRunNow();
        return;
      }
      this.endRunArmedUntil = now + 3500;
      if (this.endRunBtn) {
        this.endRunBtn.classList.add('confirm');
        this.endRunBtn.textContent = '⚠ 再点一次确认结束';
      }
      this.showToast('再点一次「结束本局」立即结算');
      if (this.endRunConfirmTimer) clearTimeout(this.endRunConfirmTimer);
      this.endRunConfirmTimer = setTimeout(() => {
        if (this.endRunArmedUntil) this.resetEndRunButton();
      }, 3600);
    }

    endRunNow() {
      if (!this.levelsReady || this.gameOver || this.resultShown) return;
      this.resetEndRunButton();
      this.isPaused = false;
      this.gameOver = true;
      this.finishGame();
    }

    finishGame() {
      if (this.resultShown) return;
      this.resultShown = true;
      this.resetEndRunButton();
      this.hideRogueTooltip();
      this.skillMode = null;
      this.swapFirst = null;
      this.rogueTarget = null;
      this.updateSkillBanner();
      if (this.isRogue()) this.recalcRogueScore();
      this.clearSavedGame();
      this.savedAt = null;
      if (this.saveStatusEl) {
        this.saveStatusEl.textContent = '本局已结束，自动保存已清除';
        this.saveStatusEl.classList.remove('saved');
      }
      if (this.score > this.highScore) {
        this.highScore = this.score;
        this.newRecord = true;
        try { localStorage.setItem(this.highKey(), String(this.highScore)); } catch (e) {}
      } else {
        this.newRecord = false;
      }
      this.skillMode = null;
      this.swapFirst = null;
      this.cardChoices = [];
      if (this.cardModal) this.cardModal.hidden = true;
      this.updateSkillBanner();
      this.playSound('gameover');
      if (window.__gameModal && window.__gameModal.refreshBest) window.__gameModal.refreshBest();
      this.updateHud();
      this.updateEnergy();
      this.renderRoguePanel();
      this.showResult();
      gameLogger.warning('游戏结束');
    }

    showResult() {
      if (!this.resultModal) return;
      const tier = this.emoteTypes[this.maxType];
      const titleEl = document.getElementById('merge-result-title');
      if (titleEl) titleEl.textContent = this.isRogue()
        ? (this.score >= ROGUE_MAX_SCORE ? '豆沙报告 · 肉鸽通关' : '豆沙报告 · 肉鸽结算')
        : '豆沙报告 · 本局结算';
      if (this.resultScoreEl) this.resultScoreEl.textContent = String(this.score);
      if (this.resultMergesEl) this.resultMergesEl.textContent = String(this.merges);
      if (this.resultBestEl) this.resultBestEl.textContent = String(this.highScore);
      if (this.resultTimeEl) this.resultTimeEl.textContent = this.formatRunDuration(this.runTimeMs);
      if (this.resultCapTimeEl) this.resultCapTimeEl.textContent = this.isRogue() && this.capTimeMs > 0 ? this.formatRunDuration(this.capTimeMs) : '—';
      if (this.resultTopMergesEl) this.resultTopMergesEl.textContent = String(this.topTierMerges || 0);
      if (this.resultTierEl) this.resultTierEl.textContent = (tier && tier.name) || '—';
      if (this.resultDeckEl) {
        if (this.isRogue()) {
          const summary = this.deckSummary(0);
          this.resultDeckEl.hidden = false;
          this.resultDeckEl.textContent = `🎴 肉鸽卡组（${this.rogueDeck.length} 张）：${summary || '尚未选牌'}`;
        } else {
          this.resultDeckEl.hidden = true;
          this.resultDeckEl.textContent = '';
        }
      }
      if (this.resultImgEl) {
        if (tier && tier.img && tier.img.src) {
          this.resultImgEl.src = tier.img.src;
          this.resultImgEl.style.visibility = 'visible';
        } else {
          this.resultImgEl.removeAttribute('src');
          this.resultImgEl.style.visibility = 'hidden';
        }
      }
      if (this.newRecordEl) this.newRecordEl.hidden = !this.newRecord;
      if (this.nicknameInput) {
        try { this.nicknameInput.value = localStorage.getItem('lidousha_nickname') || ''; } catch (e) { this.nicknameInput.value = ''; }
      }
      if (this.feedbackEl) {
        this.feedbackEl.hidden = true;
        this.feedbackEl.textContent = '';
        this.feedbackEl.className = 'merge-feedback';
      }
      if (this.submitBtn) {
        this.submitBtn.disabled = this.score <= 0;
        this.submitBtn.textContent = '提交上榜';
      }
      this.resultModal.hidden = false;
    }

    setFeedback(text, kind) {
      if (!this.feedbackEl) return;
      this.feedbackEl.hidden = !text;
      this.feedbackEl.textContent = text || '';
      this.feedbackEl.className = 'merge-feedback' + (kind ? ' ' + kind : '');
    }

    async submitScore() {
      if (!this.submitBtn) return;
      if (this.submitBtn.dataset.sending === '1') return;
      const LB = window.LidoushaLeaderboard;
      const rawName = this.nicknameInput ? this.nicknameInput.value : '';
      const clean = LB ? LB.sanitizeName(rawName) : String(rawName || '').trim().slice(0, 12);
      if (!clean) {
        this.setFeedback('先写个昵称再上榜吧～', 'error');
        if (this.nicknameInput) this.nicknameInput.focus();
        return;
      }
      if (this.score <= 0) {
        this.setFeedback('分数为 0，先玩一局再来吧', 'error');
        return;
      }
      if (!LB) {
        this.setFeedback('排行榜组件未加载，请刷新页面再试', 'error');
        return;
      }
      try { localStorage.setItem('lidousha_nickname', clean); } catch (e) {}
      this.submitBtn.dataset.sending = '1';
      this.submitBtn.disabled = true;
      this.submitBtn.textContent = '提交中…';
      this.setFeedback('正在提交…', 'info');
      let res;
      try {
        const game = this.leaderboardGame();
        const extra = this.isRogue()
          ? {
              mode: 'roguelike',
              label: '肉鸽',
              tier: (this.emoteTypes[this.maxType] && this.emoteTypes[this.maxType].name) || '',
              merges: this.merges,
              cards: this.rogueDeck.length,
              deck: this.deckSummary(240),
              timeMs: Math.max(0, Math.round(Number(this.runTimeMs) || 0)),
              capTimeMs: Math.max(0, Math.round(Number(this.capTimeMs) || 0)),
              topMerges: Math.max(0, Math.trunc(Number(this.topTierMerges) || 0)),
            }
          : {
              tier: (this.emoteTypes[this.maxType] && this.emoteTypes[this.maxType].name) || '',
              merges: this.merges,
              timeMs: Math.max(0, Math.round(Number(this.runTimeMs) || 0)),
              topMerges: Math.max(0, Math.trunc(Number(this.topTierMerges) || 0)),
            };
        res = await LB.submit(game, { name: clean, score: this.score, extra });
      } catch (e) {
        res = { ok: false, error: String(e && e.message ? e.message : e) };
      }
      delete this.submitBtn.dataset.sending;
      if (res.ok && res.remote) {
        if (res.improved === false && res.entry && res.entry.score > this.score) {
          this.setFeedback(`已提交～ 你榜上保留的最高分是 ${Number(res.entry.score).toLocaleString('zh-CN')}（第 ${res.rank || '—'} 名）`, 'ok');
        } else {
          this.setFeedback(`上榜成功！当前第 ${res.rank || '—'} 名 🎉 点「排行榜」看看`, 'ok');
        }
        this.submitBtn.textContent = '已上榜';
        this.submitBtn.disabled = true;
        this.playSound('victory');
      } else if (res.ok && res.local) {
        this.setFeedback('已记到本机排行榜（云端服务升级后即可全站同步）', 'ok');
        this.submitBtn.textContent = '已记录';
        this.submitBtn.disabled = true;
      } else {
        this.setFeedback(res.error || '提交失败，请稍后再试', 'error');
        this.submitBtn.disabled = false;
        this.submitBtn.textContent = '提交上榜';
      }
    }

    updateLbTabs() {
      this.lbTabs.forEach(tab => {
        const on = (tab.dataset.scope === 'week' ? 'week' : 'all') === this.lbScope;
        tab.classList.toggle('active', on);
        tab.setAttribute('aria-selected', String(on));
      });
    }

    openLeaderboard() {
      const LB = window.LidoushaLeaderboard;
      if (LB && typeof LB.openLeaderboard === 'function') {
        LB.openLeaderboard(this.leaderboardGame());
        return;
      }
      if (!this.lbModal) return;
      this.lbScope = 'all';
      this.updateLbTabs();
      this.lbModal.hidden = false;
      this.loadLeaderboard();
    }

    async loadLeaderboard() {
      if (!this.lbModal) return;
      const token = ++this.lbToken;
      if (this.lbStatusEl) { this.lbStatusEl.hidden = false; this.lbStatusEl.textContent = '加载中…'; }
      if (this.lbListEl) this.lbListEl.innerHTML = '';
      if (this.lbNoteEl) this.lbNoteEl.hidden = true;
      const LB = window.LidoushaLeaderboard;
      let result;
      try {
        result = LB ? await LB.list(this.leaderboardGame(), this.lbScope) : { entries: [], remote: false, error: '排行榜组件未加载' };
      } catch (e) {
        result = { entries: [], remote: false, error: String(e && e.message ? e.message : e) };
      }
      if (token !== this.lbToken) return;
      if (this.lbStatusEl) this.lbStatusEl.hidden = true;
      this.renderLeaderboard(result);
    }

    renderLeaderboard(result) {
      if (!this.lbListEl) return;
      this.lbListEl.innerHTML = '';
      const entries = result && Array.isArray(result.entries) ? result.entries : [];
      if (entries.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'lb-empty';
        empty.textContent = '还没有人上榜，快来当第一个吧！';
        this.lbListEl.appendChild(empty);
      } else {
        entries.forEach((entry, i) => {
          const rank = Number(entry.rank) || i + 1;
          const row = document.createElement('div');
          row.className = 'lb-row' + (rank <= 3 ? ' top' : '');
          const rankEl = document.createElement('span');
          rankEl.className = 'lb-rank';
          rankEl.textContent = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank);
          const nameWrap = document.createElement('span');
          nameWrap.className = 'lb-name-wrap';
          const nameEl = document.createElement('span');
          nameEl.className = 'lb-name';
          nameEl.textContent = String(entry.name || '匿名豆沙');
          nameWrap.appendChild(nameEl);
          if (entry.extra && entry.extra.tier) {
            const tierEl = document.createElement('span');
            tierEl.className = 'lb-tier';
            tierEl.textContent = String(entry.extra.tier);
            nameWrap.appendChild(tierEl);
          }
          const scoreEl = document.createElement('span');
          scoreEl.className = 'lb-score';
          scoreEl.textContent = Number(entry.score || 0).toLocaleString('zh-CN');
          row.append(rankEl, nameWrap, scoreEl);
          this.lbListEl.appendChild(row);
        });
      }
      if (this.lbNoteEl) {
        if (result && result.remote) {
          this.lbNoteEl.hidden = true;
        } else {
          this.lbNoteEl.hidden = false;
          this.lbNoteEl.textContent = '当前未连接云端排行榜，显示的是本机保存的成绩。部署新版 Cloudflare Worker 后即可全站同步。';
        }
      }
    }

    // ---------- 物理 ----------
    placeFruitInBounds(fruit, x, y, fitTop) {
      const r = fruit.radius;
      fruit.x = clamp(x, this.containerLeft + r, this.containerRight - r);
      const minY = fitTop ? r : -Infinity;
      fruit.y = clamp(y, minY, this.containerBottom - r);
    }

    randomPlaceBounds(fruit) {
      const r = fruit.radius;
      const minX = this.containerLeft + r;
      const maxX = Math.max(minX, this.containerRight - r);
      let minY = this.dropZoneHeight + r;
      const maxY = Math.max(r, this.containerBottom - r);
      if (minY > maxY) minY = maxY;
      return { minX, maxX, minY, maxY };
    }

    keepFruitInPlayBounds(fruit) {
      const b = this.randomPlaceBounds(fruit);
      fruit.x = clamp(fruit.x, b.minX, b.maxX);
      fruit.y = clamp(fruit.y, b.minY, b.maxY);
    }

    randomizeFruitPositions() {
      // 摇一摇：场上的球随机换到安全位置（不出边界、尽量不重叠、不继承速度）
      const fruits = this.fruits.filter(f => !f.toRemove);
      if (!fruits.length) return;
      const placed = [];
      const order = [...fruits].sort((a, b) => b.radius - a.radius);
      for (const fruit of order) {
        const b = this.randomPlaceBounds(fruit);
        let bestX = (b.minX + b.maxX) / 2;
        let bestY = (b.minY + b.maxY) / 2;
        let bestGap = -Infinity;
        for (let attempt = 0; attempt < 120; attempt++) {
          const x = b.minX + Math.random() * (b.maxX - b.minX);
          const y = b.minY + Math.random() * (b.maxY - b.minY);
          let gap = Infinity;
          for (const other of placed) {
            const d = Math.hypot(x - other.x, y - other.y) - (fruit.radius + other.radius);
            if (d < gap) gap = d;
          }
          if (gap > bestGap) { bestGap = gap; bestX = x; bestY = y; }
          if (gap >= 4) break;
        }
        fruit.x = bestX;
        fruit.y = bestY;
        placed.push(fruit);
      }
      // 兜底：如果位置还是挤在一起，只做位置分离并夹在安全范围内，不给速度
      for (let iter = 0; iter < 24; iter++) {
        let moved = false;
        for (let i = 0; i < placed.length; i++) {
          for (let j = i + 1; j < placed.length; j++) {
            const a = placed[i], b = placed[j];
            let dx = b.x - a.x, dy = b.y - a.y;
            const minDistance = a.radius + b.radius;
            let distance = Math.hypot(dx, dy);
            if (distance >= minDistance) continue;
            if (distance < 0.001) { dx = 0; dy = -1; distance = 1; }
            const nx = dx / distance, ny = dy / distance;
            const overlap = minDistance - distance;
            const aMass = a.radius * a.radius;
            const bMass = b.radius * b.radius;
            const aShare = bMass / (aMass + bMass);
            a.x -= nx * overlap * aShare;
            a.y -= ny * overlap * aShare;
            b.x += nx * overlap * (1 - aShare);
            b.y += ny * overlap * (1 - aShare);
            moved = true;
          }
        }
        for (const fruit of placed) this.keepFruitInPlayBounds(fruit);
        if (!moved) break;
      }
      for (const fruit of placed) {
        this.keepFruitInPlayBounds(fruit);
        fruit.vx = 0;
        fruit.vy = 0;
        fruit.overFrames = 0;
        fruit.pop = Math.max(fruit.pop || 0, 0.45);
      }
    }

    settleSwapOverlaps(a, b) {
      // 换位后只做温和的位置分离（最多 12 次迭代），不产生反弹速度
      const swapped = [a, b];
      for (let iter = 0; iter < 12; iter++) {
        let moved = false;
        for (const fruit of swapped) {
          if (fruit.toRemove) continue;
          for (const other of this.fruits) {
            if (other === fruit || other.toRemove) continue;
            let dx = other.x - fruit.x;
            let dy = other.y - fruit.y;
            const minDistance = fruit.radius + other.radius;
            let distance = Math.hypot(dx, dy);
            if (distance >= minDistance) continue;
            if (distance < 0.001) {
              dx = 0;
              dy = -1;
              distance = 1;
            }
            const nx = dx / distance;
            const ny = dy / distance;
            const overlap = minDistance - distance;
            const fruitMass = fruit.radius * fruit.radius;
            const otherMass = other.radius * other.radius;
            const otherShare = fruitMass / (fruitMass + otherMass);
            // 大球少动、小球多动
            fruit.x -= nx * overlap * (1 - otherShare);
            fruit.y -= ny * overlap * (1 - otherShare);
            other.x += nx * overlap * otherShare;
            other.y += ny * overlap * otherShare;
            other.vx *= 0.5;
            other.vy *= 0.5;
            moved = true;
          }
          this.placeFruitInBounds(fruit, fruit.x, fruit.y, true);
        }
        for (const fruit of this.fruits) {
          if (!fruit.toRemove) this.placeFruitInBounds(fruit, fruit.x, fruit.y, false);
        }
        if (!moved) break;
      }
    }

    update() {
      const now = performance.now();
      if (this.isRogue()) this.tickRogueContract(this.STEP);
      if (this.shake > 0.2) this.shake *= 0.86;
      else this.shake = 0;
      this.mergeEffects = this.mergeEffects.filter(effect => {
        effect.radius += 2.4;
        effect.alpha -= 0.04;
        if (effect.textY != null) effect.textY -= 0.55;
        if (effect.particles) {
          for (const p of effect.particles) {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.07;
            p.vx *= 0.985;
          }
        }
        return effect.alpha > 0;
      });

      for (const fruit of this.fruits) {
        if (fruit.pop) {
          fruit.pop *= 0.82;
          if (fruit.pop < 0.01) fruit.pop = 0;
        }
        const mini = this.isRogue() && !fruit.toRemove && this.fruitIsMini(fruit);
        if (mini) {
          // 极限迷你球：更轻更滑，并主动朝最近同阶豆沙滚动，容易钻入缝隙触发连锁合成
          let target = null;
          let bestDist = Infinity;
          for (const other of this.fruits) {
            if (!other || other === fruit || other.toRemove || other.type !== fruit.type) continue;
            const d = Math.abs(other.x - fruit.x) + Math.abs(other.y - fruit.y);
            if (d < bestDist) { bestDist = d; target = other; }
          }
          if (target) {
            fruit.vx = clamp(fruit.vx + clamp((target.x - fruit.x) * 0.015, -0.35, 0.35), -this.maxSpeedX, this.maxSpeedX);
          } else {
            const cx = this.containerLeft + (this.containerRight - this.containerLeft) / 2;
            fruit.vx = clamp(fruit.vx + clamp((cx - fruit.x) * 0.002, -0.12, 0.12), -this.maxSpeedX, this.maxSpeedX);
          }
          fruit.vx = clamp(fruit.vx * 0.996, -this.maxSpeedX, this.maxSpeedX);
          fruit.vy = clamp(fruit.vy + this.gravity * 0.9, -this.maxSpeedY, this.maxSpeedY);
        } else {
          fruit.vx = clamp(fruit.vx * 0.992, -this.maxSpeedX, this.maxSpeedX);
          fruit.vy = clamp(fruit.vy + this.gravity, -this.maxSpeedY, this.maxSpeedY);
        }
        fruit.x += fruit.vx;
        fruit.y += fruit.vy;
        const wallRest = mini ? this.friction * 0.6 : this.friction;

        if (fruit.x - fruit.radius < this.containerLeft) {
          fruit.x = this.containerLeft + fruit.radius;
          fruit.vx *= -wallRest;
        } else if (fruit.x + fruit.radius > this.containerRight) {
          fruit.x = this.containerRight - fruit.radius;
          fruit.vx *= -wallRest;
        }

        // 封顶：顶部也作为边界，避免球被挤到画布外
        if (fruit.y - fruit.radius < 0) {
          fruit.y = fruit.radius;
          if (fruit.vy < 0) fruit.vy *= -wallRest;
        }

        if (fruit.y + fruit.radius > this.containerBottom) {
          fruit.y = this.containerBottom - fruit.radius;
          fruit.vy *= -wallRest;
          fruit.vx *= mini ? 0.985 : this.friction;
        }
      }

      for (let i = 0; i < this.fruits.length; i++) {
        for (let j = i + 1; j < this.fruits.length; j++) {
          const fruitA = this.fruits[i];
          const fruitB = this.fruits[j];
          if (fruitA.toRemove || fruitB.toRemove) continue;

          const dx = fruitB.x - fruitA.x;
          const dy = fruitB.y - fruitA.y;
          const distance = Math.sqrt(dx * dx + dy * dy) || 0.001;
          const minDistance = fruitA.radius + fruitB.radius;

          if (distance < minDistance) {
            const angle = Math.atan2(dy, dx);
            const overlap = minDistance - distance;
            const moveX = Math.cos(angle) * overlap * 0.5;
            const moveY = Math.sin(angle) * overlap * 0.5;

            fruitA.x -= moveX;
            fruitA.y -= moveY;
            fruitB.x += moveX;
            fruitB.y += moveY;

            const totalMass = fruitA.radius + fruitB.radius;
            const force = 0.16;
            fruitA.vx = clamp(fruitA.vx - (moveX * force * fruitB.radius) / totalMass, -this.maxSpeedX, this.maxSpeedX);
            fruitA.vy = clamp(fruitA.vy - (moveY * force * fruitB.radius) / totalMass, -this.maxSpeedY, this.maxSpeedY);
            fruitB.vx = clamp(fruitB.vx + (moveX * force * fruitA.radius) / totalMass, -this.maxSpeedX, this.maxSpeedX);
            fruitB.vy = clamp(fruitB.vy + (moveY * force * fruitB.radius) / totalMass, -this.maxSpeedY, this.maxSpeedY);

            if (fruitA.type === fruitB.type) {
              const newX = (fruitA.x + fruitB.x) / 2;
              const newY = (fruitA.y + fruitB.y) / 2;
              const rogue = this.isRogue();

              if (fruitA.type < this.emoteTypes.length - 1) {
                let newType = fruitA.type + 1;
                let parentSkills = [];
                let inherited = { skills: [], overlap: 0 };
                let leaped = false;
                if (rogue) {
                  parentSkills = [...(fruitA.skills || []), ...(fruitB.skills || [])].map(s => ({ id: s.id, lv: s.lv }));
                  const resolved = this.resolveRogueMergeType(fruitA, fruitB, now);
                  newType = resolved.newType;
                  leaped = resolved.leaped;
                  inherited = this.inheritRogueSkills(fruitA, fruitB);
                }
                const target = this.emoteTypes[newType];
                fruitA.toRemove = true;
                fruitB.toRemove = true;

                if (rogue) {
                  const newSkills = inherited.skills;
                  this.syncRogueActivesFromMerge(parentSkills, newSkills);
                  const learned = this.rollRogueMergeSkill(newType, newSkills);
                  const cardBonus = this.rogueCardMergeBonus(newType, false, {
                    overlap: inherited.overlap,
                    hasSkill: newSkills.length > 0,
                    fruitA,
                    fruitB,
                  });
                  this.fruits.push({
                    type: newType,
                    x: newX,
                    y: newY,
                    vx: (fruitA.vx + fruitB.vx) / 2 * 0.35,
                    vy: (fruitA.vy + fruitB.vy) / 2 * 0.35,
                    radius: this.effectiveRadius(newType),
                    color: target.color,
                    pop: 1,
                    bornAt: now - 300,
                    skills: newSkills,
                  });
                  const shrunkDouble = this.rogueShrunkMergeDoubleActive() && (this.fruitIsShrunk(fruitA) || this.fruitIsShrunk(fruitB));
                  const gained = this.addRogueScoreGain((target.points + cardBonus) * (shrunkDouble ? 2 : 1));
                  this.addMergeEffect(newX, newY, target, `${leaped ? '跃迁 ' : ''}${shrunkDouble ? '×2 ' : ''}+${Math.max(0, gained)}`);
                  this.merges++;
                  if (newType === this.emoteTypes.length - 1) this.topTierMerges++;
                  this.cardProgress += 1 + this.rogueCardMergeProgress() + this.rogueCardMergeTickProgress();
                  if (this.rogueContract && this.rogueContract.active) this.rogueContract.progress += 1;
                  if (newType > this.maxType) {
                    this.maxType = newType;
                    this.renderAtlas();
                  }
                  this.playSound(newType >= 6 ? 'max' : 'merge', newType);
                  if (newType >= 8) this.shake = Math.min(12, 3 + (newType - 7) * 2);
                  if (learned.length) {
                    const names = learned.map(item => `${item.def.name}${item.res && item.res.upgraded ? '·升级' : ''}`).join('、');
                    this.showToast(`技能觉醒：${names}`);
                  } else if (newType === this.emoteTypes.length - 1) {
                    this.shake = 12;
                    this.playSound('victory');
                    this.showToast(`合成了「${target.name || '豆沙'}」！`);
                  }
                  this.updateHud();
                  this.renderRoguePanel();
                  this.maybeTriggerRogueCard();
                  this.saveGame();
                } else {
                  this.fruits.push({
                    type: newType,
                    x: newX,
                    y: newY,
                    vx: (fruitA.vx + fruitB.vx) / 2 * 0.35,
                    vy: (fruitA.vy + fruitB.vy) / 2 * 0.35,
                    radius: target.radius,
                    color: target.color,
                    pop: 1,
                    bornAt: now - 300,
                  });

                  const multiplier = this.getScoreMultiplier();
                  const gained = Math.round(target.points * multiplier);
                  this.addMergeEffect(newX, newY, target, `+${gained}`);
                  this.score += gained;
                  this.merges++;
                  if (newType === this.emoteTypes.length - 1) this.topTierMerges++;
                  if (newType > this.maxType) {
                    this.maxType = newType;
                    this.renderAtlas();
                  }
                  this.playSound(newType >= 6 ? 'max' : 'merge', newType);
                  if (newType >= 8) this.shake = Math.min(12, 3 + (newType - 7) * 2);
                  if (newType === this.emoteTypes.length - 1) {
                    this.shake = 12;
                    this.playSound('victory');
                    this.showToast(`合成了「${target.name || '豆沙'}」！`);
                  }
                  this.updateHud();
                  this.saveGame();
                }
              } else {
                // 两只终极形态相遇：双沙合璧，直接消失并加分
                const target = this.emoteTypes[fruitA.type];
                fruitA.toRemove = true;
                fruitB.toRemove = true;
                if (rogue) {
                  const parentSkills = [...(fruitA.skills || []), ...(fruitB.skills || [])].map(s => ({ id: s.id, lv: s.lv }));
                  this.syncRogueActivesFromMerge(parentSkills, []);
                  const cardBonus = this.rogueCardMergeBonus(fruitA.type, true, { fruitA, fruitB });
                  const shrunkDouble = this.rogueShrunkMergeDoubleActive() && (this.fruitIsShrunk(fruitA) || this.fruitIsShrunk(fruitB));
                  const gained = this.addRogueScoreGain((500 + cardBonus) * (shrunkDouble ? 2 : 1));
                  this.addMergeEffect(newX, newY, target, `双沙合璧 ${shrunkDouble ? '×2 ' : ''}+${Math.max(0, gained)}`, '#ff5c93');
                  this.merges++;
                  this.cardProgress += 1 + this.rogueCardMergeProgress() + this.rogueCardMergeTickProgress();
                  if (this.rogueContract && this.rogueContract.active) this.rogueContract.progress += 1;
                  this.shake = 14;
                  this.playSound('victory');
                  this.showToast(`双沙合璧！额外 +${Math.max(0, gained)}`);
                  this.updateHud();
                  this.renderRoguePanel();
                  this.maybeTriggerRogueCard();
                  this.saveGame();
                } else {
                  const topBefore = this.getBoardTopType();
                  const multiplier = Math.pow(2, Math.max(0, topBefore - 2));
                  const gained = Math.round(500 * multiplier);
                  this.addMergeEffect(newX, newY, target, `双沙合璧 +${gained}`, '#ff5c93');
                  this.score += gained;
                  this.merges++;
                  this.shake = 14;
                  this.playSound('victory');
                  this.showToast(`双沙合璧！额外 +${gained}`);
                  this.updateHud();
                  this.saveGame();
                }
              }
            }
          }
        }
      }

      this.fruits = this.fruits.filter(fruit => !fruit.toRemove);

      // 碰撞分离后再夹一次边界，保证所有球始终留在画布内
      for (const fruit of this.fruits) {
        const r = fruit.radius;
        fruit.x = clamp(fruit.x, this.containerLeft + r, this.containerRight - r);
        fruit.y = clamp(fruit.y, r, this.containerBottom - r);
      }

      // 球顶超过危险线并持续一段时间才判负；新掉落的球给一点缓冲时间，避免刚出手就弹提示
      const gameOverThreshold = this.dropZoneHeight;
      let danger = 0;
      for (const fruit of this.fruits) {
        const inDanger = fruit.y - fruit.radius < gameOverThreshold && now - (fruit.bornAt || 0) > 700;
        if (inDanger) {
          fruit.overFrames = (fruit.overFrames || 0) + 1;
        } else {
          fruit.overFrames = 0;
        }
        danger = Math.max(danger, fruit.overFrames / this.OVER_FRAMES);
        if (fruit.overFrames > this.OVER_FRAMES && !this.gameOver) {
          if (this.isRogue() && this.tryRogueRevive()) {
            this.danger = 0;
            return;
          }
          this.danger = 1;
          this.gameOver = true;
          this.finishGame();
          return;
        }
      }
      this.danger = danger;
    }

    // ---------- 绘制 ----------
    draw() {
      const ctx = this.ctx, W = this.canvas.width, H = this.canvas.height, now = performance.now();

      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(this.bgCanvas, 0, 0, W, H);

      // 危险线：平时是淡粉虚线；有球压线时变实、变红并闪烁
      const danger = this.gameOver ? 0 : (this.danger || 0);
      const pulse = danger > 0 ? 0.55 + 0.45 * Math.sin(now / 90) : 0;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, this.dropZoneHeight);
      ctx.lineTo(W, this.dropZoneHeight);
      if (danger > 0) {
        ctx.strokeStyle = `rgba(230, 60, 110, ${0.5 + 0.5 * pulse})`;
        ctx.lineWidth = 3;
      } else {
        ctx.setLineDash([8, 7]);
        ctx.lineDashOffset = -(now / 60) % 15;
        ctx.strokeStyle = 'rgba(255, 111, 156, 0.62)';
        ctx.lineWidth = 2;
      }
      ctx.stroke();
      ctx.restore();
      if (danger > 0) {
        ctx.fillStyle = `rgba(230, 60, 110, ${0.06 + 0.1 * danger})`;
        ctx.fillRect(0, 0, W, this.dropZoneHeight);
      }

      // 轻微震屏只作用于游戏元素
      let sx = 0, sy = 0;
      if (this.shake > 0.2) {
        sx = (Math.random() - 0.5) * this.shake;
        sy = (Math.random() - 0.5) * this.shake;
      }
      ctx.save();
      ctx.translate(sx, sy);

      // 合成特效：扩散圆环 + 粒子 + 飘字
      for (const effect of this.mergeEffects) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, effect.alpha);
        ctx.beginPath();
        ctx.arc(effect.x, effect.y, effect.radius + 4 + (1 - effect.alpha) * 20, 0, Math.PI * 2);
        ctx.strokeStyle = effect.color;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(effect.x, effect.y, Math.max(0, effect.radius * 0.85), 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.78)';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (effect.particles) {
          for (const p of effect.particles) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(0.2, p.r * effect.alpha), 0, Math.PI * 2);
            ctx.fillStyle = p.color;
            ctx.fill();
          }
        }
        if (effect.text) {
          ctx.font = `700 18px ${this.FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 4;
          ctx.strokeStyle = 'rgba(255,255,255,0.94)';
          ctx.strokeText(effect.text, effect.x, effect.textY);
          ctx.fillStyle = effect.color;
          ctx.fillText(effect.text, effect.x, effect.textY);
        }
        ctx.restore();
      }

      for (const fruit of this.fruits) this.drawFruit(fruit);

      // 瞄准线与当前待掉落的表情
      if (this.nextFruit && !this.gameOver && !this.isPaused) {
        if (!this.skillMode) {
          const r = this.nextFruit.radius;
          ctx.save();
          const lineGrad = ctx.createLinearGradient(0, this.nextFruit.y + r, 0, H);
          lineGrad.addColorStop(0, 'rgba(47,111,237,0.5)');
          lineGrad.addColorStop(1, 'rgba(47,111,237,0.04)');
          ctx.beginPath();
          ctx.setLineDash([4, 7]);
          ctx.lineDashOffset = -(now / 90) % 11;
          ctx.moveTo(this.nextFruit.x, this.nextFruit.y + r + 5);
          ctx.lineTo(this.nextFruit.x, H - 2);
          ctx.strokeStyle = lineGrad;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }
        const bob = Math.sin(now / 320) * 2;
        const held = {
          type: this.nextFruit.type,
          x: this.nextFruit.x,
          y: this.nextFruit.y + bob,
          radius: this.nextFruit.radius,
          color: this.nextFruit.color,
          pop: 0,
          skills: this.nextFruit.skills,
        };
        const ready = now - this.lastDropTime >= this.DROP_COOLDOWN;
        ctx.save();
        ctx.globalAlpha = ready ? 1 : 0.55 + 0.25 * Math.sin(now / 70);
        this.drawFruit(held);
        ctx.restore();
      }

      // 技能选择时的高亮圈
      if (this.skillMode && !this.gameOver) {
        if (this.skillMode === 'swap' && this.swapFirst && !this.swapFirst.toRemove) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(this.swapFirst.x, this.swapFirst.y, this.swapFirst.radius + 5, 0, Math.PI * 2);
          ctx.setLineDash([6, 5]);
          ctx.lineDashOffset = -(now / 80) % 11;
          ctx.strokeStyle = '#ff4d88';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.restore();
        }
        if (this.pointer) {
          const idx = this.hitFruit(this.pointer.x, this.pointer.y);
          if (idx >= 0) {
            const f = this.fruits[idx];
            ctx.save();
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.radius + 5, 0, Math.PI * 2);
            ctx.setLineDash([6, 5]);
            ctx.lineDashOffset = -(now / 80) % 11;
            ctx.strokeStyle = this.skillMode === 'remove' ? '#ff4d88' : '#2f6fed';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      ctx.restore();

      // 危险倒计时角标
      if (this.dangerBadge) {
        const show = !this.gameOver && this.danger > 0 && !this.isPaused;
        this.dangerBadge.hidden = !show;
        if (show && this.dangerTimer) {
          this.dangerTimer.textContent = Math.max(0, (1 - this.danger) * 5).toFixed(1) + 's';
        }
      }

      if (this.isPaused && !this.gameOver) {
        ctx.fillStyle = 'rgba(19, 32, 74, 0.55)';
        ctx.fillRect(0, 0, W, H);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff';
        ctx.font = `700 34px ${this.FONT}`;
        ctx.fillText('暂停中', W / 2, H / 2 - 12);
        ctx.font = `500 16px ${this.FONT}`;
        ctx.fillStyle = '#dbe6ff';
        ctx.fillText('点击画面或按 P 继续', W / 2, H / 2 + 24);
      }
    }

    drawFruit(fruit) {
      const ctx = this.ctx;
      const type = this.emoteTypes[fruit.type];
      const r = fruit.radius * (1 + (fruit.pop || 0) * 0.16);

      // 落地阴影
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(fruit.x, fruit.y + fruit.radius * 0.78, fruit.radius * 0.72, fruit.radius * 0.22, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(55, 50, 110, 0.13)';
      ctx.fill();
      ctx.restore();

      const img = type && type.img;
      if (img && img.complete && img.naturalWidth) {
        const size = r * 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(fruit.x, fruit.y, r, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        // 透明 PNG 也垫一层白底，并一致地按正方形裁切
        const bgFill = ctx.createLinearGradient(0, fruit.y - r, 0, fruit.y + r);
        bgFill.addColorStop(0, '#ffffff');
        bgFill.addColorStop(1, '#f2f4ff');
        ctx.fillStyle = bgFill;
        ctx.fillRect(fruit.x - r, fruit.y - r, size, size);
        const iw = img.naturalWidth, ih = img.naturalHeight, side = Math.min(iw, ih);
        const sx = (iw - side) / 2, sy = ih > iw ? (ih - side) * 0.3 : (ih - side) / 2;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, side, side, fruit.x - r, fruit.y - r, size, size);
        // 玻璃球高光
        const gloss = ctx.createRadialGradient(
          fruit.x - r * 0.35, fruit.y - r * 0.4, r * 0.05,
          fruit.x, fruit.y, r * 1.15
        );
        gloss.addColorStop(0, 'rgba(255,255,255,0.34)');
        gloss.addColorStop(0.35, 'rgba(255,255,255,0)');
        gloss.addColorStop(1, 'rgba(50, 45, 110, 0.16)');
        ctx.fillStyle = gloss;
        ctx.fillRect(fruit.x - r, fruit.y - r, size, size);
        ctx.restore();

        // 白色内圈 + 等级色外圈
        ctx.beginPath();
        ctx.arc(fruit.x, fruit.y, Math.max(0, r - 1.8), 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.96)';
        ctx.lineWidth = Math.max(2, r * 0.08);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(fruit.x, fruit.y, Math.max(0, r - 0.8), 0, Math.PI * 2);
        ctx.strokeStyle = fruit.color;
        ctx.lineWidth = Math.max(1.5, r * 0.055);
        ctx.stroke();

        // 左上角弧形反光
        ctx.beginPath();
        ctx.arc(fruit.x, fruit.y, r * 0.76, -Math.PI * 0.86, -Math.PI * 0.46);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = Math.max(1.4, r * 0.055);
        ctx.lineCap = 'round';
        ctx.stroke();
      } else {
        this.drawDefaultFruit(fruit, r);
      }

      // 肉鸽模式：球携带的技能以彩色圆徽章环绕在球身上（颜色=稀有度）
      if (this.isRogue() && Array.isArray(fruit.skills) && fruit.skills.length) {
        const skills = fruit.skills.slice();
        const n = skills.length;
        const chipR = clamp(r * (n > 4 ? 0.17 : 0.2), 5.5, 10);
        const arcR = Math.max(r - chipR * 0.9, r * 0.5);
        for (let i = 0; i < n; i++) {
          const skill = skills[i];
          const def = ROGUE_SKILL_DEFS[skill && skill.id];
          if (!def) continue;
          const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
          const bx = fruit.x + Math.cos(ang) * arcR;
          const by = fruit.y + Math.sin(ang) * arcR;
          const meta = ROGUE_RARITY_META[def.rarity] || ROGUE_RARITY_META.normal;
          ctx.beginPath();
          ctx.arc(bx, by, chipR, 0, Math.PI * 2);
          ctx.fillStyle = meta.color;
          ctx.fill();
          ctx.lineWidth = Math.max(1.2, chipR * 0.2);
          ctx.strokeStyle = 'rgba(255,255,255,0.95)';
          ctx.stroke();
          ctx.fillStyle = '#fff';
          ctx.font = `700 ${Math.max(7, chipR * 1.15)}px ${this.FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(def.char, bx, by + 0.5);
        }
      }

      // 肉鸽模式：缩小到极限的迷你球带金色虚线圈与「迷」标记
      if (this.isRogue() && this.fruitIsMini(fruit)) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(fruit.x, fruit.y, r + 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 208, 80, 0.95)';
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        const badgeR = clamp(r * 0.34, 5, 8);
        const bx = fruit.x + r * 0.68;
        const by = fruit.y - r * 0.68;
        ctx.beginPath();
        ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
        ctx.fillStyle = '#f0a500';
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = `700 ${Math.max(7, badgeR * 1.15)}px ${this.FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('迷', bx, by + 0.5);
        ctx.restore();
      }
    }

    drawDefaultFruit(fruit, r) {
      const ctx = this.ctx;
      const rr = r || fruit.radius;
      const g = ctx.createRadialGradient(fruit.x - rr * 0.3, fruit.y - rr * 0.35, rr * 0.1, fruit.x, fruit.y, rr);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.25, fruit.color);
      g.addColorStop(1, fruit.color);
      ctx.beginPath();
      ctx.arc(fruit.x, fruit.y, rr, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(2, rr * 0.08);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(fruit.x - rr * 0.3, fruit.y - rr * 0.3, rr * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fill();
    }

    gameLoop(timestamp) {
      // 循环始终保持运行（只有一条），暂停 / 弹窗关闭时只是跳过物理更新
      requestAnimationFrame(this.boundLoop);
      const dt = Math.max(0, Math.min(100, timestamp - this.lastFrameTime));
      this.lastFrameTime = timestamp;
      if (!this.isOpen()) { this.acc = 0; return; }
      if (this.levelsReady && !this.gameOver) {
        this.saveAccum = (this.saveAccum || 0) + dt;
        if (this.saveAccum >= 1500) {
          this.saveAccum = 0;
          this.saveGame();
        }
      }
      const sharedOverlay = window.LidoushaLeaderboard && typeof window.LidoushaLeaderboard.hasOverlay === 'function' && window.LidoushaLeaderboard.hasOverlay();
      if (this.levelsReady && !this.gameOver && !this.isPaused && !sharedOverlay
        && !(this.chooseModal && !this.chooseModal.hidden) && !(this.lbModal && !this.lbModal.hidden)) {
        this.runTimeMs = Math.max(0, Number(this.runTimeMs) || 0) + dt;
      }
      // 肉鸽模式达到 22,966,160 分上限后自动结算，避免无限刷分
      if (this.isRogue() && !this.gameOver && !this.resultShown && this.levelsReady && this.score >= ROGUE_MAX_SCORE) {
        this.gameOver = true;
        this.finishGame();
        return;
      }
      const blocked = (this.chooseModal && !this.chooseModal.hidden) || (this.lbModal && !this.lbModal.hidden) || (this.cardModal && !this.cardModal.hidden) || sharedOverlay;
      if (!this.isPaused && !this.gameOver && !blocked) {
        this.acc += dt;
        let steps = 0;
        while (this.acc >= this.STEP && !this.gameOver && steps < 5) {
          this.update(this.STEP);
          this.acc -= this.STEP;
          steps++;
        }
        if (steps >= 5) this.acc = 0;
      } else {
        this.acc = 0;
      }
      this.draw();
    }
  }

  // 注意：不能等到 window.load 才注册钩子。首次访问时页面图片/字体还没缓存完，
  // 用户可能在 load 之前就点击游戏卡片，弹窗已打开但 open() 从未被调用，
  // 会停留在未挑图的空面板（所有表情名为「—」），只能刷新。defer 脚本执行时 DOM 已就绪，
  // 这里立即初始化并注册钩子；若弹窗已经提前打开，再补通知一次。
  function bootMergeGame() {
    if (window.__mergeGame) return;
    const game = new PandaMergeGame();
    window.__mergeGame = game;
    window.__gameHooks = window.__gameHooks || {};
    window.__gameHooks.merge = (action) => {
      if (action === 'open') game.open();
      else if (action === 'close') game.onClose();
    };
    if (typeof window.__gameHookReady === 'function') {
      window.__gameHookReady('merge');
    } else if (window.__gameModal && typeof window.__gameModal.current === 'function' && window.__gameModal.current() === 'merge') {
      game.open();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootMergeGame, { once: true });
  else bootMergeGame();
})();
