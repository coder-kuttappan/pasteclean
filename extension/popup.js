// Clicking the PasteClean button cleans what's on the clipboard and puts the
// result back, ready for an ordinary paste. This is the only part of the
// extension that changes the clipboard, and it leaves it alone if cleaning
// would lose numbers or most of the words.
(function () {
    const mac = /Mac/.test(navigator.platform);
    const PASTE = mac ? '⌘V' : 'Ctrl+V';
    const APP = { gmail: 'Gmail', outlook: 'Outlook' };
    const FAILED = {
        'empty': 'Your clipboard has no text to clean. Nothing changed.',
        'would-lose-text': 'Cleaning this would lose some words or numbers, so your clipboard is unchanged.',
        'clipboard-unreadable': "I couldn't read the clipboard. Nothing changed.",
    };

    function writeClipboard(result) {
        const put = e => {
            e.preventDefault();
            if (result.html) e.clipboardData.setData('text/html', result.html);
            e.clipboardData.setData('text/plain', result.html ? result.plain : result.text);
        };
        document.addEventListener('copy', put, { once: true });
        const ran = document.execCommand('copy');
        document.removeEventListener('copy', put);
        return ran;
    }

    async function run() {
        const status = document.getElementById('status');
        let text;
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            // Outside Gmail and Outlook, Gmail's format pastes well almost anywhere
            const destination = PasteCleanSites.destinationFor(tab?.url) || 'gmail';
            const result = PasteCleanOffscreen.cleanClipboard(destination);
            if (!result.ok) text = FAILED[result.reason] || 'Something went wrong. Your clipboard is unchanged.';
            else if (!writeClipboard(result)) text = "I couldn't change the clipboard. Nothing changed.";
            else {
                text = `Cleaned${PasteCleanSites.destinationFor(tab?.url) ? ` for ${APP[destination]}` : ''}. Press ${PASTE} to paste.`;
                if (result.dropped?.length) text += ` Left out as clutter: ${result.dropped.join(', ')}${result.droppedCount > result.dropped.length ? ', …' : ''}.`;
            }
        } catch (e) {
            text = FAILED[e.message] || 'Something went wrong. Your clipboard is unchanged.';
        }
        status.textContent = text;
    }

    run();
})();
