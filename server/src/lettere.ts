import {
  CONSONANTS,
  HIDDEN_LETTER,
  LETTERE_CALL_POINTS,
  LETTERE_CALL_SECONDS,
  LETTERE_LAST_SECONDS,
  LETTERE_LETTER_SECONDS,
  LETTERE_MAX_LIGHTING_SECONDS,
  LETTERE_MIN_POINTS,
  LETTERE_REVEAL_SECONDS,
  LETTERE_STOP_SECONDS,
  LETTERE_TOP_PRIZE,
  LETTERE_WAIT_LETTERS,
  MAX_WRONG_GUESSES,
  wrongGuessPenalty,
  type LettereOwn,
  type LettereState,
} from '@telequiz/shared';
import { Attempts } from './attempts';
import { BaseGame, type GamePlayer } from './base-game';
import bank from './bank/lettere.json';
import { drawAvoiding, pickVaried, shuffle } from './draw';
import type { FlaggedItems } from './flagged-items';
import type { PlayedItems } from './played-items';

const PHRASES_PER_LEADERBOARD = 5;
// Out of ten phrases: four easy, four medium, two hard.
const DIFFICULTY_WEIGHTS: Record<number, number> = { 1: 4, 2: 4, 3: 2 };
// How much of the phrase the called letters can light at once, and how much is on the board at the end.
const CALLED_SHARE = 1 / 3;
const SHOWN_SHARE = 3 / 4;
const MIN_LIT = 3;
// A phrase this long can be guessed with a typing mistake.
const TYPO_LETTERS = 12;

export interface Phrase {
  id: string;
  // What kind of phrase it is.
  label: string;
  text: string;
  // Other versions as well known, with words of the same length.
  accept?: string[];
  difficulty: number;
}

export type LettereGuessResult = { outcome: 'right' | 'wrong' | 'repeated'; own: LettereOwn } | 'TOO_FAST' | 'NOT_ALLOWED';

const isLetter = (char: string) => /\p{L}/u.test(char);

export class Lettere extends BaseGame<{ points: number; isSolved: boolean }> {
  private readonly phrases: Phrase[];
  private index = -1;
  private isCalling = true;
  // By player.
  private calls = new Map<string, string>();
  // Places in the phrase: on the board, and still to come, in order.
  private shown = new Set<number>();
  private queue: number[] = [];
  // Letters that have come by themselves, out of those that will.
  private lit = 0;
  private toLight = 0;
  private phraseEndsAt = 0;
  private stop: { playerId: string; msLeft: number } | null = null;
  // By side, in a race: the times it stopped the board and wrote nothing, and the letters it waits for.
  private silences = new Map<string, number>();
  private waitsFor = new Map<string, number>();
  private readonly attempts = new Attempts((playerId) => this.sideOf(playerId));

  constructor(
    count: number,
    private readonly history: PlayedItems,
    blacklist: FlaggedItems,
    getPlayers: () => GamePlayer[],
    onTimer: () => void,
    isRace: boolean,
    // Words and phrases already drawn in the same tournament.
    avoid: ReadonlySet<string> = new Set(),
  ) {
    super(getPlayers, onTimer, isRace);
    this.phrases = drawAvoiding(
      (bank as Phrase[]).filter(({ id }) => !blacklist.has('lettere', id)),
      count,
      history.of('lettere'),
      avoid,
      (phrase) => phrase.text,
      (candidates, n) => pickVaried(candidates, n, DIFFICULTY_WEIGHTS),
    );
    this.startPhrase();
  }

  get hiddenWords() {
    return this.phrases.map((phrase) => phrase.text);
  }

  protected get revealMs() {
    return LETTERE_REVEAL_SECONDS * 1000;
  }

  toState(): LettereState {
    const { label: category, text } = this.current;
    const base = {
      kind: 'lettere' as const,
      matchId: this.matchId,
      index: this.index,
      total: this.phrases.length,
      isRace: this.isRace,
      standings: this.standings(),
      teams: this.teamStandings(),
    };

    if (this.step === 'round') {
      const board = this.chars.map((char, i) => (isLetter(char) && !this.shown.has(i) ? HIDDEN_LETTER : char)).join('');
      if (this.isCalling) return { ...base, step: 'call', ...this.timing(), category, board, calledIds: [...this.calls.keys()] };
      return {
        ...base,
        step: 'board',
        ...this.timing(),
        category,
        board,
        prize: this.prize,
        lit: this.lit,
        left: this.toLight - this.lit,
        solvedIds: [...this.moves.keys()],
        wrongGuesses: this.attempts.total + [...this.silences.values()].reduce((sum, n) => sum + n, 0),
        stoppedBy: this.stop?.playerId ?? null,
        mistakes: [...this.waitsFor].map(([sideId, from]) => ({ sideId, wrong: this.wrongOfSide(sideId), from })),
      };
    }
    if (this.step === 'reveal') {
      const results = this.results.map(({ playerId, move }) => ({
        playerId,
        points: move?.points ?? 0,
        bonus: move ? this.bonusOf(playerId) : 0,
        letter: this.calls.get(playerId) ?? null,
        wrong: this.wrongOf(playerId),
        isSolved: move?.isSolved ?? false,
      }));
      return { ...base, step: 'reveal', category, phrase: text, results };
    }
    return { ...base, step: this.step };
  }

