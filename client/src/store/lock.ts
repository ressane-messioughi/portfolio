import { create } from "zustand";

/** Écran verrouillé décoratif (commande `system lock`) : aucun mot de passe, un clic ou une touche déverrouille. */
export const useLockStore = create<{ locked: boolean; lock: () => void; unlock: () => void }>()((set) => ({
  locked: false,
  lock: () => set({ locked: true }),
  unlock: () => set({ locked: false }),
}));
