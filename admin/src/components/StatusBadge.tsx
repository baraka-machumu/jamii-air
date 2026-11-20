// A status, as words with a tint and a dot beside them. The words come from src/lib/status.ts and
// carry the meaning; the tint only groups rows at a glance, and the border gives the badge an edge
// that survives a greyscale print.
import { statusLabel, statusTone, type Tone } from '@/lib/status';
import { cn } from '@/lib/utils';

const TONES: Record<Tone, string> = {
  neutral: 'border-border bg-secondary text-muted-foreground before:bg-muted-foreground/60',
  attention: 'border-warning/30 bg-amber-soft text-warning before:bg-warning',
  progress: 'border-info/30 bg-info/10 text-info before:bg-info',
  stopped: 'border-destructive/30 bg-destructive/10 text-destructive before:bg-destructive',
  done: 'border-success/30 bg-success/10 text-success before:bg-success',
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        'before:size-1.5 before:shrink-0 before:rounded-full',
        TONES[statusTone(status)],
        className,
      )}
    >
      {statusLabel(status)}
    </span>
  );
}
