export function StatusDot({ online }: { online: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-4 w-4 shrink-0 rounded-full border-[3px] border-ink ${online ? 'bg-[#2fd67b]' : 'bg-red'}`}
    />
  );
}
