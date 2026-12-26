# indic-pdf-repair

Many Hindi and Malayalam PDFs look right on screen but copy out as garbage. This library rebuilds the text. It works in the browser and in Node, on PDFs opened with [PDF.js](https://github.com/mozilla/pdf.js).

| What you see in the PDF | What copying gives you | After the repair |
|---|---|---|
| न्यायालय में सुनवाई होगी (Kruti Dev) | `U;k;ky; esa lquokbZ gksxh` | न्यायालय में सुनवाई होगी |
| सरकार द्वारा प्रस्तुत (Aryan2) | `ºÉ®BÉEÉ® uÉ®É \|ÉºiÉÖiÉ` | सरकार द्वारा प्रस्तुत |
| തിരുവനന്തപുരം (ML-Revathi) | `Xn-cp-h\¥]p-cw-` | തിരുവനന്തപുരം |

It reads the text already in the PDF. It is not OCR, so it can't help with scans. It sends nothing anywhere.

You can try it at [PasteClean](https://pasteclean.coderkuttappan.com): choose PDF and open a file.

## Install

```sh
npm install indic-pdf-repair pdfjs-dist
```

## In Node

```js
import { readFile } from 'node:fs/promises';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { repairText } from 'indic-pdf-repair';

const pages = await repairText(pdfjs, new Uint8Array(await readFile('order.pdf')));
for (const page of pages) {
    console.log(page.number, page.text);
    console.log(page.found.rebuilt, page.found.left);
}
```

`text` is read a line at a time from the top of the page. It doesn't know about columns or tables. For those, use the positions that `openRepair` gives you.

## In the browser

```js
import * as pdfjs from 'pdfjs-dist';
import { openRepair, itemsToText } from 'indic-pdf-repair';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).href;

async function readPdf(file) {
    const data = new Uint8Array(await file.arrayBuffer());
    const repair = openRepair(pdfjs, data); // before getDocument, which empties `data`
    const task = pdfjs.getDocument({ data, fontExtraProperties: true });
    try {
        const doc = await task.promise;
        const pages = [];
        for (let n = 1; n <= doc.numPages; n++) {
            const { items, found } = await repair.page(await doc.getPage(n));
            pages.push({ text: itemsToText(items), found });
        }
        return pages;
    } finally {
        await task.destroy();
    }
}
```

Two things matter here:

- **Call `openRepair` before `getDocument`.** PDF.js takes the bytes away, and the repair needs to read the fonts in them first.
- **Pass `fontExtraProperties: true`.** Without it PDF.js drops the font details the repair works from, and `page()` throws an error on a page that needs repair.

## API

**`openRepair(pdfjs, bytes)`** returns a repair for one file. Use the same one for all its pages, because it remembers fonts.

**`repair.page(page)`** takes a PDF.js page and resolves to:

- `items`: the page's text with the broken parts rebuilt. Each item is `{ str, x, y, a, b, c, d, w, rtl, font }`: the text, its place in points from the top left, its scale and slant, its width, and PDF.js's name for its font. **Items are not in reading order**: rebuilt words come after the rest. Sort them by position, or use `itemsToText`.
- `original`: the same list exactly as the PDF gave it.
- `found.rebuilt`: `['Hindi']`, `['Malayalam']`, both, or empty.
- `found.left`: fonts it recognised as a problem and could not rebuild, such as `['Kokila']`. Their text is unchanged.
- `found.unloaded`: `['Hindi']`, `['Malayalam']` or both if their tables couldn't be loaded, for instance offline. That language was not repaired.
- `found.hindi` and `found.malayalam`: counts of what was rebuilt, or `null`. `unknown` counts letters it couldn't work out, which show as `�`.

**`pageItems(pdfjs, page)`** gives a page's items without repairing them. To clean them up first, change them and pass them in: `repair.page(page, { items })`.

**`itemsToText(items)`** joins items into plain text, a line at a time.

**`repairText(pdfjs, bytes)`** opens the PDF, repairs every page and returns `[{ number, text, found }]`. It has no password option: for a locked PDF, open it yourself and use `openRepair`.

## What it covers

| Language | Fonts | How the text is rebuilt |
|---|---|---|
| Hindi | Kruti Dev, DevLys, and fonts typed the same way under other names (known by whether they make common Hindi words) | From the keystrokes the PDF stores |
| Hindi | Aryan2 (Government of India budget papers) | From the letter pieces the PDF stores |
| Hindi | Lohit with a broken text map | From the shape of each letter |
| Hindi, Marathi | Mangal, Arial Unicode MS and Sakal, saved by Microsoft Word | From the font's own tables inside the PDF, or for Mangal from a table of glyph numbers |
| Malayalam | Meera, saved by LibreOffice | From the shape of each letter |
| Malayalam | ML-TT fonts (ML-Revathi, ML-Indulekha and others) | From the keystrokes the PDF stores |

**Not covered:** Kokila, Walkman-Chanakya, Mangal printed through Acrobat Distiller or CorelDRAW, Rachana, FML-TT, ML-KV, MANDARAM, AnjaliOldLipi, text drawn sideways, Mangal and Sakal from Word in encrypted PDFs (even ones that open without a password), and every other language. Text in fonts it can't rebuild is left as the PDF gave it.

Old fonts such as Kruti Dev store plain Latin letters, so a page with only a few words of them may not be recognised.

**A few letters can still be wrong.** Check names, dates and numbers against the PDF. The notes below give measured results and known gaps for each font.

Tested with PDF.js 6.5.438 in Node and Chrome. Firefox and Safari haven't been tried. On pages that set their own unit size (`UserUnit`), `w` is not scaled, so `itemsToText` can add spaces.

## Where the tables come from

| File in `src` | Source | Licence |
|---|---|---|
| `vendor/legacy-fonts-to-unicode-1.0.0/krutidev.js` | [legacy-fonts-to-unicode](https://github.com/osamamumtaz01/legacy-fonts-to-unicode), unmodified | MIT, with its `LICENSE` and `NOTICE` |
| `tables/hindi-lohit-shapes.js` | Hashes of the letter shapes in the [Lohit](https://pagure.io/lohit) fonts, plus shapes labelled by hand ([notes](tools/hindi/README.md)) | [OFL 1.1](licenses/Lohit-OFL.txt) |
| `tables/malayalam-meera-shapes.js` | Hashes of the letter shapes in the [Meera](https://gitlab.com/smc/fonts/meera) fonts, plus shapes learned from public PDFs ([notes](tools/malayalam/MEERA.md)) | [OFL 1.1](licenses/Meera-LICENSE.txt) |
| `tables/hindi-aryan2.js` | Read from public budget PDFs ([notes](tools/hindi/ARYAN2.md)) | MIT |
| `tables/malayalam-mltt.js` | Read from public PSC bulletins ([notes](tools/malayalam/ML-TT.md)) | MIT |
| `tables/hindi-words.js` | 1,800 common Hindi words, counted in public government PDFs | MIT |
| `tables/hindi-mangal.js` | Code that reads the tables Word embeds in the PDF | MIT |
| `tables/hindi-mangal-glyphs.js` | Mangal glyph numbers and their letters, learned from 30 public PDFs ([notes](tools/hindi/MANGAL.md)). No letter shapes or font data | MIT |

None of them holds a font or a letter outline. They load only when a PDF needs them.

### Removing the Mangal table

Mangal is Microsoft's font. If the table of its glyph numbers ever has to go:

1. Replace everything in `src/tables/hindi-mangal-glyphs.js` with `export default { glyphs: {} };`. Nothing else needs to change. (Deleting the file also works in Node and in browsers, but bundlers such as webpack stop when a file is missing.)
2. Release a new version and deprecate the old ones on npm.

Mangal is then rebuilt only where the PDF carries the font's own tables. Where it doesn't, the text is left as it was, or a few letters stay as Word wrote them. The tests check that everything else works both ways.

## Working on it

```sh
npm install
npm test
```

The tests make their own PDFs from invented text. They need Google Chrome. The scripts that build the tables are in `tools`.

## Licence

[MIT](LICENSE), except the two shape tables, which are under the SIL Open Font License 1.1.
