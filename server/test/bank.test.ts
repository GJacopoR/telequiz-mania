import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBanks } from '../bank/banks';
import { buildCatena, buildFilo, buildLettere, buildQuiz, checkChain, checkFact, checkPhrase, checkQuestion, checkThread, factKey, pageOf, shapeOf, sourceFile, toJson } from '../bank/rules';
import catena from '../src/bank/catena.json';
import filo from '../src/bank/filo.json';
import lettere from '../src/bank/lettere.json';
import quiz from '../src/bank/quiz.json';

const question = {
  id: 'arte-001', text: 'Chi ha dipinto la Gioconda?', options: ['Leonardo', 'Raffaello', 'Tiziano', 'Giotto'],
  correctIndex: 0, difficulty: 1, source: 'https://it.wikipedia.org/wiki/Gioconda', reviewed: true,
};
const chain = {
  id: 'cuore', words: ['Amico', 'Cuore', 'Leone'],
  links: [{ type: 'frase', text: 'amico del cuore' }, { type: 'modo di dire', text: 'cuor di leone' }],
  accept: ['cuor', 'cuori'], source: 'manuale', reviewed: true,
};
const thread = {
  id: 'dente', word: 'Dente',
  clues: [
    { word: 'Oro', type: 'frase', text: 'il dente d’oro', field: 'vecchi tempi' },
    { word: 'Unghie', type: 'modo di dire', text: 'con le unghie e con i denti', field: 'determinazione' },
    { word: 'Pasta', type: 'frase', text: 'pasta al dente', field: 'cucina' },
    { word: 'Leone', type: 'frase', text: 'dente di leone', field: 'fiori' },
    { word: 'Buco', type: 'frase', text: 'un buco nel dente', field: 'dentista' },
  ],
  accept: ['denti'], topic: 'corpo umano', difficulty: 1, source: 'manuale', reviewed: true,
};
const withClue = (index: number, clue: object) => ({ clues: thread.clues.map((c, i) => (i === index ? { ...c, ...clue } : c)) });

describe('runtime banks', () => {
  it.each([['quiz', quiz], ['catena', catena], ['filo', filo], ['lettere', lettere]])('%s is not empty', (_name, bank) => {
    expect(bank.length).toBeGreaterThan(0);
  });

  it.each(buildBanks())('$game is valid and up to date with server/content (npm run bank:build)', ({ path, items, errors }) => {
    expect(errors).toEqual([]);
    expect(readFileSync(path, 'utf8')).toBe(toJson(items));
  });

  it('leave out what is only for editors', () => {
    for (const item of [...quiz, ...catena, ...filo, ...lettere]) for (const key of ['source', 'reviewed', 'asOf', 'topic']) expect(item).not.toHaveProperty(key);
    for (const { clues } of filo) for (const clue of clues) expect(clue).not.toHaveProperty('field');
  });
});