  // The phrase on screen, or the last one shown.
  itemAt(index: number) {
    return index === this.index ? this.current.id : null;
  }

  ownMove(playerId: string): LettereOwn | null {
    if (this.step !== 'round') return null;
    return {
      kind: 'lettere',
      letter: this.calls.get(playerId) ?? null,
      bonus: this.bonusOf(playerId),
      wrong: this.wrongOf(playerId),
      tried: [...this.attempts.triedBy(this.sideOf(playerId)).values()],
      isBlocked: this.isOut(playerId),
      word: this.moves.has(playerId) ? this.current.text : null,
    };
  }

  // The first letter a player calls counts. `index` identifies the phrase.
  call(playerId: string, index: number, letter: string): LettereOwn | null {
    if (this.step !== 'round' || !this.isCalling || index !== this.index || !CONSONANTS.includes(letter)) return null;
    if (!this.calls.has(playerId)) this.calls.set(playerId, letter);
    const own = this.ownMove(playerId);
    this.revealIfComplete();
    return own;
  }

  // In a race, the first one to press has the board to themselves for a while.
  stopBoard(playerId: string, index: number): boolean {
    if (this.step !== 'round' || this.isCalling || !this.isRace || index !== this.index) return false;
    if (this.stop) return this.stop.playerId === playerId;
    if (this.isOut(playerId) || (this.waitsFor.get(this.sideOf(playerId)) ?? 0) > this.lit) return false;
    this.stop = { playerId, msLeft: Math.max(0, this.phraseEndsAt - Date.now()) };
    this.restartTimer(LETTERE_STOP_SECONDS * 1000, () => {
      const side = this.sideOf(playerId);
      this.silences.set(side, (this.silences.get(side) ?? 0) + 1);
      this.missStop(playerId);
    });
    return true;
  }

  guess(playerId: string, index: number, text: string): LettereGuessResult {
    if (this.step !== 'round' || this.isCalling || index !== this.index) return 'NOT_ALLOWED';
    const reply = (outcome: 'right' | 'wrong' | 'repeated') => ({ outcome, own: this.ownMove(playerId)! });
    if (this.moves.has(playerId)) return reply('right');
    if (this.isRace ? this.stop?.playerId !== playerId : this.isOut(playerId)) return 'NOT_ALLOWED';

    const { text: phrase, accept = [] } = this.current;
    const attempt = this.attempts.check(playerId, text, [phrase, ...accept], this.letters.length >= TYPO_LETTERS);
    if (attempt === 'TOO_FAST') return attempt;
    if (attempt === 'repeated') return reply(attempt);

    const isRight = attempt === 'right';
    if (isRight) {
      const points = Math.max(LETTERE_MIN_POINTS, this.prize - wrongGuessPenalty(this.wrongOf(playerId)));
      this.moves.set(playerId, { points: points + this.bonusOf(playerId), isSolved: true });
    } else if (this.isRace) this.wait(playerId);
    const result = reply(attempt);
    if (isRight || !this.isRace) this.endIfOver(isRight);
    else this.restartBoard();
    return result;
  }

  // The host opens the board at once, then shows the next letter.
  hint(): boolean {
    if (this.step !== 'round' || this.isCalling || this.stop || this.lit >= this.toLight) return false;
    this.lightNext();
    return true;
  }

  // While the letters are called, the host only skips the wait.
  skipTimer(): boolean {
    if (this.step === 'round' && this.isCalling) {
      this.openBoard();
      return true;
    }
    if (this.step === 'round') {
      this.stop = null;
      // The called letters count for whoever did not find the phrase too, but not in a race, where only the first one scores.
      if (!this.isRace) {
        for (const playerId of this.calls.keys()) {
          const points = this.bonusOf(playerId);
          if (points > 0 && !this.moves.has(playerId)) this.moves.set(playerId, { points, isSolved: false });
        }
      }
    }
    return super.skipTimer();
  }

  revealIfComplete() {
    if (this.step !== 'round' || !this.isCalling) return super.revealIfComplete();
    if (this.everyonePresent((id) => this.calls.has(id))) this.openBoard();
  }

  next(): boolean {
    if (this.step !== 'reveal' && this.step !== 'leaderboard') return false;
    const played = this.index + 1;

    if (played === this.phrases.length) {
      this.finish();
    } else if (this.step === 'reveal' && played % PHRASES_PER_LEADERBOARD === 0) {
      this.dispose();
      this.step = 'leaderboard';
    } else {
      this.startPhrase();
    }
    return true;
  }

