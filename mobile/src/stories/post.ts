// Posting a story (App Flow §16.3 step 2; BR-ST-01): the photo is made upright and ≤ 2048 px, or
// the video goes as it is, then upload (purpose STORY) → POST /stories with an Idempotency-Key →
// the tray is refreshed until the story is live. It runs in the background: the create screen
// closes at once and the Stories tab shows "Sharing your story…" with a Retry if it fails. A
// retry reuses the uploaded file and the same key, so a story is never posted twice.
import type { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { api, call } from '@/api/client';
import { storyTrayKey } from '@/api/stories';
import { prepareImage, uploadImage, uploadVideo } from '@/media/upload';

export const MAX_STORY_TEXT = 200;

export interface StoryDraft {
  kind: 'IMAGE' | 'VIDEO';
  uri: string;
  width: number;
  height: number;
  mimeType?: string;
  text: string;
  key: string;
  /** Saved once uploaded, so a retry does not upload again. */
  mediaId?: string;
  phase: 'sending' | 'failed';
  progress: number;
}

interface StoryPostingState {
  draft: StoryDraft | null;
  set: (patch: Partial<StoryDraft>) => void;
  start: (draft: Omit<StoryDraft, 'key' | 'phase' | 'progress'>) => void;
  discard: () => void;
}

export const useStoryPosting = create<StoryPostingState>((set) => ({
  draft: null,
  set: (patch) => set((s) => (s.draft ? { draft: { ...s.draft, ...patch } } : s)),
  start: (draft) => set({
    draft: { ...draft, key: `story-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`, phase: 'sending', progress: 0 },
  }),
  discard: () => set({ draft: null }),
}));

/** Sends the draft; resolves when the story is created (still processing on the server). */
export async function runStoryPosting(queryClient: QueryClient): Promise<void> {
  const { set } = useStoryPosting.getState();
  const draft = useStoryPosting.getState().draft;
  if (!draft) return;
  set({ phase: 'sending' });
  try {
    let mediaId = draft.mediaId;
    if (!mediaId) {
      const onProgress = (fraction: number) => set({ progress: fraction });
      mediaId = draft.kind === 'VIDEO'
        ? await uploadVideo({ uri: draft.uri, mimeType: draft.mimeType ?? 'video/mp4' }, { onProgress, purpose: 'STORY' })
        : await uploadImage(await prepareImage(draft.uri, draft.width, draft.height), 'STORY', { onProgress });
      set({ mediaId });
    }
    await call(api.POST('/api/v1/stories', {
      body: { mediaId, text: draft.text.trim() || undefined },
      headers: { 'Idempotency-Key': draft.key },
    }));
    useStoryPosting.getState().discard();
    // It is PROCESSING for a few seconds: the tray shows the spinner ring, then the story.
    await queryClient.invalidateQueries({ queryKey: storyTrayKey });
    for (const delay of [3_000, 6_000, 12_000]) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      const tray = await queryClient.fetchQuery({
        queryKey: storyTrayKey, staleTime: 0,
        queryFn: async () => (await call(api.GET('/api/v1/stories'))).items,
      }).catch(() => undefined);
      if (!tray?.[0]?.processing) return;
    }
  } catch {
    set({ phase: 'failed' });
  }
}
