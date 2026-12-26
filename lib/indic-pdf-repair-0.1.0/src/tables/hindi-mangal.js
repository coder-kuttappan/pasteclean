// Hindi in Mangal (and Arial Unicode MS and Sakal), as Microsoft Word saves it to PDF.
//
// Word gives each Mangal glyph a text map entry (ToUnicode), but gets a
// handful wrong in every file: ल comes out as ऱ, ू as a space, and so on. The
// glyph numbers themselves are right, and in most of these PDFs Word also
// embeds the font's own character map (cmap) and its rules for joining letters
// (GSUB). Those two say exactly which letters each glyph stands for.
//
// This module finds the embedded font programs in the PDF's own bytes and
// names each glyph from them. Nothing is fetched and nothing leaves the page.
// See tools/hindi/MANGAL.md for how it works and where the fallback table in
// hindi-mangal-glyphs.js comes from.

const ascii = (b, from, to) => {
    let s = '';
    for (let i = from; i < to; i++) s += String.fromCharCode(b[i]);
    return s;
};

async function inflate(data) {
    const ds = new DecompressionStream('deflate');
    const blob = new Blob([data]).stream().pipeThrough(ds);
    const chunks = [];
    const reader = blob.getReader();
    let total = 0;
    for (;;) {
        let r;
        try { r = await reader.read(); } catch { break; } // a stream cut short still gives what it had
        if (r.done) break;
        chunks.push(r.value);
        total += r.value.length;
        if (total > 40e6) break;
    }
    const out = new Uint8Array(total);
    let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
}

// The tables of a TrueType font, or null
function sfnt(bytes) {
    if (bytes.length < 12) return null;
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = v.getUint32(0);
    if (tag !== 0x00010000 && tag !== 0x74727565) return null; // TrueType outlines only
    const n = v.getUint16(4);
    const tables = {};
    for (let i = 0; i < n; i++) {
        const r = 12 + 16 * i;
        if (r + 16 > bytes.length) return null;
        const off = v.getUint32(r + 8), len = v.getUint32(r + 12);
        if (off + len > bytes.length) continue;
        tables[ascii(bytes, r, r + 4)] = { off, len };
    }
    return { v, bytes, tables };
}

function fontName(f) {
    const t = f.tables.name;
    if (!t) return { family: '', full: '' };
    const { v } = f, o = t.off, count = v.getUint16(o + 2), strings = o + v.getUint16(o + 4);
    const names = {};
    for (let i = 0; i < count; i++) {
        const r = o + 6 + 12 * i;
        const platform = v.getUint16(r), id = v.getUint16(r + 6), len = v.getUint16(r + 8), off = v.getUint16(r + 10);
        if (names[id] || (platform !== 3 && platform !== 0 && platform !== 1)) continue;
        let s = '';
        if (platform === 1) for (let k = 0; k < len; k++) s += String.fromCharCode(f.bytes[strings + off + k]);
        else for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode(v.getUint16(strings + off + k));
        names[id] = s;
    }
    return { family: names[1] || '', full: names[4] || '' };
}

// Character -> glyph, from the font's Unicode character map
function cmapOf(f) {
    const map = new Map();
    const t = f.tables.cmap;
    if (!t) return map;
    const { v } = f, c = t.off, count = v.getUint16(c + 2);
    const subs = [];
    for (let i = 0; i < count; i++) {
        const r = c + 4 + 8 * i;
        subs.push({ platform: v.getUint16(r), enc: v.getUint16(r + 2), at: c + v.getUint32(r + 4) });
    }
    const unicode = subs.filter(s => s.platform === 0 || (s.platform === 3 && (s.enc === 1 || s.enc === 10)));
    for (const s of unicode) {
        try {
            const format = v.getUint16(s.at);
            if (format === 4) {
                const segs = v.getUint16(s.at + 6) / 2, ends = s.at + 14, starts = ends + 2 * segs + 2, deltas = starts + 2 * segs, ranges = deltas + 2 * segs;
                for (let k = 0; k < segs; k++) {
                    const start = v.getUint16(starts + 2 * k), end = v.getUint16(ends + 2 * k), delta = v.getInt16(deltas + 2 * k), range = v.getUint16(ranges + 2 * k);
                    for (let ch = start; ch <= end && ch !== 0xffff; ch++) {
                        let g = range ? v.getUint16(ranges + 2 * k + range + 2 * (ch - start)) : ch;
                        if (range && !g) continue;
                        g = (g + delta) & 0xffff;
                        if (g && !map.has(ch)) map.set(ch, g);
                    }
                }
            } else if (format === 12) {
                const groups = v.getUint32(s.at + 12);
                for (let k = 0; k < groups; k++) {
                    const r = s.at + 16 + 12 * k, start = v.getUint32(r), end = v.getUint32(r + 4), g0 = v.getUint32(r + 8);
                    for (let ch = start; ch <= end && ch - start < 65536; ch++) if (!map.has(ch)) map.set(ch, g0 + ch - start);
                }
            }
        } catch { /* a cut-short subtable: keep what was read */ }
    }
    return map;
}