describe('question rules', () => {
  it('accept a good question', () => {
    expect(checkQuestion(question)).toEqual([]);
    const full = { theme: 'quadri', fact: 'P170', curiosita: { text: 'È esposta al Louvre.', source: 'https://it.wikipedia.org/wiki/Louvre' } };
    expect(checkQuestion({ ...question, ...full })).toEqual([]);
  });

  it.each([
    ['no id', { id: undefined }, /id/],
    ['an id with spaces', { id: 'arte 1' }, /id/],
    ['an unknown source', { source: 'internet' }, /source/],
    ['a source on another site', { source: 'https://example.com/gioconda' }, /source/],
    ['a source without https', { source: 'http://it.wikipedia.org/wiki/Gioconda' }, /source/],
    ['no review flag', { reviewed: undefined }, /reviewed/],
    ['a misspelt field', { dificulty: 1 }, /sconosciuto "dificulty"/],
    ['no question mark', { text: 'Chi ha dipinto la Gioconda' }, /"\?"/],
    ['spaces around the text', { text: ' Chi ha dipinto la Gioconda?' }, /"\?"/],
    ['three options', { options: ['A', 'B', 'C'] }, /quattro/],
    ['an empty option', { options: ['A', 'B', 'C', ' '] }, /quattro/],
    ['repeated options', { options: ['Po', 'po', 'Adige', 'Arno'] }, /ripetute/],
    ['a wrong correctIndex', { correctIndex: 4 }, /correctIndex/],
    ['an unknown difficulty', { difficulty: 4 }, /difficulty/],
    ['a question too long', { text: `${'Chi '.repeat(30)}?` }, /100 caratteri/],
    ['an option too long', { options: ['Leonardo da Vinci, pittore del Rinascimento', 'B', 'C', 'D'] }, /30 caratteri/],
    ['a theme with spaces', { theme: 'Grandi quadri' }, /theme/],
    ['a fact that is not a property', { fact: 'autore' }, /fact/],
    ['a fact without an Italian article', { fact: 'P170', source: 'https://en.wikipedia.org/wiki/Mona_Lisa' }, /fact/],
    ['a curiosity without a full stop', { curiosita: { text: 'È al Louvre', source: 'https://it.wikipedia.org/wiki/Louvre' } }, /curiosità/],
    ['a curiosity too long', { curiosita: { text: `${'È al Louvre '.repeat(12)}.`, source: 'https://it.wikipedia.org/wiki/Louvre' } }, /curiosità/],
    ['a curiosity without a source', { curiosita: { text: 'È al Louvre.' } }, /curiosità/],
  ])('refuse a question with %s', (_name, change, message) => {
    const errors = checkQuestion({ ...question, ...change });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(message);
  });
});

describe('sources', () => {
  it('know the language and article of a Wikipedia page, and where its text is kept', () => {
    const english = pageOf('https://en.wikipedia.org/wiki/Hippo_roller')!;
    expect(english).toEqual({ language: 'en', article: 'Hippo roller' });
    expect(sourceFile(english)).toBe('en-hippo-roller.json');
    expect(sourceFile(pageOf('https://it.wikipedia.org/wiki/Torre_di_Pisa')!)).toBe('torre-di-pisa.json');
    expect(pageOf('https://www.wikidata.org/wiki/Q90')).toBeNull();
  });
});

describe('chain rules', () => {
  it('accept a good chain', () => expect(checkChain(chain)).toEqual([]));

  it.each([
    ['two words', { words: ['Amico', 'Cuore'] }, /tre parole/],
    ['a repeated word', { words: ['Cuore', 'Cuore', 'Leone'], links: [{ type: 'frase', text: 'cuore' }, chain.links[1]] }, /ripetuta/],
    ['a hidden word too short', { id: 're', words: ['Amico', 'Re', 'Leone'], links: [{ type: 'frase', text: 'amico del re' }, { type: 'frase', text: 're leone' }], accept: [] }, /4 a 10/],
    ['a hidden word of two words', { words: ['Amico', 'Cuor di', 'Leone'], accept: [] }, /4 a 10/],
    ['one link', { links: [chain.links[0]] }, /due spiegazioni/],
    ['an unknown link type', { links: [{ type: 'categoria', text: 'amico del cuore' }, chain.links[1]] }, /tipo sconosciuto/],
    ['an empty link', { links: [{ type: 'frase', text: '' }, chain.links[1]] }, /vuota/],
    ['a link without the hidden word', { links: [{ type: 'frase', text: 'amico mio' }, chain.links[1]] }, /non contiene "Cuore"/],
    ['a link without its neighbour', { links: [chain.links[0], { type: 'frase', text: 'cuor contento' }] }, /non contiene "Leone"/],
    ['no accept list', { accept: undefined }, /elenco/],
    ['a variant equal to the word', { accept: ['CUORE'] }, /ripete una/],
    ['a repeated variant', { accept: ['cuori', 'Cuori'] }, /ripetuta/],
    ['a variant with another first letter', { accept: ['amore'] }, /stessa lettera/],
  ])('refuse a chain with %s', (_name, change, message) => {
    const errors = checkChain({ ...chain, ...change });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(message);
  });
});

