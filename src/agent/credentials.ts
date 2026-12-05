import { create } from "zustand";

/**
 * Session-only xAI key. Not written to localStorage, project snapshots, or the repo.
 * This is not an official xAI integration.
 */
interface GrokConfigState {
  apiKey: string;
  model: string;
  setApiKey: (v: string) => void;
  setModel: (v: string) => void;
}

export const useGrokConfig = create<GrokConfigState>((set) => ({
  apiKey: "",
  model: "",
  setApiKey: (apiKey) => set({ apiKey }),
  setModel: (model) => set({ model }),
}));
