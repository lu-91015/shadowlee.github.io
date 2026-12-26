// 首页外壳：换场景、她说话的气泡、贴在画上的贴纸、表情的复制和下载、“关于”纸条。
// 语音播放、表情筛选和管理功能在 player.js，歌切在 songs.js。
document.addEventListener('DOMContentLoaded', () => {
    const $ = (s) => document.querySelector(s);
    const shell = $('#shell');
    if (!shell) return;
    const base = (window.SITE_BASE || '/').replace(/\/$/, '');
    const artAmb = $('#art-amb');
    const artMain = $('#art-main');
    const artBlur = $('#art-blur');
    const say = $('#now-playing');
    const small = matchMedia('(max-width: 760px), (max-width: 1000px) and (orientation: portrait)');
    const store = {
        get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
        set(key, value) { try { localStorage.setItem(key, value); } catch (e) {} },
    };
    const replay = (el, cls) => {
        el.classList.remove(cls);
        void el.offsetWidth;
        el.classList.add(cls);
    };

    let toastEl = null;
    let toastTimer = 0;
    function toast(text) {
        if (!toastEl) {
            toastEl = document.createElement('div');
            toastEl.className = 'shell-toast';
            toastEl.setAttribute('role', 'status');
            shell.append(toastEl);
        }
        toastEl.textContent = text;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
    }

    // ---- 场景 ----
    // 每张插画里下巴的位置（占整张图的比例）。气泡从下巴下面冒出来，不挡脸
    const CHIN = [[.484, .622], [.683, .69], [.535, .636], [.475, .612], [.627, .612], [.56, .56]];
    let scene = 0;

    function placeSay() {
        const w = artMain.offsetWidth;
        const h = artMain.offsetHeight;
        const side = Math.max(w, h);
        const [u, v] = CHIN[scene - 1];
        const x = innerWidth - w + (w - side) / 2 + u * side;
        const y = (h - side) * (small.matches ? .2 : .28) + v * side;
        const half = say.offsetWidth / 2 + 14;
        const right = innerWidth - half - (small.matches ? 40 : 70);
        say.style.left = `${Math.max(half, Math.min(right, x))}px`;
        say.style.top = `${small.matches ? Math.min(y + 24, innerHeight * .53 - say.offsetHeight - 8) : y + 30}px`;
    }

    // 选过的场景和歌切那边共用一个记录（lds.scene），两边看到的是同一张画
    function setScene(n) {
        if (!(n >= 1 && n <= CHIN.length) || n === scene) return;
        scene = n;
        shell.dataset.scene = n;
        artAmb.src = `${base}/songs/assets/b${n}.webp`;
        artMain.src = `${base}/songs/assets/s${n}.webp`;
        artBlur.src = artMain.src;
        document.querySelectorAll('#scene-pick [data-scene]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.scene === n)));
        const meta = $('meta[name="theme-color"]');
        if (meta) meta.content = getComputedStyle(shell).getPropertyValue('--deep').trim();
        placeSay();
    }
    document.querySelectorAll('#scene-pick [data-scene]').forEach(b => b.addEventListener('click', () => {
        setScene(+b.dataset.scene);
        store.set('lds.scene', b.dataset.scene);
    }));
    setScene(+store.get('lds.scene') || 1 + Math.floor(Math.random() * CHIN.length));
    if (!scene) setScene(1);
    store.set('lds.scene', scene);

    // ---- 气泡 ----
    const IDLE = say.textContent;
    document.addEventListener('voice-change', (e) => {
        const text = e.detail;
        say.textContent = text || IDLE;
        say.classList.toggle('idle', !text);
        if (text) {
            replay(say, 'pop');
            replay(artMain, 'hop');
        }
        placeSay();
    });
    $('#poke').addEventListener('click', () => $('#random-btn').click());
    // 手机上按钮那一栏盖在画上面，点到上半屏的空白处也算戳她
    const voices = $('#voices-panel');
    voices.addEventListener('click', (e) => { if (e.target === voices && small.matches) $('#random-btn').click(); });
    voices.addEventListener('scroll', () => shell.classList.toggle('scrolled', voices.scrollTop > 120), { passive: true });
    addEventListener('resize', placeSay);
    if (document.fonts) document.fonts.ready.then(placeSay);

    // ---- 贴纸：拖着摆，点叉揭掉，位置记在浏览器里 ----
    const layer = $('#stickers');
    const MAX = 30;
    const art = (name) => `${base}/assets/images/card-rogue/sticker/${name}.webp`;
    let stickers = null;
    try { stickers = JSON.parse(store.get('shell.stickers')); } catch (e) {}
    if (!Array.isArray(stickers)) {
        stickers = small.matches
            ? [{ src: art('bear'), x: .14, y: .17, r: -12 }]
            : [{ src: art('tv'), x: .93, y: .9, r: -8 }, { src: art('bear'), x: .6, y: .91, r: -12 }];
    }
    const saveStickers = () => store.set('shell.stickers', JSON.stringify(stickers));
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    function addSticker(item) {
        const el = document.createElement('div');
        el.className = `sticker${item.photo ? ' photo' : ''}`;
        el.style.setProperty('--r', `${item.r}deg`);
        const img = document.createElement('img');
        img.src = item.src;
        img.alt = '';
        const off = document.createElement('button');
        off.type = 'button';
        off.textContent = '×';
        off.setAttribute('aria-label', '揭掉这张贴纸');
        el.append(img, off);
        const move = () => {
            el.style.left = `${item.x * 100}%`;
            el.style.top = `${item.y * 100}%`;
        };
        move();
        off.addEventListener('click', () => {
            stickers = stickers.filter(s => s !== item);
            el.remove();
            saveStickers();
        });
        img.addEventListener('error', () => el.remove());
        el.addEventListener('pointerdown', (e) => {
            if (e.target === off) return;
            e.preventDefault();
            layer.querySelectorAll('.picked').forEach(s => s.classList.remove('picked'));
            el.classList.add('drag', 'picked');
            el.setPointerCapture(e.pointerId);
            const dx = item.x * innerWidth - e.clientX;
            const dy = item.y * innerHeight - e.clientY;
            el.onpointermove = (m) => {
                item.x = clamp((m.clientX + dx) / innerWidth, .03, .97);
                item.y = clamp((m.clientY + dy) / innerHeight, .05, .95);
                move();
            };
            el.onpointerup = el.onpointercancel = () => {
                el.onpointermove = null;
                el.classList.remove('drag');
                saveStickers();
            };
        });
        layer.append(el);
    }
    stickers.forEach(addSticker);

    // ---- 表情：贴到画上、复制、下载 ----
    const current = () => $('.emote-card.active');
    $('#emote-stick').addEventListener('click', () => {
        const card = current();
        if (!card) return;
        const item = {
            src: card.querySelector('img').getAttribute('src'),
            photo: true,
            x: small.matches ? .2 + Math.random() * .5 : .6 + Math.random() * .3,
            y: small.matches ? .16 + Math.random() * .2 : .2 + Math.random() * .6,
            r: Math.round(Math.random() * 24 - 12),
        };
        stickers.push(item);
        if (stickers.length > MAX) {
            stickers.shift();
            layer.firstElementChild.remove();
        }
        addSticker(item);
        saveStickers();
        toast('贴好了，去语音那页拖着摆');
    });
    $('#emote-copy').addEventListener('click', async () => {
        const card = current();
        if (!card) return;
        // 剪贴板只收 PNG；动图复制的是第一帧
        const png = (async () => {
            const img = new Image();
            img.src = card.dataset.src;
            await img.decode();
            const c = document.createElement('canvas');
            c.width = img.naturalWidth;
            c.height = img.naturalHeight;
            c.getContext('2d').drawImage(img, 0, 0);
            return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('empty'))), 'image/png'));
        })();
        try {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
            toast('复制好了，去聊天框粘贴');
        } catch (e) {
            png.catch(() => {});
            toast('这个浏览器不让复制图片，用下载吧');
        }
    });
    $('#emote-save').addEventListener('click', () => {
        const card = current();
        if (!card) return;
        const src = card.dataset.src;
        const ext = (/^data:image\/(\w+)/.exec(src) || /\.(\w+)$/.exec(src) || [])[1] || 'png';
        const a = document.createElement('a');
        a.href = src;
        a.download = `${card.dataset.name}.${ext}`;
        a.click();
    });

    // ---- 关于 ----
    const about = $('#about');
    const opener = $('#about-open');
    const closeAbout = () => {
        if (about.hidden) return;
        about.hidden = true;
        opener.focus();
    };
    opener.addEventListener('click', () => {
        about.hidden = false;
        about.querySelector('.sheet-close').focus();
    });
    about.addEventListener('click', (e) => {
        if (e.target === about || e.target.closest('[data-close-sheet], .control-btn')) closeAbout();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAbout(); });

    // ---- 栏目：记在网址里，刷新还在原来那页；网址后面加 #songs 可以直接打开歌切 ----
    const tabs = [...document.querySelectorAll('.tab-btn')];
    tabs.forEach(b => b.addEventListener('click', () => {
        try { history.replaceState(null, '', `#${b.dataset.tab}`); } catch (e) {}
        setScene(+store.get('lds.scene'));
        placeSay();
    }));
    const start = tabs.find(b => `#${b.dataset.tab}` === location.hash);
    if (start) start.click();
});