describe('thread rules', () => {
  it('accept a good thread', () => expect(checkThread(thread)).toEqual([]));

  it('read how each link joins the clue to the word', () => {
    expect(shapeOf('Dente', 'Leone', 'dente di leone')).toBe('parola + preposizione');
    expect(shapeOf('Dente', 'Pasta', 'pasta al dente')).toBe('preposizione + parola');
    expect(shapeOf('Mare', 'Goccia', 'una goccia nel mare')).toBe('preposizione + parola');
    expect(shapeOf('Palla', 'Volo', 'pallavolo')).toBe('parola composta');
    expect(shapeOf('Scuola', 'Guida', 'scuola guida')).toBe('accostamento');
    expect(shapeOf('Pane', 'Burro', 'pane e burro')).toBe('coppia');
    expect(shapeOf('Dente', 'Unghie', 'con le unghie e con i denti')).toBe('altro');
  });

  it.each([
    ['a hidden word too short', { word: 'Re' }, /4 a 10/],
    ['four clues', { clues: thread.clues.slice(0, 4) }, /cinque indizi/],
    ['a clue without a field', withClue(4, { field: undefined }), /cinque indizi/],
    ['a repeated clue', withClue(4, { word: 'oro', text: 'oro e denti' }), /indizio ripetuto/],
    ['two clues in one field', withClue(4, { field: 'cucina' }), /stesso campo/],
    ['an unknown link type', withClue(4, { type: 'categoria' }), /tipo sconosciuto/],
    ['a clue that contains the word', withClue(4, { word: 'Dentiera', text: 'la dentiera e il dente' }), /contiene la parola nascosta/],
    ['a link without the word', withClue(4, { text: 'un buco nella sabbia' }), /non contiene "Dente"/],
    ['three links of the same shape', withClue(4, { word: 'Latte', text: 'denti da latte', field: 'infanzia' }), /3 legami di tipo "parola \+ preposizione"/],
    ['two compound words', { clues: [
      { word: 'Sega', type: 'parola composta', text: 'segadente', field: 'attrezzi' }, thread.clues[1], thread.clues[2], thread.clues[3],
      { word: 'Lima', type: 'parola composta', text: 'limadente', field: 'officina' },
    ] }, /2 legami di tipo "parola composta"/],
    ['a variant equal to the word', { accept: ['denti', 'DENTE'] }, /ripete la parola/],
    ['a variant with another first letter', { accept: ['zanna'] }, /stessa lettera/],
    ['no difficulty', { difficulty: undefined }, /difficulty/],
  ])('refuse a thread with %s', (_name, change, message) => {
    const errors = checkThread({ ...thread, ...change });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(message);
  });
});

