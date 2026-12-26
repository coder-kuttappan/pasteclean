# Mangal (and Arial Unicode MS, and Sakal) from Microsoft Word

This note records how PasteClean repairs Hindi in PDFs that Microsoft Word
saved in the Mangal font, and where the one table it ships for this came from.

## The problem

When Word saves a document in Mangal as a PDF, it embeds the glyphs it used,
numbered as they are in the font, and writes a text map (ToUnicode) that says
which letters each glyph number stands for. Some of those entries are wrong in
every file: ल comes out as ऱ, ू as a space, and Word gives the short i's
letter to the consonant after it and the reph's (र् on top) to the consonant
before it. The PDF prints correctly; copied text does not.

Word does the same with Arial Unicode MS, which Government of India budget
documents use for their tables, and with Sakal (embedded as "Sakal Marathi"),
the Marathi font of Maharashtra government resolutions (GRs). See "Sakal"
below.

## How the repair works

All of this runs in the browser, on the file that was dropped. Nothing is
fetched and nothing leaves the page.

1. **The PDF's own tables.** Before PDF.js reads the file, PasteClean finds
   the font programs embedded in it (`pdfFontStreams` in `index.html`). For
   each embedded Mangal or Arial Unicode MS font, `lib/hindi-mangal.js` reads
   two tables Word embeds with it: the character map (`cmap`: letter to glyph
   number) and the joining rules (`GSUB`: which glyphs join into half forms,
   conjuncts and the reph). From these it names each glyph number with the
   letters it stands for. In 24 of the 30 files below, Word embedded both.
2. **The learned table, Mangal only.** Some Word PDFs leave those tables out.
   For them, `lib/hindi-mangal-glyphs.js` gives the letters for 629 Mangal
   glyph numbers. It is used only if it agrees with whatever the file's own
   tables name.
3. **Anything else stays as Word wrote it.** A glyph neither names keeps
   Word's text (with two corrections for the short i and the reph, read from
   the glyphs next to it). A font that is not mostly named is left exactly as
   the PDF gives it, and so is any font whose Word text already matches.

The letters are then put in reading order (short i after its consonant, reph
before it) as for Lohit. The page says a few letters may still be wrong, and
the PDF's own text is a click away.

## Where the learned table comes from

`lib/hindi-mangal-glyphs.js` was made by `tools/hindi/make-mangal-table.mjs`
from the 30 PDFs listed in `tools/hindi/mangal-sources.tsv`, all published by
the Ministry of Finance at www.indiabudget.gov.in and fetched on 24 December
2026. For each PDF the script reads the character map and joining rules that
Word embedded in it, in the same way PasteClean reads them from a dropped file,
and names glyph numbers from them. A glyph number goes in the table only if
every PDF that names it names it the same way; no PDF disagreed.

- The Mangal font file itself was never downloaded, opened or used. Only the
  tables Word embedded inside these public PDFs were read.
- The table holds glyph numbers and the letters they stand for, nothing else:
  no glyph outlines, metrics or other font data.
- The PDFs are not kept in this repository.
- The glyph numbers agreed across every Mangal version in the files (version
  1.0 with 675 glyphs, 5.0 with 882, 6.9 with 886, and the bold fonts).

To rebuild it:

```sh
mkdir -p /tmp/mangal
while IFS=$'\t' read -r id url fetched; do
  case "$id" in '#'*|'') continue;; esac
  curl -sS -o "/tmp/mangal/$id.pdf" "$url"
done < tools/hindi/mangal-sources.tsv
node tools/hindi/make-mangal-table.mjs tools/hindi/mangal-sources.tsv /tmp/mangal
```

The files on the site can change, so a later rebuild may differ.

## How well it works

Checked against OCR (Tesseract, Hindi and English, 200 dpi) of pages 1 and 2.
To test the learned table on files it had not seen, it was rebuilt from 13 of
the 30 PDFs and scored on the other 17. Words found is the share of Hindi
words in the OCR text that appear in PasteClean's text, in any order (OCR
reads tables in another order, so letter-by-letter comparisons overstate the
errors there).

| Held-out files | Words found before | After |
|---|---|---|
| 5 without their own tables (learned table only) | 52 to 61% | 89 to 99% |
| 12 with their own tables (budget statements) | 6 to 64% | 78 to 94% |
| All 17, median | 13% | 86% |

On four prose files (the budget speech, the budget highlights and two
introductions) the share of wrong Hindi letters fell from 15 to 34% to 0.5 to
13%. OCR makes its own mistakes, more in tables, so the true figures
are somewhat better than these. Known gaps: in Arial Unicode MS, a short i
written together with a reph (आर्थिक comes out as आथिक) and a few conjuncts
made by rules that depend on the letters around them.

The unit tests use two stand-in fonts made of plain boxes
(`tests/fixtures/make-mangal-test-fonts.py`), not Mangal.

## Sakal

Maharashtra government resolutions (gr.maharashtra.gov.in) are Word 2013
files in Sakal. Word embeds Sakal exactly as it embeds Mangal (Identity-H,
glyph numbers as codes, the same broken text map), and always with its own
`cmap` and `GSUB` in the 38 GRs checked, so Sakal is repaired from those
tables only.

Sakal's glyph numbers are not Mangal's: of the glyph numbers both name, 6 to 9
agree and 231 to 435 differ in every GR checked (Mangal's 11 is `)`,
Sakal's is `(`, and so on). So the learned Mangal table is never used for
Sakal: `index.html` uses it only for fonts named Mangal, and a test checks
that a Sakal font with no tables of its own is left as the PDF gives it.

Checked on Dec 26, 2026 on 38 GRs with Sakal (8 from the language survey, 30
others from the site's listing pages, dated 2023 to 2026, listed in
`sakal-sources.tsv`), one or two pages
each, against OCR (tesseract `mar`) of the page pictures: the share of OCR
words found in the copied text went from a median of 45% (17-72%) to 86%
(60-100%), over 43 pages. Part of the gap is OCR noise and Devanagari digits,
which Word's text gives as ASCII digits (the repair keeps those).

Known gaps, seen on the same GRs:

- In 26 of the 38 GRs, about 2.6% of lines (107 of 4,191) come out with a
  passage twice over: its punctuation and digits first, then its letters
  run together without spaces, as in `क्र. संकीर्ण 8226/..469 (..1903860)/..4प्र.क्र.469`.
  These are mostly header lines (the GR number) and bold passages.
- On the last page of 7 GRs, the text of the visible digital signature is
  mixed into the lines it covers.
- Rare letter errors: a short i after a half letter (`आर्िथक`, 55 in 55,000
  words) and ऱ्य (`वारकयायांच्या`).

Hindi and Marathi files without Sakal (5 CAG Hindi reports, 4 CAG Marathi
reports in Word's Mangal, 2 GRs in DVOT-SurekhMR) give exactly the same text
as before the change.
