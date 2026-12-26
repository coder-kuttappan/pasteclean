# Which language should the PDF repair take on next?

A survey of public Indian-language PDFs from official sites, December 2026. Every file is listed in [`tools/survey/sources.tsv`](../tools/survey/sources.tsv) with its link, publisher, the program that made it, its fonts, what the copied text looks like, why it breaks, and whether the current reader helps.

## Recommendation

**Add Tamil next. Alongside it, take Marathi as a small extension of the Hindi repair.**

- **Tamil: every file is broken and nothing repairs it.** All 17 Tamil files are unusable as text. 12 have text whose character map is broken, and 5 draw Tamil as strips of images. The 12 text files share one cause: TAU-Marutham (the Tamil Nadu government's Unicode font) and Latha, saved by Word, with text maps that hold Latin-1 characters and the wrong letters. Their copied text matches 0 to 23% of the words OCR reads on the page picture. The embedded TAU-Marutham is the **whole font** (423 glyphs, with its `cmap` and `GSUB` tables), not a subset. So each PDF carries what's needed to rebuild its own glyph map, which is the first step of the Mangal method. No table learned from other files is needed, so the licence question that came up for Mangal doesn't come up here. The Hindi code doesn't run on these pages because they hold no Devanagari, so Tamil needs its own module. That module needs Tamil's rules: vowel signs drawn before the letter (ெ ே ை) and two-part vowels (ொ ோ ௌ).
- **Marathi: most of it is a few small steps from working.** 30 of 31 Marathi files are broken, but they break in Hindi's ways. The 7 CAG reports made in Word with Mangal **already repair**: OCR word match goes from 40-73% to 95-98%. The 8 Maharashtra government resolutions (GRs) are Word files in the Sakal font, which has the same broken text map as Mangal. In a temporary copy of the reader with `sakal` added to `HINDI_WORD_FONT` (one word, not committed), they went from 16-62% to 54-95%, mostly 85-95%. Part of the remaining gap is OCR reading Devanagari digits where the text has ASCII digits, so the real figure is better. The other 15 Marathi files are Mangal printed through CorelDRAW or PostScript (see below), which breaks Hindi the same way.
- **Mangal printed through CorelDRAW or PostScript is the largest remaining kind of Devanagari damage.** It accounts for 15 Marathi and 4 Hindi files, all CAG reports. These are simple fonts whose text has ASCII and symbols inside words (संबंXधत, कजL for कर्ज). It's worth a step of its own once Tamil is done.

### What the evidence can't show

- **Kannada, Bengali, Telugu and Gujarati have no files.** From this environment, the state sites (www.tn.gov.in, www.tnpsc.gov.in, wbpsc.gov.in, gpsc.gujarat.gov.in, psc.ap.gov.in) reset every connection, and kpsc.kar.nic.in doesn't resolve. CAG's listing (1,380 report links scanned) holds no reports in these four languages. The earlier survey (24 Dec) found Kannada Nudi in Karnataka exam papers (about a day's work with an MIT/Apache table) and Bengali Bijoy, which free tools already fix. Neither was re-measured.
- **Tamil comes from one publisher.** All 17 Tamil files are CAG reports (Accountants General of Tamil Nadu and Puducherry). Their makers vary (Word, Microsoft Print to PDF, iLovePDF, 3-Heights), but other Tamil publishers may use other fonts.
- **Marathi comes from two publishers.** 23 CAG files (AG Maharashtra) and 8 GRs from five departments, taken from the GR site's front page. The GR site's search needs a CAPTCHA, so no more were taken.
- **OCR is a rough judge.** Word match was measured against tesseract (fast models, 200 dpi) on 2 pages per file. Correct Marathi text scores 86-98% this way, and broken text scores below 50%, so the gap is clear. Exact percentages shouldn't be over-read.

## Summary by language

"Words matched" is the share of words that OCR reads on the page picture that also appear in the copied text: two pages per file, a range across files.

| Language | Files | Right | Garbled | No text (scan or images) | Reader helps now | Words matched, copied text | Main cause |
|---|---|---|---|---|---|---|---|
| Tamil | 17 | 0 | 12 | 5 | 0 | 0-23% | TAU-Marutham / Latha text maps from Word; Tamil drawn as images |
| Marathi | 31 (+1 duplicate) | 1 | 30 | 0 | 7 | 16-73%* | Mangal through CorelDRAW/PostScript (15); Sakal from Word (8); Mangal from Word (7, repaired) |
| Hindi | 27 (from the 26 Dec run) | 0 | 25 | 2 (one in English) | 17 fully, 1 partly | see that run | Mangal from Word (repaired); Mangal through PostScript (4); Chanakya (2); Kokila, hidden Kruti Dev |
| Malayalam | 21 (from the 26 Dec run) | 0 in Malayalam | 12 | 5 | 5 fully, 3 partly | see that run | Rachana, FML-TT, ML-KV, MANDARAM, AnjaliOldLipi not covered |
| Kannada, Bengali, Telugu, Gujarati | 0 | | | | | | sites unreachable from here |

\* Leaving out two pages that were mostly tables, where OCR found fewer than 10 words.

Hindi and Malayalam were not tested again. Their rows come from the 26 December test run (`RESULTS.md` there): 4 Malayalam files were English and one Hindi file was an English scan.

### Tamil in detail

| Kind | Files | What the text looks like | Fixable with |
|---|---|---|---|
| TAU-Marutham / Latha from Word, re-saved in iLovePDF (8) or printed with Microsoft Print to PDF (2); fonts renamed `CIDFont+F1`… | 10 | Tamil letters mixed with Latin-1 (`xதÝ (1,000 ஆÙக´Ô¤`), 0-4% words matched | Glyph map from the embedded font's `cmap` + `GSUB`, plus Tamil reordering |
| TAU-Marutham, Word, not re-saved | 2 | Vowel signs before the letter come out as other letters (பசய்தது for செய்தது), 9-23% | The same |
| Tamil drawn as strips of images (iLovePDF) | 5 | No Tamil text at all; English and numbers only | OCR only; out of scope for a text repair |

### Marathi in detail

| Kind | Files | Words matched | Reader now | Next step |
|---|---|---|---|---|
| Mangal from Word (CAG) | 7 | 40-73% | 95-98% | None needed |
| Sakal from Word (Maharashtra GRs) | 8 | 16-62% | no change | Add Sakal to the Word font list and test it on more GRs: 54-95% in a temporary copy |
| Mangal through CorelDRAW (9), Acrobat (5), Ghostscript (1) (CAG) | 15 | 16-40% | no change | New repair for PostScript-printed Mangal, shared with Hindi |
| Already right (CAG, Word) | 1 | 86-93% | not needed | |

## Fonts that cause the most damage

Counted over files the current reader doesn't fix, across all four measured languages.

| Font, as saved | Files | Languages | Covered now |
|---|---|---|---|
| Mangal printed through CorelDRAW / Acrobat / PostScript | 19 | Marathi 15, Hindi 4 | No |
| TAU-Marutham and Latha from Word | 12 | Tamil | No |
| Sakal from Word | 8 | Marathi | No (one-word change in a test copy fixes most of it) |
| Tamil as images | 5 | Tamil | Not a text problem |
| Walkman-Chanakya | 2 | Hindi | No |
| Rachana, ML-KV, MANDARAM, FML-TT, AnjaliOldLipi, ML-Revathi turned 90° | 1-3 each | Malayalam | No |
| Kokila from Word; Kruti Dev under hidden names | 1 each | Hindi | No |

## How much the Hindi repair depends on the Mangal table

(The files named here have since moved to the indic-pdf-repair repository.) The question was how much `lib/hindi-mangal-glyphs.js` matters on Word files it wasn't learned from. The reader was run twice on 23 Word-made Mangal PDFs not listed in `tools/hindi/mangal-sources.tsv`: once as it is, and once with the table served empty from a temporary local server. No code changed. There were 8 files from the 26 December run (CAG offices for Uttar Pradesh, Himachal Pradesh and Haryana, plus CAG Commercial, INCOIS, CAR-II, a chapter file and a Finance Ministry budget document) and 15 new CAG reports (Delhi, Haryana, Uttarakhand, Madhya Pradesh, Uttar Pradesh and Union reports). The new files were made in Word 2016, 2021 or 365 and combined and signed in Acrobat, and two have no producer recorded.

- **21 of 23 files differ.** The two that don't are a Mangal Pro file, which names all its own glyphs, and a file where only 30 words differ.
- **4,106 of 5,331 pages differ**, and **275,193 of 1,356,205 words (20.3%) differ.**
- **Why:** Word's embedded Mangal names fewer than 80% of its glyphs itself. Without the table, the reader leaves those fonts as Word wrote them: कि becomes कक, वर्ष becomes वषि, अंतर्गत becomes अंिगशि.
- **Checked against page pictures:** OCR was run on 2 pages per file (44 pages). Of the differing words OCR could read, 2,315 match the table's version and 3 match the version without it. Those 3 are OCR misreads on a turned table page, and the picture shows the table is right. 7 match both. 336 match neither: those are pages where OCR failed, such as turned or ruled tables, and a look at the pictures showed the table's version is right there too. Where whole runs of words differ, the table's version matched more words 88 times and the version without the table 4 times.

So on Word-made Mangal from publishers the table never saw, the table supplies about a fifth of all words, and those words are right.

## Method

- Files came from cag.gov.in (report links on its English and Hindi listing pages), gr.maharashtra.gov.in (the front page's latest GRs) and indiabudget.gov.in. No files were committed.
- Program and fonts come from `pdfinfo` and `pdffonts`. For fonts that iLovePDF renamed (`CIDFont+F1`), the real name was read from the embedded font's `name` table.
- The copied text and the reader's output come from the site's own reader (`readPdfPages` and `pdfToText` from `index.html` on `main`), run in headless Chrome.
- Two pages per file were chosen at random from those with text in the language. They were turned into pictures at 200 dpi with `pdftoppm` and read by tesseract.js 5 with `tessdata_fast` (`mar`, `tam` or `hin`, each with `eng`).
- "Words matched" is the share of OCR's words, in the language's script, that also appear in the text.
- Scripts and raw scores are kept outside the repo with the run's notes.
