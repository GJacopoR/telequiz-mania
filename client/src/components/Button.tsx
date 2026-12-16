import type { ButtonHTMLAttributes } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
  size?: 'sm' | 'md' | 'lg';
}

const VARIANTS = {
  primary: 'bg-gold',
  secondary: 'bg-cream',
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
      className={`pop pop-press rounded-2xl font-display leading-tight text-ink disabled:bg-lilac disabled:text-plum ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    />
  );
}
