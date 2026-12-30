import { useState } from 'react';
import { LETTERE_TOP_PRIZE, type BoardStep, type CallStep, type LettereState, type PhraseRevealStep, type Player } from '@telequiz/shared';
import { Button } from '../components/Button';
import { PhraseBoard } from '../components/PhraseBoard';
import { ACTION, Countdown, FlagButton, Stage } from '../components/Stage';
import { Leaderboard, Podium } from '../components/Standings';
import { TeamChips } from '../components/TeamChips';
import { Telio } from '../components/Telio';
import { TimerBar } from '../components/Timer';
import { raceWinner } from '../race';
import { usePresenter } from '../speech';
import { askHint, nextStep, skipTimer, useStore } from '../store';

export function HostLettere({ game, players }: { game: LettereState; players: Player[] }) {
  switch (game.step) {
    case 'call':
    case 'board':
    case 'reveal':
      return <PhraseView key={game.index} game={game} players={players} />;
    case 'leaderboard':
      return <Leaderboard board={game} progress={`Frase ${game.index + 1} di ${game.total}`} nextLabel="Avanti" />;
    case 'finished':
      return <Podium board={game} />;
  }
}

function PhraseView({ game, players }: { game: CallStep | BoardStep | PhraseRevealStep; players: Player[] }) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);
  const [isAsking, setIsAsking] = useState(false);
  const reveal = game.step === 'reveal' ? game : null;
  const board = game.step === 'board' ? game : null;
  const solved = reveal ? reveal.results.filter((r) => r.isSolved).length : 0;
  const winner = reveal?.isRace && raceWinner(reveal);
  const stopper = board?.stoppedBy && players.find((p) => p.id === board.stoppedBy);
  const mood = !reveal ? 'neutral' : solved * 2 >= reveal.results.length || winner ? 'happy' : 'surprised';
  const isRaceOfTeams = game.isRace && game.teams !== null;
  const note = game.step === 'call' ? 'Chiamate una consonante dal telefono!' : stopper ? `Fermi tutti: risponde ${stopper.nickname}!` : board?.left === 0 ? 'Ultimi secondi!' : '';

  return (
    <Stage
      title={
        <div className="pop-text flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1 text-3xl short:flex-nowrap">
          <h1 className="whitespace-nowrap">
            Frase <span className="text-gold">{`${game.index + 1}/${game.total}`}</span>
          </h1>
          <span className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2 short:flex-nowrap">
            {game.step === 'call' ? (
              <Countdown key="call" label="Chiamate" endsAt={game.endsAt} doneIds={game.calledIds} players={players} />
            ) : game.step === 'board' ? (
              <>
                {isRaceOfTeams && <span className="text-2xl short:text-xl">Errori</span>}
                <Countdown
                  key="board"
                  label="Indovinato"
                  endsAt={game.endsAt}
                  doneIds={game.solvedIds}
                  players={players}
                  teamText={isRaceOfTeams ? (teamId) => `${game.mistakes.find((m) => m.sideId === teamId)?.wrong ?? 0}` : undefined}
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
              disabled={!online || isAsking || !board || board.left === 0 || board.stoppedBy !== null}
              onClick={async () => {
                setIsAsking(true);
                await askHint();
                setIsAsking(false);
              }}
            >
              Aiuto
            </Button>
            <FlagButton index={game.index} />
          </>
        )
      }
    >
      {game.step === 'reveal' ? <div className="h-4 shrink-0 short:h-3" /> : <TimerBar endsAt={game.endsAt} durationMs={game.durationMs} />}
      <div className="flex min-h-0 flex-1 gap-4 wide:gap-8 short:gap-3">
        {hasPresenter && <Telio mood={mood} className="h-20 w-auto self-end sm:h-32 wide:h-[19rem] short:h-[6.5rem]" />}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-5 pb-1 pr-1 short:gap-1.5">
          <div className="flex flex-wrap items-center justify-center gap-3 font-display text-2xl leading-tight text-ink sm:text-3xl short:text-lg short:leading-tight">
            <h2 className="pop rounded-2xl bg-cream px-5 py-1 text-center short:rounded-xl short:px-3 short:py-0">{game.category}</h2>
            {!reveal && (
              <p className={`pop whitespace-nowrap rounded-2xl px-5 py-1 short:rounded-xl short:px-3 short:py-0 ${stopper ? 'bg-lilac' : 'bg-gold'}`}>
                Premio <span data-prize>{board?.prize ?? LETTERE_TOP_PRIZE}</span>
              </p>
            )}
          </div>
          <PhraseBoard
            board={game.step === 'reveal' ? game.phrase.toUpperCase() : game.board}
            isSolved={reveal !== null}
            className={`text-[4.6vw] ${hasPresenter ? 'wide:text-[3.4rem] short:text-[3.3vw]' : 'wide:text-[4.4rem] short:text-[4vw]'}`}
          />
          {/* Its place is kept, so that the board never moves. */}
          <p role="status" className="pop-text min-h-[1.25em] text-center font-display text-3xl leading-tight short:text-lg short:leading-tight">
            {note}
          </p>
        </div>
      </div>
    </Stage>
  );
}
