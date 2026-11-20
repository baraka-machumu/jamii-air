// A styled native `<select>`, not shadcn's Radix one. The portal's selects are short filter lists
// where the OS control is the better one: it is keyboard- and screen-reader-correct for free, it
// does not trap focus inside a table row, and it adds no dependency.
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'h-10 rounded-lg border border-input bg-card px-2.5 shadow-xs transition-colors',
        'hover:border-primary/40 focus-visible:border-primary',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}
