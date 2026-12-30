# Telequiz Mania

Family quiz for the home Wi-Fi: one host screen on the TV, players on their phones.

| I want to | Read |
|---|---|
| Play tonight | [Run](#run) |
| Change something, by hand or with an AI | [Structure](#structure), then [Before you change something](#before-you-change-something) |
| Play without a PC, or publish the online host | [relay/README.md](relay/README.md): how it works, environments, deploy, rollback, removal |
| Know what was tried on real devices | [relay/SCHEDA-PROVE.md](relay/SCHEDA-PROVE.md), in Italian |

## Run

Requires Node 20.19 or later.

```bash
npm install
npm run dev
```

For game night, use the production build:

```bash
npm run build
npm start
```

Both serve everything on port 3000. Open `http://localhost:3000/host` on the PC connected to the TV, then scan the QR code with the phones. Phones must be on the same Wi-Fi, and the PC firewall must allow incoming connections to Node.

| Variable | Use |
|---|---|
| `PORT` | Change the port (default 3000) |
| `LAN_IP` | Force the address in the QR code if the detected one is wrong |
| `BLACKLIST` | Where the questions flagged as wrong are listed (default `server/content/blacklist.json`) |
| `DATA_DIR` | Where the tournament in progress and the questions already played are saved (default `server/data`) |

### Online host

There is a second way to play, without a PC: the TV or a phone opens a web page and hosts the match. **It always needs Internet**, on the host and on every phone. If the host's page reloads or closes during a match, **the match is lost**, and the same browser goes back to the lobby. It is not verified on an iPhone as the host. The PC mode above stays the recommended one, and works without Internet. Everything else is in [relay/README.md](relay/README.md).

## Tests

Tests need Node 22.12 or later. Download the browsers once, with `npx playwright install chromium webkit`.

```bash
npm test
npm run test:e2e:quick
npm run test:e2e
```

- `npm test`: game rules, teams, tournament, question bank, Telio's speech and a live Socket.IO server. Takes a few seconds: run it after every change, including edits to the questions.
- `npm run test:e2e:quick`: builds the app and plays real matches in Chrome only, without the layout checks. Run it after changing the game or the server.
- `npm run test:e2e`: the full browser suite. Layout and phone checks run in Chrome and in WebKit, Safari's engine; tests of pure game logic run in Chrome only. Run it after changing what the TV or the phones show, and before opening a pull request.
- `npm run relay:test`: the same game through the relay of the online host. It needs Node 22.19 or later, and `npm ci --prefix relay` once.

Every pull request into `dev` runs all of these on GitHub, on Linux, with each browser suite split in two parallel halves. Pull requests into `main` repeat the WebKit tests on macOS, which is closer to Safari on iPhone.

Check by hand before game night:

- [ ] Lock a phone for a minute during a match, then unlock it: the player comes back without rejoining
- [ ] Lock an iPhone in Safari for 60 seconds during a match, then unlock it: "In linea" is back within 10 seconds, without reloading the page (see [WebKit bug 308073](https://bugs.webkit.org/show_bug.cgi?id=308073))
- [ ] Play La Catena di Parole on an iPhone and an Android phone: the keyboard never covers the words or the input
- [ ] Rotate a phone during a question: everything stays on screen
- [ ] Turn on audio and Telio on the TV: the chime and the voice are clear
- [ ] Stop the server during a tournament and start it again: the standings and the players come back
- [ ] Add the app to the home screen on an iPhone and an Android phone

## Structure

- `shared`: types, Socket.IO event contract, game list
- `server`: Express, Socket.IO, in-memory room (a restart creates a new room, unless a tournament is in progress). Each game extends `BaseGame`, in `quiz.ts`, `catena.ts`, `filo.ts` and `lettere.ts`. The room and the games use nothing from Node, so that they can also run in a browser: `npm run typecheck` checks it
- `client`: React pages `/`, `/host`, `/play`, `/crediti`. `src/relay` is used only in the build for the online host
- `relay`: the online host, with its own packages. The PC mode does not need them

### Before you change something

This file and [relay/README.md](relay/README.md) are the only guides: correct them instead of adding others.

- **The room decides.** `server/src/room.ts` and the games hold the state and the rules. The TV and the phones only show it and ask.
- **Same rules everywhere.** The room also runs in a browser, so it uses nothing from Node, and what it sends is typed in `shared`.
- **The PC mode works without Internet** and without the packages in `relay`.
- **Content is built, not edited:** change `server/content`, never `server/src/bank`.
- **Check** with `npm run typecheck` and `npm test`, then with the suites under [Tests](#tests).

## Questions and chains

Edit the files in `server/content`, then run `npm run bank:build`. It checks everything offline and writes the banks the game uses, in `server/src/bank`. Commit both. If something is wrong, it lists the errors and writes nothing.

- `quiz/<category>.json`: each question needs four different `options`, the `correctIndex` of the right one and a `difficulty` from 1 to 3.
- `catena/*.json`: each chain has three `words`, and the middle one is hidden (4 to 10 letters). `links` explains both connections, with a `type`: parola composta, modo di dire or frase. `accept` lists other right answers; they must start with the same letter. No link may be just the hidden word and an adjective, as in "colonna sonora" or "pianta grassa": the adjective gives the word away. Prefer compound words, idioms and fixed phrases. `bank:build` cannot tell an adjective from a noun, so the review checks this.
- `filo/*.json`, for Il Filo Comune: each thread has a hidden `word` (4 to 10 letters) and five `clues`, shown from the hardest to the easiest. Each clue has its `word`, the `text` that joins it to the hidden word, its `type` (as in the chains) and its `field`. A thread also has `accept`, a `topic` and a `difficulty` from 1 to 3. `bank:build` checks that:
  - every clue comes from a different `field`;
  - every `text` contains both words, and no clue contains the hidden word;
  - the links are not all alike: it reads from each `text` how the two words are joined (word + preposition, as in "dente di leone"; preposition + word, as in "pasta al dente"; two nouns side by side; a pair with "e"; a compound word) and allows each kind twice, and one compound word per thread;
  - at most 30% of the threads are about `cucina`, and at most 20% are hard.

  It also warns when a hidden word is a hidden word of La Catena too, since a tournament could show it twice. The review checks the rest: links are compound words, idioms, fixed phrases or associations everyone knows, never generic descriptions; no clue is an adjective; a child knows the last two clues.

- `lettere/*.json`, for Lettera dopo lettera: each phrase has its `text`, a `label` that says what kind of phrase it is ("Modo di dire", "Proverbio", "A tavola"…), the only clue on the board, and a `difficulty` from 1 to 3. A text has at least two words and 9 letters, at most 28 characters with no word over 13, and only letters, spaces, commas and curly apostrophes. `accept`, if there, lists other versions as well known, with words of the same length: "buttare la spugna" for "gettare la spugna". `bank:build` refuses a phrase that is inside another one, and two phrases of the same kind that could look the same on the board to the end, such as "il Mar Morto" and "il Mar Rosso". The review checks that everyone knows the phrase word for word, articles included.

A hidden word may not appear inside the `id` of another chain or thread, nor inside the words the game always sends to the phones: the names of all the games (also those not playable yet), the match formats, the modes and the phases. `bank:build` refuses it, because a player could read it before guessing.

Every item also has:

- `id`: unique, and never changed or reused, because it identifies what has been played.
- `source`: `manuale`, or `wikidata:` and the source item. In that case `asOf`, the date of the data (YYYY-MM-DD), is required.
- `reviewed`: only `true` items get into the game.

### Questions from Wikidata

`npm run bank:fetch -- capitale luogo libro film` builds questions from Wikidata (CC0), at home, never during a game. It is the only command that uses the network. Answers are kept in `server/data/wikidata`, so a second run only asks for what is new; delete that folder to start from fresh data.

- Each template is a file in `server/content/quiz/wikidata`, written with `reviewed: false`. A template is approved after a sample of its questions has been checked; then its questions are set to `true`. A new fetch keeps approved questions unless their fact has changed.
- Only facts with one current, undisputed answer are used. Wrong answers are of the same kind, about as well known, and never a value Wikidata also gives. A question that gives its answer away, or that does not fit on a phone, is dropped.
- How well known a subject is comes from the readers of its Italian Wikipedia article over the last 60 days. It decides which subjects are kept, and how hard their questions are.
- A match has at most one question per template in 5 questions, two in longer ones, and never two questions about the same subject.

### Wrong questions

"Segnala" on the host screen, during a question, a word or a phrase or at its solution, adds it to `server/content/blacklist.json`, and it is never drawn again. Pressing it again takes the report back. `npm run bank:build` leaves out what is in the list; commit both. Set `BLACKLIST` to keep the list elsewhere.

A match mixes categories and difficulties. What appeared on screen is remembered in `server/data/history.json`, even after a restart, and nothing repeats until everything has been played. Then the oldest come back first. Delete the file, with the server stopped, to start again.

## Settings

"Impostazioni", at the top of the lobby, opens a panel at the side, and the button sums up what is chosen. The same panel opens during a match, and never pauses it. It holds audio, "Presentatore" and "Automatico", which on a TV also have their own buttons during a match, and two more choices:

- **Chi fa punti:** for every game of a match or a tournament. It cannot change while one is in progress.
  - "Rispondono tutti", the usual one: everyone can answer until the round ends, and speed gives more points. A team scores the average of its members.
  - "Vince il primo", a race: the first right answer takes the points, all of them for the team, and ends the round. In the quiz a wrong answer leaves out only the player who gave it, until the next question. In Lettera dopo lettera a player stops the board first, then writes.
- **Aspetta Telio:** only in the quiz, and only with the presenter on: without him the switch is off and cannot be pressed. During a match it can be turned on, from the next question, or off, at once. The question is on the screens while Telio reads it, but nobody can answer. When he finishes everyone can, and the time starts. "Salta lettura" opens the answers at once. They also open if he is turned off, if the TV disconnects, or a few seconds later than he should need if his voice never ends.

## Quiz

Every question has four answers, and the first one a player gives counts. The rules are in `server/src/quiz.ts`.

- **5, 10 or 15 questions:** 20 seconds each. A right answer gives 1000 points, and up to 500 more for speed.
- **20 questions, "Senza tempo":** no time limit, only in a single match. A right answer gives 1 point, whenever it comes, and equal scores share the place. A question ends when everyone present has answered, or when the host presses "Chiudi domanda". A phone that drops keeps the answer it gave. If everyone drops, and only players who had already answered come back, the question ends 3 seconds later. The solution and the leaderboard keep their usual time.

## Automatic mode

"Automatico" on the host screen moves from one screen to the next without clicks, until the final podium. It can be switched at any time, and the buttons still work to go faster. Leaderboards stay for 9 seconds, a game's podium in a tournament for 12 and the tournament standings for 14, so Telio can finish reading. It waits while no player is connected.

## Standings

They do not change until the next round, whoever comes or goes. A player who leaves during a match keeps the place, and gets the points back by joining again with the same name.

## Teams

"Squadre" in the lobby splits the players into two fixed teams, Squadra Fucsia and Squadra Turchese. Players can switch on their phones until the match starts, and late ones join the smaller team. Each team needs at least one connected player to start.

- **Score:** in every game a team scores the average of its members' points. Connected members who do not answer count as 0. Members who are offline, or came in mid-round, count only if they answered.
- **In a race** ("Vince il primo", see Settings) the first right answer scores for the whole team, and the other one gets nothing.
- **MVP:** the player with the most personal points, shown on the podium.

## Tournament

"Torneo" in the lobby plays a lineup of 2 to 5 games, alone or in teams. Tap a game or its length to change it. Every game counts the same, because only the final places give points:

| Mode | Points per game |
|---|---|
| Solo | 10, 7, 5, 3, 2, then 1 each |
| Squadre | win 3, draw 1, loss 0 |

- A score of 0 gives no points, and tied places get the same.
- If the totals are tied, whoever came closer to the winner's score across the games is ahead.
- In teams, players also collect the solo points, only for the MVP.
- **Restart:** the tournament is saved in `server/data/tournament.json`, with the room code, players and teams. After a restart phones come back by themselves, and the interrupted game begins again. The file is deleted when the tournament ends with "Torna alla lobby" or "Termina torneo", and ignored after 12 hours.

## La Catena di Parole

Players have 30 seconds to find the word that links the two on screen. The rules are constants at the top of `server/src/catena.ts` and in `shared/src/index.ts`.

- **Score:** `max(200, 1000 + 500 × time left − min(800, 100 × wrong guesses))`, or 0 if not solved.
- **Wrong guesses:** each new one shows one more letter, only on that player's phone, up to 75% of the word. Repeated guesses are free. After 12, the player waits for the solution.
- **Aiuto:** gives everyone one more letter for free, within the same limit.
- **Teams:** everyone plays alone, with their own errors and letters, and the team scores the average. In a race between teams, instead, wrong guesses, the limit of 12 and the letters they reveal are shared by the team, and only its phones show them, with the words already tried. Then the solution stays up for 4 seconds instead of 6.
- **Length:** never shown or sent before the reveal.

## Il Filo Comune

Five clues appear one at a time, from the hardest to the easiest, and players look for the word that links them all. The rules are constants in `shared/src/index.ts`.

- **Clues:** a new one every 10 seconds. After the fifth, players have 20 seconds more, enough for those who type slowly.
- **Word:** its length appears with the third clue, its first letter with the fifth.
- **Score:** 1000, 850, 700, 550 or 400 by the clues on screen when the word is found, minus 100 per wrong guess after the first (at most 800), never below 200.
- **Free guess:** the first wrong guess of each player on each word costs nothing. Empty and repeated guesses do not use it up. The next word brings a new one, a reconnection does not.
- **Wrong guesses:** as in La Catena, 12 at most and repeated guesses are free, but they reveal nothing.
- **Screens:** the clues are a list with one word per row, on the TV and on the phones. On a phone held upright they are small enough for the input to stay above the keyboard, and nothing changes size or place when it opens: it would look like a zoom.
- **Aiuto:** shows the next clue to everyone at once.
- **Reveal:** about 10 seconds, with the five phrases that tie each clue to the word, and their kind.
- **Teams:** as in La Catena, but the solution stays up for the same 10 seconds. In a race between teams each member has a free guess of their own, and the other errors of the whole team count.
- **Tournament:** a hidden word of La Catena or Il Filo Comune never comes back in the same tournament, while there are others to draw.

## Lettera dopo lettera

A hidden phrase lights up on a board one letter at a time, and players write it as soon as they know it. The rules are constants in `shared/src/index.ts` and at the top of `server/src/lettere.ts`.

- **Called letter:** first everyone calls a consonant on their phone, all together, in 10 seconds. The board opens as soon as everyone has called, or when the host presses "Salta". A called letter is worth 50 points for each time it is in the phrase, also to those who do not find the phrase. In a race those points go only to the winner.
- **What lights up at once:** the letters called by most players, up to a third of the phrase, so that a big group does not uncover it all. The other called letters are the first to come.
- **Board:** a letter every 2 seconds, or sooner in a long phrase, so that they all come within 30. The first letter of each word comes last. It stops at three quarters of the phrase, and players have 13 seconds more, enough for those who type slowly.
- **Prize:** from 1000 down to 200 with each letter that comes by itself, minus 100 per wrong guess (at most 800), never below 200. Repeated guesses are free, and after 12 wrong ones the player waits for the solution.
- **Typing:** case, accents, apostrophes, commas and spaces do not count. In a phrase of 12 letters or more one typing mistake is forgiven: a letter wrong, missing or too many, or two swapped.
- **Aiuto:** shows the next letter at once, and the prize goes down with it.
- **Race:** nobody can write before pressing "Fermo!". The board stops for everyone, and that player has 10 seconds. After a mistake, or if nothing is written, the board starts again: 100 points less, and that player, or the whole team, waits for two letters before trying again. When nobody can try any more, the phrase ends.
- **Reveal:** 7 seconds.
- **Teams:** the average of the members, called letters included. In a race a team shares its mistakes and its waits.

## Presenter

"Presentatore" on the host screen turns on Telio, who reads questions and results with the browser's Italian voice. A local voice such as Alice on macOS is preferred over Chrome's cloud voice. In dev mode the browser console logs the chosen voice and any error (`[Telio]`, "Verbose" level in Chrome). Lines are in `client/src/presenter.ts`.

- **Opening:** before every match, rematches included. The first time in a session Telio says who he is and how the game is played, in about 15 to 20 seconds. Later he welcomes everyone back with a line that changes, and gives only a short reminder of the games that he has already explained. Before a tournament he presents the lineup, then each game when it starts. "Salta" skips him.
- **No timers meanwhile:** the game starts only when Telio has finished, so its timers never run while he speaks. Automatic mode waits for him too. If his voice never ends, the game starts after 40 seconds anyway. It also starts at once if the presenter is turned off or the TV disconnects.
- **Standings:** during a match and between the games of a tournament he says only places and names, never points or gaps. The points are on the screen, and he reads them at the podium.
- **Jokes:** only on the answer of the quiz, the leaderboard, the podium and between the games of a tournament, never while a question, word or clue is read. None is repeated in a match. On the answer of the quiz a joke is added only if the whole line ends before the next screen, with a second to spare. The other screens can wait 2 seconds more for it: in automatic mode they stay longer, once, and in manual mode the host decides when to go on.

## Updates

The version number in `package.json` is the one people read, at the bottom of the credits. Every build of the app also has its own id. When a TV or a phone that still runs an older copy connects, it reloads in the lobby, at most once per update. It never reloads during Telio's opening or a match: it waits for the lobby.

## Installing as an app

Browsers only allow service workers on HTTPS or `localhost`. Over LAN HTTP, "Add to Home Screen" opens full screen on iPhone and iPad, while Android usually creates a plain browser shortcut.

## Licenses

- **Code:** MIT, see `LICENSE`.
- **Game content** (`server/content`, and the banks built from it in `server/src/bank`): CC BY-SA 4.0, see `server/content/LICENSE`.
- **Fonts, libraries and other credits:** see `CREDITS.md`.