describe('Filo bank rules', () => {
  const WORDS = ['Abete', 'Betulla', 'Cedro', 'Dalia', 'Edera', 'Felce', 'Gelso', 'Iris', 'Kiwi', 'Larice', 'Melo', 'Noce', 'Olmo', 'Pino', 'Quercia', 'Rosa', 'Salice', 'Tiglio', 'Viola', 'Zinnia'];
  const threadFor = (word: string, change: object = {}) => ({
    ...thread, id: word.toLowerCase(), word, accept: [], topic: 'natura', ...change,
    clues: [['Oro', `${word} d’oro`], ['Pasta', `pasta al ${word}`], ['Leone', `${word} di leone`], ['Buco', `buco nel ${word}`], ['Unghie', `unghie e ${word}`]]
      .map(([clue, text], i) => ({ word: clue, type: 'frase', text, field: `campo ${i}` })),
  });
  const bank = (change: (i: number) => object = () => ({})) => [{ name: 'f1.json', data: WORDS.map((word, i) => threadFor(word, change(i))) }];

  it('publish only reviewed threads, without what is only for editors', () => {
    const { items, errors } = buildFilo(bank((i) => ({ reviewed: i < 18 })));
    expect(errors).toEqual([]);
    expect(items).toHaveLength(18);
    expect(Object.keys(items[0]).sort()).toEqual(['accept', 'clues', 'difficulty', 'id', 'word']);
    expect(Object.keys(items[0].clues[0]).sort()).toEqual(['text', 'type', 'word']);
  });

  it('refuse a bank with too few reviewed threads', () => {
    expect(buildFilo(bank((i) => ({ reviewed: i < 15 }))).errors).toEqual([expect.stringContaining('almeno 16')]);
  });

  it('allow at most 30% of threads about cooking and 20% of hard ones', () => {
    expect(buildFilo(bank((i) => ({ topic: i < 6 ? 'cucina' : 'natura', difficulty: i < 4 ? 3 : 1 }))).errors).toEqual([]);
    expect(buildFilo(bank((i) => ({ topic: i < 7 ? 'cucina' : 'natura' }))).errors).toEqual([expect.stringContaining('7 fili su 20 di cucina')]);
    expect(buildFilo(bank((i) => ({ difficulty: i < 5 ? 3 : 1 }))).errors).toEqual([expect.stringContaining('5 fili difficili su 20')]);
  });

  it('refuse a hidden word sent in plain sight, and warn about one already used in La Catena', () => {
    const files = bank();
    (files[0].data as object[]).push(threadFor('Torneo'));
    expect(buildFilo(files).errors).toEqual(['f1.json, torneo: "torneo" è contenuto in "torneo": il test anti-cheat lo vedrebbe']);
    expect(buildFilo(bank(), [], ['Melo', 'Luna']).warnings).toEqual(['f1.json, melo: "Melo" è anche una parola nascosta della Catena']);
  });

  it('count every game as sent, also the ones not playable yet', () => {
    const filoChain = { ...chain, id: 'filo', words: ['Ago', 'Filo', 'Spinato'], links: [{ type: 'frase', text: 'ago e filo' }, { type: 'frase', text: 'filo spinato' }], accept: [] };
    expect(buildCatena([{ name: 'base.json', data: [chain, filoChain] }]).errors).toEqual(['base.json, filo: "filo" è contenuto in "filo": il test anti-cheat lo vedrebbe']);
  });
});

