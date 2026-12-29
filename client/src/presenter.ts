import {
  AUTO_LEADERBOARD_MS,
  AUTO_PODIUM_MS,
  AUTO_STANDINGS_MS,
  FILO_LENGTH_AT_CLUE,
  FILO_LETTER_AT_CLUE,
  GAMES,
  JOKE_EXTRA_MS,
  QUIZ_REVEAL_MS,
  TEAMS,
  type CatenaState,
  type ClueStep,
  type FiloState,
  type GameMode,
  type GameState,
  type Intro,
  type LettereState,
  type PhraseRevealStep,
  type PlayableGameId,
  type QuizState,
  type RevealStep,
  type Scoreboard,
  type Standing,
  type TeamStanding,
  type ThreadRevealStep,
  type TournamentState,
  type WordRevealStep,
} from '@telequiz/shared';
import { points } from './points';
import { raceTeam, raceWinner } from './race';
import { bestOf, teamOf } from './teams';

const lastPick = new Map<string[], number>();

// Random, but never the same line twice in a row.
function pick(lines: string[]): string {
  let i = Math.floor(Math.random() * lines.length);
  if (i === lastPick.get(lines)) i = (i + 1) % lines.length;
  lastPick.set(lines, i);
  return lines[i];
}

const FIRST = [
  'Si comincia! Ecco la prima domanda.',
  'Benvenuti in studio! Prima domanda.',
  'Divano comodo? Ecco la prima domanda.',
  'Telefono alla mano: prima domanda!',
];
const NEXT = [
  'Ecco la prossima domanda!',
  'Si continua!',
  'Andiamo avanti!',
  'Pronti? Si riparte!',
  'Occhio a questa!',
  'Sotto con la prossima!',
  'Ne arriva un’altra!',
  'Orecchie aperte!',
  'Dita sul telefono!',
  'Questa mi piace!',
];
const LAST = [
  'Attenzione, ultima domanda della partita!',
  'Ci siamo, è l’ultima domanda!',
  'Gran finale: ecco l’ultima domanda!',
  'Ultima domanda: diamo il massimo!',
];

// Jokes: each one at most once per match, and only if the whole line fits before the next screen.
const ALL_RIGHT = [
  'Nessun errore, complimenti!',
  'En plein! Che spettacolo!',
  'Tutti giusti! Che cervelloni!',
  'Risposta perfetta per tutti!',
  'Forma smagliante!',
  'Promozione sul campo!',
  'Da dieci e lode!',
  'Qui ci vuole un applauso!',
];
const SOME_RIGHT = [
  'Complimenti a chi l’ha presa!',
  'Questa era insidiosa!',
  'Non era facile!',
  'Bel colpo per chi l’ha indovinata!',
  'Domanda furbetta, eh?',
  'Che intuito, complimenti!',
  'Qui c’è del talento!',
  'Questa era da esperti!',
  'Inchino a chi la sapeva!',
  'Memoria di ferro!',
];
const NONE_RIGHT = [
  'Ahi ahi, stavolta nessuno!',
  'Era davvero difficile!',
  'Ci rifacciamo alla prossima!',
  'Difficile anche per me, e ho le risposte!',
  'Domanda tosta: la teniamo per i campioni!',
  'Capita anche ai campioni!',
  'Si impara giocando!',
  'Da oggi la sappiamo!',
  'Roba da professori!',
  'Questa era tremenda!',
];
// They say nothing about how far apart the players are.
const RACE = [
  'Chi insegue non molli: c’è ancora tempo!',
  'Occhio, lassù: dietro si stanno scaldando!',
  'Qui non si annoia nessuno!',
  'È ancora tutto da giocare!',
  'Attenzione, può succedere di tutto!',
  'Che ritmo, mi gira la testa!',
  'Si sente il rumore dei cervelli in moto!',
  'Bella gara, avanti così!',
];
const TEAM_RACE = [
  'Che sfida tra Fucsia e Turchese!',
  'Squadre, fate gruppo: si vince insieme!',
  'Squadre, un bel grido di battaglia!',
  'Datevi il cinque, squadre: ve lo meritate!',
];
const ABOUT_TELIO = [
  'Io intanto mi sistemo la cravatta.',
  'Che emozione, mi tremano le sopracciglia!',
  'Faccio il tifo per tutti, giuro!',
  'Un sorso d’acqua e si riparte!',
  'Se giocassi anch’io, sarei ultimo!',
  'Io mi segno tutto, non si sa mai.',
  'Mi sono emozionato: chi ha un fazzoletto?',
  'Quasi quasi faccio la ola da solo!',
  'Qualcuno mi tiene da parte una fetta di torta?',
  'Che bella compagnia, resto volentieri!',
];
const PODIUM = [
  'Che partita! Sono senza parole… quasi.',
  'Applausi anche a chi tifava dal divano!',
  'Grazie, siete un pubblico fantastico!',
  'Il vero premio è aver giocato insieme!',
  'E adesso la foto ricordo: un bel sorriso!',
  'Che bella sfida, la racconterò ai nipoti!',
  'Io non mi muovo: ci vediamo alla prossima!',
  'Ora, chi porta i pasticcini?',
];
const BETWEEN_GAMES = [
  'Il torneo si scalda!',
  'Gioco nuovo, tutto può cambiare!',
  'Chi è indietro può ancora rimontare!',
  'Dita sgranchite? Si ricomincia!',
  'Un bel respiro, e si continua!',
  'Il bello deve ancora venire!',
];
export const JOKES = [ALL_RIGHT, SOME_RIGHT, NONE_RIGHT, RACE, TEAM_RACE, ABOUT_TELIO, PODIUM, BETWEEN_GAMES].flat();

