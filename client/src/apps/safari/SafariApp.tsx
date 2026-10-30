import { useEffect, useReducer, useState } from "react";
import { createPortal } from "react-dom";
import { useToolbarSlot } from "@/os/Window/toolbarSlot";
import { useSettingsStore } from "@/store/settings";
import { useWindowsStore } from "@/store/windows";
import type { AppProps } from "../registry";
import { useBookmarks, useBrowserHistory } from "./browserStore";
import { GithubPage } from "./pages/GithubPage";
import { LinkedinPage } from "./pages/linkedin/LinkedinPage";
import { StartPage } from "./pages/StartPage";
import { WebPage, type PageInfo } from "./pages/WebPage";
import { YoutubePage } from "./pages/YoutubePage";
import { SafariToolbar } from "./SafariToolbar";
import { normalizeAddress, resolveInput, siteFor, tabTitle, youtubeId } from "./sites";
import { TabBar } from "./TabBar";
import { activeTab, currentUrl, initialTabs, tabDomId, tabsReducer } from "./tabs";

function decodeRoute(route: string[]): string | null {
  if (!route[0]) return null;
  try {
    return normalizeAddress(decodeURIComponent(route[0]));
  } catch {
    return null;
  }
}

/**
 * Safari du bureau, vrai navigateur (API v1.9 §6 nonies) : onglets avec chacun son historique, barre d'adresse et
 * de recherche (Bing), favoris, historique de session ; vrais sites dans une iframe sandboxée après vérification ;
 * pages GitHub / LinkedIn / YouTube construites par le portfolio, prioritaires.
 */
export default function SafariApp({ windowId, route }: AppProps) {
  const setRoute = useWindowsStore((s) => s.setRoute);
  const vanity = useSettingsStore((s) => s.settings.linkedin.vanity);
  const toolbarSlot = useToolbarSlot();
  const routeUrl = decodeRoute(route);
  const [state, dispatch] = useReducer(tabsReducer, routeUrl, initialTabs);
  const tab = activeTab(state);
  const current = currentUrl(tab);
  const site = siteFor(current, vanity);
  const pageKey = `${tab.id}-${tab.index}-${tab.reload}`;
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  // Résultat de /api/browser/check par adresse demandée : URL finale (affichée) et titre de la page.
  const [pages, setPages] = useState<Record<string, PageInfo>>({});
  const bookmarks = useBookmarks((s) => s.bookmarks);
  const toggleBookmark = useBookmarks((s) => s.toggle);
  const record = useBrowserHistory((s) => s.record);

  const displayUrl = current ? (pages[current]?.finalUrl ?? current) : null;
  const titleOf = (url: string | null) => tabTitle(url, url ? pages[url]?.title : null);

  // Lien du site ouvert alors que Safari est déjà ouvert : nouvel onglet (ou l'onglet vide actuel), comme Safari.
  const [lastRouteUrl, setLastRouteUrl] = useState(routeUrl);
  if (routeUrl !== lastRouteUrl) {
    setLastRouteUrl(routeUrl);
    if (routeUrl && current !== routeUrl) {
      dispatch(current === null ? { type: "navigate", url: routeUrl } : { type: "new", url: routeUrl });
    }
  }

  // L'adresse de l'onglet actif est reportée dans l'URL du site (#/safari/…).
  useEffect(() => {
    setRoute(windowId, current ? [encodeURIComponent(current)] : []);
  }, [current, setRoute, windowId]);

  // Historique de session : pages spéciales tout de suite, vrais sites une fois vérifiés (titre connu).
  useEffect(() => {
    if (current && site !== "web") record({ url: current, title: tabTitle(current) });
  }, [current, site, record]);

  // Rappels de WebPage : lus via une ref côté page, leur identité peut changer à chaque rendu.
  const onLoadingChange = (value: boolean) => setLoadingKey((key) => (value ? pageKey : key === pageKey ? null : key));
  const onResolved = (info: PageInfo) => {
    if (!current) return;
    setPages((all) => ({ ...all, [current]: info }));
    record({ url: info.finalUrl, title: tabTitle(info.finalUrl, info.title) });
  };

  const navigate = (url: string | null) => dispatch({ type: "navigate", url });

  const toolbar = (
    <SafariToolbar
      key={pageKey}
      url={displayUrl}
      loading={loadingKey === pageKey}
      canBack={tab.index > 0}
      canForward={tab.index < tab.stack.length - 1}
      onBack={() => dispatch({ type: "go", delta: -1 })}
      onForward={() => dispatch({ type: "go", delta: 1 })}
      onSubmit={(input) => {
        const url = resolveInput(input);
        if (url) navigate(url);
      }}
      onReload={() => dispatch({ type: "reload" })}
      onNewTab={() => dispatch({ type: "new" })}
      bookmarked={displayUrl ? bookmarks.some((b) => b.url === displayUrl) : null}
      onToggleBookmark={() => displayUrl && toggleBookmark({ url: displayUrl, title: titleOf(current) })}
    />
  );

  return (
    <div className="@container/safari flex h-full flex-col bg-mac-window" data-testid="safari-app" data-site={site}>
      {toolbarSlot ? (
        createPortal(toolbar, toolbarSlot)
      ) : (
        <div className="flex h-12 shrink-0 items-center border-b border-white/[0.07] pl-2 select-none">{toolbar}</div>
      )}
      {state.tabs.length > 1 && (
        <TabBar
          windowId={windowId}
          tabs={state.tabs}
          activeId={state.activeId}
          titleOf={titleOf}
          onSelect={(id) => dispatch({ type: "select", id })}
          onClose={(id) => dispatch({ type: "close", id })}
        />
      )}
      <div
        className="relative min-h-0 flex-1"
        key={pageKey}
        {...(state.tabs.length > 1 ? { role: "tabpanel", "aria-labelledby": tabDomId(windowId, tab.id) } : {})}
      >
        {site === "start" && <StartPage onOpen={navigate} />}
        {site === "github" && <GithubPage url={current ?? ""} />}
        {site === "linkedin" && <LinkedinPage />}
        {site === "youtube" && current && <YoutubePage id={youtubeId(current) ?? ""} url={current} />}
        {site === "web" && current && (
          <WebPage url={current} onLoadingChange={onLoadingChange} onResolved={onResolved} />
        )}
      </div>
    </div>
  );
}
