"""Extract HTML bodies from mbox(.gz) files and .eml/.html fixtures.

Usage: python3 -I extract.py OUT.json PATH [PATH ...]
Treats every input as untrusted data: only parses, never executes.
Classifies the sending client from headers and HTML markers.
"""
import sys, os, json, gzip, mailbox, email, hashlib, re, tempfile
from email import policy

def client_of(msg, html):
    ua = (msg.get('X-Mailer', '') + ' ' + msg.get('User-Agent', '')).lower() if msg else ''
    h = html[:200000]
    if 'class="MsoNormal"' in h or "class=MsoNormal" in h or 'urn:schemas-microsoft-com:office' in h:
        if 'divRplyFwdMsg' in h or 'x_' in h and 'elementToProof' in h or 'elementToProof' in h:
            return 'outlook-web'
        return 'outlook-classic'
    if 'divRplyFwdMsg' in h or 'elementToProof' in h or 'appendonsend' in h:
        return 'outlook-web'
    if 'microsoft outlook' in ua:
        return 'outlook-classic'
    if 'gmail_quote' in h or 'gmail_attr' in h or 'class="gmail' in h:
        return 'gmail'
    if 'apple mail' in ua or 'iphone mail' in ua or 'Apple-interchange-newline' in h or 'AppleOriginalContents' in h:
        return 'apple'
    if 'thunderbird' in ua or 'moz-cite-prefix' in h:
        return 'thunderbird'
    if 'yahoo' in ua or 'yahoo_quoted' in h or 'ydp' in h:
        return 'yahoo'
    return 'other'

def html_parts(msg):
    for part in msg.walk():
        if part.get_content_type() == 'text/html':
            try:
                yield part.get_content()
            except Exception:
                try:
                    yield part.get_payload(decode=True).decode('utf-8', 'replace')
                except Exception:
                    pass

def from_mbox(path):
    if path.endswith('.gz'):
        fd, tmp = tempfile.mkstemp(suffix='.mbox')
        with gzip.open(path, 'rb') as g, os.fdopen(fd, 'wb') as o:
            o.write(g.read())
        path_ = tmp
    else:
        path_, tmp = path, None
    try:
        for m in mailbox.mbox(path_, factory=lambda f: email.message_from_binary_file(f, policy=policy.default)):
            if m is None:
                continue
            for h in html_parts(m):
                yield m, h
    finally:
        if tmp: os.unlink(tmp)

def from_file(path):
    raw = open(path, 'rb').read()
    if path.lower().endswith(('.html', '.htm')):
        yield None, raw.decode('utf-8', 'replace')
        return
    try:
        m = email.message_from_bytes(raw, policy=policy.default)
        got = False
        for h in html_parts(m):
            got = True
            yield m, h
    except Exception:
        return

def main():
    out, paths = sys.argv[1], sys.argv[2:]
    seen, rows = set(), []
    for root in paths:
        files = [root] if os.path.isfile(root) else [os.path.join(d, f) for d, _, fs in os.walk(root) for f in fs]
        for f in sorted(files):
            low = f.lower()
            if '.git' + os.sep in f: continue
            if low.endswith(('.mbox', '.mbox.gz')):
                gen = from_mbox(f)
            elif low.endswith(('.eml', '.msg.txt', '.html', '.htm', '.mime', '.txt')):
                gen = from_file(f)
            else:
                continue
            try:
                for m, h in gen:
                    if not h or len(h) < 40 or len(h) > 400000: continue
                    if not re.search(r'<(p|div|br|table|blockquote|span)\b', h, re.I): continue
                    k = hashlib.sha1(h.encode('utf-8', 'replace')).hexdigest()
                    if k in seen: continue
                    seen.add(k)
                    rows.append({'id': k[:12], 'src': os.path.relpath(f, os.path.dirname(root.rstrip('/'))), 'client': client_of(m, h), 'html': h})
            except Exception as e:
                print('skip', f, type(e).__name__, file=sys.stderr)
    json.dump(rows, open(out, 'w'))
    from collections import Counter
    print(len(rows), dict(Counter(r['client'] for r in rows)))

main()
