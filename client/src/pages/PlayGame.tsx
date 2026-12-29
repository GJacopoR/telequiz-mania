import type { GameState } from '@telequiz/shared';
import { FinishedActions, Newcomer, PlayerBar, ScoreCard } from '../components/PlayerPanels';
import { useStore } from '../store';
import { CatenaFeedback, GuessPad } from './PlayCatena';
import { FiloFeedback, FiloPad } from './PlayFilo';
import { BoardPad, CallPad, LettereFeedback } from './PlayLettere';
import { AnswerPad, QuizFeedback } from './PlayQuiz';

export function PlayGame({ game }: { game: GameState }) {
  const playerId = useStore((s) => s.playerId);
  const isTournament = useStore((s) => s.room?.tournament != null);
  const me = game.standings.find((s) => s.playerId === playerId);
  if (!me) return <Newcomer />;

  if (game.step === 'question') return <AnswerPad key={game.question.text} quiz={game} me={me} />;
  if (game.step === 'word') return <GuessPad key={game.endsAt} game={game} me={me} />;
  if (game.step === 'call') return <CallPad key={`${game.matchId} ${game.index}`} game={game} me={me} />;
  if (game.step === 'board') return <BoardPad key={`${game.matchId} ${game.index}`} game={game} me={me} />;
  if (game.step === 'clue') return <FiloPad key={`${game.matchId} ${game.index}`} game={game} me={me} />;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 short:gap-2">
      <PlayerBar me={me} />
      <div className="flex min-h-0 flex-1 flex-col items-stretch justify-center gap-4 wide:flex-row">
        {game.step === 'reveal' &&
          (game.kind === 'quiz' ? (
            <QuizFeedback quiz={game} me={me} />
          ) : game.kind === 'catena' ? (
            <CatenaFeedback game={game} me={me} />
          ) : game.kind === 'filo' ? (
            <FiloFeedback game={game} me={me} />
          ) : (
            <LettereFeedback game={game} me={me} />
          ))}
        <ScoreCard me={me} players={game.standings.length} isFinished={game.step === 'finished'} />
      </div>
      {game.step === 'finished' &&
        (isTournament ? (
          <p role="status" className="text-center text-xl font-bold short:text-base">
            Guarda la TV: sta per arrivare la classifica del torneo.
          </p>
        ) : (
          <FinishedActions />
        ))}
    </div>
  );
}
