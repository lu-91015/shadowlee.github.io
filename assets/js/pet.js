// 魔法熊猫桌宠：在页面上自己爬来爬去。长什么样、动作怎么摆在 pet-panda.js，这里管它走到哪、做什么。
// 会偷按钮、表情和贴纸抱着跑，拎起来抖两下就还；放歌切时戴上耳机听，戳一下换下一首。
// 能戳（放一句语音）、能拎起来扔、能收起来（右边那排的熊猫按钮再叫出来）。
document.addEventListener('DOMContentLoaded', () => {
    const shell = document.getElementById('shell');
    const toggle = document.getElementById('pet-toggle');
    if (!shell || !toggle || !window.Panda) return;
    const { PART, POSES, REST, FOOT, atlas, draw } = window.Panda;
    const base = (window.SITE_BASE || '/').replace(/\/$/, '');
    const small = matchMedia('(max-width: 760px), (max-width: 1000px) and (orientation: portrait)');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const store = {
        get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
        set(key, value) { try { localStorage.setItem(key, value); } catch (e) {} },
    };
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const mix = (a, b, k) => a + (b - a) * k;
    const ease = (k) => k * k * (3 - 2 * k);
    const rand = (a, b) => a + Math.random() * (b - a);
    const RAD = Math.PI / 180;

    // ---- 搭架子 ----
    const el = document.createElement('div');
    el.className = 'pet';
    el.hidden = true;
    el.innerHTML = '<canvas></canvas><button type="button" class="pet-body" aria-label="戳一下魔法熊猫"></button><button type="button" class="pet-off" aria-label="收起魔法熊猫">×</button>';
    const [canvas, body, off] = el.children;
    const say = document.createElement('div');
    say.className = 'pet-say';
    say.hidden = true;
    const dust = document.createElement('div');
    dust.className = 'pet-dust';
    shell.append(dust, el, say);

    const pen = canvas.getContext('2d');
    const fig = document.createElement('canvas');
    const edge = document.createElement('canvas');
    const img = new Image();
    let S = .14;            // 原图 1 个单位显示成多少像素
    let H = 0;              // 从脚到帽尖多高
    let half = 0;           // 画布的一半
    let dpr = 1;
    let sheet = null;

    function size() {
        S = small.matches ? .108 : clamp(innerHeight / 6000, .12, .175);
        H = 990 * S;
        half = Math.ceil(730 * S);
        dpr = Math.min(3, devicePixelRatio || 1);
        [canvas, fig, edge].forEach((c) => { c.width = c.height = Math.round(half * 2 * dpr); });
        canvas.style.width = canvas.style.height = `${half * 2}px`;
        el.style.setProperty('--half', `${half}px`);
        el.style.setProperty('--w', `${600 * S}px`);
        el.style.setProperty('--h', `${800 * S}px`);
        sheet = atlas(img, S * dpr);
    }

    // ---- 能待的地方 ----
    const shown = (node) => !!node && node.checkVisibility !== undefined
        ? node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
        : !!node && node.offsetParent !== null;
    const tab = () => shell.dataset.tab;
    const reach = () => 300 * S;    // 身子半宽，离墙这么远时正好碰到

    // 地面：窗口底边；歌切那页是播放条的上沿（尺寸和歌切页 .bar 一致）
    function floorY() {
        if (tab() !== 'songs') return innerHeight;
        if (innerWidth < 600 || (innerWidth <= 860 && innerHeight >= 560)) return innerHeight - 126;
        return innerHeight - (innerHeight < 560 ? 66 : 104);
    }
    // 能走的左右范围：让开歌切页自己的桌宠，和别的栏目右下角的小播放条
    function range() {
        let hi = innerWidth - reach();
        if (tab() === 'songs') {
            if (!small.matches && innerHeight >= 560) hi = innerWidth - 240 - reach();
        } else {
            const mini = document.getElementById('songs-mini');
            if (mini && !mini.hidden) hi = Math.min(hi, mini.getBoundingClientRect().left - reach());
        }
        return [reach(), Math.max(reach() + 40, hi)];
    }
    // 墙能爬多高：左边到栏目条下面，右边到换场景那排按钮下面
    function wallTop(side) {
        const col = document.getElementById('scene-pick');
        if (side > 0 && tab() === 'songs') return Infinity;
        if (side > 0 && shown(col)) return toggle.getBoundingClientRect().bottom + 24 + reach();
        // 语音那页左上角是“随便来一句”，别挡着
        const row = tab() === 'voices' ? document.querySelector('#voices-panel .voice-controls').getBoundingClientRect() : null;
        return Math.max(90, innerHeight * .16, row ? row.bottom + 8 : 0) + reach();
    }
    const canClimb = (side) => {
        const [lo, hi] = range();
        return wallTop(side) < floorY() - reach() - 70 && (side < 0 ? lo <= reach() : hi >= innerWidth - reach() - 1);
    };

    // 台子：游戏卡片、表情照片、录播便签的上沿
    function topOf(node) {
        const r = node.getBoundingClientRect();
        const m = /matrix\(([^,]+), ([^,]+)/.exec(getComputedStyle(node).transform);
        const a = m ? Math.atan2(+m[2], +m[1]) : 0;
        const h = node.offsetHeight / 2;
        const cx = (r.left + r.right) / 2;
        const cy = (r.top + r.bottom) / 2;
        return { x: cx + Math.sin(a) * h, y: cy - Math.cos(a) * h, half: node.offsetWidth / 2, a };
    }
    function ledges() {
        const wall = floorY();
        return [...shell.querySelectorAll('.tab-panel.active :is(.game-card, .emote-photo, .rp-slip)')]
            .map((node) => ({ node, ...topOf(node) }))
            .filter((l) => l.half > 60 && l.y > H + 60 && l.y < wall - 90 && l.x > 0 && l.x < innerWidth && shown(l.node) && getComputedStyle(l.node).display !== 'contents');
    }
    const edgeAt = (l, x) => l.y + Math.tan(l.a) * (x - l.x);

    // ---- 它现在怎么样 ----
    const me = { x: 0, y: 0, rot: 0, face: 1, flip: 1, vx: 0, vy: 0, mode: 'off', act: 'stand', t: 0, T: 1, host: null, dx: 0, spin: 0, side: 0, mood: null, moodT: 0 };
    const now = { ...REST };        // 每根骨头当前在哪，慢慢靠向动作要它在的地方
    const lag = { x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0 };
    let talking = false;
    let mine = false;               // 这句语音是不是戳它放的
    let touched = 0;                // 上次有人理它是什么时候
    let mouse = null;
    let clock = 0;
    let lastTab = tab();
    let song = { name: '', running: false };
    let loot = null;                // 偷来的东西：{ node, paint, until }
    let nextTrick = rand(25, 45);   // 下一次捣蛋是什么时候

    function go(mode, set = {}) {
        me.mode = mode;
        me.t = 0;
        Object.assign(me, set);
    }
    const act = (name, T) => go('idle', { act: name, T });
    const ground = () => (me.host ? topOf(me.host).y : floorY());
    const turnTo = (x) => { if (Math.abs(x - me.x) > 4) me.face = x > me.x ? 1 : -1; };

    // 想好下一步做什么
    function plan() {
        const list = [];
        const add = (weight, fn) => list.push([weight, fn]);
        const quiet = clock - touched;
        if (song.running && !me.host && me.act !== 'dance' && Math.random() < .5) return act('dance', rand(5, 9));
        if (!song.running && !talking && clock > nextTrick && trick()) return undefined;
        const [lo, hi] = me.host ? ledgeRange() : range();
        const far = () => (Math.random() < .5 ? rand(lo, Math.min(hi, me.x)) : rand(Math.max(lo, me.x), hi));
        if (me.act !== 'stand') add(14, () => act('stand', rand(1, 2.4)));
        add(9, () => act('sit', rand(2.5, 5)));
        add(7, () => act('eat', rand(3, 5)));
        add(4, () => act('wave', 1.8));
        add(5, () => act('cast', 1.6));
        add(3, () => act('proud', 1.8));
        if (quiet > 25 && !song.running) add(6, () => act('nap', rand(9, 16)));
        if (song.running) { add(60, () => act('listen', rand(5, 10))); add(20, () => act('dance', rand(4, 7))); }
        if (hi - lo > 40) {
            add(me.host ? 10 : 22, () => walk('crawl', far()));
            add(me.host ? 4 : 8, () => walk('walk', far()));
        }
        if (me.host) add(16, () => leap(rand(-1, 1) * 160));
        else {
            [-1, 1].forEach((side) => { if (canClimb(side)) add(8, () => walk('crawl', side < 0 ? reach() : innerWidth - reach(), side)); });
        }
        const spots = ledges().filter((l) => l.node !== me.host);
        if (spots.length) add(16, () => { const l = spots[Math.floor(Math.random() * spots.length)]; fly(l.x + rand(-.5, .5) * l.half, null, l.node); });
        add(9, () => fly(rand(...range()), null, null));
        add(34, () => soar());
        let pick = Math.random() * list.reduce((sum, [w]) => sum + w, 0);
        for (const [w, fn] of list) if ((pick -= w) <= 0) return fn();
        return act('stand', 1);
    }

    function ledgeRange() {
        const l = topOf(me.host);
        return [l.x - l.half + 260 * S, l.x + l.half - 260 * S];
    }
    function walk(gait, x, wall = 0) {
        turnTo(x);
        go('walk', { act: gait, goal: me.host ? x - topOf(me.host).x : x, side: wall });
    }
    function leap(vx) {
        turnTo(me.x + vx);
        me.host = null;
        go('air', { act: 'jump', vx, vy: -430, spin: 0 });
        puff(3);
    }
    // 骑扫帚过去：先蹲一下，再划一道弧
    function fly(x, y, node) {
        turnTo(x);
        const flying = me.mode === 'soar' || me.mode === 'hover';
        const from = [me.x, me.y - (me.mode === 'climb' || flying ? 0 : 10)];
        const air = () => (node ? edgeAt(topOf(node), x) : y ?? floorY());
        const top = flying ? mix(from[1], Math.min(from[1], air()), .5) : clamp(Math.min(from[1], air()) - rand(120, 260), H + 80, innerHeight);
        const span = Math.hypot(x - from[0], air() - from[1]) + 200;
        go('fly', { act: 'crouch', from, goal: x, air, node, top, T: clamp(span / 300, flying ? 1.1 : 1.6, 4.5), trail: 0 });
        if (flying) { me.t = .28; me.act = 'fly'; me.trail = .28; }
    }
    // 在页面上兜一圈：串几个空中的点，有时翻个跟头，有时半路停下来发呆
    function soar(legs = Math.round(rand(2, 4))) {
        const lift = 430 * S;
        const a = me.rot * RAD;
        const start = [me.x + Math.sin(a) * lift, me.y - Math.cos(a) * lift];
        const lo = Math.max(60, reach() * 1.3);
        const hi = innerWidth - lo - (small.matches ? 0 : 60);
        const top = 80 + H * .62;
        const low = Math.max(top + 30, floorY() - H * 1.15);
        const pts = [{ x: start[0], y: start[1] }];
        let side = start[0] > innerWidth / 2 ? -1 : 1;
        for (let i = 0; i < legs; i++) {
            const mid = (lo + hi) / 2;
            pts.push({ x: side > 0 ? rand(mid, hi) : rand(lo, mid), y: rand(top, low) });
            side = -side;
        }
        // 跟头：在最后一段前面插一个圆
        const r = Math.min(H * .62, (low - top) / 2);
        if (r > 45 && Math.random() < .5) {
            const p = pts[pts.length - 1];
            const dir = p.x >= pts[pts.length - 2].x ? 1 : -1;
            const cx = clamp(p.x, lo + r, hi - r);
            const cy = clamp(p.y, top + r, low - r);
            pts.pop();
            for (let i = 0; i <= 8; i++) {
                const t = i * Math.PI / 4;
                pts.push({ x: cx + dir * Math.sin(t) * r, y: cy + Math.cos(t) * r, loop: i > 0 });
            }
        }
        const p = pts[pts.length - 1];
        const q = pts[pts.length - 2];
        pts.push({ x: clamp(p.x + (p.x - q.x) * .35, lo, hi), y: clamp(p.y + (p.y - q.y) * .2, top, low) });
        turnTo(pts[1].x);
        go('soar', { act: 'crouch', pts, u: 0, pace: rand(.85, 1.35), trail: 0, wait: me.mode === 'hover' ? 0 : .28, v: 0 });
    }
    // 落下来，或者先停在半空
    function rest() {
        if (!loot && Math.random() < .55) {
            const pose = song.running ? 'hoverSing' : Math.random() < .3 ? 'hoverWave' : 'hover';
            return go('hover', { act: pose, T: pose === 'hoverWave' ? 2 : rand(2.5, 6) });
        }
        return touchDown();
    }
    function touchDown() {
        const spots = loot ? [] : ledges();
        if (spots.length && Math.random() < .5) {
            const l = spots[Math.floor(Math.random() * spots.length)];
            return fly(l.x + rand(-.5, .5) * l.half, null, l.node);
        }
        const [lo, hi] = range();
        return fly(clamp(me.x + me.face * rand(60, 260), lo, hi), null, null);
    }

    // ---- 每一帧 ----
    const G = 2400;
    const MOVES = {
        idle() {
            stick();
            if (me.act === 'cast' && me.t > .45 && !me.done) { me.done = true; burst(); }
            if (me.t > me.T) plan();
        },
        walk(dt) {
            const goal = me.host ? topOf(me.host).x + me.goal : clamp(me.goal, ...range());
            const step = (me.act === 'crawl' ? 640 : 480) * S * dt;
            if (Math.abs(goal - me.x) <= step) {
                me.x = goal;
                stick();
                if (me.side && !me.host && canClimb(me.side)) return go('corner', { act: 'crawl', up: true });
                return act('stand', rand(.4, 1.6));
            }
            me.face = goal > me.x ? 1 : -1;
            me.x += me.face * step;
            if (me.host) me.dx = me.x - topOf(me.host).x;
            return stick();
        },
        // 从地面拐上墙，或者从墙上拐回地面
        corner() {
            const q = ease(Math.min(1, me.t / .55));
            const k = me.up ? q : 1 - q;
            const r = reach();
            me.rot = -90 * me.side * k;
            me.x = me.side > 0 ? innerWidth - r * (1 - k) : r * (1 - k);
            me.y = floorY() - r * k;
            if (q < 1) return;
            if (me.up) go('climb', { act: 'crawl', goal: rand(wallTop(me.side), floorY() - r - 60) });
            else act('stand', rand(.5, 1.5));
        },
        climb(dt) {
            const lift = me.goal < me.y ? -1 : 1;
            const step = 520 * S * dt;
            me.x = me.side > 0 ? innerWidth : 0;
            me.rot = -90 * me.side;
            me.face = me.side * -lift;
            if (Math.abs(me.goal - me.y) > step) { me.y += lift * step; return; }
            if (me.goal >= floorY() - reach() - 1) go('corner', { act: 'crawl', up: false });
            else go('cling', { act: 'cling', T: rand(1.2, 3.5) });
        },
        cling() {
            me.x = me.side > 0 ? innerWidth : 0;
            me.y = Math.min(me.y, floorY() - reach());
            if (me.t < me.T) return;
            const dice = Math.random();
            if (dice < .25) go('climb', { act: 'crawl', goal: floorY() - reach() });
            else if (dice < .4 && canClimb(me.side)) go('climb', { act: 'crawl', goal: rand(wallTop(me.side), floorY() - reach() - 60) });
            else if (dice < .6) {
                me.x = innerWidth / 2 + me.side * (innerWidth / 2 - reach() * .6);
                leap(-me.side * rand(160, 380));
            } else soar();
        },
        fly() {
            const wait = .28;
            if (me.t < wait) return;
            if (me.node && !shown(me.node)) { me.node = null; me.air = floorY; }
            me.act = 'fly';
            const k = ease(Math.min(1, (me.t - wait) / me.T));
            const end = me.air();
            const px = me.x;
            const u = 1 - k;
            me.x = u * u * me.from[0] + 2 * u * k * (me.from[0] + me.goal) / 2 + k * k * me.goal;
            me.y = u * u * u * me.from[1] + 3 * u * u * k * me.top + 3 * u * k * k * me.top + k * k * k * end;
            me.rot = mix(me.rot, clamp((me.x - px) * me.face * 1.2, -8, 8) * -me.face, .1);
            if (me.t - me.trail > .11) { me.trail = me.t; trail(); }
            if (k < 1) return;
            if (me.then) return me.then();
            me.host = me.node;
            if (me.host) me.dx = me.x - topOf(me.host).x;
            me.rot = 0;
            puff(3);
            return go('land', { act: 'crouch', T: .22 });
        },
        soar(dt) {
            if (me.t < me.wait) return undefined;
            const n = me.pts.length - 1;
            const i = Math.min(n - 1, Math.floor(me.u));
            const f = me.u - i;
            const [a, b, c, d] = [me.pts[Math.max(0, i - 1)], me.pts[i], me.pts[i + 1], me.pts[Math.min(n, i + 2)]];
            // 过每个点的平滑曲线，按弧长走，快慢才匀
            const at = (k) => .5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f);
            const slope = (k) => .5 * ((c[k] - a[k]) + 2 * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f + 3 * (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f);
            const vx = slope('x');
            const vy = slope('y');
            const speed = (loot ? 1.25 : me.pace) * (small.matches ? 210 : 290);
            me.v = mix(me.v, n - me.u < .6 ? speed * .55 : speed, 1 - Math.exp(-dt * 3));
            me.u += me.v * dt / Math.max(30, Math.hypot(vx, vy));
            const over = c.loop || b.loop;
            if (!over && Math.abs(vx) > 20) me.face = vx > 0 ? 1 : -1;
            me.act = over || me.pace > 1.15 ? 'zoom' : 'fly';
            let tilt = Math.atan2(vy, vx * me.face) / RAD * me.face;
            if (over) { while (tilt - me.rot > 180) tilt -= 360; while (tilt - me.rot < -180) tilt += 360; }
            else { me.rot = ((me.rot % 360) + 540) % 360 - 180; tilt = clamp(tilt, -24, 24); }
            me.rot = mix(me.rot, tilt, 1 - Math.exp(-dt * (over ? 20 : 6)));
            const r = me.rot * RAD;
            const lift = 430 * S;
            me.x = at('x') - Math.sin(r) * lift;
            me.y = at('y') + Math.cos(r) * lift;
            if (me.t - me.trail > .09) { me.trail = me.t; trail(); }
            if (me.u >= n) return rest();
            return undefined;
        },
        hover(dt) {
            me.rot = mix(me.rot, 0, 1 - Math.exp(-dt * 6));
            if (me.t < me.T) return undefined;
            return Math.random() < .45 ? soar(2) : touchDown();
        },
        air(dt) {
            const was = me.y;
            me.vy += G * dt;
            me.x += me.vx * dt;
            me.y += me.vy * dt;
            me.rot = mix(me.rot, 0, 1 - Math.exp(-dt * 4)) + me.spin * dt;
            me.spin *= Math.exp(-dt * 3);
            if (me.vy > 500 && me.act === 'jump') me.act = 'fall';
            const side = Math.sign(me.x - innerWidth / 2);
            const out = me.x < reach() * .8 || me.x > innerWidth - reach() * .8;
            if (out && Math.sign(me.vx) === side) {
                // 扔得够猛就扒在墙上，不然弹回来
                if (Math.abs(me.vx) > 520 && canClimb(side) && me.y > wallTop(side) && me.y < floorY() - reach()) {
                    puff(3);
                    return go('cling', { act: 'cling', side, face: side, rot: -90 * side, spin: 0, T: rand(1, 2) });
                }
                me.x = clamp(me.x, reach() * .8, innerWidth - reach() * .8);
                me.vx *= -.45;
            }
            if (me.vy <= 0) return undefined;
            const l = ledges().find((e) => Math.abs(me.x - e.x) < e.half - 30 && was <= edgeAt(e, me.x) + 4 && me.y >= edgeAt(e, me.x));
            const f = floorY();
            if (!l && me.y < f) return undefined;
            me.host = l ? l.node : null;
            me.y = l ? edgeAt(l, me.x) : f;
            if (l) me.dx = me.x - l.x;
            else me.x = clamp(me.x, ...range());
            me.rot = 0;
            const hit = me.vy;
            puff(hit > 900 ? 6 : 3);
            return go('land', { act: 'squash', T: .24, hard: hit > 1900 });
        },
        land() {
            stick();
            if (me.t < me.T) return;
            if (loot) { me.hard = false; flee(); return; }
            if (me.hard) { me.hard = false; act('dizzy', 2.4); } else act('stand', rand(.6, 1.4));
        },
        // 抱着东西跑：鼠标追过来就往另一边逃，逃不掉就从头顶跳过去
        flee(dt) {
            if (stick()) return;
            if (!loot) return act('stand', 1);
            if (clock > loot.until) return bringBack();
            const [lo, hi] = range();
            const near = mouse && clock - mouse.t < 1.5 && Math.abs(mouse.x - me.x) < 150 && me.y - mouse.y < H * 1.6;
            if (near && !me.scared) {
                me.scared = clock + 1;
                const away = me.x >= mouse.x ? 1 : -1;
                const room = away > 0 ? hi - me.x : me.x - lo;
                if (Math.random() < .35) return soar(1);
                if (room < 130) {
                    turnTo(me.x - away);
                    puff(3);
                    return go('air', { act: 'jump', vx: -away * 520, vy: -820, spin: 0 });
                }
                Object.assign(me, { act: 'run', goal: me.x + away * Math.min(room, rand(260, 480)) });
            }
            if (me.scared && clock > me.scared) me.scared = 0;
            if (me.act === 'tease') {
                if (me.t > me.T) Object.assign(me, { act: 'run', goal: me.x < (lo + hi) / 2 ? rand((lo + hi) / 2, hi) : rand(lo, (lo + hi) / 2) });
                return undefined;
            }
            const step = (me.scared ? 2400 : 1500) * S * dt;
            const goal = clamp(me.goal, lo, hi);
            if (Math.abs(goal - me.x) <= step) { me.x = goal; me.t = 0; me.T = rand(1, 2.2); me.act = 'tease'; return undefined; }
            me.face = goal > me.x ? 1 : -1;
            me.x += me.face * step;
            return undefined;
        },
        held(dt) {
            // 拎着帽子，身子像钟摆一样晃
            const ax = clamp((grab.x - grab.px) / Math.max(dt, .004) - grab.v, -3000, 3000);
            grab.v = (grab.x - grab.px) / Math.max(dt, .004);
            grab.px = grab.x;
            grab.w += (-34 * Math.sin(me.rot * RAD) - 3.4 * grab.w + ax * .012) * dt;
            me.rot = clamp(me.rot + grab.w * dt / RAD, -75, 75);
            // 来回抖：换一次方向算一下
            const way = Math.abs(grab.v) > 260 ? Math.sign(grab.v) : 0;
            if (way && way !== grab.way) { grab.shakes += grab.way ? 1 : 0; grab.way = way; }
            if (loot && grab.shakes >= 3) giveBack();
            const len = H * .72;
            me.x = grab.x - Math.sin(me.rot * RAD) * len;
            me.y = grab.y + Math.cos(me.rot * RAD) * len;
        },
    };

    // 踩在地上或台子上；台子没了、地面变高变低，就跟着掉下去或跳上来
    function stick() {
        if (me.host) {
            const l = topOf(me.host);
            if (!shown(me.host) || !me.host.closest('.tab-panel.active') || l.y < H * .5 || l.y > floorY() - 20) {
                me.host = null;
                go('air', { act: 'fall', vx: 0, vy: 0 });
                return true;
            }
            me.x = l.x + me.dx;
            me.y = edgeAt(l, me.x);
            me.rot = l.a / RAD;
            return false;
        }
        me.rot = 0;
        const f = floorY();
        me.x = clamp(me.x, ...range());
        if (me.y < f - 3) { go('air', { act: 'fall', vx: 0, vy: 0 }); return true; }
        me.y = me.y > f + 3 ? mix(me.y, f, calm ? 1 : .25) : f;
        return false;
    }

    // ---- 捣蛋 ----
    const inside = (r) => r.top > 70 && r.bottom < floorY() - 10 && r.left > 0 && r.right < innerWidth;
    function targets() {
        const q = { voices: '#voices-panel .voice-btn, .sticker', emotes: '.emote-card' }[tab()];
        if (!q) return [];
        return [...shell.querySelectorAll(q)].filter((node) => {
            const r = node.getBoundingClientRect();
            if (!inside(r) || !shown(node) || node.matches('.active, .drag, .stolen')) return false;
            // 被列表边缘切掉一半的不偷；鼠标正指着的也不偷
            const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
            return node.contains(top) && !(mouse && Math.hypot(mouse.x - (r.left + r.right) / 2, mouse.y - (r.top + r.bottom) / 2) < 140);
        });
    }
    // 把偷来的东西画在怀里：按钮重画一个，表情和贴纸直接用原图
    function lootPaint(node) {
        const w = node.offsetWidth;
        const h = node.offsetHeight;
        if (node.matches('.voice-btn')) {
            // 先记下来：偷走以后原来的按钮会变成空位，颜色就没了
            const { backgroundColor: paper, color: ink, fontSize, fontFamily } = getComputedStyle(node);
            const k = Math.min(.9 / S, 880 / w, 230 / h);
            const text = node.textContent.trim();
            return (g) => {
                g.scale(k, k);
                g.beginPath();
                g.roundRect(-w / 2, -h / 2, w, h, h / 2);
                g.fillStyle = paper;
                g.strokeStyle = ink;
                g.lineWidth = 5;
                g.stroke();
                g.fill();
                g.fillStyle = ink;
                g.font = `${fontSize} ${fontFamily}`;
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.fillText(text, 0, 1);
            };
        }
        const pic = node.querySelector('img');
        const r = (pic.naturalWidth || 1) / (pic.naturalHeight || 1);
        const [iw, ih] = r > 1 ? [390, 390 / r] : [390 * r, 390];
        const card = node.matches('.emote-card, .photo');
        return (g) => {
            if (card) {
                g.beginPath();
                g.roundRect(-iw / 2 - 18, -ih / 2 - 18, iw + 36, ih + 36, 50);
                g.fillStyle = '#fff';
                g.strokeStyle = '#c9d3e2';
                g.lineWidth = 6;
                g.stroke();
                g.fill();
            }
            if (pic.complete && pic.naturalWidth) g.drawImage(pic, -iw / 2, -ih / 2, iw, ih);
        };
    }
    function trick(node) {
        const list = node ? [node] : targets();
        nextTrick = clock + rand(100, 190);
        if (calm || loot || !list.length) return false;
        const it = list[Math.floor(Math.random() * list.length)];
        const spot = () => { const r = it.getBoundingClientRect(); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 + 155 * S }; };
        fly(spot().x, spot().y, null);
        me.then = () => {
            me.then = null;
            me.rot = 0;
            if (!it.isConnected || !shown(it) || !inside(it.getBoundingClientRect()) || it.matches('.active, .drag')) return go('air', { act: 'jump', vx: 0, vy: -200, spin: 0 });
            loot = { node: it, paint: lootPaint(it), until: clock + 26 };
            it.classList.add('stolen');
            feel('star', 'laugh', 1);
            // 头两次告诉人怎么要回来
            const told = +store.get('shell.pet.trick') || 0;
            if (told < 2) { store.set('shell.pet.trick', told + 1); speak('拎起我抖两下，才还给你', 5000); }
            return go('air', { act: 'jump', vx: (me.x < innerWidth / 2 ? 1 : -1) * 120, vy: -420, spin: 0 });
        };
        return true;
    }
    function flee() {
        go('flee', { act: 'tease', T: .5, scared: 0 });
    }
    // 没人抓就自己飞回去放好
    function bringBack() {
        const { node } = loot;
        const r = node.getBoundingClientRect();
        if (!node.isConnected || !shown(node) || !inside(r)) { giveBack(); return act('stand', 1); }
        fly((r.left + r.right) / 2, (r.top + r.bottom) / 2 + 155 * S, null);
        me.then = () => {
            me.then = null;
            giveBack(true);
            return go('air', { act: 'jump', vx: 0, vy: -260, spin: 0 });
        };
        return undefined;
    }
    // 还回去：从怀里飞回原来的位置。quick 是直接放好，不飞
    function giveBack(quick) {
        if (!loot) return;
        const { node } = loot;
        loot = null;
        nextTrick = clock + rand(100, 190);
        const home = () => {
            node.classList.remove('stolen');
            if (!calm && node.isConnected && shown(node)) node.animate([{ scale: 1.25 }, { scale: .94 }, { scale: 1 }], { duration: 320, easing: 'ease-out' });
        };
        if (quick || calm || !node.isConnected || !shown(node)) { home(); return; }
        burst();
        feel('ouch', 'wavy', 1);
        const r = node.getBoundingClientRect();
        const ghost = node.cloneNode(true);
        ghost.classList.remove('stolen', 'picked');
        ghost.removeAttribute('id');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.tabIndex = -1;
        Object.assign(ghost.style, { position: 'absolute', left: `${r.left}px`, top: `${r.top}px`, width: `${node.offsetWidth}px`, height: `${node.offsetHeight}px`, margin: 0, transform: 'none' });
        dust.append(ghost);
        const a = me.rot * RAD;
        const dx = me.x + Math.sin(a) * 155 * S - (r.left + r.right) / 2;
        const dy = me.y - Math.cos(a) * 155 * S - (r.top + r.bottom) / 2;
        const fin = () => { ghost.remove(); home(); };
        const move = ghost.animate([
            { transform: `translate(${dx}px, ${dy}px) scale(.8)` },
            { transform: `translate(${dx * .5}px, ${Math.min(dy, 0) * .5 - 70}px) rotate(200deg) scale(1)`, offset: .55 },
            { transform: 'translate(0, 0) rotate(360deg) scale(1)' },
        ], { duration: 620, easing: 'ease-in-out' });
        move.onfinish = fin;
        move.oncancel = fin;
    }
    // 点它留下的空位，也马上还，按钮照常有用
    shell.addEventListener('pointerdown', (e) => {
        if (loot && e.target.closest('.stolen') === loot.node) { giveBack(true); if (me.mode === 'flee') act('shock', .8); }
    }, true);

    // ---- 听歌 ----
    document.addEventListener('song-change', (e) => {
        const was = song;
        song = e.detail;
        if (el.hidden || calm) return;
        if (song.running && (!was.running || was.name !== song.name)) {
            title(song.name);
            if ((me.mode === 'idle' || me.mode === 'walk') && !loot) act('dance', rand(5, 8));
        }
        if (!song.running && was.running && /dance|listen/.test(me.act)) act('stand', 1.5);
    });
    // 头上冒歌名。歌切那页自己的桌宠已经写着了，不重复
    function title(name) {
        if (tab() !== 'songs' && !document.hidden) speak(`♪ ${name}`, 4500);
    }

    // 眨眼、耳朵、看鼠标、说话时动嘴
    const life = { blink: 2, ear: 4, turn: 0 };
    function paint(dt) {
        const pose = POSES[me.act](me.t);
        const want = { ...REST, ...pose };
        const k = 1 - Math.exp(-dt * (me.mode === 'air' || me.mode === 'held' ? 26 : 17));
        // 在墙上：头转正一些，脸离墙远一点
        const wall = (me.rot / 90) * me.face * (me.mode === 'climb' || me.mode === 'cling' || me.mode === 'corner' ? 1 : 0);
        want.h += 52 * wall;
        if (wall < 0) want.hx += 95 * wall;
        if (loot) Object.assign(want, { F1: -24, F2: -72, B1: -156, B2: -108, FS: .85, BS: .85 });
        const idle = (me.mode === 'idle' && /stand|sit/.test(me.act)) || (me.mode === 'hover' && me.act === 'hover');
        let ex = 0;
        let ey = 0;
        if (idle && mouse && clock - mouse.t < 4) {
            const gx = mouse.x - me.x;
            const gy = mouse.y - (me.y - H * .55);
            const d = Math.max(120, Math.hypot(gx, gy));
            if (gx * me.face < -60 && clock - life.turn > 1.2) { me.face *= -1; life.turn = clock; }
            want.tx += 7 * gx * me.face / d;
            want.ty -= 10 * gy / d;
            ex = 6 * gx * me.face / d;
            ey = -6 * gy / d;
        }
        Object.keys(REST).forEach((key) => { now[key] = mix(now[key], want[key], k); });
        me.flip = mix(me.flip, me.face, 1 - Math.exp(-dt * 20));

        const flip = Math.abs(me.flip) < .12 ? .12 * Math.sign(me.flip || 1) : me.flip;
        const a = me.rot * RAD;
        const cx = me.x + Math.sin(a) * 430 * S;
        const cy = me.y - Math.cos(a) * 430 * S;

        // 帽子、耳朵、披风：追着脑袋跑，慢半拍
        const hx = me.x + Math.sin(a) * 700 * S;
        const hy = me.y - Math.cos(a) * 700 * S;
        lag.vx += ((hx - lag.px) * 190 - lag.vx * 13) * dt;
        lag.vy += ((hy - lag.py) * 190 - lag.vy * 13) * dt;
        lag.px += lag.vx * dt;
        lag.py += lag.vy * dt;
        const ox = clamp((hx - lag.px) / S, -500, 500);
        const oy = clamp((hy - lag.py) / S, -500, 500);
        lag.x = (ox * Math.cos(a) + oy * Math.sin(a)) * Math.sign(flip);
        lag.y = -ox * Math.sin(a) + oy * Math.cos(a);

        const mood = me.mood && clock < me.moodT ? me.mood : null;
        const look = { top: 0, sole: 0, broom: 0, item: null, fx: null, ...pose, ...now, t: me.t, ex, ey };
        look.ev = (mood && mood.ev) || pose.ev || 'open';
        look.mo = (mood && mood.mo) || pose.mo || 'smile';
        if (talking && me.mode !== 'held') look.mo = Math.sin(clock * 19) + Math.sin(clock * 11.3) > 0 ? 'laugh' : 'smile';
        if (clock > life.blink && /open|star|wet/.test(look.ev)) {
            look.ev = 'shut';
            if (clock > life.blink + .13) life.blink = clock + rand(2, 5.5);
        }
        if (clock > life.ear + .35) life.ear = clock + rand(2.5, 7);
        look.ear = clock > life.ear ? 11 * Math.sin((clock - life.ear) * 18) : 0;
        look.breeze = Math.sin(clock * 1.9);
        look.puff = .5 + .5 * Math.sin(me.t * 1.5 - 1);
        look.glow = me.act === 'cast' ? Math.max(0, Math.sin((me.t - .3) * 3)) : .25 + .25 * Math.sin(clock * 5);
        look.left = flip < 0;
        look.phones = song.running;
        if (loot) Object.assign(look, { loot: loot.paint, top: 0, item: null, sole: 0 });

        const g = fig.getContext('2d');
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, fig.width, fig.height);
        const s = S * dpr;
        const c = Math.cos(a) * s;
        const n = Math.sin(a) * s;
        const fx = (me.x - cx + half) * dpr;
        const fy = (me.y - cy + half) * dpr;
        g.imageSmoothingQuality = 'high';
        draw(g, sheet, [c * flip, n * flip, -n, c, fx - c * flip * FOOT[0] + n * FOOT[1], fy - n * flip * FOOT[0] - c * FOOT[1]], look, lag);

        // 贴纸的白边
        const e = edge.getContext('2d');
        e.globalCompositeOperation = 'copy';
        e.drawImage(fig, 0, 0);
        e.globalCompositeOperation = 'source-in';
        e.fillStyle = '#fff';
        e.fillRect(0, 0, edge.width, edge.height);
        const w = (small.matches ? 2.2 : 3) * dpr;
        pen.clearRect(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < 16; i++) pen.drawImage(edge, Math.cos(i * Math.PI / 8) * w, Math.sin(i * Math.PI / 8) * w);
        pen.drawImage(fig, 0, 0);

        el.style.transform = `translate(${cx - half}px, ${cy - half}px)`;
        if (!say.hidden) {
            const sw = say.offsetWidth / 2 + 12;
            const top = cy - H * .56 - 14;
            const under = top < say.offsetHeight + 70;
            say.classList.toggle('under', under);
            say.style.transform = `translate(${clamp(cx, sw, innerWidth - sw)}px, ${under ? cy + H * .56 : top}px)`;
        }
    }

    let last = 0;
    let frame = 0;
    let odd = false;
    function loop(ms) {
        frame = requestAnimationFrame(loop);
        const still = me.mode === 'idle' && !/dance|listen|cast/.test(me.act) && Math.abs(me.flip - me.face) < .02;
        odd = !odd;
        if (still && odd) return;           // 坐着、睡觉时一半的帧就够了
        const dt = Math.min(.05, (ms - last) / 1000 || .016);
        last = ms;
        tick(dt);
    }
    function tick(dt) {
        clock += dt;
        me.t += dt;
        if (lastTab !== tab()) {
            lastTab = tab();
            if (loot) { giveBack(true); if (me.mode === 'flee') act('shock', .6); }
            if (me.then) { me.then = null; me.air = floorY; }
            nextTrick = Math.max(nextTrick, clock + 12);
            if (song.running) title(song.name);
            if (me.mode === 'fly' && me.node) { me.node = null; me.air = floorY; }
            if ((me.mode === 'climb' || me.mode === 'cling') && !canClimb(me.side)) {
                me.x = innerWidth / 2 + me.side * (innerWidth / 2 - reach());
                leap(-me.side * 200);
            }
        }
        MOVES[me.mode]?.(dt);
        if (me.act === 'nap' && me.t > (me.zz || 0) + 1.7) { me.zz = me.t; fleck('zzz', me.face * 250, -760, { x: me.face * 30, y: -46, life: 1900, s: .8 }); }
        if (me.act !== 'nap') me.zz = 0;
        if (song.running && !loot && clock > (me.sing || 0)) { me.sing = clock + rand(.5, 1); fleck(Math.random() < .5 ? '♪' : '♫', rand(-260, 260), -880, { x: rand(-24, 24), y: rand(-60, -34), life: 1500, r: rand(-20, 20) }); }
        if (me.act !== 'cast') me.done = false;
        paint(dt);
    }

    // ---- 小东西：星星、心、尘土 ----
    // x y 是离脚多远（原图单位），之后按像素飘
    function fleck(name, x, y, { x: dx = 0, y: dy = 0, life: ms = 900, s = 1, r = 0, grow = 1 } = {}) {
        if (calm || document.hidden) return;
        const [px, py, w, h] = PART[name] || [0, 0, 72, 80];
        const { c, k } = sheet;
        const bit = document.createElement('canvas');
        bit.width = Math.max(1, Math.round(w * k));
        bit.height = Math.max(1, Math.round(h * k));
        const b = bit.getContext('2d');
        if (PART[name]) b.drawImage(c, px * k, py * k, w * k, h * k, 0, 0, bit.width, bit.height);
        else {
            // 音符
            b.scale(k, k);
            b.font = '700 68px sans-serif';
            b.textAlign = 'center';
            b.textBaseline = 'middle';
            b.lineJoin = 'round';
            b.lineWidth = 12;
            b.strokeStyle = '#fff';
            b.strokeText(name, w / 2, h / 2);
            b.fillStyle = '#5a63c8';
            b.fillText(name, w / 2, h / 2);
        }
        const cw = w * 2 * S * s;
        bit.style.width = `${cw}px`;
        const a = me.rot * RAD;
        const X = me.x + (x * Math.cos(a) - y * Math.sin(a)) * S - cw / 2;
        const Y = me.y + (x * Math.sin(a) + y * Math.cos(a)) * S - h * S * s;
        dust.append(bit);
        bit.animate([
            { transform: `translate(${X}px, ${Y}px) scale(.3)`, opacity: 0 },
            { transform: `translate(${X + dx * .4}px, ${Y + dy * .4}px) rotate(${r * .4}deg) scale(1)`, opacity: 1, offset: .25 },
            { transform: `translate(${X + dx}px, ${Y + dy}px) rotate(${r}deg) scale(${grow})`, opacity: 0 },
        ], { duration: ms, easing: 'cubic-bezier(.2, .7, .4, 1)' }).onfinish = () => bit.remove();
    }
    const puff = (n) => { for (let i = 0; i < n; i++) fleck('puff', (i / (n - 1) - .5) * 420, -30, { x: (i / (n - 1) - .5) * 60, y: rand(-14, -4), life: rand(420, 640), s: rand(.35, .55) }); };
    const trail = () => fleck(Math.random() < .4 ? 'fxstarb' : 'fxstar', -me.face * 430, -90 + rand(-60, 60), { x: -me.face * rand(10, 40), y: rand(16, 46), life: rand(800, 1300), s: rand(.35, .75), r: rand(-160, 160), grow: .4 });
    const hearts = () => { for (let i = 0; i < 4; i++) setTimeout(() => fleck('heart', rand(-240, 240), -780, { x: rand(-26, 26), y: rand(-70, -36), life: 1100, s: rand(.7, 1.1), r: rand(-24, 24) }), i * 90); };
    const burst = () => { for (let i = 0; i < 9; i++) { const a = i * 40 * RAD; fleck(i % 3 ? 'fxstar' : 'fxstarb', me.face * 230, -560, { x: Math.cos(a) * rand(60, 110), y: Math.sin(a) * rand(50, 90) - 20, life: rand(800, 1200), s: rand(.5, .9), r: rand(-200, 200), grow: .3 }); } };

    // ---- 说话 ----
    let sayTimer = 0;
    function speak(text, ms) {
        clearTimeout(sayTimer);
        say.textContent = text;
        say.hidden = !text;
        if (text && ms) sayTimer = setTimeout(() => { say.hidden = true; }, ms);
    }
    document.addEventListener('voice-change', (e) => {
        const text = e.detail;
        talking = !!text;
        if (el.hidden) return;
        if (text && me.mode === 'idle' && me.act === 'nap') act('stand', 2);
        // 语音那页画里的她自己有气泡，这里就不重复写
        if (mine && tab() !== 'voices') speak(text, 0);
        if (!text && mine) { mine = false; speak(''); }
    });

    // ---- 戳 ----
    let pokes = [];
    const feel = (ev, mo, s = 1.4) => { me.mood = { ev, mo }; me.moodT = clock + s; };
    function poke() {
        const napping = me.act === 'nap';
        touched = clock;
        pokes = pokes.filter((t) => clock - t < 2.5).concat(clock);
        const onGround = me.mode === 'idle' || me.mode === 'walk';
        // 抱着东西时戳它：第一下吓一跳，第二下就拿不住了
        if (loot) {
            loot.pokes = (loot.pokes || 0) + 1;
            feel('small', 'o', .8);
            if (loot.pokes < 2) { if (me.mode === 'flee') Object.assign(me, { act: 'tease', t: 0, T: .3 }); return; }
            giveBack();
            if (me.mode === 'flee') act('shy', 1.8);
            return;
        }
        if (pokes.length >= 6 && onGround) {
            pokes = [];
            act('dizzy', 2.6);
            return;
        }
        if (napping) act('shock', .7);
        else if (me.mode === 'hover') Object.assign(me, { act: 'hoverWave', t: 0, T: 1.8 });
        else if (onGround) act(['laugh', 'shy', 'wave', 'proud', 'cast'][Math.floor(Math.random() * 5)], 1.7);
        else feel('happy', 'laugh');
        hearts();
        // 在放歌：换下一首
        if (song.running) {
            if (clock - (me.skip || -9) > 1.2 && window.__songs?.next) { me.skip = clock; window.__songs.next(); }
            if (calm) tick(.4);
            return;
        }
        // 歌切和录播在放声音，不插嘴
        if (/songs|replays/.test(tab())) return;
        mine = true;
        document.getElementById('random-btn').click();
        if (calm) tick(.4);
    }
    body.addEventListener('click', () => {
        if (grab.moved) { grab.moved = false; return; }
        poke();
    });

    // ---- 拎起来 ----
    const grab = { on: false, moved: false, x: 0, y: 0, px: 0, v: 0, w: 0, log: [] };
    body.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        e.preventDefault();
        grab.on = true;
        grab.moved = false;
        grab.sx = e.clientX;
        grab.sy = e.clientY;
        body.setPointerCapture(e.pointerId);
        if (e.pointerType !== 'mouse') pick();
    });
    body.addEventListener('pointermove', (e) => {
        if (!grab.on) return;
        if (!grab.moved) {
            if (Math.hypot(e.clientX - grab.sx, e.clientY - grab.sy) < 6) return;
            grab.moved = true;
            Object.assign(grab, { px: e.clientX, v: 0, w: 0, log: [], way: 0, shakes: 0 });
            me.host = null;
            me.then = null;
            speak('');
            el.classList.add('held');
            go('held', { act: 'held' });
        }
        grab.x = e.clientX;
        grab.y = e.clientY;
        grab.log.push([e.timeStamp, e.clientX, e.clientY]);
        if (calm) tick(.016);
    });
    const drop = (e) => {
        if (!grab.on) return;
        grab.on = false;
        touched = clock;
        if (!grab.moved) return;
        // 按下去又松开也会补一个 click，那一下不算戳
        setTimeout(() => { grab.moved = false; }, 0);
        el.classList.remove('held');
        const log = grab.log.filter(([t]) => e.timeStamp - t < 90);
        const [a, b] = [log[0], log[log.length - 1]];
        const dt = a && b ? Math.max(16, b[0] - a[0]) / 1000 : 1;
        const vx = a && b ? clamp((b[1] - a[1]) / dt, -2200, 2200) : 0;
        const vy = a && b ? clamp((b[2] - a[2]) / dt, -1900, 1900) : 0;
        go('air', calm ? { act: 'fall', vx: 0, vy: 0, spin: 0 } : { act: 'fall', vx, vy, spin: vx * .12 });
        if (calm) settle();
    };
    body.addEventListener('pointerup', drop);
    body.addEventListener('pointercancel', drop);
    addEventListener('pointermove', (e) => { mouse = { x: e.clientX, y: e.clientY, t: clock }; }, { passive: true });

    // 手机上没有鼠标悬停：碰过它以后，叉露出来几秒
    let pickTimer = 0;
    function pick() {
        el.classList.add('picked');
        clearTimeout(pickTimer);
        pickTimer = setTimeout(() => el.classList.remove('picked'), 3500);
    }

    // 关掉了动态效果的人：不自己走动，拎到哪就坐到哪
    function settle() {
        if (me.mode === 'idle') stick();
        for (let i = 0; i < 400 && me.mode !== 'idle'; i++) { me.t += .02; clock += .02; MOVES[me.mode]?.(.02); }
        me.hard = false;
        act('sit', Infinity);
        for (let i = 0; i < 3; i++) tick(.3);
    }

    // ---- 收起来、叫出来 ----
    const wake = () => {
        cancelAnimationFrame(frame);
        if (el.hidden || calm || document.hidden || shut()) return;
        last = performance.now();
        frame = requestAnimationFrame(loop);
    };
    // 游戏开着的时候不出来捣乱
    const game = document.getElementById('game-modal');
    const shut = () => !!game && game.style.display !== 'none';
    if (game) new MutationObserver(() => { giveBack(true); el.classList.toggle('away', shut()); wake(); }).observe(game, { attributes: true, attributeFilter: ['style'] });
    document.addEventListener('visibilitychange', wake);
    addEventListener('resize', () => {
        if (el.hidden) return;
        size();
        if (me.mode === 'climb' || me.mode === 'cling' || me.mode === 'corner') { me.x = clamp(me.x, reach(), innerWidth - reach()); leap(0); }
        if (calm) settle();
    });
    if (calm) document.querySelectorAll('.tab-btn').forEach((b) => b.addEventListener('click', () => { if (!el.hidden) settle(); }));

    function show(on) {
        toggle.setAttribute('aria-pressed', String(on));
        toggle.title = on ? '收起魔法熊猫' : '叫出魔法熊猫';
        store.set('shell.pet', on ? 'on' : 'off');
        speak('');
        el.hidden = !on;
        giveBack(true);
        me.then = null;
        dust.replaceChildren();
        if (!on) return cancelAnimationFrame(frame);
        size();
        Object.assign(now, REST);
        const [lo, hi] = range();
        // 从屏幕外面骑着扫帚进来
        const side = Math.random() < .5 ? -1 : 1;
        const x = small.matches ? (lo + hi) / 2 : mix(lo, hi, side < 0 ? .3 : .72);
        Object.assign(me, { host: null, x: innerWidth / 2 + side * (innerWidth / 2 + 120), y: innerHeight * .45, rot: 0, mood: null, face: -side, flip: -side });
        lag.px = me.x;
        lag.py = me.y;
        touched = clock;
        if (calm) { me.x = x; me.y = floorY(); act('sit', Infinity); settle(); return undefined; }
        fly(x, null, null);
        me.t = .3;
        me.act = 'fly';
        if (!store.get('shell.pet.hi')) {
            store.set('shell.pet.hi', '1');
            setTimeout(() => { if (!el.hidden && !talking) speak('可以戳我，也可以拎起来扔', 5000); }, 3600);
        }
        return wake();
    }
    toggle.addEventListener('click', () => show(el.hidden));
    off.addEventListener('click', () => {
        show(false);
        toggle.classList.remove('nudge');
        void toggle.offsetWidth;
        toggle.classList.add('nudge');
    });
    img.onload = () => {
        toggle.hidden = false;
        toggle.title = '叫出魔法熊猫';
        // 手机屏幕小，停在哪都会压住按钮：等人点了熊猫头再出来，叫过一次就记住
        const phone = matchMedia('(hover: none) and (max-width: 760px), (hover: none) and (max-height: 500px)').matches;
        if ((store.get('shell.pet') || (phone ? 'off' : 'on')) === 'on') show(true);
    };
    img.src = `${base}/assets/images/pet/panda.webp`;
});
