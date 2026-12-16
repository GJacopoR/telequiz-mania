export function Logo({ className = '' }: { className?: string }) {
  return (
    <p className={`pop-text font-display leading-none text-white ${className}`}>
      Telequiz <span className="text-gold">Mania</span>
    </p>
  );
}
