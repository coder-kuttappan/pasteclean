Unmodified copies, kept here so the page loads no code from other sites.

- `marked-15.0.12.min.js`: MIT, https://github.com/markedjs/marked
- `turndown-7.2.2.js`: MIT, https://github.com/mixmark-io/turndown
- `turndown-plugin-gfm-1.0.2.js`: MIT, https://github.com/mixmark-io/turndown-plugin-gfm
- `goatcounter.js`: ISC, https://www.goatcounter.com
- `pdfjs-6.5.438/`: Apache-2.0 (licence in the folder), https://github.com/mozilla/pdf.js. The legacy build of `pdfjs-dist` 6.5.438 (`pdf.min.mjs` and `pdf.worker.min.mjs`). Loaded only when someone drops a PDF, and run on the page, not in a worker.
- `legacy-fonts-to-unicode-1.0.0/krutidev.js`: MIT (licence and notice in the folder), https://github.com/osamamumtaz01/legacy-fonts-to-unicode. Loaded only when a dropped PDF has Hindi text worth a closer look.

Made here, not copied:

- `hindi-lohit-shapes.js`: the shapes of the Lohit fonts' letters, made by `tools/hindi/make-table.mjs` from the Lohit fonts (SIL Open Font License 1.1, https://pagure.io/lohit). Loaded with `krutidev.js`.
- `hindi-aryan2.js`: turns the Aryan2 font's Latin-1 characters into Unicode Hindi, MIT. The table was read from public budget PDFs (see `tools/hindi/ARYAN2.md`). Loaded with `krutidev.js`.
