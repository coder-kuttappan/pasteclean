# PDF test bench

Scores the dropped-PDF route against today's route (copy the text from a PDF
viewer, paste it with PDF as the source) on real PDFs. None of the PDFs are
committed: `links.txt` lists them and `download.sh` fetches them.

## Run it

```sh
npm install --ignore-scripts
python3 -m pip install pypdfium2==5.16.0 rapidfuzz       # PDFium's own text, and edit distance
tools/pdf/download.sh ../pdf-data                         # about 600 MB, outside the repo
ls "$PWD"/../pdf-data/omnidocbench/ori/*.pdf > ../pdf-data/pages.txt

# Dropped-PDF route: each file opened in the real page, network blocked
node tools/pdf/run-pdf.mjs "$PWD" ../pdf-data/new.jsonl --list ../pdf-data/pages.txt
# Today's route: PDFium's text (what Chrome's PDF viewer copies), pasted in
python3 -I tools/pdf/pdfium_text.py ../pdf-data/pdfium.json $(cat ../pdf-data/pages.txt)
node tools/pdf/run-paste.mjs "$PWD" ../pdf-data/pdfium.json ../pdf-data/paste.jsonl
# Score both against OmniDocBench's checked answers
python3 -I tools/pdf/score.py ../pdf-data/omnidocbench/OmniDocBench.json ../pdf-data/new.jsonl ../pdf-data/paste.jsonl
```

For PDFs without checked answers (the PDF.js test files and the everyday
documents), run the same two routes and use `recall.py` to compare the words
each one keeps with PDFium's text.

## What the scores mean

`score.py` explains each measure at the top. In short: text recall and
precision ignore order; edit similarity counts order letter by letter; reading
order counts pairs of paragraphs in the right order; table cells and rows count
how much of each table comes out as a Markdown table. Headers, footers, page
numbers, figures and display equations aren't part of the correct text.

## Safety and licences

- OmniDocBench is for non-commercial research only. Never commit or share its files.
- Downloads are untrusted. `run-pdf.mjs` opens them in Chrome with every
  outside request blocked, and nothing in them is run.
- Don't add the SafeDocs web-crawl collection: it hasn't been checked for malware.
- Commit a PDF only if its own licence clearly allows it. None are committed.
