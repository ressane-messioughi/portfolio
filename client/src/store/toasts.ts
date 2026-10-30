import { create } from "zustand";

export type ToastTone = "info" | "success" | "error";
/** iconUrl (v1.10, action `notify`) : icône de l'expéditeur, règle U. */
export type Toast = { id: number; title: string; message?: string; tone: ToastTone; iconUrl?: string | null };

type ToastsState = {
  toasts: Toast[];
  push: (toast: Omit<Toast, "id">, durationMs?: number) => number;
  dismiss: (id: number) => void;
};

let counter = 0;

export const useToastsStore = create<ToastsState>()((set, get) => ({
  toasts: [],
  push: (toast, durationMs = 4500) => {
    const id = ++counter;
    set({ toasts: [...get().toasts, { ...toast, id }].slice(-4) });
    if (durationMs > 0) window.setTimeout(() => get().dismiss(id), durationMs);
    return id;
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = {
  info: (title: string, message?: string) => useToastsStore.getState().push({ title, message, tone: "info" }),
  success: (title: string, message?: string) => useToastsStore.getState().push({ title, message, tone: "success" }),
  error: (title: string, message?: string) => useToastsStore.getState().push({ title, message, tone: "error" }, 6500),
};
