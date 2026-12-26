Unmodified copies, kept here so the page loads no code from other sites.

- `marked-15.0.12.min.js`: MIT, https://github.com/markedjs/marked
- `turndown-7.2.2.js`: MIT, https://github.com/mixmark-io/turndown
- `turndown-plugin-gfm-1.0.2.js`: MIT, https://github.com/mixmark-io/turndown-plugin-gfm
- `goatcounter.js`: ISC, https://www.goatcounter.com
- `pdfjs-6.5.438/`: Apache-2.0 (licence in the folder), https://github.com/mozilla/pdf.js. The legacy build of `pdfjs-dist` 6.5.438 (`pdf.min.mjs` and `pdf.worker.min.mjs`). Loaded only when someone drops a PDF, and run on the page, not in a worker.
- `indic-pdf-repair-<version>/`: MIT, with two tables under the SIL Open Font License 1.1 (licences in the folder), https://github.com/coder-kuttappan/indic-pdf-repair. Rebuilds broken Hindi and Malayalam text. Loaded only when someone drops a PDF, and its tables only when that PDF has Hindi or Malayalam worth a closer look. `SOURCE` names the commit. Update it with `node tools/indic-pdf-repair/update.mjs PATH_TO_CHECKOUT`; don't edit it here.
