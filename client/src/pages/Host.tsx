import { useEffect, type ReactNode } from 'react';
import { GAMES, MATCH_UNITS, canStart, isUntimed, singleMatchLengths, type GameMode, type MatchFormat, type RoomState } from '@telequiz/shared';
import { Button } from '../components/Button';
import { GameCard } from '../components/GameCard';
import { HostHeader } from '../components/HostHeader';
import { LineupEditor } from '../components/LineupEditor';
import { Logo } from '../components/Logo';
import { PlayerList } from '../components/PlayerList';
import { QrCode } from '../components/QrCode';
import { RoomCode } from '../components/RoomCode';
import { onExtendScreen } from '../presenter';
import { BetaNote } from '../relay/BetaNote';
import { useConnection } from '../socket';
import { unlockSound, useSound } from '../sound';
import { isPresenterOn, primeSpeech, usePresenter } from '../speech';
import { extendAuto, hostJoin, removePlayer, selectGame, setFormat, setMatchLength, setMode, setPresenter, startGame, useStore } from '../store';
import '../update';
import { HostGame } from './HostGame';
import { HostIntro } from './HostIntro';
import { HostTournament } from './HostTournament';

export default function Host() {
  useConnection(hostJoin);
  const room = useStore((s) => s.room);
  const online = useStore((s) => s.online);
  const game = room?.game;
  const tournament = room?.tournament ?? null;
  const canSpeak = usePresenter((s) => s.enabled && s.hasVoice);
  const muted = useSound((s) => s.muted);
  const isOn = canSpeak && !muted;

  useEffect(() => {
    if (online) setPresenter(isPresenterOn());
  }, [isOn]);

  useEffect(() => {
    // Lines are also built while Telio is off.
    onExtendScreen(() => isPresenterOn() && extendAuto());
    document.documentElement.classList.add('tv');
    const unlock = () => {
      unlockSound();
      primeSpeech();
    };
    document.addEventListener('click', unlock, true);
    return () => {
      document.documentElement.classList.remove('tv');
      document.removeEventListener('click', unlock, true);
    };
  }, []);

  // Only the question can be taller than a portrait phone; the other steps scroll their lists instead.
  const fit = room?.phase !== 'playing' ? '' : game?.step === 'question' || game?.step === 'reveal' ? 'screen-fit' : 'screen-fit-all';

  return (
    <main className={`screen flex flex-col gap-3 sm:gap-4 short:gap-2 ${fit}`}>
      {room?.intro ? (
        <HostIntro intro={room.intro} mode={room.mode} />
      ) : room && game ? (
        <HostGame game={game} players={room.players} tournament={tournament} />
      ) : room && tournament ? (
        <HostTournament room={room} tournament={tournament} />
      ) : (
        <>
          <HostHeader>
            <Logo className="text-5xl" />
            {room && (
              <div role="group" aria-label="Formato" className="flex items-center gap-2">
                {FORMATS.map(({ id, label }) => (
                  <Choice key={id} isChosen={id === room.format} onClick={() => setFormat(id)}>
                    {label}
                  </Choice>
                ))}
              </div>
            )}
          </HostHeader>
          {room && <Lobby room={room} online={online} />}
        </>
      )}
    </main>
  );
}

const FORMATS: { id: MatchFormat; label: string }[] = [
  { id: 'partita', label: 'Partita' },
  { id: 'torneo', label: 'Torneo' },
];

const MODES: { id: GameMode; label: string }[] = [
  { id: 'solo', label: 'Solo' },
  { id: 'squadre', label: 'Squadre' },
];

