// What the Hindi and Malayalam readers share: the glyphs PDF.js draws, the
// shapes in an embedded font, and the font files in a PDF's own bytes.

// A key for each TrueType glyph's outline: the same in any subset of the same
// font, whatever character code the PDF gives the glyph
function hindiShapeHash(s) {
    // cyrb53: a quick 53-bit string hash, written out in base 36
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
        const ch = s.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Returns { keyOf(fontChar) -> key or null, keyOfGlyph(gid), ... } for a TrueType
// font file (Uint8Array), or null if it isn't one we can read
export function hindiFontShapes(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = o => v.getUint16(o), i16 = o => v.getInt16(o), u32 = o => v.getUint32(o);
    const tables = {};
    try {
        const n = u16(4);
        for (let i = 0; i < n; i++) {
            const r = 12 + 16 * i;
            tables[String.fromCharCode(bytes[r], bytes[r + 1], bytes[r + 2], bytes[r + 3])] = u32(r + 8);
        }
        if (!tables.glyf || !tables.loca || !tables.head || !tables.maxp) return null;
    } catch { return null; }
    const numGlyphs = u16(tables.maxp + 4);
    const longLoca = i16(tables.head + 50) === 1;
    const loca = g => longLoca ? u32(tables.loca + 4 * g) : 2 * u16(tables.loca + 2 * g);
    const nMetrics = tables.hhea ? u16(tables.hhea + 34) : 0;
    const advance = g => !tables.hmtx || !nMetrics ? 0 : u16(tables.hmtx + 4 * Math.min(g, nMetrics - 1));

    // Character code -> glyph, from the first usable cmap subtable
    const cmap = new Map();
    if (tables.cmap) {
        const c = tables.cmap, count = u16(c + 2);
        for (let i = 0; i < count && !cmap.size; i++) {
            const at = c + u32(c + 4 + 8 * i + 4), format = u16(at);
            try {
                if (format === 4) {
                    const segs = u16(at + 6) / 2, ends = at + 14, starts = ends + 2 * segs + 2, deltas = starts + 2 * segs, ranges = deltas + 2 * segs;
                    for (let s = 0; s < segs; s++) {
                        const start = u16(starts + 2 * s), end = u16(ends + 2 * s), delta = i16(deltas + 2 * s), range = u16(ranges + 2 * s);
                        for (let ch = start; ch <= end && ch !== 0xffff; ch++) {
                            let g;
                            if (!range) g = (ch + delta) & 0xffff;
                            else {
                                g = u16(ranges + 2 * s + range + 2 * (ch - start));
                                if (g) g = (g + delta) & 0xffff;
                            }
                            if (g) cmap.set(ch, g);
                        }
                    }
                } else if (format === 12) {
                    const groups = u32(at + 12);
                    for (let k = 0; k < groups; k++) {
                        const r = at + 16 + 12 * k, start = u32(r), end = u32(r + 4), g0 = u32(r + 8);
                        for (let ch = start; ch <= end && ch - start < 65536; ch++) cmap.set(ch, g0 + ch - start);
                    }
                } else if (format === 0) {
                    for (let ch = 0; ch < 256; ch++) if (bytes[at + 6 + ch]) cmap.set(ch, bytes[at + 6 + ch]);
                } else if (format === 6) {
                    const first = u16(at + 6), n = u16(at + 8);
                    for (let k = 0; k < n; k++) if (u16(at + 10 + 2 * k)) cmap.set(first + k, u16(at + 10 + 2 * k));
                }
            } catch { cmap.clear(); }
        }
    }

    // A glyph's points, contour by contour, with composites resolved
    const points = (g, depth = 0) => {
        if (g >= numGlyphs || depth > 8) return [];
        const start = tables.glyf + loca(g), end = tables.glyf + loca(g + 1);
        if (end <= start) return [];
        const contours = i16(start);
        if (contours >= 0) {
            const endPts = [];
            for (let k = 0; k < contours; k++) endPts.push(u16(start + 10 + 2 * k));
            const total = contours ? endPts[contours - 1] + 1 : 0;
            let p = start + 10 + 2 * contours;
            p += 2 + u16(p); // instructions
            const flags = [];
            while (flags.length < total) {
                const f = bytes[p++];
                flags.push(f);
                if (f & 8) { let r = bytes[p++]; while (r--) flags.push(f); }
            }
            const read = (short, same) => {
                const out = [];
                let val = 0;
                for (const f of flags) {
                    if (f & short) { const d = bytes[p++]; val += f & same ? d : -d; }
                    else if (!(f & same)) { val += i16(p); p += 2; }
                    out.push(val);
                }
                return out;
            };
            const xs = read(2, 16), ys = read(4, 32);
            const out = [];
            let k0 = 0;
            for (const e of endPts) {
                const c = [];
                for (let k = k0; k <= e; k++) c.push([xs[k], ys[k], flags[k] & 1]);
                out.push(c);
                k0 = e + 1;
            }
            return out;
        }
        // Composite glyph: parts moved (and maybe scaled) into place
        const out = [];
        let p = start + 10, more = true;
        while (more) {
            const flags = u16(p), part = u16(p + 2);
            p += 4;
            let dx, dy;
            if (flags & 1) { dx = i16(p); dy = i16(p + 2); p += 4; }
            else { dx = (bytes[p] << 24) >> 24; dy = (bytes[p + 1] << 24) >> 24; p += 2; }
            let a = 1, b = 0, c = 0, d = 1;
            const f2 = o => i16(o) / 16384;
            if (flags & 8) { a = d = f2(p); p += 2; }
            else if (flags & 0x40) { a = f2(p); d = f2(p + 2); p += 4; }
            else if (flags & 0x80) { a = f2(p); b = f2(p + 2); c = f2(p + 4); d = f2(p + 6); p += 8; }
            if (!(flags & 2)) { dx = dy = 0; } // point-matched parts are rare; treat as unmoved
            for (const contour of points(part, depth + 1)) {
                out.push(contour.map(([x, y, on]) => [Math.round(a * x + c * y + dx), Math.round(b * x + d * y + dy), on]));
            }
            more = !!(flags & 0x20);
        }
        return out;
    };

    const keys = new Map();
    const keyOfGlyph = g => {
        if (keys.has(g)) return keys.get(g);
        let key = null;
        try {
            const pts = points(g);
            if (pts.length) key = hindiShapeHash(advance(g) + '|' + pts.map(c => c.map(q => q.join(',')).join(' ')).join('/'));
        } catch { key = null; }
        keys.set(g, key);
        return key;
    };
    const keyOf = ch => {
        if (ch == null || ch === '') return null;
        const g = cmap.get(typeof ch === 'number' ? ch : ch.codePointAt(0));
        return g ? keyOfGlyph(g) : null;
    };
    return { keyOf, keyOfGlyph, cmap, numGlyphs, points, advance };
}

// A browser can still be loading a page's fonts when PDF.js says the page is
// ready, and a font that isn't there yet would be passed over: wait for each
// one, but not for ever
export async function fontsReady(lib, page, ops) {
    const ids = new Set(ops.argsArray.filter((_, i) => ops.fnArray[i] === lib.OPS.setFont).map(a => a[0]));
    const waiting = [...ids].filter(id => !page.commonObjs.has(id));
    if (!waiting.length) return;
    let timer;
    await Promise.race([
        Promise.all(waiting.map(id => new Promise(done => page.commonObjs.get(id, done, done)))),
        new Promise(done => { timer = setTimeout(done, 5000); }),
    ]);
    clearTimeout(timer);
}

// Every glyph a page draws, with its position (PDF units, y up), font and size
export function hindiPageGlyphs(lib, page, ops) {
    const { OPS, Util } = lib;
    const mul = (m, n) => Util.transform(n, m);
    const out = [];
    let st = { ctm: [1, 0, 0, 1, 0, 0], font: null, size: 0, cs: 0, ws: 0, hs: 1, lead: 0, rise: 0 };
    const stack = [];
    let tm = [1, 0, 0, 1, 0, 0], tlm = tm;
    const move = (tx, ty) => { tlm = mul([1, 0, 0, 1, tx, ty], tlm); tm = tlm; };
    let run = 0;
    const show = glyphs => {
        run++;
        let k = 0;
        for (const g of glyphs) {
            if (typeof g === 'number') { tm = mul([1, 0, 0, 1, -g / 1000 * st.size * st.hs, 0], tm); continue; }
            if (!g) continue;
            const m = mul(mul([st.size * st.hs, 0, 0, st.size, 0, st.rise], tm), st.ctm);
            const w = (g.width ?? 0) / 1000;
            out.push({ m, x: m[4], y: m[5], sz: Math.hypot(m[2], m[3]), adv: w * Math.hypot(m[0], m[1]),
                font: st.font, ch: g.fontChar, code: g.originalCharCode, uni: g.unicode ?? '', space: !!g.isSpace, run, k: k++ });
            tm = mul([1, 0, 0, 1, (w * st.size + st.cs + (g.isSpace ? st.ws : 0)) * st.hs, 0], tm);
        }
    };
    for (let i = 0; i < ops.fnArray.length; i++) {
        const a = ops.argsArray[i];
        switch (ops.fnArray[i]) {
            case OPS.save: stack.push({ ...st }); break;
            case OPS.restore: if (stack.length) st = stack.pop(); break;
            case OPS.transform: st = { ...st, ctm: mul(a, st.ctm) }; break;
            case OPS.beginText: tm = tlm = [1, 0, 0, 1, 0, 0]; break;
            case OPS.paintFormXObjectBegin: stack.push({ ...st }); if (a[0]?.length === 6) st = { ...st, ctm: mul(a[0], st.ctm) }; break;
            case OPS.paintFormXObjectEnd: if (stack.length) st = stack.pop(); break;
            case OPS.setFont: {
                let font = null;
                try { font = page.commonObjs.get(a[0]); } catch { /* a font PDF.js couldn't load */ }
                if (font?.fontExtraProperties === false) throw new Error('This page needs repair, but the PDF was opened without fontExtraProperties: true. Pass it to getDocument');
                st = { ...st, font: font && { id: a[0], name: font.name || '', data: font.data, composite: font.composite }, size: a[1] };
                break;
            }
            case OPS.setTextMatrix: tm = tlm = Array.from(a[0]?.length === 6 ? a[0] : a).slice(0, 6); break;
            case OPS.moveText: move(a[0], a[1]); break;
            case OPS.setLeadingMoveText: st = { ...st, lead: -a[1] }; move(a[0], a[1]); break;
            case OPS.nextLine: move(0, -st.lead); break;
            case OPS.setLeading: st = { ...st, lead: a[0] }; break;
            case OPS.setCharSpacing: st = { ...st, cs: a[0] }; break;
            case OPS.setWordSpacing: st = { ...st, ws: a[0] }; break;
            case OPS.setHScale: st = { ...st, hs: a[0] / 100 }; break;
            case OPS.setTextRise: st = { ...st, rise: a[0] }; break;
            case OPS.showText: case OPS.showSpacedText: show(a[0]); break;
            case OPS.nextLineShowText: move(0, -st.lead); show(a[0]); break;
            case OPS.nextLineSetSpacingShowText: st = { ...st, ws: a[0], cs: a[1] }; move(0, -st.lead); show(a[2]); break;
        }
    }
    return out;
}

// How PDF.js's pieces of text (items) and a page's glyphs lie over each other
export function piecesOnPage(view, items, glyphs) {
    const [m0, m1, m2, m3, m4, m5] = view.transform;
    // Where a glyph is on the page
    const onPage = g => [m0 * g.x + m2 * g.y + m4, m1 * g.x + m3 * g.y + m5];
    // Whether a piece holds that place (along the piece's own direction, which
    // on a turned page isn't across)
    const covers = (it, [x, y]) => {
        const len = Math.hypot(it.a, it.b) || 1, ux = it.a / len, uy = it.b / len, dx = x - it.x, dy = y - it.y;
        const along = dx * ux + dy * uy;
        return Math.abs(dy * ux - dx * uy) < 0.5 * (Math.hypot(it.c, it.d) || len) && along > -0.5 && along < it.w + 0.5;
    };
    // Glyphs of another font that PDF.js put in a piece of text in this one
    const folded = id => glyphs.filter(g => g.font.id !== id && g.uni.trim() && (pos => items.some(it => it.font === id && covers(it, pos))
        && !items.some(it => it.font === g.font.id && covers(it, pos)))(onPage(g)));
    return { onPage, covers, folded };
}

// PDF.js can put letters of a rebuilt font and of another one (digits in a plain
// copy of the font, a phone number in a Latin font) in the same piece of text.
// Such a piece goes (`mixed`), and what it holds of the other fonts is put back
// glyph by glyph, as the PDF gives it (`strays`). Middles are compared: the
// edges of neighbours touch
export function mixedPieces({ onPage, covers, folded }, items, glyphs, isRebuilt) {
    const middle = g => onPage({ x: g.x + g.adv / 2, y: g.y });
    const rebuilt = glyphs.filter(g => isRebuilt(g.font.id));
    const places = rebuilt.filter(g => g.uni.trim() && g.adv > 0.05 * g.sz).map(g => [middle(g), g.sz]);
    const alike = (it, sz) => { const size = Math.hypot(it.c, it.d); return size < 1.5 * sz && sz < 1.5 * size; };
    // A piece is only taken apart if the glyphs found in it account for all its
    // text. Where PDF.js places them differently, some would be lost
    const solid = t => t.replace(/\s+/g, '').length;
    const whole = it => glyphs.reduce((n, g) => n + (alike(it, g.sz) && covers(it, middle(g)) ? solid(g.uni) : 0), 0) >= solid(it.str);
    const mixed = new Set(items.filter(it => !isRebuilt(it.font) && places.some(([pos, sz]) => alike(it, sz) && covers(it, pos)) && whole(it)));
    // Some PDFs draw digits twice, once in each copy of the font
    const twice = g => rebuilt.some(h => h.uni === g.uni && Math.abs(h.x - g.x) < 0.2 * g.sz && Math.abs(h.y - g.y) < 0.2 * g.sz);
    const strays = new Set([...new Set(rebuilt.map(g => g.font.id))].flatMap(folded).filter(g => !isRebuilt(g.font.id)));
    for (const g of glyphs) {
        if (isRebuilt(g.font.id)) continue;
        // (their spaces too: Word often draws those in the plain copy only)
        if (g.uni && !g.uni.trim() || [...mixed].some(it => alike(it, g.sz) && covers(it, middle(g)))) strays.add(g);
    }
    for (const g of strays) if (g.uni.trim() && twice(g)) strays.delete(g);
    return { mixed, strays };
}

// The embedded TrueType font programs in a PDF file: every stream whose
// dictionary has /Length1, which only font files have. Copies of the raw
// (still compressed) streams, taken before the file goes to PDF.js, which
// keeps the file itself. Only Mangal, Arial Unicode MS and Sakal are read from them
// (tables/hindi-mangal.js)
export function pdfFontStreams(bytes) {
    const out = [];
    const find = (pat, from) => {
        for (let i = bytes.indexOf(pat.charCodeAt(0), from); i !== -1; i = bytes.indexOf(pat.charCodeAt(0), i + 1)) {
            let k = 1;
            while (k < pat.length && bytes[i + k] === pat.charCodeAt(k)) k++;
            if (k === pat.length) return i;
        }
        return -1;
    };
    try {
        for (let at = 0, k; out.length < 200 && (k = find('/Length1', at)) !== -1;) {
            at = k + 8;
            let open = -1;
            for (let i = k; i > Math.max(1, k - 2000); i--) if (bytes[i] === 0x3c && bytes[i - 1] === 0x3c) { open = i - 1; break; }
            const kw = find('stream', k);
            if (open < 0 || kw === -1 || kw - k > 2000) continue;
            const dict = String.fromCharCode(...bytes.subarray(open, kw));
            let start = kw + 6;
            if (bytes[start] === 0x0d) start++;
            if (bytes[start] === 0x0a) start++;
            const end = find('endstream', start);
            if (end === -1) break;
            let stop = end;
            if (bytes[stop - 1] === 0x0a) stop--;
            if (bytes[stop - 1] === 0x0d) stop--;
            if (stop - start < 20e6) out.push({ flate: /\/FlateDecode/.test(dict), filtered: /\/Filter/.test(dict), data: bytes.slice(start, stop) });
            at = end;
        }
    } catch { /* a file we can't read this way: no Mangal repair */ }
    return out;
}
