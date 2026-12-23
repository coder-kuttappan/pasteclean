"""Words a route keeps, against the text a PDF viewer copies (PDFium's text),
for PDFs with no correct answers to score against. Order is ignored.

Usage: recall.py PDFIUM.json NEW.jsonl PASTE.jsonl
Lower than 1.0 is not always a loss: headers, footers and page numbers are
meant to go, and a word joined at a line-end hyphen counts as a different word.
"""
import sys, json, re, unicodedata
from collections import Counter

def words(t):
    t = re.sub(r'\\(.)', r'\1', unicodedata.normalize('NFKC', t or '').lower())
    return Counter(re.findall(r'\w+', t))

ref = json.load(open(sys.argv[1]))
load = lambda p: {r['file']: r for r in map(json.loads, open(p))}
new, paste = load(sys.argv[2]), load(sys.argv[3])
print(f'{"file":44s} {"new":>6s} {"paste":>6s}')
for f, text in ref.items():
    n = new.get(f, {})
    name = f.split('/')[-1][:44]
    if not text or n.get('error'):
        print(f'{name:44s} {"error" if n.get("error") else "no text":>6s}'); continue
    want = words(text)
    got = lambda r: sum((words(r.get('markdown')) & want).values()) / sum(want.values())
    print(f'{name:44s} {got(n):6.3f} {got(paste.get(f, {})):6.3f}')
