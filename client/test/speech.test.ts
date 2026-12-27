import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Voice = { name: string; lang: string; localService: boolean };
type Behaviour = 'speak' | 'hang' | 'fail';

const ALICE: Voice = { name: 'Alice', lang: 'it-IT', localService: true };
const ENHANCED: Voice = { name: 'Federica (Enhanced)', lang: 'it-IT', localService: true };
const EDDY: Voice = { name: 'Eddy (Italiano (Italia))', lang: 'it-IT', localService: true };
const GOOGLE: Voice = { name: 'Google italiano', lang: 'it-IT', localService: false };
const SAMANTHA: Voice = { name: 'Samantha', lang: 'en-US', localService: true };

class FakeUtterance {
  voice?: Voice;
  lang = '';
  volume = 1;
  onstart?: () => void;
  onend?: () => void;
  onerror?: (event: { error: string }) => void;
  constructor(readonly text: string) {}
}

class FakeSynth {
  voices: Voice[] = [GOOGLE, ALICE];
  behaviour: (u: FakeUtterance) => Behaviour = () => 'speak';
  spoken: string[] = [];
  cancelledAt = -Infinity;
  cancels = 0;
  pending = false;
  paused = false;
  active: FakeUtterance | null = null;

  get speaking() {
    return this.active !== null;
  }
  getVoices = () => this.voices;
  addEventListener() {}
  resume() {
    this.paused = false;
  }
  cancel() {
    this.cancels++;
    this.cancelledAt = Date.now();
    const cancelled = this.active;
    this.active = null;
    if (cancelled) setTimeout(() => cancelled.onerror?.({ error: 'interrupted' }), 0);
  }
  speak(u: FakeUtterance) {
    if (this.active) throw new Error('Lines overlap');
    if (this.paused) throw new Error('Speaking while paused');
    // Chrome drops an utterance that follows cancel() too closely.
    if (Date.now() - this.cancelledAt < 100) return;
    this.active = u;
    this.spoken.push(`${u.voice?.name ?? `default ${u.lang}`}: ${u.text}`);
    const behaviour = this.behaviour(u);
    if (behaviour === 'hang') return;
    setTimeout(() => {
      if (this.active !== u) return;
      if (behaviour === 'fail') {
        this.active = null;
        u.onerror?.({ error: 'synthesis-failed' });
        return;
      }
      u.onstart?.();
      setTimeout(() => {
        if (this.active !== u) return;
        this.active = null;
        u.onend?.();
      }, 1000);
    }, 20);
  }
}

let synth: FakeSynth;
let storage: Map<string, string>;

