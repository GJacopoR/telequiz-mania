// What the online host cannot do, unlike the PC.
export function BetaNote({ className = '' }: { className?: string }) {
  return (
    <p role="note" className={`rounded-2xl bg-ink px-4 py-1.5 font-bold leading-snug text-white ${className}`}>
      <span className="mr-2 rounded-lg bg-gold px-2 font-display text-ink">Beta</span>
      Serve Internet qui e sui telefoni: vanno bene i dati mobili. Se la pagina si ricarica a metà partita, riprende solo il Quiz.
    </p>
  );
}
