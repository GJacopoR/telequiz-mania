import { useState } from 'react';
import { FILO_CLUES, type ClueStep, type FiloState, type Player, type ThreadClue, type ThreadRevealStep } from '@telequiz/shared';
import { Button } from '../components/Button';
import { ACTION, Countdown, FlagButton, Stage } from '../components/Stage';
import { Leaderboard, Podium } from '../components/Standings';
import { TeamChips } from '../components/TeamChips';
import { Telio } from '../components/Telio';
import { TimerBar } from '../components/Timer';
import { WordSlots } from '../components/WordSlots';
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
  const mood = !reveal ? 'neutral' : solved * 2 >= reveal.results.length || (game.teams && solved > 0) ? 'happy' : 'surprised';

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
        <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-4 pb-1 pr-1 short:gap-2">
          <WordSlots
            key={reveal ? 'solved' : 'open'}
            length={game.step === 'clue' ? game.length : null}
            letter={game.step === 'clue' ? game.letter : null}
            word={reveal?.word}
            className="max-w-[42rem] text-3xl sm:text-5xl wide:text-6xl short:text-3xl"
          />
          <ol className="grid w-full grid-cols-1 gap-2 sm:grid-cols-5 sm:gap-3 short:grid-cols-5 short:gap-2">
            {Array.from({ length: FILO_CLUES }, (_, i) => (
              <ClueCard key={i} number={i + 1} word={game.step === 'clue' ? game.clues[i] : undefined} clue={reveal?.clues[i]} />
            ))}
          </ol>
        </div>
      </div>
    </Stage>
  );
}

// A clue still to come, a clue on screen, or at the reveal the phrase that ties it to the word.
function ClueCard({ number, word, clue }: { number: number; word?: string; clue?: ThreadClue }) {
  const text = clue?.word ?? word;
  if (!text) {
    return (
      <li
        aria-label={`Indizio ${number} in arrivo`}
        className="flex min-h-[3.5rem] items-center justify-center rounded-3xl border-[3px] border-dashed border-cream/60 font-display text-3xl text-cream/60 short:min-h-[2.5rem] short:rounded-2xl short:text-2xl"
      >
        {number}
      </li>
    );
  }
  return (
    <li
      data-clue
      className="pop flex animate-rise flex-col items-center justify-center gap-1 rounded-3xl bg-cream px-3 py-2 text-center text-ink short:rounded-2xl short:px-2 short:py-1"
    >
      <span className="font-display text-3xl leading-tight sm:text-4xl wide:text-5xl short:text-2xl">{text}</span>
      {clue && (
        <span className="text-base font-extrabold leading-tight sm:text-lg wide:text-2xl short:text-sm short:leading-tight">
          {clue.text} <span className="whitespace-nowrap text-[0.8em] text-plum">{`(${clue.type})`}</span>
        </span>
      )}
    </li>
  );
}