async function load(vendor = 'Google Inc.') {
  vi.resetModules();
  vi.stubGlobal('navigator', { vendor });
  vi.stubGlobal('window', { speechSynthesis: synth, addEventListener: () => {} });
  return { ...(await import('../src/speech')), ...(await import('../src/sound')) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'debug').mockImplementation(() => {});
  synth = new FakeSynth();
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('turning Telio on and off', () => {
  it('is off by default and stays silent', async () => {
    const { usePresenter, speak } = await load();
    expect(usePresenter.getState().enabled).toBe(false);
    speak('Ciao', 0);
    vi.advanceTimersByTime(5000);
    expect(synth.spoken).toEqual([]);
  });

  it('greets, unmutes and remembers the choice', async () => {
    storage.set('telequiz:muted', '1');
    const { togglePresenter, usePresenter, useSound } = await load();
    togglePresenter();
    vi.advanceTimersByTime(1000);
    expect(synth.spoken).toEqual(['Alice: Ciao, sono Telio!']);
    expect(useSound.getState().muted).toBe(false);
    expect(usePresenter.getState().speaking).toBe(true);
    expect((await load()).usePresenter.getState().enabled).toBe(true);
  });

  it('stops mid-sentence when turned off', async () => {
    const { togglePresenter, usePresenter } = await load();
    togglePresenter();
    vi.advanceTimersByTime(600);
    togglePresenter();
    expect(synth.speaking).toBe(false);
    expect(usePresenter.getState()).toMatchObject({ enabled: false, speaking: false });
  });
});

describe('speaking', () => {
  beforeEach(() => storage.set('telequiz:presenter', '1'));

  it.each([
    ['a local voice over the cloud one', [GOOGLE, ALICE], 'Alice'],
    ['an enhanced voice over a basic one', [ALICE, ENHANCED], 'Federica (Enhanced)'],
    ['a normal voice over a character voice', [EDDY, ALICE], 'Alice'],
    ['the cloud voice if it is the only Italian one', [SAMANTHA, GOOGLE], 'Google italiano'],
  ])('prefers %s', async (_name, voices, expected) => {
    synth.voices = voices;
    const { speak } = await load();
    speak('Ciao', 0);
    vi.advanceTimersByTime(3000);
    expect(synth.spoken).toEqual([`${expected}: Ciao`]);
  });

  it('waits for voices that load late', async () => {
    synth.voices = [];
    const { speak, usePresenter } = await load();
    expect(usePresenter.getState().hasVoice).toBe(true);
    speak('Ciao', 0);
    vi.advanceTimersByTime(500);
    expect(synth.spoken).toEqual([]);
    synth.voices = [GOOGLE, ALICE];
    vi.advanceTimersByTime(200);
    expect(synth.spoken).toEqual(['Alice: Ciao']);
  });

  it('stays silent and says so without an Italian voice', async () => {
    synth.voices = [SAMANTHA];
    const { speak, usePresenter } = await load();
    speak('Ciao', 0);
    vi.advanceTimersByTime(5000);
    expect(synth.spoken).toEqual([]);
    expect(usePresenter.getState().hasVoice).toBe(false);
  });

  it.each(['hang', 'fail'] as const)('falls back to the default voice when the chosen one does %s', async (problem) => {
    synth.behaviour = (u) => (u.voice ? problem : 'speak');
    const { speak } = await load();
    speak('Ciao', 0);
    vi.advanceTimersByTime(2500);
    expect(synth.spoken).toEqual(['Alice: Ciao', 'default it-IT: Ciao']);
  });

  it('gives up after one retry', async () => {
    synth.behaviour = () => 'hang';
    const { speak, usePresenter } = await load();
    speak('Ciao', 0);
    vi.advanceTimersByTime(60_000);
    expect(synth.spoken).toHaveLength(2);
    expect(usePresenter.getState().speaking).toBe(false);
  });

  it.each<[string, Behaviour, boolean, number]>([
    ['is over', 'speak', true, 2_000],
    ['will never be heard', 'hang', false, 4_600],
  ])('tells when a line %s', async (_name, behaviour, wasHeard, within) => {
    const { speak, onSpeechEnd } = await load();
    synth.behaviour = () => behaviour;
    speak('Una domanda', 600);
    const onEnd = vi.fn();
    const stop = onSpeechEnd(600, onEnd);
    vi.advanceTimersByTime(600);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(within - 600);
    expect(onEnd.mock.calls).toEqual([[wasHeard]]);
    stop();
    speak('Un’altra', 0);
    vi.advanceTimersByTime(10_000);
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it('replaces the current line without overlapping or losing the new one', async () => {
    const { speak } = await load();
    speak('Prima', 0);
    vi.advanceTimersByTime(500);
    speak('Seconda', 0);
    vi.advanceTimersByTime(500);
    expect(synth.spoken).toEqual(['Alice: Prima', 'Alice: Seconda']);
  });

  it('drops a line that was cancelled before it started', async () => {
    const { speak, stopSpeaking } = await load();
    speak('Ciao', 650);
    vi.advanceTimersByTime(300);
    stopSpeaking();
    vi.advanceTimersByTime(5000);
    expect(synth.spoken).toEqual([]);
    expect(synth.cancels).toBe(0);
  });

  it('is silenced by mute, and stays silent while muted', async () => {
    const { speak, useSound } = await load();
    speak('Prima', 0);
    vi.advanceTimersByTime(500);
    useSound.setState({ muted: true });
    expect(synth.speaking).toBe(false);
    speak('Seconda', 0);
    vi.advanceTimersByTime(5000);
    expect(synth.spoken).toEqual(['Alice: Prima']);
  });

  it('resumes a paused engine first', async () => {
    synth.paused = true;
    const { speak } = await load();
    speak('Ciao', 0);
    vi.advanceTimersByTime(500);
    expect(synth.spoken).toEqual(['Alice: Ciao']);
  });

  it('warms up speech only in Safari, where Chrome would hang', async () => {
    (await load('Google Inc.')).primeSpeech();
    expect(synth.spoken).toEqual([]);
    const { primeSpeech } = await load('Apple Computer, Inc.');
    primeSpeech();
    expect(synth.spoken).toEqual(['default :  ']);
  });
});