// Each step is read after its sound.
export const SPEECH_DELAY = { question: 650, word: 650, clue: 650, call: 650, board: 650, reveal: 750, leaderboard: 250, finished: 2300 };
export const STANDINGS_DELAY = 900;
// Telio's voice reads about this many characters a second.
const CHARS_PER_SECOND = 14;
const MARGIN_MS = 1_000;

export const fitsScreen = (line: string, delayMs: number, screenMs: number) =>
  delayMs + (line.length / CHARS_PER_SECOND) * 1000 <= screenMs - MARGIN_MS;

const usedJokes = new Set<string>();
// The jokes between the games of a tournament, which spans several matches.
const usedTournamentJokes = new Set<string>();

let extendScreen: () => void = () => {};
// Called when a joke makes an automatic screen longer.
export const onExtendScreen = (extend: () => void) => (extendScreen = extend);

// A screen without game timers has JOKE_EXTRA_MS more for a joke. In automatic mode Telio asks for it, otherwise the host moves on when they like.
// `isAuto` is null when the game itself times the screen.
function withJoke(used: Set<string>, jokes: string[], [delayMs, screenMs]: [number, number], before: string, after = '', isAuto: boolean | null = null) {
  const join = (joke: string) => [before, joke, after].filter(Boolean).join(' ');
  const budget = screenMs + (isAuto === null ? 0 : JOKE_EXTRA_MS);
  const fitting = jokes.filter((joke) => !used.has(joke) && fitsScreen(join(joke), delayMs, budget));
  if (fitting.length === 0) return join('');
  const joke = fitting[Math.floor(Math.random() * fitting.length)];
  used.add(joke);
  if (isAuto) extendScreen();
  return join(joke);
}

const ORDINALS = ['', 'In testa', 'Al secondo posto', 'Al terzo posto'];

function joinNames(group: Standing[]) {
  const names = group.map((s) => s.nickname);
  if (names.length > 3) return `${names.length} giocatori`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0];
}

// Who was first, or their team. Null when nobody was.
function raceAward(game: RevealStep | WordRevealStep | ThreadRevealStep | PhraseRevealStep) {
  const team = raceTeam(game);
  if (team) return `Punto alla ${teamOf(team.teamId).name}!`;
  const winner = raceWinner(game);
  return winner ? `La prende ${winner.nickname}!` : null;
}

