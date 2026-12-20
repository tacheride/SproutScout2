import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const sourceDirectory = resolve(scriptDirectory, '../../../data/source');
const checksumFile = join(sourceDirectory, 'SHA256SUMS');
const writeMode = process.argv.includes('--write');

async function listSourceFiles(directory = sourceDirectory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const paths = [];
  for (const entry of entries) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      paths.push(...(await listSourceFiles(join(directory, entry.name), relativePath)));
    } else if (
      entry.isFile() &&
      (/\.(?:csv|tsv|json|yaml|zip|txt)$/u.test(entry.name) ||
        entry.name === 'LICENSE' ||
        entry.name === 'SOURCE-README.md')
    ) {
      paths.push(relativePath);
    }
  }
  return paths.sort();
}

if (writeMode) {
  const files = await listSourceFiles();
  const entries = [];

  for (const filename of files) {
    const content = await readFile(join(sourceDirectory, ...filename.split('/')));
    const digest = createHash('sha256').update(content).digest('hex');
    entries.push(`${digest}  ${filename}`);
  }

  await writeFile(checksumFile, `${entries.join('\n')}\n`, 'utf8');
  console.log(`Wrote ${entries.length} source checksums.`);
  process.exit(0);
}

const checksums = (await readFile(checksumFile, 'utf8')).split(/\r?\n/u).filter(Boolean);

let failed = false;

for (const line of checksums) {
  const match = /^([a-f0-9]{64}) {2}([A-Za-z0-9._/-]+)$/u.exec(line);
  if (!match) {
    console.error(`Invalid checksum entry: ${line}`);
    failed = true;
    continue;
  }

  const [, expected, filename] = match;
  const segments = filename.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    console.error(`Unsafe checksum path: ${filename}`);
    failed = true;
    continue;
  }
  const content = await readFile(join(sourceDirectory, ...segments));
  const actual = createHash('sha256').update(content).digest('hex');
  if (actual !== expected) {
    console.error(`Hash mismatch: ${filename}`);
    failed = true;
  } else {
    console.log(`OK ${filename}`);
  }
}

if (failed) process.exitCode = 1;
