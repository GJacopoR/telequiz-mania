import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, devices, expect, type Browser, type Locator, type Page } from '@playwright/test';
import chains from '../server/src/bank/catena.json' with { type: 'json' };
import threads from '../server/src/bank/filo.json' with { type: 'json' };
import phrases from '../server/src/bank/lettere.json' with { type: 'json' };
import bank from '../server/src/bank/quiz.json' with { type: 'json' };

export interface Options {
  phone: string;
}

// Browsers under test have no voice that ever finishes. This one reads `speechMsPerChar` ms a letter, 0 unless a test sets it,
// and keeps in `spoken` every text it was given.
export function fakeVoice() {
  const voice = { name: 'Alice', lang: 'it-IT', localService: true, default: true, voiceURI: 'Alice' };
  const page = window as unknown as { speechMsPerChar?: number; spoken: string[] };
  page.spoken = [];
  type Utterance = { text: string; onstart?: () => void; onend?: () => void; onerror?: (event: { error: string }) => void };
  let current: Utterance | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => [voice],
    addEventListener: () => {},
    resume: () => {},
    speak(utterance: Utterance) {
      current = utterance;
      page.spoken.push(utterance.text);
      synth.speaking = true;
      const ms = utterance.text.length * (page.speechMsPerChar ?? 0);
      timers = [
        setTimeout(() => utterance.onstart?.(), 10),
        setTimeout(() => {
          synth.speaking = false;
          current = null;
          utterance.onend?.();
        }, 20 + ms),
      ];
    },
    cancel() {
      timers.forEach(clearTimeout);
      synth.speaking = false;
      const stopped = current;
      current = null;
      stopped?.onerror?.({ error: 'interrupted' });
    },
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth });
  class FakeUtterance {
    text: string;
    constructor(text: string) {
      this.text = text;
    }
  }
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: FakeUtterance });
}

// The room lives in memory, so every test runs its own server.
class GameServer {
  private process?: ChildProcess;
  readonly dataDir = mkdtempSync(join(tmpdir(), 'telequiz-'));
  readonly url: string;

  constructor(private readonly port: number) {
    this.url = `http://localhost:${port}`;
  }

