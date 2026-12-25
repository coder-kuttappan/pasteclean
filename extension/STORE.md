# Draft Chrome Web Store listing

Draft only. Nothing has been published, no developer account exists, and no fee has
been paid. Field limits are the store's as of December 2026; check them when publishing.

## Name (75 characters max)

PasteClean for Gmail and Outlook

## Summary (132 characters max)

Paste from Word, Outlook, Excel or a PDF into Gmail or Outlook web without the junk formatting. Your text never leaves your browser.

## Category

Workflow & Planning (or Productivity)

## Description

Why can't you copy from Word into Gmail without the fonts, the grey boxes and the
half-broken bullet points coming along for the ride?

PasteClean fixes it where you're typing. Copy as usual, click into your email in
Gmail or Outlook on the web, and press Alt+Shift+V (or right-click and choose
"Paste cleaned"). The text goes in clean and formatted for that app: real lists,
real tables, links that still work, and none of the hidden Office markup.

It's the cleaning from pasteclean.coderkuttappan.com, built into your browser.

What it cleans
• Outlook and Word junk: MSO styles, broken lists, <o:p> tags
• Gmail wrappers and Excel tables
• PDF line breaks and hyphenation
• Marketing email layout tables and tracking pixels
• Mojibake, zero-width characters and stray spaces
Hindi, Malayalam, Tamil and other Indian scripts, right-to-left text and emoji come
through untouched.

What it never does
• It never sends your text anywhere. There's no server, no AI service and no
  analytics. Cleaning happens on your computer.
• Only clicking its button changes your clipboard, to the cleaned version. The
  shortcut and menu never do. If something goes wrong, your clipboard is left as it was.
• It never reads the email you're writing.
• It never pastes something that has lost a number. If cleaning would, it stops
  and tells you.
• It does nothing on other websites.

Ctrl+Z undoes the paste. The shortcut can be changed at chrome://extensions/shortcuts.

Open source: https://github.com/coder-kuttappan/pasteclean

## Single purpose (for the review form)

Clean the formatting of copied text so it pastes well, either directly into Gmail or
Outlook on the web or back onto the clipboard.

## Permission justifications (for the review form)

- **activeTab:** to put the cleaned text into the tab you're using, only at the moment
  you press the shortcut or choose the menu item. No site access is requested otherwise.
- **scripting:** to run the small script that inserts the cleaned text at the cursor,
  in the tab granted by activeTab.
- **clipboardRead:** to read what you copied, only when you ask it to clean or paste.
- **clipboardWrite:** to put the cleaned text back on the clipboard when you click the button.
- **offscreen:** Chrome allows an extension to read the clipboard only from an
  offscreen document; it is opened for one paste and closed straight after.
- **contextMenus:** the "Paste cleaned" item, shown only in editable boxes in Gmail
  and Outlook on the web.
- **Remote code:** none. All code, including the marked and Turndown libraries, is
  in the package.

## Data usage (for the privacy form)

- Collects: nothing. Tick none of the data types.
- Certify: does not sell or transfer user data; does not use it for unrelated
  purposes; does not use it for creditworthiness or lending.
- Privacy policy URL: the PRIVACY.md file, published at
  https://github.com/coder-kuttappan/pasteclean/blob/main/extension/PRIVACY.md once merged.

## Pictures needed before publishing (not made yet)

- Icon: `icons/icon-128.png` (exists).
- At least one screenshot, 1280×800 or 640×400: suggest a Gmail compose window
  before and after a Word paste, made with made-up text.
- Optional small promo tile, 440×280.
