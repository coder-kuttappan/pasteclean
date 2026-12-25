// Builds lib/malayalam-meera-shapes.js: for every Meera glyph shape, the key
// of its outline and the letters it stands for.
//
// 1. Meera's own font files (SIL Open Font License 1.1, from Swathanthra
//    Malayalam Computing): letters from each glyph's character map entry and
//    substitution rules. LibreOffice notices from 2016 to 2026 use builds that
//    are in SMC's repository.
// 2. tools/malayalam/meera-learned.json: shapes of a later Meera build (2017,
//    in notices from 2025) that isn't in the repository, matched to the
//    nearest shape in the files above by learn-meera.mjs.
// 3. tools/malayalam/meera-seed.json: the rest of that build's shapes, read by
//    eye from learn-meera.mjs's picture sheet.
// Where two name a shape, the earlier one wins.
//
// Usage, from the repository folder:
//   npm install --no-save opentype.js@2
//   node tools/malayalam/make-meera-table.mjs FONT.ttf [FONT.ttf...]
// README.md has the exact commands, and MEERA.md lists the font builds used.
import fs from 'node:fs';
import { meeraLabels, hindiFontShapes } from './meera-labels.mjs';

const files = process.argv.slice(2);
if (!files.length) { console.error('Give the Meera .ttf files to read'); process.exit(1); }
const table = {}, conflicts = [];
for (const path of files) {
    const bytes = new Uint8Array(fs.readFileSync(path));
    const shapes = hindiFontShapes(bytes);
    const { label, glyphName } = meeraLabels(bytes);
    let named = 0;
    for (let g = 1; g < shapes.numGlyphs; g++) {
        const key = shapes.keyOfGlyph(g), l = label.get(g);
        if (!key || !l) continue;
        named++;
        if (key in table && table[key] !== l.text) conflicts.push(`${table[key]} / ${l.text} (${glyphName(g)})`);
        else table[key] = l.text;
    }
    console.log(path.split('/').pop(), `${shapes.numGlyphs} glyphs, ${named} named`);
}
for (const extra of ['meera-learned.json', 'meera-seed.json']) {
    const add = JSON.parse(fs.readFileSync(new URL(extra, import.meta.url), 'utf8'));
    let added = 0;
    for (const [key, text] of Object.entries(add)) if (!(key in table)) { table[key] = text; added++; }
    console.log(`${extra}: ${added} shapes added`);
}
console.log(`${Object.keys(table).length} shapes`);
if (conflicts.length) console.log(`${conflicts.length} shapes have two names (first kept), for example:\n  ` + conflicts.slice(0, 10).join('\n  '));
const sorted = Object.keys(table).sort().map(k => `${JSON.stringify(k)}:${JSON.stringify(table[k])}`);
fs.writeFileSync(new URL('../../lib/malayalam-meera-shapes.js', import.meta.url),
    '// Made by tools/malayalam/make-meera-table.mjs from the Meera fonts (SIL Open Font License 1.1) and the shapes in tools/malayalam/meera-learned.json and meera-seed.json.\n'
    + '// Key: a hash of a glyph outline, as hindiFontShapes() in index.html makes it. Value: the letters it stands for.\n'
    + 'export default {\n' + sorted.join(',\n') + '\n};\n');
