// PasteClean's service worker. It wakes only when someone presses the shortcut
// or picks the menu item, and then:
//   1. checks the tab is Gmail or Outlook on the web (nothing runs anywhere else),
//   2. asks the hidden extension page to read and clean the clipboard,
//   3. puts the result where the cursor is, through insert.js.
// No network requests, no storage, no analytics.

importScripts('sites.js');

const MENU = 'pasteclean-paste';
const SITE_PATTERNS = PasteCleanSites.PATTERNS;

chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({
        id: MENU,
        title: 'Paste cleaned (PasteClean)',
        contexts: ['editable'],
        documentUrlPatterns: SITE_PATTERNS,
    });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === MENU && tab) pasteInto(tab, info.frameId ?? 0);
});

chrome.commands.onCommand.addListener((command, tab) => {
    if (command === 'paste-clean' && tab) pasteInto(tab, 0);
});

// A short message on the extension's button, for tabs where nothing may run
async function flagButton(tab, title) {
    await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#b3261e' });
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({ tabId: tab.id, title });
    setTimeout(() => {
        chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(() => {});
        chrome.action.setTitle({ tabId: tab.id, title: 'PasteClean' }).catch(() => {});
    }, 6000);
}

async function cleanClipboard(destination) {
    const path = 'offscreen.html';
    const open = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [chrome.runtime.getURL(path)] });
    if (!open.length) {
        await chrome.offscreen.createDocument({
            url: path,
            reasons: ['CLIPBOARD'],
            justification: 'Read the clipboard when you ask PasteClean to paste, so it can be cleaned.',
        });
    }
    try {
        return await chrome.runtime.sendMessage({ target: 'pasteclean-offscreen', destination });
    } finally {
        // Nothing stays open between pastes
        await chrome.offscreen.closeDocument().catch(() => {});
    }
}

// One paste at a time: pressing the shortcut twice must not open two hidden
// pages or close one while it's still reading
let queue = Promise.resolve();
function pasteInto(...args) {
    const run = queue.then(() => pasteNow(...args));
    queue = run.catch(() => {});
    return run;
}

async function pasteNow(tab, frameId, destination = PasteCleanSites.destinationFor(tab.url)) {
    if (!destination) {
        await flagButton(tab, 'PasteClean only pastes in Gmail and Outlook on the web.');
        return { ok: false, reason: 'not-a-mail-site' };
    }
    const target = { tabId: tab.id, frameIds: [frameId] };
    let result;
    try {
        result = await cleanClipboard(destination);
    } catch {
        result = { ok: false, reason: 'clean-failed' };
    }
    try {
        await chrome.scripting.executeScript({ target, files: ['insert.js'] });
        const [{ result: outcome }] = await chrome.scripting.executeScript({
            target,
            func: (r, d) => globalThis.__pasteCleanInsert(r, d),
            args: [result, destination],
        });
        return outcome;
    } catch {
        await flagButton(tab, 'PasteClean could not reach this page. Nothing was pasted, and your clipboard is unchanged.');
        return { ok: false, reason: 'no-access' };
    }
}

// For the tests, which can't press a browser shortcut
globalThis.__pasteCleanPasteInto = pasteInto;
