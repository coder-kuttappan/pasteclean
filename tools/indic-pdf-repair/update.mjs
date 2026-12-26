// Copies the Hindi and Malayalam PDF repair (the indic-pdf-repair package)
// into lib/indic-pdf-repair-<version>/, unmodified, and points index.html at it.
//
//   node tools/indic-pdf-repair/update.mjs PATH_TO_CHECKOUT
//
// The checkout must have no uncommitted changes. Only the files npm would
// publish are copied, and the commit they came from is written to SOURCE.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const from = process.argv[2] && resolve(process.argv[2]);
if (!from) { console.error('Usage: node tools/indic-pdf-repair/update.mjs PATH_TO_CHECKOUT'); process.exit(1); }
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: from, encoding: 'utf8' }).trim();
const { name, version } = JSON.parse(await readFile(resolve(from, 'package.json'), 'utf8'));
if (name !== 'indic-pdf-repair') { console.error(`That is ${name}, not indic-pdf-repair`); process.exit(1); }
if (run('git', 'status', '--porcelain')) { console.error('The checkout has uncommitted changes'); process.exit(1); }

const root = fileURLToPath(new URL('../../', import.meta.url));
const page = resolve(root, 'index.html');
const html = await readFile(page, 'utf8');
const line = /const INDIC_REPAIR_DIR = '[^']*';/;
if (!line.test(html)) { console.error('INDIC_REPAIR_DIR is not in index.html'); process.exit(1); }

// What npm would publish, less anything git doesn't know about
const known = new Set(run('git', 'ls-files').split('\n'));
const [{ files }] = JSON.parse(run('npm', 'pack', '--dry-run', '--json', '--ignore-scripts'));
const stray = files.filter(f => !known.has(f.path));
if (stray.length) { console.error('Not in git: ' + stray.map(f => f.path).join(', ')); process.exit(1); }

// Build the new copy beside the old one, which goes only once this is complete
const folder = `lib/indic-pdf-repair-${version}/`;
const fresh = resolve(root, 'lib/.indic-pdf-repair-new');
await rm(fresh, { recursive: true, force: true });
for (const { path } of files) {
    await mkdir(dirname(resolve(fresh, path)), { recursive: true });
    await cp(resolve(from, path), resolve(fresh, path));
}
await writeFile(resolve(fresh, 'SOURCE'), `https://github.com/coder-kuttappan/indic-pdf-repair ${run('git', 'rev-parse', 'HEAD')}\n`);
for (const old of await readdir(resolve(root, 'lib'))) {
    if (old.startsWith('indic-pdf-repair-')) await rm(resolve(root, 'lib', old), { recursive: true });
}
await rename(fresh, resolve(root, folder));
await writeFile(page, html.replace(line, `const INDIC_REPAIR_DIR = '${folder}';`));
console.log(`${files.length} files copied to ${folder}`);
