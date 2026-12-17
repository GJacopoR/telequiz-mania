import type { CatenaState, LinkRevealStep, LinkStep, Player } from '@telequiz/shared';
import { Button } from '../components/Button';
import { Gigi } from '../components/Gigi';
import { LetterTiles } from '../components/LetterTiles';
import { ACTION, Countdown, Stage } from '../components/Stage';
import { Leaderboard, Podium } from '../components/Standings';
import { TimerBar } from '../components/Timer';
import { usePresenter } from '../speech';
import { askHint, nextStep, skipTimer, useStore } from '../store';

type Board = LinkStep | LinkRevealStep;

export function HostCatena({ game, players }: { game: CatenaState; players: Player[] }) {
  switch (game.step) {
    case 'link':
    case 'reveal':
      return <ChainView key={`${game.chain}-${game.active}`} game={game} players={players} />;
    case 'leaderboard':
      return (
        <Leaderboard
          standings={game.standings}
          progress={`Catena ${game.chain + 1} di ${game.chains}`}
          nextLabel="Prossima catena"
        />
      );
    case 'finished':
      return <Podium standings={game.standings} />;
  }
}

function ChainView({ game, players }: { game: Board; players: Player[] }) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);
  const { words, active } = game;
  const reveal = game.step === 'reveal' ? game : null;
  const solved = reveal ? reveal.results.filter((r) => r.points > 0).length : 0;
  const mood = !reveal ? 'neutral' : solved * 2 >= reveal.results.length ? 'happy' : 'surprised';
  const letters = game.step === 'link' ? game.mask : [...words[active]!.toUpperCase()];

  const letterSize =
    letters.length > 7 ? 'text-2xl sm:text-5xl wide:text-6xl short:text-3xl' : 'text-3xl sm:text-5xl wide:text-7xl short:text-4xl';

  return (
    <Stage
      title={
        <div className="pop-text flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1 text-3xl short:flex-nowrap">
          <h1 className="whitespace-nowrap">
            Catena <span className="text-gold">{`${game.chain + 1}/${game.chains}`}</span>
          </h1>
          <span className="ml-auto flex items-center gap-4">
            {game.step === 'link' ? (
              <Countdown label="Indovinato" endsAt={game.endsAt} doneIds={game.solvedIds} players={players} />
            ) : (
              <span>{solved === 0 ? 'Nessuno ha indovinato' : `Indovinata da ${solved}`}</span>
            )}
          </span>
        </div>
      }
      actions={
        game.step === 'link' ? (
          <>
            <Button variant="secondary" className={ACTION} disabled={!online} onClick={skipTimer}>
              Salta
            </Button>
            <Button className={ACTION} disabled={!online || !game.canHint} onClick={askHint}>
              Aiuto
            </Button>
          </>
        ) : (
          <Button className={`ml-auto short:ml-0 short:mt-auto ${ACTION}`} disabled={!online} onClick={nextStep}>
            Avanti
          </Button>
        )
      }
    >
      {game.step === 'link' ? (
        <TimerBar endsAt={game.endsAt} durationMs={game.durationMs} />
      ) : (
        <div className="h-4 shrink-0 short:h-3" />
      )}
      <ChainStrip words={words} active={active} isSolved={!!reveal} />
      <div className="flex min-h-0 flex-1 gap-4 wide:gap-8 short:gap-3">
        <ChainColumn words={words} active={active} isSolved={!!reveal} letters={letters} />
        {hasPresenter && <Gigi mood={mood} className="h-20 w-auto self-end sm:h-32 wide:h-[14rem] short:h-[6.5rem]" />}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-1 pb-1 pr-1">
          <WordCard word={words[active - 1]!} />
          <Connector text={reveal?.links[0]} />
          <LetterTiles letters={letters} solved={!!reveal} className={letterSize} />
          <Connector text={reveal?.links[1]} />
          <WordCard word={words[active + 1]!} />
        </div>
      </div>
    </Stage>
  );
}

const WordCard = ({ word }: { word: string }) => (
  <p data-word="neighbour" className="pop animate-rise rounded-3xl bg-cream px-8 py-2 text-center font-display text-4xl leading-tight text-ink sm:text-5xl wide:text-6xl short:rounded-2xl short:px-5 short:py-0.5 short:text-3xl">
    {word}
  </p>
);

// A bar between two words; at the reveal it explains why they go together.
function Connector({ text }: { text?: string }) {
  return (
    <div className="relative flex min-h-[1.25rem] w-full flex-auto items-center justify-center short:max-h-[2rem] wide:max-h-[5rem]">
      <span aria-hidden className="absolute inset-y-0 w-3 border-x-[3px] border-ink bg-amber short:w-2 short:border-x-2" />
      {text && (
        <span className="relative animate-pop rounded-full border-[3px] border-ink bg-white px-4 text-center text-lg font-extrabold leading-tight text-ink sm:text-2xl wide:text-3xl short:border-2 short:text-lg short:leading-tight">
          {text}
        </span>
      )}
    </div>
  );
}

interface ChainProps {
  words: (string | null)[];
  active: number;
  isSolved: boolean;
}

function colorOf(i: number, active: number, isSolved: boolean) {
  if (i % 2 === 0) return 'bg-cream text-ink';
  if (i < active || (i === active && isSolved)) return 'bg-emerald text-white';
  return i === active ? 'bg-gold text-ink' : 'bg-lilac text-plum';
}

function ChainColumn({ words, active, isSolved, letters }: ChainProps & { letters: (string | null)[] }) {
  return (
    <ol className="hidden w-[19rem] shrink-0 flex-col justify-center wide:flex short:hidden">
      {words.map((word, i) => (
        <li key={i} className="flex min-h-0 max-h-[5rem] flex-1 flex-col items-center">
          <span
            className={`flex w-full min-h-0 flex-1 items-center justify-center rounded-2xl border-[max(3px,0.13rem)] border-ink font-display text-2xl leading-none ${colorOf(i, active, isSolved)} ${
              i === active ? 'scale-105' : ''
            }`}
          >
            {i === active ? letters.map((letter) => letter ?? '_').join(' ') : (word ?? '?')}
          </span>
          {i < words.length - 1 && <span aria-hidden className="h-2 w-3 shrink-0 border-x-[3px] border-ink bg-amber" />}
        </li>
      ))}
    </ol>
  );
}

// Replaces the full chain where there is no room for it.
function ChainStrip({ words, active, isSolved }: ChainProps) {
  return (
    <div aria-hidden className="flex shrink-0 gap-1.5 wide:hidden short:flex">
      {words.map((_, i) => (
        <span key={i} className={`h-3 flex-1 rounded-full border-2 border-ink short:h-2.5 ${colorOf(i, active, isSolved)}`} />
      ))}
    </div>
  );
}
