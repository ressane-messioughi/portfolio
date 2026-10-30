import { useCallback, useState } from "react";

const PREFIX = "games:best:";

function readBest(key: string): number {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    const value = raw === null ? 0 : Number(raw);
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

/** Meilleur score persistant (localStorage, ignoré s'il est indisponible). `submit` renvoie vrai si c'est un record. */
export function useBestScore(key: string): [number, (score: number) => boolean] {
  const [best, setBest] = useState(() => readBest(key));
  const submit = useCallback(
    (score: number) => {
      const current = readBest(key);
      if (score <= current) {
        setBest(current);
        return false;
      }
      try {
        window.localStorage.setItem(PREFIX + key, String(score));
      } catch {
        /* stockage indisponible (navigation privée) : record gardé en mémoire seulement */
      }
      setBest(score);
      return true;
    },
    [key],
  );
  return [best, submit];
}
