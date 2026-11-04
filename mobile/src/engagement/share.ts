// Share and Copy link (App Flow §7.3, §8.2; BR-FD-06). Share opens the phone's share sheet with
// "{username} on Jamii Air: {shareUrl}"; Copy link puts the link on the clipboard with a toast.
// The link opens the post or profile in the app, else a landing page with store links (Plan 2.9).
import type { TFunction } from 'i18next';
import { Share } from 'react-native';
import { track } from '@/analytics';
import { showToast } from '@/components/Toast';
import { nativeModuleAvailable } from '@/native/available';

/** The phone's share sheet. Dismissing it is not an error. */
export async function shareLink(message: string): Promise<void> {
  try {
    await Share.share({ message });
  } catch {
    // The sheet could not open (rare); nothing was shared and there is nothing to fix.
  }
}

export function sharePost(post: { shareUrl: string; author: { username: string } }, t: TFunction): Promise<void> {
  track('share_tapped', { from: 'post' });
  return shareLink(t('share.post', { username: post.author.username, url: post.shareUrl }));
}

/**
 * Copy a link and say so. expo-clipboard is a native module that dev builds made before task 3.9
 * do not have: it is loaded only when its native side is there (src/native/available.ts), and
 * otherwise the share sheet (which offers Copy) stands in.
 */
export async function copyLink(url: string, t: TFunction): Promise<void> {
  if (!(await copyText(url, t('share.copied')))) await shareLink(url);
}

/** Copies text and toasts `done`; false when the clipboard's native side is not in this build. */
export async function copyText(text: string, done: string): Promise<boolean> {
  let clipboard: typeof import('expo-clipboard') | undefined;
  if (nativeModuleAvailable('ExpoClipboard')) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      clipboard = require('expo-clipboard') as typeof import('expo-clipboard') | undefined;
    } catch {
      clipboard = undefined;
    }
  }
  if (!clipboard) return false;
  await clipboard.setStringAsync(text);
  showToast(done);
  return true;
}