const raceLine = (game: WordRevealStep | ThreadRevealStep | PhraseRevealStep, word: string) => {
  const award = raceAward(game);
  return award ? `${word}! ${award}` : `Nessuno! Era ${word}.`;
};

function revealLine(quiz: RevealStep) {
  const { question, correctIndex, picks, results, curiosita, isRace } = quiz;
  if (curiosita) return `${question.options[correctIndex]}! ${curiosita}`;
  const right = picks[correctIndex];
  const quips = right === 0 ? NONE_RIGHT : right === results.length ? ALL_RIGHT : SOME_RIGHT;
  const award = isRace && raceAward(quiz);
  const answer = award ? `${question.options[correctIndex]}! ${award}` : `La risposta giusta è: ${question.options[correctIndex]}.`;
  return withJoke(usedJokes, quips, [SPEECH_DELAY.reveal, QUIZ_REVEAL_MS], answer);
}

function raceJokes({ standings, teams }: Scoreboard) {
  if (teams) return [...TEAM_RACE, ...ABOUT_TELIO];
  return standings.filter((s) => s.score > 0).length > 1 ? [...RACE, ...ABOUT_TELIO] : ABOUT_TELIO;
}

const NOBODY_AHEAD = 'La classifica è ancora tutta da scrivere!';

function teamLeaderboardLine([first, second]: TeamStanding[]) {
  if (first.score === 0) return NOBODY_AHEAD;
  if (second.rank === 1) return 'Squadre in perfetta parità!';
  return `In testa la ${teamOf(first.teamId).name}. Al secondo posto la ${teamOf(second.teamId).name}.`;
}

function teamWinnerLine([first, second]: TeamStanding[], standings: Standing[]) {
  if (first.score === 0) return 'Partita finita! Nessun punto, ma ci rifacciamo subito!';
  const outcome =
    second.rank === 1
      ? `Finale in parità, con ${points(first.score)} a testa!`
      : `Partita finita! Vince la ${teamOf(first.teamId).name}, ${points(first.score)} a ${second.score}!`;
  const best = bestOf(standings);
  const mvp = best.length > 0 ? ` MVP della partita: ${joinNames(best)} con ${points(best[0].score)}.` : '';
  return `${outcome}${mvp} Un bell’applauso!`;
}

// During a match or a tournament Telio says only places and names. The points stay on the screen, until the podium.
function leaderboardLine({ standings, teams }: Scoreboard) {
  if (teams) return teamLeaderboardLine(teams);
  const places = [1, 2, 3]
    .map((rank) => standings.filter((s) => s.rank === rank && s.score > 0))
    .filter((group) => group.length > 0)
    .map((group) => {
      const tie = group.length > 1 ? ', a pari merito,' : '';
      return `${ORDINALS[group[0].rank]}${tie} ${joinNames(group)}.`;
    });
  return places.length > 0 ? places.join(' ') : NOBODY_AHEAD;
}

function winnerLine({ standings, teams }: Scoreboard) {
  if (teams) return teamWinnerLine(teams, standings);
  const winners = standings.filter((s) => s.rank === 1);
  if (winners.length === 0 || winners[0].score === 0) return 'Partita finita! Nessun punto, ma ci rifacciamo subito!';
  const { score } = winners[0];
  return winners.length === 1
    ? `Partita finita! Vince ${winners[0].nickname} con ${points(score)}! Un bell’applauso!`
    : `Finale in parità! Vincono ${joinNames(winners)} con ${points(score)}! Un bell’applauso!`;
}

const FIRST_WORD = [
  'Si comincia! Ecco la prima catena.',
  'Benvenuti in studio! Prima catena.',
  'Telefono pronto? Prima catena!',
  'Si parte con la prima catena!',
];
const NEXT_WORD = [
  'Nuova catena!',
  'Andiamo avanti!',
  'Prossimo anello!',
  'E adesso?',
  'Eccone un’altra!',
  'Avanti con la prossima!',
  'Colleghiamo le parole!',
  'Vediamo questa!',
];
const LAST_WORD = [
  'Attenzione, ultima catena!',
  'Ci siamo, è l’ultima catena!',
  'Gran finale con l’ultima catena!',
  'Ultima catena: diamo il massimo!',
];
const HINT = [
  'Un aiuto per tutti!',
  'Ecco una lettera in regalo!',
  'Forza, un’altra lettera!',
  'Arriva un aiutino!',
  'Ehi, occhio allo schermo!',
  'Questa lettera la offro io!',
];

