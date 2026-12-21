import { useEffect, useRef } from 'react';
import type { GameState, Player, TournamentState } from '@telequiz/shared';
import { hintLine, presenterLine } from '../presenter';
import { playChain, playFanfare, playHint, playQuestion, playReveal, playWrong } from '../sound';
import { speak, usePresenter, useSpeech } from '../speech';
import { HostCatena } from './HostCatena';
import { HostQuiz } from './HostQuiz';

export function HostGame({ game, players, tournament }: { game: GameState; players: Player[]; tournament: TournamentState | null }) {
  // Changes once per step, not on every state update.
  const cue = `${game.step}-${game.index}`;
  useStepSounds(game, cue);
  useCatenaSounds(game);
  useSpeech(cue, () => presenterLine(game, tournament), SPEECH_DELAY[game.step]);

  // Il Filo Comune has no screens yet.
  if (game.kind === 'filo') return null;
  return game.kind === 'quiz' ? <HostQuiz quiz={game} players={players} /> : <HostCatena game={game} players={players} />;
}

const STEP_SOUNDS = {
  question: playQuestion,
  word: playQuestion,
  clue: null,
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

// Lets each sound effect finish before the presenter talks.
const SPEECH_DELAY = { question: 650, word: 650, clue: 650, reveal: 750, leaderboard: 250, finished: 2300 };
