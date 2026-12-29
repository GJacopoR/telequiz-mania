import { describe, expect, it, vi } from 'vitest';
import {
  AUTO_LEADERBOARD_MS,
  AUTO_PODIUM_MS,
  AUTO_STANDINGS_MS,
  JOKE_EXTRA_MS,
  QUIZ_REVEAL_MS,
  type CatenaState,
  type ClueStep,
  type FiloState,
  type Intro,
  type LettereState,
  type PlayableGameId,
  type QuizState,
  type Standing,
  type TeamStanding,
  type TournamentState,
} from '@telequiz/shared';
import {
  JOKES,
  SPEECH_DELAY,
  STANDINGS_DELAY,
  clueLine,
  fitsScreen,
  introLine,
  markRulesSpoken,
  onExtendScreen,
  presenterLine,
  stopLine,
  tournamentLine,
} from '../src/presenter';

const standings = (...players: [nickname: string, score: number, rank: number][]): Standing[] =>
  players.map(([nickname, score, rank]) => ({ playerId: nickname, nickname, score, rank }));

const question = { category: 'Geografia', text: 'Qual è la capitale dell’Australia?', options: ['Sydney', 'Canberra', 'Perth', 'Melbourne'] };

const questionAt = (index: number): QuizState => ({
  kind: 'quiz', matchId: 1, isTimed: true, isRace: false, step: 'question', isReading: false, index, total: 10, question, standings: [], teams: null, endsAt: 0, durationMs: 20_000, serverNow: 0, answeredIds: [],
});

const revealWith = (right: number, players: number): QuizState => ({
  kind: 'quiz', matchId: 1, isTimed: true, isRace: false, step: 'reveal', index: 0, total: 10, question, standings: [], teams: null, correctIndex: 1, picks: [0, right, 0, 0], curiosita: null,
  results: Array.from({ length: players }, (_, i) => ({ playerId: `${i}`, choice: i < right ? 1 : null, points: 0 })),
});

const ranking = (step: 'leaderboard' | 'finished', list: Standing[]): QuizState => ({ kind: 'quiz', matchId: 1, isTimed: true, isRace: false, step, index: 0, total: 10, standings: list, teams: null });

// Lines are picked at random, so collect every variant.
const variants = (quiz: QuizState | CatenaState | FiloState) => [...new Set(Array.from({ length: 200 }, () => presenterLine(quiz)))];

describe('questions', () => {
  it('always reads the question', () => {
    for (const index of [0, 4, 9]) for (const line of variants(questionAt(index))) expect(line).toContain(question.text);
  });

  it('announces only the first and the last question as such', () => {
    expect(variants(questionAt(0)).every((l) => /prima domanda/i.test(l))).toBe(true);
    expect(variants(questionAt(9)).every((l) => /ultima domanda/i.test(l))).toBe(true);
    expect(variants(questionAt(4)).some((l) => /(prima|ultima) domanda/i.test(l))).toBe(false);
  });

  it('never repeats the same introduction twice in a row', () => {
    let previous = '';
    for (let i = 0; i < 100; i++) {
      const line = presenterLine(questionAt(4));
      expect(line).not.toBe(previous);
      previous = line;
    }
  });
});

// The first question of a match lets every joke come back.
const newMatch = () => presenterLine(questionAt(0));
const jokeOf = (line: string) => JOKES.find((joke) => line.includes(joke)) ?? null;

