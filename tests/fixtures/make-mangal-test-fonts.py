# Makes the two stand-in fonts the Mangal tests embed in their PDFs. They are
# not Mangal: every glyph is a plain box, made here. They only copy how Word
# embeds Mangal, so the repair has something to read.
#   pip install fonttools && python3 tests/fixtures/make-mangal-test-fonts.py
# - mangal-test-own.ttf: carries its own character map and joining rules
#   (GSUB), with glyph numbers unlike Mangal's, as most Word PDFs do.
# - mangal-test-bare.ttf: no character map or rules, 886 glyphs, letters at
#   the glyph numbers in hindi-mangal-glyphs.js (in indic-pdf-repair), as some Word PDFs do.
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString

here = Path(__file__).parent

def box(width, drawn=True):
    pen = TTGlyphPen(None)
    if drawn:  # marks take no room but still draw, to the left of where they stand
        x0, x1 = (50, width - 50) if width else (-250, -50)
        pen.moveTo((x0, 0)); pen.lineTo((x0, 600)); pen.lineTo((x1, 600)); pen.lineTo((x1, 0)); pen.closePath()
    return pen.glyph()

def build(path, order, cmap, widths, fea=None):
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap or {})
    fb.setupGlyf({n: box(widths.get(n, 0), n in widths and n != 'space' and n != '.notdef') for n in order})
    fb.setupHorizontalMetrics({n: (widths.get(n, 0), 50) for n in order})
    fb.setupHorizontalHeader(ascent=900, descent=-300)
    fb.setupNameTable({'familyName': 'Mangal Test', 'styleName': 'Regular'})
    fb.setupOS2(); fb.setupPost(); fb.setupHead(unitsPerEm=1000, fontRevision=6.9)
    if fea: addOpenTypeFeaturesFromString(fb.font, fea)
    if cmap is None and 'cmap' in fb.font: del fb.font['cmap']
    fb.save(str(path))

# Own tables: letters from 10 on
letters = {'ka': 0x915, 'ja': 0x91C, 'ta': 0x924, 'pa': 0x92A, 'ma': 0x92E, 'ya': 0x92F, 'ra': 0x930, 'la': 0x932,
           'va': 0x935, 'sa': 0x938, 'aa': 0x93E, 'i': 0x93F, 'ii': 0x940, 'uu': 0x942, 'virama': 0x94D, 'anusvara': 0x902}
order = ['.notdef', 'g1', 'g2', 'space'] + [f'g{i}' for i in range(4, 10)] + list(letters) + ['sa_half', 'tra', 'reph']
widths = {n: 500 for n in order}
for n in ('anusvara', 'uu', 'virama', 'reph', '.notdef', 'g1', 'g2'): widths[n] = 0
widths['space'] = 250
cmap = {0x20: 'space', **{cp: n for n, cp in letters.items()}}
fea = '''languagesystem dev2 dflt;
feature rphf { script dev2; sub ra virama by reph; } rphf;
feature half { script dev2; sub sa virama by sa_half; } half;
feature pres { script dev2; sub ta virama ra by tra; } pres;
'''
build(here / 'mangal-test-own.ttf', order, cmap, widths, fea)

# Bare: Mangal's glyph numbers, no tables
learned = {3: 'space', 91: 'reph', 128: 'ka', 135: 'ja', 143: 'ta', 148: 'pa', 152: 'ma', 153: 'ya', 155: 'la', 157: 'va',
           232: 'sa_half', 287: 'tra', 467: 'i', 471: 'uu', 545: 'aa', 551: 'ii', 562: 'anusvara'}
order = [learned.get(i, f'g{i}') for i in range(886)]
order[0] = '.notdef'
widths = {n: (0 if n in ('anusvara', 'uu', 'reph') else 250 if n == 'space' else 500) for n in learned.values()}
build(here / 'mangal-test-bare.ttf', order, None, widths)
print('ok')
