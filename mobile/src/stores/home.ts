// Which of Home's top tabs is open (App Flow §16.1): remembered while the app is in use, not saved.
// Leaving the app (home button, app switcher, Back out of it) resets it, so the app always comes
// back on Posts: on Android the JavaScript often outlives the screen, so a "cold start" from the
// launcher can be the same process, still on The Ocean (found on UAT 2026-11-03).
import { create } from 'zustand';

export type HomeSection = 'posts' | 'stories' | 'ocean' | 'shops';

export const useHomeSection = create<{ section: HomeSection; setSection: (section: HomeSection) => void }>((set) => ({
  section: 'posts',
  setSection: (section) => set({ section }),
}));