const FIRST_THREAD = [
  'Si comincia! Primo filo.',
  'Benvenuti in studio! Ecco il primo filo.',
  'Divano comodo? Ecco il primo filo.',
  'Si parte con il primo filo!',
];
const NEXT_THREAD = [
  'Nuovo filo!',
  'Andiamo avanti!',
  'Un altro filo da tirare!',
  'E adesso?',
  'Riprendiamo il filo!',
  'Avanti col prossimo!',
  'Occhi aperti!',
  'Vediamo questo!',
];
const LAST_THREAD = [
  'Attenzione, ultimo filo!',
  'Ci siamo, è l’ultimo filo!',
  'Gran finale con l’ultimo filo!',
  'Ultimo filo: diamo il massimo!',
];
const CLUE_HINT = ['Ecco un indizio in più!', 'Un aiutino: nuovo indizio!', 'Arriva un altro indizio!', 'Un indizio in regalo!'];

const FIRST_PHRASE = [
  'Si comincia! Prima frase.',
  'Benvenuti in studio! Ecco la prima frase.',
  'Telefono pronto? Prima frase!',
  'Si parte con la prima frase!',
];
const NEXT_PHRASE = [
  'Nuova frase!',
  'Andiamo avanti!',
  'Tabellone pulito!',
  'E adesso?',
  'Eccone un’altra!',
  'Avanti con la prossima!',
  'Occhi al tabellone!',
  'Vediamo questa!',
];
const LAST_PHRASE = [
  'Attenzione, ultima frase!',
  'Ci siamo, è l’ultima frase!',
  'Gran finale con l’ultima frase!',
  'Ultima frase: diamo il massimo!',
];
const STOPPED = ['Fermi tutti!', 'Tabellone fermo!', 'Alt!', 'Silenzio in studio!'];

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
      // Short, because in a race between teams the next word comes sooner.
      if (game.isRace) return raceLine(game, game.words[1]);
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
      if (game.isRace) return raceLine(game, game.word);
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

function lettereLine(game: LettereState): string {
  switch (game.step) {
    case 'call':
    case 'board': {
      const intro = game.index === 0 ? FIRST_PHRASE : game.index === game.total - 1 ? LAST_PHRASE : NEXT_PHRASE;
      const what = `${pick(intro)} ${game.category}, ${game.board.match(/[_\p{L}]/gu)!.length} lettere.`;
      return game.step === 'call' ? `${what} Chiamate una consonante!` : what;
    }
    case 'reveal': {
      if (game.isRace) return raceLine(game, game.phrase);
      const solved = game.results.filter((r) => r.isSolved).length;
      if (solved === 0) return `Nessuno! Era: ${game.phrase}.`;
      return `${solved === game.results.length ? 'Perfetto! ' : ''}Era: ${game.phrase}! Indovinata da ${solved}.`;
    }
    case 'leaderboard':
      return leaderboardLine(game);
    case 'finished':
      return winnerLine(game);
  }
}

export const stopLine = (nickname: string) => `${pick(STOPPED)} Risponde ${nickname}.`;

// Each new clue after the first, with the length and the first letter when they come.
export function clueLine(game: ClueStep, isHint = false) {
  const shown = game.clues.length;
  const parts = [isHint && pick(CLUE_HINT), `${game.clues[shown - 1]}.`];
  if (shown === FILO_LENGTH_AT_CLUE && game.length) parts.push(`Sono ${game.length} lettere.`);
  if (shown === FILO_LETTER_AT_CLUE && game.letter) parts.push(`Inizia per ${game.letter}.`);
  return parts.filter(Boolean).join(' ');
}

