export function RoomCode({ code }: { code: string }) {
  return (
    <div className="relative w-full max-w-[20.5rem] rounded-3xl bg-ink px-4 py-7">
      <span aria-hidden className="bulbs top-2.5" />
      <span aria-hidden className="bulbs-alt top-2.5" />
      <p key={code} role="img" aria-label={`Codice stanza ${[...code].join(' ')}`} className="flex justify-center gap-2">
        {[...code].map((letter, i) => (
          <span
            key={i}
            aria-hidden
            style={{ animationDelay: `${i * 90}ms` }}
            className="flex h-20 min-w-0 max-w-[4.25rem] flex-1 animate-flip items-center justify-center rounded-xl bg-gold font-display text-5xl text-ink sm:text-6xl"
          >
            {letter}
          </span>
        ))}
      </p>
      <span aria-hidden className="bulbs bottom-2.5" />
      <span aria-hidden className="bulbs-alt bottom-2.5" />
    </div>
  );
}
