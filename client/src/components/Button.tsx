import type { ButtonHTMLAttributes } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'go';
  size?: 'sm' | 'md' | 'lg';
}

const VARIANTS = {
  primary: 'bg-gold text-ink',
  secondary: 'bg-cream text-ink',
  // The one that starts the match, among choices that are gold when chosen.
  go: 'bg-emerald text-white',
};

const SIZES = {
  sm: 'min-h-[max(2.75rem,48px)] px-4 text-lg wide:px-5 wide:text-xl short:px-3',
  md: 'min-h-[max(3.5rem,48px)] px-6 text-2xl wide:px-8',
  lg: 'min-h-[max(4.25rem,48px)] px-10 text-3xl',
};

export function Button({ variant = 'primary', size = 'md', className = '', ...props }: Props) {
  return (
    <button
      type="button"
      className={`pop pop-press rounded-2xl font-display leading-tight disabled:bg-lilac disabled:text-plum ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    />
  );
}
