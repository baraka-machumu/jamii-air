// A person's, room's or product's picture, or their initials on a tinted squircle when there is no
// picture (Baraza, Design Brief 16.2–16.3). The tone is chosen from the name, so the same account
// always gets the same colour and two accounts side by side are told apart at a glance - which a
// row of identical grey circles never did. The four tones are the app's `avatarTones`.
import { cn } from '@/lib/utils';

const TONES = [
  'bg-[#e4dcf7] text-[#5b2ebf] dark:bg-[#2a2340] dark:text-[#c9b8f5]',
  'bg-[#d5ebe8] text-[#0b5e57] dark:bg-[#143a37] dark:text-[#2dd4bf]',
  'bg-[#f4e4c2] text-[#7a4f00] dark:bg-[#3a2e14] dark:text-[#f2c86b]',
  'bg-[#f8e9e1] text-[#9a4120] dark:bg-[#3a241b] dark:text-[#f08a5d]',
];

const SIZES = {
  sm: 'size-8 text-xs rounded-[0.6rem]',
  md: 'size-10 text-sm rounded-xl',
  lg: 'size-14 text-lg rounded-2xl',
} as const;

function toneFor(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return TONES[Math.abs(hash) % TONES.length]!;
}

/** Up to two letters: the first of the first two words, or the first two of a single word. */
function initials(name: string): string {
  const words = name.replace(/^@/, '').split(/[\s._-]+/).filter(Boolean);
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
  return (words[0] ?? '?').slice(0, 2).toUpperCase();
}

export function Avatar({ src, name, size = 'sm', round = false, className }: {
  src?: string | null;
  /** What the initials and the tone come from: a display name, a username or a room name. */
  name: string;
  size?: keyof typeof SIZES;
  /** People in a list read as people with a round avatar; things (rooms, products) stay square. */
  round?: boolean;
  className?: string;
}) {
  const shape = cn(SIZES[size], round && 'rounded-full', 'shrink-0');
  if (src) return <img src={src} alt="" className={cn(shape, 'object-cover', className)} />;
  return (
    <span aria-hidden="true" className={cn(shape, 'grid place-items-center font-display font-extrabold', toneFor(name), className)}>
      {initials(name)}
    </span>
  );
}
