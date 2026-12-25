// The letters each glyph of a Meera font stands for, from the font's own
// character map and substitution (GSUB) rules, and the shape key of each
// glyph exactly as hindiFontShapes() in index.html makes it. Used by
// make-meera-table.mjs and learn-meera.mjs.
import fs from 'node:fs';
import * as opentypeModule from 'opentype.js';
const opentype = opentypeModule.parse ? opentypeModule : opentypeModule.default;

// The shape code is taken from index.html itself, with the glyph points and
// advances let out too (learn-meera.mjs draws glyphs from them)
const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('function hindiShapeHash'), html.indexOf('// Every glyph a page draws'))
    .replace('return { keyOf, keyOfGlyph, cmap, numGlyphs };', 'return { keyOf, keyOfGlyph, cmap, numGlyphs, points, advance };');
export const { hindiFontShapes } = new Function(code + 'return { hindiFontShapes };')();

const MAL = cp => cp >= 0xD00 && cp < 0xD80;
// Signs written after (or below) the consonant they attach to, though the
// font's rules name them consonant + virama
const SIGN_FEATURES = new Set(['pstf', 'blwf', 'pref']);

// Map of glyph -> { text, tag } for a font file's bytes
export function meeraLabels(bytes) {
    const f = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const label = new Map();
    const covered = cov => cov.format === 1 ? cov.glyphs : cov.ranges.flatMap(r => Array.from({ length: r.end - r.start + 1 }, (_, i) => r.start + i));
    // 1. The character map, Malayalam first
    const cps = Object.keys(f.tables.cmap.glyphIndexMap).map(Number)
        .filter(cp => cp >= 0x20 && cp !== 0x25CC && !(cp >= 0x200B && cp <= 0x200D))
        .sort((a, b) => MAL(b) - MAL(a) || a - b);
    for (const cp of cps) {
        const g = f.tables.cmap.glyphIndexMap[cp];
        if (!label.has(g)) label.set(g, { text: String.fromCodePoint(cp), tag: 'cmap' });
    }
    // 2. The feature each rule belongs to (rules called from a chain take its feature)
    const gsub = f.tables.gsub || { features: [], lookups: [] };
    const tagOf = new Map();
    gsub.features.forEach(ft => ft.feature.lookupListIndexes.forEach(i => { if (!tagOf.has(i)) tagOf.set(i, ft.tag); }));
    for (let grew = true; grew;) {
        grew = false;
        gsub.lookups.forEach((l, i) => {
            if (l.lookupType !== 5 && l.lookupType !== 6) return;
            for (const st of l.subtables) for (const r of st.lookupRecords || []) {
                if (tagOf.has(i) && !tagOf.has(r.lookupListIndex)) { tagOf.set(r.lookupListIndex, tagOf.get(i)); grew = true; }
            }
        });
    }
    // 3. Follow the substitutions until nothing new gets a name
    const name = (g, text, tag) => { if (label.has(g) || !text) return false; label.set(g, { text, tag }); return true; };
    for (let pass = 0, changed = true; changed && pass < 20; pass++) {
        changed = false;
        gsub.lookups.forEach((l, i) => {
            const tag = tagOf.get(i);
            for (const st of l.subtables) {
                if (l.lookupType === 1) {
                    covered(st.coverage).forEach((g, k) => {
                        const to = st.substFormat === 1 ? (g + st.deltaGlyphId) & 0xffff : st.substitute[k];
                        if (label.has(g)) changed = name(to, label.get(g).text, tag) || changed;
                    });
                } else if (l.lookupType === 4) {
                    covered(st.coverage).forEach((g, k) => {
                        for (const lig of st.ligatureSets[k] || []) {
                            const parts = [g, ...lig.components].map(c => label.get(c)?.text);
                            if (parts.some(p => p == null)) continue;
                            let text = parts.join('');
                            // ya, va and la signs, and the ra drawn before its consonant
                            if (SIGN_FEATURES.has(tag) && /^[\u0D15-\u0D3A]\u0D4D$/.test(text)) text = '\u0D4D' + text[0];
                            changed = name(lig.ligGlyph, text, tag) || changed;
                        }
                    });
                }
            }
        });
    }
    return { label, glyphName: g => f.glyphs.get(g).name };
}
