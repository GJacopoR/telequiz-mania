import type { QuizState, RevealStep, Standing } from '@telequiz/shared';

const lastPick = new Map<string[], number>();

// Random, but never the same line twice in a row.
function pick(lines: string[]): string {
  let i = Math.floor(Math.random() * lines.length);
  if (i === lastPick.get(lines)) i = (i + 1) % lines.length;
  lastPick.set(lines, i);
  return lines[i];
}

const FIRST = ['Si comincia! Ecco la prima domanda.', 'Benvenuti in studio! Prima domanda.'];
const NEXT = ['Ecco la prossima domanda!', 'Si continua!', 'Andiamo avanti!', 'Pronti? Si riparte!', 'Occhio a questa!'];
const LAST = ['Attenzione, ultima domanda della partita!', 'Ci siamo, è l’ultima domanda!'];

const ALL_RIGHT = ['Nessun errore, complimenti!', 'En plein! Che spettacolo!'];
const SOME_RIGHT = ['Complimenti a chi l’ha presa!', 'Questa era insidiosa!', 'Non era facile!'];
const NONE_RIGHT = ['Ahi ahi, stavolta nessuno!', 'Era davvero difficile!', 'Ci rifacciamo alla prossima!'];

const ORDINALS = ['', 'In testa', 'Al secondo posto', 'Al terzo posto'];

function joinNames(group: Standing[]) {
  const names = group.map((s) => s.nickname);
  if (names.length > 3) return `${names.length} giocatori`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0];
}

function revealLine({ question, correctIndex, picks, results }: RevealStep) {
  const right = picks[correctIndex];
  const quips = right === 0 ? NONE_RIGHT : right === results.length ? ALL_RIGHT : SOME_RIGHT;
  return `La risposta giusta è: ${question.options[correctIndex]}. ${pick(quips)}`;
}

function leaderboardLine(standings: Standing[]) {
  const places = [1, 2, 3]
    .map((rank) => standings.filter((s) => s.rank === rank && s.score > 0))
    .filter((group) => group.length > 0)
    .map((group) => {
      const tie = group.length > 1 ? ', a pari merito,' : '';
      return `${ORDINALS[group[0].rank]}${tie} ${joinNames(group)} con ${group[0].score} punti.`;
    });
  return places.length > 0 ? places.join(' ') : 'Tutti ancora a zero: si può solo salire!';
}

function winnerLine(standings: Standing[]) {
  const winners = standings.filter((s) => s.rank === 1);
  if (winners.length === 0 || winners[0].score === 0) return 'Partita finita! Nessun punto, ma ci rifacciamo subito!';
  const { score } = winners[0];
  return winners.length === 1
    ? `Partita finita! Vince ${winners[0].nickname} con ${score} punti! Un bell’applauso!`
    : `Finale in parità! Vincono ${joinNames(winners)} con ${score} punti! Un bell’applauso!`;
}

export function presenterLine(quiz: QuizState): string {
  switch (quiz.step) {
    case 'question': {
      const intro = quiz.index === 0 ? FIRST : quiz.index === quiz.total - 1 ? LAST : NEXT;
      return `${pick(intro)} ${quiz.question.text}`;
    }
    case 'reveal':
      return revealLine(quiz);
    case 'leaderboard':
      return leaderboardLine(quiz.standings);
    case 'finished':
      return winnerLine(quiz.standings);
  }
}
