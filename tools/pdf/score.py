"""Score PDF routes against OmniDocBench's human-checked pages.

Usage: score.py GT.json NEW.jsonl PASTE.jsonl [OUT.json]
NEW: dropped-PDF route (markdown per file). PASTE: today's copy-and-paste route.

Metrics, per page with a text layer, then averaged:
- text recall / precision: letters and digits of the correct text found in the
  output (order ignored), and of the output found in the correct text
- edit similarity: 1 - normalised edit distance on letters and digits (order counts)
- reading order: of all pairs of text blocks found in the output, the share in
  the right order
- table cells: share of a table's cells that come out as a cell of a Markdown table
- table rows: share of table rows whose cells all land in one output row
Headers, footers, page numbers, figures and display equations are left out of
the correct text, since a clean copy shouldn't have them.
"""
import sys, json, re, unicodedata, html
from collections import Counter, defaultdict
from html.parser import HTMLParser
from rapidfuzz import fuzz
from rapidfuzz.distance import Levenshtein

TEXT = {'text_block', 'title', 'figure_caption', 'table_caption', 'table_footnote', 'figure_footnote',
        'reference', 'equation_caption', 'page_footnote', 'code_txt'}

def norm(t):
    t = unicodedata.normalize('NFKC', t).lower()
    return ''.join(ch for ch in t if ch.isalnum())

def strip_latex(t):
    return re.sub(r'\$[^$]*\$', ' ', t)

class Cells(HTMLParser):
    def __init__(self):
        super().__init__(); self.rows = []; self.cell = None
    def handle_starttag(self, tag, a):
        if tag == 'tr': self.rows.append([])
        elif tag in ('td', 'th'): self.cell = []
    def handle_endtag(self, tag):
        if tag in ('td', 'th') and self.cell is not None:
            if not self.rows: self.rows.append([])
            self.rows[-1].append(''.join(self.cell)); self.cell = None
    def handle_data(self, d):
        if self.cell is not None: self.cell.append(d)

def gt_table(c):
    p = Cells(); p.feed(c.get('html') or '')
    return [[norm(strip_latex(x)) for x in r] for r in p.rows]

def md_plain(md):
    out = []
    for line in md.split('\n'):
        if re.match(r'^\s*\|[\s:|-]+\|\s*$', line): continue
        line = re.sub(r'^\s*#{1,6}\s+', '', line)
        line = re.sub(r'^\s*(?:[-*+•·]|\d{1,3}[.)])\s+', '', line)
        line = re.sub(r'\\([\\`*_#|>+\-.()\[\]{}!~])', r'\1', line)
        out.append(line.replace('|', ' '))
    return '\n'.join(out)

def md_tables(md):
    tables, cur = [], None
    for line in md.split('\n'):
        if re.match(r'^\s*\|.*\|\s*$', line):
            if re.match(r'^\s*\|[\s:|-]+\|\s*$', line): continue
            cells = re.split(r'(?<!\\)\|', line.strip()[1:-1])
            row = [norm(re.sub(r'\\(.)', r'\1', c)) for c in cells]
            if cur is None: cur = []; tables.append(cur)
            cur.append(row)
        else: cur = None
    return tables

def bag_scores(gt, pr):
    g, p = Counter(gt), Counter(pr)
    inter = sum((g & p).values())
    return inter / max(1, sum(g.values())), inter / max(1, sum(p.values()))

