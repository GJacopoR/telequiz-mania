import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { JsonStore } from './json-store';

// Undefined if the file does not exist. Throws if it cannot be read.
export function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

// A crash while writing must not ruin the previous file.
export function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(value), { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
}

export const jsonFile = (path: string): JsonStore => ({
  name: path,
  read: () => readJson(path),
  write: (value) => writeJson(path, value),
  remove: () => rmSync(path, { force: true }),
});
