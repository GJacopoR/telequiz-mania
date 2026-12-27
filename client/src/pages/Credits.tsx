import { Logo } from '../components/Logo';

declare const __APP_VERSION__: string;

const SOURCES = [
  {
    name: 'Wikidata',
    href: 'https://www.wikidata.org',
    text: 'Fatti usati per controllare le risposte, come capitali, autori e registi. Dati in pubblico dominio (CC0).',
  },
  {
    name: 'Wikipedia in italiano',
    href: 'https://it.wikipedia.org',
    text: 'Fonte di quasi tutte le domande. Le domande della categoria Curiosità sono adattate da testi di Wikipedia, in particolare dalla rubrica «Lo sapevi che», e come quei testi sono distribuite con licenza Creative Commons Attribuzione - Condividi allo stesso modo 4.0.',
    license: 'https://creativecommons.org/licenses/by-sa/4.0/deed.it',
  },
  {
    name: 'Wikipedia in inglese',
    href: 'https://en.wikipedia.org',
    text: 'Fonte di una parte delle Curiosità, tradotte e adattate dalla rubrica «Did you know» e dalle voci a cui rimanda. Anche queste sono distribuite con licenza Creative Commons Attribuzione - Condividi allo stesso modo 4.0.',
    license: 'https://creativecommons.org/licenses/by-sa/4.0/deed.it',
  },
  {
    name: 'Lilita One',
    href: 'https://fonts.google.com/specimen/Lilita+One',
    text: 'Il carattere dei titoli, di Juan Montoreano, con licenza SIL Open Font License 1.1.',
    license: 'https://openfontlicense.org',
  },
];

export default function Credits() {
  return (
    <main className="screen flex flex-col items-center gap-8">
      <a href="/" aria-label="Torna all’inizio">
        <Logo className="text-5xl" />
      </a>
      <section className="pop w-full max-w-3xl rounded-3xl bg-cream p-6 text-ink">
        <h1 className="font-display text-4xl">Crediti</h1>
        <p className="mt-2 text-lg">
          Le domande sono scritte per questo gioco, a partire da fonti libere. Ogni domanda tiene il collegamento alla sua fonte.
        </p>
        <ul className="mt-4 flex flex-col gap-4">
          {SOURCES.map(({ name, href, text, license }) => (
            <li key={name}>
              <a href={href} className="font-display text-2xl text-grape underline">
                {name}
              </a>
              <p className="text-lg leading-snug">{text}</p>
              {license && (
                <a href={license} className="text-lg font-bold text-plum underline">
                  Testo della licenza
                </a>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-6 text-center text-lg font-bold text-plum">Telequiz Mania, versione {__APP_VERSION__}</p>
      </section>
    </main>
  );
}
