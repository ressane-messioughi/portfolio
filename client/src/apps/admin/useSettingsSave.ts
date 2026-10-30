import { useState } from "react";
import { updateSettings } from "@/api/settings";
import type { SiteSettings, SiteSettingsPatch } from "@/api/types";
import { toApiError } from "@/lib/api";
import { useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";

/** Ne garde que les champs réellement modifiés (objets imbriqués comparés clé par clé ; le serveur refuse un corps vide). */
function diff(current: SiteSettings, patch: SiteSettingsPatch): SiteSettingsPatch {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    const base = current[key as keyof SiteSettings];
    if (value && typeof value === "object" && !Array.isArray(value) && base && typeof base === "object") {
      const changed = Object.entries(value as Record<string, unknown>).filter(
        ([k, v]) => (base as Record<string, unknown>)[k] !== v,
      );
      if (changed.length > 0) out[key] = Object.fromEntries(changed);
    } else if (base !== value) {
      out[key] = value;
    }
  }
  return out as SiteSettingsPatch;
}

/** PATCH /api/settings limité aux champs changés, store mis à jour, erreurs de champ indexées par `path`. */
export function useSettingsSave() {
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = async (patch: SiteSettingsPatch, success: string): Promise<boolean> => {
    const changed = diff(settings, patch);
    if (Object.keys(changed).length === 0) return true;
    setSaving(true);
    setErrors({});
    try {
      setSettings(await updateSettings(changed));
      toast.success(success);
      return true;
    } catch (err) {
      const error = toApiError(err);
      if (error.details?.length) setErrors(Object.fromEntries(error.details.map((d) => [d.path, d.message])));
      toast.error("Enregistrement impossible", error.details?.[0]?.message ?? error.message);
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { settings, save, saving, errors };
}
