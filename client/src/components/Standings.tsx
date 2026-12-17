import type { Standing } from '@telequiz/shared';
import { usePresenter } from '../speech';
import { backToLobby, nextStep, playAgain, useStore } from '../store';
import { Button } from './Button';
import { Gigi } from './Gigi';
import { ACTION, Stage } from './Stage';

interface LeaderboardProps {
  standings: Standing[];
  progress: string;
  nextLabel: string;
}

export function Leaderboard({ standings, progress, nextLabel }: LeaderboardProps) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);

  return (
    <Stage
      title={
        <>
          <h1 className="pop-text text-5xl short:text-4xl">Classifica</h1>
          <p className="text-2xl">{progress}</p>
        </>
      }
      actions={
        <Button className={`ml-auto short:ml-0 short:mt-auto ${ACTION}`} disabled={!online} onClick={nextStep}>
          {nextLabel}
        </Button>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 wide:flex-row">
        {hasPresenter && <Gigi mood="happy" className="h-24 w-auto self-center wide:h-[20rem] wide:self-end short:h-[10rem]" />}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <StandingRows standings={standings} />
        </div>
      </div>
    </Stage>
  );
}

function StandingRows({ standings }: { standings: Standing[] }) {
  return (
    <ol className={`mx-auto max-w-[70rem] gap-x-5 pr-1 ${standings.length > 6 ? 'wide:columns-2' : 'wide:max-w-[45rem]'}`}>
      {standings.map(({ playerId, nickname, score, rank }, i) => (
        <li key={playerId} style={{ animationDelay: `${i * 70}ms` }} className="animate-slide break-inside-avoid pb-3 short:pb-2">
          <div
            className={`pop mr-1 flex items-center gap-3 rounded-2xl px-4 py-1.5 font-display text-3xl text-ink short:py-0.5 short:text-2xl ${
              rank === 1 && score > 0 ? 'bg-gold' : 'bg-cream'
            }`}
          >
            <span className="w-[1.6em]">{rank}°</span>
            <span className="min-w-0 flex-1 truncate">{nickname}</span>
            <span>{score}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

const PODIUM = [
  { place: 1, delay: 700 },
  { place: 0, delay: 1400 },
  { place: 2, delay: 0 },
];

// Tied players stand on the same step.
const STEPS = [
  { height: 'h-[80%]', color: 'bg-gold text-ink' },
  { height: 'h-[60%]', color: 'bg-blue text-white' },
  { height: 'h-[42%]', color: 'bg-red text-white' },
];

export function Podium({ standings }: { standings: Standing[] }) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);
  const others = standings.slice(3);

  return (
    <Stage
      title={<h1 className="pop-text text-5xl short:text-4xl">Podio finale</h1>}
      actions={
        <div className="flex w-full flex-wrap justify-center gap-4 short:my-auto short:flex-col">
          <Button variant="secondary" className={ACTION} disabled={!online} onClick={backToLobby}>
            Torna alla lobby
          </Button>
          <Button className={ACTION} disabled={!online} onClick={playAgain}>
            Gioca ancora
          </Button>
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 wide:flex-row short:gap-3">
        {hasPresenter && <Gigi mood="party" className="h-24 w-auto self-center wide:h-[20rem] wide:self-end short:h-[11rem]" />}
        <ol className="mx-auto flex min-h-[12rem] w-full max-w-[55rem] flex-1 items-stretch gap-3 wide:min-h-0">
          {PODIUM.map(({ place, delay }) => {
            const standing = standings[place];
            return (
              <li key={place} className="flex min-w-0 flex-1 flex-col justify-end">
                {standing && (
                  <>
                    <p
                      style={{ animationDelay: `${delay + 500}ms` }}
                      className="pop-text shrink-0 animate-pop break-words pb-2 text-center font-display text-xl leading-tight sm:text-3xl short:pb-1 short:text-2xl"
                    >
                      {standing.nickname}
                    </p>
                    <div className={`overflow-hidden ${STEPS[standing.rank - 1].height}`}>
                      <div
                        style={{ animationDelay: `${delay}ms` }}
                        className={`flex h-full animate-podium flex-col items-center rounded-t-3xl border-[max(3px,0.13rem)] border-b-0 border-ink pt-2 font-display leading-tight ${STEPS[standing.rank - 1].color}`}
                      >
                        <span className="text-5xl wide:text-7xl short:text-4xl">{standing.rank}°</span>
                        <span className="text-2xl wide:text-4xl short:text-2xl">{standing.score}</span>
                      </div>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ol>
        {others.length > 0 && (
          <div className="max-h-[40%] min-h-0 overflow-y-auto wide:max-h-none wide:w-[20rem] short:w-[15rem]">
            <ol className="flex flex-col gap-2">
              {others.map(({ playerId, nickname, score, rank }) => (
                <li
                  key={playerId}
                  className="flex items-center gap-2 rounded-xl border-[3px] border-ink bg-cream px-3 py-1 font-display text-2xl text-ink short:py-0 short:text-xl"
                >
                  <span className="w-[1.8em] text-plum">{rank}°</span>
                  <span className="min-w-0 flex-1 truncate">{nickname}</span>
                  <span>{score}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </Stage>
  );
}
