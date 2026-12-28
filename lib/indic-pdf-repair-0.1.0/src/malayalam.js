import { fontsReady, hindiFontShapes, hindiPageGlyphs, mixedPieces, piecesOnPage } from './fonts.js';

// BROKEN MALAYALAM TEXT. Two kinds of Malayalam PDF copy out as garbage,
// though they print fine:
// - Meera (the free SMC font) as LibreOffice saves it, in Kerala PSC notices
//   and the like: the text map gives each glyph the letters of the first word
//   it was drawn in (ക becomes കേ everywhere), so each glyph is named by its
//   shape instead, from a table made from the free (OFL) Meera fonts, and the
//   signs drawn before their letter are put after it.
// - Old ML-TT fonts (ML-Revathi, ML-Indulekha and the like, in PageMaker files
//   such as the PSC Bulletin): the PDF stores Latin keystrokes, which are
//   turned into Unicode Malayalam.
// Text that already reads right is left exactly as the PDF gives it. The
// tables are loaded only when a PDF needs them.
// ----------------------------------------------------------------------------

const ML_MEERA_FONT = /meera(?![ -]?inimai)/i;
// ML-TT fonts share one layout (ML-NILA, a NewLipi font, has another); ML1-
// fonts are their English companions
export const ML_TT_FONT = /^(?:[A-Z]{6}\+)?(?:ML-(?!NILA)|NCL-|(?:GIST-)?MLTT)/i;
const ML_HINT = /[\u0D00-\u0D7F]/;
// ML-TT text: every syllable is followed by "-", which the font draws as nothing
const ML_TT_HINT = /[a-zA-Z\\\][^_`{}|≥¨¬¿ƒ∆Ω≈∞∏≠∂≤√∑∫π◊‰°±´µ¶·º»Ø÷ø]-(?=[a-zA-Z\\\][^_`{}|≥¨¬¿ƒ∆Ω≈∞∏≠∂≤√∑∫π◊‰°±´µ¶·º»Ø÷ø])/g;
let malayalamTablesReady = null;

function loadMalayalamTables() {
    malayalamTablesReady ??= Promise.all([
        import('./tables/malayalam-meera-shapes.js'),
        import('./tables/malayalam-mltt.js'),
    ]).then(([shapes, mltt]) => ({ shapes: shapes.default, mltt }))
        .catch(e => { malayalamTablesReady = null; throw e; });
    return malayalamTablesReady;
}

// Meera draws the e, ee and ai signs and the ra sign (്ര) before the letter
// they follow: put them after it (nearest first), with the letter's signs
// drawn below it. Then e + aa is o, and so on
const ML_BEFORE = new Set(['\u0D46', '\u0D47', '\u0D48', '\u0D4D\u0D30']);
function malayalamShapeWord(labels) {
    const letter = s => /^[\u0D15-\u0D3A]/.test(s);
    const below = s => /^\u0D4D[\u0D15-\u0D3A]/.test(s) && s !== '\u0D4D\u0D30';
    const out = [];
    for (let i = 0; i < labels.length;) {
        if (!ML_BEFORE.has(labels[i])) { out.push(labels[i++]); continue; }
        const signs = [];
        while (i < labels.length && ML_BEFORE.has(labels[i])) signs.push(labels[i++]);
        if (i < labels.length && letter(labels[i])) {
            out.push(labels[i++]);
            while (i < labels.length && below(labels[i])) out.push(labels[i++]);
        }
        out.push(...signs.reverse());
    }
    return out.join('').normalize('NFC')
        .replace(/\u0D46\u0D46/g, '\u0D48').replace(/\u0D12\u0D3E/g, '\u0D13').replace(/\u0D12\u0D57/g, '\u0D14');
}

// Text as it should read: one form of each chillu, no joiners
const malayalamPlain = t => t.normalize('NFC').replace(/[\u200C\u200D]/g, '')
    .replace(/([\u0D23\u0D28\u0D30\u0D32\u0D33\u0D15])\u0D4D(?![\u0D15-\u0D3A])/g, (m, c) => ({ 'ണ': 'ൺ', 'ന': 'ൻ', 'ര': 'ർ', 'ല': 'ൽ', 'ള': 'ൾ', 'ക': 'ൿ' })[c]);
