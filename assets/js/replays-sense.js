// 录播“按意思找”：把要找的话变成一个向量，和每段字幕的向量比，挑最像的。全在浏览器里算，不用后台。
// 模型是 BAAI/bge-small-zh-v1.5（MIT 许可），压小后放在 replays/m/，第一次用时才下载。
// 数据和模型都由 build_sense.py 生成。
window.LDSSense = (load) => {
    const DIM = 512, HEADS = 8, LAYERS = 4;
    const bins = new Map();
    let meta = null, vocab = null, net = null, index = null, ready = null;

    window.LDSM = {
        meta(m) { meta = m; },
        bin(name, b64) {
            const s = atob(b64), a = new Uint8Array(s.length);
            for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
            bins.set(name, a);
        },
    };
    async function take(name) {
        if (!bins.has(name)) await load(`m/${name}.js`);
        return bins.get(name);
    }
    // 大文件切成了几块，拼回来
    async function whole(name, count, tick) {
        const parts = await Promise.all(Array.from({ length: count }, (_, i) => take(`${name}-${i}`).then(p => { tick(p.length); return p; })));
        const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
        let at = 0;
        parts.forEach((p, i) => { all.set(p, at); at += p.length; bins.delete(`${name}-${i}`); });
        return all;
    }
    const rest = () => new Promise(ok => setTimeout(ok));

    // 每 32 个数共用一个缩放，每个数 4 位
    function unpack(bytes, at, rows, cols) {
        const n = rows * cols, groups = n / 32;
        const top = new DataView(bytes.buffer, bytes.byteOffset + at, 4).getFloat32(0, true) / 65535;
        const w = new Float32Array(n);
        const scale = at + 4, code = scale + groups * 2;
        for (let g = 0; g < groups; g++) {
            const s = (bytes[scale + g * 2] | bytes[scale + g * 2 + 1] << 8) * top;
            for (let k = 0; k < 16; k++) {
                const b = bytes[code + g * 16 + k];
                w[g * 32 + k * 2] = ((b & 15) - 8) * s;
                w[g * 32 + k * 2 + 1] = ((b >> 4) - 8) * s;
            }
        }
        return [w, code + n / 2];
    }
    async function build(bytes, small) {
        const f = new Float32Array(small.buffer);
        let p = 0, at = 0;
        const next = n => f.subarray(p, p += n);
        const out = { pos: next(meta.positions * DIM), type: next(DIM), norm: [next(DIM), next(DIM)], layers: [] };
        const mat = (rows, cols) => { const r = unpack(bytes, at, rows, cols); at = r[1]; return r[0]; };
        for (let l = 0; l < LAYERS; l++) {
            const y = { cols: {} };
            for (const k of ['q', 'k', 'v', 'o']) y[k] = [mat(DIM, DIM), next(DIM), DIM];
            y.norm1 = [next(DIM), next(DIM)];
            y.up = [mat(DIM, DIM * 4), next(DIM * 4), DIM * 4];
            y.down = [mat(DIM * 4, DIM), next(DIM), DIM];
            y.norm2 = [next(DIM), next(DIM)];
            out.layers.push(y);
            await rest();
        }
        return out;
    }

    // x 是 n 行，每行乘上矩阵再加偏置
    function linear(x, n, [w, bias, cols]) {
        const rows = w.length / cols, out = new Float32Array(n * cols);
        for (let t = 0; t < n; t++) {
            const o = out.subarray(t * cols, (t + 1) * cols);
            o.set(bias);
            for (let i = 0; i < rows; i++) {
                const v = x[t * rows + i], r = i * cols;
                for (let j = 0; j < cols; j++) o[j] += v * w[r + j];
            }
        }
        return out;
    }
    function norm(x, n, [w, b]) {
        for (let t = 0; t < n; t++) {
            const at = t * DIM;
            let m = 0, v = 0;
            for (let i = 0; i < DIM; i++) m += x[at + i];
            m /= DIM;
            for (let i = 0; i < DIM; i++) v += (x[at + i] - m) ** 2;
            v = Math.sqrt(v / DIM + 1e-12);
            for (let i = 0; i < DIM; i++) x[at + i] = (x[at + i] - m) / v * w[i] + b[i];
        }
        return x;
    }
    const add = (a, b) => { for (let i = 0; i < a.length; i++) a[i] += b[i]; return a; };
    // 误差函数的近似式（Abramowitz–Stegun 7.1.26），误差不到千万分之二
    function gelu(x) {
        for (let i = 0; i < x.length; i++) {
            const z = Math.abs(x[i]) * Math.SQRT1_2, t = 1 / (1 + .3275911 * z);
            const e = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-z * z);
            x[i] *= .5 * (1 + (x[i] < 0 ? -e : e));
        }
        return x;
    }
    function attend(x, n, y) {
        const q = linear(x, n, y.q), k = linear(x, n, y.k), v = linear(x, n, y.v);
        const size = DIM / HEADS, out = new Float32Array(n * DIM), s = new Float32Array(n);
        for (let h = 0; h < HEADS; h++) {
            for (let a = 0; a < n; a++) {
                const qa = a * DIM + h * size;
                let top = -Infinity, sum = 0;
                for (let b = 0; b < n; b++) {
                    const kb = b * DIM + h * size;
                    let d = 0;
                    for (let i = 0; i < size; i++) d += q[qa + i] * k[kb + i];
                    s[b] = d / 8;
                    if (s[b] > top) top = s[b];
                }
                for (let b = 0; b < n; b++) sum += s[b] = Math.exp(s[b] - top);
                for (let b = 0; b < n; b++) {
                    const p = s[b] / sum, vb = b * DIM + h * size;
                    for (let i = 0; i < size; i++) out[qa + i] += p * v[vb + i];
                }
            }
        }
        return linear(out, n, y.o);
    }

    // ---- 切词：汉字一个一个，英文按词表里最长的切 ----
    function tokens(text) {
        const words = text.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '')
            .replace(/[\u3400-\u9fff\uf900-\ufaff\p{P}\p{S}]/gu, ' $& ').split(/\s+/).filter(Boolean);
        const out = [];
        for (const w of words) {
            const got = [];
            for (let a = 0; a < w.length;) {
                let b = w.length, id;
                while (b > a && (id = vocab.get((a ? '##' : '') + w.slice(a, b))) === undefined) b--;
                if (b === a) { got.length = 0; got.push(vocab.get('[UNK]')); break; }
                got.push(id);
                a = b;
            }
            out.push(...got);
        }
        return [vocab.get('[CLS]'), ...out.slice(0, meta.positions - 2), vocab.get('[SEP]')];
    }
    async function encode(text) {
        const ids = tokens(text), n = ids.length, x = new Float32Array(n * DIM);
        const files = new Map(await Promise.all([...new Set(ids.map(id => id >> 7))].map(async f => [f, await take(`w-${f}`)])));
        ids.forEach((id, t) => {
            // 每个词：一个缩放，后面 512 个 8 位数
            const row = files.get(id >> 7), at = (id & 127) * (DIM + 4);
            const s = new DataView(row.buffer, at, 4).getFloat32(0, true);
            for (let i = 0; i < DIM; i++) x[t * DIM + i] = (row[at + 4 + i] << 24 >> 24) * s + net.pos[t * DIM + i] + net.type[i];
        });
        norm(x, n, net.norm);
        let h = x;
        for (const y of net.layers) {
            h = norm(add(attend(h, n, y), h), n, y.norm1);
            h = norm(add(linear(gelu(linear(h, n, y.up)), n, y.down), h), n, y.norm2);
            await rest();
        }
        const v = h.slice(0, DIM), len = Math.hypot(...v);
        return v.map(a => a / len);
    }

    function start(tell) {
        if (!ready) {
            ready = (async () => {
                await load('m/meta.js');
                let got = 0;
                const tick = n => { got += n; tell(Math.min(99, Math.round(got / meta.bytes * 100))); };
                const [w, small, codes, books, lines, counts] = await Promise.all([
                    whole('net', meta.net, tick), whole('small', 1, tick), whole('codes', meta.codes, tick),
                    whole('books', meta.books, tick), whole('lines', 1, tick), whole('counts', 1, tick),
                ]);
                vocab = new Map(meta.vocab.map((t, i) => [t, i]));
                net = await build(w, small);
                // 每段属于哪一场、哪个分段、从第几句开始
                const n = lines.length, video = new Uint16Array(n), part = new Uint8Array(n), from = new Uint32Array(n);
                const c = new Uint16Array(counts.buffer);
                for (let i = 0, at = 0; i < c.length; i += 3) {
                    for (let k = 0, s = 0; k < c[i + 2]; k++, at++) {
                        video[at] = c[i];
                        part[at] = c[i + 1];
                        from[at] = s;
                        s += lines[at];
                    }
                }
                index = { n, codes, books: new Float32Array(books.buffer), lines, video, part, from };
            })();
            ready.catch(() => { ready = null; });
        }
        return ready;
    }

    // 每段字幕的向量压成了 M 个字节：每 512/M 维查一本 256 行的小册子。把和小册子的内积先算好，每段只要查表相加
    async function find(text, tell, keep) {
        await start(tell);
        const v = await encode(text);
        const { n, codes, books, video } = index, M = meta.m, dim = DIM / M;
        const q = new Float32Array(DIM), turn = books.subarray(M * 256 * dim);
        for (let i = 0; i < DIM; i++) for (let j = 0; j < DIM; j++) q[i] += turn[i * DIM + j] * v[j];
        const table = new Float32Array(M * 256);
        for (let m = 0; m < M; m++) for (let c = 0; c < 256; c++) {
            let d = 0;
            for (let i = 0; i < dim; i++) d += q[m * dim + i] * books[(m * 256 + c) * dim + i];
            table[m * 256 + c] = d;
        }
        const score = new Float32Array(n);
        for (let i = 0, at = 0; i < n; i++) {
            let s = 0;
            for (let m = 0; m < M; m++) s += table[m * 256 + codes[at++]];
            score[i] = s;
        }
        const order = [];
        for (let i = 0; i < n; i++) if (keep(video[i])) order.push(i);
        order.sort((a, b) => score[b] - score[a]);
        // 挨着的几段说的是一件事，只留最像的那段
        const used = new Set(), out = [];
        for (const i of order) {
            if (out.length === 200) break;
            if ([-2, -1, 1, 2].some(d => used.has(i + d))) continue;
            used.add(i);
            out.push({ video: video[i], part: index.part[i], n: index.from[i], count: index.lines[i], score: score[i] });
        }
        return out;
    }
    return { find, isReady: () => !!index };
};
