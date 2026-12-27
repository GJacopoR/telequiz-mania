import { useEffect, useRef } from 'react';
import type { GameState, Player, TournamentState } from '@telequiz/shared';
import { SPEECH_DELAY, clueLine, hintLine, presenterLine } from '../presenter';
import { playChain, playFanfare, playHint, playQuestion, playReveal, playWrong } from '../sound';
import { onSpeechEnd, speak, usePresenter, useSpeech } from '../speech';
import { endReading, useStore } from '../store';
import { HostCatena } from './HostCatena';
import { HostFilo, hintTime } from './HostFilo';
import { HostQuiz } from './HostQuiz';

export function HostGame({ game, players, tournament }: { game: GameState; players: Player[]; tournament: TournamentState | null }) {
  // Changes once per step, not on every state update.
  const cue = `${game.step}-${game.index}`;
  useStepSounds(game, cue);
  useCatenaSounds(game);
  useFiloSounds(game);
  useSpeech(cue, () => presenterLine(game, tournament, useStore.getState().room?.isAuto), SPEECH_DELAY[game.step]);
  useReadingEnd(game);

  if (game.kind === 'quiz') return <HostQuiz quiz={game} players={players} />;
  return game.kind === 'catena' ? <HostCatena game={game} players={players} /> : <HostFilo game={game} players={players} />;
}

// The room waits for Telio to finish the question. After `useSpeech`, which starts him.
function useReadingEnd(game: GameState) {
  const isReading = game.step === 'question' && game.isReading;

  useEffect(() => {
    if (isReading) return onSpeechEnd(SPEECH_DELAY.question, () => endReading(game.index));
  }, [isReading, game.index]);
}

const STEP_SOUNDS = {
  question: playQuestion,
  word: playQuestion,
  clue: playQuestion,
  reveal: playReveal,
  leaderboard: null,
  finished: playFanfare,
};

function useStepSounds(game: GameState, cue: string) {
  const lastCue = useRef('');

  useEffect(() => {
    if (cue === lastCue.current) return;
    lastCue.current = cue;
    if (game.kind === 'catena' && game.step === 'leaderboard') playChain();
    else STEP_SOUNDS[game.step]?.();
  }, [cue]);
}

function useCatenaSounds(game: GameState) {
  const isGuessing = game.kind === 'catena' && game.step === 'word';
  const letters = isGuessing ? game.prefix.length : 0;
  const wrongGuesses = isGuessing ? game.wrongGuesses : 0;

  useEffect(() => {
    if (letters <= 1) return;
    playHint();
    // Never cuts off the two words Telio may still be reading.
    if (!usePresenter.getState().speaking) speak(hintLine(), 350);
  }, [letters]);

  useEffect(() => {
    if (wrongGuesses > 0) playWrong();
  }, [wrongGuesses]);
}

// Every clue after the first: a sound, and Telio reads it.
function useFiloSounds(game: GameState) {
  const clue = game.kind === 'filo' && game.step === 'clue' ? game : null;
  const shown = clue?.clues.length ?? 0;
  const wrongGuesses = clue?.wrongGuesses ?? 0;

  useEffect(() => {
    if (!clue || shown <= 1) return;
    playHint();
    speak(clueLine(clue, Date.now() - hintTime.current < 2_000), 350);
  }, [shown]);

  useEffect(() => {
    if (wrongGuesses > 0) playWrong();
  }, [wrongGuesses]);
}