describe('phrase rules', () => {
  const phrase = { id: 'frase', label: 'Modo di dire', text: 'far ridere i polli', difficulty: 1, source: 'manuale', reviewed: true };
  const TEXTS = [...'abcdefghilmnopqrst'].map((letter) => `una frase con la ${letter.repeat(2)}`);
  const bank = (change: (i: number) => object = () => ({})) => [{ name: 'modo-di-dire.json', data: TEXTS.map((text, i) => ({ ...phrase, id: `frase-${i}`, label: `Tipo ${i}`, text, ...change(i) })) }];

  it('accept words, single spaces, commas and curly apostrophes', () => {
    for (const text of ['far ridere i polli', 'tale padre, tale figlio', 'l’uovo di Colombo', 'purè di patate']) expect(checkPhrase({ ...phrase, text })).toEqual([]);
  });

  it.each([
    [{ text: 'spaghetti' }, 'almeno due parole'],
    [{ text: 'far  ridere i polli' }, 'spazi singoli'],
    [{ text: "l'uovo di Colombo" }, 'apostrofi curvi'],
    [{ text: 'le 7 meraviglie del mondo' }, 'solo lettere'],
    [{ text: 'il buongiorno si vede dal mattino' }, 'supera 28 caratteri'],
    [{ text: 'pesce blu' }, 'almeno 9 lettere'],
    [{ text: 'una straordinarietà' }, 'una parola supera 13 caratteri'],
    [{ label: '' }, 'manca label'],
    [{ difficulty: 4 }, 'difficulty'],
    [{ extra: 1 }, 'campo sconosciuto'],
    [{ accept: [] }, 'elenco di frasi'],
    [{ accept: ['fare ridere i polli'] }, 'non ha parole lunghe come'],
    [{ accept: ['Far ridere i polli'] }, 'accettata ripetuta'],
  ])('refuse %j', (change, error) => {
    expect(checkPhrase({ ...phrase, ...change }).join()).toContain(error);
  });

  it('publish only what the game needs, and refuse too few phrases', () => {
    const { items, errors } = buildLettere(bank());
    expect(errors).toEqual([]);
    expect(Object.keys(items[0]).sort()).toEqual(['difficulty', 'id', 'label', 'text']);
    expect(buildLettere(bank((i) => ({ reviewed: i < 15 }))).errors).toEqual([expect.stringContaining('almeno 16')]);
  });

  it('refuse the same phrase twice, also inside a longer one', () => {
    expect(buildLettere(bank((i) => (i === 1 ? { text: TEXTS[0].toUpperCase() } : {}))).errors).toEqual([expect.stringContaining('frase già usato')]);
    expect(buildLettere(bank((i) => (i === 1 ? { text: `ancora ${TEXTS[0]}` } : {}))).errors).toEqual([expect.stringContaining('è dentro "ancora una frase con la aa"')]);
  });

  it('refuse two phrases of the same kind that could look the same to the end', () => {
    const pair = (label: string, [one, two]: string[]) => bank((i) => (i < 2 ? { label, text: [one, two][i] } : {}));
    expect(buildLettere(pair('Luoghi', ['il Mar Morto', 'il Mar Rosso'])).errors).toEqual([expect.stringContaining('possono restare uguali')]);
    expect(buildLettere(pair('Sport', ['palla a mano', 'palla a muro'])).errors).toEqual([expect.stringContaining('possono restare uguali')]);
    // Another kind, another shape, or more letters that tell them apart.
    expect(buildLettere(bank((i) => (i < 2 ? { text: ['il Mar Morto', 'il Mar Rosso'][i] } : {}))).errors).toEqual([]);
    expect(buildLettere(pair('Sport', ['cartellino rosso', 'cartellino giallo'])).errors).toEqual([]);
    expect(buildLettere(pair('Giochi', ['scacco matto', 'salto triplo'])).errors).toEqual([]);
  });
});

