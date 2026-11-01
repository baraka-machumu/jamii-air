// Posts (App Flow §5, §7.4, §8.2): the home feed, The Ocean (§16.4), a profile's grid, your Saved
// posts (BR-FD-13), one post, deleting your own, and the helpers that change or drop one post in every cache.
import { type InfiniteData, type QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, call } from './client';
import { meKey } from './me';
import { peopleKey } from './people';
import type { components } from './schema';

export type Post = components['schemas']['Post'];
export type GridItem = components['schemas']['GridItem'];
export type PostMediaItem = Post['media'][number];
export type OceanPost = components['schemas']['OceanPost'];
type FeedPage = components['schemas']['FeedPage'];
type OceanPage = components['schemas']['OceanPage'];
type GridPage = components['schemas']['GridPage'];
type TagPage = components['schemas']['TagPage'];

export const feedKey = ['feed'] as const;
export const oceanKey = ['ocean'] as const;
export const postKey = (id: string) => ['post', id] as const;
export const gridKey = (username: string) => [...peopleKey, 'grid', username.toLowerCase()] as const;
export const tagKey = (tag: string) => ['tag', tag.toLowerCase()] as const;
export const savedKey = ['saved'] as const;

export const FEED_PAGE = 20;

export function useFeed() {
  return useInfiniteQuery({
    queryKey: feedKey,
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/feed', { params: { query: { cursor: pageParam, limit: FEED_PAGE } }, signal })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** The Ocean (BR-OC-01): every video you may see, newest first. Small pages: each item is a whole video. */
export const OCEAN_PAGE = 10;

export function useOcean() {
  return useInfiniteQuery({
    queryKey: oceanKey,
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/ocean', { params: { query: { cursor: pageParam, limit: OCEAN_PAGE } }, signal })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** One post; shown at once from the feed while the fresh copy loads. */
export function usePost(id: string) {
  const queryClient = useQueryClient();
  return useQuery<Post>({
    queryKey: postKey(id),
    queryFn: ({ signal }) => call(api.GET('/api/v1/posts/{id}', { params: { path: { id } }, signal })),
    placeholderData: (): Post | undefined => queryClient.getQueryData<InfiniteData<FeedPage>>(feedKey)?.pages
      .flatMap((page) => page.items).find((post) => post.id === id),
  });
}

/** One hashtag's posts, newest first (BR-FD-11). */
export function useTagPosts(tag: string) {
  return useInfiniteQuery({
    queryKey: tagKey(tag),
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/tags/{tag}/posts', {
      params: { path: { tag }, query: { cursor: pageParam, limit: 30 } }, signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function useGrid(username: string) {
  return useInfiniteQuery({
    queryKey: gridKey(username),
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/users/{username}/posts', {
      params: { path: { username }, query: { cursor: pageParam, limit: 30 } }, signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** Your Saved posts, most recently saved first (only you ever see them). */
export function useSaved() {
  return useInfiniteQuery({
    queryKey: savedKey,
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/me/saved', { params: { query: { cursor: pageParam, limit: 30 } }, signal })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** Change one post wherever it is cached (feed, The Ocean, post detail). Other posts keep their
 * objects, so only that post's card re-renders. `change` spreads the post it is given, so an
 * Ocean item keeps its own fields (viewCount, followingAuthor). */
export function patchPost(queryClient: QueryClient, id: string, change: (post: Post) => Post): void {
  queryClient.setQueryData<InfiniteData<OceanPage>>(oceanKey, (ocean) => ocean && {
    ...ocean,
    pages: ocean.pages.map((page) => (page.items.some((post) => post.id === id)
      ? { ...page, items: page.items.map((post) => (post.id === id ? change(post) as OceanPost : post)) }
      : page)),
  });
  queryClient.setQueryData<InfiniteData<FeedPage>>(feedKey, (feed) => feed && {
    ...feed,
    pages: feed.pages.map((page) => (page.items.some((post) => post.id === id)
      ? { ...page, items: page.items.map((post) => (post.id === id ? change(post) : post)) }
      : page)),
  });
  queryClient.setQueryData<Post>(postKey(id), (post) => post && change(post));
}

/** A post that is gone (deleted, hidden, or now blocked): out of the feed, grids and detail cache. */
export function forgetPost(queryClient: QueryClient, id: string): void {
  queryClient.setQueryData<InfiniteData<FeedPage>>(feedKey, (feed) => feed && {
    ...feed, pages: feed.pages.map((page) => ({ ...page, items: page.items.filter((post) => post.id !== id) })),
  });
  queryClient.setQueryData<InfiniteData<OceanPage>>(oceanKey, (ocean) => ocean && {
    ...ocean, pages: ocean.pages.map((page) => ({ ...page, items: page.items.filter((post) => post.id !== id) })),
  });
  queryClient.setQueriesData<InfiniteData<GridPage>>({ queryKey: [...peopleKey, 'grid'] }, (grid) => grid && {
    ...grid, pages: grid.pages.map((page) => ({ ...page, items: page.items.filter((item) => item.id !== id) })),
  });
  queryClient.setQueryData<InfiniteData<GridPage>>(savedKey, (saved) => saved && {
    ...saved, pages: saved.pages.map((page) => ({ ...page, items: page.items.filter((item) => item.id !== id) })),
  });
  queryClient.setQueriesData<InfiniteData<TagPage>>({ queryKey: ['tag'] }, (tagged) => tagged && {
    ...tagged, pages: tagged.pages.map((page) => ({ ...page, items: page.items.filter((item) => item.id !== id) })),
  });
  queryClient.removeQueries({ queryKey: postKey(id) });
}

/** Delete your own post (App Flow §7.4): gone from the feed and grids at once, then from the server. */
export function useDeletePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call(api.DELETE('/api/v1/posts/{id}', { params: { path: { id } } })),
    onSuccess: (_data, id) => {
      forgetPost(queryClient, id);
      void queryClient.invalidateQueries({ queryKey: meKey });
    },
  });
}
