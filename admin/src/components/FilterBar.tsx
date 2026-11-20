// The strip of search and filters above a list. Every list used to lay its own out, so the boxes
// sat at different heights from page to page and some floated beside the title; one strip under
// the title keeps them in the same place everywhere.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('mt-5 flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3 shadow-card', className)}>
      {children}
    </div>
  );
}

/** A labelled control in the strip. `grow` is for the search box, which takes the spare width. */
export function FilterField({ id, label, grow, children }: {
  id: string;
  label: string;
  grow?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn(grow && 'min-w-56 flex-1')}>
      <label htmlFor={id} className="block pb-1 text-xs font-semibold text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}
