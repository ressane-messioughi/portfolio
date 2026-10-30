import { create } from "zustand";
import { fetchInbox } from "@/api/chat";
import { usePolling } from "@/hooks/usePolling";
import { useIsAuthenticated } from "@/store/auth";

/** Délai (ms) du rafraîchissement du badge admin quand la section Chat n'est pas affichée. */
export const ADMIN_BADGE_POLL_MS = 30000;

type AdminChatState = {
  /** Messages visiteur non lus, toutes conversations (badge Dock « Réglages » et section Chat). */
  unreadTotal: number;
  /** Vrai quand la section Admin > Chat est affichée (elle rafraîchit déjà la liste toutes les 10 s). */
  inboxOpen: boolean;
  setUnreadTotal: (value: number) => void;
  setInboxOpen: (open: boolean) => void;
};

export const useAdminChatStore = create<AdminChatState>()((set) => ({
  unreadTotal: 0,
  inboxOpen: false,
  setUnreadTotal: (unreadTotal) => set({ unreadTotal }),
  setInboxOpen: (inboxOpen) => set({ inboxOpen }),
}));

/** Monté dans App : badge des non-lus admin toutes les 30 s (seulement connecté, onglet visible). */
export function useAdminChatBadge(): void {
  const authenticated = useIsAuthenticated();
  const inboxOpen = useAdminChatStore((s) => s.inboxOpen);
  const setUnreadTotal = useAdminChatStore((s) => s.setUnreadTotal);
  usePolling(
    async (signal) => {
      try {
        const inbox = await fetchInbox(signal, 1);
        setUnreadTotal(inbox.unreadTotal);
      } catch {
        // Badge non critique : on réessaiera au prochain tour.
      }
    },
    ADMIN_BADGE_POLL_MS,
    { enabled: authenticated && !inboxOpen },
  );
}
