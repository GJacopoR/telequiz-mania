import { useEffect } from 'react';
import { create } from 'zustand';
import { enableSound, useSound } from './sound';

const PRESENTER_KEY = 'telequiz:presenter';
const CHIME_MS = 450;
// Chrome drops an utterance queued right after cancel().
const SETTLE_MS = 200;
// A hung voice never fires `error`, so give up on it if it has not started by then.
const START_TIMEOUT_MS = 1500;
const VOICES_TIMEOUT_MS = 1000;
// A line that has not started by then, retry included, never will.
const SILENCE_MS = 4_000;

export const usePresenter = create(() => ({
  enabled: localStorage.getItem(PRESENTER_KEY) === '1',
  hasVoice: true,
  speaking: false,
}));

const synth = window.speechSynthesis as SpeechSynthesis | undefined;

let timer: ReturnType<typeof setTimeout> | undefined;
// Kept in module scope because Chrome can garbage-collect a running utterance and never fire `end`.
let current: SpeechSynthesisUtterance | null = null;
// WebKit only speaks later if the first utterance came from a user gesture. In Chrome that silent primer can hang and block the queue.
let needsPrimer = navigator.vendor.startsWith('Apple');
// Chrome lists its cloud voices first and the local ones a moment later.
let hasWaitedForVoices = false;

function debug(...args: unknown[]) {
  if (import.meta.env.DEV) console.debug('[Telio]', ...args);
}

// macOS ships these character voices in Italian too, and they sound robotic.
const NOVELTY = /^(eddy|flo|grandma|grandpa|nonna|nonno|reed|rocko|sandy|shelley)\b/i;

// Local voices always win: Chrome's cloud voices can hang without an error.
function scoreVoice({ name, lang, localService }: SpeechSynthesisVoice) {
  let score = localService ? 20 : 0;
  if (/^it[-_]IT/i.test(lang)) score += 1;
  if (/natural|neural|premium|enhanced|ottimizzata/i.test(name)) score += 8;
  if (NOVELTY.test(name)) score -= 5;
  return score;
}

function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  return voices
    .filter((v) => /^it\b/i.test(v.lang.replace('_', '-')))
    .sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
}

// Chrome loads voices asynchronously, so an empty list means "not yet", not "none".
function updateVoices() {
  const voices = synth?.getVoices() ?? [];
  usePresenter.setState({ hasVoice: synth !== undefined && (voices.length === 0 || pickVoice(voices) !== undefined) });
}
updateVoices();
synth?.addEventListener?.('voiceschanged', updateVoices);

export function stopSpeaking() {
  clearTimeout(timer);
  // Without a current utterance only the silent primer can be running, and it must finish.
  if (current && synth && (synth.speaking || synth.pending)) synth.cancel();
  current = null;
  usePresenter.setState({ speaking: false });
}

function say(text: string, voice: SpeechSynthesisVoice | undefined, canRetry: boolean) {
  if (!synth) return;
  const utterance = new SpeechSynthesisUtterance(text);
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? 'it-IT';
  utterance.rate = 1.05;
  utterance.pitch = 1.1;

  const fail = (reason: string) => {
    if (current !== utterance) return;
    debug('speech error:', reason, '| voice:', voice?.name ?? 'default it-IT');
    stopSpeaking();
    const isDeliberate = reason === 'interrupted' || reason === 'canceled' || reason === 'not-allowed';
    if (canRetry && !isDeliberate) timer = setTimeout(() => say(text, undefined, false), SETTLE_MS);
  };

  utterance.onstart = () => {
    if (current !== utterance) return;
    clearTimeout(timer);
    debug('started:', text);
    usePresenter.setState({ speaking: true });
  };
  utterance.onend = () => {
    if (current !== utterance) return;
    clearTimeout(timer);
    current = null;
    usePresenter.setState({ speaking: false });
  };
  utterance.onerror = (event) => fail(event.error);

  debug('voice:', voice ? `${voice.name} (${voice.localService ? 'local' : 'cloud'})` : 'default it-IT');
  current = utterance;
  if (synth.paused) synth.resume();
  synth.speak(utterance);
  timer = setTimeout(() => fail('start timeout'), START_TIMEOUT_MS);
}

export function speak(text: string, delayMs: number) {
  stopSpeaking();
  if (!synth || !usePresenter.getState().enabled) return;

  const giveUpAt = Date.now() + delayMs + VOICES_TIMEOUT_MS;
  const attempt = () => {
    if (useSound.getState().muted) return;
    const voices = synth.getVoices();
    const voice = pickVoice(voices);
    if (!voice?.localService && !hasWaitedForVoices && Date.now() < giveUpAt) {
      timer = setTimeout(attempt, 100);
      return;
    }
    hasWaitedForVoices = true;
    if (voices.length > 0 && !voice) return debug('no Italian voice among', voices.length);
    say(text, voice, voice !== undefined);
  };
  timer = setTimeout(attempt, Math.max(delayMs, SETTLE_MS));
}

// Speaks once per cue. Lines are picked at random, so they are only built when needed.
export function useSpeech(cue: string, getLine: () => string, delayMs: number) {
  useEffect(() => {
    speak(getLine(), delayMs);
    return stopSpeaking;
  }, [cue]);
}

// Call it right after `speak`: tells when that line is over, or that nobody will hear it.
export function onSpeechEnd(delayMs: number, onEnd: (wasHeard: boolean) => void) {
  let hasStarted = false;
  const unsubscribe = usePresenter.subscribe(({ speaking }) => {
    if (speaking) hasStarted = true;
    else if (hasStarted) onEnd(true);
  });
  const silence = setTimeout(() => hasStarted || onEnd(false), delayMs + SILENCE_MS);
  return () => {
    unsubscribe();
    clearTimeout(silence);
  };
}

export function primeSpeech() {
  if (!needsPrimer || !synth || !usePresenter.getState().enabled) return;
  needsPrimer = false;
  const silence = new SpeechSynthesisUtterance(' ');
  silence.volume = 0;
  synth.speak(silence);
}

// Telio can speak on this screen.
export const isPresenterOn = () => {
  const { enabled, hasVoice } = usePresenter.getState();
  return enabled && hasVoice && !useSound.getState().muted;
};

export function togglePresenter() {
  const enabled = !usePresenter.getState().enabled;
  localStorage.setItem(PRESENTER_KEY, enabled ? '1' : '0');
  usePresenter.setState({ enabled });
  stopSpeaking();
  if (enabled) {
    primeSpeech();
    enableSound();
    speak('Ciao, sono Telio!', CHIME_MS);
  }
}

useSound.subscribe(({ muted }) => {
  if (muted) stopSpeaking();
});
window.addEventListener('pagehide', stopSpeaking);
