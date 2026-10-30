import type { MouseEvent } from "react";
import type { AppDefinition } from "@/apps/registry";
import { useWindowsStore } from "@/store/windows";
import { useLaunchStore } from "./launch";

export const iconFocus =
  "outline-none focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-white";

/** Ouvre une app en mémorisant l'icône touchée (origine de l'animation et retour du focus). */
export function useLaunch() {
  const open = useWindowsStore((s) => s.open);
  const setLaunch = useLaunchStore((s) => s.setLaunch);
  return (app: AppDefinition, event: MouseEvent<HTMLElement>) => {
    const target = event.currentTarget;
    const img = target.querySelector("img") ?? target;
    const rect = img.getBoundingClientRect();
    setLaunch({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, target);
    open(app.id);
  };
}
