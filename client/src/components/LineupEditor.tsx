import { GAMES, LINEUP_MAX, LINEUP_MIN, MATCH_LENGTHS, MATCH_UNITS, type LineupEntry, type PlayableGameId } from '@telequiz/shared';
import { setLineup } from '../store';
import { GameIcon } from './GameIcon';

const PLAYABLE = GAMES.filter((g) => g.available).map((g) => g.id as PlayableGameId);

const after = <T,>(list: readonly T[], item: T) => list[(list.indexOf(item) + 1) % list.length];

const PART = 'w-full border-ink px-2 active:bg-gold';

// Tapping a game or its length moves to the next choice.
export function LineupEditor({ lineup }: { lineup: LineupEntry[] }) {
  const replace = (index: number, entry: LineupEntry) => setLineup(lineup.map((old, i) => (i === index ? entry : old)));

  return (
    <section aria-label="Giochi del torneo">
      <ol className="grid grid-cols-2 gap-3 sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
        {lineup.map(({ gameId, length }, i) => {
          const { title } = GAMES.find((g) => g.id === gameId)!;
          const units = `${length} ${MATCH_UNITS[gameId]}`;
          const nextGame = after(PLAYABLE, gameId);
          return (
            <li key={i} className="pop relative flex min-w-0 flex-col overflow-hidden rounded-3xl bg-cream text-center font-display text-ink">
              <button
                type="button"
                aria-label={`Gioco ${i + 1}: ${title}. Cambia gioco`}
                onClick={() => replace(i, { gameId: nextGame, length: MATCH_LENGTHS[nextGame][0] })}
                className={`${PART} flex min-h-[7.5rem] flex-1 flex-col items-center justify-center gap-1 py-2`}
              >
                <GameIcon gameId={gameId} className="h-12 w-12 short:h-8 short:w-8" />
                <span className="text-xl leading-tight">{title}</span>
              </button>
              <button
                type="button"
                aria-label={`Gioco ${i + 1}: ${units}. Cambia durata`}
                onClick={() => replace(i, { gameId, length: after(MATCH_LENGTHS[gameId], length) })}
                className={`${PART} min-h-[max(2.75rem,48px)] border-t-[3px] text-2xl`}
              >
                {units}
              </button>
              <span aria-hidden className="absolute left-3 top-2 text-2xl text-plum">
                {i + 1}
              </span>
              {lineup.length > LINEUP_MIN && (
                <button
                  type="button"
                  aria-label={`Togli il gioco ${i + 1}`}
                  onClick={() => setLineup(lineup.filter((_, other) => other !== i))}
                  className="absolute right-0 top-0 flex h-[max(3rem,48px)] w-[max(3rem,48px)] items-center justify-center text-plum active:scale-90"
                >
                  <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              )}
            </li>
          );
        })}
        {lineup.length < LINEUP_MAX && (
          <li className="flex">
            <button
              type="button"
              onClick={() => setLineup([...lineup, { gameId: after(PLAYABLE, lineup[lineup.length - 1].gameId), length: 5 }])}
              className="pop pop-press min-h-[4rem] w-full rounded-3xl bg-lilac px-2 font-display text-xl leading-tight text-ink"
            >
              <span aria-hidden className="block text-5xl leading-none">
                +
              </span>
              Aggiungi gioco
            </button>
          </li>
        )}
      </ol>
    </section>
  );
}
