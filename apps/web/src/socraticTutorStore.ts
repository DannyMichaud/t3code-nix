import type { SocraticTargetMastery } from "@t3tools/shared/socraticTutor";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";

interface SocraticTutorStoreState {
  targetMastery: SocraticTargetMastery;
  setTargetMastery: (target: SocraticTargetMastery) => void;
  autoOpenedThreadKeys: Record<string, true>;
  markMasteryAutoOpened: (threadKey: string) => void;
}

export const useSocraticTutorStore = create<SocraticTutorStoreState>()(
  persist(
    (set) => ({
      targetMastery: 4,
      setTargetMastery: (targetMastery) => set({ targetMastery }),
      autoOpenedThreadKeys: {},
      markMasteryAutoOpened: (threadKey) =>
        set((state) =>
          state.autoOpenedThreadKeys[threadKey]
            ? state
            : { autoOpenedThreadKeys: { ...state.autoOpenedThreadKeys, [threadKey]: true } },
        ),
    }),
    {
      name: "t3code:socratic-tutor:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: (state) => ({ targetMastery: state.targetMastery }),
    },
  ),
);
