import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAMES, type GameMode, type PlayableGameId } from '@telequiz/shared';
import { JOKES, introLine } from '../src/presenter';

// The presenter's old name, spelled in pieces so that this file does not contain it.
const OLD_NAME = new RegExp(`\\b${['Gi', 'gi'].join('')}\\b`, 'i');
const ROOT = join(import.meta.dirname, '../..');
const BINARY = /\.(png|ico|jpg|webp|woff2?)$/;

const files = () =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((file) => file && !BINARY.test(file) && existsSync(join(ROOT, file)));

describe('the presenter is only called Telio', () => {
  it('in every file of the repository', () => {
    const found = files().filter((file) => OLD_NAME.test(readFileSync(join(ROOT, file), 'utf8')));
    expect(found).toEqual([]);
  });

  it('in the built app, when there is one', () => {
    const dist = join(ROOT, 'client/dist');
    const built = existsSync(dist) ? readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(js|html|json|webmanifest)$/.test(f)) : [];
    expect(built.filter((file) => OLD_NAME.test(readFileSync(join(dist, file), 'utf8')))).toEqual([]);
  });

  it('in what he says', () => {
    const ids = GAMES.filter((g) => g.available).map((g) => g.id as PlayableGameId);
    const lines = [...JOKES];
    for (const gameId of ids) {
      for (const mode of ['solo', 'squadre'] as GameMode[]) {
        lines.push(introLine({ id: 1, kind: 'opening', gameId, lineup: null, number: null, isTimed: true, isRace: true, isFirst: true, isKnown: false }, mode));
        lines.push(introLine({ id: 1, kind: 'opening', gameId, lineup: ids, number: null, isTimed: true, isRace: true, isFirst: true, isKnown: false }, mode));
        lines.push(introLine({ id: 1, kind: 'rules', gameId, lineup: null, number: 2, isTimed: true, isRace: true, isFirst: true, isKnown: false }, mode));
      }
    }
    expect(lines.filter((line) => OLD_NAME.test(line))).toEqual([]);
    expect(lines.filter((line) => /Telio/.test(line)).length).toBeGreaterThan(0);
  });
});
