/** Onglets de Safari : chacun a son propre historique (précédent / suivant). Logique pure, testable. */
export type SafariTab = { id: number; stack: (string | null)[]; index: number; reload: number };
export type TabsState = { tabs: SafariTab[]; activeId: number; nextId: number };

export type TabsAction =
  | { type: "navigate"; url: string | null }
  | { type: "go"; delta: number }
  | { type: "reload" }
  | { type: "new"; url?: string | null }
  | { type: "close"; id: number }
  | { type: "select"; id: number }
  | { type: "selectOffset"; delta: number };

export const MAX_TABS = 12;

export const currentUrl = (tab: SafariTab): string | null => tab.stack[tab.index] ?? null;

export function initialTabs(url: string | null): TabsState {
  return { tabs: [{ id: 1, stack: [url], index: 0, reload: 0 }], activeId: 1, nextId: 2 };
}

export function activeTab(state: TabsState): SafariTab {
  return state.tabs.find((tab) => tab.id === state.activeId) ?? state.tabs[0];
}

const updateActive = (state: TabsState, update: (tab: SafariTab) => SafariTab): TabsState => ({
  ...state,
  tabs: state.tabs.map((tab) => (tab.id === state.activeId ? update(tab) : tab)),
});

export function tabsReducer(state: TabsState, action: TabsAction): TabsState {
  switch (action.type) {
    case "navigate":
      return updateActive(state, (tab) => {
        if (currentUrl(tab) === action.url) return { ...tab, reload: tab.reload + 1 };
        const stack = [...tab.stack.slice(0, tab.index + 1), action.url];
        return { ...tab, stack, index: stack.length - 1 };
      });
    case "go":
      return updateActive(state, (tab) => ({
        ...tab,
        index: Math.min(tab.stack.length - 1, Math.max(0, tab.index + action.delta)),
      }));
    case "reload":
      return updateActive(state, (tab) => ({ ...tab, reload: tab.reload + 1 }));
    case "new": {
      if (state.tabs.length >= MAX_TABS) return state;
      const tab = { id: state.nextId, stack: [action.url ?? null], index: 0, reload: 0 };
      return { tabs: [...state.tabs, tab], activeId: tab.id, nextId: state.nextId + 1 };
    }
    case "close": {
      const position = state.tabs.findIndex((tab) => tab.id === action.id);
      if (position < 0) return state;
      // Dernier onglet fermé : Safari garde une page de démarrage vide.
      if (state.tabs.length === 1) {
        const tab = { id: state.nextId, stack: [null], index: 0, reload: 0 };
        return { tabs: [tab], activeId: tab.id, nextId: state.nextId + 1 };
      }
      const tabs = state.tabs.filter((tab) => tab.id !== action.id);
      const activeId = state.activeId === action.id ? tabs[Math.min(position, tabs.length - 1)].id : state.activeId;
      return { ...state, tabs, activeId };
    }
    case "select":
      return state.tabs.some((tab) => tab.id === action.id) ? { ...state, activeId: action.id } : state;
    case "selectOffset": {
      const position = state.tabs.findIndex((tab) => tab.id === state.activeId);
      const next = (position + action.delta + state.tabs.length) % state.tabs.length;
      return { ...state, activeId: state.tabs[next].id };
    }
  }
}

/** id DOM d'un onglet (référencé par le panneau `tabpanel`). */
export const tabDomId = (windowId: string, id: number) => `safari-tab-${windowId}-${id}`;