  // `build` pretends that the server was updated after the clients loaded.
  async start(build?: string) {
    const child = spawn('node', ['server/dist/index.js'], {
      env: {
        ...process.env,
        PORT: `${this.port}`,
        DATA_DIR: this.dataDir,
        BLACKLIST: join(this.dataDir, 'blacklist.json'),
        LAN_IP: 'localhost',
        ...(build && { BUILD_ID: build }),
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    this.process = child;
    await Promise.race([
      once(child.stdout!, 'data'),
      once(child, 'exit').then(() => Promise.reject(new Error(`Server on port ${this.port} did not start`))),
    ]);
  }

  async stop(signal: NodeJS.Signals = 'SIGTERM') {
    if (!this.process) return;
    const exited = once(this.process, 'exit');
    this.process.kill(signal);
    this.process = undefined;
    await exited;
  }

  async dispose() {
    await this.stop();
    rmSync(this.dataDir, { recursive: true, force: true });
  }
}

export class Game {
  constructor(
    private readonly browser: Browser,
    private readonly phone: string,
    readonly server: GameServer,
    readonly errors: string[],
    // Every address that the pages asked for.
    readonly requests: string[],
  ) {}

  private async open(path: string, options: Parameters<Browser['newContext']>[0], init?: () => void) {
    const context = await this.browser.newContext({ serviceWorkers: 'block', ...options });
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    page.on('pageerror', (error) => this.errors.push(error.message));
    page.on('request', (r) => this.requests.push(r.url()));
    page.on('websocket', (ws) => this.requests.push(ws.url()));
    await page.goto(this.server.url + path);
    return page;
  }

  async openHost(): Promise<Page> {
    const host = await this.open('/host', { viewport: { width: 1366, height: 650 } }, fakeVoice);
    await expect(roomCode(host)).toBeVisible();
    return host;
  }

  async openPhone(path = '/play', init?: () => void): Promise<Page> {
    const { defaultBrowserType: _, ...device } = devices[this.phone];
    return this.open(path, device, init);
  }

  async join(host: Page, nickname: string, init?: () => void): Promise<Page> {
    const phone = await this.openPhone(`/play?room=${await readCode(host)}`, init);
    await phone.getByLabel('Il tuo nome').fill(nickname);
    await phone.getByRole('button', { name: 'Entra in gioco' }).click();
    await expect(phone.getByText('Gioco scelto')).toBeVisible();
    return phone;
  }
}

export const test = base.extend<Options & { game: Game }>({
  phone: ['iPhone 13', { option: true }],
  game: async ({ browser, phone }, use, testInfo) => {
    const server = new GameServer(4300 + testInfo.parallelIndex);
    const errors: string[] = [];
    const requests: string[] = [];
    await server.start();
    await use(new Game(browser, phone, server, errors, requests));
    await Promise.all(browser.contexts().map((context) => context.close()));
    await server.dispose();
    expect(errors, 'uncaught page errors').toEqual([]);
    // At home the game works without Internet, in every test: the pages only ever talk to the PC.
    const isFromPc = (url: string) => /^(data|blob):/.test(url) || (new URL(url).host === new URL(server.url).host && !url.includes('/relay/'));
    expect(requests.filter((url) => !isFromPc(url)), 'requests to anyone but the PC').toEqual([]);
  },
});

export { expect };

export const roomCode = (host: Page) => host.getByRole('img', { name: /^Codice stanza/ });

export async function readCode(host: Page) {
  const label = await roomCode(host).getAttribute('aria-label');
  return label!.replace('Codice stanza', '').replaceAll(' ', '');
}

// A reveal lasts 6 seconds, 12 with a curiosity.
export const REVEAL_TIMEOUT = 15_000;

export const button = (page: Page | Locator, name: string | RegExp) => page.getByRole('button', { name });
export const answers = (phone: Page): Locator => phone.locator('button[aria-pressed]');

export async function correctIndex(phone: Page) {
  const text = await phone.getByRole('heading', { level: 1 }).textContent();
  const question = bank.find((q) => q.text === text)!;
  const options = await answers(phone).locator('span:last-child').allTextContents();
  return options.indexOf(question.options[question.correctIndex]);
}

// A phone that lags behind still shows the old question: its answer would be worked out from that one, and tapped on the new one.
export async function expectSameQuestion(host: Page, phones: Page[]) {
  const question = (await host.getByRole('heading', { level: 1 }).textContent())!;
  for (const phone of phones) await expect(phone.getByRole('heading', { level: 1 })).toHaveText(question);
}

export const chooseLength = (host: Page, count: number) => button(host, new RegExp(`^${count} (domande|parole|frasi)`)).click();

export async function startMatch(host: Page, questions = 5) {
  await chooseLength(host, questions);
  await button(host, 'Inizia partita').click();
  await expect(host.getByText(`Domanda 1/${questions}`)).toBeVisible();
}

export async function joinTeam(phone: Page, team: string) {
  await button(phone, new RegExp(team)).click();
  await expect(button(phone, new RegExp(team))).toHaveAttribute('aria-pressed', 'true');
}

// The settings in the lobby, changed through their panel.
async function inSettings(host: Page, change: (panel: Locator) => Promise<void>) {
  await button(host, /^Impostazioni/).click();
  await change(host.getByRole('dialog'));
  await button(host, 'Fatto').click();
  await expect(host.getByRole('dialog')).toHaveCount(0);
}

export const chooseScoring = (host: Page, choice: 'Rispondono tutti' | 'Vince il primo') =>
  inSettings(host, async (panel) => {
    await button(panel, choice).click();
    await expect(button(panel, choice)).toHaveAttribute('aria-pressed', 'true');
  });

export const turnOn = (host: Page, setting: 'Presentatore' | 'Aspetta Telio' | 'Automatico') =>
  inSettings(host, async (panel) => {
    const control = panel.getByRole('switch', { name: setting });
    await expect(control).not.toBeChecked();
    await control.click();
    await expect(control).toBeChecked();
  });

export async function answer(phone: Page, kind: 'right' | 'wrong') {
  await expect(answers(phone)).toHaveCount(4);
  const right = await correctIndex(phone);
  await answers(phone).nth(kind === 'right' ? right : (right + 1) % 4).click();
}

export async function startCatena(host: Page, length = 5) {
  await button(host, 'La Catena di Parole').click();
  await chooseLength(host, length);
  await button(host, 'Inizia partita').click();
  await expect(host.getByRole('heading', { name: `Parola 1/${length}` })).toBeVisible();
}

export async function hiddenWord(phone: Page) {
  const before = await phone.locator('[data-word=before]').textContent();
  const after = await phone.locator('[data-word=after]').textContent();
  return chains.find((c) => c.words[0] === before && c.words[2] === after)!.words[1];
}

// Restarts until the hidden word is long enough.
export async function startWithWordOf(host: Page, phone: Page, minLength: number) {
  await startCatena(host);
  while ((await hiddenWord(phone)).length < minLength) {
    await button(host, /^Termina/).click();
    await startCatena(host);
    await expect(phone.getByLabel('La tua parola')).toBeVisible();
  }
  return hiddenWord(phone);
}

export async function guess(phone: Page, word: string) {
  await phone.getByLabel('La tua parola').fill(word);
  await button(phone, 'Invia').click();
}

// Checks the drawn tiles as well as their label: an empty one would give the length away.
export async function expectLetters(page: Page, letters: string) {
  const tiles = page.getByRole('img', { name: `Inizia per ${letters.toUpperCase()}`, exact: true });
  await expect(tiles.locator('> *')).toHaveText([...letters.toUpperCase()]);
}

export async function startFilo(host: Page, length = 5) {
  await button(host, 'Il Filo Comune').click();
  await chooseLength(host, length);
  await button(host, 'Inizia partita').click();
  await expect(host.getByRole('heading', { name: `Parola 1/${length}` })).toBeVisible();
}

// No two threads open with the same clue, but one may begin as another does, as Manico and Mani: the longest one is right.
export async function threadOf(page: Page) {
  const first = (await page.locator('[data-clue]').first().textContent())!.trim();
  const [thread] = threads.filter((t) => first.startsWith(t.clues[0].word)).sort((a, b) => b.clues[0].word.length - a.clues[0].word.length);
  return thread;
}

export async function startLettere(host: Page, length = 5) {
  await button(host, 'Lettera dopo lettera').click();
  await chooseLength(host, length);
  await button(host, 'Inizia partita').click();
  await expect(host.getByRole('heading', { name: `Frase 1/${length}` })).toBeVisible();
}

export const boardOf = (page: Page) => page.getByRole('img', { name: /^Tabellone/ });

// What the board shows can fit more than one phrase: then the host asks for more letters.
export async function phraseOf(host: Page): Promise<string> {
  const category = await host.getByRole('heading', { level: 2 }).first().textContent();
  for (;;) {
    const board = (await boardOf(host).getAttribute('aria-label'))!.replace('Tabellone: ', '');
    const isIt = (text: string) => text.length === board.length && [...text.toUpperCase()].every((char, i) => char === board[i] || (board[i] === '_' && /\p{L}/u.test(char)));
    const found = phrases.filter((p) => p.label === category && isIt(p.text));
    if (found.length === 1) return found[0].text;
    await button(host, 'Aiuto').click();
    await expect(boardOf(host)).not.toHaveAccessibleName(`Tabellone: ${board}`);
  }
}

export const callLetter = (phone: Page, letter: string) => phone.getByRole('button', { name: letter, exact: true }).click();

export async function guessPhrase(phone: Page, text: string) {
  await phone.getByLabel('La tua frase').fill(text);
  await button(phone, 'Invia').click();
}
