import { create } from 'zustand';

const MUTED_KEY = 'telequiz:muted';

export const useSound = create(() => ({
  muted: localStorage.getItem(MUTED_KEY) === '1',
  unlocked: false,
}));

let ctx: AudioContext | null = null;

// Browsers only allow audio after a user gesture, so call this from a click.
export function unlockSound() {
  const AudioContextClass =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return;

  if (!ctx) {
    const created = new AudioContextClass();
    created.onstatechange = () => useSound.setState({ unlocked: created.state === 'running' });
    ctx = created;
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
}

export function enableSound() {
  localStorage.setItem(MUTED_KEY, '0');
  useSound.setState({ muted: false });
  unlockSound();
  void ctx?.resume().then(playChime);
}

export function toggleSound() {
  const { muted, unlocked } = useSound.getState();
  if (muted || !unlocked) return enableSound();
  localStorage.setItem(MUTED_KEY, '1');
  useSound.setState({ muted: true });
}

function play(type: OscillatorType, volume: number, notes: [frequency: number, start: number, duration: number][]) {
  if (!ctx || ctx.state !== 'running' || useSound.getState().muted) return;

  for (const [frequency, start, duration] of notes) {
    const from = ctx.currentTime + start;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, from);
    gain.gain.exponentialRampToValueAtTime(volume, from + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, from + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(from);
    oscillator.stop(from + duration);
  }
}

const playChime = () =>
  play('triangle', 0.25, [
    [784, 0, 0.15],
    [1047, 0.12, 0.3],
  ]);

export const playQuestion = () =>
  play('triangle', 0.25, [
    [523, 0, 0.2],
    [659, 0.12, 0.2],
    [784, 0.24, 0.45],
  ]);

export const playHint = () =>
  play('triangle', 0.2, [
    [880, 0, 0.1],
    [1175, 0.08, 0.2],
  ]);

// Soft, because several players can miss at once.
export const playWrong = () =>
  play('triangle', 0.12, [
    [196, 0, 0.12],
    [147, 0.1, 0.18],
  ]);

export const playChain = () =>
  play('square', 0.07, [
    [392, 0, 0.1],
    [523, 0.1, 0.1],
    [659, 0.2, 0.1],
    [784, 0.3, 0.35],
  ]);

// A letter that lights up by itself, every two seconds: softer than a hint.
export const playLetter = () => play('triangle', 0.08, [[1047, 0, 0.12]]);

export const playStop = () =>
  play('square', 0.07, [
    [659, 0, 0.09],
    [440, 0.1, 0.25],
  ]);

export const playTick = () => play('square', 0.04, [[1000, 0, 0.06]]);

export const playReveal = () =>
  play('triangle', 0.25, [
    [392, 0, 0.18],
    [784, 0.16, 0.6],
    [988, 0.16, 0.6],
  ]);

export const playFanfare = () =>
  play('sawtooth', 0.1, [
    [523, 0, 0.16],
    [523, 0.18, 0.16],
    [523, 0.36, 0.16],
    [659, 0.54, 0.4],
    [587, 0.96, 0.16],
    [659, 1.14, 0.16],
    [784, 1.32, 1],
    [1047, 1.32, 1],
  ]);
