// What the online host cannot do, unlike the PC. Shorter and without a box in the lobby, beside the logo.
export function BetaNote({ className = '', isShort = false }: { className?: string; isShort?: boolean }) {
  return (
    <p role="note" className={`font-bold leading-snug text-white ${isShort ? '' : 'rounded-2xl bg-ink px-4 py-1.5'} ${className}`}>
      <span className="mr-2 rounded-lg bg-gold px-2 font-display text-ink">Beta</span>
      {isShort
        ? 'Serve Internet. Se la pagina si ricarica, la partita si perde.'
        : 'Serve Internet qui e sui telefoni: vanno bene i dati mobili. Se la pagina si ricarica a metà partita, la partita si perde.'}
    </p>
  );
}
