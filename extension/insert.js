// Runs in the Gmail or Outlook tab, only when someone asks PasteClean to paste.
// It puts already-cleaned text where the cursor is and says what happened. It
// never reads the email being written: it looks only at which box has the
// cursor and whether the paste went in.
(function () {
    if (globalThis.__pasteCleanInsert) return;

    const APP = { gmail: 'Gmail', outlook: 'Outlook' };
    const SOURCE = { outlook: 'Outlook', word: 'Word', gmail: 'Gmail', excel: 'Excel', whatsapp: 'WhatsApp' };
    const UNDO = /Mac/.test(navigator.platform) ? '⌘Z' : 'Ctrl+Z';

    const FAILED = {
        'empty': "Your clipboard has no text to paste. Nothing changed.",
        'would-lose-text': "Cleaning this would lose some of the words or numbers, so I pasted nothing. Your clipboard is unchanged: paste it the usual way.",
        'clipboard-unreadable': "I couldn't read the clipboard. Nothing was pasted, and your clipboard is unchanged.",
        'clean-failed': "Something went wrong while cleaning. Nothing was pasted, and your clipboard is unchanged.",
        'no-editor': "Click where you want the text first, then try again. Nothing was pasted.",
        'not-inserted': "This box didn't take the paste. Nothing was pasted, and your clipboard is unchanged.",
    };

    // A small note at the bottom of the page, in its own sealed box so the
    // page's styles can't change it and it can't change the page
    function say(text) {
        document.getElementById('pasteclean-note')?.remove();
        const host = document.createElement('div');
        host.id = 'pasteclean-note';
        const root = host.attachShadow({ mode: 'closed' });
        const note = document.createElement('div');
        note.setAttribute('role', 'status');
        note.textContent = text;
        Object.assign(host.style, { position: 'fixed', left: '50%', bottom: '24px', transform: 'translateX(-50%)', zIndex: '2147483647', pointerEvents: 'none' });
        Object.assign(note.style, {
            maxWidth: '420px', padding: '10px 14px', background: '#ffd400', color: '#151515', border: '3px solid #151515',
            font: '14px/1.4 system-ui, sans-serif', boxShadow: '4px 4px 0 #151515',
        });
        root.append(note);
        document.documentElement.append(host);
        setTimeout(() => host.remove(), 6000);
    }

    // The box with the cursor, looking inside same-site frames
    function focusedEditor() {
        let doc = document, el = doc.activeElement;
        while (el?.tagName === 'IFRAME') {
            try { doc = el.contentDocument; el = doc?.activeElement; } catch { return null; }
        }
        if (!el || !doc) return null;
        if (el.isContentEditable) return { el, doc, rich: true };
        if (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|email|url)$/i.test(el.type || 'text'))) {
            return el.readOnly || el.disabled ? null : { el, doc, rich: false };
        }
        return null;
    }

    // Whether the box changed, from a list of changes the browser keeps. This
    // never looks at what the box says.
    function watch(el) {
        const observer = new MutationObserver(() => {});
        observer.observe(el, { childList: true, characterData: true, subtree: true });
        let changed = false;
        return {
            changed: () => (changed ||= observer.takeRecords().length > 0),
            stop: () => observer.disconnect(),
        };
    }
    const wait = ms => new Promise(r => setTimeout(r, ms));

    async function insert(editor, result) {
        const { el, doc, rich } = editor;
        if (!rich) {
            // A plain box (a subject line, say): its own undo covers this. The
            // box announces the change, so its words needn't be read to know.
            let changed = false;
            const seen = () => { changed = true; };
            el.addEventListener('input', seen);
            doc.execCommand('insertText', false, result.plain);
            el.removeEventListener('input', seen);
            return changed ? 'text' : null;
        }
        const watcher = watch(el);
        try {
            // First let the editor handle it as a paste, the way it handles
            // Ctrl+V, so its own undo and tidying apply
            const data = new DataTransfer();
            data.setData('text/html', result.html);
            data.setData('text/plain', result.plain);
            const sel = doc.getSelection();
            const at = sel?.anchorNode && el.contains(sel.anchorNode) ? sel.anchorNode : el;
            const target = at.nodeType === 1 ? at : at.parentElement;
            const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true, composed: true });
            target.dispatchEvent(event);
            if (event.defaultPrevented) {
                // The editor took it. Give it a moment to put the text in.
                for (let i = 0; i < 10 && !watcher.changed(); i++) await wait(50);
                if (watcher.changed()) return 'paste-event';
            }
            // Nobody took it: insert it the way the browser would, which Ctrl+Z
            // undoes. (Called from an extension, execCommand can report false
            // even when it worked, so the change list decides.)
            doc.execCommand('insertHTML', false, result.html);
            return watcher.changed() ? 'insert-html' : null;
        } finally {
            watcher.stop();
        }
    }

    globalThis.__pasteCleanInsert = async (result, destination) => {
        if (!result?.ok) {
            say(FAILED[result?.reason] || FAILED['clean-failed']);
            return { ok: false, reason: result?.reason || 'clean-failed' };
        }
        const editor = focusedEditor();
        if (!editor) { say(FAILED['no-editor']); return { ok: false, reason: 'no-editor' }; }
        let how = null;
        try { how = await insert(editor, result); } catch { how = null; }
        if (!how) { say(FAILED['not-inserted']); return { ok: false, reason: 'not-inserted' }; }
        const from = SOURCE[result.source];
        let note = result.usedPlain ? 'That formatting was beyond saving, so I pasted just the words.'
            : from ? `Pasted, minus the ${from} junk.` : 'Pasted clean.';
        if (result.dropped?.length) note += ` Left out ${result.droppedCount === 1 ? 'a word' : `${result.droppedCount} words`} the cleaning treats as clutter (${result.dropped.join(', ')}${result.droppedCount > result.dropped.length ? ', …' : ''}).`;
        say(`${note} ${UNDO} undoes it.`);
        return { ok: true, how, destination: APP[destination] };
    };
})();
