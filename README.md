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

## Structure

- `shared`: types, Socket.IO event contract, game list
- `server`: Express, Socket.IO, in-memory room (a restart creates a new room), quiz engine in `quiz.ts`
- `client`: React pages `/`, `/host`, `/play`

## Questions

Questions live in `server/src/questions.json`. Each needs four different options and the `correctIndex` of the right one. Their order and the order of the options are shuffled in every match.

## Presenter

"Presentatore" on the host screen turns on Gigi, who reads questions and results with the browser's Italian voice. A local voice such as Alice on macOS is preferred over Chrome's cloud voice. In dev mode the browser console logs the chosen voice and any error (`[Gigi]`, "Verbose" level in Chrome). Lines are in `client/src/presenter.ts`.

## Installing as an app

Browsers only allow service workers on HTTPS or `localhost`. Over LAN HTTP, "Add to Home Screen" opens full screen on iPhone and iPad, while Android usually creates a plain browser shortcut.
