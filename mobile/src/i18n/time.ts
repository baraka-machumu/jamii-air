// Relative times on posts and comments (Design Brief §9, §16.14): "just now", "5m", "2h", "3d", "2w"
// as people write them, not "2 w" / "sasa hivi", "dak 5", "saa 2", "siku 3", "wiki 2"; older than
// 4 weeks: the date.
const UNITS = [
  { max: 60 * 60, size: 60, en: 'm', sw: 'dak' },
  { max: 24 * 60 * 60, size: 60 * 60, en: 'h', sw: 'saa' },
  { max: 7 * 24 * 60 * 60, size: 24 * 60 * 60, en: 'd', sw: 'siku' },
  { max: 28 * 24 * 60 * 60, size: 7 * 24 * 60 * 60, en: 'w', sw: 'wiki' },
];

export function formatRelative(iso: string, language: string, now = Date.now()): string {
  const date = new Date(iso);
  const seconds = Math.max(0, Math.floor((now - date.getTime()) / 1000));
  if (seconds < 60) return language === 'sw' ? 'sasa hivi' : 'just now';
  const unit = UNITS.find((u) => seconds < u.max);
  if (!unit) {
    const sameYear = date.getFullYear() === new Date(now).getFullYear();
    return date.toLocaleDateString(language, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
  }
  const value = Math.floor(seconds / unit.size);
  return language === 'sw' ? `${unit.sw} ${value}` : `${value}${unit.en}`;
}

/** A chat message's time, "14:05" (24-hour, as East Africa reads it). */
export function formatTime(iso: string, language: string): string {
  return new Date(iso).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', hour12: false });
}

/** A chat's day chip (App Flow §16.7 step 2): "Today", "Yesterday", or the date. */
export function formatDay(iso: string, language: string, now = Date.now()): string {
  const date = new Date(iso);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(new Date(now)) - start(date)) / 86_400_000);
  if (days === 0) return language === 'sw' ? 'Leo' : 'Today';
  if (days === 1) return language === 'sw' ? 'Jana' : 'Yesterday';
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(language, { weekday: days < 7 ? 'long' : undefined, day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}
