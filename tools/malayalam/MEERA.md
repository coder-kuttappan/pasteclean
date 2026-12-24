# Meera: how the shape table was made

Meera is a free Malayalam font from Swathanthra Malayalam Computing (SMC),
licensed under the SIL Open Font License 1.1 (or GPL 3+ with a font exception).
LibreOffice and OpenOffice ship it, and Kerala PSC notices made with them embed
it. Their PDFs give each glyph the letters of the first syllable it was drawn
in, so the same glyph copies out as കേ in one word and ക in the next.
`lib/malayalam-meera-shapes.js` names each glyph by its outline instead: the key
is a hash of the outline, made by `hindiFontShapes()` in `index.html`, and the
value is the letters the glyph stands for.

## Where the names come from

1. **Meera's own font files**, from SMC's repository
   (https://gitlab.com/smc/fonts/meera). Each glyph is named from the font's
   character map and its substitution rules, as for Lohit. Five builds are
   read, newest first, because PDFs from different years embed different ones:

   | Commit | Date | Path |
   |---|---|---|
   | 3d7ff9b | 2016-09-10 | ttf/Meera.ttf |
   | dbc52df | 2016-03-19 | ttf/Meera.ttf |
   | 8ea4b88 | 2016-03-16 | ttf/Meera.ttf |
   | af7b00b | 2013-08-28 | Meera/Meera.ttf |
   | 1e0deeb | 2012-02-05 | Meera/Meera.ttf |

   The 2024 and 2026 notices in `sources.tsv` match the 2016 builds glyph for
   glyph.
2. **`meera-learned.json`**: notices from 2025 embed a later build (Meera 7.0,
   built in October 2017 outside SMC's repository, as Linux distributions
   ship it) whose outlines differ. `learn-meera.mjs` read the Meera glyphs
   embedded in four public 2025 notices (P33 to P36 in `sources.tsv`), drew
   each one on a grid and matched it to the closest glyph of the font files
   above. A glyph is named only when the match is close (at least 85% of the
   drawn area in common) and every equally close glyph names the same letters.
   250 shapes were named this way.
3. **`meera-seed.json`**: the 77 shapes left over, read by eye from the picture
   sheet `learn-meera.mjs` draws, with the nearest font glyph beside each.
   Most are the lower half of a stacked conjunct, which this build draws as a
   glyph of its own (the ത of സ്ത is named ്ത), and consonants with a visible
   virama (ക്).

Only the hashes and the letters are kept: no outlines, glyph numbers or
metrics from the embedded fonts. Where two sources name a shape, the earlier
one wins.

## How well it works

Tesseract OCR (Malayalam and English, 300 dpi) of each notice's Malayalam
pages is the reference, with `score.mjs`. OCR itself is wrong on about 2% of
letters.

| File | Year | Letters | Wrong before | Wrong after | OCR words found, before / after |
|---|---|---|---|---|---|
| P33 | 2025 | 10,746 | 25.6% | 4.1% | 27% / 95% |
| P34 | 2025 | 11,325 | 23.8% | 2.0% | 30% / 95% |
| P35 | 2025 | 9,069 | 24.2% | 1.9% | 27% / 95% |
| P36 | 2025 | 7,720 | 24.2% | 2.3% | 22% / 95% |
| P37 | 2024 | 7,791 | 24.0% | 2.3% | 22% / 94% |
| P39 | 2026 | 375 | 19.2% | 1.3% | 28% / 96% |

Two notices that weren't used to build the table:

| File | Year | Letters | Wrong before | Wrong after | OCR words found, before / after |
|---|---|---|---|---|---|
| H10 | 2026 | 524 | 27.1% | 1.0% | 17% / 93% |
| P30 | 2025 | 2,123 | 23.4% | 3.4% | 25% / 92% |

P34 and P35 copy out correctly in some PDF readers, which use a second text
layer LibreOffice adds (ActualText); PDF.js doesn't read that layer, so in
PasteClean they were as broken as the rest.

## When the repair stays off

A Meera font is left exactly as the PDF gives it when:

- its text already reads right: at least 98% of its glyphs' own text is the
  letters their shape stands for, and no more than 1% of its words start with
  a vowel sign;
- the table knows fewer than 90% of the glyphs it draws (the note under the
  box then says the Meera text is as the PDF gave it);
- its text doesn't run straight across, or the rebuilt text would be shorter
  than the PDF's own.

## Known gaps

- Rachana and AnjaliOldLipi, the other SMC fonts in some notices, aren't
  rebuilt; the note says so when their text looks broken.
- A shape of a Meera build not seen here keeps the PDF's own text if that is a
  single character, and shows as � otherwise.
