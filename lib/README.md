Unmodified copies, kept here so the page loads no code from other sites.

- `marked-15.0.12.min.js`: MIT, https://github.com/markedjs/marked
- `turndown-7.2.2.js`: MIT, https://github.com/mixmark-io/turndown
- `turndown-plugin-gfm-1.0.2.js`: MIT, https://github.com/mixmark-io/turndown-plugin-gfm
- `goatcounter.js`: ISC, https://www.goatcounter.com
- `pdfjs-6.5.438/`: Apache-2.0 (licence in the folder), https://github.com/mozilla/pdf.js. The legacy build of `pdfjs-dist` 6.5.438 (`pdf.min.mjs` and `pdf.worker.min.mjs`). Loaded only when someone drops a PDF, and run on the page, not in a worker.
- `legacy-fonts-to-unicode-1.0.0/krutidev.js`: MIT (licence and notice in the folder), https://github.com/osamamumtaz01/legacy-fonts-to-unicode. Loaded only when a dropped PDF has Hindi text worth a closer look.

Made here, not copied:

- `hindi-lohit-shapes.js`: the shapes of the Lohit fonts' letters, made by `tools/hindi/make-table.mjs` from the Lohit fonts (SIL Open Font License 1.1, https://pagure.io/lohit). Loaded with `krutidev.js`.
- `malayalam-meera-shapes.js`: the shapes of the Meera font's letters, made by `tools/malayalam/make-meera-table.mjs` from the Meera fonts (SIL Open Font License 1.1, https://gitlab.com/smc/fonts/meera) and shapes learned from public PDFs (see `tools/malayalam/MEERA.md`). Loaded only when a dropped PDF has Malayalam text worth a closer look.
- `malayalam-mltt.js`: turns the codes of the old ML-TT Malayalam fonts into Unicode; the table was read from public PDFs (see `tools/malayalam/ML-TT.md`), no font data. Loaded with `malayalam-meera-shapes.js`.
