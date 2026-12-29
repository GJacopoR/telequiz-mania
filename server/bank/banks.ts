import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildCatena, buildFilo, buildLettere, buildQuiz, type Bank, type ContentFile, type Facts } from './rules';

const CONTENT_DIR = join(import.meta.dirname, '../content');
const OUTPUT_DIR = join(import.meta.dirname, '../src/bank');

function readContent(game: string): { files: ContentFile[]; errors: string[] } {
  const errors: string[] = [];
  const names = readdirSync(join(CONTENT_DIR, game), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.json'))
    .sort();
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

type Game = 'quiz' | 'catena' | 'filo' | 'lettere';

function build(game: Game, buildBank: (files: ContentFile[], excluded: string[], facts: Facts) => Bank<unknown>) {
  const { files, errors } = readContent(game);
  const bank = errors.length > 0 ? { items: [], errors } : buildBank(files, readBlacklist()[game] ?? [], readFacts());
  return { game, path: join(OUTPUT_DIR, `${game}.json`), ...bank };
}

export const FACTS_PATH = join(CONTENT_DIR, 'fatti.json');

const readFacts = (): Facts => (existsSync(FACTS_PATH) ? JSON.parse(readFileSync(FACTS_PATH, 'utf8')).facts : {});

const readBlacklist = (): Partial<Record<Game, string[]>> => {
  const path = join(CONTENT_DIR, 'blacklist.json');
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { quiz: [], catena: [] };
};

export function buildBanks() {
  const catena = build('catena', buildCatena);
  const chainWords = (catena.items as { words: string[] }[]).map((chain) => chain.words[1]);
  return [build('quiz', buildQuiz), catena, build('filo', (files, excluded) => buildFilo(files, excluded, chainWords)), build('lettere', buildLettere)];
}
