// What a buyer typed at their last checkout (App Flow §16.8 step 4): the phone, the address and the
// way they paid, so the next checkout starts from them. On the device only (AsyncStorage), and
// forgotten on sign-out (src/app/_layout.tsx): another account may use this phone next.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface CheckoutMemory {
  phone: string;
  address: string;
  region: string;
  landmark: string;
  channel: string | null;
}

const EMPTY: CheckoutMemory = { phone: '', address: '', region: '', landmark: '', channel: null };

export const useCheckoutMemory = create<CheckoutMemory & { remember: (m: Partial<CheckoutMemory>) => void; forget: () => void }>()(persist(
  (set) => ({
    ...EMPTY,
    remember: (m) => set(m),
    forget: () => set(EMPTY),
  }),
  {
    name: 'jamii.checkout',
    version: 1,
    storage: createJSONStorage(() => AsyncStorage),
    partialize: ({ phone, address, region, landmark, channel }) => ({ phone, address, region, landmark, channel }),
  },
));
