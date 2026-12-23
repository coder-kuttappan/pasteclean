#!/bin/sh
# Fetch the PDFs listed in links.txt into DIR (outside the repo). They are
# untrusted: open them only through run-pdf.mjs, which blocks the network.
# Usage: tools/pdf/download.sh DIR [omnidocbench|pdfjs|everyday]...
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dir=${1:?usage: download.sh DIR [set...]}; shift
sets=${*:-omnidocbench pdfjs everyday}
mkdir -p "$dir"
case " $sets " in *" omnidocbench "*)
  # Non-commercial research use only: keep these files to yourself.
  mkdir -p "$dir/omnidocbench/ori"
  base=https://huggingface.co/datasets/opendatalab/OmniDocBench
  [ -s "$dir/omnidocbench/OmniDocBench.json" ] || curl -sSfL -o "$dir/omnidocbench/OmniDocBench.json" "$base/resolve/v1_0/OmniDocBench.json"
  python3 -I - "$dir/omnidocbench/list.txt" <<'PY'
import json, re, subprocess, sys
url = 'https://huggingface.co/api/datasets/opendatalab/OmniDocBench/tree/v1_0/ori_pdfs'
names = []
while url:
    out = subprocess.run(['curl', '-sSf', '-D', '-', url], capture_output=True, text=True).stdout
    head, _, body = out.partition('\r\n\r\n')
    names += [e['path'] for e in json.loads(body)]
    m = re.search(r'<([^>]+)>;\s*rel="next"', head)
    url = m.group(1) if m else None
open(sys.argv[1], 'w').write('\n'.join(names) + '\n')
PY
  while read -r f; do
    o="$dir/omnidocbench/ori/$(basename "$f")"
    head -c 4 "$o" 2>/dev/null | grep -q '%PDF' && continue
    enc=$(python3 -I -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1]))' "$f")
    for try in 1 2 3 4; do  # Hugging Face slows down busy downloaders
      curl -sSL -o "$o" "$base/resolve/v1_0/$enc" && head -c 4 "$o" | grep -q '%PDF' && break
      sleep $((try * 30))
    done
    sleep 0.3
  done < "$dir/omnidocbench/list.txt"
;; esac
case " $sets " in *" pdfjs "*)
  commit=$(awk '$1 == "pdfjs" { print $2 }' "$here/links.txt")
  if [ ! -d "$dir/pdfjs/.git" ]; then
    git init -q "$dir/pdfjs"
    git -C "$dir/pdfjs" remote add origin https://github.com/mozilla/pdf.js
    git -C "$dir/pdfjs" sparse-checkout set test/pdfs
  fi
  git -C "$dir/pdfjs" fetch -q --depth 1 --filter=blob:none origin "$commit"
  git -C "$dir/pdfjs" checkout -q FETCH_HEAD
;; esac
case " $sets " in *" everyday "*)
  mkdir -p "$dir/everyday"
  awk '$1 == "everyday" { print $2 }' "$here/links.txt" | while read -r u; do
    n=$(echo "$u" | sed 's|https://||; s|/|_|g'); case "$n" in *.pdf) ;; *) n="$n.pdf" ;; esac
    [ -s "$dir/everyday/$n" ] || curl -sSfL -o "$dir/everyday/$n" "$u" || echo "failed: $u"
    sleep 1
  done
;; esac
