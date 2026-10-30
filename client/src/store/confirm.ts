import { create } from "zustand";

export type ConfirmRequest = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

type ConfirmState = {
  request: (ConfirmRequest & { resolve: (ok: boolean) => void }) | null;
  answer: (ok: boolean) => void;
};

export const useConfirmStore = create<ConfirmState>()((set, get) => ({
  request: null,
  answer: (ok) => {
    const current = get().request;
    set({ request: null });
    current?.resolve(ok);
  },
}));

/** Boîte de confirmation asynchrone : `if (await confirmDialog({...})) …`. */
export function confirmDialog(request: ConfirmRequest): Promise<boolean> {
  useConfirmStore.getState().request?.resolve(false);
  return new Promise<boolean>((resolve) => {
    useConfirmStore.setState({ request: { ...request, resolve } });
  });
}
