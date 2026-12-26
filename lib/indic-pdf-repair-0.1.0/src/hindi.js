import { fontsReady, hindiFontShapes, hindiPageGlyphs } from './fonts.js';

// BROKEN HINDI TEXT. Many Hindi PDFs (court orders above all) copy out as
// garbage, though they print fine. Two kinds are rebuilt here:
// - Old fonts, Kruti Dev and DevLys: the PDF stores Latin keystrokes, which
//   are turned into Unicode Hindi. Aryan2 (Government of India budget papers)
//   stores pieces of letters as Latin-1 characters, rebuilt the same way.
// - Lohit fonts whose text map is broken: each letter is named by its shape
//   instead, from a table made from the free (OFL) Lohit fonts.
// - Mangal (and Arial Unicode MS, and Sakal, the Marathi font of Maharashtra
//   government resolutions) as Microsoft Word saves it: Word's text map
//   gets a few letters wrong in every file, so each glyph is named from the
//   font's own character map and joining rules embedded in the same PDF, or,
//   for Mangal where those are missing, from a table of glyph numbers learned
//   from public PDFs (tools/hindi/MANGAL.md). A glyph neither names keeps
//   Word's text.
// Other Hindi fonts are left exactly as the PDF gives them.
// The tables are loaded only when a PDF needs them.
// ----------------------------------------------------------------------------

const HINDI_OLD_FONT = /kruti ?dev|devlys|dev ?lys|aryan ?[23]/i;
const HINDI_ARYAN_FONT = /aryan ?[23]/i;
const HINDI_LOHIT_FONT = /lohit/i;
// Fonts Word embeds with their own character map and joining rules; only
// Mangal has a learned table for files that leave those out. Sakal's glyph
// numbers are not Mangal's, so it is read only from its own tables
const HINDI_WORD_FONT = /mangal|arial ?unicode ?ms|sakal/i;
const HINDI_OTHER_FONT = /kokila|nirmala|aparajita|utsaah|chanakya|shree|walkman|akruti|aps-?dv|noto ?(?:sans|serif) ?deva|sanskrit/i;
// Text that is worth a closer look: Hindi letters (or the Ethiopic letters
// that broken Lohit maps produce), or keystrokes typed for Kruti Dev
const HINDI_HINT = /[\u0900-\u097F\u1200-\u137F]/;
const HINDI_KRUTI_HINT = /[a-zA-Z\u00C0-\u00FF][;{\[][a-zA-Z]|[a-zA-Z]kZ\b|(?<![\w'’])(?:ds|dh|dk|gS|esa|vkSj|dks|rFkk|fd)(?![\w'’])/g;
// Aryan2's letter pieces: a stem "É" next to another Latin-1 character
const HINDI_ARYAN_HINT = /[\u00A0-\u00FFa-zA-Z{|]É|É[\u00C0-\u00FF]/g;
let hindiTablesReady = null;

// hindi-mangal-glyphs.js is optional: without it (emptied, deleted, or not loaded
// this time, in which case the next file tries again) Mangal is read only from the
// tables each PDF embeds
function loadHindiTables() {
    hindiTablesReady ??= Promise.all([
        import('./vendor/legacy-fonts-to-unicode-1.0.0/krutidev.js'),
        import('./tables/hindi-lohit-shapes.js'),
        import('./tables/hindi-mangal.js'),
        import('./tables/hindi-mangal-glyphs.js').catch(() => { hindiTablesReady = null; return null; }),
        import('./tables/hindi-aryan2.js'),
        import('./tables/hindi-words.js'),
    ]).then(([kruti, shapes, mangal, mangalGlyphs, aryan, words]) => ({ words: words.default, kruti, shapes: shapes.default, mangal, mangalGlyphs: mangalGlyphs?.default ?? { glyphs: {} }, aryan }))
        .catch(e => { hindiTablesReady = null; throw e; });
    return hindiTablesReady;
}

// Lohit draws letters in the order they are seen: put the short i (ि) after
// its consonants and the reph (र् drawn on top) before them
// Word's fonts (word: true) also draw a consonant's below-base forms (्र and
// the like) and nukta as glyphs of their own, which stay with their consonant
function hindiShapeWord(labels, { word = false } = {}) {
    const consonant = s => /^[\u0915-\u0939\u0958-\u095F]/.test(s) && !/\u094D$/.test(s);
    const below = s => word && /^[\u094D\u093C]/.test(s) && !/\u094D$/.test(s);
    const half = s => /\u094D$/.test(s);
    const after = s => /^[\u093E-\u094C\u0901-\u0903\u093C\u0962\u0963]+$/.test(s) && s !== '\u093F';
    const a = labels.flatMap(l => l.split('|'));
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== '\u093F' && a[i] !== '\u093F\u0902') continue;
        let j = i + 1;
        while (j < a.length && half(a[j])) j++;
        if (j < a.length && consonant(a[j])) {
            while (j + 1 < a.length && below(a[j + 1])) j++;
            a.splice(j, 0, a.splice(i, 1)[0]);
            i = j;
        }
    }
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== '\u0930\u094D_reph') continue;
        let j = i - 1;
        while (j >= 0 && (after(a[j]) || below(a[j]) || a[j] === '\u093F' || a[j] === '\u093F\u0902')) j--;
        if (j >= 0 && consonant(a[j])) { j--; while (j >= 0 && half(a[j])) j--; }
        a.splice(i, 1);
        a.splice(j + 1, 0, '\u0930\u094D');
    }
    return a.join('');
}

