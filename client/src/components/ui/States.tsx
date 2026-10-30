import type { ReactNode } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
import type { ApiError } from "@/lib/api";
import { Button } from "./Button";

export function EmptyState({
  title,
  message,
  action,
  illustration = "/assets/avatar-construction.webp",
}: {
  title: string;
  message?: ReactNode;
  action?: ReactNode;
  illustration?: string | null;
}) {
  return (
    <div
      className="flex h-full min-h-56 flex-col items-center justify-center gap-3 px-6 py-10 text-center"
      data-testid="empty-state"
    >
      {illustration && (
        <img
          src={illustration}
          alt=""
          className="h-28 w-28 rounded-full object-cover object-top opacity-90 ring-1 ring-white/10"
        />
      )}
      <p className="text-[15px] font-semibold text-white">{title}</p>
      {message && <p className="max-w-sm text-[13px] leading-relaxed text-white/55">{message}</p>}
      {action}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title = "Impossible de charger le contenu",
}: {
  error: ApiError | null;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <div
      className="flex h-full min-h-56 flex-col items-center justify-center gap-3 px-6 py-10 text-center"
      role="alert"
      data-testid="error-state"
    >
      <span className="grid h-12 w-12 place-items-center rounded-full bg-traffic-close/15 text-[#ff8a84]">
        <TriangleAlert size={22} />
      </span>
      <p className="text-[15px] font-semibold text-white">{title}</p>
      {error && <p className="max-w-sm text-[13px] text-white/55">{error.message}</p>}
      {onRetry && (
        <Button onClick={onRetry} icon={<RotateCw size={14} />} data-testid="retry-button">
          Réessayer
        </Button>
      )}
    </div>
  );
}