function Lobby({ room, online }: { room: RoomState; online: boolean }) {
  const { players, mode, format, lineup, selectedGame, matchLength, code } = room;
  const isTournament = format === 'torneo';
  const isReady = canStart(mode, players);
  const isTeamMissing = players.length > 0 && !isReady;
  const title = (
    <h2 className="pop-text font-display text-3xl">
      Giocatori <span className="text-gold">{players.length}</span>
      {isTeamMissing && (
        <span className="ml-4 font-sans text-2xl font-bold">Serve almeno un giocatore in linea per squadra.</span>
      )}
    </h2>
  );

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 wide:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]">
      <JoinPanel code={code} />
      <div className="flex min-h-0 min-w-0 flex-col gap-4 pr-1">
        {import.meta.env.MODE === 'relay' && <BetaNote className="wide:hidden" />}
        {isTournament ? (
          <LineupEditor lineup={lineup} />
        ) : (
          <section aria-label="Scegli il gioco" className="grid auto-rows-fr gap-4 sm:grid-cols-12">
            {GAMES.map((game) => (
              <GameCard
                key={game.id}
                game={game}
                selected={game.id === selectedGame}
                onSelect={() => selectGame(game.id)}
              />
            ))}
          </section>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Modalità" className="flex items-center gap-2">
            {MODES.map(({ id, label }) => (
              <Choice key={id} isChosen={id === mode} onClick={() => setMode(id)}>
                {label}
              </Choice>
            ))}
          </div>
          {!isTournament && (
            // This group may be wider than a phone.
            <div role="group" aria-label={`Numero di ${MATCH_UNITS[selectedGame]}`} className="flex flex-wrap items-center gap-2">
              {/* The quiz has one choice more, which says "domande" itself. With this word too, a TV would need another row, and the players would not fit. */}
              <span className={`mr-1 text-2xl font-bold capitalize ${selectedGame === 'quiz' ? 'wide:hidden' : ''}`}>{MATCH_UNITS[selectedGame]}</span>
              {singleMatchLengths(selectedGame).map((count) => (
                <Choice key={count} isChosen={count === matchLength[selectedGame]} onClick={() => setMatchLength(count)}>
                  {isUntimed(selectedGame, count) ? <UntimedLabel text={`${count} ${MATCH_UNITS[selectedGame]}`} /> : count}
                </Choice>
              ))}
            </div>
          )}
          <Button size="lg" className="ml-auto" disabled={!online || !isReady} onClick={startGame}>
            {isTournament ? 'Inizia torneo' : 'Inizia partita'}
          </Button>
        </div>
        <section className="flex min-h-0 flex-1 flex-col gap-3 pt-1">
          {import.meta.env.MODE === 'relay' ? (
            // Beside the title on a TV: a row of its own would push the players off the screen. There is no room for it next to the notice.
            <div className="flex items-center gap-5">
              {title}
              {!isTeamMissing && <BetaNote className="hidden min-w-0 flex-1 wide:block" />}
            </div>
          ) : (
            title
          )}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <PlayerList players={players} onRemove={removePlayer} />
          </div>
        </section>
      </div>
    </div>
  );
}

// On two lines, for the same reason.
const UntimedLabel = ({ text }: { text: string }) => (
  <span className="block text-xl leading-none">
    <span className="block">
      {text}
      <span className="sr-only"> · </span>
    </span>
    Senza tempo
  </span>
);

function Choice({ isChosen, onClick, children }: { isChosen: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={isChosen}
      onClick={onClick}
      className={`h-[max(3.5rem,48px)] min-w-[max(4rem,48px)] pop pop-press rounded-2xl px-3 font-display text-3xl text-ink ${
        isChosen ? 'bg-gold' : 'bg-cream'
      }`}
    >
      {children}
    </button>
  );
}

function JoinPanel({ code }: { code: string }) {
  const joinUrl = useStore((s) => s.joinUrl);

  return (
    <section className="flex min-w-0 flex-col items-center justify-between gap-4 pop rounded-3xl bg-cream p-4 text-center text-ink sm:p-5">
      <h1 className="font-display text-4xl">Inquadra e gioca</h1>
      {joinUrl ? (
        <>
          <QrCode value={joinUrl} className="min-h-0 w-full max-w-[18rem] flex-1 short:flex-none" />
          {import.meta.env.MODE === 'relay' ? (
            <button type="button" className="min-h-[48px] w-full text-2xl font-bold underline" onClick={() => navigator.clipboard.writeText(joinUrl)}>
              Copia il link
            </button>
          ) : (
            <p className="text-xl leading-snug text-plum">
              Stesso Wi-Fi della TV, oppure vai su
              <span className="block text-2xl font-bold text-ink">{joinUrl.replace(/^http:\/\/|\?.*$/g, '')}</span>
            </p>
          )}
        </>
      ) : (
        <p className="text-2xl font-bold text-rust">Nessuna rete trovata. Collega il PC al Wi-Fi e ricarica la pagina.</p>
      )}
      <RoomCode code={code} />
    </section>
  );
}
