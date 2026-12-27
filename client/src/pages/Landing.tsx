import { Logo } from '../components/Logo';
import { OnlineNote } from '../relay/OnlineNote';

const CHOICES = [
  {
    href: '/host',
    title: 'Schermo Host (TV)',
    text: 'Apri lo studio sul PC collegato alla TV.',
    color: 'bg-gold text-ink',
    icon: <path d="M3 5h18v12H3zM8 20h8" />,
  },
  {
    href: '/play',
    title: 'Gioca da Smartphone',
    text: 'Usa il telefono come pulsantiera.',
    color: 'bg-blue text-white',
    icon: <path d="M7 2h10v20H7zM11 18.5h2" />,
  },
];

export function Landing() {
  return (
    <main className="screen flex flex-col items-center justify-center gap-10">
      <h1 className="text-center">
        <Logo className="text-6xl sm:text-8xl" />
        <span className="mt-4 block text-xl font-bold text-white">Il telequiz di famiglia, dal divano di casa.</span>
      </h1>
      <nav className="grid w-full max-w-3xl gap-4 sm:grid-cols-2">
        {CHOICES.map(({ href, title, text, color, icon }) => (
          <a
            key={href}
            href={href}
            className={`flex items-center gap-5 rounded-3xl p-6 pop pop-press sm:flex-col sm:items-start ${color}`}
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="h-14 w-14 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {icon}
            </svg>
            <span>
              <span className="block font-display text-2xl leading-tight">{title}</span>
              <span className="mt-1 block text-lg leading-snug">{text}</span>
            </span>
          </a>
        ))}
      </nav>
      {import.meta.env.MODE === 'relay' && <OnlineNote className="max-w-3xl text-lg" />}
      <a href="/crediti" className="text-lg font-bold text-white underline">
        Crediti e fonti delle domande
      </a>
    </main>
  );
}