// Whether a glyph's text is only its own number in the font (glyph 7298 as
// U+1C82): what comes out when the PDF doesn't say which letter it is
const hindiNumberOnly = g => g.code > 0xFF && g.uni === String.fromCodePoint(g.code) && !HINDI_HINT.test(g.uni);

// The letters of a word's glyphs in a font Word saved. A glyph the tables
// don't name keeps Word's text for it, which Word writes per syllable: it can
// hold letters the next glyph names too (ष्ट् before ट्र), and Word hands the
// short i's letter to the consonant after it and the reph's to the one
// before, so those are read back from their neighbours
function hindiWordLetters(gs, label) {
    return gs.map((g, i) => {
        const own = label(g);
        if (own != null) return own;
        if (hindiNumberOnly(g)) return '\uFFFD';
        let t = g.uni;
        const prev = gs[i - 1], next = gs[i + 1];
        const nextName = next ? label(next) : null, prevName = prev ? label(prev) : null;
        if (nextName != null && t === nextName && /^\u093F/.test(next.uni)) return '\u093F';
        if (prevName != null && t === prevName && /^\u0930\u094D/.test(prev.uni)) return '\u0930\u094D_reph';
        if (nextName && t.length > 1) {
            for (let k = Math.min(t.length - 1, nextName.length); k > 0; k--) {
                if (t.endsWith(nextName.slice(0, k))) { t = t.slice(0, -k); break; }
            }
        }
        return t;
    });
}

// Signs inside a syllable in Unicode order
const hindiTidy = t => t.normalize('NFC')
    .replace(/([\u0901\u0902])([\u093E-\u094C]+)/g, '$2$1')
    .replace(/\u093E\u0947|\u0947\u093E/g, '\u094B')
    .replace(/\u093E\u0948|\u0948\u093E/g, '\u094C')
    .replace(/([\u0901\u0902])([\u093E-\u094C]+)/g, '$2$1');

