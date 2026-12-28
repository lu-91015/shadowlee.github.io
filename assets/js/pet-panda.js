// 魔法熊猫：零件怎么拼、每个动作长什么样。什么时候做哪个动作在 pet.js。
// 零件图 assets/images/pet/panda.webp 和骨骼取自《杀戮尖塔 2》的魔法熊猫模组，脸朝右。
// 坐标单位和原图一样：站着时脚底在 (429, 1040)，整只约 980 高。角度逆时针为正，y 往上为正。
(() => {
    // 零件：[图里的 x, y, 宽, 高, 原图坐标 x, y]，图里 1 像素是原图 2 个单位
    const PART = {
        hatB: [6, 253, 307, 205, 180, 178], hat: [6, 6, 275, 241, 25, 76], hstar: [484, 606, 75, 76, 42, 62], earL: [575, 464, 106, 116, 487, 272],
        earR: [6, 606, 106, 116, 157, 272], ribL: [249, 606, 77, 98, 608, 429], ribR: [118, 606, 67, 108, 84, 447],
        head: [287, 6, 286, 237, 146, 248], curl: [565, 606, 44, 76, 448, 265], patL: [219, 728, 62, 71, 515, 448],
        patR: [615, 606, 69, 76, 295, 452], browL: [723, 868, 22, 13, 538, 411], browR: [6, 911, 22, 13, 360, 411], nose: [68, 911, 8, 9, 486, 535],
        mark: [6, 868, 39, 37, 584, 580], cape: [319, 253, 202, 160, 216, 708], body: [527, 253, 156, 136, 276, 724],
        footL: [51, 809, 64, 52, 440, 944], footR: [121, 809, 65, 52, 294, 944], sole: [332, 606, 72, 82, -72, -82],
        footS: [410, 606, 68, 78, -68, -78], scarf: [244, 809, 130, 40, 294, 696], scL: [545, 728, 48, 55, 433, 706],
        scR: [6, 809, 39, 53, 366, 720], knot: [483, 868, 23, 23, 426, 710], wand: [191, 606, 52, 106, -52, -188],
        broom: [78, 464, 491, 121, -516, -114], bamboo: [6, 464, 66, 136, -22, -164], fxstar: [599, 728, 56, 55, -56, -58],
        fxstarb: [661, 728, 56, 55, -56, -58], heart: [98, 868, 36, 34, -36, -36], zzz: [192, 809, 46, 52, -12, -8],
        bub: [409, 728, 66, 66, -66, -66], sweat: [608, 809, 26, 38, -26, -38], dizzy: [6, 728, 207, 75, -208, -60],
        puff: [287, 728, 116, 70, -116, -72], spark: [481, 728, 58, 58, -58, -58], eL_open: [140, 868, 29, 34, 537, 488],
        eL_star: [640, 809, 33, 38, 533, 484], eL_happy: [581, 868, 33, 17, 533, 506], eL_shut: [682, 868, 35, 16, 533, 512],
        eL_ouch: [341, 868, 28, 26, 539, 496], eL_wet: [679, 809, 31, 38, 535, 486], eL_small: [512, 868, 21, 20, 545, 502],
        eL_spin: [213, 868, 34, 31, 535, 494], eL_tired: [380, 809, 49, 40, 517, 476], eR_open: [175, 868, 32, 34, 341, 494],
        eR_star: [435, 809, 36, 40, 337, 488], eR_happy: [620, 868, 34, 17, 339, 512], eR_shut: [539, 868, 36, 18, 337, 518],
        eR_ouch: [375, 868, 29, 26, 343, 502], eR_wet: [477, 809, 34, 40, 339, 490], eR_small: [455, 868, 22, 24, 351, 504],
        eR_spin: [253, 868, 33, 31, 337, 500], eR_tired: [517, 809, 46, 40, 327, 482], m_smile: [82, 911, 25, 8, 466, 567],
        m_open: [569, 809, 33, 39, 454, 561], m_laugh: [51, 868, 41, 37, 450, 561], m_wavy: [34, 911, 28, 10, 466, 567],
        m_flat: [113, 911, 19, 6, 472, 571], m_o: [660, 868, 16, 17, 476, 567], m_cry: [292, 868, 43, 28, 448, 567],
        m_grit: [410, 868, 39, 25, 452, 567],
    };
    const FOOT = [429, 1040];
    const INK = '#0c0c16';
    const FUR = '#34363b';
    const SHINE = '#4c4f55';

    // ---- 动作 ----
    // 每个动作是一组骨头的位置，没写的用这里的默认值：
    // x y r sx sy 整只；hr 腰，c 胸，h 头；hx hy 头的位移；tx ty 脸往哪边转；
    // F1 F2 前手的上臂和小臂，B1 B2 后手，FS BS 伸长；W 手里东西的角度；
    // ax ay ar 前脚，bx by br 后脚；cx 披风往背上挪，cw 披风宽窄，cs 披风飘；hat 帽子，brow 眉毛；lie 是 1 就按趴着的样子叠
    const REST = {
        x: 0, y: 0, r: 0, sx: 1, sy: 1, hr: 0, c: 0, h: 0, hx: 0, hy: 0, tx: 8, ty: 0,
        F1: -50, F2: -38, B1: -122, B2: -112, FS: 1, BS: 1, W: 62,
        ax: 0, ay: 0, ar: 0, bx: 0, by: 0, br: 0, cx: 0, cw: 1, cs: 0, hat: 0, brow: 0, lie: 0,
    };
    const sin = Math.sin;
    const cos = Math.cos;
    const up = (v) => Math.max(0, v);
    const SIT = { y: -26, ax: 62, ay: 26, ar: 24, bx: -52, by: 26, br: -24 };
    const RIDE = { y: 60, ax: 20, ay: 48, ar: 14, bx: -14, by: 48, br: -10 };
    // 趴着：身子放平、披风盖在背上，头抬起来
    const CRAWL = { lie: 1, x: -190, y: 46, hr: -62, c: -22, h: 80, tx: 14, ty: -6, cx: -62, cw: .62, FS: .72, BS: .72 };

    // t 是这个动作做了多少秒，v 是走得多快（1 是平常）
    const POSES = {
        stand: (t) => ({ sy: 1 + .015 * sin(t * 2.4), sx: 1 - .008 * sin(t * 2.4), hy: 6 * sin(t * 2.4 - .5), h: 1.5 * sin(t * 1.2), F1: -72, F2: -92, B1: -112, B2: -94 }),
        walk: (t) => {
            const a = t * 9;
            return {
                y: 9 * Math.abs(sin(a)), r: -3 + 4 * sin(a), h: 3 - 3 * sin(a), hy: -5 * Math.abs(sin(a)), tx: 14, ty: 2,
                F1: -78 + 34 * cos(a), F2: -70 + 40 * cos(a), B1: -106 - 34 * cos(a), B2: -96 - 40 * cos(a),
                ax: -46 * cos(a), ay: 34 * up(sin(a)), ar: 14 * sin(a), bx: 46 * cos(a), by: 34 * up(-sin(a)), br: -14 * sin(a), cs: -5,
                mo: 'smile',
            };
        },
        crawl: (t) => {
            const a = t * 11;
            return {
                ...CRAWL, y: 46 + 7 * Math.abs(sin(a)), hr: -62 + 2.5 * sin(a), h: 80 + 3 * cos(a * 2),
                F1: -84 + 26 * cos(a), F2: -78 + 32 * cos(a), B1: -84 - 26 * cos(a), B2: -78 - 32 * cos(a),
                ax: -92 - 46 * cos(a), ay: -46 + 26 * up(sin(a)), ar: 8 * sin(a), bx: 62 + 46 * cos(a), by: -46 + 26 * up(-sin(a)), br: -8 * sin(a),
                mo: 'smile',
            };
        },
        // 趴在墙上不动
        cling: (t) => ({ ...CRAWL, hr: -62 + 1.2 * sin(t * 2.4), h: 77 + 4 * sin(t * 1.3), F1: -66, F2: -58, B1: -98, B2: -92, ax: -120, ay: -46, bx: 92, by: -46, mo: 'o' }),
        sit: (t) => ({ ...SIT, sy: .985 + .014 * sin(t * 2.2), h: 3 * sin(t * 1.1), hy: 5 * sin(t * 2.2 - .5), F1: -84, F2: -108, B1: -100, B2: -72, ar: 24 + 6 * sin(t * 3), br: -24 + 6 * sin(t * 3 + 1), sole: 1 }),
        nap: (t) => ({ ...SIT, sy: .965 + .02 * sin(t * 1.5), sx: 1.015, h: -12 + 2 * sin(t * 1.5), hy: 8 * sin(t * 1.5 - .4) - 8, tx: 10, ty: -14, F1: -80, F2: -108, B1: -101, B2: -72, hat: -4, sole: 1, ev: 'shut', mo: 'o', fx: 'nap' }),
        eat: (t) => {
            const a = t * 7;
            return { ...SIT, sy: .99 + .01 * sin(a), h: -3 + 2 * sin(a), tx: 9, ty: -4 + 3 * sin(a), F1: 14, F2: 72 + 4 * sin(a), B1: -101, B2: -78, FS: 1.12, W: 146 + 5 * sin(a), sole: 1, item: 'bamboo', top: 1, ev: 'happy', mo: sin(a) > 0 ? 'laugh' : 'smile' };
        },
        wave: (t) => ({ ...SIT, h: 6 + 2 * sin(t * 10), tx: 8, ty: 8, F1: 38, F2: 78 + 24 * sin(t * 10), FS: 1.15, B1: -112, B2: -92, sole: 1, top: 1, ev: 'happy', mo: 'laugh' }),
        cast: (t) => {
            const k = Math.min(1, t / .45);
            return { sy: .95 + .1 * k, sx: 1.03 - .05 * k, h: -4 + 11 * k, tx: 8, ty: 10 * k, F1: -20 + 62 * k, F2: 6 + 70 * k, FS: 1.25, B1: -200 - 26 * k, B2: -216 - 40 * k, W: 40 + 48 * k, item: 'wand', top: 1, ev: 'star', mo: 'laugh', fx: 'cast' };
        },
        fly: (t) => ({ ...RIDE, x: 6 * sin(t * 2.1), r: -7 + 2.5 * sin(t * 2.7), h: 5 + 3 * sin(t * 2.7 + 1), tx: 14, ty: 3, F1: -8, F2: 14, B1: -196, B2: -214, FS: 1.15, W: 30, cs: -16, broom: 1, item: 'wand', ev: 'open', mo: 'open' }),
        // 飞得快的时候趴低一点；停在半空时晃腿、东张西望
        zoom: (t) => ({ ...RIDE, y: 50, r: -4 + 2 * sin(t * 5), h: -4 + 2 * sin(t * 5 + 1), tx: 18, ty: -2, F1: -24, F2: -6, B1: -176, B2: -190, FS: 1.1, W: 12, cs: -26, broom: 1, item: 'wand', ev: 'star', mo: 'laugh' }),
        hover: (t) => ({ ...RIDE, y: 60 + 26 * sin(t * 2), r: 3 * sin(t * 1.3), h: 5 * sin(t * .9), tx: 8 + 6 * sin(t * .7), F1: -66, F2: -48, B1: -116, B2: -132, W: 60, ar: 14 + 14 * sin(t * 3), br: -10 + 14 * sin(t * 3 + 1.5), cs: -4, broom: 1, ev: 'open', mo: 'smile' }),
        hoverWave: (t) => ({ ...RIDE, y: 60 + 26 * sin(t * 2), r: 3 * sin(t * 1.3), h: 6, tx: 8, ty: 8, F1: 38, F2: 78 + 24 * sin(t * 10), FS: 1.15, B1: -116, B2: -132, broom: 1, top: 1, ev: 'happy', mo: 'laugh' }),
        hoverSing: (t) => ({ ...RIDE, y: 60 + 20 * Math.abs(sin(t * 5.1)), r: 7 * sin(t * 5.1), h: -9 * sin(t * 5.1), tx: 8 + 4 * sin(t * 5.1), F1: -66, F2: -48, B1: -116, B2: -132, cs: -4, broom: 1, ev: 'shut', mo: 'smile' }),
        crouch: () => ({ sy: .84, sx: 1.08, hy: -14, F1: -110, F2: -130, B1: -70, B2: -50, brow: 1, mo: 'flat' }),
        jump: () => ({ sy: 1.05, sx: .97, r: -8, h: 6, ty: 10, F1: 20, F2: 44, B1: -196, B2: -220, ax: 26, ay: 10, ar: 20, bx: -44, by: 16, br: -24, cs: -10, mo: 'laugh', ev: 'star', top: 1 }),
        fall: (t) => ({ sy: 1.04, sx: .98, h: 7, ty: 12, F1: 40 + 26 * sin(t * 26), F2: 74 + 30 * sin(t * 26), B1: -220 - 26 * sin(t * 26), B2: -254 - 30 * sin(t * 26), ax: 10, ay: -6, ar: 24 * sin(t * 20), bx: -10, by: -6, br: 24 * sin(t * 20 + 2), cs: 0, cw: 1.12, hat: 9, ev: 'small', mo: 'cry', top: 1 }),
        // 被拎着后颈：手脚垂下来，跟着晃
        held: (t) => ({ sy: 1.05, sx: .97, h: 4 * sin(t * 5), ty: -4, F1: -62 + 12 * sin(t * 7), F2: -72 + 18 * sin(t * 7), B1: -118 - 12 * sin(t * 7 + 1), B2: -106 - 18 * sin(t * 7 + 1), ax: -8, ay: -26, ar: 16 * sin(t * 7), bx: 8, by: -26, br: 16 * sin(t * 7 + 2), hat: 5, ev: 'wet', mo: 'wavy' }),
        squash: () => ({ sy: .76, sx: 1.14, hy: -22, F1: -30, F2: -50, B1: -150, B2: -130, ax: 26, bx: -26, ev: 'ouch', mo: 'wavy' }),
        dizzy: (t) => ({ ...SIT, sy: .95, sx: 1.04, r: 3 * sin(t * 3), h: 8 * sin(t * 3 + .6), F1: -84, F2: -120, B1: -98, B2: -60, sole: 1, ev: 'spin', mo: 'wavy', fx: 'dizzy' }),
        laugh: (t) => ({ sy: 1 + .035 * sin(t * 16), sx: 1 - .02 * sin(t * 16), h: 5, tx: 6, ty: 8, F1: -44, F2: -138, B1: -136, B2: -40, ev: 'happy', mo: 'laugh' }),
        shy: (t) => ({ sy: .98, h: -5 + 2 * sin(t * 4), tx: 6, ty: -6, F1: 42, F2: 122, B1: -222, B2: -302, FS: 1.15, BS: 1.15, top: 2, ev: 'ouch', mo: 'wavy' }),
        shock: () => ({ y: 40, sy: 1.08, sx: .95, h: 8, ty: 12, F1: 24, F2: 104, B1: -204, B2: -284, FS: 1.1, BS: 1.1, top: 2, ev: 'small', mo: 'o' }),
        proud: (t) => ({ sy: 1.03, h: 9 + 2 * sin(t * 3), tx: 6, ty: 10, F1: -44, F2: -138, B1: -136, B2: -40, ax: 10, bx: -10, ev: 'happy', mo: 'smile', fx: 'spark' }),
        dance: (t) => {
            const a = t * 5.1;
            return { y: 12 * Math.abs(sin(a)), r: 7 * sin(a), h: -9 * sin(a), tx: 8 + 6 * sin(a), F1: 4 + 34 * sin(a), F2: 24 + 44 * sin(a), B1: -184 + 34 * sin(a), B2: -204 + 44 * sin(a), ay: 20 * up(sin(a)), by: 20 * up(-sin(a)), top: 1, ev: 'happy', mo: 'laugh', cs: 8 * sin(a) };
        },
        // 坐着听歌，闭着眼晃，脚打拍子
        listen: (t) => {
            const a = t * 5.1;
            return { ...SIT, y: -26 + 3 * Math.abs(sin(a)), r: 3 * sin(a), h: -8 * sin(a), hy: -6 * Math.abs(sin(a)), tx: 8 + 4 * sin(a), F1: -84, F2: -108, B1: -100, B2: -72, ar: 24 + 16 * up(sin(a)), br: -24 - 16 * up(-sin(a)), sole: 1, ev: 'shut', mo: 'smile' };
        },
        // 抱着东西跑，和停下来得意地晃
        run: (t) => {
            const a = t * 17;
            return {
                y: 16 * Math.abs(sin(a)), r: -7 + 4 * sin(a), h: 4 - 3 * sin(a), hy: -6 * Math.abs(sin(a)), tx: 16, ty: 4,
                ax: -60 * cos(a), ay: 44 * up(sin(a)), ar: 18 * sin(a), bx: 60 * cos(a), by: 44 * up(-sin(a)), br: -18 * sin(a), cs: -12, ev: 'open', mo: 'laugh',
            };
        },
        tease: (t) => ({ y: 10 * Math.abs(sin(t * 9)), r: 6 * sin(t * 9), h: 5 - 5 * sin(t * 9), tx: 8, ty: 8, ev: 'happy', mo: 'laugh' }),
        peek: (t) => ({ sy: .96, r: -4, h: -8 + 4 * sin(t * 2), tx: 16, ty: -12, F1: -30, F2: -60, B1: -140, B2: -110, mo: 'o' }),
    };

    // ---- 拼 ----
    const RAD = Math.PI / 180;
    const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
    const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    // 绕 (px, py) 转 r 度、缩放、再挪 (x, y)
    function bone(m, px, py, r = 0, x = 0, y = 0, sx = 1, sy = 1, skew = 0) {
        const a = -r * RAD;
        const k = Math.tan(skew * RAD);
        const l = [cos(a) * sx, sin(a) * sx, -sin(a) * sy + cos(a) * k, cos(a) * sy + sin(a) * k, 0, 0];
        l[4] = px + x - l[0] * px - l[2] * py;
        l[5] = py - y - l[1] * px - l[3] * py;
        return mul(m, l);
    }

    // 按显示大小先缩好一份，画的时候又快又不毛
    function atlas(img, scale) {
        const c = document.createElement('canvas');
        const k = Math.min(1, scale * 2);
        c.width = Math.ceil(img.naturalWidth * k);
        c.height = Math.ceil(img.naturalHeight * k);
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, c.width, c.height);
        return { c, k };
    }

    // p 是算好的姿势，lag 是帽子、耳朵、披风这些软的东西甩到哪了
    function draw(g, sheet, base, p, lag) {
        const { c: src, k } = sheet;
        const put = (m, name) => {
            const [x, y, w, h, ox, oy] = PART[name];
            const q = mul(base, m);
            g.setTransform(q[0], q[1], q[2], q[3], q[4], q[5]);
            g.drawImage(src, x * k, y * k, w * k, h * k, ox, oy, w * 2, h * 2);
        };
        const own = (m, x, y, name, r = 0, s = 1, sx = 1) => {
            const a = -r * RAD;
            put(mul(m, [cos(a) * s * sx, sin(a) * s * sx, -sin(a) * s, cos(a) * s, x, y]), name);
        };
        const I = [1, 0, 0, 1, 0, 0];
        const lx = lag.x;
        const ly = lag.y;
        const sq = bone(I, FOOT[0], FOOT[1], p.r, p.x, p.y, p.sx, p.sy);
        const hip = bone(sq, 429, 975, p.hr);
        const chest = bone(hip, 429, 820, p.c);
        const head = bone(chest, 429, 722, p.h - lx * .012, p.hx, p.hy);
        const turn = bone(head, 444, 560, 0, p.tx, p.ty);
        const back = bone(head, 429, 500, 0, -.35 * p.tx, -.3 * p.ty);
        const hatTurn = p.hat + lx * .03 + ly * .02;
        const hat = bone(head, 444, 440, hatTurn, 0, up(ly) * .12);
        const lying = p.lie > .5;

        const foot = (x, y, dx, dy, r, side, name) => {
            const m = bone(sq, x, y, r, dx, dy);
            if (p.sole || p.broom) own(m, x, y, p.sole ? 'sole' : 'footS', 0, 1, side);
            else put(m, name);
        };
        const arm = (sx, sy, a1, a2, len, thick) => {
            const s = at(chest, sx, sy);
            const u = (a1 + p.r) * RAD;
            const l = (a2 + p.r) * RAD;
            const e = [s[0] + cos(u) * 66 * len, s[1] - sin(u) * 66 * len];
            const h = [e[0] + cos(l) * 60 * len, e[1] - sin(l) * 60 * len];
            return { s, e, h, thick };
        };
        const drawArm = (a) => {
            g.setTransform(...base);
            g.lineCap = g.lineJoin = 'round';
            const line = (w, color, ox = 0, oy = 0) => {
                g.beginPath();
                g.moveTo(a.s[0] + ox, a.s[1] + oy);
                g.quadraticCurveTo(a.e[0] + ox, a.e[1] + oy, a.h[0] + ox, a.h[1] + oy);
                g.lineWidth = w;
                g.strokeStyle = color;
                g.stroke();
            };
            line(a.thick + 11, INK);
            line(a.thick, FUR);
            g.beginPath();
            g.moveTo((a.s[0] + a.e[0]) / 2 - 10, (a.s[1] + a.e[1]) / 2 - a.thick * .28);
            g.quadraticCurveTo(a.e[0] - 6, a.e[1] - a.thick * .3, (a.e[0] + a.h[0]) / 2, (a.e[1] + a.h[1]) / 2 - a.thick * .28);
            g.lineWidth = 13;
            g.strokeStyle = SHINE;
            g.stroke();
        };
        const F = lying ? arm(452, 742, p.F1, p.F2, p.FS, 88) : arm(539, 752, p.F1, p.F2, p.FS, 88);
        const B = lying ? arm(408, 722, p.B1, p.B2, p.BS, 88) : arm(344, 755, p.B1, p.B2, p.BS, 96);
        const front = () => {
            if (p.item === 'wand' || p.item === 'bamboo') {
                own(I, F.h[0], F.h[1], p.item, p.W - 90, .86);
                if (p.item === 'wand' && p.glow) {
                    const w = (p.W) * RAD;
                    own(I, F.h[0] + cos(w) * 134 * .86, F.h[1] - sin(w) * 134 * .86, 'spark', p.glow * 90, .5 + p.glow);
                }
            }
            drawArm(F);
        };

        put(hat, 'hatB');
        const cape = () => put(bone(chest, 429, 730, lx * .05 + (lying ? 0 : p.cs * .4), p.cx, 0, p.cw, 1 - Math.max(-.12, Math.min(.12, ly * .0006)), p.cs + lx * .08), 'cape');
        if (!lying) cape();
        if (p.broom) own(sq, 429, 985, 'broom', 0, .86);
        const feet = () => {
            foot(359, 1000, p.bx, p.by, p.br, -1, 'footR');
            foot(504, 1000, p.ax, p.ay, p.ar, 1, 'footL');
        };
        if (lying) {
            foot(359, 1000, p.bx, p.by, p.br, -1, 'footR');
            drawArm(B);
            put(bone(chest, 429, 820, 0, 0, 0, .7, 1.02), 'body');
            cape();
            foot(504, 1000, p.ax, p.ay, p.ar, 1, 'footL');
            drawArm(F);
        } else {
            put(chest, 'body');
            feet();
            if (p.loot) {
                // 怀里抱的东西：字不能跟着身子左右翻
                const q = mul(base, mul(chest, [p.left ? -1 : 1, 0, 0, 1, 429, 905]));
                g.setTransform(q[0], q[1], q[2], q[3], q[4], q[5]);
                p.loot(g);
            }
            if (p.top < 2) drawArm(B);
            if (!p.top) front();
        }

        const rib = (x, y, s) => bone(back, x, y, s * 6 * p.breeze + lx * .06);
        put(rib(659, 500, 1), 'ribL');
        put(rib(184, 540, -1), 'ribR');
        put(bone(back, 279, 430, p.ear + lx * .03), 'earR');
        put(bone(back, 579, 430, -p.ear + lx * .03), 'earL');
        put(head, 'head');
        put(turn, 'patL');
        put(turn, 'patR');
        // 脸上的蓝星星一直在画面右边那半脸，转身朝左时换到另一边
        put(p.left ? bone(turn, 466, 612, 0, 0, 0, -1, 1) : turn, 'mark');
        put(turn, 'nose');
        const eyes = bone(turn, 444, 525, 0, p.ex, p.ey);
        const still = /open|star|wet|small/.test(p.ev) ? eyes : turn;
        put(still, `eL_${p.ev}`);
        put(still, `eR_${p.ev}`);
        put(bone(turn, 562, 425, -14 * p.brow, -4 * p.brow, -8 * p.brow), 'browL');
        put(bone(turn, 380, 425, 14 * p.brow, 4 * p.brow, -8 * p.brow), 'browR');
        put(turn, `m_${p.mo}`);
        if (p.phones) {
            const q = mul(base, back);
            g.setTransform(q[0], q[1], q[2], q[3], q[4], q[5]);
            const band = (w, color) => {
                g.beginPath();
                g.moveTo(712, 500);
                g.bezierCurveTo(716, 380, 650, 285, 520, 250);
                g.lineWidth = w;
                g.strokeStyle = color;
                g.stroke();
            };
            g.lineCap = 'round';
            band(38, INK);
            band(27, '#fdfefb');
            [[712, 532, -8], [160, 578, 8]].forEach(([x, y, r]) => {
                g.beginPath();
                g.ellipse(x, y, 47, 66, r * RAD, 0, 7);
                g.lineWidth = 7;
                g.strokeStyle = INK;
                g.fillStyle = '#a9c9ff';
                g.fill();
                g.stroke();
                g.beginPath();
                g.ellipse(x, y, 24, 38, r * RAD, 0, 7);
                g.fillStyle = '#fdfefb';
                g.fill();
            });
        }
        put(bone(head, 502, 268, lx * .06), 'curl');
        put(hat, 'hat');
        put(bone(hat, 130, 166, lx * .1 + 5 * p.breeze), 'hstar');
        if (!lying) {
            put(chest, 'scarf');
            put(bone(chest, 430, 738, lx * .08), 'scR');
            put(bone(chest, 452, 738, lx * .08), 'scL');
            put(chest, 'knot');
        }
        if (!lying && p.top === 2) drawArm(B);
        if (!lying && p.top) front();
        if (p.fx === 'nap') own(turn, 520, 568, 'bub', 0, .35 + .4 * p.puff);
        if (p.fx === 'dizzy') {
            const a = p.t * 4;
            [0, 1, 2].forEach((i) => own(head, 429 + 210 * cos(a + i * 2.1), 190 + 46 * sin(a + i * 2.1), i ? 'fxstar' : 'fxstarb', 0, .75));
        }
    }

    window.Panda = { PART, POSES, REST, FOOT, atlas, draw };
})();
