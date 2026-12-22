import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const PAGE = new URL('../index.html', import.meta.url).href;
let browser, page;
before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
after(() => browser?.close());
beforeEach(async () => {
    await page?.close();
    page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.route(/goatcounter|gc\.zgo\.at/, r => r.abort());
    await page.goto(PAGE);
});

const remark = (plain, html = '') => page.evaluate(async ([plain, html]) => {
    const data = new DataTransfer();
    if (html) data.setData('text/html', html);
    data.setData('text/plain', plain);
    const input = document.getElementById('input');
    input.value = plain;
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
    await new Promise(r => setTimeout(r, 40));
    return document.getElementById('remark').textContent;
}, [plain, html]);
const word = n => '<html xmlns:o="urn:schemas-microsoft-com:office:office"><meta name=ProgId content=Word.Document>' + '<p style="margin:0">Hi</p>'.repeat(n) + '</html>';
const lists = path => page.evaluate(p => p.split('.').reduce((o, k) => o[k], REMARKS), path);
const matches = (lines, text) => lines.some(l => new RegExp('^' + l.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '.+') + '$').test(text));

test('he reacts to the amount, with the right count', async () => {
    for (const [n, level] of [[1, 'few'], [14, 'few'], [15, 'some'], [99, 'some'], [100, 'lots'], [1200, 'lots']]) {
        const text = await remark('Hi '.repeat(n), word(n));
        assert.ok(matches(await lists(`word.${level}`), text), `${n}: ${text}`);
    }
});
test('five pastes in a row never repeat the previous line', async () => {
    let last = '';
    for (let i = 0; i < 5; i++) {
        const text = await remark('Hi '.repeat(20), word(20));
        assert.notEqual(text, last);
        last = text;
    }
});
test('the line stays put while options change', async () => {
    const text = await remark('Hi '.repeat(20), word(20));
    await page.click('#out-gmail');
    assert.equal(await page.textContent('#remark'), text);
});
test('only mentions WhatsApp times if there were any', async () => {
    assert.ok(matches(await lists('whatsappNoTimes'), await remark('[10:32, 22/12/2026] Asha: Hi')));
    await page.click('#keep-times');
    assert.ok(matches(await lists('whatsappTimes'), await page.textContent('#remark')));
    await page.click('#in-whatsapp');
    assert.ok(matches(await lists('whatsapp'), await remark('*Hi* there')));
});
test('every line fits its bubble and has no unknown placeholders', async () => {
    const problems = await page.evaluate(() => {
        const all = o => Array.isArray(o) ? o : Object.values(o).flatMap(all);
        const foot = document.querySelector('.to .foot'), bad = [];
        document.getElementById('btn-copy').textContent = 'Copy for WhatsApp';
        for (const line of all(REMARKS)) {
            const text = line.replace('{junk}', '1,204 bits of hidden formatting').replace('{n}', '1,204 bits').replace('{app}', 'WhatsApp');
            if (/[{}]/.test(text)) bad.push('placeholder: ' + line);
            say(text);
            if (foot.offsetHeight > 112) bad.push(`${foot.offsetHeight}px: ${line}`);
        }
        return { bad, count: all(REMARKS).length };
    });
    console.log('lines:', problems.count);
    assert.deepEqual(problems.bad, []);
});
