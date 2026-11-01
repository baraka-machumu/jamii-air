// Video views in The Ocean (App Flow §16.4 step 3; BR-OC-04). A view is told to the server once a
// video has played for 2 s, and only once per video while the app is open: the server counts each
// person once anyway, so a second call would only spend the viewer's bundle. The count on screen
// takes the server's answer. A view is best-effort: a failure is not worth a toast, and the video
// is simply told again the next time it plays.
import type { QueryClient } from '@tanstack/react-query';
import { api, call } from '@/api/client';
import { type OceanPost, patchPost } from '@/api/posts';

/** Play time after which a video counts as viewed. */
export const VIEW_AFTER_MS = 2000;

/** Posts already told (or being told) this session. */
const told = new Set<string>();

/** Forget everything (sign-out: another account may use the phone next). */
export function resetViews(): void {
  told.clear();
}

export async function recordView(queryClient: QueryClient, postId: string): Promise<void> {
  if (told.has(postId)) return;
  told.add(postId);
  try {
    const result = await call(api.POST('/api/v1/posts/{id}/view', { params: { path: { id: postId } } }));
    patchPost(queryClient, postId, (post) => ('viewCount' in post ? { ...post, viewCount: result.viewCount } as OceanPost : post));
  } catch {
    told.delete(postId);
  }
}
