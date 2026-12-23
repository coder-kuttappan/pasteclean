// Usage: node run-paste.mjs REPO PDFIUM.json OUT.jsonl
// Today's route: the text a PDF viewer copies, pasted into PasteClean with PDF
// as the source. Records the Markdown the page builds from it.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const [repo, texts, out] = process.argv.slice(2);
const data = JSON.parse(await readFile(texts, 'utf8'));
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.route(/^https?:/, r => r.abort());
await page.goto(new URL(`file://${repo}/index.html`).href);
const lines = [];
for (const [file, text] of Object.entries(data)) {
    if (text == null) { lines.push(JSON.stringify({ file, error: 'unreadable' })); continue; }
    const md = await page.evaluate(async plain => {
        clearAll();
        const input = document.getElementById('input');
        input.value = plain;
        const data = new DataTransfer();
        data.setData('text/plain', plain);
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
        await new Promise(r => setTimeout(r, 20));
        setInputMode('pdf');
        return intermediateMarkdown;
    }, text);
    lines.push(JSON.stringify({ file, markdown: md }));
}
await writeFile(out, lines.join('\n') + '\n');
await browser.close();
