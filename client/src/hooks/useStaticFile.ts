import { useEffect, useState } from "react";
import { staticFileExists } from "@/lib/api";

// Résultat partagé par URL : une seule requête HEAD par fichier pour toute l'app (menu Fichier, CV, Spotlight).
const cache = new Map<string, Promise<boolean>>();

function check(url: string, type: string): Promise<boolean> {
  const key = `${url}|${type}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = staticFileExists(url, type);
    cache.set(key, pending);
  }
  return pending;
}

/** Vrai seulement si le fichier statique existe et a le bon type (le fallback SPA renvoie du HTML en 200). */
export function useStaticFile(url: string, expectedType: string): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    const load = async () => {
      const exists = await check(url, expectedType);
      if (active) setAvailable(exists);
    };
    void load();
    return () => {
      active = false;
    };
  }, [url, expectedType]);
  return available;
}
