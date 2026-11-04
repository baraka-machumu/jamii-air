// Posting in an Udaku room (App Flow §16.6 step 5; BR-UD-02/05): the host's text, photos (made
// upright and ≤ 2048 px), one video, or a poll. Media is uploaded with purpose ROOM_POST, then
// POST /rooms/:id/posts with an Idempotency-Key, so a retry after a dropped connection is the same
// post. The room's posts are refetched; a photo or video post shows "Processing…" to the host
// until the server is done, then reaches the members.
import type { QueryClient } from '@tanstack/react-query';
import { api, call } from '@/api/client';
import { refreshRoomLists, roomPostsKey } from '@/api/rooms';
import type { PickedImage, PickedVideo } from '@/media/pickImage';
import { type OnProgress, prepareImage, uploadImage, uploadVideo } from '@/media/upload';

export type RoomPostDraft =
  | { kind: 'TEXT'; body: string }
  | { kind: 'PHOTO'; body: string; photos: PickedImage[] }
  | { kind: 'VIDEO'; body: string; video: PickedVideo }
  | { kind: 'POLL'; body: string; options: string[] };

export function newPostKey(): string {
  return `room-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Uploads what the draft carries and creates the post; `key` is kept by the caller for a retry. */
export async function sendRoomPost(queryClient: QueryClient, roomId: string, draft: RoomPostDraft, key: string,
  onProgress?: OnProgress): Promise<void> {
  let mediaIds: string[] = [];
  if (draft.kind === 'PHOTO') {
    for (const [i, photo] of draft.photos.entries()) {
      const prepared = await prepareImage(photo.uri, photo.width, photo.height);
      mediaIds.push(await uploadImage(prepared, 'ROOM_POST', {
        onProgress: (fraction) => onProgress?.((i + fraction) / draft.photos.length),
      }));
    }
  } else if (draft.kind === 'VIDEO') {
    mediaIds = [await uploadVideo({ uri: draft.video.uri, mimeType: draft.video.mimeType }, { onProgress, purpose: 'ROOM_POST' })];
  }

  const body = draft.body.trim();
  await call(api.POST('/api/v1/rooms/{id}/posts', {
    params: { path: { id: roomId } },
    headers: { 'Idempotency-Key': key },
    body: {
      kind: draft.kind,
      ...(body && { body }),
      ...(mediaIds.length > 0 && { mediaIds }),
      ...(draft.kind === 'POLL' && { pollOptions: draft.options.map((o) => o.trim()).filter(Boolean) }),
    },
  }));
  await queryClient.invalidateQueries({ queryKey: roomPostsKey(roomId) });
  refreshRoomLists(queryClient);
}
