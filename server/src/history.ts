import type { PlayableGameId } from '@telequiz/shared';
import { readJson, writeJson } from './json-file';

const areIds = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string');

// What has already been on screen, from the oldest to the latest. Without a path it only lasts until the server stops.
export class History {
  private readonly played: Record<PlayableGameId, Set<string>> = { quiz: new Set(), catena: new Set(), filo: new Set() };
  private hasWarned = false;

  constructor(private readonly path?: string) {
    if (!path) return;
    try {
      const saved = readJson(path) as Record<string, unknown> | null | undefined;
      if (saved === undefined) return;
      // Files written before Il Filo Comune have no list for it.
      const filo = saved?.filo ?? [];
      if (!areIds(saved?.quiz) || !areIds(saved?.catena) || !areIds(filo)) throw new Error('contenuto non valido');
      this.played = { quiz: new Set(saved.quiz), catena: new Set(saved.catena), filo: new Set(filo) };
    } catch (error) {
      console.warn(`  Domande già giocate illeggibili (${path}), si riparte da zero: ${(error as Error).message}`);
    }
  }

  of(game: PlayableGameId): readonly string[] {
    return [...this.played[game]];
  }

  // Called when an item appears, not when it is drawn: an interrupted match leaves the rest for another time.
  mark(game: PlayableGameId, id: string) {
    this.played[game].delete(id);
    this.played[game].add(id);
    if (!this.path) return;
    try {
      writeJson(this.path, { quiz: this.of('quiz'), catena: this.of('catena'), filo: this.of('filo') });
    } catch (error) {
      if (!this.hasWarned) console.warn(`  Domande già giocate non salvate (${this.path}): ${(error as Error).message}`);
      this.hasWarned = true;
    }
  }
}
