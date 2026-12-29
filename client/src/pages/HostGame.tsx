import { useEffect, useRef } from 'react';
import type { GameState, Player, TournamentState } from '@telequiz/shared';
import { SPEECH_DELAY, clueLine, hintLine, presenterLine, stopLine } from '../presenter';
import { playChain, playFanfare, playHint, playLetter, playQuestion, playReveal, playStop, playWrong } from '../sound';
import { onSpeechEnd, speak, usePresenter, useSpeech } from '../speech';
import { endReading, useStore } from '../store';
import { HostCatena } from './HostCatena';
import { HostFilo, hintTime } from './HostFilo';
import { HostLettere } from './HostLettere';
import { HostQuiz } from './HostQuiz';

export function HostGame({ game, players, tournament }: { game: GameState; players: Player[]; tournament: TournamentState | null }) {
  // Changes once per step, not on every state update. The board opens while Telio may still be asking for the letters.
  const cue = `${game.step === 'board' ? 'call' : game.step}-${game.index}`;
  useStepSounds(game, cue);
  useCatenaSounds(game);
  useFiloSounds(game);
  useLettereSounds(game, players);
  useSpeech(cue, () => presenterLine(game, tournament, useStore.getState().room?.isAuto), SPEECH_DELAY[game.step]);
  useReadingEnd(game);

  if (game.kind === 'quiz') return <HostQuiz quiz={game} players={players} />;
  if (game.kind === 'catena') return <HostCatena game={game} players={players} />;
  return game.kind === 'filo' ? <HostFilo game={game} players={players} /> : <HostLettere game={game} players={players} />;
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
  call: playQuestion,
  board: null,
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

// A soft note for each letter, and Telio says who stopped the board.
function useLettereSounds(game: GameState, players: Player[]) {
  const board = game.kind === 'lettere' && game.step === 'board' ? game : null;
  const lit = board?.lit ?? 0;
  const wrongGuesses = board?.wrongGuesses ?? 0;
  const stopper = players.find((p) => p.id === board?.stoppedBy)?.nickname;

  useEffect(() => {
    if (lit > 0) playLetter();
  }, [lit]);

  useEffect(() => {
    if (wrongGuesses > 0) playWrong();
  }, [wrongGuesses]);

  useEffect(() => {
    if (!stopper) return;
    playStop();
    speak(stopLine(stopper), 350);
  }, [stopper]);
}
