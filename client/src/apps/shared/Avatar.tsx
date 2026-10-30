import { useState } from "react";
import { profile } from "@/content/profile";
import { cn } from "@/components/ui";
import { srcSetOf } from "@/lib/imageVariants";
import { useAvatarSrc, useSettingsImageVariants, useSettingsStore } from "@/store/settings";

/** Photo de profil (réglage Admin > Apparence, sinon portrait par défaut, repli PNG, puis monogramme). */
export function Avatar({ size = 96, className, src }: { size?: number; className?: string; src?: string }) {
  const current = useAvatarSrc();
  const avatarUrl = useSettingsStore((s) => s.settings.avatarUrl);
  const variants = useSettingsImageVariants(avatarUrl);
  const sources = [src ?? current, profile.avatarFallback];
  // Mémorise les sources en échec plutôt qu'un index : un changement de photo repart de la première source.
  const [failed, setFailed] = useState<string[]>([]);
  const source = sources.find((candidate) => !failed.includes(candidate));
  if (!source) {
    return (
      <img
        src="/icons/monogram.svg"
        alt={`Portrait de ${profile.name}`}
        className={cn("rounded-full ring-1 ring-white/15", className)}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <img
      src={source}
      srcSet={!src && source === current ? srcSetOf(variants) : undefined}
      sizes={`${size}px`}
      decoding="async"
      onError={() => setFailed((list) => [...list, source])}
      alt={`Portrait de ${profile.name}`}
      width={size}
      height={size}
      data-testid="avatar"
      className={cn("rounded-full bg-mac-elevated object-cover object-top ring-1 ring-white/15", className)}
      style={{ width: size, height: size }}
    />
  );
}
