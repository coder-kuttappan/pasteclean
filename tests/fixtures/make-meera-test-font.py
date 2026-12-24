# Makes tests/fixtures/Meera-test.ttf, the few glyphs of the free Meera font
# (SIL Open Font License 1.1 or GPL 3+ with font exception, see
# Meera-LICENSE.txt) that tests/malayalam-pdf.test.mjs draws, keeping their
# glyph numbers, and prints how HarfBuzz draws each test word.
#
#   pip install fonttools uharfbuzz
#   git clone https://gitlab.com/smc/fonts/meera.git && git -C meera show 3d7ff9b:ttf/Meera.ttf > Meera.ttf
#   python3 tests/fixtures/make-meera-test-font.py Meera.ttf words.json tests/fixtures/Meera-test.ttf WORD...
import sys, json
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools import subset
font_path, out_json, out_ttf = sys.argv[1:4]
words = sys.argv[4:]
blob = hb.Blob.from_file_path(font_path); face = hb.Face(blob); font = hb.Font(face)
res = {}
for w in words:
    buf = hb.Buffer(); buf.add_str(w); buf.guess_segment_properties(); hb.shape(font, buf)
    cl = [i.cluster for i in buf.glyph_infos]
    bounds = sorted(set(cl)) + [len(w)]
    b = w
    res[w] = [[i.codepoint, p.x_advance, b[i.cluster:bounds[bounds.index(i.cluster)+1]]] for i, p in zip(buf.glyph_infos, buf.glyph_positions)]
json.dump(res, open(out_json, 'w'), ensure_ascii=False, indent=0)
gids = sorted({g for v in res.values() for g, _, _ in v})
opts = subset.Options(); opts.retain_gids = True; opts.notdef_outline = True; opts.layout_features = []; opts.name_IDs = ['*']; opts.drop_tables += ['GSUB', 'GPOS', 'GDEF']
f = TTFont(font_path); s = subset.Subsetter(opts); s.populate(gids=gids); s.subset(f); f.save(out_ttf)
print(len(gids), 'glyphs', TTFont(font_path)['head'].unitsPerEm)
