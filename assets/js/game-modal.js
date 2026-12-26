/**
 * 游戏卡片 + 弹窗逻辑
 */
(function () {
  window.__gameHooks = window.__gameHooks || {};
  const modal = document.getElementById('game-modal');
  const content = modal.querySelector('.game-modal-content');
  const titleEl = document.getElementById('game-modal-title');
  const cards = document.querySelectorAll('.game-card');
  const instances = document.querySelectorAll('.game-instance');

  let openGame = null;
  let lastFocus = null;
  let hookOpenedFor = null;
  if (content) content.setAttribute('tabindex', '-1');

  // ---- 卡片上显示本机最高分 ----
  function readNum(key) {
    try { return parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (e) { return 0; }
  }
  function readSlotClears() {
    try { return JSON.parse(localStorage.getItem('slot_clears') || '[]'); } catch (e) { return []; }
  }
  const SLOT_NAMES = { easy: '简单', normal: '普通', hard: '困难' };
  function refreshBest() {
    const set = (name, html) => {
      const el = document.querySelector(`[data-best-for="${name}"]`);
      if (el) el.innerHTML = html;
    };
    const best = (n) => (n > 0 ? `最高分<b>${n}</b>` : '');
    set('breakout', best(readNum('breakout-best')));
    set('merge', best(readNum('panda_merge_high_score')));
    set('merge_rogue', best(readNum('panda_merge_rogue_high_score')));
    set('card_rogue', best(readNum('card_rogue_best')));
    set('survivor', best(readNum('survivor_best')));
    set('td', readNum('td_best') > 0 ? `总分<b>${readNum('td_best')}</b>` : '');
    set('flappy', best(readNum('flappy_best')));
    set('jump', best(readNum('jump_best')));
    set('bamboo', best(readNum('bamboo_best')));
    try {
      const idle = JSON.parse(localStorage.getItem('idle_save_v1') || 'null');
      if (idle) set('idle', `已集衣服<b>${(idle.owned || 1) + (idle.secret ? 1 : 0)} / 11</b>`);
    } catch (e) {}
    const nb = readNum('number_best');
    set('number', nb >= 22966160 ? `已通关<b>22966160</b>` : nb > 3 ? `最大长到<b>${nb}</b>` : '');
    const clears = readSlotClears().filter(m => SLOT_NAMES[m]);
    set('slot', clears.length ? `已通关<b>${clears.map(m => SLOT_NAMES[m]).join(' / ')}</b>` : '');
  }

  function triggerOpenHook(name) {
    if (hookOpenedFor === name) return true;
    if (typeof window.__gameHooks[name] !== 'function') return false;
    hookOpenedFor = name;
    window.__gameHooks[name]('open');
    return true;
  }

  function showGame(name) {
    instances.forEach(inst => {
      const on = inst.getAttribute('data-game') === name;
      inst.style.display = on ? '' : 'none';
      if (on && titleEl) titleEl.textContent = inst.getAttribute('data-title') || '';
    });
    modal.dataset.game = name;
    openGame = name;
    hookOpenedFor = null;
    // 通知对应游戏开始；首次访问时游戏脚本可能还没注册钩子（例如要等 window.load），
    // 此时等 load 再补发一次，避免弹窗打开却停在初始化前的空状态。
    if (!triggerOpenHook(name)) {
      const retry = () => {
        if (openGame === name) triggerOpenHook(name);
      };
      document.addEventListener('DOMContentLoaded', retry, { once: true });
      window.addEventListener('load', retry, { once: true });
    }
  }

  function hideModal() {
    if (!openGame) return;
    if (typeof window.__gameHooks[openGame] === 'function') {
      window.__gameHooks[openGame]('close');
    }
    if (window.LidoushaLeaderboard && window.LidoushaLeaderboard.closeAll) {
      window.LidoushaLeaderboard.closeAll();
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    delete modal.dataset.game;
    document.body.classList.remove('modal-open');
    openGame = null;
    refreshBest();
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus({ preventScroll: true });
    lastFocus = null;
  }

  function openModal(name) {
    if (openGame === name) return;
    // 只有键盘操作打开时才在关闭后把焦点还给卡片；鼠标点开的就不还，避免之后按空格又把游戏打开
    const a = document.activeElement;
    lastFocus = (a && a.matches && a.matches(':focus-visible')) ? a : null;
    if (!lastFocus && a && a.blur && a !== document.body) a.blur();
    if (window.LidoushaLeaderboard && window.LidoushaLeaderboard.closeAll) {
      window.LidoushaLeaderboard.closeAll();
    }
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    showGame(name);
    // 把焦点移进弹窗，空格 / 回车交给游戏，而不是背后的卡片
    if (content) content.focus({ preventScroll: true });
  }

  // 卡片是 <button>，回车 / 空格会原生触发 click
  cards.forEach(card => {
    card.addEventListener('click', () => {
      const game = card.getAttribute('data-game');
      const mergeMode = card.getAttribute('data-merge-mode');
      window.__mergeDesiredMode = game === 'merge' && (mergeMode === 'classic' || mergeMode === 'rogue') ? mergeMode : null;
      openModal(game);
    });
  });

  modal.querySelectorAll('[data-close-modal]').forEach(el => {
    el.addEventListener('click', hideModal);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && openGame) hideModal();
  });

  // 当前打开的游戏名（没打开时为 null）
  function current() { return openGame; }

  // 若游戏脚本比点击更晚就绪，脚本注册好钩子后调用此函数补发一次 open
  window.__gameHookReady = function (name) {
    if (openGame === name) triggerOpenHook(name);
  };

  // 键盘事件是否应交给游戏：弹窗里打开的是 name，焦点不在输入框 / 按钮上
  function wantsKeys(name, e) {
    if (openGame !== name) return false;
    if (window.LidoushaLeaderboard && window.LidoushaLeaderboard.hasOverlay && window.LidoushaLeaderboard.hasOverlay()) return false;
    if (e && e.defaultPrevented) return false;
    const t = e && e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return false;
    return true;
  }

  // 数字变化时轻微跳动一下
  function setNum(el, value) {
    if (!el) return;
    const v = String(value);
    if (el.textContent === v) return;
    el.textContent = v;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  // 画布里统一用的字体
  const FONT = "'Fredoka', 'Microsoft YaHei', 'Segoe UI', sans-serif";

  // ---- 轻量音效（WebAudio 合成，不依赖外部音频文件） ----
  const sound = (() => {
    let ctx = null;
    let enabled = true;
    try { enabled = localStorage.getItem('lidousha_sound') !== 'off'; } catch (e) {}
    const btn = document.getElementById('game-sound-toggle');

    function updateBtn() {
      if (!btn) return;
      btn.textContent = enabled ? '🔊' : '🔇';
      btn.setAttribute('aria-pressed', String(enabled));
      btn.title = enabled ? '关闭音效' : '打开音效';
    }

    function ensure() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (e) { return null; }
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }

    function tone(freq, dur, type, vol, delay, slideTo) {
      const c = ensure();
      if (!c) return;
      const t = c.currentTime + (delay || 0);
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol || 0.08, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }

    function play(name, level) {
      if (!enabled) return;
      const lv = Number(level) || 0;
      switch (name) {
        case 'drop':
          tone(440, 0.07, 'sine', 0.05, 0, 330);
          break;
        case 'merge': {
          const base = 320 + Math.min(lv, 10) * 42;
          tone(base, 0.1, 'triangle', 0.09);
          tone(base * 1.5, 0.14, 'sine', 0.055, 0.045);
          break;
        }
        case 'max':
          [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.09, i * 0.08));
          break;
        case 'victory':
          [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, 'sine', 0.09, i * 0.09));
          break;
        case 'energy':
          tone(660, 0.09, 'sine', 0.06);
          tone(990, 0.12, 'sine', 0.05, 0.06);
          break;
        case 'skill':
          tone(520, 0.1, 'triangle', 0.08, 0, 880);
          tone(880, 0.1, 'sine', 0.05, 0.08);
          break;
        case 'cancel':
          tone(380, 0.09, 'sine', 0.05, 0, 260);
          break;
        case 'gameover':
          [440, 370, 311, 262].forEach((f, i) => tone(f, 0.22, 'triangle', 0.08, i * 0.12));
          break;
        case 'click':
          tone(620, 0.04, 'sine', 0.035);
          break;
        default:
          break;
      }
    }

    if (btn) {
      updateBtn();
      btn.addEventListener('click', () => {
        enabled = !enabled;
        try { localStorage.setItem('lidousha_sound', enabled ? 'on' : 'off'); } catch (e) {}
        updateBtn();
        if (enabled) play('click');
      });
    }

    return {
      play,
      isEnabled: () => enabled,
      setEnabled(v) {
        enabled = !!v;
        try { localStorage.setItem('lidousha_sound', enabled ? 'on' : 'off'); } catch (e) {}
        updateBtn();
      },
    };
  })();
  window.__gameSound = sound;

  // ---- 浏览器全屏 ----
  const fsBtn = document.getElementById('game-fullscreen-btn');
  if (fsBtn) {
    if (!content.requestFullscreen) {
      fsBtn.style.display = 'none';
    } else {
      fsBtn.addEventListener('click', () => {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          content.requestFullscreen().catch(() => {});
        }
      });
      document.addEventListener('fullscreenchange', () => {
        const on = !!document.fullscreenElement;
        fsBtn.innerHTML = on ? '⤢<span class="game-head-btn-text">退出</span>' : '⛶<span class="game-head-btn-text">全屏</span>';
        fsBtn.title = on ? '退出全屏' : '浏览器全屏';
        fsBtn.setAttribute('aria-label', on ? '退出全屏' : '浏览器全屏');
      });
    }
  }

  refreshBest();

  // 暴露给其他脚本
  window.__gameModal = { open: openModal, close: hideModal, current, wantsKeys, setNum, FONT, refreshBest };
})();