describe('reveal', () => {
  it('says the right answer, with different remarks for all, some and nobody right, none twice in a match', () => {
    const remarks = [revealWith(3, 3), revealWith(1, 3), revealWith(0, 3)].map((quiz) => {
      newMatch();
      const lines = Array.from({ length: 10 }, () => presenterLine(quiz));
      for (const line of lines) expect(line).toMatch(/^La risposta giusta è: Canberra\./);
      expect(lines.at(-1)).toBe('La risposta giusta è: Canberra.');
      return lines.map(jokeOf).filter((joke) => joke !== null);
    });
    for (const list of remarks) expect(list.length).toBeGreaterThan(1);
    const all = remarks.flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it('drops the remark when it would run into the next question', () => {
    const long = { ...revealWith(1, 3), question: { ...question, options: ['Sydney', 'Una città lunghissima da pronunciare', 'Perth', 'Melbourne'] } };
    newMatch();
    expect(presenterLine(long)).toBe('La risposta giusta è: Una città lunghissima da pronunciare.');
  });
});

describe('the reveal of a race', () => {
  const race = (players: number, nickname = 'Anna') => {
    const quiz = revealWith(1, players) as Extract<QuizState, { step: 'reveal' }>;
    return { ...quiz, isRace: true, standings: [{ playerId: '0', nickname, score: 1500, rank: 1 }], results: quiz.results.map((r, i) => ({ ...r, points: i === 0 ? 1500 : 0 })) };
  };

  it('names whoever was first, or their team, in time for the next screen', () => {
    expect(presenterLine(race(3))).toMatch(/^Canberra! La prende Anna!/);
    const teams: TeamStanding[] = [{ teamId: 'b', score: 1500, rank: 1, gained: 1500 }, { teamId: 'a', score: 0, rank: 2, gained: 0 }];
    expect(presenterLine({ ...race(3), teams })).toMatch(/^Canberra! Punto alla Squadra Turchese!/);
    expect(presenterLine({ ...revealWith(0, 3), isRace: true })).toMatch(/^La risposta giusta è: Canberra\./);
  });

  it('leaves the curiosity alone', () => {
    expect(presenterLine({ ...race(3), curiosita: 'Fu un compromesso.' })).toBe('Canberra! Fu un compromesso.');
  });
});

describe('curiosity', () => {
  it('says only the answer and the curiosity, to fit the reveal', () => {
    const quiz = { ...revealWith(1, 3), curiosita: 'Fu scelta come compromesso tra Sydney e Melbourne.' } as QuizState;
    expect(presenterLine(quiz)).toBe('Canberra! Fu scelta come compromesso tra Sydney e Melbourne.');
  });
});

describe('leaderboard', () => {
  it('reads the top three only', () => {
    const list = standings(['Anna', 3000, 1], ['Bruno', 2000, 2], ['Carla', 1000, 3], ['Dino', 500, 4]);
    expect(presenterLine(ranking('leaderboard', list))).toMatch(/^In testa Anna\. Al secondo posto Bruno\. Al terzo posto Carla\.( |$)/);
    expect(presenterLine(ranking('leaderboard', list))).not.toContain('Dino');
  });

  it('groups ties and shortens long lists of names', () => {
    expect(presenterLine(ranking('leaderboard', standings(['Anna', 1500, 1], ['Bruno', 1500, 1])))).toMatch(
      /^In testa, a pari merito, Anna e Bruno\./,
    );
    const five = standings(...['A1', 'B1', 'C1', 'D1', 'E1'].map((n) => [n, 900, 1] as [string, number, number]));
    expect(presenterLine(ranking('leaderboard', five))).toContain('5 giocatori');
  });

  it('copes with nobody having scored', () => {
    expect(presenterLine(ranking('leaderboard', standings(['Anna', 0, 1])))).toMatch(/^La classifica è ancora tutta da scrivere!/);
  });
});

describe('podium', () => {
  it('celebrates one winner, several winners, or none', () => {
    expect(presenterLine(ranking('finished', standings(['Anna', 3000, 1], ['Bruno', 10, 2])))).toContain('Vince Anna con 3000 punti');
    expect(presenterLine(ranking('finished', standings(['Anna', 3000, 1], ['Bruno', 3000, 1])))).toContain('Vincono Anna e Bruno');
    expect(presenterLine(ranking('finished', standings(['Anna', 0, 1])))).toContain('Nessun punto');
    expect(presenterLine(ranking('finished', []))).toContain('Partita finita');
    expect(presenterLine(ranking('finished', standings(['Anna', 1, 1], ['Bruno', 0, 2])))).toContain('Vince Anna con 1 punto!');
  });
});

describe('teams', () => {
  const teamGame = (step: 'leaderboard' | 'finished', a: number, b: number): QuizState => ({
    ...ranking(step, standings(['Anna', 3000, 1], ['Bruno', 1000, 2])),
    teams: [
      { teamId: 'a' as const, score: a, rank: a >= b ? 1 : 2, gained: 0 },
      { teamId: 'b' as const, score: b, rank: b >= a ? 1 : 2, gained: 0 },
    ].sort((x, y) => x.rank - y.rank),
  } as QuizState);

  it('compares the two teams on the leaderboard', () => {
    expect(presenterLine(teamGame('leaderboard', 900, 1200))).toMatch(/^In testa la Squadra Turchese\. Al secondo posto la Squadra Fucsia\./);
    expect(presenterLine(teamGame('leaderboard', 900, 900))).toMatch(/^Squadre in perfetta parità!/);
    expect(presenterLine(teamGame('leaderboard', 0, 0))).toMatch(/^La classifica è ancora tutta da scrivere!/);
  });

  it('announces the winning team and the MVP', () => {
    // A joke may follow.
    expect(presenterLine(teamGame('finished', 2000, 1200))).toMatch(
      /^Partita finita! Vince la Squadra Fucsia, 2000 punti a 1200! MVP della partita: Anna con 3000 punti\. Un bell’applauso!( |$)/,
    );
    expect(presenterLine(teamGame('finished', 900, 900))).toContain('Finale in parità');
    expect(presenterLine(teamGame('finished', 0, 0))).toContain('Nessun punto');
  });
});

describe('tournament', () => {
  const after = (played: number, list: [string, number, number][], teams: [a: number, rankA: number, b: number, rankB: number] | null = null): TournamentState => ({
    lineup: [{ gameId: 'quiz', length: 5 }, { gameId: 'catena', length: 5 }],
    played,
    step: played === 2 ? 'finished' : 'standings',
    standings: standings(...list).map((s) => ({ ...s, gained: 0 })),
    teams: teams && ([
      { teamId: 'a', score: teams[0], rank: teams[1], gained: 0 },
      { teamId: 'b', score: teams[2], rank: teams[3], gained: 0 },
    ] as TeamStanding[]).sort((x, y) => x.rank - y.rank),
  });

  it('introduces each game with its number', () => {
    expect(presenterLine(questionAt(0), after(1, []))).toMatch(/^Gioco 2 di 2\. .*prima domanda/i);
    expect(presenterLine(questionAt(1), after(1, []))).not.toContain('Gioco');
  });

  it('reads the standings and the next game', () => {
    expect(tournamentLine(after(1, [['Anna', 10, 1], ['Bruno', 1, 2]]))).toMatch(
      /^Classifica del torneo\. In testa Anna\. Al secondo posto Bruno\. (.+ )?Prossimo gioco: La Catena di Parole\.$/,
    );
    expect(tournamentLine(after(0, [['Anna', 0, 1]]))).toBe('Benvenuti al torneo! Si parte con Quiz a risposta multipla.');
  });

  it('compares the teams, also when a tie is broken', () => {
    expect(tournamentLine(after(1, [], [0, 2, 3, 1]))).toContain('In testa la Squadra Turchese. Al secondo posto la Squadra Fucsia.');
    expect(tournamentLine(after(1, [], [3, 1, 3, 2]))).toContain('In testa la Squadra Fucsia. Al secondo posto la Squadra Turchese.');
    expect(tournamentLine(after(1, [], [1, 1, 1, 1]))).toContain('perfetta parità');
  });

  it('never says points or gaps before the end, in any kind of match, with any joke', () => {
    const points = /\d|\bpunt[io]\b|zero|distacc|fuga|soffio|testa a testa/i;
    const [solo, close, none] = [standings(['Anna', 3000, 1], ['Bruno', 900, 2], ['Carla', 1, 3]), standings(['Anna', 1, 1], ['Bruno', 1, 1]), standings(['Anna', 0, 1])];
    const teamsOf = (a: number, b: number) =>
      [{ teamId: 'a', score: a, rank: a >= b ? 1 : 2, gained: 0 }, { teamId: 'b', score: b, rank: b >= a ? 1 : 2, gained: 0 }].sort((x, y) => x.rank - y.rank) as TeamStanding[];
    const lines = [null, teamsOf(3, 1), teamsOf(900, 1200), teamsOf(1, 1), teamsOf(0, 0)].flatMap((teams) =>
      [solo, close, none].flatMap((list) =>
        (['quiz', 'catena', 'filo', 'lettere'] as const).flatMap((kind) => {
          presenterLine(questionAt(0));
          const board = { kind, step: 'leaderboard', index: 4, total: 10, standings: list, teams } as QuizState;
          tournamentLine(after(0, []));
          return Array.from({ length: 12 }, () => [presenterLine(board), tournamentLine({ ...after(1, []), standings: list.map((s) => ({ ...s, gained: 7 })), teams })]).flat();
        }),
      ),
    );
    for (const line of new Set(lines)) expect(line).not.toMatch(points);
  });

  it('celebrates the winners', () => {
    expect(tournamentLine(after(2, [['Anna', 17, 1], ['Bruno', 14, 2]]))).toContain('Vince Anna con 17 punti!');
    expect(tournamentLine(after(2, [['Anna', 17, 1], ['Bruno', 17, 1]]))).toContain('Vincono Anna e Bruno');
    expect(tournamentLine(after(2, [['Anna', 20, 1]], [6, 1, 0, 2]))).toBe(
      'Il torneo è finito! Vince la Squadra Fucsia! MVP del torneo: Anna. Un grande applauso!',
    );
    expect(tournamentLine(after(2, [['Anna', 0, 1]]))).toContain('Nessun punto');
  });
});

describe('catena', () => {
  const base = { kind: 'catena' as const, matchId: 1, isRace: false, total: 10, standings: [], teams: null };
  const wordAt = (index: number): CatenaState => ({
    ...base, step: 'word', index, before: 'Caffè', after: 'Miele', prefix: 'LA', solvedIds: [], wrongGuesses: 0, teamWrong: null,
    endsAt: 0, durationMs: 30_000, serverNow: 0,
  });
  const revealWithSolved = (solved: number): CatenaState => ({
    ...base, step: 'reveal', index: 0, words: ['Caffè', 'Latte', 'Miele'],
    links: [{ type: 'parola composta', text: 'caffellatte' }, { type: 'frase', text: 'latte e miele' }],
    results: [0, 1, 2].map((i) => ({ playerId: `${i}`, points: i < solved ? 1000 : 0, wrong: 0 })),
  });

  it('reads the two visible words and the first letter', () => {
    for (const line of variants(wordAt(4))) expect(line).toMatch(/ Che parola unisce Caffè e Miele\? Inizia per L\.$/);
  });

  it('announces only the first and the last word as such', () => {
    expect(variants(wordAt(0)).every((l) => /prima catena/i.test(l))).toBe(true);
    expect(variants(wordAt(4)).some((l) => /(prima|ultima) catena/i.test(l))).toBe(false);
    expect(variants(wordAt(9)).every((l) => /ultima catena/i.test(l))).toBe(true);
  });

  it('explains the answer, with a reaction for all or nobody', () => {
    const explanation = 'Era Latte: caffellatte, e poi latte e miele.';
    expect(presenterLine(revealWithSolved(1))).toBe(explanation);
    expect(presenterLine(revealWithSolved(0))).toBe(`Nessuno! ${explanation}`);
    expect(presenterLine(revealWithSolved(3))).toBe(`Perfetto! ${explanation}`);
  });

  it('keeps the reveal of a race between teams short, and names the team that scored', () => {
    const withGains = (a: number, b: number) =>
      ({
        ...revealWithSolved(a + b > 0 ? 1 : 0),
        isRace: true,
        teams: [{ teamId: 'a', score: a, rank: 1, gained: a }, { teamId: 'b', score: b, rank: 1, gained: b }],
      }) as CatenaState;
    expect(presenterLine(withGains(0, 1200))).toBe('Latte! Punto alla Squadra Turchese!');
    expect(presenterLine(withGains(0, 0))).toBe('Nessuno! Era Latte.');
    // When everyone answers both teams can score, and the word is explained as in solo.
    expect(presenterLine({ ...withGains(900, 1200), isRace: false } as CatenaState)).toBe('Era Latte: caffellatte, e poi latte e miele.');
  });

  it('names whoever was first in a race without teams', () => {
    const race = { ...revealWithSolved(1), isRace: true, standings: [{ playerId: '0', nickname: 'Anna', score: 1000, rank: 1 }] } as CatenaState;
    expect(presenterLine(race)).toBe('Latte! La prende Anna!');
  });

  it('shares the standings lines with the quiz', () => {
    const list = standings(['Anna', 3000, 1], ['Bruno', 10, 2]);
    expect(presenterLine({ ...base, step: 'finished', index: 9, standings: list })).toContain('Vince Anna con 3000 punti');
    expect(presenterLine({ ...base, step: 'leaderboard', index: 4, standings: list })).toContain('In testa Anna');
  });
});

describe('filo', () => {
  const base = { kind: 'filo' as const, matchId: 1, isRace: false, total: 10, standings: [], teams: null };
  const CLUES = ['Pesce', 'Quarto', 'Sbarco', 'Miele', 'Park'];
  const clueAt = (index: number, shown = 1): ClueStep => ({
    ...base, step: 'clue', index, clues: CLUES.slice(0, shown), length: shown >= 3 ? 4 : null, letter: shown >= 5 ? 'L' : null,
    solvedIds: [], wrongGuesses: 0, teamWrong: null, endsAt: 0, durationMs: 10_000, serverNow: 0,
  });
  const revealWithSolved = (solved: number): FiloState => ({
    ...base, step: 'reveal', index: 0, word: 'Luna',
    clues: CLUES.map((word) => ({ word, type: 'frase', text: `${word.toLowerCase()} luna` })),
    results: [0, 1, 2].map((i) => ({ playerId: `${i}`, points: i < solved ? 1000 : 0, wrong: 0, charged: 0, shown: i < solved ? 1 : 0 })),
  });

  it('opens each word with its first clue, and names only the first and the last thread', () => {
    for (const line of variants(clueAt(4))) expect(line).toMatch(/ Il primo indizio è: Pesce\.$/);
    expect(variants(clueAt(0)).every((l) => /primo filo/i.test(l))).toBe(true);
    expect(variants(clueAt(4)).some((l) => /(primo|ultimo) filo/i.test(l))).toBe(false);
    expect(variants(clueAt(9)).every((l) => /ultimo filo/i.test(l))).toBe(true);
  });

  it('reads each new clue, the length with the third and the first letter with the fifth', () => {
    expect(clueLine(clueAt(0, 2))).toBe('Quarto.');
    expect(clueLine(clueAt(0, 3))).toBe('Sbarco. Sono 4 lettere.');
    expect(clueLine(clueAt(0, 5))).toBe('Park. Inizia per L.');
    expect(clueLine(clueAt(0, 4), true)).toMatch(/^.+ Miele\.$/);
  });

  it('says the word and how many guessed it, leaving the five phrases on screen', () => {
    expect(presenterLine(revealWithSolved(1))).toBe('Era Luna! Indovinata da 1.');
    expect(presenterLine(revealWithSolved(0))).toBe('Nessuno! Era Luna.');
    expect(presenterLine(revealWithSolved(3))).toBe('Perfetto! Era Luna! Indovinata da 3.');
  });

  it('names the team that scored in a race, or whoever was first', () => {
    const teams: TeamStanding[] = [{ teamId: 'a', score: 1000, rank: 1, gained: 1000 }, { teamId: 'b', score: 0, rank: 2, gained: 0 }];
    expect(presenterLine({ ...revealWithSolved(1), isRace: true, teams })).toBe('Luna! Punto alla Squadra Fucsia!');
    expect(presenterLine({ ...revealWithSolved(1), isRace: true, standings: standings(['0', 1000, 1]) })).toBe('Luna! La prende 0!');
    expect(presenterLine({ ...revealWithSolved(1), teams })).toBe('Era Luna! Indovinata da 1.');
  });
});

describe('lettere', () => {
  const base = { kind: 'lettere' as const, matchId: 1, isRace: false, total: 5, standings: [], teams: null };
  const timing = { endsAt: 0, durationMs: 10_000, serverNow: 0 };
  const callAt = (index: number): LettereState => ({ ...base, ...timing, step: 'call', index, category: 'Modo di dire', board: '____’____', calledIds: [] });
  const revealWithSolved = (solved: number): LettereState => ({
    ...base, step: 'reveal', index: 1, category: 'Modo di dire', phrase: 'far ridere i polli',
    results: Array.from({ length: 3 }, (_, i) => ({ playerId: `${i}`, points: 50, bonus: 50, letter: 'R', wrong: 0, isSolved: i < solved })),
  });
  const variants = (state: LettereState) => [...new Set(Array.from({ length: 100 }, () => presenterLine(state)))];

  it('says what kind of phrase it is and how long, and asks for a letter while there is time to call it', () => {
    for (const line of variants(callAt(1))) {
      expect(line).toMatch(/Modo di dire, 8 lettere\. Chiamate una consonante!$/);
      expect(fitsScreen(line, 650, 10_000)).toBe(true);
    }
    expect(variants(callAt(0)).every((l) => /prima frase/i.test(l))).toBe(true);
    expect(variants(callAt(4)).every((l) => /ultima frase/i.test(l))).toBe(true);
  });

  it('says the phrase at the reveal, and counts only who found it', () => {
    expect(presenterLine(revealWithSolved(0))).toBe('Nessuno! Era: far ridere i polli.');
    expect(presenterLine(revealWithSolved(1))).toBe('Era: far ridere i polli! Indovinata da 1.');
    expect(presenterLine(revealWithSolved(3))).toBe('Perfetto! Era: far ridere i polli! Indovinata da 3.');
  });

  it('says who stopped the board', () => {
    expect(stopLine('Anna')).toMatch(/ Risponde Anna\.$/);
  });
});

describe('opening', () => {
  const seconds = (line: string) => line.length / 14;
  const opening = (gameId: PlayableGameId, lineup: PlayableGameId[] | null = null): Intro => ({ id: 1, kind: 'opening', gameId, lineup, number: null, isTimed: true, isRace: false, isFirst: true, isKnown: false });
  const back = (intro: Intro, isKnown = true): Intro => ({ ...intro, isFirst: false, isKnown });
  const rules = (gameId: PlayableGameId, number: number, isKnown = false): Intro => ({ id: 2, kind: 'rules', gameId, lineup: null, number, isTimed: true, isRace: false, isFirst: false, isKnown });
  const lines = (intro: Intro, mode: 'solo' | 'squadre' = 'solo') => [...new Set(Array.from({ length: 200 }, () => introLine(intro, mode)))];
  const LINEUPS: PlayableGameId[][] = [['quiz', 'catena'], ['quiz', 'catena', 'filo'], ['quiz', 'catena', 'filo', 'quiz', 'catena'], ['quiz', 'lettere', 'filo', 'catena', 'lettere']];

  it('introduces Telio and explains the one game in about 15 to 20 seconds', () => {
    for (const gameId of ['quiz', 'catena', 'filo', 'lettere'] as const) {
      for (const mode of ['solo', 'squadre'] as const) {
        const line = introLine(opening(gameId), mode);
        expect(line).toMatch(/^Ciao a tutti, benvenuti a Telequiz Mania! Sono Telio, .* Pronti\? Via!$/);
        expect(line.includes('Fucsia contro Turchese')).toBe(mode === 'squadre');
        expect(seconds(line)).toBeGreaterThanOrEqual(15);
        expect(seconds(line)).toBeLessThanOrEqual(20);
      }
    }
    expect(introLine(opening('filo'), 'solo')).toContain('cinque indizi');
    expect(introLine(opening('lettere'), 'solo')).toContain('chiamate una consonante');
  });

  it('never says that speed counts when the quiz has no time limit', () => {
    for (const mode of ['solo', 'squadre'] as const) {
      const line = introLine({ ...opening('quiz'), isTimed: false }, mode);
      expect(line).toContain('senza tempo');
      expect(line).toContain('Ogni risposta giusta vale un punto.');
      expect(line).not.toMatch(/veloc/);
      expect(seconds(line)).toBeLessThanOrEqual(20);
    }
    expect(introLine({ ...rules('quiz', 1), isTimed: false }, 'solo')).toMatch(/senza tempo.* vale un punto\. Via!$/);
    expect(introLine({ ...back(opening('quiz')), isTimed: false }, 'solo')).toMatch(/ Si gioca al Quiz senza tempo: ogni risposta giusta vale un punto! Pronti\? Via!$/);
  });

  it('says that only the first one scores, before a race of any kind', () => {
    const rule = 'i punti vanno solo al primo che indovina!';
    for (const gameId of ['quiz', 'catena', 'filo', 'lettere'] as const) {
      for (const mode of ['solo', 'squadre'] as const) {
        for (const intro of [opening(gameId), opening(gameId, LINEUPS[2]), back(opening(gameId)), rules(gameId, 1), rules(gameId, 1, true), { ...opening(gameId), isTimed: false }]) {
          const line = introLine({ ...intro, isRace: true }, mode);
          expect(line).toMatch(new RegExp(`${rule} (Pronti\\? )?Via!$`));
          expect(introLine(intro, mode)).not.toContain(rule);
          expect(seconds(line)).toBeLessThanOrEqual(26);
        }
      }
    }
  });

  it('presents the tournament lineup, and leaves the rules to each game', () => {
    expect(introLine(opening('quiz', ['quiz', 'catena', 'quiz']), 'solo')).toContain('in tre giochi: il Quiz, la Catena e ancora il Quiz.');
    for (const lineup of LINEUPS) {
      for (const mode of ['solo', 'squadre'] as const) {
        const line = introLine(opening(lineup[0], lineup), mode);
        expect(line).not.toMatch(/risposte|indizi|errore|consonante/);
        expect(seconds(line)).toBeGreaterThanOrEqual(14);
        expect(seconds(line)).toBeLessThanOrEqual(23);
      }
    }
  });

  it('gives the rules of each game of a tournament with its number, and only a reminder when they are known', () => {
    expect(introLine(rules('filo', 2), 'solo')).toMatch(/^Gioco 2: il Filo Comune\. Cinque indizi.* Via!$/);
    const known = lines(rules('filo', 4, true));
    expect(known.length).toBeGreaterThan(3);
    for (const line of known) {
      expect(line).toMatch(/^Gioco 4: il Filo Comune\. .*meno indizi vi servono, meglio è! Via!$/);
      expect(seconds(line)).toBeLessThanOrEqual(9);
    }
  });

  it('welcomes everyone back before the other matches, never with the same words twice in a row', () => {
    for (const mode of ['solo', 'squadre'] as const) {
      for (const intro of [back(opening('catena')), back(opening('catena'), false), back(opening('quiz', LINEUPS[2]))]) {
        const all = lines(intro, mode);
        expect(all.length).toBeGreaterThan(5);
        for (const line of all) {
          expect(line).not.toMatch(/benvenuti a Telequiz|Oggi/);
          expect(line.includes('Fucsia contro Turchese')).toBe(mode === 'squadre');
          expect(line).toMatch(/ Pronti\? Via!$/);
          expect(seconds(line)).toBeLessThanOrEqual(22);
        }
      }
    }
    expect(introLine(back(opening('catena')), 'solo')).toContain('Si gioca alla Catena di Parole: trovate l’anello che manca!');
    expect(introLine(back(opening('catena'), false), 'solo')).toContain('Stavolta si gioca alla Catena di Parole: trovate la parola che unisce');
    expect(introLine(back(opening('quiz', LINEUPS[0])), 'solo')).toContain('È l’ora del torneo, in due giochi: il Quiz e la Catena.');
    let previous = '';
    for (let i = 0; i < 100; i++) {
      const line = introLine(back(opening('quiz')), 'solo');
      expect(line).not.toBe(previous);
      previous = line;
    }
  });

  it('does not repeat the game number right after the rules', () => {
    const tournament = { lineup: [{ gameId: 'quiz', length: 5 }, { gameId: 'quiz', length: 5 }], played: 1, step: 'standings', standings: [], teams: null } as TournamentState;
    markRulesSpoken();
    expect(presenterLine(questionAt(0), tournament)).not.toContain('Gioco 2');
    expect(presenterLine(questionAt(0), tournament)).toMatch(/^Gioco 2 di 2\. /);
  });
});

describe('jokes', () => {
  const board = (step: 'leaderboard' | 'finished', ...list: [string, number, number][]) => ranking(step, standings(...list));
  const SCREENS: [QuizState, number, number][] = [
    [board('leaderboard', ['Anna', 3000, 1], ['Bruno', 2900, 2]), SPEECH_DELAY.leaderboard, AUTO_LEADERBOARD_MS],
    [board('leaderboard', ['Anna', 3000, 1], ['Bruno', 900, 2]), SPEECH_DELAY.leaderboard, AUTO_LEADERBOARD_MS],
    [board('leaderboard', ['Zia Giuseppina', 3000, 1]), SPEECH_DELAY.leaderboard, AUTO_LEADERBOARD_MS],
    [board('finished', ['Anna', 3000, 1], ['Bruno', 10, 2]), SPEECH_DELAY.finished, AUTO_PODIUM_MS],
    [revealWith(1, 3), SPEECH_DELAY.reveal, QUIZ_REVEAL_MS],
  ];

  it('fit the time of the screen, and are never said twice in a match', () => {
    newMatch();
    const said: string[] = [];
    for (let i = 0; i < 30; i++) {
      for (const [quiz, delay, screen] of SCREENS) {
        const line = presenterLine(quiz);
        const joke = jokeOf(line);
        if (!joke) continue;
        said.push(joke);
        expect(fitsScreen(line, delay, screen), line).toBe(true);
      }
    }
    expect(said.length).toBeGreaterThan(5);
    expect(new Set(said).size).toBe(said.length);
  });

  it('come with the longest names too, and ask for 2 more seconds only in automatic mode', () => {
    const extend = vi.fn();
    onExtendScreen(extend);
    const crowded = board('leaderboard', ['Giovanbattista', 3000, 1], ['Maria Cristina', 2900, 2], ['Pierfrancesco', 2800, 3]);
    newMatch();
    const manual = Array.from({ length: 5 }, () => presenterLine(crowded)).filter(jokeOf);
    expect(manual).toHaveLength(5);
    expect(extend).not.toHaveBeenCalled();
    newMatch();
    const auto = Array.from({ length: 5 }, () => presenterLine(crowded, null, true)).filter(jokeOf);
    expect(auto).toHaveLength(5);
    expect(extend).toHaveBeenCalledTimes(auto.length);
    for (const line of auto) expect(fitsScreen(line, SPEECH_DELAY.leaderboard, AUTO_LEADERBOARD_MS + JOKE_EXTRA_MS), line).toBe(true);
    onExtendScreen(() => {});
  });

  it('talk about who is chasing only when somebody is', () => {
    const jokes = (quiz: QuizState) => {
      newMatch();
      return Array.from({ length: 20 }, () => jokeOf(presenterLine(quiz))).filter(Boolean).join(' ');
    };
    expect(jokes(board('leaderboard', ['A', 3000, 1], ['B', 1000, 2]))).toMatch(/insegue/);
    expect(jokes(board('leaderboard', ['A', 3000, 1], ['B', 0, 2]))).not.toMatch(/insegue|lassù/);
  });

  it('are not repeated between the games of a tournament', () => {
    const at = (played: number): TournamentState => ({
      lineup: Array.from({ length: 5 }, () => ({ gameId: 'quiz', length: 5 })),
      played,
      step: 'standings',
      standings: standings(['Anna', 10, 1]).map((s) => ({ ...s, gained: 0 })),
      teams: null,
    });
    tournamentLine(at(0));
    const said = [1, 2, 3, 4].map((played) => jokeOf(tournamentLine(at(played)))).filter(Boolean);
    expect(said.length).toBeGreaterThanOrEqual(3);
    expect(new Set(said).size).toBe(said.length);
    for (let played = 1; played <= 4; played++) expect(fitsScreen(tournamentLine(at(played)), STANDINGS_DELAY, AUTO_STANDINGS_MS)).toBe(true);
  });

  it('never laugh at a mistake, nor name a brand or a show', () => {
    for (const joke of JOKES) expect(joke).not.toMatch(/sbagliat|scars|imbranat|pessim|somar|\bTV\b|televisi/i);
  });
});
