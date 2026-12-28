// 录播栏目：在直播回放的自动字幕里搜她说过的话，点一句就从那一刻开始放。
// 两种找法：“精确搜索”找字或读音一样的，“模糊搜索”找说的事差不多的（在 replays-sense.js 里算）。
// 没有后台：replays/i/ 是按读音排的索引，先查出哪些场次可能有，再一场一场读 replays/t/ 里的字幕核对。
document.addEventListener('DOMContentLoaded', () => {
    const panel = document.getElementById('replays-panel');
    if (!panel) return;
    const $ = id => document.getElementById(id);
    const base = panel.dataset.base;
    const input = $('rp-q'), list = $('rp-list'), years = $('rp-years'), order = $('rp-order');
    const side = $('rp-side'), screen = $('rp-screen'), talk = $('rp-talk');
    const shell = panel.closest('.shell'), modes = $('rp-mode');
    const TRY = {
        word: ['椰子鸡', '晚安', '生日', '小时候', '好吃', '鬼故事'],
        sense: ['小时候被老师骂', '想养猫', '晚上睡不着', '第一次坐飞机', '害怕打雷', '身体不舒服'],
    };
    const HINT = { word: '搜她在直播里说过的话', sense: '说个大概，比如 想养猫' };
    const BATCH = 6;      // 一次读几场
    const PAGE = 40;      // 一次列出多少句
    const NEAR = 4;       // 几个词隔几句以内算说在一起

    // ---- 数据文件：都是 LDSR.xxx(...) 这样的脚本，双击打开网页时也能读 ----
    let videos = [], sound = new Map(), ready = null;
    const idx = new Map(), texts = new Map(), waiting = new Map();
    window.LDSR = {
        list(d) {
            videos = d.v.map(([bv, title, date, dur], i) => ({ i, bv, title, date: String(date), dur }));
            d.s.forEach((chars, id) => { for (const c of chars) sound.set(c, id); });
        },
        idx(a, m) { idx.set(a, m); },
        picks(d) { picks = d; },
        text(d) { texts.set(d[0], d[1].map(unpack)); },
    };
    function load(file) {
        if (!waiting.has(file)) {
            waiting.set(file, new Promise((ok, no) => {
                const s = document.createElement('script');
                s.src = base + file;
                s.onload = () => { s.remove(); ok(); };
                s.onerror = () => { s.remove(); waiting.delete(file); no(new Error(file)); };
                document.head.append(s);
            }));
        }
        return waiting.get(file);
    }
    const keyOf = c => sound.get(c);
    // 一段字幕：每句的时间，加上去掉标点连起来的字，好让一个词被断成两句时也搜得到
    function unpack([page, times, body]) {
        let t = 0;
        const at = times.split(' ').map(x => (t += parseInt(x, 36)));
        const lines = body.split('\n');
        const line = [], pos = [];
        let flat = '';
        lines.forEach((s, n) => {
            for (let k = 0; k < s.length; k++) {
                if (keyOf(s[k]) === undefined) continue;
                flat += s[k].toLowerCase();
                line.push(n);
                pos.push(k);
            }
        });
        return { page, at, lines, flat, line, pos };
    }

    // ---- 搜 ----
    const DELTA = /,([0-9a-z]+),|([0-9a-z])/g;
    async function candidates(word) {
        const k = [...word].map(keyOf);
        if (k.includes(undefined)) return [];
        let keep = null;
        const pairs = k.slice(1).map((b, n) => [k[n], b]);
        await Promise.all([...new Set(k.slice(0, -1))].map(a => load(`i/${a}.js`).catch(() => {
            if (navigator.onLine === false) throw new Error('offline');
            idx.set(a, {});
        })));
        for (const [a, b] of pairs) {
            const set = new Set();
            let v = 0;
            for (const m of (idx.get(a)[b] || '').matchAll(DELTA)) set.add(v += parseInt(m[1] || m[2], 36));
            keep = keep ? new Set([...keep].filter(x => set.has(x))) : set;
        }
        return [...keep];
    }
    // 一个词在一段字幕里的所有位置。exact 是字一样，否则只是读音一样
    function find(part, word) {
        const out = [];
        const keys = [...word].map(keyOf);
        if (!part.keys) part.keys = Uint16Array.from(part.flat, keyOf);
        const all = part.keys;
        for (let i = all.indexOf(keys[0]); i >= 0; i = all.indexOf(keys[0], i + 1)) {
            let n = 1;
            while (n < keys.length && all[i + n] === keys[n]) n++;
            if (n === keys.length) out.push({ i, n, exact: part.flat.startsWith(word, i) });
        }
        return out;
    }
    function hitsIn(video, words) {
        const out = [];
        for (const part of texts.get(video.bv)) {
            const found = words.map(w => find(part, w));
            if (found.some(f => !f.length)) continue;
            let last = -1;
            for (const h of found[0]) {
                const n = part.line[h.i];
                const mates = found.slice(1).map(f => f.filter(x => Math.abs(part.line[x.i] - n) <= NEAR).sort((x, y) => y.exact - x.exact)[0]);
                if (mates.includes(undefined) || n === last) continue;
                last = n;
                const marks = [h, ...mates];
                out.push({ video, part, n, marks, exact: marks.every(x => x.exact), words: marks.map(x => part.flat.substr(x.i, x.n)) });
            }
        }
        return out;
    }

    let run = 0, state = null, year = '', oldFirst = false, mode = 'word', asked = '';
    const el = (tag, cls, text) => {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    };
    const day = v => `${v.date.slice(0, 4)}年${+v.date.slice(4, 6)}月${+v.date.slice(6, 8)}日`;
    const clock = s => [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':').replace(/^00:/, '');

    // 把找到的字涂上胶带色。一个词可能跨两句，所以按句算范围
    function paint(node, part, n, marks) {
        const s = part.lines[n];
        const on = new Array(s.length).fill(0);
        marks.forEach(m => {
            for (let j = m.i; j < m.i + m.n; j++) if (part.line[j] === n) on[part.pos[j]] = 1;
        });
        for (let a = 0; a < s.length;) {
            let b = a + 1;
            while (b < s.length && on[b] === on[a]) b++;
            const piece = s.slice(a, b);
            node.append(on[a] ? el('mark', '', piece) : piece);
            a = b;
        }
    }
    const spans = (h, n) => h.marks.some(m => h.part.line[m.i] <= n && h.part.line[m.i + m.n - 1] >= n);

    function row(h) {
        const b = el('button', 'rp-hit');
        b.type = 'button';
        b.append(el('time', '', clock(h.part.at[h.n])));
        const p = el('span', 'rp-line');
        const { lines } = h.part;
        // 句子都很短，带上前后各一句才看得懂
        const lo = Math.max(0, h.n - 1);
        let hi = Math.min(lines.length - 1, h.n + 1);
        while (hi + 1 < lines.length && spans(h, hi + 1)) hi++;
        for (let n = lo; n <= hi; n++) {
            const s = el('span', n === h.n || spans(h, n) ? 'hit' : '');
            paint(s, h.part, n, h.marks);
            p.append(s, ' ');
        }
        b.append(p);
        b.addEventListener('click', () => {
            list.querySelectorAll('.rp-hit.active').forEach(x => x.classList.remove('active'));
            b.classList.add('active');
            open(h);
        });
        return b;
    }
    function put(hits) {
        for (const h of hits) {
            if (state.lastVideo !== h.video) {
                state.lastVideo = h.video;
                const g = el('section', 'rp-group');
                const t = el('h3', '', h.video.title);
                t.append(el('small', '', day(h.video)));
                g.append(t);
                state.group = g;
                state.foot.before(g);
            }
            state.group.append(row(h));
        }
    }
    const tag = (label, word) => {
        const b = el('button', 'rp-tag', label);
        b.type = 'button';
        b.addEventListener('click', () => { input.value = word; search(word); });
        return b;
    };
    function foot() {
        const s = state;
        const left = s.queue.length;
        s.foot.replaceChildren();
        if (s.busy) s.foot.append(el('p', 'rp-note', `正在翻字幕，还有 ${left} 场`));
        else if (s.error) {
            const b = el('button', 'control-btn small', '再试一次');
            b.type = 'button';
            b.addEventListener('click', more);
            s.foot.append(el('p', 'rp-note', '有几场的字幕没读到，可能是网络断了。'), b);
        } else if (s.held.length || left) {
            const b = el('button', 'control-btn small', '接着找');
            b.type = 'button';
            b.addEventListener('click', more);
            s.foot.append(b);
        } else if (s.near.size) {
            // 字一样的列完了。读音一样的不列句子，只把写法列出来给人挑
            const same = el('div', 'rp-try');
            [...s.near].sort((x, y) => y[1] - x[1]).slice(0, 8).forEach(([w, n]) => {
                const b = tag(w, w);
                b.append(el('small', '', n));
                same.append(b);
            });
            s.foot.append(el('p', 'rp-note', `${s.shown ? `找完了，一共 ${s.shown} 句。` : `没找到“${s.text}”。`}读音一样的还有：`), same);
        } else if (!s.shown) {
            s.foot.append(el('p', 'rp-note', `没找到“${s.text}”。换个说法，或者只搜其中两三个字。`), bySense(s.text));
        } else {
            s.foot.append(el('p', 'rp-note', `找完了，一共 ${s.shown} 句。`));
        }
    }
    function bySense(text) {
        const b = el('button', 'control-btn small', '用模糊搜索找找');
        b.type = 'button';
        b.addEventListener('click', () => { setMode('sense'); search(text); });
        return b;
    }
    async function more() {
        const s = state, me = run;
        if (!s || s.busy) return;
        if (s.like) return moreLike();
        s.busy = true;
        s.error = false;
        let room = PAGE;
        foot();
        while (room > 0 && me === run) {
            if (s.held.length) {
                const part = s.held.splice(0, room);
                room -= part.length;
                s.shown += part.length;
                put(part);
                continue;
            }
            if (!s.queue.length) break;
            const vs = s.queue.slice(0, BATCH);
            try {
                await Promise.all(vs.map(v => texts.has(v.bv) || load(`t/${v.bv}.js`)));
            } catch (e) {
                s.error = true;
                break;
            }
            if (me !== run) return;
            s.queue.splice(0, vs.length);
            for (const v of vs) {
                const hits = hitsIn(v, s.words);
                s.held.push(...hits.filter(h => h.exact));
                hits.filter(h => !h.exact).forEach(h => {
                    const w = h.words.join(' ');
                    s.near.set(w, (s.near.get(w) || 0) + 1);
                });
            }
            foot();
        }
        if (me !== run) return;
        s.busy = false;
        foot();
    }

    // ---- 按意思找 ----
    let sense = null;
    function likeRow(h) {
        const b = row(h);
        const lines = h.part.lines.slice(h.n, h.n + h.count).join(' ');
        b.lastChild.replaceChildren(el('span', 'hit', lines), el('small', 'rp-from', `${h.video.title} ${day(h.video)}`));
        return b;
    }
    async function moreLike() {
        const s = state, me = run;
        s.busy = true;
        s.error = false;
        const next = s.found.slice(s.shown, s.shown + 20);
        s.foot.replaceChildren(el('p', 'rp-note', '正在翻字幕…'));
        try {
            await Promise.all([...new Set(next.map(h => videos[h.video].bv))].map(bv => texts.has(bv) || load(`t/${bv}.js`)));
            if (me !== run) return;
            for (const h of next) {
                const video = videos[h.video];
                s.foot.before(likeRow({ ...h, video, part: texts.get(video.bv)[h.part], marks: [] }));
            }
            s.shown += next.length;
        } catch (e) { s.error = true; }
        if (me !== run) return;
        s.busy = false;
        s.foot.replaceChildren();
        if (s.error || s.shown < s.found.length) {
            if (s.error) s.foot.append(el('p', 'rp-note', '有几场的字幕没读到，可能是网络断了。'));
            const b = el('button', 'control-btn small', s.error ? '再试一次' : '再找一些');
            b.type = 'button';
            b.addEventListener('click', more);
            s.foot.append(b);
        } else s.foot.append(el('p', 'rp-note', '越往下越不像了，就列到这里。'));
    }
    async function searchLike(text, me) {
        const f = el('div', 'rp-foot'), note = el('p', 'rp-note', '正在找…');
        f.append(note);
        list.replaceChildren(f);
        list.scrollTop = 0;
        try {
            await start();
            sense = sense || window.LDSSense(load);
            const tell = p => { if (me === run) note.textContent = `第一次用模糊搜索，要先下载 20 MB，已经下了 ${p}%`; };
            const found = await sense.find(text, tell, v => !year || videos[v].date.startsWith(year));
            if (me !== run) return;
            state = { text, like: true, found, shown: 0, foot: f, busy: false };
        } catch (e) {
            if (me !== run) return;
            const b = el('button', 'control-btn small', '再试一次');
            b.type = 'button';
            b.addEventListener('click', () => search(text));
            f.replaceChildren(el('p', 'rp-note', '没连上，检查一下网络再搜一次。'), b);
            return;
        }
        more();
    }
    function setMode(m) {
        mode = m;
        modes.querySelectorAll('.rp-tag').forEach(b => {
            b.classList.toggle('active', b.dataset.mode === m);
            b.setAttribute('aria-pressed', b.dataset.mode === m);
        });
        input.placeholder = HINT[m];
        // 按意思找是最像的排前面，不分新旧
        order.classList.toggle('off', m === 'sense');
    }

    async function search(text) {
        const me = ++run;
        asked = text;
        const clean = [...text.toLowerCase()];
        const words = [...new Set(text.toLowerCase().split(/\s+/).map(w => [...w].filter(c => /[\u4e00-\u9fffa-z0-9]/.test(c)).join('')).filter(Boolean))];
        state = null;
        if (!clean.length || !words.length) return welcome();
        book.classList.remove('empty');
        if (mode === 'sense') return searchLike(text, me);
        list.replaceChildren();
        list.scrollTop = 0;
        const f = el('div', 'rp-foot');
        list.append(f);
        if (words.some(w => w.length < 2)) {
            f.append(el('p', 'rp-note', '每个词至少要两个字。'));
            return;
        }
        f.append(el('p', 'rp-note', '正在找…'));
        let ids;
        try {
            await start();
            const sets = await Promise.all(words.map(candidates));
            ids = sets.reduce((a, b) => { const s = new Set(b); return a.filter(x => s.has(x)); });
        } catch (e) {
            if (me === run) f.replaceChildren(el('p', 'rp-note', '没连上，检查一下网络再搜一次。'));
            return;
        }
        if (me !== run) return;
        let queue = ids.map(i => videos[i]).filter(v => !year || v.date.startsWith(year)).sort((a, b) => a.i - b.i);
        if (!oldFirst) queue.reverse();
        // 长的词放前面，按它来列句子
        words.sort((a, b) => b.length - a.length);
        state = { text, words, queue, held: [], near: new Map(), shown: 0, foot: f, lastVideo: null, group: null, busy: false };
        more();
    }

    // 右边空着的时候画留清楚的，放录播了、或者手机上被本子盖住了才退到后面去
    const narrow = matchMedia('(max-width: 760px), (max-width: 1000px) and (orientation: portrait)');
    const backdrop = () => shell.classList.toggle('art-far', narrow.matches || side.classList.contains('on'));
    narrow.addEventListener('change', backdrop);
    backdrop();

    // ---- 右边：从那一刻开始放，下面是前后说的话 ----
    // 哔哩哔哩的播放器宽到 730 以上，暂停时会盖上一排推荐视频。所以最多给它 720 宽，再整个放大到相框那么大
    const WIDE = 720;
    function fit() {
        const f = screen.querySelector('iframe');
        if (!f) return;
        const k = screen.clientWidth / WIDE;
        f.style.cssText = k > 1 ? `width:${WIDE}px;height:${screen.clientHeight / k}px;transform:scale(${k})` : '';
    }
    new ResizeObserver(fit).observe(screen);

    let now = null;
    function play(sec) {
        const { video, part } = now;
        now.sec = sec;
        // 歌还在放的话先停下
        if (window.__songs && document.querySelector('.songs-mini.running')) window.__songs.toggle();
        const f = el('iframe');
        f.title = `${video.title} 直播回放`;
        f.allow = 'autoplay *; fullscreen *; encrypted-media *';
        f.allowFullscreen = true;
        f.src = `https://player.bilibili.com/player.html?bvid=${video.bv}&p=${part.page}&t=${sec}&autoplay=1&danmaku=0&high_quality=1`;
        screen.replaceChildren(f);
        fit();
        $('rp-when').replaceChildren(`${day(video)} `, link(sec));
    }
    function link(sec) {
        const { video, part } = now;
        const a = el('a', '', `去哔哩哔哩看 ${clock(sec)}`);
        a.href = `https://www.bilibili.com/video/${video.bv}/?p=${part.page}&t=${sec}`;
        a.target = '_blank';
        a.rel = 'noopener';
        return a;
    }
    function open(h) {
        now = { video: h.video, part: h.part };
        side.classList.add('on');
        backdrop();
        $('rp-title').textContent = h.video.title;
        talk.replaceChildren();
        const lo = Math.max(0, h.n - 40), hi = Math.min(h.part.lines.length, h.n + 80);
        let cur = null;
        for (let n = lo; n < hi; n++) {
            const b = el('button', n >= h.n && n < h.n + (h.count || 1) ? 'active' : '');
            b.type = 'button';
            b.append(el('time', '', clock(h.part.at[n])));
            const s = el('span');
            paint(s, h.part, n, h.marks);
            b.append(s);
            b.addEventListener('click', () => {
                talk.querySelectorAll('.active').forEach(x => x.classList.remove('active'));
                b.classList.add('active');
                play(Math.max(0, h.part.at[n] - 1));
            });
            talk.append(b);
            if (n === h.n) cur = b;
        }
        talk.scrollTop = cur.offsetTop - talk.clientHeight / 3;
        play(Math.max(0, h.part.at[h.n] - 2));
    }
    function halt() {
        if (!now || !screen.querySelector('iframe')) return;
        const b = el('button', 'control-btn primary', '接着看');
        b.type = 'button';
        b.addEventListener('click', () => play(now.sec));
        screen.replaceChildren(b);
    }

    $('rp-close').addEventListener('click', () => {
        now = null;
        screen.replaceChildren();
        side.classList.remove('on');
        backdrop();
        list.querySelector('.active:is(.rp-hit, .rp-slip)')?.classList.remove('active');
    });

    // ---- 没搜的时候：贴几张便签，都是她说过的话，点一张从那句开始放 ----
    let picks = [], deck = [];
    const book = panel.querySelector('.rp-book');
    function slips() {
        const cols = [el('div'), el('div')];
        for (let i = 0; i < (list.clientHeight > 700 ? 8 : 6) && picks.length; i++) {
            // 一副牌发完再洗，免得老翻到同一句
            if (!deck.length) deck = picks.map(p => [Math.random(), p]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
            const [bv, at, n, lines] = deck.pop();
            const video = videos.find(v => v.bv === bv);
            const b = el('button', 'rp-slip');
            b.type = 'button';
            b.style.setProperty('--i', i);
            lines.forEach(x => b.append(el('span', '', x)));
            b.append(el('small', '', day(video)));
            b.addEventListener('click', async () => {
                const me = run;
                try { if (!texts.has(bv)) await load(`t/${bv}.js`); } catch (e) { return; }
                if (me !== run) return;
                list.querySelectorAll('.rp-slip.active').forEach(x => x.classList.remove('active'));
                b.classList.add('active');
                open({ video, part: texts.get(bv)[at], n, count: lines.length, marks: [] });
            });
            cols[i % 2].append(b);
        }
        const wall = el('div', 'rp-wall');
        wall.append(...cols);
        return wall;
    }
    function welcome() {
        book.classList.add('empty');
        const chips = el('div', 'rp-try');
        chips.append(el('span', '', '试试'));
        TRY[mode].forEach(w => chips.append(tag(w, w)));
        const head = el('div', 'rp-head');
        const again = el('button', 'control-btn small', '换一批');
        again.type = 'button';
        head.append(el('h2', '', '她说过……'), again);
        let wall = slips();
        again.addEventListener('click', () => { const w = slips(); wall.replaceWith(w); wall = w; });
        const box = el('div', 'rp-hello');
        box.append(chips);
        if (picks.length) box.append(head, wall);
        if (videos.length) box.append(el('p', 'rp-note', `${videos.length} 场直播，字幕是机器听写的，难免有错字。${mode === 'sense' ? '第一次用模糊搜索要先下载 20 MB。' : ''}`));
        list.replaceChildren(box);
        list.scrollTop = 0;
    }

    function start() {
        if (!ready) {
            ready = Promise.all([load('list.js'), load('picks.js').catch(() => {})]).then(() => {
                const ys = [...new Set(videos.map(v => v.date.slice(0, 4)))].reverse();
                if (ys.length > 1) ['', ...ys].forEach(y => {
                    const b = el('button', `rp-tag${y ? '' : ' active'}`, y || '全部');
                    b.type = 'button';
                    b.addEventListener('click', () => {
                        year = y;
                        years.querySelectorAll('.rp-tag').forEach(x => x.classList.toggle('active', x === b));
                        if (asked) search(asked);
                    });
                    years.append(b);
                });
                if (!state && !run) welcome();
            });
            ready.catch(() => { ready = null; });
        }
        return ready;
    }

    $('rp-form').addEventListener('submit', e => {
        e.preventDefault();
        input.blur();
        search(input.value.trim());
    });
    input.addEventListener('input', () => { if (!input.value.trim()) { run++; state = null; asked = ''; welcome(); } });
    modes.addEventListener('click', e => {
        const b = e.target.closest('.rp-tag');
        if (!b || b.dataset.mode === mode) return;
        setMode(b.dataset.mode);
        if (asked) search(asked);
        else welcome();
    });
    order.addEventListener('click', () => {
        oldFirst = !oldFirst;
        order.textContent = oldFirst ? '旧的在前' : '新的在前';
        if (state) search(state.text);
    });
    // 划到底自动接着找
    list.addEventListener('scroll', () => {
        if (state && !state.busy && !state.error && (state.like ? state.shown < state.found.length : state.held.length || state.queue.length) && list.scrollTop + list.clientHeight > list.scrollHeight - 300) more();
    }, { passive: true });

    const tabBtn = document.querySelector('.tab-btn[data-tab="replays"]');
    tabBtn.addEventListener('pointerenter', () => start().catch(() => {}), { once: true });
    document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => {
        if (b === tabBtn) start().catch(() => {});
        // 等这一页滑出去了再停，免得画面当着人的面变黑
        else setTimeout(() => { if (!panel.classList.contains('active')) halt(); }, 260);
    }));
    welcome();
});
