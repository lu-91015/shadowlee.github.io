/**
 * 熊猫老虎机 - 三种难度（新增动态符号赔率 / 热门符号 / 连败保底免费旋转）
 * 初始 500 分，攒到 1000 分通关。每局从全部表情里随机抽一个小图池，转轴只从图池里出图。
 * 增加随机性：每局每个符号会随机获得 灰框×0.8 / 普通×1.0 / 金框×1.25 的赔率档，
 * 并随机指定一个“热门符号”（命中再 ×1.5）；符号权重也和档位挂钩（高赔率更难摇到）。
 * 难度：扩大图池并下调赔率；连败 4 次触发一次保底免费旋转，单次中奖也有小概率送免费旋转。
 */
(function () {
  'use strict';
  const base = (window.SITE_BASE || '/').replace(/\/$/, '');

  window.addEventListener('load', () => {
    const META = window.EMOTE_META || { items: [] };
    const all = META.items.filter(i => i.file && !i.file.toLowerCase().endsWith('.gif'));
    if (all.length < 2) return;

    const reelsRoot = document.getElementById('slot-reels');
    const scoreEl = document.getElementById('slot-score');
    const betEl = document.getElementById('slot-bet');
    const spinBtn = document.getElementById('slot-spin');
    const resetBtn = document.getElementById('slot-reset');
    const resultEl = document.getElementById('slot-result');
    const poolEl = document.getElementById('slot-pool');
    const payEl = document.getElementById('slot-paytable');
    const modeBtns = document.querySelectorAll('.slot-mode');
    if (!reelsRoot || !spinBtn || !scoreEl) return;
    const setNum = (el, v) => (window.__gameModal ? window.__gameModal.setNum(el, v) : (el.textContent = v));

    const START_SCORE = 500;
    const TARGET = 1000;
    const FREE_SPIN_CHANCE = 0.12;   // 中奖后额外送一次免费旋转
    const PITY_LOSSES = 4;           // 连败 N 次后下次免费
    const TIER_FACTORS = [0.8, 1.0, 1.25];
    const TIER_COLORS = { 0.8: '#9aa7bd', 1.0: 'transparent', 1.25: '#ffd76a' };
    const HOT_MULT = 1.5;

    // pays: [判断函数(各图出现次数, 从大到小), 名称, 返还倍数]，按从高到低匹配
    const MODES = {
      easy: {
        reels: 3, pool: 6, bet: 25,
        pays: [
          [c => c[0] === 3, '三个相同', 13],
          [c => c[0] === 2, '两个相同', 1.4],
        ],
      },
      normal: {
        reels: 4, pool: 7, bet: 30,
        pays: [
          [c => c[0] === 4, '四个相同', 30],
          [c => c[0] === 3, '三个相同', 3.5],
          [c => c[0] === 2 && c[1] === 2, '两对', 2],
          [c => c[0] === 2, '一对', 0.7],
        ],
      },
      hard: {
        reels: 5, pool: 8, bet: 40,
        pays: [
          [c => c[0] === 5, '五个相同', 130],
          [c => c[0] === 4, '四个相同', 13],
          [c => c[0] === 3 && c[1] === 2, '三带二', 4.3],
          [c => c[0] === 3, '三个相同', 2.2],
          [c => c[0] === 2 && c[1] === 2, '两对', 0.95],
          [c => c[0] === 2, '一对', 0.38],
        ],
      },
    };

    const MODE_LABELS = { easy: '简单', normal: '普通', hard: '困难' };
    const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const symbolSrc = (s) => {
      const a = ((window.EMOTE_MERGE_META || {}).assets || {})[s.file];
      return `${base}/assets/images/emotes/${a && a.t ? a.t : s.file}`;
    };
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const esc = (t) => String(t || '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

    function samplePool(n) {
      const copy = all.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy.slice(0, Math.min(n, copy.length));
    }

    let mode = 'easy';
    let score = START_SCORE;
    let isSpinning = false;
    let finished = false;
    let reels = [];
    let pool = [];
    let round = 0; // 每次重开 +1，用来作废还在转的上一局

    // 每局随机的符号修正
    let symbolTiers = {};   // file -> 0.8 / 1.0 / 1.25
    let symbolWeights = {}; // file -> 权重（高赔率档更难摇到）
    let hotFile = null;     // 本轮热门符号，命中额外 ×1.5
    let lossStreak = 0;     // 连败计数，达 PITY_LOSSES 后下次免费
    let freeSpin = false;   // 下一次旋转是否免费
    let spinsDone = 0;

    function fmtMult(m) {
      const n = Math.round(m * 100) / 100;
      return '×' + (Number.isInteger(n) ? n : n.toFixed(2).replace(/0$/, ''));
    }

    function initRoundModifiers() {
      symbolTiers = {};
      symbolWeights = {};
      const n = pool.length;
      // 随机分配档位：保证至少一个金框和灰框（图池足够大时）
      const tiers = Array.from({ length: n }, () => rand(TIER_FACTORS));
      if (n >= 3) {
        const gold = Math.floor(Math.random() * n);
        let grey = Math.floor(Math.random() * n);
        if (grey === gold) grey = (grey + 1) % n;
        tiers[gold] = 1.25;
        tiers[grey] = 0.8;
        if (!tiers.some(t => t === 1.0)) tiers[(gold + 1 + (grey === (gold + 2) % n ? 1 : 0)) % n] = 1.0;
      }
      pool.forEach((s, i) => {
        const t = tiers[i];
        symbolTiers[s.file] = t;
        // 灰框便宜但常见，金框贵但稀有
        symbolWeights[s.file] = t === 0.8 ? 1.3 : t === 1.25 ? 0.72 : 1.0;
      });
      hotFile = rand(pool).file;
    }

    function pickWeighted() {
      let total = 0;
      for (const s of pool) total += symbolWeights[s.file] || 1;
      let r = Math.random() * total;
      for (const s of pool) {
        r -= symbolWeights[s.file] || 1;
        if (r <= 0) return s;
      }
      return pool[pool.length - 1];
    }

    function renderInfo() {
      const cfg = MODES[mode];
      poolEl.innerHTML = pool.map(s => {
        const tier = symbolTiers[s.file] || 1;
        const hot = s.file === hotFile;
        const ring = hot ? '#ff8fb3' : TIER_COLORS[tier];
        const tips = [
          `${s.name}`,
          tier > 1 ? '金框 ×1.25' : tier < 1 ? '灰框 ×0.8' : '普通 ×1.0',
          hot ? '热门 ×1.5' : '',
        ].filter(Boolean).join(' · ');
        const style = ring && ring !== 'transparent'
          ? ` style="box-shadow:0 0 0 2px ${ring};border-radius:8px"`
          : '';
        return `<img src="${esc(symbolSrc(s))}" alt="${esc(s.name)}" title="${esc(tips)}"${style}>`;
      }).join('');
      const paysHtml = cfg.pays.map(([, name, mult], i) =>
        `<tr data-i="${i}"><td>${name}</td><td>${fmtMult(mult)}</td></tr>`).join('');
      const hotName = (pool.find(s => s.file === hotFile) || {}).name || '';
      const legend =
        `<tr><td>其他</td><td>×0</td></tr>` +
        `<tr><td>金框符号</td><td>×1.25</td></tr>` +
        `<tr><td>灰框符号</td><td>×0.8</td></tr>` +
        `<tr data-i="hot"><td>热门${hotName ? `「${esc(hotName)}」` : ''}</td><td>×1.5</td></tr>`;
      payEl.innerHTML = paysHtml + legend;
      setNum(betEl, cfg.bet);
    }

    function buildReels() {
      const count = MODES[mode].reels;
      reelsRoot.innerHTML = Array.from({ length: count }, (_, i) =>
        `<div class="slot-reel"><img id="slot-r${i}" src="${esc(symbolSrc(pool[i % pool.length]))}" alt=""></div>`
      ).join('');
      reels = Array.from({ length: count }, (_, i) => document.getElementById(`slot-r${i}`));
    }

    function setResult(html, cls) {
      resultEl.innerHTML = html;
      resultEl.className = 'slot-result' + (cls ? ' ' + cls : '');
    }

    function setMode(name) {
      if (isSpinning || !MODES[name]) return;
      mode = name;
      modeBtns.forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-mode') === name));
      resetGame();
    }

    function resetGame() {
      round++;
      isSpinning = false;
      finished = false;
      score = START_SCORE;
      pool = samplePool(MODES[mode].pool);
      lossStreak = 0;
      freeSpin = false;
      spinsDone = 0;
      initRoundModifiers();
      setNum(scoreEl, score);
      setResult('点“旋转”开始');
      spinBtn.disabled = false;
      spinBtn.textContent = '旋转';
      buildReels();
      renderInfo();
    }

    function calcOutcome(results) {
      const cfg = MODES[mode];
      const counts = {};
      results.forEach(s => { counts[s.file] = (counts[s.file] || 0) + 1; });
      const c = Object.values(counts).sort((a, b) => b - a).concat([0]);
      const idx = cfg.pays.findIndex(([test]) => test(c));
      const baseMult = idx >= 0 ? cfg.pays[idx][2] : 0;
      const name = idx >= 0 ? cfg.pays[idx][1] : '';
      // 中奖的图（出现次数 ≥ 2）
      const hitFiles = new Set(Object.keys(counts).filter(f => counts[f] >= 2));
      let tierMult = 1;
      let hotHit = false;
      if (idx >= 0 && hitFiles.size) {
        tierMult = Array.from(hitFiles).reduce((s, f) => s + (symbolTiers[f] || 1), 0) / hitFiles.size;
        hotHit = hitFiles.has(hotFile);
      }
      const hotMult = hotHit ? HOT_MULT : 1;
      const mult = baseMult * tierMult * hotMult;
      const back = Math.round(cfg.bet * mult);
      const detail = [];
      if (idx >= 0 && Math.abs(tierMult - 1) > 0.001) detail.push(`符号${fmtMult(tierMult)}`);
      if (hotHit) detail.push('热门命中');
      return {
        idx,
        name,
        baseMult,
        mult,
        back,
        detail: detail.join('，'),
        hitFiles,
        win: idx >= 0,
      };
    }

    async function spinReel(el, ticks, myRound) {
      el.parentElement.classList.add('spinning');
      for (let i = 0; i < ticks; i++) {
        if (myRound !== round) return null;
        el.src = symbolSrc(pickWeighted());
        await sleep(60);
      }
      const final = pickWeighted();
      el.src = symbolSrc(final);
      el.parentElement.classList.remove('spinning');
      return final;
    }

    function markClear() {
      try {
        const list = JSON.parse(localStorage.getItem('slot_clears') || '[]');
        if (!list.includes(mode)) list.push(mode);
        localStorage.setItem('slot_clears', JSON.stringify(list));
      } catch (e) {}
    }

    function showRoundResult(cleared) {
      const LB = window.LidoushaLeaderboard;
      if (!LB || typeof LB.showResult !== 'function') return;
      const modeName = MODE_LABELS[mode] || mode;
      LB.showResult({
        game: 'slot',
        heading: cleared ? '通关啦！' : '分数用完了',
        badge: `${modeName} · ${cleared ? '通关' : '结束'}`,
        icon: '🎰',
        score,
        stats: [
          { label: '最终得分', value: score },
          { label: '难度', value: modeName },
          { label: '旋转次数', value: spinsDone },
          { label: cleared ? '达成目标' : '还差', value: cleared ? TARGET : Math.max(0, TARGET - score) },
        ],
        extra: { label: `${modeName} · ${cleared ? '通关' : '未通关'}`, mode: modeName, cleared },
        onRestart: resetGame,
      });
    }

    async function spin() {
      if (isSpinning || finished) return;
      const cfg = MODES[mode];
      const useFree = freeSpin;
      if (!useFree && score < cfg.bet) {
        setResult('分数不够转一次了，点“重开”再来', 'lose');
        return;
      }

      isSpinning = true;
      const myRound = round;
      freeSpin = false;
      spinsDone++;
      let cost = 0;
      if (!useFree) {
        cost = cfg.bet;
        score -= cost;
      }
      setNum(scoreEl, score);
      setResult(useFree ? '免费旋转！' : `−${cfg.bet}…`);
      spinBtn.disabled = true;
      reels.forEach(r => r.parentElement.classList.remove('hit'));
      payEl.querySelectorAll('tr').forEach(tr => tr.classList.remove('hit'));

      // 各轴同时开始转，依次停下
      const results = await Promise.all(reels.map((el, i) => spinReel(el, 10 + i * 5, myRound)));
      if (myRound !== round) return; // 转动途中重开 / 关闭了，丢弃这次结果

      const out = calcOutcome(results);
      score += out.back;
      setNum(scoreEl, score);
      let bonusNote = '';
      if (out.win) {
        lossStreak = 0;
        results.forEach((s, i) => { if (out.hitFiles.has(s.file)) reels[i].parentElement.classList.add('hit'); });
        // 仅高亮基础赔付行（赔率表前 N 行），其余行是图例
        const row = payEl.querySelector(`tr[data-i="${out.idx}"]`);
        if (row) row.classList.add('hit');
        if (hotFile && out.hitFiles.has(hotFile)) {
          const hotRow = payEl.querySelector('tr[data-i="hot"]');
          if (hotRow) hotRow.classList.add('hit');
        }
        if (Math.random() < FREE_SPIN_CHANCE) {
          freeSpin = true;
          bonusNote = ' · <b>获得免费旋转</b>';
        }
      } else {
        lossStreak++;
        if (lossStreak >= PITY_LOSSES) {
          freeSpin = true;
          lossStreak = 0;
          bonusNote = ' · <b>保底：下次免费旋转</b>';
        }
      }

      const prefix = useFree ? '<b>免费旋转</b> · ' : '';
      if (out.win) {
        const net = out.back - cost;
        const sign = net >= 0 ? '+' : '−';
        const detail = out.detail ? `（${out.detail}）` : '';
        const tail = useFree ? `返还 <b>+${out.back}</b>` : `${sign}${Math.abs(net)}`;
        setResult(`${prefix}${out.name}${detail}，<b>${tail}</b>${bonusNote}`, 'win');
      } else {
        setResult(`${prefix}没有相同${bonusNote}`, 'lose');
      }

      if (score >= TARGET) {
        finished = true;
        markClear();
        setResult(`到 ${TARGET} 分了，<b>通关！</b>`, 'win');
        spinBtn.textContent = '已通关';
        showRoundResult(true);
      } else if (score < cfg.bet && !freeSpin) {
        finished = true;
        setResult('分数用完了，点“重开”再来一局', 'lose');
        spinBtn.textContent = '结束';
        showRoundResult(false);
      } else {
        spinBtn.disabled = false;
        spinBtn.textContent = freeSpin ? '免费旋转' : '旋转';
      }
      isSpinning = false;
    }

    modeBtns.forEach(btn => {
      btn.addEventListener('click', () => setMode(btn.getAttribute('data-mode')));
    });
    spinBtn.addEventListener('click', spin);
    resetBtn.addEventListener('click', resetGame);

    resetGame();

    window.__gameHooks.slot = (action) => {
      if (action === 'open' || action === 'close') resetGame();
    };
  });
})();