export const hintLine = () => pick(HINT);

let hasJustExplained = false;
// Telio has just said the game's number with its rules.
export const markRulesSpoken = () => (hasJustExplained = true);

export function presenterLine(game: GameState, tournament: TournamentState | null = null, isAuto = false) {
  if (game.step === 'leaderboard') {
    return withJoke(usedJokes, raceJokes(game), [SPEECH_DELAY.leaderboard, AUTO_LEADERBOARD_MS], leaderboardLine(game), '', isAuto);
  }
  if (game.step === 'finished') return withJoke(usedJokes, PODIUM, [SPEECH_DELAY.finished, AUTO_PODIUM_MS], winnerLine(game), '', isAuto);
  const isOpening = game.index === 0 && (game.step === 'question' || game.step === 'word' || game.step === 'clue' || game.step === 'call');
  if (isOpening) usedJokes.clear();
  const line = game.kind === 'quiz' ? quizLine(game) : game.kind === 'catena' ? catenaLine(game) : game.kind === 'filo' ? filoLine(game) : lettereLine(game);
  const hasNumber = tournament && isOpening && !hasJustExplained;
  if (isOpening) hasJustExplained = false;
  return hasNumber ? `Gioco ${tournament.played + 1} di ${tournament.lineup.length}. ${line}` : line;
}

const OPENING = 'Ciao a tutti, benvenuti a Telequiz Mania! Sono Telio, il vostro presentatore.';
// The opening of every match after the first.
const WELCOME_BACK = [
  'Rieccoci! Sono sempre Telio, e non mi sono mosso di qui.',
  'Bentornati! Vi siete sgranchiti? Io ho fatto due flessioni. Forse una.',
  'Si riparte! Mi ero seduto un attimo, ma per voi mi rialzo volentieri.',
  'Ancora voi? Che bello, speravo proprio in un’altra sfida!',
  'Di nuovo in scena! Giacca a posto, sorriso a posto: sono pronto.',
  'Silenzio in sala! Anzi no, fate pure rumore: si ricomincia!',
  'Bentornati! Ho riordinato le schede e nascosto le soluzioni.',
  'Un’altra sfida? Io ci sto: il microfono è ancora caldo!',
  'Eccomi! Ho bevuto un tè, ho provato l’inchino e sono tutto vostro.',
  'Bentrovati! La poltrona è ancora calda, ma io presento in piedi.',
];
const HOW_TO_PLAY: Record<PlayableGameId, string> = {
  quiz: 'si gioca al Quiz a risposta multipla: quattro risposte per ogni domanda, si sceglie sul telefono. Giusto e veloce vale di più.',
  catena:
    'si gioca alla Catena di Parole: trovate la parola che unisce le due sullo schermo. Ogni errore costa punti, ma regala una lettera.',
  filo: 'si gioca al Filo Comune: cinque indizi, uno alla volta, e una sola parola che li lega tutti. Meno indizi vi servono, più punti fate.',
  lettere:
    'si gioca a Lettera dopo lettera: chiamate una consonante, poi la frase si scopre da sola. Prima la indovinate, più punti fate.',
};
const RULES: Record<PlayableGameId, string> = {
  quiz: 'Quattro risposte per ogni domanda: giusto e veloce vale di più.',
  catena: 'Trovate la parola che unisce le due sullo schermo: ogni errore costa punti, ma regala una lettera.',
  filo: 'Cinque indizi, una sola parola che li lega: meno indizi vi servono, più punti fate.',
  lettere: 'Chiamate una consonante, poi la frase si scopre una lettera alla volta: prima indovinate, più punti fate.',
};
const UNTIMED_HOW_TO_PLAY =
  'si gioca al Quiz a risposta multipla, senza tempo: quattro risposte per ogni domanda, si sceglie sul telefono. Ogni risposta giusta vale un punto.';
