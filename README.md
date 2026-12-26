# Paste Clean

**Stop reformatting text every time you move it between apps.**

[pasteclean.coderkuttappan.com](https://pasteclean.coderkuttappan.com)

![Paste Clean turning an Outlook email into clean text for Gmail](og-image.png)

Paste Clean is a smart clipboard cleaner that understands where your text came from and where it's going. Pick the source app, pick the destination — get perfectly formatted text.

## How It Works

1. **Paste** your text into the input box, or pick PDF and open a file (or drop it on the box). Its pages show there; choose **Select area** and drag boxes to clean only those parts
2. **Pick the source** — Paste Clean auto-detects it, or you can choose manually (Outlook, Gmail, WhatsApp, Word, PDF, Excel, Markdown)
3. **Pick the destination** — Markdown, Outlook, Gmail, Word, or WhatsApp
4. **Copy** the cleaned output

**Your text never leaves your browser.** See [Privacy](#privacy) for how to check that yourself.

## Chrome extension

To clean a paste right inside Gmail or Outlook on the web, without visiting the site, there's a Chrome extension in [`extension/`](extension/). It uses the same cleaning code. It isn't in the Chrome Web Store yet: [extension/README.md](extension/README.md) says how to load it yourself.

## Privacy

Most tools ask you to trust them. This one you can check.

**Where your text goes:** from your clipboard, into the browser tab, and back to your clipboard. The cleaning code is downloaded to your computer with the page, so your text never has to go anywhere.

**Check it yourself**

- **The easy way:** open the site, turn off your Wi-Fi, then paste something and copy the result. It still works.
- **The thorough way:** open your browser's developer tools, choose the Network tab, and paste. Nothing is sent.
- **The very thorough way:** read [`tests/privacy.test.mjs`](tests/privacy.test.mjs). It pastes an email, tries to smuggle the text out, and fails if anything gets through. It has to pass before any change goes live.

**What enforces it:** a [Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) at the top of `index.html`. It tells the browser to block background requests to every site except the visit counter, even if a bug or a bad library tried to make one. All libraries are served from this repo.

**What the site does collect:** visits, counted with [GoatCounter](https://www.goatcounter.com). It receives basic details such as the page, your screen size and the site you came from. It never receives what you paste.

**PDF files:** a PDF you open is read in your browser too. The code that reads it comes from this site the first time you open one, and the file itself goes nowhere.

**What stays in your browser:** your theme, your last destination, and how many times you've pasted.

**Pictures in emails:** they aren't loaded in the preview, because that would tell the sender's server someone had opened them. They're still included in what you copy, so the app you paste into may load them.

Found a hole in any of this? Please [open an issue](https://github.com/coder-kuttappan/pasteclean/issues).

## What It Fixes

- Outlook/Word formatting garbage (MSO styles, broken lists, `<o:p>` tags)
- Gmail wrapper cruft, and signatures if you ask
- PDF line breaks and hyphenation artifacts
- PDF files you open: columns, headings, lists, simple tables, and repeated headers, footers and page numbers, worked out from where each word sits on the page. Pick pages (such as 2-5) on long files
- Broken Hindi text in PDF files (court orders above all): the old Kruti Dev and DevLys fonts, the Aryan2 font of Government of India budget papers, and Lohit fonts with a broken text map, rebuilt from the letter shapes; Mangal, Arial Unicode MS and Sakal (Maharashtra government resolutions) from Microsoft Word, rebuilt from the font tables Word embeds in the PDF (see `tools/hindi/MANGAL.md`). The PDF's own text is a click away
- Broken Malayalam text in PDF files (Kerala PSC notices and bulletins above all): the free Meera font as LibreOffice saves it, rebuilt from the letter shapes, and the old ML-TT fonts (ML-Revathi, ML-Indulekha and the like). The PDF's own text is a click away
- Marketing email layout tables and tracking pixels
- Mojibake (UTF-8 decoded as Windows-1252)
- Zero-width characters, non-breaking spaces, extra whitespace

## Features

- **Auto-detect**: Paste Clean switches to the right source when it's sure, and suggests one when it isn't
- **Source-aware cleaning**: Each input mode has a specialized normalizer
- **Destination-aware formatting**: Output is styled for the target app (inline CSS for email clients, WhatsApp-native formatting, clean Markdown)
- **Font/size overrides**: Customize font family and size for Word, Outlook, and Gmail output
- **Dark mode**: Follows system preference with manual toggle
- **No backend**: Pure client-side HTML/CSS/JS, no build step

## Tech Stack

- Vanilla HTML/CSS/JS (single file)
- [marked.js](https://marked.js.org/) — Markdown to HTML (all libraries are kept in `lib/`, unmodified)
- [Turndown](https://github.com/mixmark-io/turndown) — HTML to Markdown
- [turndown-plugin-gfm](https://github.com/mixmark-io/turndown/tree/master/packages/turndown-plugin-gfm) — GFM table support
- [PDF.js](https://github.com/mozilla/pdf.js) — reads PDF files you open, in the browser; only downloaded when someone opens one
- [indic-pdf-repair](https://github.com/coder-kuttappan/indic-pdf-repair) — rebuilds broken Hindi and Malayalam text in PDFs; made for PasteClean, and only downloaded when someone opens a PDF. It includes [legacy-fonts-to-unicode](https://github.com/osamamumtaz01/legacy-fonts-to-unicode) for Kruti Dev

## License

MIT
