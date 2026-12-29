import type { PlayableGameId } from '@telequiz/shared';
import type { JsonStore } from './json-store';

const areIds = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string');

// What has already been on screen, from the oldest to the latest. Without a store it only lasts until the server stops.
export class PlayedItems {
  private readonly played: Record<PlayableGameId, Set<string>> = { quiz: new Set(), catena: new Set(), filo: new Set(), lettere: new Set() };
  private hasWarned = false;

  constructor(private readonly store?: JsonStore) {
    if (!store) return;
    try {
      const saved = store.read() as Record<string, unknown> | null | undefined;
      if (saved === undefined) return;
      // Files written before Il Filo Comune or Lettera dopo lettera have no list for them.
      const filo = saved?.filo ?? [];
      const lettere = saved?.lettere ?? [];
      if (!areIds(saved?.quiz) || !areIds(saved?.catena) || !areIds(filo) || !areIds(lettere)) throw new Error('contenuto non valido');
      this.played = { quiz: new Set(saved.quiz), catena: new Set(saved.catena), filo: new Set(filo), lettere: new Set(lettere) };
    } catch (error) {
      console.warn(`  Domande già giocate illeggibili (${store.name}), si riparte da zero: ${(error as Error).message}`);
    }
  }

  of(game: PlayableGameId): readonly string[] {
    return [...this.played[game]];
  }

  // Called when an item appears, not when it is drawn: an interrupted match leaves the rest for another time.
  mark(game: PlayableGameId, id: string) {
    this.played[game].delete(id);
    this.played[game].add(id);
    if (!this.store) return;
    try {
      this.store.write({ quiz: this.of('quiz'), catena: this.of('catena'), filo: this.of('filo'), lettere: this.of('lettere') });
    } catch (error) {
      if (!this.hasWarned) console.warn(`  Domande già giocate non salvate (${this.store.name}): ${(error as Error).message}`);
      this.hasWarned = true;
    }
  }
}
