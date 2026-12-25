// Reads the clipboard and cleans it, in a hidden page that belongs to the
// extension or in its popup. The clipboard is read once per request. Only the
// popup writes it (popup.js).
(function () {
    const P = globalThis.PasteCleanPipeline;

    // Paste into a box nobody sees, and take what the clipboard offered before
    // the browser changes it
    function readClipboard() {
        const box = document.getElementById('catch');
        let got = null;
        const take = e => {
            e.preventDefault();
            got = { html: e.clipboardData.getData('text/html') || '', plain: e.clipboardData.getData('text/plain') || '' };
        };
        box.addEventListener('paste', take, { once: true });
        box.focus();
        const ran = document.execCommand('paste');
        box.removeEventListener('paste', take);
        box.textContent = '';
        if (!ran || !got) throw new Error('clipboard-unreadable');
        return got;
    }

    // The words and numbers a destination would show, for the check below
    // Link addresses count too: a number in a pasted address must survive
    const shownText = (html, text) => {
        if (!html) return text;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return [P.textOf(html), ...[...doc.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))].join('\n');
    };

    // Never paste something that has lost or changed numbers, or most of its
    // words. The site deliberately drops some things (Gmail's "to me" line,
    // tracking pixels, invisible text), so a few dropped words are allowed, but
    // the person is told which ones. Every number must come through as often as
    // it went in.
    const NUMBERS_ONLY = /^[\p{N}]+$/u;
    function lostWords(plain, shown) {
        const count = list => list.reduce((m, w) => m.set(w, (m.get(w) || 0) + 1), new Map());
        const before = P.words(globalThis.PasteCleanCore.fixMojibake(plain)).map(w => w.toLowerCase());
        const after = count(P.words(shown).map(w => w.toLowerCase()));
        const missingNumbers = [], dropped = [];
        for (const [w, n] of count(before)) {
            const have = after.get(w) || 0;
            if (/\p{N}/u.test(w) && have < n) missingNumbers.push(w);
            else if (!have) dropped.push(w);
        }
        const kept = before.filter(w => after.has(w)).length;
        return { missingNumbers, dropped, keptShare: before.length ? kept / before.length : 1 };
    }

    // Below this share of words kept, nothing is pasted
    const MIN_KEPT = 0.6;

    function cleanClipboard(destination, given) {
        const { html, plain: rawPlain } = given || readClipboard();
        const plain = rawPlain || (html ? P.textOf(html) : '');
        if (!plain.trim()) return { ok: false, reason: 'empty' };
        const result = P.clean(html, plain, destination);
        const safeHtml = result.html ? P.sanitizeForInsert(result.html) : '';
        const shown = shownText(safeHtml, result.text);
        const check = lostWords(plain, shown);
        if (!shown.trim() || check.missingNumbers.length || check.keptShare < MIN_KEPT) {
            return { ok: false, reason: 'would-lose-text', missingNumbers: check.missingNumbers.slice(0, 5), keptShare: check.keptShare };
        }
        return { ok: true, html: safeHtml, text: result.text, plain: (safeHtml ? P.textOf(safeHtml) : result.text).split('\n').map(l => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim(), source: result.source, usedPlain: result.usedPlain,
            dropped: check.dropped.filter(w => !NUMBERS_ONLY.test(w)).slice(0, 6), droppedCount: check.dropped.length };
    }

    globalThis.PasteCleanOffscreen = { cleanClipboard, lostWords, shownText, MIN_KEPT };

    // The popup loads this file too; only the hidden page answers the shortcut
    if (globalThis.chrome?.runtime?.onMessage && location.pathname.endsWith('/offscreen.html')) {
        chrome.runtime.onMessage.addListener((msg, sender, reply) => {
            if (msg?.target !== 'pasteclean-offscreen' || sender.id !== chrome.runtime.id) return;
            try {
                reply(cleanClipboard(msg.destination));
            } catch (e) {
                reply({ ok: false, reason: e.message === 'clipboard-unreadable' ? 'clipboard-unreadable' : 'clean-failed' });
            }
        });
    }
})();
