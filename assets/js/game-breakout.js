/**
 * 熊猫打砖块 - 经典 Breakout（新增随机砖块类型、连锁炸弹、道具掉落与多球）
 * 球是一只熊猫，挡板是一根竹子；普通砖 10 分，熊猫砖 30 分，硬砖（两击）25 分，炸弹砖 20 分并炸掉周围 8 格。
 * 每关砖块布局仍随机；关卡越高硬砖/炸弹砖越多、球速越快。
 * 打碎砖块有概率掉落道具：↔ 加宽挡板 / ×3 多球 / ❄ 减速 / ♥ 加命，移动挡板接住生效。
 */
(function () {
  'use strict';

  window.addEventListener('load', () => {
    const canvas = document.getElementById('breakout-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const scoreEl = document.getElementById('breakout-score');
    const levelEl = document.getElementById('breakout-level');
    const livesEl = document.getElementById('breakout-lives');
    const bestEl = document.getElementById('breakout-best');
    const GM = window.__gameModal || {};
    const FONT = GM.FONT || 'sans-serif';
    const setNum = (el, v) => { if (!el) return; if (GM.setNum) GM.setNum(el, v); else el.textContent = v; };

    const W = canvas.width, H = canvas.height;
    const PADDLE_W_BASE = 96, PADDLE_H = 16, PADDLE_Y = H - 50;
    const BALL_R = 11, BALL_SPEED_BASE = 4.2;
    const BRICK_PTS = 10, PANDA_PTS = 30, HARD_PTS = 25, BOMB_PTS = 20;
    const BRICK_COLS = 6, BRICK_H = 36, BRICK_GAP = 6;
    const MARGIN_X = 16, MARGIN_TOP = 70;
    const MAX_BALLS = 5;
    const BEST_KEY = 'breakout-best';

    // 砖块颜色：从樱花粉过渡到站点主题蓝
    const colors = ['#ff8fb3', '#f59ad0', '#d6a4f0', '#aab2ff', '#7aa7ff', '#5b8cf5', '#2f6fed', '#3a5fd0', '#2e4bb0'];
    const POWERUPS = {
      widen: { icon: '↔', color: '#5fb760', name: '加宽挡板' },
      multi: { icon: '×3', color: '#ff8fb3', name: '三重球' },
      slow: { icon: '❄', color: '#7aa7ff', name: '球速减缓' },
      life: { icon: '♥', color: '#ff5c8a', name: '加一条命' },
    };

    let state = 'ready'; // ready | playing | won | over
    let level = 1, score = 0, lives = 3, best = 0;
    let paddle = { x: W / 2, w: PADDLE_W_BASE };
    let balls = [];
    let bricks = [];
    let powerups = [];
    let fx = { widen: 0, slow: 0 }; // 剩余效果帧数（60fps）
    let resultShown = false;
    let particles = [];   // 星星特效
    let popups = [];      // “+30” 飘字
    let shockwaves = [];  // 炸弹冲击波

    function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

    function readBest() {
      try { best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) { best = 0; }
    }

    function saveBest() {
      if (score > best) { best = score; try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) {} }
    }

    function showGameOverResult() {
      if (resultShown) return;
      resultShown = true;
      const LB = window.LidoushaLeaderboard;
      if (!LB || typeof LB.showResult !== 'function') return;
      LB.showResult({
        game: 'breakout',
        heading: '游戏结束',
        badge: `第 ${level} 关`,
        icon: '🧱',
        score,
        stats: [
          { label: '本局得分', value: score },
          { label: '到达关卡', value: level },
          { label: '最高纪录', value: Math.max(best, score) },
        ],
        extra: { label: `第 ${level} 关`, level },
        onRestart: () => { resetGame(); },
      });
    }

    function brickRows() { return clamp(3 + level, 4, 9); }
    function paddleBaseW() { return Math.max(56, PADDLE_W_BASE - (level - 1) * 4); }
    function effectivePaddleW() { return clamp(paddleBaseW() + (fx.widen > 0 ? 34 : 0), 56, 160); }

    function syncPaddleW() {
      paddle.w = effectivePaddleW();
      paddle.x = clamp(paddle.x, paddle.w / 2, W - paddle.w / 2);
      if (state === 'ready' && balls.length) {
        balls[0].x = paddle.x;
        balls[0].y = PADDLE_Y - BALL_R - 4;
      }
    }

    function buildBricks() {
      const rows = brickRows();
      const totalGapX = (BRICK_COLS - 1) * BRICK_GAP;
      const brickW = (W - MARGIN_X * 2 - totalGapX) / BRICK_COLS;
      const hardChance = level >= 2 ? Math.min(0.36, 0.12 + (level - 2) * 0.04) : 0;
      const bombChance = level >= 3 ? Math.min(0.16, 0.05 + (level - 3) * 0.02) : 0;
      bricks = [];
      for (let r = 0; r < rows; r++) {
        const pandaCol = Math.floor(Math.random() * BRICK_COLS); // 每行一块熊猫砖
        for (let c = 0; c < BRICK_COLS; c++) {
          let type = 'normal';
          if (c === pandaCol) type = 'panda';
          else {
            const roll = Math.random();
            if (roll < bombChance) type = 'bomb';
            else if (roll < bombChance + hardChance) type = 'hard';
          }
          bricks.push({
            type,
            panda: type === 'panda',
            hp: type === 'hard' ? 2 : 1,
            row: r,
            col: c,
            x: MARGIN_X + c * (brickW + BRICK_GAP),
            y: MARGIN_TOP + r * (BRICK_H + BRICK_GAP),
            w: brickW,
            h: BRICK_H,
            color: colors[(r + level) % colors.length],
            flash: 0,
            broken: false,
          });
        }
      }
    }

    function resetGame() {
      level = 1;
      score = 0;
      lives = 3;
      resultShown = false;
      particles = [];
      popups = [];
      shockwaves = [];
      powerups = [];
      fx = { widen: 0, slow: 0 };
      state = 'ready';
      buildBricks();
      resetBall();
      updateScore();
      draw();
    }

    function resetBall() {
      paddle.w = effectivePaddleW();
      paddle.x = clamp(paddle.x, paddle.w / 2, W - paddle.w / 2);
      balls = [{
        x: paddle.x,
        y: PADDLE_Y - BALL_R - 4,
        r: BALL_R,
        spin: 0,
        vx: 0,
        vy: 0,
        speed: BALL_SPEED_BASE + (level - 1) * 0.35 + Math.random() * 0.2,
      }];
    }

    function launchBall() {
      if (state === 'over' || state === 'won') { resetGame(); state = 'ready'; }
      if (state === 'ready' && balls.length) {
        for (const b of balls) {
          if (b.vx === 0 && b.vy === 0) {
            const angle = -Math.PI / 2 + (Math.random() * 0.5 - 0.25);
            b.vx = Math.cos(angle) * b.speed;
            b.vy = Math.sin(angle) * b.speed;
          }
        }
        state = 'playing';
      }
    }

    function circleRectHit(b, r) {
      const cx = clamp(b.x, r.x, r.x + r.w);
      const cy = clamp(b.y, r.y, r.y + r.h);
      const dx = b.x - cx;
      const dy = b.y - cy;
      return (dx * dx + dy * dy) <= (b.r * b.r);
    }

    function reflectOffBrick(b, brick) {
      const cx = clamp(b.x, brick.x, brick.x + brick.w);
      const cy = clamp(b.y, brick.y, brick.y + brick.h);
      const dx = b.x - cx;
      const dy = b.y - cy;
      if (dx === 0 && dy === 0) {
        // 球心进入砖块内部：沿最小穿透方向推出
        const left = b.x - brick.x, right = brick.x + brick.w - b.x;
        const top = b.y - brick.y, bottom = brick.y + brick.h - b.y;
        const m = Math.min(left, right, top, bottom);
        if (m === left) { b.x = brick.x - b.r - 0.5; b.vx = -Math.abs(b.vx); }
        else if (m === right) { b.x = brick.x + brick.w + b.r + 0.5; b.vx = Math.abs(b.vx); }
        else if (m === top) { b.y = brick.y - b.r - 0.5; b.vy = -Math.abs(b.vy); }
        else { b.y = brick.y + brick.h + b.r + 0.5; b.vy = Math.abs(b.vy); }
        return;
      }
      if (Math.abs(dx) > Math.abs(dy)) {
        const sgn = Math.sign(dx || b.vx || 1);
        b.vx = sgn * Math.abs(b.vx);
        b.x = sgn > 0 ? brick.x + brick.w + b.r + 0.5 : brick.x - b.r - 0.5;
      } else {
        const sgn = Math.sign(dy || -b.vy || 1);
        b.vy = sgn * Math.abs(b.vy);
        b.y = sgn > 0 ? brick.y + brick.h + b.r + 0.5 : brick.y - b.r - 0.5;
      }
    }

    // 星星特效：在 (x, y) 迸出 n 颗小星星
    const STAR_COLORS = ['#fff6c2', '#ffd76a', '#ffffff', '#ffb3c7', '#bcd2ff'];
    function sparkle(x, y, n, power = 1, palette = STAR_COLORS) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = (1.2 + Math.random() * 2.2) * power;
        particles.push({
          x, y,
          vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6,
          size: 4.5 + Math.random() * 4.5,
          rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
          life: 1, decay: 0.016 + Math.random() * 0.012,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }
    }

    function burst(b) {
      if (b.type === 'bomb') sparkle(b.x + b.w / 2, b.y + b.h / 2, 18, 1.5, ['#ffd76a', '#ff8fb3', '#ff5c3a', '#fff']);
      else if (b.type === 'hard') sparkle(b.x + b.w / 2, b.y + b.h / 2, 12, 1.2, ['#dfe8ff', '#aebfe6', '#ffffff']);
      else sparkle(b.x + b.w / 2, b.y + b.h / 2, b.panda ? 16 : 8, b.panda ? 1.3 : 1);
    }

    function stepFx() {
      for (const p of particles) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.08; p.vx *= 0.98;
        p.rot += p.vr; p.life -= p.decay;
      }
      particles = particles.filter(p => p.life > 0);
      for (const q of popups) { q.t += 1; q.y -= 0.6; }
      popups = popups.filter(q => q.t < 55);
      for (const s of shockwaves) { s.t += 1; s.r += 9; }
      shockwaves = shockwaves.filter(s => s.t < 18);
      for (const b of bricks) { if (b.flash > 0) b.flash--; }
    }

    function starPath(x, y, r, rot) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 === 0 ? r : r * 0.45;
        const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
        const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }

    function dropPowerup(b) {
      if (powerups.length >= 4) return;
      const roll = Math.random();
      let type;
      if (roll < 0.32) type = 'widen';
      else if (roll < 0.64) type = 'multi';
      else if (roll < 0.84) type = 'slow';
      else type = 'life';
      powerups.push({
        x: b.x + b.w / 2,
        y: b.y + b.h / 2,
        vy: 1.7,
        type,
        rot: (Math.random() - 0.5) * 0.12,
      });
    }

    function applyPowerup(p) {
      const meta = POWERUPS[p.type];
      popups.push({ x: p.x, y: p.y - 8, t: 0, text: `${meta.icon} ${meta.name}` });
      sparkle(p.x, p.y, 12, 1.1, [meta.color, '#ffffff', '#ffe9a8']);
      if (p.type === 'widen') {
        fx.widen = 8 * 60;
        syncPaddleW();
      } else if (p.type === 'slow') {
        fx.slow = 7 * 60;
      } else if (p.type === 'life') {
        lives = Math.min(5, lives + 1);
      } else if (p.type === 'multi') {
        if (!balls.length) return;
        const src = balls[0];
        const baseA = Math.atan2(src.vy, src.vx);
        const add = Math.min(2, MAX_BALLS - balls.length);
        for (let i = 1; i <= add; i++) {
          const a = baseA + (i === 1 ? 0.48 : -0.48);
          balls.push({
            x: src.x, y: src.y, r: src.r, spin: src.spin,
            vx: Math.cos(a) * src.speed, vy: Math.sin(a) * src.speed,
            speed: src.speed,
          });
        }
      }
      updateScore();
    }

    const BRICK_PTS_MAP = { normal: BRICK_PTS, panda: PANDA_PTS, hard: HARD_PTS, bomb: BOMB_PTS };

    function breakBrick(br) {
      if (br.broken) return;
      br.broken = true;
      const pts = BRICK_PTS_MAP[br.type] || BRICK_PTS;
      score += pts;
      burst(br);
      if (br.type === 'bomb') {
        const cx = br.x + br.w / 2, cy = br.y + br.h / 2;
        shockwaves.push({ x: cx, y: cy, r: 10, t: 0 });
        popups.push({ x: cx, y: cy, t: 0, text: '💥' });
        sparkle(cx, cy, 10, 1.6, ['#ffd76a', '#ff8fb3', '#ff5c3a']);
        // 炸掉周围 8 格（含硬砖）；递归会自然触发被波及的炸弹砖连锁
        for (const ob of bricks) {
          if (ob.broken) continue;
          if (Math.abs(ob.row - br.row) <= 1 && Math.abs(ob.col - br.col) <= 1) {
            breakBrick(ob);
          }
        }
      } else if (br.type === 'panda') {
        popups.push({ x: br.x + br.w / 2, y: br.y + br.h / 2, t: 0, text: `+${pts}` });
      } else if (br.type === 'hard') {
        popups.push({ x: br.x + br.w / 2, y: br.y + br.h / 2, t: 0, text: `+${pts}` });
      }
      const dropChance = br.type === 'panda' ? 0.28 : br.type === 'bomb' ? 0.2 : br.type === 'hard' ? 0.18 : 0.09;
      if (Math.random() < dropChance) dropPowerup(br);
      updateScore();
    }

    function damageBrick(br) {
      if (br.broken) return;
      if (br.type === 'hard' && br.hp > 1) {
        br.hp--;
        br.flash = 8;
        sparkle(br.x + br.w / 2, br.y + br.h / 2, 5, 0.8, ['#dfe8ff', '#ffffff']);
        return;
      }
      breakBrick(br);
    }

    function update() {
      stepFx();
      if (state !== 'playing') return;

      if (fx.widen > 0) {
        fx.widen--;
        if (fx.widen === 0) syncPaddleW();
      }
      if (fx.slow > 0) fx.slow--;
      const slowK = fx.slow > 0 ? 0.72 : 1;

      // 球（多球时逐个处理；高速时拆成多个子步防穿砖）
      for (let bi = balls.length - 1; bi >= 0; bi--) {
        const b = balls[bi];
        b.spin += b.vx * 0.025;
        const totalStep = b.speed * slowK;
        const steps = Math.max(1, Math.ceil(totalStep / 5));
        let gone = false;
        for (let s = 0; s < steps && !gone; s++) {
          b.x += (b.vx * slowK) / steps;
          b.y += (b.vy * slowK) / steps;

          // 墙壁
          if (b.x - b.r <= 0) { b.x = b.r; b.vx = Math.abs(b.vx); }
          if (b.x + b.r >= W) { b.x = W - b.r; b.vx = -Math.abs(b.vx); }
          if (b.y - b.r <= 0) { b.y = b.r; b.vy = Math.abs(b.vy); }

          // 挡板（宽容：左右/上下各多算 6px）
          const CATCH = 6;
          if (b.vy > 0
              && b.y + b.r >= PADDLE_Y - PADDLE_H / 2 && b.y - b.r <= PADDLE_Y + PADDLE_H / 2 + CATCH
              && b.x + b.r >= paddle.x - paddle.w / 2 - CATCH && b.x - b.r <= paddle.x + paddle.w / 2 + CATCH) {
            const t = clamp((b.x - (paddle.x - paddle.w / 2)) / paddle.w, 0, 1);
            const angle = -Math.PI * 0.86 + t * Math.PI * 0.72;
            b.vx = Math.cos(angle) * b.speed;
            b.vy = Math.sin(angle) * b.speed;
            b.y = PADDLE_Y - PADDLE_H / 2 - b.r - 1;
            b.spin += b.vx * 0.02;
            sparkle(b.x, PADDLE_Y - PADDLE_H / 2, 6, 0.8);
          }

          // 砖块
          for (const brick of bricks) {
            if (brick.broken) continue;
            if (circleRectHit(b, brick)) {
              damageBrick(brick);
              reflectOffBrick(b, brick);
              break;
            }
          }

          if (b.y - b.r > H) gone = true;
        }
        if (gone) balls.splice(bi, 1);
      }

      // 掉落道具
      for (let i = powerups.length - 1; i >= 0; i--) {
        const p = powerups[i];
        p.y += p.vy;
        p.rot += 0.02;
        if (p.y + 13 >= PADDLE_Y - PADDLE_H / 2 && p.y - 13 <= PADDLE_Y + PADDLE_H / 2 + 4
            && Math.abs(p.x - paddle.x) <= paddle.w / 2 + 14) {
          applyPowerup(p);
          powerups.splice(i, 1);
          continue;
        }
        if (p.y - 16 > H) powerups.splice(i, 1);
      }

      // 全部球掉底：扣命
      if (!balls.length) {
        lives--;
        fx = { widen: 0, slow: 0 };
        powerups = [];
        if (lives <= 0) {
          state = 'over';
          saveBest();
          showGameOverResult();
        } else {
          resetBall();
          state = 'ready';
        }
        updateScore();
        return;
      }

      // 过关
      if (bricks.every(b => b.broken)) {
        score += 50 * level;
        popups.push({ x: W / 2, y: H / 2 + 80, t: 0, text: `过关奖励 +${50 * level}` });
        level++;
        fx = { widen: 0, slow: 0 };
        powerups = [];
        buildBricks();
        resetBall();
        state = 'ready';
        updateScore();
      }
    }

    function updateScore() {
      setNum(scoreEl, score);
      setNum(levelEl, level);
      setNum(livesEl, lives);
      setNum(bestEl, Math.max(best, score));
    }

    // 预先生成星空背景
    const stars = Array.from({ length: 60 }, () => ({
      x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.3 + 0.3, a: Math.random() * 0.5 + 0.2,
    }));

    function overlay(title, sub, hint, dim = 0.62) {
      ctx.fillStyle = `rgba(10, 16, 40, ${dim})`;
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = `600 34px ${FONT}`;
      ctx.fillText(title, W / 2, H / 2 + 10);
      if (sub) {
        ctx.font = `500 18px ${FONT}`;
        ctx.fillStyle = '#c9d7ff';
        ctx.fillText(sub, W / 2, H / 2 + 44);
      }
      if (hint) {
        ctx.font = `500 15px ${FONT}`;
        ctx.fillStyle = '#8fa3cc';
        ctx.fillText(hint, W / 2, H / 2 + 76);
      }
    }

    // 熊猫砖：白底圆角 + 🐼（和“合成天下”卡片上的图标一样）+ 粉色描边
    function drawPandaBrick(b) {
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 7);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#ff8fb3';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = `${Math.round(b.h * 0.72)}px 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🐼', b.x + b.w / 2, b.y + b.h / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    }

    function drawNormalBrick(b) {
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.roundRect(b.x + 4, b.y + 3, b.w - 8, 5, 3);
      ctx.fill();
    }

    function drawHardBrick(b) {
      const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      if (b.hp > 1) {
        g.addColorStop(0, '#e8eeff'); g.addColorStop(0.5, '#aeb9d6'); g.addColorStop(1, '#7684a6');
      } else {
        g.addColorStop(0, '#c4cde2'); g.addColorStop(0.5, '#8d99b6'); g.addColorStop(1, '#5b6682');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 7);
      ctx.fill();
      ctx.strokeStyle = b.hp > 1 ? 'rgba(255,255,255,0.7)' : 'rgba(30,40,70,0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // 两击砖：第二击时显示裂纹
      if (b.hp <= 1) {
        ctx.strokeStyle = 'rgba(24, 32, 56, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(b.x + b.w * 0.24, b.y + 6);
        ctx.lineTo(b.x + b.w * 0.44, b.y + b.h * 0.5);
        ctx.lineTo(b.x + b.w * 0.32, b.y + b.h - 6);
        ctx.moveTo(b.x + b.w * 0.6, b.y + 4);
        ctx.lineTo(b.x + b.w * 0.52, b.y + b.h * 0.45);
        ctx.lineTo(b.x + b.w * 0.74, b.y + b.h - 5);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.roundRect(b.x + 4, b.y + 3, b.w - 8, 4, 2);
      ctx.fill();
    }

    function drawBombBrick(b) {
      const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      g.addColorStop(0, '#ffb27a'); g.addColorStop(0.5, '#ff7a59'); g.addColorStop(1, '#b5321f');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,235,190,0.85)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = `${Math.round(b.h * 0.68)}px 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('💣', b.x + b.w / 2, b.y + b.h / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    }

    // 挡板：一根横放的竹子
    function drawBamboo() {
      const x = paddle.x - paddle.w / 2, y = PADDLE_Y - PADDLE_H / 2, w = paddle.w, h = PADDLE_H;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, fx.widen > 0 ? '#c8ff9f' : '#9be08f');
      g.addColorStop(0.45, '#5fb760');
      g.addColorStop(1, '#2f6e3b');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 7);
      ctx.fill();
      ctx.fillStyle = '#285c32';
      const nodes = Math.max(2, Math.round(w / 32));
      for (let i = 1; i < nodes; i++) {
        const nx = x + (w * i) / nodes;
        ctx.fillRect(nx - 1.5, y + 1, 3, h - 2);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x + 6, y + 3, w - 12, 2);
      ctx.fillStyle = '#7cc576';
      ctx.beginPath(); ctx.ellipse(x - 4, y + 2, 10, 3.5, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + w + 4, y + 2, 10, 3.5, 0.6, 0, Math.PI * 2); ctx.fill();
      if (fx.widen > 0) {
        ctx.strokeStyle = 'rgba(155, 224, 143, 0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x - 3, y - 3, w + 6, h + 6, 9);
        ctx.stroke();
      }
    }

    // 球：一只会打滚的熊猫脸
    function drawPanda(cx, cy, r, spin) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(spin);
      ctx.shadowColor = 'rgba(122, 167, 255, 0.8)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#1b1b1f';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.5;
      for (const ex of [-r * 0.68, r * 0.68]) {
        ctx.beginPath(); ctx.arc(ex, -r * 0.7, r * 0.38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#1b1b1f';
      ctx.beginPath(); ctx.ellipse(-r * 0.38, -r * 0.05, r * 0.24, r * 0.32, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(r * 0.38, -r * 0.05, r * 0.24, r * 0.32, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-r * 0.34, -r * 0.1, r * 0.09, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.34, -r * 0.1, r * 0.09, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1b1b1f';
      ctx.beginPath(); ctx.ellipse(0, r * 0.32, r * 0.13, r * 0.09, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255, 143, 179, 0.7)';
      ctx.beginPath(); ctx.arc(-r * 0.6, r * 0.38, r * 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.6, r * 0.38, r * 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    function drawPowerup(p) {
      const meta = POWERUPS[p.type];
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.sin(p.rot * 3) * 0.12);
      const pulse = 1 + Math.sin(Date.now() / 180 + p.x) * 0.05;
      ctx.scale(pulse, pulse);
      ctx.shadowColor = meta.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.roundRect(-14, -14, 28, 28, 8);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${p.type === 'multi' ? 12 : 16}px ${FONT}`;
      ctx.fillText(meta.icon, 0, 1);
      ctx.textBaseline = 'alphabetic';
      ctx.restore();
    }

    function draw() {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#1b2a5c'); g.addColorStop(1, '#0d1533');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (const st of stars) {
        ctx.globalAlpha = st.a;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 砖块
      for (const b of bricks) {
        if (b.broken) continue;
        if (b.type === 'panda') drawPandaBrick(b);
        else if (b.type === 'hard') drawHardBrick(b);
        else if (b.type === 'bomb') drawBombBrick(b);
        else drawNormalBrick(b);
        if (b.flash > 0) {
          ctx.fillStyle = `rgba(255,255,255,${b.flash / 14})`;
          ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 7); ctx.fill();
        }
      }

      // 炸弹冲击波
      for (const s of shockwaves) {
        ctx.strokeStyle = `rgba(255, 160, 90, ${1 - s.t / 18})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.stroke();
      }

      // 道具
      for (const p of powerups) drawPowerup(p);

      // 星星 + 飘字
      ctx.shadowColor = 'rgba(255, 230, 150, 0.8)';
      ctx.shadowBlur = 6;
      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        starPath(p.x, p.y, p.size * (0.6 + 0.4 * p.life), p.rot);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
      ctx.textAlign = 'center';
      ctx.font = `600 16px ${FONT}`;
      for (const q of popups) {
        ctx.globalAlpha = 1 - q.t / 55;
        ctx.fillStyle = '#ffd76a';
        ctx.fillText(q.text, q.x, q.y);
      }
      ctx.globalAlpha = 1;

      drawBamboo();
      for (const b of balls) drawPanda(b.x, b.y, b.r, b.spin);

      // 生效中的道具计时
      const eff = [];
      if (fx.widen > 0) eff.push(`↔ 加宽 ${Math.ceil(fx.widen / 60)}s`);
      if (fx.slow > 0) eff.push(`❄ 减速 ${Math.ceil(fx.slow / 60)}s`);
      if (eff.length) {
        ctx.textAlign = 'left';
        ctx.font = `600 13px ${FONT}`;
        ctx.fillStyle = 'rgba(219, 230, 255, 0.9)';
        ctx.fillText(eff.join('   '), 12, 24);
      }

      if (state === 'ready') {
        overlay(
          `第 ${level} 关`,
          `熊猫 ${PANDA_PTS} · 硬砖 ${HARD_PTS} · 炸弹 ${BOMB_PTS} 分`,
          '接住掉落道具：↔ 加宽  ×3 多球  ❄ 减速  ♥ 加命',
          0.42
        );
      } else if (state === 'over') {
        overlay('游戏结束', `得分 ${score}　最高 ${best}`, '点击画面再来一局');
      }
    }

    // 固定 60Hz 逻辑步长：高刷屏（120/144Hz）下速度不再变快
    const STEP = 1000 / 60;
    let lastTime = performance.now(), acc = 0, rafId = 0;
    function isOpen() { return !window.__gameModal || window.__gameModal.current() === 'breakout'; }
    function loop(now) {
      rafId = requestAnimationFrame(loop);
      const dt = Math.max(0, Math.min(100, now - lastTime));
      lastTime = now;
      if (!isOpen()) { acc = 0; return; }
      acc += dt;
      while (acc >= STEP) { update(); acc -= STEP; }
      draw();
      updateScore();
    }

    function movePaddle(clientX) {
      const rect = canvas.getBoundingClientRect();
      const x = (clientX - rect.left) * (W / rect.width);
      paddle.x = clamp(x, paddle.w / 2, W - paddle.w / 2);
      if (state === 'ready' && balls.length) {
        balls[0].x = paddle.x;
        balls[0].y = PADDLE_Y - BALL_R - 4;
      }
    }

    canvas.addEventListener('mousemove', e => movePaddle(e.clientX));
    canvas.addEventListener('touchmove', e => {
      e.preventDefault();
      if (e.touches[0]) movePaddle(e.touches[0].clientX);
    }, { passive: false });
    canvas.addEventListener('click', onStartBtn);
    window.addEventListener('keydown', e => {
      if (window.__gameModal && !window.__gameModal.wantsKeys('breakout', e)) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        onStartBtn();
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const step = (e.key === 'ArrowLeft' ? -1 : 1) * 24;
        const rect = canvas.getBoundingClientRect();
        movePaddle((paddle.x / W) * rect.width + step + rect.left);
      }
    });

    function onStartBtn() {
      if (state === 'ready') launchBall();
      else if (state === 'over' || state === 'won') resetGame();
    }

    readBest();
    resetGame();
    updateScore();
    rafId = requestAnimationFrame(loop);

    if (window.__gameHooks) {
      window.__gameHooks.breakout = (action) => {
        if (action === 'open') resetGame();
        if (action === 'close' && state === 'playing') { saveBest(); }
      };
    }
  });
})();
