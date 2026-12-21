import { describe, expect, it } from 'vitest';
import type { CatenaState, ClueStep, FiloState, QuizState, Standing, TeamStanding, TournamentState } from '@telequiz/shared';
import { clueLine, presenterLine, tournamentLine } from '../src/presenter';

const standings = (...players: [nickname: string, score: number, rank: number][]): Standing[] =>
  players.map(([nickname, score, rank]) => ({ playerId: nickname, nickname, score, rank }));

const question = { category: 'Geografia', text: 'Qual è la capitale dell’Australia?', options: ['Sydney', 'Canberra', 'Perth', 'Melbourne'] };

const questionAt = (index: number): QuizState => ({
  kind: 'quiz', step: 'question', index, total: 10, question, standings: [], teams: null, endsAt: 0, durationMs: 20_000, serverNow: 0, answeredIds: [],
});

const revealWith = (right: number, players: number): QuizState => ({
  kind: 'quiz', step: 'reveal', index: 0, total: 10, question, standings: [], teams: null, correctIndex: 1, picks: [0, right, 0, 0], curiosita: null,
  results: Array.from({ length: players }, (_, i) => ({ playerId: `${i}`, choice: i < right ? 1 : null, points: 0 })),
});

const ranking = (step: 'leaderboard' | 'finished', list: Standing[]): QuizState => ({ kind: 'quiz', step, index: 0, total: 10, standings: list, teams: null });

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

describe('reveal', () => {
  it('says the right answer and uses different remarks for all, some and nobody right', () => {
    const [all, some, none] = [revealWith(3, 3), revealWith(1, 3), revealWith(0, 3)].map(variants);
    for (const line of [...all, ...some, ...none]) expect(line).toMatch(/^La risposta giusta è: Canberra\. ./);
    expect(new Set([...all, ...some, ...none]).size).toBe(all.length + some.length + none.length);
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
    expect(presenterLine(ranking('leaderboard', list))).toBe(
      'In testa Anna con 3000 punti. Al secondo posto Bruno con 2000 punti. Al terzo posto Carla con 1000 punti.',
    );
  });

  it('groups ties and shortens long lists of names', () => {
    expect(presenterLine(ranking('leaderboard', standings(['Anna', 1500, 1], ['Bruno', 1500, 1])))).toBe(
      'In testa, a pari merito, Anna e Bruno con 1500 punti.',
    );
    const five = standings(...['A1', 'B1', 'C1', 'D1', 'E1'].map((n) => [n, 900, 1] as [string, number, number]));
    expect(presenterLine(ranking('leaderboard', five))).toContain('5 giocatori');
  });

  it('copes with nobody having scored', () => {
    expect(presenterLine(ranking('leaderboard', standings(['Anna', 0, 1])))).toMatch(/a zero/);
  });
});

describe('podium', () => {
  it('celebrates one winner, several winners, or none', () => {
    expect(presenterLine(ranking('finished', standings(['Anna', 3000, 1], ['Bruno', 10, 2])))).toContain('Vince Anna con 3000 punti');
    expect(presenterLine(ranking('finished', standings(['Anna', 3000, 1], ['Bruno', 3000, 1])))).toContain('Vincono Anna e Bruno');
    expect(presenterLine(ranking('finished', standings(['Anna', 0, 1])))).toContain('Nessun punto');
    expect(presenterLine(ranking('finished', []))).toContain('Partita finita');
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
    expect(presenterLine(teamGame('leaderboard', 900, 1200))).toBe(
      'In testa la Squadra Turchese con 1200 punti, contro i 900 della Squadra Fucsia.',
    );
    expect(presenterLine(teamGame('leaderboard', 900, 900))).toContain('parità');
    expect(presenterLine(teamGame('leaderboard', 0, 0))).toContain('a zero');
  });

  it('announces the winning team and the MVP', () => {
    expect(presenterLine(teamGame('finished', 2000, 1200))).toBe(
      'Partita finita! Vince la Squadra Fucsia, 2000 punti a 1200! MVP della partita: Anna con 3000 punti. Un bell’applauso!',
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
    expect(tournamentLine(after(1, [['Anna', 10, 1], ['Bruno', 1, 2]]))).toBe(
      'Classifica del torneo. In testa Anna con 10 punti. Al secondo posto Bruno con 1 punto. Prossimo gioco: La Catena di Parole.',
    );
    expect(tournamentLine(after(0, [['Anna', 0, 1]]))).toBe('Benvenuti al torneo! Si parte con Quiz a risposta multipla.');
  });

  it('compares the teams, also when a tie is broken', () => {
    expect(tournamentLine(after(1, [], [0, 2, 3, 1]))).toContain('In testa la Squadra Turchese, 3 a 0!');
    expect(tournamentLine(after(1, [], [3, 1, 3, 2]))).toContain('per un soffio è avanti la Squadra Fucsia');
    expect(tournamentLine(after(1, [], [1, 1, 1, 1]))).toContain('perfetta parità');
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
  const base = { kind: 'catena' as const, total: 10, standings: [], teams: null };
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

  it('keeps the team reveal short, and names the team that scored', () => {
    const withGains = (a: number, b: number) =>
      ({
        ...revealWithSolved(1),
        teams: [{ teamId: 'a', score: a, rank: 1, gained: a }, { teamId: 'b', score: b, rank: 1, gained: b }],
      }) as CatenaState;
    expect(presenterLine(withGains(0, 1200))).toBe('Latte! Punto alla Squadra Turchese!');
    expect(presenterLine(withGains(0, 0))).toBe('Nessuno! Era Latte.');
  });

  it('shares the standings lines with the quiz', () => {
    const list = standings(['Anna', 3000, 1], ['Bruno', 10, 2]);
    expect(presenterLine({ ...base, step: 'finished', index: 9, standings: list })).toContain('Vince Anna con 3000 punti');
    expect(presenterLine({ ...base, step: 'leaderboard', index: 4, standings: list })).toContain('In testa Anna');
  });
});

describe('filo', () => {
  const base = { kind: 'filo' as const, total: 10, standings: [], teams: null };
  const CLUES = ['Pesce', 'Quarto', 'Sbarco', 'Miele', 'Park'];
  const clueAt = (index: number, shown = 1): ClueStep => ({
    ...base, step: 'clue', index, clues: CLUES.slice(0, shown), length: shown >= 3 ? 4 : null, letter: shown >= 5 ? 'L' : null,
    solvedIds: [], wrongGuesses: 0, teamWrong: null, endsAt: 0, durationMs: 10_000, serverNow: 0,
  });
  const revealWithSolved = (solved: number): FiloState => ({
    ...base, step: 'reveal', index: 0, word: 'Luna',
    clues: CLUES.map((word) => ({ word, type: 'frase', text: `${word.toLowerCase()} luna` })),
    results: [0, 1, 2].map((i) => ({ playerId: `${i}`, points: i < solved ? 1000 : 0, wrong: 0, shown: i < solved ? 1 : 0 })),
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

  it('names the team that scored', () => {
    const teams: TeamStanding[] = [{ teamId: 'a', score: 1000, rank: 1, gained: 1000 }, { teamId: 'b', score: 0, rank: 2, gained: 0 }];
    expect(presenterLine({ ...revealWithSolved(1), teams })).toBe('Luna! Punto alla Squadra Fucsia!');
  });
});
