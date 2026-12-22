"""Summarise stress results. Usage: python3 -I analyze.py OUT.json [SAMPLES.json]"""
import json, sys, re
from collections import Counter, defaultdict
R = json.load(open(sys.argv[1]))
S = {s['id']: s for s in json.load(open(sys.argv[2]))} if len(sys.argv) > 2 else {}
D = ['markdown', 'outlook', 'gmail', 'word', 'whatsapp']
ok = [r for r in R if 'error' not in r]
print('samples', len(R), 'errors', len(R) - len(ok))
print('clients', Counter(r['client'] for r in ok))
print('detected modes', Counter(r['mode'] for r in ok))
print('plain fallback', sum(r['fallback'] for r in ok))

def flag(r):
    f = []
    for d in D:
        x = r['dest'][d]
        if x['run']['best'] >= 8: f.append(('lost-run', d))
        if x['lostPct'] > 0.05 and r['srcWords'] >= 20: f.append(('lost>5%', d))
        if x['order'] and x['order'] / max(1, r['srcWords']) > 0.03 and x['order'] >= 3 and r['srcWords'] >= 20: f.append(('reorder>3%', d))
        if x['merged']['n'] >= 2: f.append(('merged-lines', d))
        st = r['struct']
        if (st['blockquote'] or st['borderQuote']) and not x['quote'] and d != 'whatsapp' or (d == 'whatsapp' and (st['blockquote'] or st['borderQuote']) and not x['quote']): f.append(('quote-lost', d))
        if st['li'] >= 2 and x['li'] < st['li'] * 0.8: f.append(('list-items-lost', d))
        if st['maxDepth'] >= 2 and x['maxDepth'] < st['maxDepth'] and d != 'whatsapp': f.append(('list-depth-lost', d))
        if st['cells'] >= 4 and x['cells'] < st['cells'] * 0.8 and d != 'whatsapp': f.append(('table-lost', d))
    md = r.get('md', '')
    if re.search(r'^\s*(?:[-*+]|\d+\.)\s+(?:[·§o•]|\d+\.)\S?', md, re.M): f.append(('list-marker-junk', 'all'))
    return f

agg = defaultdict(lambda: defaultdict(set))
for r in ok:
    for kind, d in flag(r):
        agg[kind][r['client']].add(r['id'])
        agg[kind]['_any'].add(r['id'])
        agg[kind]['_d_' + d].add(r['id'])
print()
for kind, by in sorted(agg.items(), key=lambda kv: -len(kv[1]['_any'])):
    clients = {k: len(v) for k, v in by.items() if not k.startswith('_')}
    dests = {k[3:]: len(v) for k, v in by.items() if k.startswith('_d_')}
    print(f"{kind:18} {len(by['_any']):5}  by client {clients}  by dest {dests}")

if '--examples' in sys.argv:
    kind = sys.argv[sys.argv.index('--examples') + 1]
    ids = sorted(agg[kind]['_any'], key=lambda i: next(len(S[i]['html']) if i in S else 0 for _ in [0]))[:int(sys.argv[sys.argv.index('--examples') + 2])]
    for i in ids:
        r = next(x for x in ok if x['id'] == i)
        print('====', i, r['client'], r['mode'], 'words', r['srcWords'], 'html', len(S[i]['html']) if i in S else '?')
        for d in D:
            x = r['dest'][d]
            print('   ', d, 'lost', x['lost'], 'run', x['run']['best'], repr(x['run']['snippet'][:80]), 'merged', x['merged']['n'], x['merged']['ex'][:1], 'li', x['li'], 'cells', x['cells'], 'quote', x['quote'])
        print('    struct', r['struct'])
