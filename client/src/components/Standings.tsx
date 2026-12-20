import { TEAMS, type Scoreboard, type Standing, type TeamStanding } from '@telequiz/shared';
import { usePresenter } from '../speech';
import { backToLobby, nextStep, playAgain, useStore } from '../store';
import { TEAM_COLORS, bestOf, teamOf } from '../teams';
import { Button } from './Button';
import { Telio } from './Telio';
import { ACTION, Stage } from './Stage';

interface LeaderboardProps {
  board: Scoreboard;
  title?: string;
  progress: string;
  nextLabel: string;
  isReady?: boolean;
  note?: string;
}

export function Leaderboard({ board, title = 'Classifica', progress, nextLabel, isReady = true, note }: LeaderboardProps) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);

  return (
    <Stage
      title={
        <>
          <h1 className="pop-text text-5xl short:text-4xl">{title}</h1>
          <p className="text-2xl">{progress}</p>
        </>
      }
      actions={
        <>
          {note && <p className="text-2xl font-bold leading-tight short:text-lg short:leading-tight">{isReady ? note : 'Serve almeno un giocatore in linea per squadra.'}</p>}
          <Button className={`ml-auto short:ml-0 short:mt-auto ${ACTION}`} disabled={!online || !isReady} onClick={nextStep}>
            {nextLabel}
          </Button>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 wide:flex-row">
        {hasPresenter && <Telio mood="happy" className="h-24 w-auto self-center wide:h-[20rem] wide:self-end short:h-[10rem]" />}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          {board.teams ? (
            <TeamCards teams={board.teams} standings={board.standings} />
          ) : (
            <StandingRows standings={board.standings} />
          )}
          {isDecidedByTieBreak(board.teams ?? board.standings) && (
            <p className="pt-1 text-center text-xl font-bold short:text-base">A pari punti è avanti chi è andato più vicino al primo.</p>
          )}
        </div>
      </div>
    </Stage>
  );
}

const isDecidedByTieBreak = (entries: { score: number; rank: number }[]) =>
  entries.some((a) => entries.some((b) => a.score > 0 && a.score === b.score && a.rank !== b.rank));

function TeamCards({ teams, standings }: { teams: TeamStanding[]; standings: Standing[] }) {
  const players = useStore((s) => s.room!.players);

  return (
    <ol className="mx-auto grid max-w-[70rem] gap-5 pb-1 pr-1 sm:grid-cols-2 wide:h-full wide:grid-cols-2 wide:grid-rows-[minmax(0,1fr)] short:gap-3">
      {TEAMS.map(({ id, name }, i) => {
        const { score, rank } = teams.find((t) => t.teamId === id)!;
        const members = standings.filter((s) => players.some((p) => p.id === s.playerId && p.teamId === id));
        return (
          <li key={id} style={{ animationDelay: `${i * 120}ms` }} className="min-h-0 min-w-0 animate-rise">
            <section className="pop flex max-h-full flex-col overflow-hidden rounded-3xl bg-cream text-ink">
              <header className={`shrink-0 border-b-[3px] border-ink px-4 py-2 text-center font-display short:px-2 short:py-0.5 ${TEAM_COLORS[id]}`}>
                <h2 className="text-3xl leading-tight short:text-2xl">{name}</h2>
                <p className="text-6xl leading-none short:text-3xl short:leading-none">{score}</p>
                <p className="text-2xl leading-tight short:hidden">{score === 0 ? 'Ancora a zero' : `${rank}° posto`}</p>
              </header>
              <div className="min-h-0 overflow-y-auto">
                <MemberRows members={members} />
              </div>
            </section>
          </li>
        );
      })}
    </ol>
  );
}

const MemberRows = ({ members }: { members: Standing[] }) => (
  <ul className="flex flex-col px-4 py-2 font-display text-2xl leading-snug short:py-1 short:text-xl">
    {members.map(({ playerId, nickname, score }) => (
      <li key={playerId} className="flex gap-3">
        <span className="min-w-0 flex-1 truncate">{nickname}</span>
        <span className="text-plum">{score}</span>
      </li>
    ))}
  </ul>
);