// Word turns a straight apostrophe into a curly one, which Kruti Dev reads as another letter
const krutiToUnicode = (tables, t) => tables.kruti.toUnicode(t.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"'));

// Old fonts often go by another name (Krishna, or CIDFont+F1 after a PDF
// tool). So a font with an unknown name is judged by its text: read it as each
// old font, and see whether that makes common Hindi words. English read this
// way makes almost none. `sure`: this file has such a font already, so a
// heading of a few words is enough. Returns 'kruti', 'aryan' or null
function hindiOldByWords(text, tables, sure) {
    for (const [kind, read] of [['kruti', t => krutiToUnicode(tables, t)], ['aryan', tables.aryan.toUnicode]]) {
        const words = (read(text).normalize('NFC').match(/[\u0900-\u0963\u0971-\u097F]+/g) || []).filter(w => w.length > 2);
        const real = words.filter(w => tables.words.has(w));
        if (new Set(real).size >= (sure ? 2 : 6) && real.length >= (sure ? 0.4 : 0.3) * words.length) return kind;
    }
    return null;
}

// One reader per file: it remembers each font's shapes from page to page
export function hindiReader(fontStreams = []) {
    const fonts = new Map();
    let oldFontSeen = false;
    let wordFonts = null, mangalLearned = null;
    // Names for the glyphs of a font Word saved, from the copies of the same
    // font embedded in this file, or null if none of them is this font.
    // `codes`: the glyph numbers it draws, which are the font's own when Word
    // saves it
    const wordNames = async (tables, name, codes) => {
        wordFonts ??= tables.mangal.readEmbeddedFonts(fontStreams, HINDI_WORD_FONT).catch(() => []);
        const family = n => n.replace(/^[A-Z]{6}\+/, '').replace(/[-,].*$/, '').replace(/\s+/g, '').toLowerCase();
        const embedded = (await wordFonts).filter(e => family(e.family) === family(name));
        const used = [...new Set(codes)].filter(c => c > 3);
        if (!used.length || !embedded.some(e => used.every(c => e.drawn.has(c)))) return null;
        const own = new Map();
        for (const e of embedded) for (const [g, l] of e.labels) if (!own.has(g)) own.set(g, l);
        if (!/mangal/i.test(name)) return code => own.get(code) ?? null;
        // Mangal's learned table, only if it agrees with what this font names itself
        mangalLearned ??= new Map(Object.entries(tables.mangalGlyphs.glyphs).map(([g, l]) => [+g, l]));
        let agree = 0, differ = 0;
        for (const [g, l] of own) if (mangalLearned.has(g)) mangalLearned.get(g) === l ? agree++ : differ++;
        const learned = differ <= Math.max(1, 0.02 * (agree + differ)) ? mangalLearned : new Map();
        return code => own.get(code) ?? learned.get(code) ?? null;
    };
    const fontInfo = (f, shapes) => {
        if (!fonts.has(f.id)) {
            // A font Word saved is named by glyph number, which only its Identity
            // (composite) copy uses as codes. Word also writes digits and the
            // like in a plain copy of Mangal whose codes are characters: read as
            // glyph numbers, "19" would come out as other letters. Such a copy
            // is left as it is ('wordplain'), with a note if it holds Hindi
            const kind = HINDI_OLD_FONT.test(f.name) ? 'old' : HINDI_LOHIT_FONT.test(f.name) ? 'lohit'
                : HINDI_WORD_FONT.test(f.name) ? (f.composite === false ? 'wordplain' : 'word') : HINDI_OTHER_FONT.test(f.name) ? 'other' : 'plain';
            const info = { kind, name: f.name.replace(/^[A-Z]{6}\+/, ''), aryan: HINDI_ARYAN_FONT.test(f.name) };
            if (kind === 'lohit') {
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
        if (!items.length || !(oldFontSeen || HINDI_HINT.test(text) || (text.match(HINDI_KRUTI_HINT) || []).length >= 3
            || (text.match(HINDI_ARYAN_HINT) || []).length >= 5)) return null;
        let tables;
        try { tables = await loadHindiTables(); } catch { return { found: { unloaded: true, other: [], skipped: [] } }; }
        const ops = await page.getOperatorList();
        await fontsReady(lib, page, ops);
        const glyphs = hindiPageGlyphs(lib, page, ops)
            .filter(g => g.font && g.sz > 0)
            .map(g => ({ ...g, info: fontInfo(g.font, tables.shapes) }));
        const found = { old: 0, lohit: 0, word: 0, unknown: 0, other: [], skipped: [] };
        // Longest text first, so that headings are judged once the body is known
        const unknown = [...fonts].filter(([, info]) => info.kind === 'plain').map(([id, info]) => [info, items.filter(it => it.font === id).map(it => it.str).join(' ')])
            .filter(([, t]) => t && !HINDI_HINT.test(t)).sort((p, q) => q[1].length - p[1].length);
        for (const [info, t] of unknown) {
            const old = hindiOldByWords(t, tables, [...fonts.values()].some(f => f.kind === 'old'));
            if (old) { info.kind = 'old'; info.aryan = old === 'aryan'; }
        }
        // Where a glyph is on the page, and whether a piece of PDF.js's text holds it
        const [m0, m1, m2, m3, m4, m5] = view.transform;
        const onPage = g => [m0 * g.x + m2 * g.y + m4, m1 * g.x + m3 * g.y + m5];
        // (along the piece's own direction, which on a turned page isn't across)
        const covers = (it, [x, y]) => {
            const len = Math.hypot(it.a, it.b) || 1, ux = it.a / len, uy = it.b / len, dx = x - it.x, dy = y - it.y;
            const along = dx * ux + dy * uy;
            return Math.abs(dy * ux - dx * uy) < 0.5 * (Math.hypot(it.c, it.d) || len) && along > -0.5 && along < it.w + 0.5;
        };
        // Glyphs of another font that PDF.js put in a piece of text in this one (see below)
        const folded = id => glyphs.filter(g => g.font.id !== id && g.uni.trim() && (pos => items.some(it => it.font === id && covers(it, pos))
            && !items.some(it => it.font === g.font.id && covers(it, pos)))(onPage(g)));
        for (const info of new Set(glyphs.map(g => g.info))) {
            if (info.kind === 'other' || (info.kind === 'wordplain' && glyphs.some(g => g.info === info && HINDI_HINT.test(g.uni)))) found.other.push(info.name);
        }
        // A font is rebuilt only if its text runs straight across (slanted is
        // fine) and, for Lohit, if the table knows nearly all its shapes.
        // Otherwise it's left as the PDF gives it
        const fix = new Set();
        for (const [id, info] of fonts) {
            const own = glyphs.filter(g => g.font.id === id);
            if (!own.length || (info.kind !== 'old' && info.kind !== 'lohit' && info.kind !== 'word')) continue;
            if (own.some(g => Math.abs(g.m[1]) > 0.01 * g.sz || g.m[0] <= 0 || g.m[3] <= 0)) { found.skipped.push(info.name); continue; }
            // Losing text is worse than leaving it broken: if this reading of the
            // page found less of the font's text than PDF.js's own, leave it
            const solid = t => t.replace(/\s+/g, '').length;
            const ownText = items.filter(it => it.font === id).reduce((n, it) => n + solid(it.str), 0)
                - folded(id).reduce((n, g) => n + solid(g.uni), 0);
            // (for a font Word saved, the rebuilt text counts too: Word leaves some
            // letters out of its own, and writes others twice, as in माांगों)
            if (info.kind === 'word' && info.label === undefined) info.label = await wordNames(tables, info.name, own.map(g => g.code));
            const enough = (text, slack = 0) => own.reduce((n, g) => n + solid(text(g)), 0) >= 0.95 * ownText - slack;
            if (!enough(g => g.uni) && !(info.label && enough(g => (info.label(g.code) ?? g.uni).replace(/_reph|\|/g, ''), 3))) { found.skipped.push(info.name); continue; }
            if (info.kind === 'lohit') {
                const shaped = own.map(g => info.label(g.ch)).filter(l => l !== undefined);
                // No shapes at all (the font file isn't in the PDF, or can't be read) must not count as all known
                if (!shaped.length || shaped.filter(l => l !== null).length < 0.9 * shaped.length) { found.skipped.push(info.name); continue; }
            }
            if (info.kind === 'word') {
                const letters = own.filter(g => g.code > 3);
                const named = letters.filter(g => info.label?.(g.code) != null);
                if (!info.label || named.length < 0.8 * letters.length) {
                    // Only worth a word if it holds Hindi (Word also writes digits in a plain Mangal font)
                    if (own.some(g => HINDI_HINT.test(g.uni))) found.other.push(info.name);
                    continue;
                }
                // Word's own text is right for some files: leave those alone
                if (named.every(g => info.label(g.code).replace(/_reph|\|/g, '').normalize('NFC') === g.uni.normalize('NFC'))) {
                    // (but say so if it has glyphs no one can name)
                    if (letters.some(g => info.label(g.code) == null && hindiNumberOnly(g))) found.other.push(info.name);
                    continue;
                }
            }
            fix.add(id);
            if (info.kind === 'old') oldFontSeen = true;
        }
        if (!fix.size) return found.other.length || found.skipped.length ? { found } : null;

        // Lines, top to bottom, each in reading order. Old fonts keep the order
        // the PDF draws them in (Word nudges their marks a little); Lohit goes
        // by position, with marks that take no room just before the next letter
        // PDF.js can also fold glyphs of a font that isn't rebuilt (Word's plain
        // Mangal for digits, which has the same name) into a piece of text in a
        // rebuilt font: that piece is replaced, so those glyphs are kept here,
        // as the PDF gives them. A glyph with a piece of text of its own is not
        // Some PDFs draw digits twice, once in each copy (PDF.js keeps one): a
        // glyph drawn on top of a rebuilt one isn't kept again
        const twice = g => glyphs.some(h => fix.has(h.font.id) && h.uni === g.uni && Math.abs(h.x - g.x) < 0.2 * g.sz && Math.abs(h.y - g.y) < 0.2 * g.sz);
        const strays = new Set([...fix].flatMap(folded).filter(g => !fix.has(g.font.id) && !twice(g)));
        // PDF.js also joins that plain copy's digits, punctuation and spaces into
        // one piece that stretches across rebuilt words ("5.  , : /"): the words
        // would all come after it. Such a piece is put back glyph by glyph
        const rebuiltAt = glyphs.filter(g => fix.has(g.font.id) && g.info.kind === 'word' && g.uni.trim()).map(onPage);
        const spans = new Set(items.filter(it => glyphs.some(g => g.font.id === it.font && g.info.kind === 'wordplain')
            && rebuiltAt.some(pos => covers(it, pos) && covers({ ...it, w: it.w - 2 }, pos))));
        for (const g of glyphs) {
            if (g.info.kind === 'wordplain' && [...spans].some(it => it.font === g.font.id && covers(it, onPage(g))) && !twice(g)) strays.add(g);
        }
        const lines = [];
        for (const g of glyphs.filter(g => fix.has(g.font.id) || strays.has(g)).sort((p, q) => q.y - p.y || p.x - q.x)) {
            const line = lines.find(l => Math.abs(l.y - g.y) < 0.35 * Math.max(l.sz, g.sz));
            if (line) line.g.push(g); else lines.push({ y: g.y, sz: g.sz, g: [g] });
        }
        const out = [];
        for (const line of lines) {
            const runX = new Map();
            for (const g of line.g) if (!runX.has(g.run) || g.x < runX.get(g.run)) runX.set(g.run, g.x);
            // Word's fonts keep the order Word draws them in too. Word sometimes
            // draws each glyph on its own, and a sign that takes no room (a
            // reph, ू) then stays with the glyph drawn before it
            const anchor = new Map();
            let before = null;
            for (const g of [...line.g].sort((p, q) => p.run - q.run || p.k - q.k)) {
                if (g.info.kind !== 'word' || strays.has(g)) continue;
                anchor.set(g, before && before.info === g.info && g.adv < 0.05 * g.sz ? anchor.get(before) : runX.get(g.run));
                before = g;
            }
            const at = g => g.info.kind === 'lohit' ? g.x - (g.adv < 0.05 * g.sz ? 0.15 * g.sz : 0) : anchor.get(g) ?? runX.get(g.run);
            // A glyph's letters in a font Word saved: its name, or Word's text if it has none
            const wordText = g => g.info.label(g.code) ?? g.uni;
            line.g.sort((p, q) => at(p) - at(q) || p.run - q.run || p.k - q.k);
            // Words: split at spaces, wide gaps and changes of font
            const words = [];
            let word = null, end = null;
            for (const g of line.g) {
                const blank = strays.has(g) ? !g.uni.trim() : g.info.kind === 'old' ? g.uni !== '' && !g.uni.trim()
                    : g.info.kind === 'word' ? wordText(g) !== '' && !wordText(g).trim() : g.info.label(g.ch) === undefined;
                const gap = end !== null && g.x - end > 0.22 * g.sz;
                if (blank || gap || !word || word.info !== g.info) { if (word?.g.length) words.push(word); word = { info: g.info, g: [] }; }
                if (!blank) word.g.push(g);
                end = Math.max(end ?? -Infinity, g.x + g.adv);
            }
            if (word?.g.length) words.push(word);
            for (const w of words) {
                let str;
                if (strays.has(w.g[0])) {
                    str = w.g.map(g => g.uni).join('');
                } else if (w.info.kind === 'old' && w.info.aryan) {
                    str = tables.aryan.toUnicode(w.g.map(g => g.uni).join(''));
                    found.old++;
                } else if (w.info.kind === 'old') {
                    str = krutiToUnicode(tables, w.g.map(g => g.uni).join(''));
                    found.old++;
                } else if (w.info.kind === 'word') {
                    str = hindiShapeWord(hindiWordLetters(w.g, g => g.info.label(g.code)), { word: true });
                    found.unknown += (str.match(/\uFFFD/g) || []).length;
                    found.word++;
                } else {
                    // A shape the table doesn't know keeps the PDF's own letter only if
                    // that is a Hindi letter; anything else (often Ethiopic) shows as �
                    str = hindiShapeWord(w.g.map(g => {
                        const l = w.info.label(g.ch);
                        if (l != null) return l;
                        const own = /^[\u0900-\u097F]+$/.test(g.uni) ? g.uni : '\uFFFD';
                        if (own === '\uFFFD') found.unknown++;
                        return own;
                    }));
                    found.lohit++;
                }
                if (!strays.has(w.g[0])) str = hindiTidy(str).replace(/_reph/g, '');
                if (!str.trim()) continue;
                const first = w.g.reduce((p, q) => (q.x < p.x ? q : p));
                const x1 = Math.max(...w.g.map(g => g.x + g.adv));
                const [a, b, c, d, x, y] = lib.Util.transform(view.transform, [first.m[0], 0, 0, first.m[3], first.x, line.y]);
                out.push({ str, x, y, a, b, c, d, w: x1 - first.x, rtl: false, font: first.font.id });
            }
        }
        // PDF.js sometimes folds a glyph of a rebuilt font into a piece of text
        // in another font (Word splits one word across two copies of a font):
        // that piece keeps everything but its Hindi letters, which were rebuilt
        const rebuilt = glyphs.filter(g => fix.has(g.font.id) && g.info.kind === 'word').map(onPage);
        const kept = items.filter(it => !fix.has(it.font) && !spans.has(it)).flatMap(it => {
            if (!rebuilt.length || !/[\u0900-\u097F]/.test(it.str)) return [it];
            if (!rebuilt.some(pos => covers(it, pos))) return [it];
            const str = it.str.replace(/[\u0900-\u097F]/g, '');
            return str.trim() ? [{ ...it, str }] : [];
        });
        return { items: [...kept, ...out], found };
    }
    return { repair };
}
