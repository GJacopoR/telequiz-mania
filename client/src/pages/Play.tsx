import { useState, type FormEvent } from 'react';
import { GAMES, MATCH_UNITS, NICKNAME_MAX, ROOM_CODE_LENGTH, isUntimed, type Intro, type RoomState } from '@telequiz/shared';
import { Button } from '../components/Button';
import { GameIcon } from '../components/GameIcon';
import { Logo } from '../components/Logo';
import { StatusDot } from '../components/StatusDot';
import { TeamPicker } from '../components/TeamPicker';
import { useConnection } from '../socket';
import { playerJoin, playerLeave, playerResume, useStore } from '../store';
import { PlayGame } from './PlayGame';
import { PlayTournament } from './PlayTournament';
import '../update';

export default function Play() {
  useConnection(playerResume);
  const room = useStore((s) => s.room);
  const playerToken = useStore((s) => s.playerToken);

  return (
    <main className={`screen screen-still flex flex-col ${room?.phase === 'playing' ? 'screen-fit' : ''}`}>
      {!playerToken ? (
        <>
          <Logo className="pt-2 text-center text-5xl short:hidden" />
          <JoinForm />
        </>
      ) : (
        <Session room={room} />
      )}
    </main>
  );
}

function Session({ room }: { room: RoomState | null }) {
  if (room?.intro) return <IntroWait intro={room.intro} />;
  if (room?.game) return <PlayGame game={room.game} />;
  if (room?.tournament) return <PlayTournament tournament={room.tournament} />;
  if (room) return <WaitingRoom room={room} />;
  return (
    <p role="status" className="m-auto text-center font-display text-3xl">
      Rientro in studio…
      {import.meta.env.MODE === 'relay' && (
        <span className="mt-3 block font-sans text-xl font-bold">Se non succede niente, controlla che il gioco sia aperto sulla TV.</span>
      )}
    </p>
  );
}

function IntroWait({ intro }: { intro: Intro }) {
  const { title } = GAMES.find((g) => g.id === intro.gameId)!;
  const icons = intro.lineup ?? [intro.gameId];

  return (
    <section role="status" className="pop m-auto flex w-full max-w-md animate-pop flex-col items-center gap-3 rounded-3xl bg-cream p-6 text-center text-ink short:max-w-2xl short:p-4">
      <div className="flex justify-center gap-2">
        {icons.map((gameId, i) => (
          <GameIcon key={i} gameId={gameId} className={icons.length > 3 ? 'h-12 w-12' : 'h-16 w-16 short:h-12 short:w-12'} />
        ))}
      </div>
      <h1 className="font-display text-3xl leading-tight">{intro.kind === 'opening' ? 'Telio presenta la sfida' : `Telio ${intro.isKnown ? 'presenta' : 'spiega'} ${title}`}</h1>
      <p className="text-xl font-bold leading-snug text-plum">Guarda la TV: si comincia tra poco.</p>
    </section>
  );
}

const INPUT =
  'mt-2 block h-16 w-full rounded-2xl border-[3px] border-ink bg-white px-5 font-display text-3xl text-ink';

function JoinForm() {
  const notice = useStore((s) => s.notice);
  const [code, setCode] = useState(
    () => new URLSearchParams(window.location.search).get('room')?.toUpperCase().slice(0, ROOM_CODE_LENGTH) ?? '',
  );
  const [nickname, setNickname] = useState(useStore.getState().nickname);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    await playerJoin(code, nickname);
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="pop m-auto flex w-full max-w-md flex-col gap-4 rounded-3xl bg-cream p-5 text-ink short:max-w-2xl">
      <h1 className="text-center font-display text-3xl">Entra in studio</h1>
      <label className="text-lg font-bold">
        Codice stanza
        <input
          className={`${INPUT} uppercase tracking-[0.3em]`}
          name="room"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={ROOM_CODE_LENGTH}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          required
        />
      </label>
      <label className="text-lg font-bold">
        Il tuo nome
        <input
          className={INPUT}
          name="nickname"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          maxLength={NICKNAME_MAX}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          required
        />
      </label>
      {notice && (
        <p role="alert" className="rounded-2xl bg-red px-5 py-3 text-lg font-bold text-white">
          {notice}
        </p>
      )}
      <Button type="submit" size="lg" className="mt-2" disabled={pending}>
        {pending ? 'Un attimo…' : 'Entra in gioco'}
      </Button>
    </form>
  );
}

function WaitingRoom({ room }: { room: RoomState }) {
  const nickname = useStore((s) => s.nickname);
  const online = useStore((s) => s.online);
  const game = GAMES.find((g) => g.id === room.selectedGame)!;
  const isTeamGame = room.mode === 'squadre';
  const isTournament = room.format === 'torneo';
  // A TV that has not updated yet sends no settings.
  const isRace = room.settings?.isRace ?? false;
  const length = room.matchLength[room.selectedGame];
  const icons = isTournament ? room.lineup.map((entry) => entry.gameId) : [game.id];

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 tight:gap-3 short:max-w-3xl short:gap-2">
      <header className="flex items-center justify-between gap-4">
        <p role="status" className="flex items-center gap-3 text-lg font-bold">
          <StatusDot online={online} />
          {online ? 'In linea' : 'Riconnessione…'}
        </p>
        <p className="text-lg font-bold">
          Stanza <strong className="font-display text-2xl font-normal tracking-widest text-gold">{room.code}</strong>
        </p>
      </header>

      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center tight:gap-3 short:flex-row short:flex-wrap short:gap-2 short:text-left">
        <h1 className={`max-w-full break-words pop-text font-display text-6xl leading-tight text-gold short:flex-1 short:text-center ${isTeamGame ? 'tight:text-4xl short:text-3xl' : 'tight:text-5xl short:text-5xl'}`}>{nickname}</h1>
        {isTeamGame && <TeamPicker players={room.players} />}
        <section className={`pop flex w-full animate-pop flex-col items-center gap-2 rounded-3xl bg-cream p-5 text-center text-ink tight:gap-1 tight:p-3 short:flex-1 short:gap-0 short:p-2 ${isTeamGame ? 'short:py-0.5' : ''}`}>
          <div className={`justify-center gap-2 ${isTeamGame ? 'hidden' : 'flex'}`}>
            {icons.map((gameId, i) => (
              <GameIcon key={i} gameId={gameId} className={`tight:h-12 tight:w-12 short:h-8 short:w-8 ${icons.length > 3 ? 'h-12 w-12' : 'h-20 w-20'}`} />
            ))}
          </div>
          <p className={`text-lg leading-tight text-plum ${isTeamGame ? 'short:hidden' : ''}`}>Gioco scelto</p>
          <p className="font-display text-3xl leading-tight tight:text-2xl short:text-2xl">{isTournament ? 'Torneo' : game.title}</p>
          <p className="text-lg leading-tight text-plum">{isTournament ? `${room.lineup.length} giochi` : `${length} ${MATCH_UNITS[room.selectedGame]}${isUntimed(room.selectedGame, length) ? ' · Senza tempo' : ''}`}{isRace && ' · Vince il primo'}</p>
        </section>
        {!isTeamGame && (
          <p className="text-xl font-bold leading-snug short:hidden">Guarda la TV: si comincia quando l’host dà il via.</p>
        )}
      </div>

      <Button variant="secondary" size="sm" className="w-full" disabled={!online} onClick={playerLeave}>
        Esci dalla stanza
      </Button>
    </div>
  );
}
