import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBanks } from '../bank/banks';
import { buildCatena, buildQuiz, checkChain, checkQuestion, toJson } from '../bank/rules';
import catena from '../src/bank/catena.json';
import quiz from '../src/bank/quiz.json';

const question = {
  id: 'arte-001', text: 'Chi ha dipinto la Gioconda?', options: ['Leonardo', 'Raffaello', 'Tiziano', 'Giotto'],
  correctIndex: 0, difficulty: 1, source: 'manuale', reviewed: true,
};
const chain = {
  id: 'cuore', words: ['Amico', 'Cuore', 'Leone'],
  links: [{ type: 'frase', text: 'amico del cuore' }, { type: 'modo di dire', text: 'cuor di leone' }],
  accept: ['cuor', 'cuori'], source: 'manuale', reviewed: true,
};

describe('runtime banks', () => {
  it.each([['quiz', quiz], ['catena', catena]])('%s is not empty', (_name, bank) => {
    expect(bank.length).toBeGreaterThan(0);
  });

  it.each(buildBanks())('$game is valid and up to date with server/content (npm run bank:build)', ({ path, items, errors }) => {
    expect(errors).toEqual([]);
    expect(readFileSync(path, 'utf8')).toBe(toJson(items));
  });

  it('leave out what is only for editors', () => {
    for (const item of [...quiz, ...catena]) for (const key of ['source', 'reviewed', 'asOf']) expect(item).not.toHaveProperty(key);
  });
});

describe('question rules', () => {
  it('accept a good question', () => {
    expect(checkQuestion(question)).toEqual([]);
    expect(checkQuestion({ ...question, source: 'wikidata:Q12418', asOf: '2026-12-17' })).toEqual([]);
  });

  it.each([
    ['no id', { id: undefined }, /id/],
    ['an id with spaces', { id: 'arte 1' }, /id/],
    ['an unknown source', { source: 'internet' }, /source/],
    ['no review flag', { reviewed: undefined }, /reviewed/],
    ['a misspelt field', { dificulty: 1 }, /sconosciuto "dificulty"/],
    ['no question mark', { text: 'Chi ha dipinto la Gioconda' }, /"\?"/],
    ['spaces around the text', { text: ' Chi ha dipinto la Gioconda?' }, /"\?"/],
    ['three options', { options: ['A', 'B', 'C'] }, /quattro/],
    ['an empty option', { options: ['A', 'B', 'C', ' '] }, /quattro/],
    ['repeated options', { options: ['Po', 'po', 'Adige', 'Arno'] }, /ripetute/],
    ['a wrong correctIndex', { correctIndex: 4 }, /correctIndex/],
    ['an unknown difficulty', { difficulty: 4 }, /difficulty/],
    ['Wikidata without a date', { source: 'wikidata:Q1' }, /asOf/],
    ['an impossible date', { asOf: '2026-02-30' }, /asOf/],
  ])('refuse a question with %s', (_name, change, message) => {
    const errors = checkQuestion({ ...question, ...change });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(message);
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

describe('bank rules', () => {
  const many = (count: number, change: (i: number) => object = () => ({})) =>
    Array.from({ length: count }, (_, i) => ({ ...question, id: `arte-${i}`, text: `Domanda ${i}?`, ...change(i) }));
  const arte = (questions: unknown, name = 'arte.json') => [{ name, data: { category: 'Arte', questions } }];

  it('publish only reviewed questions, with their category', () => {
    const { items, errors } = buildQuiz(arte(many(20, (i) => ({ reviewed: i < 15 }))));
    expect(errors).toEqual([]);
    expect(items).toHaveLength(15);
    expect(Object.keys(items[0]).sort()).toEqual(['category', 'correctIndex', 'difficulty', 'id', 'options', 'text']);
  });

  it('read generated questions from their own folder, with template and subject', () => {
    const generated = { ...question, id: 'wd-capitale-q142', text: 'Capitale della Francia?', source: 'wikidata:Q142', asOf: '2026-12-17' };
    const files = [...arte(many(15)), { name: 'wikidata/capitale.json', data: { category: 'Geografia', template: 'capitale', questions: [generated] } }];
    const { items, errors } = buildQuiz(files);
    expect(errors).toEqual([]);
    expect(items.at(-1)).toMatchObject({ id: 'wd-capitale-q142', category: 'Geografia', template: 'capitale', subject: 'Q142' });
    expect(items[0]).not.toHaveProperty('template');
  });

  it.each([
    ['a generated file named after another template', { name: 'wikidata/luogo.json', template: 'capitale' }, /wikidata\/capitale\.json/],
    ['a generated file without a template', { name: 'wikidata/capitale.json', template: undefined }, /"template"/],
    ['a template in a handwritten file', { name: 'arte.json', template: 'capitale', source: 'manuale' }, /solo per le domande generate/],
    ['a handwritten question among generated ones', { name: 'wikidata/capitale.json', template: 'capitale', source: 'manuale' }, /stanno in wikidata/],
    ['a generated question among handwritten ones', { name: 'arte.json', template: undefined }, /stanno in wikidata/],
  ])('refuse %s', (_name, file: { name: string; template?: string; source?: string }, message) => {
    const { name, template, source = 'wikidata:Q1' } = file;
    const item = { ...question, source, ...(source === 'manuale' ? {} : { asOf: '2026-12-17' }) };
    const { errors } = buildQuiz([{ name, data: { category: name === 'arte.json' ? 'Arte' : 'Geografia', template, questions: [item] } }]);
    expect(errors.join()).toMatch(message);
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
