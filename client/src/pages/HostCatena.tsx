import { useState } from 'react';
import type { CatenaState, ChainLink, Player, WordRevealStep, WordStep } from '@telequiz/shared';
import { Button } from '../components/Button';
import { Telio } from '../components/Telio';
import { LetterTiles } from '../components/LetterTiles';
import { ACTION, Countdown, FlagButton, Stage } from '../components/Stage';
import { Leaderboard, Podium } from '../components/Standings';
import { TeamChips } from '../components/TeamChips';
import { TimerBar } from '../components/Timer';
import { raceWinner } from '../race';
import { usePresenter } from '../speech';
import { askHint, nextStep, skipTimer, useStore } from '../store';

export function HostCatena({ game, players }: { game: CatenaState; players: Player[] }) {
  switch (game.step) {
    case 'word':
    case 'reveal':
      return <ChainView key={game.index} game={game} players={players} />;
    case 'leaderboard':
      return (
        <Leaderboard board={game} progress={`Parola ${game.index + 1} di ${game.total}`} nextLabel="Avanti" />
      );
    case 'finished':
      return <Podium board={game} />;
  }
}

function ChainView({ game, players }: { game: WordStep | WordRevealStep; players: Player[] }) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);
  const [hasHints, setHasHints] = useState(true);
  const reveal = game.step === 'reveal' ? game : null;
  const [before, letters, after] = game.step === 'word' ? [game.before, game.prefix, game.after] : game.words;
  const solved = reveal ? reveal.results.filter((r) => r.points > 0).length : 0;
  const winner = reveal?.isRace && raceWinner(reveal);
  const mood = !reveal ? 'neutral' : solved * 2 >= reveal.results.length || winner ? 'happy' : 'surprised';
  const letterSize =
    letters.length > 7 ? 'text-2xl sm:text-5xl wide:text-6xl short:text-3xl' : 'text-3xl sm:text-5xl wide:text-7xl short:text-4xl';

  return (
    <Stage
      title={
        <div className="pop-text flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1 text-3xl short:flex-nowrap">
          <h1 className="whitespace-nowrap">
            Parola <span className="text-gold">{`${game.index + 1}/${game.total}`}</span>
          </h1>
          <span className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2 short:flex-nowrap">
            {game.step === 'word' ? (
              <>
                {game.teamWrong && <span className="text-2xl short:text-xl">Errori</span>}
                <Countdown
                  label="Indovinato"
                  endsAt={game.endsAt}
                  doneIds={game.solvedIds}
                  players={players}
                  teamText={game.teamWrong ? (teamId) => `${game.teamWrong![teamId]}` : undefined}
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
            <Button className={ACTION} disabled={!online || !hasHints} onClick={async () => setHasHints(await askHint())}>
              Aiuto
            </Button>
            <FlagButton index={game.index} />
          </>
        )
      }
    >
      {game.step === 'word' ? (
        <TimerBar endsAt={game.endsAt} durationMs={game.durationMs} />
      ) : (
        <div className="h-4 shrink-0 short:h-3" />
      )}
      <div className="flex min-h-0 flex-1 gap-4 wide:gap-8 short:gap-3">
        {hasPresenter && <Telio mood={mood} className="h-20 w-auto self-end sm:h-32 wide:h-[19rem] short:h-[6.5rem]" />}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-1 pb-1 pr-1">
          <WordCard word={before} />
          <Connector link={reveal?.links[0]} />
          <LetterTiles key={reveal ? 'solved' : 'open'} letters={letters.toUpperCase()} solved={!!reveal} className={letterSize} />
          <Connector link={reveal?.links[1]} />
          <WordCard word={after} />
        </div>
      </div>
    </Stage>
  );
}

const WordCard = ({ word }: { word: string }) => (
  <p
    data-word
    className="pop animate-rise rounded-3xl bg-cream px-8 py-2 text-center font-display text-4xl leading-tight text-ink sm:text-5xl wide:text-6xl short:rounded-2xl short:px-5 short:py-0.5 short:text-3xl"
  >
    {word}
  </p>
);

// A bar between two words; at the reveal it explains why they go together.
function Connector({ link }: { link?: ChainLink }) {
  return (
    <div className="relative flex min-h-[1.25rem] w-full flex-auto items-center justify-center short:max-h-[2rem] wide:max-h-[5rem]">
      <span aria-hidden className="absolute inset-y-0 w-3 border-x-[3px] border-ink bg-amber short:w-2 short:border-x-2" />
      {link && (
        <p className="relative animate-pop rounded-3xl border-[3px] border-ink bg-white px-4 text-center text-lg font-extrabold leading-tight text-ink sm:text-2xl wide:text-3xl short:border-2 short:text-lg short:leading-tight">
          {link.text} <span className="text-[0.7em] text-plum">{`(${link.type})`}</span>
        </p>
      )}
    </div>
  );
}
