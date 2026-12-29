import { useEffect } from 'react';
import { GAMES, MATCH_UNITS, canStart, isUntimed, singleMatchLengths, type GameMode, type MatchFormat, type RoomState } from '@telequiz/shared';
import { Button } from '../components/Button';
import { GameCard } from '../components/GameCard';
import { HostHeader } from '../components/HostHeader';
import { LineupEditor } from '../components/LineupEditor';
import { Logo } from '../components/Logo';
import { PlayerList } from '../components/PlayerList';
import { QrCode } from '../components/QrCode';
import { RoomCode } from '../components/RoomCode';
import { Segmented } from '../components/Segmented';
import { SettingsPanel } from '../components/SettingsPanel';
import { onExtendScreen } from '../presenter';
import { OnlineNote } from '../relay/OnlineNote';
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
            <Logo className="text-[2rem] sm:text-5xl" />
            {import.meta.env.MODE === 'relay' && <OnlineNote isShort className="hidden min-w-0 flex-1 text-center font-sans text-lg [text-wrap:balance] wide:block" />}
          </HostHeader>
          {room && <Lobby room={room} online={online} />}
        </>
      )}
      {room && <SettingsPanel room={room} />}
    </main>
  );
}

const FORMATS: { value: MatchFormat; text: string }[] = [
  { value: 'partita', text: 'Partita' },
  { value: 'torneo', text: 'Torneo' },
];

const MODES: { value: GameMode; text: string }[] = [
  { value: 'solo', text: 'Solo' },
  { value: 'squadre', text: 'Squadre' },
];

const PLAYABLE = GAMES.filter((g) => g.available);

// Two panels of the same height: how to join, and the match from its format down to the button that starts it.
function Lobby({ room, online }: { room: RoomState; online: boolean }) {
  const { players, mode, format, lineup, selectedGame, matchLength, code } = room;
  const isTournament = format === 'torneo';
  const isReady = canStart(mode, players);
  const units = MATCH_UNITS[selectedGame];

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 pb-1 wide:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
      <JoinPanel code={code} />
      {import.meta.env.MODE === 'relay' && <OnlineNote isShort className="text-center [text-wrap:balance] wide:hidden" />}
      <div className="flex min-h-0 min-w-0 flex-col gap-3 rounded-3xl bg-ink/40 p-4 short:p-3">
        <div className="grid shrink-0 gap-3 sm:grid-cols-2">
          <Segmented label="Formato" value={format} options={FORMATS} onChange={setFormat} />
          <Segmented label="Modalità" value={mode} options={MODES} onChange={setMode} />
        </div>
        {isTournament ? (
          <LineupEditor lineup={lineup} />
        ) : (
          <>
            <section aria-label="Scegli il gioco" className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-4">
              {PLAYABLE.map((game) => (
                <GameCard key={game.id} game={game} selected={game.id === selectedGame} onSelect={() => selectGame(game.id)} />
              ))}
            </section>
            <Segmented
              label={`Numero di ${units}`}
              value={matchLength[selectedGame]}
              options={singleMatchLengths(selectedGame).map((count) => {
                const isLong = isUntimed(selectedGame, count);
                return { value: count, text: <Length count={count} text={isLong ? 'senza tempo' : units} />, name: `${count} ${units}${isLong ? ' · Senza tempo' : ''}` };
              })}
              onChange={setMatchLength}
            />
          </>
        )}
        <section className="flex min-h-0 flex-1 flex-col gap-3 short:gap-2">
          {/* The teams have their own titles. */}
          <h2 className={`pop-text font-display text-2xl leading-none ${mode === 'squadre' && players.length > 0 ? 'sr-only' : ''}`}>
            Giocatori <span className="text-gold">{players.length}</span>
          </h2>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {players.length > 0 ? (
              <PlayerList players={players} onRemove={removePlayer} />
            ) : (
              <p className="text-xl font-bold">Inquadra il codice QR con il telefono per entrare.</p>
            )}
          </div>
        </section>
        {/* On a phone on its side the page scrolls, and the button stays in sight. */}
        <Button variant="go" size="lg" className="shrink-0 leading-none short:sticky short:bottom-2 short:z-10" disabled={!online || !isReady} onClick={startGame}>
          <span className="block">{isTournament ? 'Inizia torneo' : 'Inizia partita'}</span>
          {/* Inside the button, so that nothing moves when it comes and goes. */}
          {!isReady && (
            <span className="block pb-1 font-sans text-lg font-bold leading-none">
              {players.length > 0 ? 'Serve almeno un giocatore in linea per squadra.' : 'Serve almeno un giocatore.'}
            </span>
          )}
        </Button>
      </div>
    </div>
  );
}

// On one row, or two where there is no room.
const Length = ({ count, text }: { count: number; text: string }) => (
  <span className="flex flex-wrap items-baseline justify-center gap-x-[0.3em]">
    {count} <span className="text-sm leading-none sm:text-xl sm:leading-none">{text}</span>
  </span>
);

function JoinPanel({ code }: { code: string }) {
  const joinUrl = useStore((s) => s.joinUrl);

  return (
    <section className="flex min-w-0 flex-col items-center justify-between gap-3 pop rounded-3xl bg-cream p-4 text-center text-ink">
      <h1 className="font-display text-3xl leading-none">Inquadra e gioca</h1>
      {joinUrl ? (
        <>
          <QrCode value={joinUrl} className="max-h-[18rem] min-h-0 w-full max-w-[18rem] flex-1 short:flex-none" />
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
