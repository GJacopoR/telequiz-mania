# Online host (beta)

The same game without a PC: the TV, a computer or a phone opens a web page and hosts the match, and a small relay on Cloudflare passes the messages between that page and the phones. The PC mode does not use any of this and has not changed.

| | PC mode | Online host (beta) |
|---|---|---|
| Internet | Not needed: everything stays on the home Wi-Fi | **Always needed**, on the host and on every phone. Mobile data is fine |
| Where the room lives | In the server on the PC | In the host's page |
| The host's page reloads during a Quiz | The match goes on | The match resumes at the same question, with the time that was left |
| The host's page reloads during La Catena or Il Filo Comune | The match goes on | **The match is lost**: back to the lobby with the same players. In a tournament that game starts again |
| Cost and limits | None | Cloudflare's free plan, with a daily quota |
| iPhone or iPad as the host | Does not apply | **Not verified** |

What crosses the relay is sealed with a key that is only in the QR code. The relay keeps the last sealed save of a match for 12 hours after the last move, and at most for a day.

What has been tried on real devices, and what has not, is in [SCHEDA-PROVE.md](SCHEDA-PROVE.md).

## Environments

| | Local | Trial | Production |
|---|---|---|---|
| Wrangler environment | none | `staging` | `production` |
| Worker | `telequiz-local`, never published | `telequiz-prova` | `telequiz-mania` |
| Pages | `client/dist-relay/staging` | `client/dist-relay/staging` | `client/dist-relay/production` |
| Measurements at the bottom of the screen | Yes | Yes | No |
| Rooms and saves | On this computer | Its own | Its own |

- **Separate:** address, pages, code, rooms and saves. A room of one environment does not exist in the other.
- **Shared:** both live in the same Cloudflare account, and so does its free daily quota. A heavy trial can use up the day of production.
- **Addresses:** Wrangler prints them after a deploy. They never go in this repository, in an issue or in a pull request.
- **Who can publish:** only the owner of the account, from their own computer. GitHub never deploys, and nothing here gives access to the account.

## Try it on this computer

```bash
npm ci
npm ci --prefix relay
npm run relay
```

Then open `http://localhost:8787/host`. Other devices cannot join from here: browsers encrypt only over HTTPS or on `localhost`.

- `npm run relay:test`: whole matches through the relay, dropped connections, limits and the end of the quota. Takes a few minutes.
- `npm run relay:check`: types, both builds, and both deploys simulated without an account.

GitHub runs both on every pull request into `dev`.

## Deploy

Every deploy needs the explicit OK of the owner. If Cloudflare asks for a card, a payment or another plan, stop.

1. Start from a clean checkout of a commit whose checks are green. `git status` must show nothing.
2. Sign in, once: `npm run relay:wrangler -- login`
3. Publish the trial: `npm run relay:deploy:staging`
4. Check it (see below), then play the family trial in [SCHEDA-PROVE.md](SCHEDA-PROVE.md).
5. Rehearse the rollback on the trial, before the first production deploy: it has never been tried on the real service.
6. With another OK, publish **the same commit**: `npm run relay:deploy:production`, and check it.
7. Sign out: `npm run relay:wrangler -- logout`

Each version is tagged with its commit. Deploy when nobody is playing: Cloudflare does not document what happens to open connections.

After each deploy, check that:

- [ ] `/host` opens over HTTPS and says "Beta"
- [ ] `/version.json` shows a new `build`
- [ ] a phone on mobile data joins from the QR code
- [ ] a Quiz of 5 questions reaches the podium, with the TV reloaded once in the middle
- [ ] the measurements at the bottom of the screen appear in the trial, and not in production

Pages that were already open look for a new version whenever they connect, and reload once, only in the lobby.

## Rollback

1. **During an evening:** go on with the PC mode, `npm run build` and `npm start`. It needs nothing of all this.
2. **Back to the previous version:**

   ```bash
   npm run relay:wrangler -- versions list --env production
   npm run relay:wrangler -- rollback VERSION_ID --env production
   ```

   Use `--env staging` for the trial. Then repeat the checks above: `/version.json` must show the old `build`.
3. **If Wrangler refuses:** it cannot go back past a change of the `migrations` in `wrangler.jsonc`. Deploy the older commit instead, keeping the migrations that were already published.
4. **Take everything offline:** `npm run relay:wrangler -- delete --env production`. It cannot be undone, and the address stops working. Cloudflare does not say whether the saves go too: look under "Durable Objects" in the dashboard.

A rollback does not touch rooms and saves. A save that the older version cannot read is ignored: the TV opens an empty lobby, and the players join again. When the shape of `MatchSnapshot` changes, raise its `version` and `SAVE_VERSION` in `client/src/relay/host.ts`.

## Limits

They are constants at the top of `src/worker.ts`: message size and rate, 30 guests, 20 new rooms a day from one network, an hour without a move. Customers of the same mobile operator can share an address, and so those 20 rooms.

When the free quota is over, the screens say so and tell at what time it starts again (00:00 UTC). A match in progress stays in the host's page.
