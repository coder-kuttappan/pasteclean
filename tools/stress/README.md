# Stress test

Runs thousands of public emails through every destination and counts what goes
wrong. It's for finding new failures; the cases it finds go into
`tests/cases.mjs` as small made-up samples, which run on every pull request.

## Run it

```sh
npm install --ignore-scripts
tools/stress/download.sh ../stress-data          # about 30 MB, outside the repo
python3 -I tools/stress/extract.py ../stress-data/real.json ../stress-data/repos ../stress-data/mbox
node tools/stress/stress.mjs "$PWD" ../stress-data/real.json ../stress-data/out.json
python3 -I tools/stress/analyze.py ../stress-data/out.json ../stress-data/real.json
```

Add `--copied` to `stress.mjs` to send each email through Chrome's real
clipboard first (select all, copy, paste), which is closer to copying from web
mail. Add `--limit 200` for a quick run. `analyze.py ... --examples lost-run 10`
lists the smallest emails behind one kind of failure.

## What it checks

For each email and destination: words lost, words reordered, lines merged,
quotes lost, list items or nesting lost, and table cells lost. Text a person
can't see (scripts, hidden elements) isn't counted.

## Safety

- The downloaded emails are real and contain real names and addresses. Keep
  them outside the repo, and never commit them or paste them into a test.
  To turn one into a test, cut it to the smallest piece that fails and replace
  every name, address and sentence with invented ones.
- Emails are shown with scripts off, inside a sandboxed frame, and every
  request that isn't to the local test server is blocked.
- Nothing leaves the machine.

## Sources

- [mailgun/talon](https://github.com/mailgun/talon) test fixtures (Apache-2.0)
- [jstedfast/MimeKit](https://github.com/jstedfast/MimeKit) test data (MIT)
- [zapier/email-reply-parser](https://github.com/zapier/email-reply-parser) fixtures (MIT)
- Python mailing list archives at [mail.python.org](https://mail.python.org/archives/):
  python-dev, numpy-discussion, scipy-dev, distutils-sig, typing-sig
