import {
  FILO_LENGTH_AT_CLUE,
  FILO_LETTER_AT_CLUE,
  GAMES,
  type CatenaState,
  type ClueStep,
  type FiloState,
  type GameState,
  type QuizState,
  type RevealStep,
  type Scoreboard,
  type Standing,
  type TeamStanding,
  type TournamentState,
} from '@telequiz/shared';
import { bestOf, teamOf } from './teams';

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

const points = (score: number) => (score === 1 ? '1 punto' : `${score} punti`);

function joinNames(group: Standing[]) {
  const names = group.map((s) => s.nickname);
  if (names.length > 3) return `${names.length} giocatori`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0];
}

function revealLine({ question, correctIndex, picks, results, curiosita }: RevealStep) {
  if (curiosita) return `${question.options[correctIndex]}! ${curiosita}`;
  const right = picks[correctIndex];
  const quips = right === 0 ? NONE_RIGHT : right === results.length ? ALL_RIGHT : SOME_RIGHT;
  return `La risposta giusta è: ${question.options[correctIndex]}. ${pick(quips)}`;
}

function teamLeaderboardLine([first, second]: TeamStanding[]) {
  if (first.score === 0) return 'Squadre ancora a zero: si può solo salire!';
  if (second.rank === 1) return `Squadre in perfetta parità, con ${first.score} punti!`;
  return `In testa la ${teamOf(first.teamId).name} con ${first.score} punti, contro i ${second.score} della ${teamOf(second.teamId).name}.`;
}

function teamWinnerLine([first, second]: TeamStanding[], standings: Standing[]) {
  if (first.score === 0) return 'Partita finita! Nessun punto, ma ci rifacciamo subito!';
  const outcome =
    second.rank === 1
      ? `Finale in parità, con ${first.score} punti a testa!`
      : `Partita finita! Vince la ${teamOf(first.teamId).name}, ${first.score} punti a ${second.score}!`;
  const best = bestOf(standings);
  const mvp = best.length > 0 ? ` MVP della partita: ${joinNames(best)} con ${best[0].score} punti.` : '';
  return `${outcome}${mvp} Un bell’applauso!`;
}

function leaderboardLine({ standings, teams }: Scoreboard) {
  if (teams) return teamLeaderboardLine(teams);
  const places = [1, 2, 3]
    .map((rank) => standings.filter((s) => s.rank === rank && s.score > 0))
    .filter((group) => group.length > 0)
    .map((group) => {
      const tie = group.length > 1 ? ', a pari merito,' : '';
      return `${ORDINALS[group[0].rank]}${tie} ${joinNames(group)} con ${points(group[0].score)}.`;
    });
  return places.length > 0 ? places.join(' ') : 'Tutti ancora a zero: si può solo salire!';
}

function winnerLine({ standings, teams }: Scoreboard) {
  if (teams) return teamWinnerLine(teams, standings);
  const winners = standings.filter((s) => s.rank === 1);
  if (winners.length === 0 || winners[0].score === 0) return 'Partita finita! Nessun punto, ma ci rifacciamo subito!';
  const { score } = winners[0];
  return winners.length === 1
    ? `Partita finita! Vince ${winners[0].nickname} con ${score} punti! Un bell’applauso!`
    : `Finale in parità! Vincono ${joinNames(winners)} con ${score} punti! Un bell’applauso!`;
}

const FIRST_WORD = ['Si comincia! Ecco la prima catena.', 'Benvenuti in studio! Prima catena.'];
const NEXT_WORD = ['Nuova catena!', 'Andiamo avanti!', 'Prossimo anello!', 'E adesso?'];
const LAST_WORD = ['Attenzione, ultima catena!', 'Ci siamo, è l’ultima catena!'];
const HINT = ['Un aiuto per tutti!', 'Ecco una lettera in regalo!', 'Forza, un’altra lettera!'];

const FIRST_THREAD = ['Si comincia! Primo filo.', 'Benvenuti in studio! Ecco il primo filo.'];
const NEXT_THREAD = ['Nuovo filo!', 'Andiamo avanti!', 'Un altro filo da tirare!', 'E adesso?'];
const LAST_THREAD = ['Attenzione, ultimo filo!', 'Ci siamo, è l’ultimo filo!'];
const CLUE_HINT = ['Ecco un indizio in più!', 'Un aiutino: nuovo indizio!'];

function quizLine(quiz: QuizState): string {
  switch (quiz.step) {
    case 'question': {
      const intro = quiz.index === 0 ? FIRST : quiz.index === quiz.total - 1 ? LAST : NEXT;
      return `${pick(intro)} ${quiz.question.text}`;
    }
    case 'reveal':
      return revealLine(quiz);
    case 'leaderboard':
      return leaderboardLine(quiz);
    case 'finished':
      return winnerLine(quiz);
  }
}

