import { ChevronLeft } from "lucide-react";

export function BackButton({ onClick, label = "Retour" }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="app-back"
      className="inline-flex items-center gap-0.5 rounded-md py-1 pr-2 pl-1 text-[13px] text-white/70 hover:bg-white/10 hover:text-white"
    >
      <ChevronLeft size={16} />
      {label}
    </button>
  );
}
