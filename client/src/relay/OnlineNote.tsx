// What the online host cannot do, unlike the PC. On the first page only: the lobby does not repeat it.
export function OnlineNote({ className = '' }: { className?: string }) {
  return (
    <p role="note" className={`rounded-2xl bg-ink px-4 py-1.5 font-bold leading-snug text-white ${className}`}>
      Serve Internet qui e sui telefoni: vanno bene i dati mobili. Se la pagina si ricarica a metà partita, la partita si perde.
    </p>
  );
}