  protected afterReveal() {
    this.next();
  }

  protected isDone(playerId: string) {
    return super.isDone(playerId) || this.isOut(playerId);
  }

  // On the board, the time left for the whole phrase.
  protected timing() {
    if (this.isCalling || this.stop) return super.timing();
    return { endsAt: this.phraseEndsAt, durationMs: this.toLight * this.letterMs + LETTERE_LAST_SECONDS * 1000, serverNow: Date.now() };
  }

  private get current() {
    return this.phrases[this.index];
  }

  private get chars() {
    return [...this.current.text.toUpperCase()];
  }

  // The places of the letters.
  private get letters() {
    return this.chars.flatMap((char, i) => (isLetter(char) ? [i] : []));
  }

  private get prize() {
    const lost = ((LETTERE_TOP_PRIZE - LETTERE_MIN_POINTS) * this.lit) / this.toLight;
    return Math.round((LETTERE_TOP_PRIZE - lost) / 10) * 10;
  }

  private get letterMs() {
    return Math.min(LETTERE_LETTER_SECONDS, LETTERE_MAX_LIGHTING_SECONDS / this.toLight) * 1000;
  }

  private placesOf(letter: string) {
    return this.letters.filter((i) => this.chars[i] === letter);
  }

  private bonusOf(playerId: string) {
    const letter = this.calls.get(playerId);
    return letter ? LETTERE_CALL_POINTS * this.placesOf(letter).length : 0;
  }

  private wrongOfSide(side: string) {
    return this.attempts.triedBy(side).size + (this.silences.get(side) ?? 0);
  }

  private wrongOf(playerId: string) {
    return this.wrongOfSide(this.sideOf(playerId));
  }

  // Too many mistakes, or a wait longer than the letters still to come.
  private isOut(playerId: string) {
    return this.wrongOf(playerId) >= MAX_WRONG_GUESSES || (!this.isCalling && (this.waitsFor.get(this.sideOf(playerId)) ?? 0) > this.toLight);
  }

  private startPhrase() {
    this.index++;
    this.history.mark('lettere', this.current.id);
    this.attempts.clear();
    this.calls.clear();
    this.silences.clear();
    this.waitsFor.clear();
    this.shown.clear();
    this.stop = null;
    this.lit = 0;
    this.isCalling = true;
    this.startRound(LETTERE_CALL_SECONDS * 1000, () => this.openBoard());
  }

  // The letters called by most players light up at once, up to a third of the phrase. The other called ones are the first to come,
  // and the first letter of each word comes last.
  private openBoard() {
    const votes = new Map<string, number>();
    for (const letter of this.calls.values()) votes.set(letter, (votes.get(letter) ?? 0) + 1);
    const called = [...votes].sort((a, b) => b[1] - a[1]).map(([letter]) => this.placesOf(letter)).filter((places) => places.length > 0);
    const { letters, chars } = this;
    const max = letters.length * CALLED_SHARE;
    called.forEach((places, i) => {
      if (i === 0 || this.shown.size + places.length <= max) places.forEach((place) => this.shown.add(place));
    });

    const hidden = letters.filter((i) => !this.shown.has(i));
    const isCalled = new Set(called.flat());
    const isInitial = (i: number) => i === 0 || !isLetter(chars[i - 1]);
    const rank = (i: number) => (isCalled.has(i) ? 0 : isInitial(i) ? 2 : 1);
    this.queue = shuffle(hidden).sort((a, b) => rank(a) - rank(b));
    // Something always stays hidden.
    this.toLight = Math.min(hidden.length - 1, Math.max(MIN_LIT, Math.floor(letters.length * SHOWN_SHARE) - this.shown.size));
    this.isCalling = false;
    this.runBoard();
  }

  private lightNext() {
    this.shown.add(this.queue.shift()!);
    this.lit++;
    this.runBoard();
  }

  // Waits for the next letter, or for the end of the phrase after the last one.
  private runBoard(lastMs = LETTERE_LAST_SECONDS * 1000) {
    const left = this.toLight - this.lit;
    this.phraseEndsAt = Date.now() + left * this.letterMs + lastMs;
    if (left > 0) this.restartTimer(this.letterMs, () => this.lightNext());
    else this.restartTimer(lastMs);
  }

  private wait(playerId: string) {
    this.waitsFor.set(this.sideOf(playerId), this.lit + LETTERE_WAIT_LETTERS);
  }

  private missStop(playerId: string) {
    this.wait(playerId);
    this.restartBoard();
  }

  // After a mistake in a race. With no letters left the time goes on from where it was, but never less than that of a letter.
  private restartBoard() {
    const { msLeft } = this.stop!;
    this.stop = null;
    this.runBoard(this.lit < this.toLight ? undefined : Math.max(msLeft, LETTERE_LETTER_SECONDS * 1000));
    this.revealIfComplete();
  }
}
