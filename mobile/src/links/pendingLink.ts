// Deep links (App Flow §12): https://<domain>/p/{postId}, /u/{username} and /r/{roomId} (the shareUrl paths),
// and jamiiair://p/{postId} (development / fallback). The card page's way back is jamiiair://pay/{attemptId}
// (design §5.3), or jamiiair://pay alone, which opens My orders. The routes have the same paths, so Expo
// Router opens them by itself when the user is signed in. Otherwise the guards show Welcome, and
// the link waits here until log-in or onboarding is over, then opens (src/app/_layout.tsx).
import { create } from 'zustand';

export const APP_SCHEME = 'jamiiair';

const ROUTE = /^\/(p|u|r|pay)\/([^/]+)\/?$/;

/** The app route a link opens ('/p/123', '/u/amina', '/r/456', '/pay/<attempt>'), or null if it is none of those. */
export function linkTarget(url: string): string | null {
  let path = url.trim();
  if (path.toLowerCase().startsWith(`${APP_SCHEME}://`)) path = `/${path.slice(APP_SCHEME.length + 3).replace(/^\/+/, '')}`;
  else if (/^https?:\/\//i.test(path)) path = path.replace(/^https?:\/\/[^/]*/i, '') || '/';
  path = path.split(/[?#]/)[0]!;
  if (/^\/pay\/?$/.test(path)) return '/orders';
  const match = ROUTE.exec(path);
  if (!match) return null;
  try {
    return `/${match[1]}/${encodeURIComponent(decodeURIComponent(match[2]!))}`;
  } catch {
    return null; // a malformed %-escape
  }
}

/** A link that arrived while signed out (or before the session was restored). */
export const usePendingLink = create<{ path: string | null }>(() => ({ path: null }));

export function rememberLink(path: string | null): void {
  usePendingLink.setState({ path });
}
