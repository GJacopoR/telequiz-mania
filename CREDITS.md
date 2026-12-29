# Credits

## Content

The questions, the chains of La Catena di Parole, the threads of Il Filo Comune and the list of phrases of Lettera dopo lettera are put together for this game, and are licensed under CC BY-SA 4.0: see `server/content/LICENSE`. They draw on these sources:

- **Wikidata** (https://www.wikidata.org), CC0: facts that `npm run bank:build` uses to check answers, such as capitals, authors and directors.
- **Italian Wikipedia** (https://it.wikipedia.org), CC BY-SA 4.0: the source of most questions. Questions in `server/content/quiz/cc-by-sa` are adapted from Wikipedia texts, including the "Lo sapevi che" section, and are distributed under CC BY-SA 4.0; see the `LICENSE.md` in that folder. Every question links to its source in `source`.
- **English Wikipedia** (https://en.wikipedia.org), CC BY-SA 4.0: the source of some Curiosità questions, translated and adapted from the "Did you know" section and the articles it links to. They are in `server/content/quiz/cc-by-sa` too, under the same license.

The same list, in Italian, is in the app at `/crediti`.

## Fonts

- **Lilita One** by Juan Montoreano, SIL Open Font License 1.1, installed from npm as `@fontsource/lilita-one`. A build of the app includes the font files: when you distribute one, include the license text, found in `node_modules/@fontsource/lilita-one/LICENSE`.

## Images and sounds

The icons, Telio and the game icons are drawn for this project. The sounds are synthesized in the browser: there are no audio files.

## Libraries

The app is built on open-source libraries, among them React, Socket.IO, Express, Zustand, Vite and Tailwind CSS. Each keeps its own license, listed in its folder under `node_modules`. Those included in the app are under the MIT, ISC and BSD-3-Clause licenses.
