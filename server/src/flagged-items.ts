import type { PlayableGameId } from '@telequiz/shared';
import type { JsonStore } from './json-store';

const areIds = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string');

// Questions and chains reported as wrong from the host screen. They are never drawn again, and `npm run bank:build` leaves them out.
export class FlaggedItems {
  private readonly ids: Record<PlayableGameId, Set<string>> = { quiz: new Set(), catena: new Set(), filo: new Set(), lettere: new Set() };

  constructor(private readonly store?: JsonStore) {
    if (!store) return;
    try {
      const saved = store.read() as Record<string, unknown> | null | undefined;
      if (saved === undefined) return;
      // Files written before Il Filo Comune or Lettera dopo lettera have no list for them.
      const filo = saved?.filo ?? [];
      const lettere = saved?.lettere ?? [];
      if (!areIds(saved?.quiz) || !areIds(saved?.catena) || !areIds(filo) || !areIds(lettere)) throw new Error('contenuto non valido');
      this.ids = { quiz: new Set(saved.quiz), catena: new Set(saved.catena), filo: new Set(filo), lettere: new Set(lettere) };
    } catch (error) {
      console.warn(`  Elenco delle domande segnalate illeggibile (${store.name}): ${(error as Error).message}`);
    }
  }

  has(game: PlayableGameId, id: string) {
    return this.ids[game].has(id);
  }

  set(game: PlayableGameId, id: string, isWrong: boolean) {
    if (isWrong) this.ids[game].add(id);
    else this.ids[game].delete(id);
    if (!this.store) return;
    const sorted = (game: PlayableGameId) => [...this.ids[game]].sort();
    try {
      this.store.write({ quiz: sorted('quiz'), catena: sorted('catena'), filo: sorted('filo'), lettere: sorted('lettere') });
    } catch (error) {
      console.warn(`  Segnalazione non salvata (${this.store.name}): ${(error as Error).message}`);
    }
  }
}
