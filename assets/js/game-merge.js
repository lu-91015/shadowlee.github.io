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

  /**
   * 每局随机挑等级用的表情，并排除“长得太像”的：
   *  - 只用非 gif（canvas 只画 gif 第一帧，几张 gif 第一帧几乎一样）
   *  - 同名编号变体算相似，例如「妈妈（1）」和「妈妈（2）」
   *  - 图像相似度：按球里实际显示的正方形裁切，算 64 位 dHash（轮廓）+ 4×4 色块（配色），
   *    dHash 差 ≤ 14 位，或差 ≤ 19 位且配色接近，就算相似（比离线校准的 12 / 16 多留了一点余量，
   *    因为浏览器缩图和离线算的有细微差别）。表情库里有同一张图换名重复上传的，也会被排除
   *  - 大半是白底文字的截图（近白像素 > 76%）不用，裁成圆以后看不清
   * 阈值是用站内 146 张非 gif 表情离线校准的：模拟 2000 局都能挑满 11 张，平均只需检查约 12 张图。
   * 特征算过一次会缓存，图片也会被浏览器缓存，第二局开始几乎不用再下载。
   */
  const LevelPicker = (() => {
    const cache = new Map();   // file -> Promise<{ img, dh, grid, white } | null>
    const cv = document.createElement('canvas');
    const cx = cv.getContext('2d', { willReadFrequently: true });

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

    function features(item) {
      if (cache.has(item.file)) return cache.get(item.file);
      const p = new Promise((resolve) => {
        const img = new Image();
        const done = (ok) => {
          if (!ok) return resolve(null);
          try {
            const d9 = sample(img, 9, 8);
            const dh = [];
            for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) dh.push(gray(d9, (r * 9 + c) * 4) > gray(d9, (r * 9 + c + 1) * 4) ? 1 : 0);
            const d4 = sample(img, 4, 4);
            const grid = [];
            for (let k = 0; k < 16; k++) grid.push(d4[k * 4], d4[k * 4 + 1], d4[k * 4 + 2]);
            const d32 = sample(img, 32, 32);
            let white = 0;
            for (let k = 0; k < 1024; k++) if (gray(d32, k * 4) > 235) white++;
            resolve({ img, dh, grid, white: white / 1024 });
          } catch (e) {
            resolve({ img, dh: null, grid: null, white: 0 });   // 读不了像素就当作不相似
          }
        };
        img.onload = () => done(true);
        img.onerror = () => done(false);
        setTimeout(() => done(img.complete && img.naturalWidth > 0), 6000);
        img.src = `${base}/assets/images/emotes/${item.file}`;
      });
      cache.set(item.file, p);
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
      // 按随机顺序逐张检查；每次并行预取后面几张，减少等待
      for (let i = 0; i < items.length && chosen.length < randomCount; i++) {
        for (let k = 1; k <= 4 && i + k < items.length; k++) features(items[i + k]);
        const f = await features(items[i]);
        if (!f) continue;
        const cand = { file: items[i].file, name: items[i].name, img: f.img, f };
        if (f.white > 0.76 || chosen.some(c => similar(c, cand))) { skipped.push(cand); continue; }
        chosen.push(cand);
      }
      // 极端情况（表情太少）：放宽条件，用被跳过的补齐
      while (chosen.length < randomCount && skipped.length) chosen.push(skipped.shift());
      while (chosen.length < randomCount) chosen.push({ file: '', name: '', img: null });
      // 固定阶（如第 12 阶嚼大果）不参与随机挑选，放在最后
      const tail = [];
      for (const item of fixed) {
        const f = await features(item);
        tail.push({ file: item.file, name: item.name || '', img: f ? f.img : null, f });
      }
      return chosen.concat(tail);
    }

    return { pick };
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
      try {
        this.highScore = parseInt(localStorage.getItem('panda_merge_high_score') || '0', 10) || 0;
      } catch (e) { this.highScore = 0; }

      this.merges = 0;
      this.maxType = 0;
      this.drops = 0;
      this.energy = 0;
      this.MAX_ENERGY = 5;
      this.ENERGY_PER = 20;
      this.queued = undefined;

      this.skillMode = null;     // 'remove' | 'swap' | null
      this.swapFirst = null;
      this.pointer = null;
      this.skillCosts = { choose: 1, remove: 4, shake: 3, swap: 2 };

      this.lastDropTime = 0;
      this.DROP_COOLDOWN = 450;   // 两次掉落之间的最短间隔（毫秒）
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

      // 物理参数调柔：重力略轻、弹性更低、限制最大速度，避免球被弹飞
      this.gravity = 0.15;
      this.friction = 0.22;
      this.maxSpeedX = 7;
      this.maxSpeedY = 13;
      this.dropZoneHeight = 100;

      this.bgCanvas = this.makeBackgroundCanvas();

      this.bindUI();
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

    bindUI() {
      const clickSound = () => { if (window.__gameSound) window.__gameSound.play('click'); };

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
        if (this.skillMode) return;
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
        if (this.isPaused) { this.togglePause(); return; }
        if (!this.levelsReady) return;
        if (this.skillMode) { this.handleSkillClick(p); return; }
        this.dropFruit();
      });

      // 键盘：方向键瞄准 / 空格掉落 / P 暂停 / R 重开 / Esc 取消技能
      window.addEventListener('keydown', (e) => {
        if (!this.isOpen()) return;
        const chooseOpen = this.chooseModal && !this.chooseModal.hidden;
        const lbOpen = this.lbModal && !this.lbModal.hidden;
        if (e.key === 'Escape' && (chooseOpen || lbOpen || this.skillMode)) {
          if (chooseOpen) this.closeChoose();
          else if (lbOpen) this.lbModal.hidden = true;
          else this.cancelSkill();
          e.preventDefault();
          e.stopPropagation();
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
        if (!this.gameOver && !this.isPaused && this.resultModal && this.resultModal.hidden) {
          this.togglePause();
        }
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.isOpen() && !this.gameOver && !this.isPaused) {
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
      this.skillMode = null;
      this.swapFirst = null;
      this.updateSkillBanner();
      if (this.chooseModal) this.chooseModal.hidden = true;
      if (this.lbModal) this.lbModal.hidden = true;
      if (this.resultModal) this.resultModal.hidden = true;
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
      this.nextFruitX = this.containerWidth / 2;
      if (this.resultModal) this.resultModal.hidden = true;
      if (this.chooseModal) this.chooseModal.hidden = true;
      if (this.lbModal) this.lbModal.hidden = true;
      if (this.feedbackEl) { this.feedbackEl.hidden = true; this.feedbackEl.textContent = ''; }
      this.updateSkillBanner();
      this.updateEnergy();
      this.createNextFruit();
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
      return {
        v: 1,
        ts: Date.now(),
        levels: this.emoteTypes.map(t => ({ file: t.file || '', name: t.name || '' })),
        score: this.score,
        merges: this.merges,
        maxType: this.maxType,
        drops: this.drops,
        energy: this.energy,
        queued: this.queued,
        nextFruit: { type: this.nextFruit.type, x: this.nextFruit.x },
        fruits: this.fruits
          .filter(f => !f.toRemove)
          .map(f => ({
            type: f.type,
            x: Math.round(f.x * 100) / 100,
            y: Math.round(f.y * 100) / 100,
            vx: Math.round((f.vx || 0) * 100) / 100,
            vy: Math.round((f.vy || 0) * 100) / 100,
          })),
      };
    }

    readSavedGame() {
      try {
        const raw = localStorage.getItem(MERGE_SAVE_KEY);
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
      try { localStorage.removeItem(MERGE_SAVE_KEY); } catch (e) {}
    }

    saveGame() {
      if (!this.levelsReady || this.gameOver || this.restoring) return;
      if (this.score <= 0 && this.fruits.length === 0 && this.drops === 0) return;
      const data = this.serializeSavedGame();
      if (!data) return;
      try {
        localStorage.setItem(MERGE_SAVE_KEY, JSON.stringify(data));
        this.savedAt = new Date();
        this.updateSaveStatus(true);
      } catch (e) {}
    }

    loadSavedImages(levels) {
      return Promise.all(levels.map((item) => new Promise((resolve) => {
        const file = item && item.file;
        if (!file) { resolve(null); return; }
        const img = new Image();
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          resolve(ok ? img : null);
        };
        img.onload = () => finish(true);
        img.onerror = () => finish(false);
        setTimeout(() => finish(img.complete && img.naturalWidth > 0), 6000);
        img.src = `${base}/assets/images/emotes/${file}`;
      })));
    }

    open() {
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
        const nfType = clamp(Math.trunc(Number(data.nextFruit.type)) || 0, 0, this.emoteTypes.length - 1);
        const nt = this.emoteTypes[nfType];
        const savedX = Number(data.nextFruit.x);
        const nextX = Number.isFinite(savedX) ? clamp(savedX, nt.radius, this.containerWidth - nt.radius) : this.containerWidth / 2;
        this.nextFruitX = nextX;
        this.nextFruit = { type: nfType, x: nextX, y: 54, vx: 0, vy: 0, radius: nt.radius, color: nt.color, pop: 0 };
        const now = performance.now();
        this.fruits = data.fruits.map((f) => {
          if (!f || !Number.isFinite(Number(f.type))) return null;
          const ti = Math.trunc(Number(f.type));
          if (ti < 0 || ti >= this.emoteTypes.length) return null;
          const tt = this.emoteTypes[ti];
          let x = Number(f.x);
          let y = Number(f.y);
          if (!Number.isFinite(x)) x = this.containerWidth / 2;
          if (!Number.isFinite(y)) y = this.containerHeight / 2;
          x = clamp(x, tt.radius, this.containerWidth - tt.radius);
          y = clamp(y, tt.radius, this.containerHeight - tt.radius);
          return {
            type: ti,
            x,
            y,
            vx: clamp(Number(f.vx) || 0, -this.maxSpeedX, this.maxSpeedX),
            vy: clamp(Number(f.vy) || 0, -this.maxSpeedY, this.maxSpeedY),
            radius: tt.radius,
            color: tt.color,
            pop: 0,
            bornAt: now - 2000,
          };
        }).filter(Boolean);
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
        if (this.feedbackEl) { this.feedbackEl.hidden = true; this.feedbackEl.textContent = ''; }
        this.updateSkillBanner();
        this.updateEnergy();
        this.updateNextHud();
        this.updateHud();
        this.renderAtlas();
        this.savedAt = new Date();
        this.updateSaveStatus(true);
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
      let top = this.getBoardTopType();
      if (typeof extraType === 'number' && extraType > top) top = extraType;
      // 按当前场上拥有的最高阶豆沙计算：第 4 阶起 ×2，之后每高一阶再 ×2；删除高阶球会立刻降低倍率
      const steps = Math.max(0, top - 2);
      return Math.pow(2, steps);
    }

    updateHud() {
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
      if (!this.skillMode) {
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
      this.nextFruitX = clamp(this.nextFruitX, type.radius, this.containerWidth - type.radius);
      this.nextFruit = {
        type: fruitIndex,
        x: this.nextFruitX,
        y: 54,
        vx: 0,
        vy: 0,
        radius: type.radius,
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
      if (this.skillMode || !this.nextFruit || this.gameOver || this.isPaused) return;
      const r = this.nextFruit.radius;
      this.nextFruitX = clamp(this.nextFruitX + dx, r, this.containerWidth - r);
      this.nextFruit.x = this.nextFruitX;
    }

    dropFruit() {
      if (this.gameOver || !this.nextFruit || this.isPaused || !this.levelsReady || this.skillMode) return;
      const now = performance.now();
      if (now - this.lastDropTime < this.DROP_COOLDOWN) return;
      this.lastDropTime = now;
      const held = this.nextFruit;
      this.fruits.push({
        type: held.type,
        x: held.x,
        y: held.y,
        vx: 0,
        vy: 1,
        radius: held.radius,
        color: held.color,
        pop: 0,
        bornAt: now,
      });
      this.createNextFruit();
      this.drops++;
      if (this.drops % this.ENERGY_PER === 0 && this.energy < this.MAX_ENERGY) {
        this.energy = Math.min(this.MAX_ENERGY, this.energy + 1);
        this.playSound('energy');
        this.showToast('豆沙能量 +1！');
      }
      this.playSound('drop');
      this.updateEnergy();
      this.updateHud();
      this.saveGame();
    }

    togglePause() {
      if (this.gameOver) return;
      this.isPaused = !this.isPaused;
      if (this.isPaused && this.skillMode) {
        this.skillMode = null;
        this.swapFirst = null;
        this.updateSkillBanner();
        this.updateEnergy();
      }
      gameLogger.info(this.isPaused ? '游戏暂停' : '游戏继续');
    }

    // ---------- 技能 ----------
    useSkill(name) {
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

    cancelSkill() {
      if (!this.skillMode) return;
      this.skillMode = null;
      this.swapFirst = null;
      this.playSound('cancel');
      this.updateSkillBanner();
      this.updateEnergy();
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

    finishGame() {
      if (this.resultShown) return;
      this.resultShown = true;
      this.clearSavedGame();
      this.savedAt = null;
      if (this.saveStatusEl) {
        this.saveStatusEl.textContent = '本局已结束，自动保存已清除';
        this.saveStatusEl.classList.remove('saved');
      }
      if (this.score > this.highScore) {
        this.highScore = this.score;
        this.newRecord = true;
        try { localStorage.setItem('panda_merge_high_score', String(this.highScore)); } catch (e) {}
      } else {
        this.newRecord = false;
      }
      this.skillMode = null;
      this.swapFirst = null;
      this.updateSkillBanner();
      this.playSound('gameover');
      if (window.__gameModal && window.__gameModal.refreshBest) window.__gameModal.refreshBest();
      this.updateHud();
      this.updateEnergy();
      this.showResult();
      gameLogger.warning('游戏结束');
    }

    showResult() {
      if (!this.resultModal) return;
      const tier = this.emoteTypes[this.maxType];
      if (this.resultScoreEl) this.resultScoreEl.textContent = String(this.score);
      if (this.resultMergesEl) this.resultMergesEl.textContent = String(this.merges);
      if (this.resultBestEl) this.resultBestEl.textContent = String(this.highScore);
      if (this.resultTierEl) this.resultTierEl.textContent = (tier && tier.name) || '—';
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
        res = await LB.submit('merge', {
          name: clean,
          score: this.score,
          extra: { tier: (this.emoteTypes[this.maxType] && this.emoteTypes[this.maxType].name) || '', merges: this.merges },
        });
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
        LB.openLeaderboard('merge');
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
        result = LB ? await LB.list('merge', this.lbScope) : { entries: [], remote: false, error: '排行榜组件未加载' };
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
        fruit.vx = clamp(fruit.vx * 0.992, -this.maxSpeedX, this.maxSpeedX);
        fruit.vy = clamp(fruit.vy + this.gravity, -this.maxSpeedY, this.maxSpeedY);
        fruit.x += fruit.vx;
        fruit.y += fruit.vy;

        if (fruit.x - fruit.radius < this.containerLeft) {
          fruit.x = this.containerLeft + fruit.radius;
          fruit.vx *= -this.friction;
        } else if (fruit.x + fruit.radius > this.containerRight) {
          fruit.x = this.containerRight - fruit.radius;
          fruit.vx *= -this.friction;
        }

        // 封顶：顶部也作为边界，避免球被挤到画布外
        if (fruit.y - fruit.radius < 0) {
          fruit.y = fruit.radius;
          if (fruit.vy < 0) fruit.vy *= -this.friction;
        }

        if (fruit.y + fruit.radius > this.containerBottom) {
          fruit.y = this.containerBottom - fruit.radius;
          fruit.vy *= -this.friction;
          fruit.vx *= this.friction;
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

              if (fruitA.type < this.emoteTypes.length - 1) {
                const newType = fruitA.type + 1;
                const target = this.emoteTypes[newType];
                fruitA.toRemove = true;
                fruitB.toRemove = true;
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
              } else {
                // 两只终极形态相遇：双沙合璧，直接消失并加分
                const target = this.emoteTypes[fruitA.type];
                const topBefore = this.getBoardTopType();
                fruitA.toRemove = true;
                fruitB.toRemove = true;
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
      const blocked = (this.chooseModal && !this.chooseModal.hidden) || (this.lbModal && !this.lbModal.hidden) || sharedOverlay;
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

  window.addEventListener('load', () => {
    const game = new PandaMergeGame();
    window.__mergeGame = game;
    window.__gameHooks = window.__gameHooks || {};
    window.__gameHooks.merge = (action) => {
      if (action === 'open') game.open();
      else if (action === 'close') game.onClose();
    };
  });
})();
