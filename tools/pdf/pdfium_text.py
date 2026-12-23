# Text that Chrome's PDF viewer would put on the clipboard after "select all,
# copy": PDFium's own text extraction, page by page. Usage: pdfium_text.py OUT.json FILE...
import sys, json, pypdfium2 as pdfium
out = {}
for f in sys.argv[2:]:
    try:
        pdf = pdfium.PdfDocument(f)
        pages = []
        for i in range(len(pdf)):
            tp = pdf[i].get_textpage()
            pages.append(tp.get_text_range().replace('\r\n', '\n').replace('\r', '\n'))
        out[f] = '\n'.join(pages)
    except Exception as e:
        out[f] = None
json.dump(out, open(sys.argv[1], 'w'), ensure_ascii=False)