def score_page(entry, md):
    dets = [c for c in entry['layout_dets'] if str(c.get('ignore')) != 'True']
    order = lambda c: int(c['order']) if str(c.get('order', '')).lstrip('-').isdigit() else 10**6
    dets.sort(key=order)
    blocks, tables, parts = [], [], []
    for c in dets:
        cat = c['category_type']
        if cat in TEXT and c.get('text'):
            t = norm(strip_latex(re.sub(r'^\s*(?:[-*•·]|\d{1,3}[.)])\s+', '', c['text'])))
            if t: blocks.append(t); parts.append(t)
        elif cat == 'table':
            g = gt_table(c)
            if g: tables.append(g); parts.append(''.join(''.join(r) for r in g))
    gt_s = ''.join(parts)
    pr_s = norm(md_plain(md))
    rec, prec = bag_scores(gt_s, pr_s)
    res = {'recall': rec, 'precision': prec, 'edit': Levenshtein.normalized_similarity(gt_s, pr_s) if gt_s else None}
    # Reading order over blocks that can be found
    pos = []
    for b in blocks:
        if len(b) < 12: continue
        al = fuzz.partial_ratio_alignment(b, pr_s, score_cutoff=85)
        if al: pos.append(al.dest_start)
    if len(pos) >= 2:
        pairs = good = 0
        for i in range(len(pos)):
            for j in range(i + 1, len(pos)):
                pairs += 1; good += pos[i] < pos[j]
        res['order'] = good / pairs
    if tables:
        preds = md_tables(md)
        cells_found = cells_total = rows_ok = rows_total = 0
        for g in tables:
            gcells = [x for r in g for x in r if x]
            best = None
            for p in preds:
                pc = Counter(x for r in p for x in r if x)
                hit = sum((Counter(gcells) & pc).values())
                if best is None or hit > best[0]: best = (hit, p)
            cells_total += len(gcells)
            if best: cells_found += best[0]
            for r in g:
                rc = [x for x in r if x]
                if len(rc) < 2: continue
                rows_total += 1
                if best and any(Counter(rc) <= Counter(pr) for pr in best[1]): rows_ok += 1
        res['table_cells'] = cells_found / max(1, cells_total)
        res['table_rows'] = rows_ok / rows_total if rows_total else None
    return res

def main():
    gt = json.load(open(sys.argv[1]))
    by = {e['page_info']['image_path'].rsplit('.', 1)[0] + '.pdf': e for e in gt}
    def load(p):
        d = {}
        for l in open(p):
            r = json.loads(l); d[r['file'].split('/')[-1]] = r
        return d
    new, paste = load(sys.argv[2]), load(sys.argv[3])
    rows = []
    for name, e in by.items():
        n, c = new.get(name), paste.get(name)
        if not n or not c: continue
        has_text = not n.get('error') and n.get('items', 0) > 0
        rec = {'file': name, 'source': e['page_info']['page_attribute'].get('data_source'),
               'language': e['page_info']['page_attribute'].get('language'), 'text_layer': has_text,
               'error': n.get('error')}
        if has_text:
            rec['new'] = score_page(e, n.get('markdown') or '')
            rec['paste'] = score_page(e, c.get('markdown') or '')
        rows.append(rec)
    if len(sys.argv) > 4: json.dump(rows, open(sys.argv[4], 'w'))
    scored = [r for r in rows if r['text_layer']]
    print(f'pages {len(rows)}, with a text layer {len(scored)}, without {sum(1 for r in rows if not r["text_layer"] and not r["error"])}, errors {sum(1 for r in rows if r["error"])}')
    def avg(group, route, key):
        v = [r[route][key] for r in group if r[route].get(key) is not None]
        return (sum(v) / len(v), len(v)) if v else (None, 0)
    def table(group, label):
        print(f'\n{label} ({len(group)} pages)')
        for key in ['recall', 'precision', 'edit', 'order', 'table_cells', 'table_rows']:
            a, n = avg(group, 'new', key); b, _ = avg(group, 'paste', key)
            if a is None: continue
            print(f'  {key:12s} new {a:.3f}  paste {b:.3f}  (n={n})')
        lost = lambda route: sum(1 for r in group if r[route]['recall'] < 0.9)
        print(f'  pages losing >10% of text: new {lost("new")}  paste {lost("paste")}')
    table(scored, 'All pages with text')
    for key in ['language', 'source']:
        groups = defaultdict(list)
        for r in scored: groups[r[key]].append(r)
        for g, rs in sorted(groups.items()): table(rs, f'{key}={g}')

main()
