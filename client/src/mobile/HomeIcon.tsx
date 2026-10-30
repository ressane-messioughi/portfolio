import { memo } from "react";
import type { AppDefinition } from "@/apps/registry";
import { cn } from "@/components/ui";
import { prefetchProps } from "@/os/prefetch";
import { iconFocus, useLaunch } from "./interaction";

export function IconImage({ app, size, eager }: { app: AppDefinition; size: number; eager?: boolean }) {
  return (
    <img
      src={app.icon}
      alt=""
      width={size}
      height={size}
      draggable={false}
      decoding="async"
      loading={eager ? "eager" : "lazy"}
      className="pointer-events-none block select-none drop-shadow-[0_4px_8px_rgb(0_0_0/0.3)]"
      style={{ width: size, height: size }}
    />
  );
}

/** Pastille rouge de non-lus (iOS). */
export function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="absolute -top-1.5 -right-1.5 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-[#e5342a] px-1.5 text-[13px] leading-none font-semibold text-[#fff] tabular-nums"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/** Icône de l'écran d'accueil : squircle + libellé (absent dans le Dock). */
export const HomeIcon = memo(function HomeIcon({
  app,
  size,
  label = true,
  badge = 0,
  eager,
  testId = `mobile-app-${app.id}`,
}: {
  app: AppDefinition;
  size: number;
  label?: boolean;
  badge?: number;
  eager?: boolean;
  testId?: string;
}) {
  const launch = useLaunch();
  const name = badge > 0 ? `${app.title}, ${badge} non lu${badge > 1 ? "s" : ""}` : app.title;
  return (
    <button
      type="button"
      onClick={(event) => launch(app, event)}
      // Chunk de l'app préchargé au toucher, au focus clavier et au survol (trackpad iPad).
      {...prefetchProps(app.id, { window: false })}
      data-testid={testId}
      aria-label={label && badge === 0 ? undefined : name}
      className={cn(
        "group flex min-h-11 min-w-11 flex-col items-center gap-[5px] rounded-[22%] [-webkit-tap-highlight-color:transparent]",
        iconFocus,
      )}
    >
      <span className="relative block transition-opacity duration-100 group-active:opacity-60 motion-reduce:transition-none">
        <IconImage app={app} size={size} eager={eager} />
        <Badge count={badge} />
      </span>
      {label && (
        <span
          className="max-w-full truncate px-0.5 text-[12px] leading-[15px] font-medium text-[#fff] [text-shadow:0_1px_2px_rgb(0_0_0/0.6)] md:text-[13px]"
          style={{ maxWidth: size + 20 }}
        >
          {app.title}
        </span>
      )}
    </button>
  );
});
