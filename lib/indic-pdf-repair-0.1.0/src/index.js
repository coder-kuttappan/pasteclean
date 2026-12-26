// Repairs broken Hindi and Malayalam text in PDFs opened with PDF.js.
// See README.md for how to use it and which fonts it covers.
import { pdfFontStreams } from './fonts.js';
import { hindiReader } from './hindi.js';
import { malayalamReader } from './malayalam.js';

const plainBytes = bytes => new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);

// One repair per file: it remembers each font from page to page, so use the
// same one for every page. `bytes` is the PDF file. Call this before giving
// the bytes to PDF.js, which takes them away: the fonts inside are read here.
// The document must be opened with `fontExtraProperties: true`.
export function openRepair(pdfjs, bytes) {
    if (typeof pdfjs?.Util?.transform !== 'function' || !pdfjs.OPS) throw new TypeError('openRepair needs the PDF.js module as its first argument');
    if (!(bytes instanceof Uint8Array)) throw new TypeError('openRepair needs the PDF file as a Uint8Array');
    if (!bytes.length) throw new Error('openRepair was given no bytes. PDF.js empties the array it is given, so call openRepair before getDocument');
    // (a Node Buffer's own slice() would share its memory, not copy it)
    const hindi = hindiReader(pdfFontStreams(plainBytes(bytes)));
    const malayalam = malayalamReader();
    return {
        // `items`: the page's text if you already have it from pageItems(), for
        // instance to clean it up first
        async page(page, { items } = {}) {
            const view = page.getViewport({ scale: 1 });
            const original = items ?? await pageItems(pdfjs, page);
            const hindiFix = await hindi.repair(pdfjs, page, view, original);
            const malayalamFix = await malayalam.repair(pdfjs, page, view, hindiFix?.items || original);
            const h = hindiFix?.found ?? null, m = malayalamFix?.found ?? null;
            return {
                items: malayalamFix?.items || hindiFix?.items || original,
                original,
                found: {
                    rebuilt: [...(hindiFix?.items ? ['Hindi'] : []), ...(malayalamFix?.items ? ['Malayalam'] : [])],
                    left: [...new Set([...(h?.other ?? []), ...(h?.skipped ?? []), ...(m?.skipped ?? [])])],
                    // Languages whose tables didn't load, so nothing was repaired
                    unloaded: [...(h?.unloaded ? ['Hindi'] : []), ...(m?.unloaded ? ['Malayalam'] : [])],
                    hindi: h,
                    malayalam: m,
                },
            };
        },
    };
}

// Every piece of text on a page, with its place (top-left origin, in points):
// { str, x, y, a, b, c, d, w, rtl, font }. a to d are the text's scale and
// slant, w its width and font PDF.js's name for its font
export async function pageItems(pdfjs, page) {
    const view = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    return items.filter(it => it.str?.trim()).map(it => {
        const [a, b, c, d, x, y] = pdfjs.Util.transform(view.transform, it.transform);
        return { str: it.str, x, y, a, b, c, d, w: it.width, rtl: it.dir === 'rtl', font: it.fontName };
    });
}

// Items as plain text, a line at a time from the top. Simple on purpose: it
// doesn't know about columns or tables, so side-by-side columns are read
// straight across
export function itemsToText(items) {
    const lines = [];
    const placed = items.map(it => {
        // Along and across the way the text runs, so turned text reads too
        const len = Math.hypot(it.a, it.b) || 1, ux = it.a / len, uy = it.b / len;
        return { it, turn: Math.round(Math.atan2(uy, ux) / (Math.PI / 2)) & 3, along: it.x * ux + it.y * uy, down: it.y * ux - it.x * uy, size: Math.hypot(it.c, it.d) || len };
    }).sort((p, q) => p.turn - q.turn || p.down - q.down || p.along - q.along);
    for (const p of placed) {
        const line = lines.findLast(l => l.turn === p.turn && Math.abs(l.down - p.down) < 0.4 * Math.min(l.size, p.size));
        if (line) line.parts.push(p); else lines.push({ turn: p.turn, down: p.down, size: p.size, parts: [p] });
    }
    return lines.map(({ parts }) => {
        // A line mostly in a right-to-left script is read from the right
        const letters = rtl => parts.reduce((n, p) => n + (!!p.it.rtl === rtl ? p.it.str.trim().length : 0), 0);
        const back = letters(true) > letters(false);
        const start = p => back ? -(p.along + p.it.w) : p.along;
        parts.sort((p, q) => start(p) - start(q));
        let text = '', end = null;
        for (const p of parts) {
            const { it, size } = p, along = start(p);
            if (end !== null && along - end > 0.12 * size && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' ';
            text += it.str;
            end = Math.max(end ?? -Infinity, along + it.w);
        }
        return text.trim();
    }).filter(Boolean).join('\n');
}

// Opens a PDF and returns [{ number, text, found }], one per page. Works in
// Node and in the browser. The bytes are left as they were
export async function repairText(pdfjs, bytes) {
    const repair = openRepair(pdfjs, bytes);
    const task = pdfjs.getDocument({ data: plainBytes(bytes).slice(), fontExtraProperties: true, isEvalSupported: false, disableFontFace: true, verbosity: 0 });
    try {
        const doc = await task.promise;
        const pages = [];
        for (let number = 1; number <= doc.numPages; number++) {
            const page = await doc.getPage(number);
            const { items, found } = await repair.page(page);
            pages.push({ number, text: itemsToText(items), found });
            page.cleanup();
        }
        return pages;
    } finally {
        await task.destroy();
    }
}