describe('bank rules', () => {
  const many = (count: number, change: (i: number) => object = () => ({})) =>
    Array.from({ length: count }, (_, i) => ({ ...question, id: `arte-${i}`, text: `Domanda ${i}?`, ...change(i) }));
  const arte = (questions: unknown, name = 'arte.json') => [{ name, data: { category: 'Arte', questions } }];

  it('publish only reviewed questions, with their category', () => {
    const { items, errors } = buildQuiz(arte(many(20, (i) => ({ reviewed: i < 15 }))));
    expect(errors).toEqual([]);
    expect(items).toHaveLength(15);
    expect(Object.keys(items[0]).sort()).toEqual(['category', 'correctIndex', 'difficulty', 'id', 'options', 'subject', 'text']);
  });

  it('publish the subject, theme and curiosity with each question, never the sources', () => {
    const curiosita = { text: 'È al Louvre.', source: 'https://it.wikipedia.org/wiki/Louvre' };
    const { items } = buildQuiz(arte(many(15, (i) => (i === 0 ? { theme: 'quadri', curiosita } : {}))));
    expect(items[0]).toEqual({ ...items[0], theme: 'quadri', subject: 'Gioconda', curiosita: 'È al Louvre.' });
    expect(JSON.stringify(items)).not.toContain('wikipedia.org');
    expect(items[1]).not.toHaveProperty('curiosita');
  });

  it('read adapted questions from their own folder, with the same rules', () => {
    const curiosita = { text: 'È al Louvre.', source: 'https://it.wikipedia.org/wiki/Louvre' };
    const files = [...arte(many(15)), { name: 'cc-by-sa/curiosita.json', data: { category: 'Curiosità', questions: [{ ...question, id: 'cur-1', text: 'Altra?', curiosita }] } }];
    expect(buildQuiz(files)).toMatchObject({ errors: [] });
    expect(buildQuiz([...arte(many(15)), { ...files[1], name: 'cc-by-sa/arte.json' }]).errors.join()).toMatch(/cc-by-sa\/curiosita\.json/);
  });

  it('leave out what was flagged as wrong', () => {
    const { items } = buildQuiz(arte(many(17)), ['arte-3', 'arte-9']);
    expect(items.map((q) => q.id)).not.toContain('arte-3');
    expect(items).toHaveLength(15);
  });

  it('refuse a bank with too few reviewed items', () => {
    expect(buildQuiz(arte(many(20, (i) => ({ reviewed: i < 14 })))).errors).toEqual([expect.stringContaining('almeno 15')]);
    expect(buildQuiz([]).errors).toHaveLength(1);
    expect(buildCatena([{ name: 'base.json', data: [chain] }]).errors).toEqual([expect.stringContaining('almeno 30')]);
  });

  it('refuse repeated ids and questions, even across files', () => {
    const music = { name: 'musica.json', data: { category: 'Musica', questions: [{ ...question, id: 'arte-3', text: 'DOMANDA 5?' }] } };
    const { errors } = buildQuiz([...arte(many(15)), music]);
    expect(errors).toEqual(['musica.json, arte-3: id già usato in arte.json, arte-3', 'musica.json, arte-3: domanda già usato in arte.json, arte-5']);
  });

  it('refuse two chains with the same hidden word, or the same neighbours', () => {
    const twin = { ...chain, id: 'cuore-2' };
    expect(buildCatena([{ name: 'base.json', data: [chain, twin] }]).errors).toEqual([
      expect.stringContaining('parola nascosta'), expect.stringContaining('coppia di parole'),
    ]);
  });

  it('refuse a hidden word sent in plain sight: inside another chain id, a game or a match format', () => {
    const volo = { ...chain, id: 'volo', words: ['Tiro', 'Volo', 'Libero'], links: [{ type: 'frase', text: 'tiro al volo' }, { type: 'frase', text: 'volo libero' }], accept: [] };
    const cavolo = { ...chain, id: 'cavolo', words: ['Testa', 'Cavolo', 'Fiore'], links: [{ type: 'modo di dire', text: 'testa di cavolo' }, { type: 'parola composta', text: 'cavolfiore' }], accept: [] };
    const catena = { ...chain, id: 'catena', words: ['Reazione', 'Catena', 'Montaggio'], links: [{ type: 'frase', text: 'reazione a catena' }, { type: 'frase', text: 'catena di montaggio' }], accept: [] };
    const partita = { ...chain, id: 'partita', words: ['Iva', 'Partita', 'Calcio'], links: [{ type: 'frase', text: 'partita iva' }, { type: 'frase', text: 'partita di calcio' }], accept: [] };
    expect(buildCatena([{ name: 'base.json', data: [chain, volo, cavolo, catena, partita] }]).errors).toEqual([
      'base.json, volo: "volo" è contenuto in "cavolo": il test anti-cheat lo vedrebbe',
      'base.json, catena: "catena" è contenuto in "catena": il test anti-cheat lo vedrebbe',
      'base.json, partita: "partita" è contenuto in "partita": il test anti-cheat lo vedrebbe',
    ]);
  });

  describe('Curiosità', () => {
    const curiosita = { text: 'È al Louvre.', source: 'https://it.wikipedia.org/wiki/Louvre' };
    const curious = (count: number, change: (i: number) => object = () => ({})) =>
      Array.from({ length: count }, (_, i) => ({ ...question, id: `cur-${i}`, text: `Curiosa ${i}?`, curiosita, ...change(i) }));
    const build = (questions: object[]) => buildQuiz([...arte(many(15)), { name: 'curiosita.json', data: { category: 'Curiosità', questions } }]).errors;

    it('allow a curiosity of up to 140 characters', () => {
      const sized = (length: number) => ({ text: `${'a'.repeat(length - 1)}.`, source: curiosita.source });
      expect(checkQuestion({ ...question, curiosita: sized(140) })).toEqual([]);
      expect(checkQuestion({ ...question, curiosita: sized(141) })[0]).toMatch(/140 caratteri/);
    });

    it('accept questions with a curiosity, a fifth of them hard', () => {
      expect(build(curious(10, (i) => ({ difficulty: i < 2 ? 3 : 1 })))).toEqual([]);
    });

    it('want a curiosity for every question', () => {
      expect(build(curious(2, (i) => (i === 0 ? { curiosita: undefined } : {})))).toEqual([expect.stringContaining('cur-0: ogni domanda di Curiosità')]);
    });

    it('allow at most a fifth of hard questions', () => {
      expect(build(curious(10, (i) => ({ difficulty: i < 3 ? 3 : 1 })))).toEqual([expect.stringContaining('3 domande difficili su 10')]);
    });

    it('keep out graphic death, violence and illness, in any category', () => {
      expect(build(curious(2, (i) => (i === 0 ? { options: ['Un cadavere', 'B', 'C', 'D'] } : {})))).toEqual([expect.stringContaining('cur-0: la domanda non è adatta')]);
      const note = { text: 'Morì di una malattia rara.', source: curiosita.source };
      expect(buildQuiz(arte(many(15, (i) => (i === 0 ? { curiosita: note } : {})))).errors).toEqual([expect.stringContaining('arte-0: la curiosità non è adatta')]);
    });
  });

  describe('Wikidata facts', () => {
    const asked = { ...question, text: 'Qual è la capitale dell’Australia?', options: ['Canberra', 'Sydney', 'Melbourne', 'Perth'], source: 'https://it.wikipedia.org/wiki/Australia', fact: 'P36' };
    const key = factKey(asked.source, 'P36');
    const facts = (current: string[][], outdated: string[][] = []) => ({ [key]: { subject: 'Q408', current, outdated } });

    it('accept the only current value, under any of its names', () => {
      expect(key).toBe('Australia|P36');
      expect(checkFact(asked, facts([['Canberra']]))).toEqual([]);
      expect(checkFact({ ...asked, options: ['canberra', 'Sydney', 'Melbourne', 'Perth'] }, facts([['Canberra', 'Canberra City']]))).toEqual([]);
    });

    it('refuse a wrong answer, a wrong option that is also true, several values or a missing fact, but allow a past value', () => {
      expect(checkFact(asked, facts([['Sydney']]))[0]).toMatch(/la risposta è "Sydney"/);
      expect(checkFact(asked, facts([['Canberra']], [['Melbourne']]))).toEqual([]);
      expect(checkFact(asked, facts([['Canberra'], ['Sydney']]))[0]).toMatch(/2 valori/);
      expect(checkFact({ ...asked, correctIndex: 1 }, facts([['Sydney', 'Canberra']]))[0]).toMatch(/anche "Canberra"/);
      expect(checkFact(asked, {})[0]).toMatch(/npm run bank:fetch/);
    });

    it('stop the build when a fact does not match', () => {
      const files = arte([...many(15), { ...asked, id: 'arte-x' }]);
      expect(buildQuiz(files, [], facts([['Sydney']])).errors).toEqual([
        expect.stringContaining('arte-x: secondo Wikidata la risposta è "Sydney"'),
        expect.stringContaining('arte-x: per Wikidata anche "Sydney" è giusta'),
      ]);
    });
  });

  it.each([
    ['a file named after another category', arte(many(15), 'storia.json'), /arte\.json/],
    ['a file without a category', [{ name: 'arte.json', data: many(15) }], /"category"/],
    ['an empty entry', arte([...many(15), null]), /elemento 16: non è un oggetto/],
  ])('refuse %s, without stopping', (_name, files, message) => {
    const { items, errors } = buildQuiz(files);
    expect(errors.join()).toMatch(message);
    expect(items).toEqual([]);
  });
});