const UNTIMED_RULES = 'Quattro risposte per ogni domanda, senza tempo: ogni risposta giusta vale un punto.';
// For a game already explained.
const REMINDERS: Record<PlayableGameId, string> = {
  quiz: 'giusto e veloce vale di più!',
  catena: 'trovate l’anello che manca!',
  filo: 'meno indizi vi servono, meglio è!',
  lettere: 'prima indovinate la frase, meglio è!',
};
const UNTIMED_REMINDER = 'ogni risposta giusta vale un punto!';
const KNOWN_GAME = [
  'Una vecchia conoscenza:',
  'Ormai siete esperti:',
  'Questo lo sapete già:',
  'Qui vi voglio:',
  'Le regole sono sempre quelle:',
  'Un ripasso al volo:',
];
// After the rules of any game.
const RACE_RULE = ' Attenzione: i punti vanno solo al primo che indovina!';
const STOP_RULE = ' Per rispondere si preme «Fermo!»: i punti vanno solo al primo che indovina!';
const NAMES: Record<PlayableGameId, string> = { quiz: 'il Quiz', catena: 'la Catena di Parole', filo: 'il Filo Comune', lettere: 'Lettera dopo lettera' };
const PLAYING: Record<PlayableGameId, string> = { quiz: 'al Quiz', catena: 'alla Catena di Parole', filo: 'al Filo Comune', lettere: 'a Lettera dopo lettera' };
const SHORT_NAMES: Record<PlayableGameId, string> = { quiz: 'il Quiz', catena: 'la Catena', filo: 'il Filo Comune', lettere: 'Lettera dopo lettera' };
const COUNTS = ['', 'un', 'due', 'tre', 'quattro', 'cinque'];

// The tournament opening leaves the rules to each game.
function lineupLine(lineup: PlayableGameId[], isFirst: boolean) {
  const names = lineup.map((id, i) => `${lineup.indexOf(id) < i ? 'ancora ' : ''}${SHORT_NAMES[id]}`);
  const list = `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
  return `${isFirst ? 'Oggi c’è il' : 'È l’ora del'} torneo, in ${COUNTS[lineup.length]} giochi: ${list}. In ogni gioco, più in alto arrivate, più punti in classifica.`;
}

export function introLine({ kind, gameId, lineup, number, isTimed, isRace, isFirst, isKnown }: Intro, mode: GameMode) {
  const race = !isRace ? '' : gameId === 'lettere' && !lineup ? STOP_RULE : RACE_RULE;
  const reminder = isTimed ? REMINDERS[gameId] : UNTIMED_REMINDER;
  if (kind === 'rules') {
    const rules = isKnown ? `${pick(KNOWN_GAME)} ${reminder}` : isTimed ? RULES[gameId] : UNTIMED_RULES;
    return `Gioco ${number}: ${NAMES[gameId]}. ${rules}${race} Via!`;
  }
  const teams = mode === 'squadre' ? ` A squadre: ${TEAMS[0].shortName} contro ${TEAMS[1].shortName}!` : '';
  const howToPlay = `${isFirst ? 'Oggi' : 'Stavolta'} ${isTimed ? HOW_TO_PLAY[gameId] : UNTIMED_HOW_TO_PLAY}`;
  const game = isKnown ? `Si gioca ${PLAYING[gameId]}${isTimed ? '' : ' senza tempo'}: ${reminder}` : howToPlay;
  return `${isFirst ? OPENING : pick(WELCOME_BACK)}${teams} ${lineup ? lineupLine(lineup, isFirst) : game}${race} Pronti? Via!`;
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

export function tournamentLine(tournament: TournamentState, isAuto = false) {
  const { lineup, played } = tournament;
  if (played === lineup.length) return tournamentWinner(tournament);
  const { title } = GAMES.find((g) => g.id === lineup[played].gameId)!;
  if (played === 0) {
    usedTournamentJokes.clear();
    return `Benvenuti al torneo! Si parte con ${title}.`;
  }
  const before = `Classifica del torneo. ${leaderboardLine(tournament)}`;
  return withJoke(usedTournamentJokes, BETWEEN_GAMES, [STANDINGS_DELAY, AUTO_STANDINGS_MS], before, `Prossimo gioco: ${title}.`, isAuto);
}