function catenaLine(game: CatenaState): string {
  switch (game.step) {
    case 'word': {
      const intro = game.index === 0 ? FIRST_WORD : game.index === game.total - 1 ? LAST_WORD : NEXT_WORD;
      return `${pick(intro)} Che parola unisce ${game.before} e ${game.after}? Inizia per ${game.prefix[0]}.`;
    }
    case 'reveal': {
      // Short, because in a team match the next word comes sooner.
      if (game.teams) {
        const winner = game.teams.find((t) => t.gained > 0);
        return winner ? `${game.words[1]}! Punto alla ${teamOf(winner.teamId).name}!` : `Nessuno! Era ${game.words[1]}.`;
      }
      const solved = game.results.filter((r) => r.points > 0).length;
      const reaction = solved === 0 ? 'Nessuno! ' : solved === game.results.length ? 'Perfetto! ' : '';
      return `${reaction}Era ${game.words[1]}: ${game.links[0].text}, e poi ${game.links[1].text}.`;
    }
    case 'leaderboard':
      return leaderboardLine(game);
    case 'finished':
      return winnerLine(game);
  }
}

function filoLine(game: FiloState): string {
  switch (game.step) {
    case 'clue': {
      const intro = game.index === 0 ? FIRST_THREAD : game.index === game.total - 1 ? LAST_THREAD : NEXT_THREAD;
      return `${pick(intro)} Il primo indizio è: ${game.clues[0]}.`;
    }
    case 'reveal': {
      // The five phrases stay on screen: reading them would take longer than the reveal.
      if (game.teams) {
        const winner = game.teams.find((t) => t.gained > 0);
        return winner ? `${game.word}! Punto alla ${teamOf(winner.teamId).name}!` : `Nessuno! Era ${game.word}.`;
      }
      const solved = game.results.filter((r) => r.points > 0).length;
      if (solved === 0) return `Nessuno! Era ${game.word}.`;
      return `${solved === game.results.length ? 'Perfetto! ' : ''}Era ${game.word}! Indovinata da ${solved}.`;
    }
    case 'leaderboard':
      return leaderboardLine(game);
    case 'finished':
      return winnerLine(game);
  }
}

// Each new clue after the first, with the length and the first letter when they come.
export function clueLine(game: ClueStep, isHint = false) {
  const shown = game.clues.length;
  const parts = [isHint && pick(CLUE_HINT), `${game.clues[shown - 1]}.`];
  if (shown === FILO_LENGTH_AT_CLUE && game.length) parts.push(`Sono ${game.length} lettere.`);
  if (shown === FILO_LETTER_AT_CLUE && game.letter) parts.push(`Inizia per ${game.letter}.`);
  return parts.filter(Boolean).join(' ');
}

export const hintLine = () => pick(HINT);

export function presenterLine(game: GameState, tournament: TournamentState | null = null) {
  const line = game.kind === 'quiz' ? quizLine(game) : game.kind === 'catena' ? catenaLine(game) : filoLine(game);
  const isOpening = game.index === 0 && (game.step === 'question' || game.step === 'word' || game.step === 'clue');
  return tournament && isOpening ? `Gioco ${tournament.played + 1} di ${tournament.lineup.length}. ${line}` : line;
}

function tournamentLeaders({ standings, teams }: Scoreboard) {
  if (!teams) return leaderboardLine({ standings, teams });
  const [first, second] = teams;
  if (first.score === 0) return 'Squadre ancora a zero!';
  if (second.rank === 1) return 'Squadre in perfetta parità!';
  if (second.score === first.score) return `Punti pari, ma per un soffio è avanti la ${teamOf(first.teamId).name}!`;
  return `In testa la ${teamOf(first.teamId).name}, ${first.score} a ${second.score}!`;
}

function tournamentWinner({ standings, teams }: Scoreboard) {
  const winners = (teams ?? standings).filter((s) => s.rank === 1 && s.score > 0);
  if (winners.length === 0) return 'Il torneo è finito! Nessun punto, ma ci rifacciamo subito!';
  if (!teams) {
    const names = joinNames(standings.filter((s) => s.rank === 1));
    return `Il torneo è finito! ${winners.length > 1 ? 'Vincono' : 'Vince'} ${names} con ${points(winners[0].score)}! Un grande applauso!`;
  }
  const best = bestOf(standings);
  const mvp = best.length > 0 ? ` MVP del torneo: ${joinNames(best)}.` : '';
  const result = winners.length > 1 ? 'Finisce in parità!' : `Vince la ${teamOf(teams[0].teamId).name}!`;
  return `Il torneo è finito! ${result}${mvp} Un grande applauso!`;
}

export function tournamentLine(tournament: TournamentState) {
  const { lineup, played } = tournament;
  if (played === lineup.length) return tournamentWinner(tournament);
  const { title } = GAMES.find((g) => g.id === lineup[played].gameId)!;
  if (played === 0) return `Benvenuti al torneo! Si parte con ${title}.`;
  return `Classifica del torneo. ${tournamentLeaders(tournament)} Prossimo gioco: ${title}.`;
}
