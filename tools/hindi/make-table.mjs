// Builds lib/hindi-lohit-shapes.js: for every glyph in the Lohit fonts, the
// key of its outline and the letters it stands for. The letters come from the
// font's own character map and substitution (GSUB) rules. Shapes the fonts
// don't have (court PDFs often use an older Lohit) come from lohit-seed.json,
// labelled by hand from real PDFs.
//
// Usage, from the repository folder:
//   npm install --no-save opentype.js@2
//   node tools/hindi/make-table.mjs Lohit-Devanagari.ttf Lohit-Marathi.ttf
// The fonts are OFL-licensed: https://pagure.io/lohit (Debian and Ubuntu ship
// them as fonts-lohit-deva and fonts-lohit-deva-marathi).
import fs from 'node:fs';
import * as opentypeModule from 'opentype.js';
const opentype = opentypeModule.parse ? opentypeModule : opentypeModule.default;

// The shape keys must be made exactly as the page makes them, so the code is
// taken from index.html itself
const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('function hindiShapeHash'), html.indexOf('// Every glyph a page draws'));
const { hindiFontShapes } = new Function(code + 'return { hindiFontShapes };')();

const fonts = process.argv.slice(2);
if (!fonts.length) { console.error('Give the Lohit .ttf files to read'); process.exit(1); }
const table = {}, conflicts = [];
const covered = cov => cov.format === 1 ? cov.glyphs : cov.ranges.flatMap(r => Array.from({ length: r.end - r.start + 1 }, (_, i) => r.start + i));

for (const path of fonts) {
    const bytes = new Uint8Array(fs.readFileSync(path));
    const f = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const shapes = hindiFontShapes(bytes);
    const label = new Map();
    // 1. Letters straight from the character map, Hindi first
    const cps = Object.keys(f.tables.cmap.glyphIndexMap).map(Number)
        .filter(cp => cp >= 0x20 && cp !== 0x25CC && !(cp >= 0x200B && cp <= 0x200D) && (cp < 0x2E00 || (cp >= 0xA8E0 && cp <= 0xA8FF)))
        .sort((a, b) => (b >= 0x900 && b < 0x980) - (a >= 0x900 && a < 0x980) || a - b);
    for (const cp of cps) {
        const g = f.tables.cmap.glyphIndexMap[cp];
        if (!label.has(g)) label.set(g, String.fromCodePoint(cp));
    }
    // 2. The feature each rule belongs to (rules called from a chain take its feature)
    const gsub = f.tables.gsub;
    const tagOf = new Map();
    gsub.features.forEach(ft => ft.feature.lookupListIndexes.forEach(i => tagOf.set(i, ft.tag)));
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
    const name = (g, text) => { if (label.has(g) || !text) return false; label.set(g, text); return true; };
    for (let pass = 0, changed = true; changed && pass < 20; pass++) {
        changed = false;
        gsub.lookups.forEach((l, i) => {
            const tag = tagOf.get(i);
            for (const st of l.subtables) {
                if (l.lookupType === 1) {
                    covered(st.coverage).forEach((g, k) => {
                        const to = st.substFormat === 1 ? (g + st.deltaGlyphId) & 0xffff : st.substitute[k];
                        if (label.has(g)) changed = name(to, label.get(g)) || changed;
                    });
                } else if (l.lookupType === 4) {
                    covered(st.coverage).forEach((g, k) => {
                        for (const lig of st.ligatureSets[k] || []) {
                            const parts = [g, ...lig.components].map(c => label.get(c));
                            if (parts.some(p => p == null)) continue;
                            let text;
                            if (tag === 'rphf') text = 'र्_reph'; // the reph, drawn on top of the next syllable
                            // Lohit writes the below-base ra as ra + virama too
                            else if (tag === 'blwf' && parts.join('') === 'र्') text = '्र';
                            else text = parts.some(p => p.includes('_reph') || p.includes('|')) ? parts.join('|') : parts.join('');
                            changed = name(lig.ligGlyph, text) || changed;
                        }
                    });
                }
            }
        });
    }
    let named = 0;
    for (let g = 1; g < shapes.numGlyphs; g++) {
        const key = shapes.keyOfGlyph(g), text = label.get(g);
        if (!key || text == null) continue;
        named++;
        if (key in table && table[key] !== text) conflicts.push(`${table[key]} / ${text} (${f.glyphs.get(g).name})`);
        else table[key] = text;
    }
    console.log(path.split('/').pop(), `${shapes.numGlyphs} glyphs, ${named} named`);
}
const seed = JSON.parse(fs.readFileSync(new URL('lohit-seed.json', import.meta.url), 'utf8'));
let added = 0, differ = 0;
for (const [key, text] of Object.entries(seed)) {
    if (!(key in table)) { table[key] = text; added++; } else if (table[key] !== text) differ++;
}
console.log(`${Object.keys(table).length} shapes; ${added} from the seed; ${differ} seed labels differ from the fonts (the fonts win)`);
if (conflicts.length) console.log('Same shape, two names (first kept):\n  ' + conflicts.join('\n  '));

const sorted = Object.keys(table).sort().map(k => `${JSON.stringify(k)}:${JSON.stringify(table[k])}`);
fs.writeFileSync(new URL('../../lib/hindi-lohit-shapes.js', import.meta.url),
    '// Made by tools/hindi/make-table.mjs from the Lohit fonts (SIL Open Font License 1.1) and tools/hindi/lohit-seed.json.\n'
    + '// Key: a hash of a glyph outline, as hindiFontShapes() in index.html makes it. Value: the letters it stands for.\n'
    + 'export default {\n' + sorted.join(',\n') + '\n};\n');
