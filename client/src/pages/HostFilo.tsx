import { useState } from 'react';
import { FILO_CLUES, type ClueStep, type FiloState, type Player, type ThreadClue, type ThreadRevealStep } from '@telequiz/shared';
import { Button } from '../components/Button';
import { ACTION, Countdown, FlagButton, Stage } from '../components/Stage';
import { Leaderboard, Podium } from '../components/Standings';
import { TeamChips } from '../components/TeamChips';
import { Telio } from '../components/Telio';
import { TimerBar } from '../components/Timer';
import { WordSlots } from '../components/WordSlots';
import { raceWinner } from '../race';
import { usePresenter } from '../speech';
import { askHint, nextStep, skipTimer, useStore } from '../store';

// When the host last asked for a clue, so that Telio can say so.
export const hintTime = { current: 0 };

export function HostFilo({ game, players }: { game: FiloState; players: Player[] }) {
  switch (game.step) {
    case 'clue':
    case 'reveal':
      return <ThreadView key={game.index} game={game} players={players} />;
    case 'leaderboard':
      return <Leaderboard board={game} progress={`Parola ${game.index + 1} di ${game.total}`} nextLabel="Avanti" />;
    case 'finished':
      return <Podium board={game} />;
  }
}

function ThreadView({ game, players }: { game: ClueStep | ThreadRevealStep; players: Player[] }) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);
  const [hasHints, setHasHints] = useState(true);
  const reveal = game.step === 'reveal' ? game : null;
  const shown = reveal ? FILO_CLUES : game.step === 'clue' ? game.clues.length : 0;
  const solved = reveal ? reveal.results.filter((r) => r.points > 0).length : 0;
  const winner = reveal?.isRace && raceWinner(reveal);
  const mood = !reveal ? 'neutral' : solved * 2 >= reveal.results.length || winner ? 'happy' : 'surprised';

  return (
    <Stage
      title={
        <div className="pop-text flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1 text-3xl short:flex-nowrap">
          <h1 className="whitespace-nowrap">
            Parola <span className="text-gold">{`${game.index + 1}/${game.total}`}</span>
          </h1>
          <span className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2 short:flex-nowrap">
            {game.step === 'clue' ? (
              <>
                {game.teamWrong && <span className="text-2xl short:text-xl">Errori</span>}
                <Countdown
                  label="Indovinato"
                  endsAt={game.endsAt}
                  doneIds={game.solvedIds}
                  players={players}
                  teamText={game.teamWrong ? (teamId) => `${game.teamWrong![teamId]}` : undefined}
                  ticks={shown === FILO_CLUES}
                />
              </>
            ) : game.teams ? (
              <TeamChips>{(teamId) => `+${game.teams!.find((t) => t.teamId === teamId)!.gained}`}</TeamChips>
            ) : winner ? (
              <span>{`Primo: ${winner.nickname}`}</span>
            ) : (
              <span>{solved === 0 ? 'Nessuno ha indovinato' : `Indovinata da ${solved}`}</span>
            )}
          </span>
        </div>
      }
      actions={
        reveal ? (
          <>
            <FlagButton index={game.index} />
            <Button className={`ml-auto short:ml-0 short:mt-auto ${ACTION}`} disabled={!online} onClick={nextStep}>
              Avanti
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" className={ACTION} disabled={!online} onClick={skipTimer}>
              Salta
            </Button>
            <Button
              className={ACTION}
              disabled={!online || !hasHints || shown >= FILO_CLUES}
              onClick={async () => {
                hintTime.current = Date.now();
                setHasHints(await askHint());
              }}
            >
              Aiuto
            </Button>
            <FlagButton index={game.index} />
          </>
        )
      }
    >
      {game.step === 'clue' ? (
        <TimerBar endsAt={game.endsAt} durationMs={game.durationMs} />
      ) : (
        <div className="h-4 shrink-0 short:h-3" />
      )}
      <div className="flex min-h-0 flex-1 gap-4 wide:gap-8 short:gap-3">
        {hasPresenter && <Telio mood={mood} className="h-20 w-auto self-end sm:h-32 wide:h-[19rem] short:h-[6.5rem]" />}
        {/* While guessing, the word sits beside the clues. At the reveal it goes above them, since each one brings a whole phrase. */}
        <div className={`flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-4 pb-1 pr-1 short:gap-2 ${reveal ? '' : 'wide:flex-row wide:gap-8 short:gap-3'}`}>
          <WordSlots
            key={reveal ? 'solved' : 'open'}
            length={game.step === 'clue' ? game.length : null}
            letter={game.step === 'clue' ? game.letter : null}
            word={reveal?.word}
            className={`max-w-[42rem] text-3xl sm:text-5xl ${reveal ? 'short:text-2xl' : `wide:w-[45%] wide:shrink-0 ${hasPresenter ? 'wide:text-4xl short:text-xl' : 'short:text-2xl'}`}`}
          />
          <section aria-label="Indizi" className={`w-full min-w-0 ${reveal ? '' : 'wide:flex-1'}`}>
            <h2 className="pop-text pb-1 text-center font-display text-3xl leading-tight short:pb-0.5 short:text-lg short:leading-none">Indizi</h2>
            <ol className="flex flex-col gap-2 short:gap-1">
              {Array.from({ length: FILO_CLUES }, (_, i) => (
                <ClueRow key={i} number={i + 1} word={game.step === 'clue' ? game.clues[i] : undefined} clue={reveal?.clues[i]} />
              ))}
            </ol>
          </section>
        </div>
      </div>
    </Stage>
  );
}

const ROW = 'min-h-[3.25rem] rounded-2xl px-4 py-1 short:min-h-[1.9rem] short:rounded-xl short:px-2 short:py-0';
// As tall before the clue comes as after, so that the list never moves.
const OPEN_ROW = `${ROW} wide:min-h-[4.5rem]`;

// A clue still to come, a clue on screen, or at the reveal the phrase that ties it to the word.
function ClueRow({ number, word, clue }: { number: number; word?: string; clue?: ThreadClue }) {
  const text = clue?.word ?? word;
  if (!text) {
    return (
      <li
        aria-label={`Indizio ${number} in arrivo`}
        className={`flex items-center justify-center border-[3px] border-dashed border-cream/60 font-display text-2xl text-cream/60 short:text-lg short:leading-none ${OPEN_ROW}`}
      >
        {number}
      </li>
    );
  }
  return (
    <li
      data-clue
      className={`pop grid animate-rise items-center gap-x-4 bg-cream text-center text-ink ${clue ? 'sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:text-left wide:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] wide:text-left short:grid-cols-[minmax(0,2fr)_minmax(0,5fr)] short:gap-x-2' : ''} ${clue ? ROW : OPEN_ROW}`}
    >
      <span className={`min-w-0 hyphens-auto break-words font-display text-3xl leading-tight ${clue ? 'wide:text-4xl' : 'wide:text-5xl'} wide:leading-tight short:text-lg short:leading-tight`}>{text}</span>
      {clue && (
        <span className="min-w-0 break-words text-base font-extrabold leading-tight sm:text-lg wide:text-2xl wide:leading-tight short:text-sm short:leading-tight">
          {clue.text} <span className="whitespace-nowrap text-[0.8em] text-plum">{`(${clue.type})`}</span>
        </span>
      )}
    </li>
  );
}
