import type { PlayableGameId } from '@telequiz/shared';
import { readJson, writeJson } from './json-file';

const areIds = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string');

// Questions and chains reported as wrong from the host screen. They are never drawn again, and `npm run bank:build` leaves them out.
export class Blacklist {
  private readonly ids: Record<PlayableGameId, Set<string>> = { quiz: new Set(), catena: new Set() };

  constructor(private readonly path?: string) {
    if (!path) return;
    try {
      const saved = readJson(path) as Record<string, unknown> | null | undefined;
      if (saved === undefined) return;
      if (!areIds(saved?.quiz) || !areIds(saved?.catena)) throw new Error('contenuto non valido');
      this.ids = { quiz: new Set(saved.quiz), catena: new Set(saved.catena) };
    } catch (error) {
      console.warn(`  Elenco delle domande segnalate illeggibile (${path}): ${(error as Error).message}`);
    }
  }

  has(game: PlayableGameId, id: string) {
    return this.ids[game].has(id);
  }

  set(game: PlayableGameId, id: string, isWrong: boolean) {
    if (isWrong) this.ids[game].add(id);
    else this.ids[game].delete(id);
    if (!this.path) return;
    const sorted = (game: PlayableGameId) => [...this.ids[game]].sort();
    try {
      writeJson(this.path, { quiz: sorted('quiz'), catena: sorted('catena') });
    } catch (error) {
      console.warn(`  Segnalazione non salvata (${this.path}): ${(error as Error).message}`);
    }
  }
}
