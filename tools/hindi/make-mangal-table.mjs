// Rebuilds lib/hindi-mangal-glyphs.js, the table of Mangal glyph numbers and
// the letters they stand for, from public PDFs that Microsoft Word made.
//
//   node tools/hindi/make-mangal-table.mjs tools/hindi/mangal-sources.tsv PDF_FOLDER [--leave-out id,id] [--out file]
//
// mangal-sources.tsv lists the PDFs: an id, the address, the date it was
// fetched. Each must be in PDF_FOLDER as <id>.pdf (fetch them with curl -o).
// Only each PDF's embedded character map and joining rules are read, the same
// way PasteClean reads them from a dropped file (lib/hindi-mangal.js). A glyph
// goes in the table only if every PDF that names it names it the same way.
// See tools/hindi/MANGAL.md.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { readFont } from '../../lib/hindi-mangal.js';

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i === -1 ? null : args.splice(i, 2)[1]; };
const leaveOut = new Set((opt('--leave-out') || '').split(',').filter(Boolean));
const outFile = opt('--out') || new URL('../../lib/hindi-mangal-glyphs.js', import.meta.url).pathname;
const [list, folder] = args;
if (!list || !folder) { console.error('usage: make-mangal-table.mjs SOURCES.tsv PDF_FOLDER [--leave-out id,id] [--out file]'); process.exit(1); }

// The embedded TrueType fonts in a PDF: streams whose dictionary has /Length1
// (the same search as pdfFontStreams in index.html)
function fontStreams(bytes) {
    const out = [];
    const text = bytes.toString('latin1');
    for (let at = 0, k; (k = text.indexOf('/Length1', at)) !== -1;) {
        at = k + 8;
        const open = text.lastIndexOf('<<', k), kw = text.indexOf('stream', k);
        if (open === -1 || kw === -1 || kw - k > 2000) continue;
        const dict = text.slice(open, kw);
        let start = kw + 6;
        if (text[start] === '\r') start++;
        if (text[start] === '\n') start++;
        const end = text.indexOf('endstream', start);
        if (end === -1) break;
        const data = bytes.subarray(start, end);
        try { out.push(/\/FlateDecode/.test(dict) ? zlib.inflateSync(data, { finishFlush: zlib.constants.Z_SYNC_FLUSH }) : data); } catch { /* not a stream we can read */ }
        at = end;
    }
    return out;
}

const votes = new Map(); // glyph -> Map(letters -> number of PDFs)
const used = [];
for (const line of fs.readFileSync(list, 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [id, url] = line.split('\t');
    if (leaveOut.has(id)) continue;
    const file = path.join(folder, id + '.pdf');
    if (!fs.existsSync(file)) { console.error('missing', file, url); process.exit(1); }
    const named = new Map();
    let fonts = 0;
    for (const data of fontStreams(fs.readFileSync(file))) {
        let font;
        try { font = readFont(new Uint8Array(data)); } catch { continue; }
        if (!font || !/^mangal$/i.test(font.family)) continue;
        fonts++;
        for (const [g, l] of font.labels) if (!named.has(g)) named.set(g, l);
    }
    for (const [g, l] of named) {
        if (!votes.has(g)) votes.set(g, new Map());
        votes.get(g).set(l, (votes.get(g).get(l) || 0) + 1);
    }
    used.push(id);
    console.error(id, 'Mangal fonts', fonts, 'glyphs named', named.size);
}
const glyphs = {};
let dropped = 0;
for (const g of [...votes.keys()].sort((a, b) => a - b)) {
    const v = votes.get(g);
    if (v.size === 1) glyphs[g] = [...v.keys()][0];
    else dropped++;
}
const body = `// Mangal glyph numbers and the letters each stands for, learned from the
// character maps and joining rules embedded in ${used.length} public PDFs made by
// Microsoft Word. Made by tools/hindi/make-mangal-table.mjs; see
// tools/hindi/MANGAL.md for how and from which files. No letter shapes or
// other font data are kept here. A reph is written "र्_reph" and pieces that
// get reordered are kept apart with "|".
export default {
    glyphs: {
${Object.entries(glyphs).map(([g, l]) => `        ${g}: ${JSON.stringify(l)},`).join('\n')}
    },
};
`;
fs.writeFileSync(outFile, body);
console.error(`${Object.keys(glyphs).length} glyphs from ${used.length} PDFs (${dropped} left out: the PDFs disagree)`);
