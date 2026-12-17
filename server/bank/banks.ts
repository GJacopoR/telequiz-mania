import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildCatena, buildQuiz, type Bank, type ContentFile } from './rules';

const CONTENT_DIR = join(import.meta.dirname, '../content');
const OUTPUT_DIR = join(import.meta.dirname, '../src/bank');

function readContent(game: string): { files: ContentFile[]; errors: string[] } {
  const errors: string[] = [];
  const names = readdirSync(join(CONTENT_DIR, game)).filter((name) => name.endsWith('.json')).sort();
  const files = names.flatMap((name) => {
    try {
      return [{ name, data: JSON.parse(readFileSync(join(CONTENT_DIR, game, name), 'utf8')) }];
    } catch (error) {
      errors.push(`${name}: ${(error as Error).message}`);
      return [];
    }
  });
  return { files, errors };
}

function build(game: string, buildBank: (files: ContentFile[]) => Bank<unknown>) {
  const { files, errors } = readContent(game);
  const bank = errors.length > 0 ? { items: [], errors } : buildBank(files);
  return { game, path: join(OUTPUT_DIR, `${game}.json`), ...bank };
}

export const buildBanks = () => [build('quiz', buildQuiz), build('catena', buildCatena)];