// How many words of a text start with a sign, which no Malayalam word does
const malayalamBadStarts = t => (t.match(/(?:^|[^\u0D00-\u0D7F])[\u0D3E-\u0D4D\u0D57\u0D02\u0D03]/g) || []).length;

// One reader per file: it remembers each font from page to page
export function malayalamReader() {
    const fonts = new Map();
    let mlttSeen = false;
    const fontInfo = (f, shapes) => {
        if (!fonts.has(f.id)) {
            const kind = ML_MEERA_FONT.test(f.name) ? 'meera' : ML_TT_FONT.test(f.name) ? 'mltt' : 'plain';
            const info = { kind, name: f.name.replace(/^[A-Z]{6}\+/, '') };
            if (kind === 'meera') {
                const keys = f.data ? hindiFontShapes(f.data) : null;
                const cache = new Map();
                info.label = ch => {
                    if (!cache.has(ch)) { const key = keys?.keyOf(ch); cache.set(ch, key ? (shapes[key] ?? null) : undefined); }
                    return cache.get(ch); // text, null for a shape the table doesn't know, undefined for no shape (a space)
                };
            }
            fonts.set(f.id, info);
        }
        return fonts.get(f.id);
    };

    async function repair(lib, page, view, items) {
        const text = items.map(it => it.str).join(' ');
        if (!items.length || !(mlttSeen || ML_HINT.test(text) || (text.match(ML_TT_HINT) || []).length >= 15)) return null;
        let tables;
        try { tables = await loadMalayalamTables(); } catch { return { found: { unloaded: true, skipped: [] } }; }
        const ops = await page.getOperatorList();
        await fontsReady(lib, page, ops);
        const glyphs = hindiPageGlyphs(lib, page, ops)
            .filter(g => g.font && g.sz > 0)
            .map(g => ({ ...g, info: fontInfo(g.font, tables.shapes) }));
        const found = { meera: 0, mltt: 0, unknown: 0, skipped: [] };
        // A font is rebuilt only if its text runs straight across (slanted is
        // fine), and for Meera if the table knows nearly all its shapes and the
        // PDF's own text doesn't already read right. Otherwise it's left as the
        // PDF gives it
        const on = piecesOnPage(view, items, glyphs);
        const fix = new Set();
        for (const [id, info] of fonts) {
            const own = glyphs.filter(g => g.font.id === id);
            if (!own.length) continue;
            const pdfText = items.filter(it => it.font === id).map(it => it.str).join(' ');
            const brokenLooking = () => malayalamBadStarts(pdfText) > 0.02 * (pdfText.match(/[\u0D00-\u0D7F]+/g) || []).length;
            // Other fonts are left alone; say so if their Malayalam looks broken
            if (info.kind === 'plain') { if (ML_HINT.test(pdfText) && brokenLooking()) found.skipped.push(info.name); continue; }
            if (own.some(g => Math.abs(g.m[1]) > 0.01 * g.sz || g.m[0] <= 0 || g.m[3] <= 0)) { found.skipped.push(info.name); continue; }
            // Losing text is worse than leaving it broken
            const solid = t => t.replace(/\s+/g, '').length;
            const ownText = items.filter(it => it.font === id).reduce((n, it) => n + solid(it.str), 0) - on.folded(id).reduce((n, g) => n + solid(g.uni), 0);
            if (own.reduce((n, g) => n + solid(g.uni), 0) < 0.95 * ownText) { found.skipped.push(info.name); continue; }
            if (info.kind === 'meera') {
                const shaped = own.filter(g => info.label(g.ch) !== undefined);
                const named = shaped.filter(g => info.label(g.ch) !== null);
                // No shapes at all (the font file isn't in the PDF, or can't be read) must not count as all known
                if (!named.length || named.length < 0.9 * shaped.length) {
                    if (own.some(g => ML_HINT.test(g.uni))) found.skipped.push(info.name);
                    continue;
                }
                // Right already: each glyph's text is its own letters, in order
                const same = named.filter(g => malayalamPlain(info.label(g.ch)) === malayalamPlain(g.uni)).length;
                if (same >= 0.98 * named.length && !brokenLooking()) continue;
            }
            fix.add(id);
            if (info.kind === 'mltt') mlttSeen = true;
        }
        if (!fix.size) return found.skipped.length ? { found } : null;

        // Lines, top to bottom, each in reading order. ML-TT keeps the order
        // the PDF draws it in; Meera goes by position, with marks that take no
        // room just after the letter before them
        // (what another font drew in the same piece of text, such as a phone
        // number, is kept)
        const { mixed, strays } = mixedPieces(on, items, glyphs, id => fix.has(id));
        const lines = [];
        for (const g of glyphs.filter(g => fix.has(g.font.id) || strays.has(g)).sort((p, q) => q.y - p.y || p.x - q.x)) {
            const line = lines.find(l => Math.abs(l.y - g.y) < 0.35 * Math.max(l.sz, g.sz));
            if (line) line.g.push(g); else lines.push({ y: g.y, sz: g.sz, g: [g] });
        }
        const out = [];
        for (const line of lines) {
            const runX = new Map();
            for (const g of line.g) if (!runX.has(g.run) || g.x < runX.get(g.run)) runX.set(g.run, g.x);
            const at = g => g.info.kind === 'mltt' ? runX.get(g.run) : g.x - (g.adv < 0.05 * g.sz ? 0.15 * g.sz : 0);
            line.g.sort((p, q) => at(p) - at(q) || p.run - q.run || p.k - q.k);
            // Words: split at spaces, wide gaps and changes of font. (ML-TT draws
            // a conjunct, സ്സ, with the no-break space's code)
            const words = [];
            let word = null, end = null;
            for (const g of line.g) {
                const stray = strays.has(g);
                const blank = stray ? !g.uni.trim() : g.info.kind === 'mltt' ? g.uni !== '' && g.uni !== '\u00A0' && !g.uni.trim() : g.info.label(g.ch) === undefined;
                // A sign after a gap still belongs to the letter before it
                // (not the signs drawn before a letter, which start one)
                const sign = stray ? false : g.info.kind === 'mltt' ? /^[m-ru-wyz]$/.test(g.uni) : /^[\u0D02\u0D03\u0D3E-\u0D45\u0D4A-\u0D4D\u0D57]/.test(g.info.label(g.ch) ?? '') && g.info.label(g.ch) !== '\u0D4D\u0D30';
                const gap = end !== null && g.x - end > 0.22 * g.sz && !(sign && word?.info === g.info);
                if (blank || gap || !word || word.info !== g.info) { if (word?.g.length) words.push(word); word = { info: g.info, g: [] }; }
                if (!blank) word.g.push(g);
                end = Math.max(end ?? -Infinity, g.x + g.adv);
            }
            if (word?.g.length) words.push(word);
            for (const w of words) {
                let str;
                if (strays.has(w.g[0])) {
                    str = w.g.map(g => g.uni).join('');
                } else if (w.info.kind === 'mltt') {
                    str = tables.mltt.toUnicode(w.g.map(g => g.uni).join(''), { rupee: /^NCL-/i.test(w.info.name) });
                    found.mltt++;
                } else {
                    // A shape the table doesn't know keeps the PDF's own text if
                    // that is a single character; anything longer shows as �
                    str = malayalamShapeWord(w.g.map(g => {
                        const l = w.info.label(g.ch);
                        if (l != null) return l;
                        if ([...g.uni.trim()].length === 1) return g.uni.trim();
                        found.unknown++;
                        return '\uFFFD';
                    }));
                    found.meera++;
                }
                if (!str.trim()) continue;
                const first = w.g.reduce((p, q) => (q.x < p.x ? q : p));
                const x1 = Math.max(...w.g.map(g => g.x + g.adv));
                const [a, b, c, d, x, y] = lib.Util.transform(view.transform, [first.m[0], 0, 0, first.m[3], first.x, line.y]);
                out.push({ str, x, y, a, b, c, d, w: x1 - first.x, rtl: false, font: first.font.id });
            }
        }
        return { items: [...items.filter(it => !fix.has(it.font) && !mixed.has(it)), ...out], found };
    }
    return { repair };
}
