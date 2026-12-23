// What the site does when someone pastes, without the page around it: pick the
// source the way the site does on its own, clean, and format for the app being
// written in. tests/extension-sync.test.mjs checks that the result is exactly
// what the site gives for every test case, so a change to the site's pipeline
// that isn't made here fails the build.
(function () {
    const core = globalThis.PasteCleanCore;
    const FORMATTERS = {
        markdown: core.formatMarkdown, outlook: core.formatOutlook, gmail: core.formatGmail,
        word: core.formatWord, whatsapp: core.formatWhatsApp,
    };
    const letters = t => (t.match(/[\p{L}\p{N}]/gu) || []).length;

    // The site switches source on its own only when it's sure, and otherwise
    // stays on General (autoSwitchSource in index.html)
    function pickSource(html, plain) {
        const detected = core.detectSource(html, plain);
        return detected && core.isSureSource(detected, html, plain) ? detected : 'general';
    }

    // runPipeline in index.html, for one source and destination
    function clean(html, plain, destination, source = pickSource(html, plain)) {
        let md;
        switch (source) {
            case 'outlook': case 'word':
                md = html ? core.normalizeMSO(html, source) : core.normalizePlain(plain); break;
            case 'gmail':
                md = html ? core.normalizeGmail(html) : core.normalizePlain(plain); break;
            case 'pdf':
                md = html && core.hasSignificantHtml(html)
                    ? core.normalizePDF(core.htmlToMarkdown(core.cleanEmailHtml(html)), { fromHtml: true })
                    : core.normalizePDF(plain);
                break;
            case 'excel': md = core.normalizeExcel(html, plain); break;
            case 'whatsapp': md = core.normalizeWhatsApp(plain, { names: null, times: false }); break;
            case 'markdown': md = core.normalizeMarkdownInput(plain); break;
            default:
                md = html && core.hasSignificantHtml(html) ? core.normalizeHtmlGeneral(html) : core.normalizePlain(plain);
        }
        let usedPlain = false;
        if (html && ['general', 'gmail', 'outlook', 'word', 'pdf'].includes(source) && letters(md) < letters(plain) / 3) {
            md = core.normalizePlain(plain);
            usedPlain = true;
        }
        const out = md ? FORMATTERS[destination](md) : { text: '', html: null };
        return { source, markdown: md, text: out.text, html: out.html || '', usedPlain };
    }

    // ---------------------------------------------------------------------
    // Before anything goes into someone's email: only plain formatting tags
    // and attributes survive. No scripts, frames, forms, event handlers, or
    // links other than web, mail and phone. Pictures stay only if they come from
    // the web and aren't tracking pixels (a size of 2px or less).
    // ---------------------------------------------------------------------
    const TAGS = new Set(['P', 'DIV', 'SPAN', 'BR', 'HR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'SUB', 'SUP',
        'CODE', 'PRE', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
        'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'CAPTION', 'A', 'IMG']);
    const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'FRAME', 'FRAMESET', 'OBJECT', 'EMBED', 'APPLET', 'FORM',
        'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'OPTION', 'LINK', 'META', 'BASE', 'TEMPLATE', 'SVG', 'MATH',
        'NOSCRIPT', 'AUDIO', 'VIDEO', 'SOURCE', 'TRACK', 'CANVAS', 'DIALOG', 'PORTAL']);
    const ATTRS = { '*': ['style', 'dir', 'lang', 'title'], A: ['href'], IMG: ['src', 'alt', 'width', 'height'],
        TD: ['colspan', 'rowspan', 'align'], TH: ['colspan', 'rowspan', 'align'], OL: ['start', 'type'] };
    const safeUrl = (url, schemes) => {
        try { return schemes.includes(new URL(url.trim()).protocol); } catch { return false; }
    };
    // Inline styles: no url(), expression() or anything that loads or runs
    const safeStyle = s => !/url\s*\(|expression\s*\(|javascript:|@import|behavio(u)?r\s*:|-moz-binding|\\/i.test(s);
    const tiny = img => ['width', 'height'].some(a => {
        const v = img.getAttribute(a) ?? img.style[a];
        return v !== '' && v != null && parseFloat(v) <= 2;
    });

    function sanitizeForInsert(html) {
        const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
        const walk = parent => {
            for (const el of [...parent.children]) {
                const tag = el.tagName.toUpperCase();
                if (DROP.has(tag) || (tag === 'IMG' && (!safeUrl(el.getAttribute('src') || '', ['https:', 'http:']) || tiny(el)))) {
                    el.remove();
                    continue;
                }
                walk(el);
                if (!TAGS.has(tag)) {
                    el.replaceWith(...el.childNodes); // keep the words, lose the tag
                    continue;
                }
                const allowed = [...ATTRS['*'], ...(ATTRS[tag] || [])];
                for (const { name, value } of [...el.attributes]) {
                    const keep = allowed.includes(name)
                        && !(name === 'href' && !safeUrl(value, ['https:', 'http:', 'mailto:', 'tel:']))
                        && !(name === 'style' && !safeStyle(value));
                    if (!keep) el.removeAttribute(name);
                }
                if (tag === 'A') { el.setAttribute('rel', 'noopener noreferrer'); el.setAttribute('target', '_blank'); }
            }
        };
        walk(doc.body);
        // Comments can hide conditional markup for old Outlook
        const comments = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
        const found = [];
        while (comments.nextNode()) found.push(comments.currentNode);
        found.forEach(c => c.remove());
        return doc.body.innerHTML;
    }

    // The text of some HTML as a reader sees it: blocks, cells and line breaks
    // keep their words apart, which textContent alone doesn't
    const INLINE = /^(A|ABBR|B|BDI|BDO|CITE|CODE|DATA|DFN|EM|FONT|I|KBD|MARK|Q|S|SAMP|SMALL|SPAN|STRIKE|STRONG|SUB|SUP|TIME|TT|U|VAR|WBR|DEL|INS|O:P)$/;
    function textOf(html) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        doc.querySelectorAll('script, style, head, title').forEach(e => e.remove());
        const out = [];
        const walk = node => {
            for (const n of node.childNodes) {
                if (n.nodeType === 3) out.push(n.data);
                else if (n.nodeType === 1) {
                    const block = !INLINE.test(n.tagName.toUpperCase());
                    if (block) out.push('\n');
                    // A numbered list shows its numbers, so they count as text
                    if (n.tagName === 'LI' && n.parentElement?.tagName === 'OL') {
                        const list = n.parentElement;
                        out.push(`${(parseInt(list.getAttribute('start'), 10) || 1) + [...list.children].filter(c => c.tagName === 'LI').indexOf(n)}. `);
                    }
                    walk(n);
                    if (block) out.push('\n');
                }
            }
        };
        walk(doc.body);
        return out.join('');
    }

    // Words and numbers in the cleaned result, for the check that nothing went
    // missing. Spacing and formatting marks don't count.
    const words = t => (t.normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu) || []);

    globalThis.PasteCleanPipeline = { pickSource, clean, sanitizeForInsert, letters, words, textOf };
})();
