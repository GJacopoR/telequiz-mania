# Telequiz Mania

Family quiz for the home Wi-Fi: one host screen on the TV, players on their phones.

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

## Tests

Tests need Node 22.12 or later. Download the browsers once, with `npx playwright install chromium webkit`.

```bash
npm test
npm run test:e2e
```

- `npm test`: game rules, question bank, Gigi's speech and a live Socket.IO server. Takes seconds, so run it after editing `questions.json`.
- `npm run test:e2e`: builds the app, then plays real matches in Chrome and in WebKit, Safari's engine. Also checks layouts and the PWA.

Check by hand before game night:

- [ ] Lock a phone for a minute during a match, then unlock it: the player comes back without rejoining
- [ ] Play La Catena di Parole on an iPhone and an Android phone: the keyboard never covers the words or the input
- [ ] Rotate a phone during a question: everything stays on screen
- [ ] Turn on audio and Gigi on the TV: the chime and the voice are clear
- [ ] Add the app to the home screen on an iPhone and an Android phone

## Structure

- `shared`: types, Socket.IO event contract, game list
- `server`: Express, Socket.IO, in-memory room (a restart creates a new room). Each game extends `BaseGame`, in `quiz.ts` and `catena.ts`
- `client`: React pages `/`, `/host`, `/play`

## Questions and chains

Both are shuffled in every match, and nothing repeats until everything has been played. Run `npm test` after editing them.

- `server/src/questions.json`: each question needs four different options and the `correctIndex` of the right one.
- `server/src/chains.json`: each chain has 5 or 7 `words`, where every second one is hidden. `links` explains each pair of neighbours. `accept` optionally lists other right answers for a hidden word.

## Presenter

"Presentatore" on the host screen turns on Gigi, who reads questions and results with the browser's Italian voice. A local voice such as Alice on macOS is preferred over Chrome's cloud voice. In dev mode the browser console logs the chosen voice and any error (`[Gigi]`, "Verbose" level in Chrome). Lines are in `client/src/presenter.ts`.

## Installing as an app

Browsers only allow service workers on HTTPS or `localhost`. Over LAN HTTP, "Add to Home Screen" opens full screen on iPhone and iPad, while Android usually creates a plain browser shortcut.