function StandingRows({ standings }: { standings: (Standing & { gained?: number })[] }) {
  return (
    <ol className={`mx-auto max-w-[70rem] gap-x-5 pr-1 ${standings.length > 6 ? 'wide:columns-2' : 'wide:max-w-[45rem]'}`}>
      {standings.map(({ playerId, nickname, score, rank, gained }, i) => (
        <li key={playerId} style={{ animationDelay: `${i * 70}ms` }} className="animate-slide break-inside-avoid pb-3 short:pb-2">
          <div
            className={`pop mr-1 flex items-center gap-3 rounded-2xl px-4 py-1.5 font-display text-3xl text-ink short:py-0.5 short:text-2xl ${
              rank === 1 && score > 0 ? 'bg-gold' : 'bg-cream'
            }`}
          >
            <span className="w-[1.6em]">{rank}°</span>
            <span className="min-w-0 flex-1 truncate">{nickname}</span>
            {gained !== undefined && <span className="text-2xl text-plum short:text-xl">+{gained}</span>}
            <span className="min-w-[1.5em] text-right">{score}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

const TEAM_PODIUM = [
  { place: 1, delay: 0 },
  { place: 0, delay: 700 },
];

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

interface PodiumProps {
  board: Scoreboard;
  title?: string;
  replayLabel?: string;
}

export function Podium({ board: { standings, teams }, title = 'Podio finale', replayLabel = 'Gioca ancora' }: PodiumProps) {
  const tournament = useStore((s) => (s.room?.game ? s.room.tournament : null));
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);
  const places = teams
    ? teams.map(({ teamId, score, rank }) => ({ name: teamOf(teamId).name, score, rank, color: TEAM_COLORS[teamId] }))
    : standings.map(({ nickname, score, rank }) => ({ name: nickname, score, rank, color: STEPS[rank - 1]?.color }));
  const others = teams ? [] : standings.slice(3);

  return (
    <Stage
      title={<h1 className="pop-text text-5xl short:text-4xl">{tournament ? `Fine gioco ${tournament.played} di ${tournament.lineup.length}` : title}</h1>}
      actions={
        <div className="flex w-full flex-wrap justify-center gap-4 short:my-auto short:flex-col">
          {tournament ? (
            <Button className={ACTION} disabled={!online} onClick={nextStep}>
              Classifica del torneo
            </Button>
          ) : (
            <>
              <Button variant="secondary" className={ACTION} disabled={!online} onClick={backToLobby}>
                Torna alla lobby
              </Button>
              <Button className={ACTION} disabled={!online} onClick={playAgain}>
                {replayLabel}
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 wide:flex-row short:gap-3">
        {hasPresenter && <Telio mood="party" className="h-24 w-auto self-center wide:h-[20rem] wide:self-end short:h-[11rem]" />}
        <ol className="mx-auto flex min-h-[10rem] w-full max-w-[55rem] flex-1 items-stretch gap-3 wide:min-h-0">
          {(teams ? TEAM_PODIUM : PODIUM).map(({ place, delay }) => {
            const standing = places[place];
            return (
              <li key={place} className="flex min-w-0 flex-1 flex-col justify-end">
                {standing && (
                  <>
                    <p
                      style={{ animationDelay: `${delay + 500}ms` }}
                      className="pop-text shrink-0 animate-pop break-words pb-2 text-center font-display text-xl leading-tight sm:text-3xl short:pb-1 short:text-2xl"
                    >
                      {standing.name}
                    </p>
                    <div className={`overflow-hidden ${STEPS[standing.rank - 1].height}`}>
                      <div
                        style={{ animationDelay: `${delay}ms` }}
                        className={`flex h-full animate-podium flex-col items-center rounded-t-3xl border-[max(3px,0.13rem)] border-b-0 border-ink pt-2 font-display leading-tight ${standing.color}`}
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
        {teams && <MvpCard standings={standings} />}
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

function MvpCard({ standings }: { standings: Standing[] }) {
  const best = bestOf(standings);

  return (
    <section className="pop flex min-h-0 shrink-0 animate-rise flex-col self-center overflow-hidden rounded-3xl bg-cream text-ink wide:max-h-full wide:w-[22rem] short:w-[14rem]">
      {best.length > 0 && (
        <header className="border-ink bg-gold px-4 wide:border-b-[3px] py-2 text-center font-display short:py-1">
          <h2 className="text-2xl leading-tight short:text-xl">MVP</h2>
          <p className="break-words text-4xl leading-tight short:text-2xl">{best.map((s) => s.nickname).join(', ')}</p>
        </header>
      )}
      <div className="hidden min-h-0 overflow-y-auto wide:block">
        <MemberRows members={standings} />
      </div>
    </section>
  );
}