// Glyphs listed in an OpenType coverage table, in coverage order
function coverage(v, at) {
    const out = [];
    const format = v.getUint16(at);
    if (format === 1) {
        const n = v.getUint16(at + 2);
        for (let i = 0; i < n; i++) out.push(v.getUint16(at + 4 + 2 * i));
    } else if (format === 2) {
        const n = v.getUint16(at + 2);
        for (let i = 0; i < n; i++) {
            const r = at + 4 + 6 * i, start = v.getUint16(r), end = v.getUint16(r + 2);
            for (let g = start; g <= end && out.length < 65536; g++) out.push(g);
        }
    }
    return out;
}

// The substitutions in the font's GSUB table that name glyphs by the glyphs
// they are made from: one for one (type 1) and many into one (type 4, the
// conjuncts and half forms). Each comes with the feature it belongs to.
function gsubRules(f) {
    const t = f.tables.GSUB;
    if (!t) return null;
    const { v } = f, base = t.off;
    const featureOf = new Map();
    const features = base + v.getUint16(base + 6), lookups = base + v.getUint16(base + 8);
    for (let i = 0, n = v.getUint16(features); i < n; i++) {
        const r = features + 2 + 6 * i, tag = ascii(f.bytes, r, r + 4), at = features + v.getUint16(r + 4);
        for (let k = 0, m = v.getUint16(at + 2); k < m; k++) {
            const li = v.getUint16(at + 4 + 2 * k);
            if (!featureOf.has(li)) featureOf.set(li, tag);
        }
    }
    const single = [], ligature = [];
    for (let li = 0, n = v.getUint16(lookups); li < n; li++) {
        const lk = lookups + v.getUint16(lookups + 2 + 2 * li);
        let type = v.getUint16(lk);
        const feature = featureOf.get(li) || '';
        for (let s = 0, m = v.getUint16(lk + 4); s < m; s++) {
            let st = lk + v.getUint16(lk + 6 + 2 * s), kind = type;
            if (kind === 7) { kind = v.getUint16(st + 2); st += v.getUint32(st + 4); }
            const format = v.getUint16(st), cov = coverage(v, st + v.getUint16(st + 2));
            if (kind === 1) {
                if (format === 1) {
                    const delta = v.getInt16(st + 4);
                    for (const g of cov) single.push({ from: g, to: (g + delta) & 0xffff, feature });
                } else if (format === 2) {
                    cov.forEach((g, i) => { if (i < v.getUint16(st + 4)) single.push({ from: g, to: v.getUint16(st + 6 + 2 * i), feature }); });
                }
            } else if (kind === 4 && format === 1) {
                const sets = v.getUint16(st + 4);
                cov.forEach((g, i) => {
                    if (i >= sets) return;
                    const set = st + v.getUint16(st + 6 + 2 * i);
                    for (let k = 0, c = v.getUint16(set); k < c; k++) {
                        const lig = set + v.getUint16(set + 2 + 2 * k);
                        const to = v.getUint16(lig), parts = [g];
                        for (let p = 1, cc = v.getUint16(lig + 2); p < cc; p++) parts.push(v.getUint16(lig + 4 + 2 * (p - 1)));
                        ligature.push({ parts, to, feature });
                    }
                });
            }
        }
    }
    return { single, ligature };
}

// A label is the letters a glyph stands for. A reph (र् drawn on top of the
// next letters) is written "र्_reph" and the short i alone as "ि", so the
// letters can be put back in reading order later; labels made of several such
// pieces keep them apart with "|".
const joinLabels = parts => (parts.some(p => p === '\u093F' || p.includes('_reph') || p.includes('|')) ? parts.join('|') : parts.join(''))
    // A half form joined to a below-base form shares one virama: क् + ्र is क्र
    .replace(/\u094D\u094D/g, '\u094D');

// Every glyph the font can name, glyph number -> label
// Rare letters some fonts also map to a conjunct's glyph (Mangal maps U+093A
// to क्ष): a joining rule that names the glyph wins over them
const RARE = /^[\u0900\u093A\u093B\u094E\u094F\u0955-\u0957\u0971-\u097F]$/;
// Rules that make a consonant's form below or after it: written ra + virama
// in new-style Devanagari fonts, but read as virama + ra
const BELOW = new Set(['blwf', 'rkrf', 'vatu', 'pstf', 'cjct']);

