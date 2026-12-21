import { copyFile, mkdir, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { files } from './public-files.js';

for (const [name, source] of files) {
  const input = fileURLToPath(new URL(source, import.meta.url));
  const output = fileURLToPath(new URL('../public/' + name, import.meta.url));
  if (await realpath(input) !== input) throw new Error('Invalid site asset');
  await mkdir(dirname(output), { recursive: true });
  await copyFile(input, output);
}
