import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CURIOSITY } from '@telequiz/shared';
import quiz from '../src/bank/quiz.json';
import { drawFresh, pickVaried, themeCap } from '../src/draw';
import { History } from '../src/history';
import { Room } from '../src/room';
import { chainAt, quizAt, threadAt } from './helpers';

let dir: string;
let path: string;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  dir = mkdtempSync(join(tmpdir(), 'telequiz-'));
  path = join(dir, 'data', 'history.json');
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const write = (content: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
};

describe('history file', () => {
  it('starts empty without complaining, and remembers after a restart', () => {
    const history = new History(path);
    expect(history.of('quiz')).toEqual([]);
    history.mark('quiz', 'a');
    history.mark('quiz', 'b');
    history.mark('catena', 'luna');
    history.mark('quiz', 'a');
    expect(new History(path).of('quiz')).toEqual(['b', 'a']);
    expect(new History(path).of('catena')).toEqual(['luna']);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['half a file', '{"quiz":["a"'], ['nothing', ''], ['null', 'null'], ['a list', '[]'],
    ['a missing game', '{"quiz":["a"]}'], ['ids that are not text', '{"quiz":[1],"catena":[]}'],
  ])('starts again from zero with %s, and can save over it', (_name, content) => {
    write(content);
    const history = new History(path);
    expect(history.of('quiz')).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
    history.mark('quiz', 'b');
    expect(new History(path).of('quiz')).toEqual(['b']);
  });

  it('goes on in memory when the disk refuses to write, and warns once', () => {
    chmodSync(dir, 0o500);
    const history = new History(path);
    history.mark('quiz', 'a');
    history.mark('quiz', 'b');
    expect(history.of('quiz')).toEqual(['a', 'b']);
    expect(warn).toHaveBeenCalledOnce();
    chmodSync(dir, 0o700);
  });
});

describe('drawing', () => {
  const bank = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }));
  const draw = (count: number, played: string[]) => drawFresh(bank, count, played).map(({ id }) => id).sort();

  it('takes new items first, then those played longest ago', () => {
    for (let i = 0; i < 30; i++) {
      expect(draw(2, ['a', 'b', 'c', 'd'])).toEqual(['e', 'f']);
      expect(draw(4, ['d', 'c', 'a', 'b'])).toEqual(['c', 'd', 'e', 'f']);
      expect(draw(3, ['f', 'e', 'd', 'c', 'b', 'a'])).toEqual(['d', 'e', 'f']);
    }
  });

  it('ignores played items that are no longer in the bank', () => {
    expect(draw(6, ['gone', 'a'])).toHaveLength(6);
  });

  it('mixes categories and difficulties', () => {
    const large = Array.from({ length: 300 }, (_, i) => ({
      id: `${i}`, category: i < 270 ? 'Storia' : ['Arte', 'Cinema', 'Musica', 'Sport'][i % 4], difficulty: 1 + (Math.floor(i / 4) % 3),
    }));
    for (let i = 0; i < 20; i++) {
      const picked = drawFresh(large, 10, [], pickVaried);
      expect(new Set(picked.map((q) => q.id)).size).toBe(10);
      for (const category of ['Storia', 'Arte', 'Cinema', 'Musica', 'Sport']) {
        expect(picked.filter((q) => q.category === category)).toHaveLength(2);
      }
      expect([1, 2, 3].map((d) => picked.filter((q) => q.difficulty === d).length)).toEqual([4, 4, 2]);
    }
  });

  it('keeps each theme within its cap, and each subject once', () => {
    const generated = Array.from({ length: 60 }, (_, i) => ({
      id: `${i}`, category: 'Geografia', difficulty: 1 + (i % 3), theme: ['capitale', 'luogo', 'continente'][i % 3], subject: `Q${i % 20}`,
    }));
    for (const count of [5, 10, 15]) {
      const picked = pickVaried(generated, count);
      expect(picked).toHaveLength(count);
      const cap = themeCap(count);
      const perTheme = ['capitale', 'luogo', 'continente'].map((t) => picked.filter((q) => q.theme === t).length);
      const room = count - 3 * cap;
      if (room <= 0) expect(Math.max(...perTheme)).toBeLessThanOrEqual(cap);
      expect(new Set(picked.map((q) => q.subject)).size).toBe(count);
    }
    expect([themeCap(5), themeCap(10), themeCap(15)]).toEqual([1, 2, 2]);
  });

  it('never puts two questions of one theme in a match of five, while others are left', () => {
    const bank = [
      ...Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, category: 'Geografia', difficulty: 1, theme: 'capitale', subject: `Q${i}` })),
      ...['Arte', 'Cinema', 'Musica', 'Sport'].map((category) => ({ id: category, category, difficulty: 2, theme: undefined as string | undefined })),
    ];
    for (let i = 0; i < 20; i++) expect(drawFresh(bank, 5, [], pickVaried).filter((q) => q.theme).length).toBe(1);
  });

  it('still fills a match from a single category', () => {
    const same = Array.from({ length: 8 }, (_, i) => ({ id: `${i}`, category: 'Arte', difficulty: 1 }));
    expect(pickVaried(same, 5)).toHaveLength(5);
  });
});

describe('in a room', () => {
  const openRoom = () => {
    const room = new Room(() => {}, null, new History(path));
    room.join(room.code, 'Anna', 'Anna');
    room.setMatchLength(5);
    return room;
  };
  const idOf = (room: Room) => quiz.find((q) => q.text === quizAt(room.toState(), 'question').question.text)!.id;

  it('never repeats a question across restarts while new ones are left', () => {
    const asked: string[] = [];
    for (let match = 0; match < 20; match++) {
      const room = openRoom();
      room.startGame();
      for (let i = 0; i < 5; i++) {
        asked.push(idOf(room));
        room.skipTimer();
        room.next();
      }
    }
    expect(new Set(asked).size).toBe(100);
  });

  it('asks two Curiosità and three questions of different categories in a match of five', () => {
    for (let match = 0; match < 20; match++) {
      rmSync(path, { force: true });
      const room = openRoom();
      room.startGame();
      const categories: string[] = [];
      for (let i = 0; i < 5; i++) {
        categories.push(quizAt(room.toState(), 'question').question.category);
        room.skipTimer();
        room.next();
      }
      const others = categories.filter((category) => category !== CURIOSITY);
      expect(others).toHaveLength(3);
      expect(new Set(others).size).toBe(3);
    }
  });

  it('marks only the questions that were on screen', () => {
    const room = openRoom();
    room.startGame();
    expect(new History(path).of('quiz')).toEqual([idOf(room)]);
    room.skipTimer();
    room.next();
    expect(new History(path).of('quiz')).toHaveLength(2);
    room.backToLobby();
    expect(JSON.parse(readFileSync(path, 'utf8')).quiz).toHaveLength(2);
  });

  it('keeps the chains apart from the questions', () => {
    const room = openRoom();
    room.selectGame('catena');
    room.startGame();
    expect(new History(path).of('catena')).toEqual([chainAt(room.toState()).id]);
    expect(new History(path).of('quiz')).toEqual([]);
  });

  it('keeps the threads of Il Filo Comune apart too, and reads files written before it', () => {
    write(JSON.stringify({ quiz: ['a'], catena: ['b'] }));
    const room = openRoom();
    room.selectGame('filo');
    room.startGame();
    expect(new History(path).of('filo')).toEqual([threadAt(room.toState()).id]);
    expect(new History(path).of('quiz')).toEqual(['a']);
    expect(warn).not.toHaveBeenCalled();
  });
});
