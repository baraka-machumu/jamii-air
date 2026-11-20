// Table primitives for the portal's lists (reports, users, invites, audit log, admins). Plain
// semantic markup: a real `<table>` is what a screen reader navigates by row and column, and the
// portal's lists are tabular data, not cards.
//
// The list scrolls with the page, never inside a box of its own. A fixed-height box (it used to be
// 70 % of the window) cut rows off at its bottom edge and hid the first one under its own header,
// so a moderator could not see what was there. The header row sticks under the top bar instead, on
// screens wide enough for the whole table; on narrower ones the table scrolls sideways in its card
// and the header scrolls with the rows, which is the price of seeing every column.
import type { ComponentProps, MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { cn } from '@/lib/utils';

export function Table({ className, ...props }: ComponentProps<'table'>) {
  return (
    // The margin a screen passes is for the card, not the table inside it.
    <div className={cn('overflow-x-auto rounded-xl border bg-card shadow-card xl:overflow-x-clip', className)}>
      <table
        className={cn(
          'w-full border-collapse text-left',
          '[&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-brand-soft/50',
          '[&_tbody_tr:last-child_td]:border-0 [&_tbody_tr:last-child_th]:border-0',
        )}
        {...props}
      />
    </div>
  );
}

export function Th({ className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      className={cn(
        // Sticks below the 3.5 rem top bar; only takes effect where the card does not scroll sideways (xl).
        'top-14 z-10 border-b bg-secondary px-4 py-3 text-[0.6875rem] font-semibold tracking-wider xl:sticky',
        'text-muted-foreground uppercase whitespace-nowrap',
        'first:rounded-tl-xl last:rounded-tr-xl',
        className,
      )}
      {...props}
    />
  );
}

export function Tr({ className, ...props }: ComponentProps<'tr'>) {
  return <tr className={cn('transition-colors hover:bg-brand-soft/50', className)} {...props} />;
}

/**
 * A row that opens a page when any part of it is clicked. The row still carries a real link in
 * one of its cells: that link is what the keyboard, a screen reader and a middle-click use. A click
 * on another link or a button inside the row does what that control says, not this.
 */
export function LinkRow({ to, className, ...props }: ComponentProps<'tr'> & { to: string }) {
  const navigate = useNavigate();
  const onClick = (event: MouseEvent<HTMLTableRowElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('a, button, input, select, textarea, label')) return;
    // Selecting text to copy (a username, an email) is not a request to leave the page.
    if (window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey) { window.open(to, '_blank', 'noopener'); return; }
    void navigate(to);
  };
  return (
    <tr
      className={cn('cursor-pointer transition-colors focus-within:bg-brand-soft/60 hover:bg-brand-soft/50', className)}
      onClick={onClick}
      {...props}
    />
  );
}

export function Td({ className, ...props }: ComponentProps<'td'>) {
  return <td className={cn('border-b px-4 py-3.5 align-middle', className)} {...props} />;
}
