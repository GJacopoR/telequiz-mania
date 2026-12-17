import { useEffect } from 'react';
import { GAMES, MATCH_LENGTHS, MATCH_UNITS, type RoomState } from '@telequiz/shared';
import { Button } from '../components/Button';
import { GameCard } from '../components/GameCard';
import { HostHeader } from '../components/HostHeader';
import { Logo } from '../components/Logo';
import { PlayerList } from '../components/PlayerList';
import { QrCode } from '../components/QrCode';
import { RoomCode } from '../components/RoomCode';
import { useConnection } from '../socket';
import { unlockSound } from '../sound';
import { primeSpeech } from '../speech';
import { hostJoin, removePlayer, selectGame, setMatchLength, startGame, useStore } from '../store';
import { HostGame } from './HostGame';

export default function Host() {
  useConnection(hostJoin);
  const room = useStore((s) => s.room);
  const online = useStore((s) => s.online);
  const game = room?.game;

  useEffect(() => {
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
  const fit = !game ? '' : game.step === 'question' || game.step === 'reveal' ? 'screen-fit' : 'screen-fit-all';

  return (
    <main className={`screen flex flex-col gap-3 sm:gap-4 short:gap-2 ${fit}`}>
      {room && game ? (
        <HostGame game={game} players={room.players} />
      ) : (
        <>
          <HostHeader>
            <Logo className="text-5xl" />
          </HostHeader>
          {room && <Lobby room={room} online={online} />}
        </>
      )}
    </main>
  );
}

function Lobby({ room, online }: { room: RoomState; online: boolean }) {
  const { players, selectedGame, matchLength, code } = room;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 wide:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]">
      <JoinPanel code={code} />
      <div className="flex min-h-0 min-w-0 flex-col gap-4 pr-1">
        <section aria-label="Scegli il gioco" className="grid auto-rows-fr gap-4 sm:grid-cols-6">
          {GAMES.map((game) => (
            <GameCard
              key={game.id}
              game={game}
              selected={game.id === selectedGame}
              onSelect={() => selectGame(game.id)}
            />
          ))}
        </section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label={`Numero di ${MATCH_UNITS[selectedGame]}`} className="flex items-center gap-2">
            <span className="mr-1 text-2xl font-bold capitalize">{MATCH_UNITS[selectedGame]}</span>
            {MATCH_LENGTHS[selectedGame].map((count) => (
              <button
                key={count}
                type="button"
                aria-pressed={count === matchLength[selectedGame]}
                onClick={() => setMatchLength(count)}
                className={`h-[max(3.5rem,48px)] w-[max(4rem,48px)] pop pop-press rounded-2xl font-display text-3xl text-ink ${
                  count === matchLength[selectedGame] ? 'bg-gold' : 'bg-cream'
                }`}
              >
                {count}
              </button>
            ))}
          </div>
          <Button size="lg" disabled={!online || players.length === 0} onClick={startGame}>
            Inizia partita
          </Button>
        </div>
        <section className="flex min-h-0 flex-1 flex-col gap-3 pt-1">
          <h2 className="pop-text font-display text-3xl">
            Giocatori <span className="text-gold">{players.length}</span>
          </h2>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <PlayerList players={players} onRemove={removePlayer} />
          </div>
        </section>
      </div>
    </div>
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
          <p className="text-xl leading-snug text-plum">
            Stesso Wi-Fi della TV, oppure vai su
            <span className="block text-2xl font-bold text-ink">{joinUrl.replace(/^http:\/\/|\?.*$/g, '')}</span>
          </p>
        </>
      ) : (
        <p className="text-2xl font-bold text-rust">Nessuna rete trovata. Collega il PC al Wi-Fi e ricarica la pagina.</p>
      )}
      <RoomCode code={code} />
    </section>
  );
}
