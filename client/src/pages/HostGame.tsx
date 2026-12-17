import { useEffect, useRef } from 'react';
import type { GameState, Player } from '@telequiz/shared';
import { presenterLine } from '../presenter';
import { playChain, playFanfare, playHint, playQuestion, playReveal } from '../sound';
import { speak, stopSpeaking } from '../speech';
import { HostCatena } from './HostCatena';
import { HostQuiz } from './HostQuiz';

export function HostGame({ game, players }: { game: GameState; players: Player[] }) {
  // Changes once per step, not on every state update.
  const cue = game.kind === 'quiz' ? `${game.step}-${game.index}` : `${game.step}-${game.chain}-${'active' in game ? game.active : ''}`;
  useStepSounds(game, cue);
  useHintSound(game);
  usePresenterVoice(game, cue);

  return game.kind === 'quiz' ? <HostQuiz quiz={game} players={players} /> : <HostCatena game={game} players={players} />;
}

const STEP_SOUNDS = {
  question: playQuestion,
  link: playQuestion,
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

function useHintSound(game: GameState) {
  const letters = game.kind === 'catena' && game.step === 'link' ? game.mask.filter(Boolean).length : 0;

  useEffect(() => {
    if (letters > 1) playHint();
  }, [letters]);
}

// Lets each sound effect finish before the presenter talks.
const SPEECH_DELAY = { question: 650, link: 650, reveal: 750, leaderboard: 250, finished: 2300 };

function usePresenterVoice(game: GameState, cue: string) {
  useEffect(() => {
    speak(presenterLine(game), SPEECH_DELAY[game.step]);
    return stopSpeaking;
  }, [cue]);
}
