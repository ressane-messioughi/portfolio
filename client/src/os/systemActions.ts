import type { TerminalSystemOp } from "@/api/types";
import { logout } from "@/api/auth";
import { useLockStore } from "@/store/lock";
import { useThemeStore } from "@/store/theme";
import { useWindowsStore } from "@/store/windows";
import { toggleFullscreen } from "./windowActions";

/** Actions « système » des commandes Terminal (API v1.7 §6 quater), exécutées uniquement par le client. */
export function runSystemOp(op: TerminalSystemOp): string {
  switch (op) {
    case "fullscreen":
      void toggleFullscreen();
      return "Plein écran basculé.";
    case "login":
      useWindowsStore.getState().open("login");
      return "Ouverture de la connexion…";
    case "logout":
      logout();
      return "Session fermée.";
    case "theme-toggle": {
      const { preference, setPreference } = useThemeStore.getState();
      const systemLight = window.matchMedia("(prefers-color-scheme: light)").matches;
      const current = preference === "auto" ? (systemLight ? "light" : "dark") : preference;
      setPreference(current === "dark" ? "light" : "dark");
      return current === "dark" ? "Mode clair activé." : "Mode sombre activé.";
    }
    case "lock":
      useLockStore.getState().lock();
      return "Écran verrouillé.";
  }
}
