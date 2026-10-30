import { Download } from "lucide-react";
import { cn } from "@/components/ui";
import { cvDownloadProps } from "@/lib/cvDownload";
import { useSettingsStore } from "@/store/settings";

/** Bouton « Télécharger le CV (PDF) » (F49, réglage `cvButton`) : pointe toujours vers `cvUrl`. */
export function CvButton({ className, testId = "desktop-cv-button" }: { className?: string; testId?: string }) {
  const cvUrl = useSettingsStore((s) => s.settings.cvUrl);
  const label = useSettingsStore((s) => s.settings.cvButton.label);
  const props = cvDownloadProps(cvUrl);
  return (
    <a
      {...props}
      aria-label={props.target ? `${label}, s'ouvre dans un nouvel onglet` : undefined}
      data-testid={testId}
      className={cn(
        "pointer-events-auto inline-flex h-9 items-center gap-2 rounded-full bg-mac-accent px-4 text-[13.5px] font-semibold text-white shadow-[inset_0_0.5px_0_rgb(255_255_255/0.25),0_4px_14px_-4px_rgb(0_0_0/0.5)] outline-none select-none hover:brightness-110 active:brightness-95 focus-visible:ring-[3px] focus-visible:ring-white/85",
        className,
      )}
    >
      <Download size={15} aria-hidden="true" />
      {label}
    </a>
  );
}