function labelGlyphs(f) {
    const labels = new Map();
    for (const [ch, g] of cmapOf(f)) {
        if (labels.has(g)) continue;
        // Letters only: control characters and the like name nothing
        if (ch >= 0x20 && !(ch >= 0x7f && ch < 0xa0) && !(ch >= 0x200b && ch <= 0x200f)) labels.set(g, String.fromCodePoint(ch));
    }
    const rare = new Set([...labels].filter(([, l]) => RARE.test(l)).map(([g]) => g));
    const rules = gsubRules(f);
    // A subset's character map can leave out the virama when no glyph draws
    // it alone. The half forms and the reph are all made with it, so it is
    // the glyph they share
    if (rules && ![...labels.values()].includes('\u094D')) {
        const count = new Map();
        for (const r of rules.ligature) if ((r.feature === 'half' || r.feature === 'rphf') && r.parts.length === 2) count.set(r.parts[1], (count.get(r.parts[1]) || 0) + 1);
        const [virama, n] = [...count].sort((a, b) => b[1] - a[1])[0] || [];
        if (n >= 2 && !labels.has(virama)) labels.set(virama, '\u094D');
    }
    if (rules) {
        // Rules build on each other (a half form, then a conjunct made from
        // it), so go round until nothing new is named
        // A glyph named only by copying another (a one-for-one rule, often a
        // variant drawn next to a reph) gives way to a rule that joins letters
        const copied = new Set();
        for (let pass = 0; pass < 8; pass++) {
            let added = 0;
            for (const r of rules.ligature) {
                if (labels.has(r.to) && !rare.has(r.to) && !copied.has(r.to)) continue;
                const parts = r.parts.map(g => labels.get(g));
                if (parts.some(p => p == null)) continue;
                let label = joinLabels(parts);
                if (r.feature === 'rphf') label = '\u0930\u094D_reph';
                else if (BELOW.has(r.feature)) label = label.replace(/^\u0930\u094D$/, '\u094D\u0930');
                if (labels.get(r.to) === label) continue;
                labels.set(r.to, label);
                rare.delete(r.to);
                copied.delete(r.to);
                added++;
            }
            for (const r of rules.single) {
                if (labels.has(r.to) || !labels.has(r.from)) continue;
                let label = labels.get(r.from);
                if (r.feature === 'rphf' && /^\u0930\u094D$/.test(label)) label = '\u0930\u094D_reph';
                labels.set(r.to, label);
                copied.add(r.to);
                added++;
            }
            if (!added) break;
        }
    }
    return { labels, gsub: !!rules };
}

// What one embedded font says about itself, or null if it isn't a font
export function readFont(bytes) {
    const f = sfnt(bytes);
    if (!f || !f.tables.maxp || !f.tables.head) return null;
    const names = fontName(f);
    // A subset's name starts with six capitals and a plus: ABCDEF+Mangal
    const family = names.family.replace(/^[A-Z]{6}\+/, ''), full = names.full.replace(/^[A-Z]{6}\+/, '');
    const numGlyphs = f.v.getUint16(f.tables.maxp.off + 4);
    const revision = Math.round(f.v.getInt32(f.tables.head.off + 4) / 65536 * 1000) / 1000;
    const bold = !!(f.v.getUint16(f.tables.head.off + 44) & 1);
    const { labels, gsub } = labelGlyphs(f);
    // Which glyphs this subset actually draws: the matching PDF.js font
    // draws the same ones
    const drawn = new Set();
    if (f.tables.loca && f.tables.glyf) {
        const long = f.v.getInt16(f.tables.head.off + 50) === 1;
        const loca = g => long ? f.v.getUint32(f.tables.loca.off + 4 * g) : 2 * f.v.getUint16(f.tables.loca.off + 2 * g);
        for (let g = 0; g < numGlyphs && (long ? 4 : 2) * (g + 1) < f.tables.loca.len; g++) if (loca(g + 1) > loca(g)) drawn.add(g);
    }
    return { family, full, numGlyphs, revision, bold, labels, gsub, drawn, key: `${family}|${bold ? 'bold' : 'regular'}|${revision}|${numGlyphs}` };
}

// The fonts embedded in the PDF's font streams (pdfFontStreams in src/fonts.js:
// { flate, filtered, data } for each) whose family name matches `wanted`
export async function readEmbeddedFonts(streams, wanted = /mangal/i) {
    const out = [];
    for (const s of streams) {
        if (s.filtered && !s.flate) continue;
        let data;
        try { data = s.flate ? await inflate(s.data) : s.data; } catch { continue; }
        let font = null;
        try { font = readFont(data); } catch { font = null; }
        if (font && wanted.test(font.family)) out.push(font);
    }
    return out;
}
