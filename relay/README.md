# Online host (beta)

The same game without a PC: the TV, a computer or a phone opens a web page and hosts the match, and a small relay on Cloudflare passes the messages between that page and the phones. It is still a parlour game: everyone sits in front of the same screen. The PC mode uses none of this.

- [Which mode should I use?](#which-mode-should-i-use)
- [How do I try it on this computer?](#how-do-i-try-it-on-this-computer)
- [How does it work?](#how-does-it-work)
- [How do I publish it, go back, or remove it?](#how-do-i-publish-it-go-back-or-remove-it)
- [What are the limits?](#what-are-the-limits)
- [What must stay true when I change it?](#what-must-stay-true-when-i-change-it)
- What has been tried, and on which devices: [SCHEDA-PROVE.md](SCHEDA-PROVE.md)

## Which mode should I use?

The PC mode, whenever there is a PC: no account, no quota, no address to remember. The online host is for when there is none, or when the phones cannot all be on the same Wi-Fi.

| | PC mode | Online host (beta) |
|---|---|---|
| Internet | Not needed: everything stays on the home Wi-Fi | **Always needed**, on the host and on every phone. Mobile data is fine |
| Where the room lives | In the server on the PC | In the host's page |
| The host's page reloads or closes during a Quiz | The match goes on | It resumes at the same question, with the time that was left, **in the same browser** and within 12 hours |
| The same during La Catena or Il Filo Comune | The match goes on | **The match is lost**: back to the lobby with the same players. In a tournament that game starts again |
| Sound and Telio after a reload | Off until someone taps the screen | The same |
| Cost and limits | None | Cloudflare's free plan, with a daily quota |
| iPhone or iPad as the host | Does not apply | **Not verified** |

## How do I try it on this computer?

You need Node 22.19 or later, and no account. From the root of the repository:

```bash
npm ci
npm ci --prefix relay
npm run relay
```

When it says `Ready on http://localhost:8787`, open `http://localhost:8787/host`. "Copia il link" gives the address for a phone: open it in another window of the same browser. Stop with Ctrl+C. The rooms stay in `relay/.wrangler`, which can be deleted at any time.

| Where | What can be checked |
|---|---|
| This computer | Whole matches, reloads, dropped lines, limits, and a simulated end of the quota |
| Only over HTTPS | Another device: browsers encrypt only over HTTPS or on `localhost`, so a phone cannot use the address of this computer |
| Only a real phone | Standby, a screen that stays on, the voice, the battery |
| Only the public service | Real delays, how the quota really ends, deploy and rollback |

- `npm run relay:test` builds the pages and checks everything in the first row, in Chrome and WebKit. It takes about 6 minutes.
- `npm run relay:check` checks the types, builds both environments and simulates both deploys.

GitHub runs both on every pull request into `dev`, without access to Cloudflare.

## How does it work?

```text
 host's page                    Cloudflare                      phones
+-----------------------+      +--------------------------+    +------------+
| Room and games:       | wss  | Worker: pages, admission | wss| Play page: |
| the only truth        |------| RelayRoom, one per room: |----| no rules,  |
| (same code as the PC) |      |   sealed messages + save |    | no answers |
| key and secret        |      | Doorman, one per network |    | key        |
+-----------------------+      +--------------------------+    +------------+
```

From the QR code to a reload:

1. The host's page makes up a room, a key and a secret, and keeps them in the browser. It claims the room with a token derived from the secret: from then on nobody else can.
2. The QR code holds the room and, after the `#`, the key. Browsers never send that part to a server.
3. A phone connects and sends `player:answer`, sealed. The relay can only see that this phone wrote to the host.
4. The host's page opens it, applies the rules, and sends one frame with the new state for everyone and a sealed save. The relay stores the save first, then passes the messages on.
5. The host's page reloads: it claims the room again and gets the last save back. The phones introduce themselves with their own token, and the question goes on.

**What is kept, and where**

| Where | What | Until |
|---|---|---|
| The host's browser | Room, key and secret. Questions already played and flagged | A new room after 12 hours without use, or after a day. The questions stay |
| The phone's browser | Room and key, its token and name | The next QR code |
| `RelayRoom` | A hash of the host's token, the last sealed save, times | 12 hours after the last move, at most 24 |
| `Doorman` | How many rooms a network has opened. Its name is a hash of the IP address | 24 hours |

**Decisions**

| Problem | Choice | Instead of | Consequence |
|---|---|---|---|
| Who runs the match without a PC | The host's page, with the code of the PC server | Rules in the Worker | One set of rules for both modes. If the page closes, the match stops |
| Phones and TV may not reach each other | A relay | A direct WebRTC line | It works on any network, but needs Internet and has a quota |
| The relay runs at someone else's | Messages and saves sealed with AES-GCM, by the browser's own Web Crypto | Trusting the relay | It cannot read names, questions or answers. It does see IP addresses, sizes and times |
| A reload must not lose the evening | A save at every move, for the Quiz only | Saves for every game | La Catena and Il Filo go back to the lobby, and the lobby says so |
| The free plan counts the time a room is awake | Rooms that sleep between two messages | Rooms always on | `RelayRoom` keeps nothing in memory that it cannot lose |
| Two pages of the same person | The last one opened plays, the other waits for a tap. A host page always goes on from the save on the relay | Letting both reconnect | An old page can neither fight for the place for ever nor bring the match back in time |

## How do I publish it, go back, or remove it?

| | Local | Trial | Production |
|---|---|---|---|
| Wrangler environment | none | `staging` | `production` |
| Worker | `telequiz-local`, never published | `telequiz-prova` | `telequiz-mania` |
| Pages | `client/dist-relay/staging` | `client/dist-relay/staging` | `client/dist-relay/production` |
| Measurements at the bottom of the screen | Yes | Yes | No |
| Rooms and saves | On this computer | Its own | Its own |

The environments are set in `wrangler.jsonc`. Trial and production share only the account, and so **its free daily quota**: a heavy trial can use up the day of production. Only the owner of the account publishes, from their own computer. Addresses never go in this repository, in an issue or in a pull request: Wrangler prints them after a deploy.

### Deploy

Every deploy needs the explicit OK of the owner. If Cloudflare asks for a card, a payment or another plan, stop.

1. Start from a clean checkout of a commit whose checks are green. `git status` must show nothing.
2. Sign in, once: `npm run relay:wrangler -- login`
3. Publish the trial: `npm run relay:deploy:staging`
4. Check it as below, then play the family trial in [SCHEDA-PROVE.md](SCHEDA-PROVE.md).
5. Rehearse the rollback on the trial: it has never been tried on the real service.
6. With another OK, publish **the same commit**: `npm run relay:deploy:production`, and check it.
7. Sign out: `npm run relay:wrangler -- logout`

Deploy when nobody is playing: Cloudflare does not document what happens to open connections. Pages that were already open look for a new version whenever they connect, and reload once, only in the lobby.

After each deploy, check that:

- [ ] `/host` opens over HTTPS and says "Beta"
- [ ] `/version.json` shows a new `build`
- [ ] a phone on mobile data joins from the QR code
- [ ] a Quiz of 5 questions reaches the podium, with the TV reloaded once in the middle
- [ ] the measurements at the bottom of the screen appear in the trial, and not in production

### Rollback: the previous version comes back, rooms and saves stay

During an evening, repair nothing: go on with the PC mode, `npm run build` and `npm start`.

```bash
npm run relay:wrangler -- versions list --env production
npm run relay:wrangler -- rollback VERSION_ID --env production
```

Use `--env staging` for the trial. Each version is tagged with its commit. Then repeat the checks above: `/version.json` must show the old `build`. A save that the older version cannot read is ignored: the TV opens an empty lobby, and the players join again.

Wrangler refuses to go back past a change of the `migrations` in `wrangler.jsonc`. In that case deploy the older commit, keeping the migrations that were already published.

### Removal: the environment goes away for good

```bash
npm run relay:wrangler -- delete --env production
```

It cannot be undone, and the address stops working. **An address that answers 404 does not prove that the data is gone:** Cloudflare's page on this command does not mention the data of Durable Objects. So:

1. Stop playing a day before. Every room deletes itself within 24 hours, but only while the Worker is there. Not verified: what happens if the quota is over at that moment.
2. Delete the Worker, then look under "Durable Objects" in the dashboard: nothing with its name should be left.

## What are the limits?

**Of the relay:** message size and rate, 30 guests, 20 new rooms a day from one network, an hour without a move. They are constants at the top of `src/worker.ts`. Customers of the same mobile operator can share an address, and so those 20 rooms.

**Of the free plan**, every day until 00:00 UTC, from [Cloudflare's documentation](https://developers.cloudflare.com/durable-objects/platform/pricing/) on 2026-12-24:

| | A day | A Quiz of 10 questions with two phones, measured on this computer |
|---|---|---|
| Requests, where 20 messages count as one | 100,000 | 52 messages, and one request for each connection |
| Rows written | 100,000 | 35 saves |
| Time awake | 13,000 GB-s | Only the dashboard can tell: test 12 of the sheet |

The files of the pages are free and do not count.

When the quota is over, the screens say so and tell at what time it starts again. A match in progress stays in the host's page, as long as it is open. If only the writes are over, the match goes on without saves, but maybe not for long: Cloudflare says that a room which has gone to sleep cannot start again. All this has only been simulated.

## What must stay true when I change it?

- **The host's page decides, the relay passes on, the phones ask.** No rule of the game goes in the Worker.
- **The PC mode never depends on this folder**, and its pages never look for the relay. `e2e/pc-mode.spec.ts` checks it.
- **The switch is `import.meta.env.MODE === 'relay'`**, which only the `relay:build` scripts turn on.
- **Only sealed text crosses the relay.** Keys, links and names never go in a log.
- **What cannot resume is said on screen.** If another game learns to resume, change `Room.resumeMatch`, `BetaNote.tsx` and the first table here together.
- **When the shape of `MatchSnapshot` changes**, raise its `version`, and `SAVE_VERSION` in `client/src/relay/host.ts`.

| To understand | Start from |
|---|---|
| The connection: retries, timeouts, notices | `client/src/relay/link.ts` |
| The room in the page | `client/src/relay/host.ts`, then `server/src/room-server.ts` |
| The phone | `client/src/relay/guest.ts` |
| The relay | `relay/src/worker.ts` |

After a change run `npm run typecheck`, `npm test`, `npm run relay:check` and `npm run relay:test`. Add `npm run test:e2e` if it touches the pages or the server.
