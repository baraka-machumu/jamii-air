// Stories (App Flow §16.3; BR-ST-01…08, Kidili K3.4): the tray on Home's Stories tab, one person's
// stories in the viewer, the author's viewers list, and the calls the viewer makes. The tray is
// also where rings on avatars come from (useStoryRing): people you follow with a story are in it,
// unseen or seen. A profile you do not follow asks for that person's stories instead.
import { type QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, call } from './client';
import type { components } from './schema';

export type StoryTrayItem = components['schemas']['StoryTrayItem'];
export type Story = components['schemas']['Story'];
export type StoryViewer = components['schemas']['StoryViewer'];

export const storyTrayKey = ['stories', 'tray'] as const;
export const userStoriesKey = (userId: string) => ['stories', 'user', userId] as const;
export const storyViewersKey = (storyId: string) => ['stories', 'viewers', storyId] as const;

export function useStoryTray(enabled = true) {
  return useQuery({
    queryKey: storyTrayKey,
    queryFn: async ({ signal }) => (await call(api.GET('/api/v1/stories', { signal }))).items,
    enabled,
  });
}

/** One person's live stories, oldest first; empty when there are none you may see. */
export function useUserStories(userId: string | undefined) {
  return useQuery({
    queryKey: userStoriesKey(userId ?? ''),
    queryFn: async ({ signal }) => (await call(api.GET('/api/v1/users/{id}/stories', { params: { path: { id: userId! } }, signal }))).items,
    enabled: !!userId,
  });
}

export function useStoryViewers(storyId: string) {
  return useInfiniteQuery({
    queryKey: storyViewersKey(storyId),
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/stories/{id}/viewers', {
      params: { path: { id: storyId }, query: { cursor: pageParam, limit: 30 } }, signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export type Ring = 'unseen' | 'seen' | null;

/**
 * The ring on someone's avatar (BR-ST-04): purple while they have a story you have not seen, grey
 * once you have seen them all, none without one. From the tray, which holds you and the people you
 * follow; `stories` (a profile's own query) covers anyone else.
 */
export function useStoryRing(userId: string | undefined, stories?: Story[]): Ring {
  // Reads the tray without fetching it (every post card has a ring): Home loads it once.
  const tray = useStoryTray(false).data;
  if (!userId) return null;
  const row = tray?.find((item) => item.author.id === userId);
  if (row && row.storyCount > 0) return row.unseenCount > 0 ? 'unseen' : 'seen';
  if (stories && stories.length > 0) return stories.some((s) => !s.viewedByMe && !s.isMine) ? 'unseen' : 'seen';
  return null;
}

/** Stories already told as seen this session (the server counts each person once anyway). */
const told = new Set<string>();

export function resetStoryViews(): void {
  told.clear();
}

/**
 * The viewer has shown a story: tell the server once, and mark it seen in the caches at once, so
 * the tray's ring turns grey without a refetch. Best-effort, like an Ocean view.
 */
export async function markStorySeen(queryClient: QueryClient, story: Story): Promise<void> {
  if (story.viewedByMe || story.isMine || told.has(story.id)) return;
  told.add(story.id);
  queryClient.setQueryData<Story[]>(userStoriesKey(story.author.id), (list) =>
    list?.map((s) => (s.id === story.id ? { ...s, viewedByMe: true } : s)));
  queryClient.setQueryData<StoryTrayItem[]>(storyTrayKey, (tray) =>
    tray?.map((row) => (row.author.id === story.author.id ? { ...row, unseenCount: Math.max(0, row.unseenCount - 1) } : row)));
  try {
    await call(api.POST('/api/v1/stories/{id}/view', { params: { path: { id: story.id } } }));
  } catch {
    told.delete(story.id);
  }
}

/** Like or unlike; the heart changes at once and goes back if the call fails. */
export async function setStoryLike(queryClient: QueryClient, story: Story, liked: boolean): Promise<void> {
  const patch = (value: boolean) => queryClient.setQueryData<Story[]>(userStoriesKey(story.author.id), (list) =>
    list?.map((s) => (s.id === story.id ? { ...s, likedByMe: value, viewedByMe: true } : s)));
  patch(liked);
  try {
    const path = { params: { path: { id: story.id } } };
    await call(liked ? api.PUT('/api/v1/stories/{id}/like', path) : api.DELETE('/api/v1/stories/{id}/like', path));
  } catch (error) {
    patch(!liked);
    throw error;
  }
}

export async function deleteStory(queryClient: QueryClient, story: Story): Promise<void> {
  await call(api.DELETE('/api/v1/stories/{id}', { params: { path: { id: story.id } } }));
  queryClient.setQueryData<Story[]>(userStoriesKey(story.author.id), (list) => list?.filter((s) => s.id !== story.id));
  void queryClient.invalidateQueries({ queryKey: storyTrayKey });
}
