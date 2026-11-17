// The actions a moderator takes (App Flow §15.4 steps 3a-3c, §15.5). They are collected here
// rather than beside each screen because the same four actions are reached from two places: a
// report's detail page and the user's or post's own page.
//
// Every one of them takes a reason note - the server requires it (`fn__require_note`) and the note
// is what the audit log shows later - and hiding or suspending from a report can close that report
// in the same call (`reportId`), which is what App Flow §15.4 step 3a means by "report can be
// marked Resolved in the same dialog".
//
// After any of them the whole `['admin']` query namespace is invalidated rather than the one list
// that was on screen: a single suspension changes the user's status, the report queue, the
// dashboard's attention tiles, the user's post grid and the audit log at once, and enumerating
// those is a list that silently rots as screens are added.
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { api, call } from '@/api/client';

export interface NoteInput {
  note: string;
  /** Set when the action is taken from a report, to close it in the same call. */
  reportId?: string;
}

/** What each action does on the server, by the name the screens use. */
const ACTIONS = {
  hidePost: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/posts/{id}/hide', { params: { path: { id } }, body })),
  unhidePost: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/posts/{id}/unhide', { params: { path: { id } }, body })),
  hideComment: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/comments/{id}/hide', { params: { path: { id } }, body })),
  unhideComment: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/comments/{id}/unhide', { params: { path: { id } }, body })),
  // BR-ST-08: a story is removed for good; it would have ended within a day anyway.
  // BR-CH-08: a reported message is deleted for both people.
  removeMessage: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/messages/{id}/remove', { params: { path: { id } }, body })),
  removeStory: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/stories/{id}/remove', { params: { path: { id } }, body })),
  // BR-UD-09: a room post is hidden from its members (its host sees the note as the reason); a room
  // is closed, and reopened. BR-UD-11: the verified mark, on a room or an account, is a note alone.
  hideRoomPost: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/room-posts/{id}/hide', { params: { path: { id } }, body })),
  unhideRoomPost: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/room-posts/{id}/unhide', { params: { path: { id } }, body })),
  closeRoom: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/rooms/{id}/close', { params: { path: { id } }, body })),
  reopenRoom: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/rooms/{id}/reopen', { params: { path: { id } }, body })),
  verifyRoom: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/rooms/{id}/verify', { params: { path: { id } }, body: { note: body.note } })),
  unverifyRoom: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/rooms/{id}/unverify', { params: { path: { id } }, body: { note: body.note } })),
  verifyUser: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/users/{id}/verify', { params: { path: { id } }, body: { note: body.note } })),
  unverifyUser: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/users/{id}/unverify', { params: { path: { id } }, body: { note: body.note } })),
  suspendUser: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/users/{id}/suspend', { params: { path: { id } }, body })),
  reinstateUser: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/users/{id}/reinstate', { params: { path: { id } }, body })),
  // BR-SH-03: a seller application is approved or rejected (the note is the reason the applicant
  // reads); an approved seller is suspended (their products hidden) or reinstated. A note alone.
  approveSeller: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/seller-applications/{id}/approve', { params: { path: { id } }, body: { note: body.note } })),
  rejectSeller: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/seller-applications/{id}/reject', { params: { path: { id } }, body: { note: body.note } })),
  suspendSeller: (userId: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/sellers/{userId}/suspend', { params: { path: { userId } }, body: { note: body.note } })),
  reinstateSeller: (userId: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/sellers/{userId}/reinstate', { params: { path: { userId } }, body: { note: body.note } })),
  // BR-SH-15: a product is hidden from Shops (its seller sees the note as the reason) or put back.
  hideProduct: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/products/{id}/hide', { params: { path: { id } }, body })),
  unhideProduct: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/products/{id}/unhide', { params: { path: { id } }, body })),
  // Revoking sessions is not about a report, so the server's body is the note alone.
  revokeSessions: (id: string, body: NoteInput) =>
    call(api.POST('/api/v1/admin/users/{id}/revoke-sessions', { params: { path: { id } }, body: { note: body.note } })),
} as const;

export type ModerationActionName = keyof typeof ACTIONS;

/** Everything a moderation action touches, in one key prefix. */
export const adminKey = ['admin'] as const;

export function useModerationAction(
  action: ModerationActionName,
  targetId: string,
): UseMutationResult<unknown, unknown, NoteInput> {
  const queries = useQueryClient();
  return useMutation({
    // The actions return different shapes and no caller reads them (the invalidation below is
    // what updates the screen), so the result is widened rather than made into a union.
    mutationFn: (input: NoteInput): Promise<unknown> => ACTIONS[action](targetId, input),
    onSuccess: () => queries.invalidateQueries({ queryKey: adminKey }),
  });
}
