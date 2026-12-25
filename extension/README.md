# PasteClean for Gmail and Outlook

Paste copied text into Gmail or Outlook on the web without the junk formatting,
without visiting [pasteclean.coderkuttappan.com](https://pasteclean.coderkuttappan.com).
Copy, click into your email, press **Alt+Shift+V**. That's it.

It uses the site's own cleaning code, so you get exactly what the site would give
you for that app. Your text never leaves your browser.

## Load it in your own Chrome

1. Download this repository: on GitHub, choose **Code**, then **Download ZIP**, and unzip it.
   (Or `git clone https://github.com/coder-kuttappan/pasteclean`.)
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Choose **Load unpacked** and pick the `extension` folder inside the download.
5. PasteClean appears in the list. To keep its button in view, click the puzzle-piece
   icon in Chrome's toolbar and pin **PasteClean**.
6. Open Gmail or Outlook on the web (outlook.office.com, outlook.live.com,
   outlook.office365.com or outlook.cloud.microsoft) and reload the tab once.
7. Copy something from Outlook, Word, Excel, a PDF or a web page.
8. Click into an email where you want the text and press **Alt+Shift+V**, or right-click
   and choose **Paste cleaned (PasteClean)**.
9. A yellow note at the bottom says what happened. **Ctrl+Z** (**⌘Z** on a Mac) undoes the paste.

To change the shortcut, open `chrome://extensions/shortcuts`. If Alt+Shift+V does
nothing, another extension or program may have it: pick another one there.

To update after changing the code, press the reload arrow on PasteClean's card in
`chrome://extensions`, then reload the Gmail or Outlook tab.

## Without the shortcut

Copy something, click the PasteClean button, then paste with Ctrl+V (⌘V on a Mac).

## What it does, and doesn't

- It works only in Gmail and Outlook on the web. Anywhere else it does nothing and
  shows a red **!** on its button.
- It reads the clipboard only when you click its button, press the shortcut or pick
  the menu item.
- Clicking its button replaces your clipboard with the cleaned version, ready to
  paste anywhere. The shortcut and menu never change your clipboard. If cleaning or pasting fails, nothing is pasted
  and your clipboard is as it was, so an ordinary Ctrl+V still works.
- It never reads the email you're writing or replying to.
- If cleaning would lose a number, or most of the words, it pastes nothing and says so.
  If it leaves out a few words the site treats as clutter (such as Gmail's "to me"
  line), the note names them.
- Pictures that were in what you copied stay in, and the email loads them, just as
  with an ordinary paste. Tracking pixels (2px or smaller) are removed.

## For developers

- `cleaner.js` and `lib/` are **generated** from `../index.html` and `../lib/` by
  `node tools/extension/build.mjs`. Don't edit them: change `index.html` and run the
  script. `tests/extension-sync.test.mjs` fails if they're out of date, or if the
  extension's output differs from the site's for any test case.
- `pipeline.js` is the site's `runPipeline` without the page, plus the filter that
  makes HTML safe to insert.
- `background.js` handles the shortcut and menu; `offscreen.js` reads and cleans the
  clipboard in a hidden extension page; `insert.js` puts the result at the cursor.
- `tests/extension.test.mjs` loads the extension into Chromium and pastes into local
  pages that behave like Gmail's and Outlook's editors. It needs Chromium or Chrome
  for Testing (Google Chrome no longer loads extensions from the command line) and
  overwrites the clipboard, so locally run it with
  `CLIPBOARD_TESTS=1 PASTECLEAN_EXTENSION_CHROME=/path/to/chrome-for-testing npm test`.

See [PRIVACY.md](PRIVACY.md) for the privacy policy and [STORE.md](STORE.md) for draft
Chrome Web Store text.
