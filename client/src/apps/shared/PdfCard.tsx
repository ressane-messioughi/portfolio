import { Download, ExternalLink, FileText } from "lucide-react";

/**
 * Carte d'aperçu d'un PDF (iOS / iPadOS, où l'<iframe> PDF reste blanche) : « Ouvrir » dans le lecteur natif
 * (nouvel onglet) et « Télécharger ».
 */
export function PdfCard({ url, fileName, testId = "pdf-card" }: { url: string; fileName: string; testId?: string }) {
  const openPdf = () => {
    window.open(url, "_blank", "noopener,noreferrer");
  };
  return (
    <div className="grid h-full place-items-center overflow-auto p-6" data-testid={testId}>
      <div className="flex w-full max-w-[320px] flex-col items-center gap-4 rounded-[14px] bg-white/[0.06] p-6 text-center shadow-[inset_0_0_0_0.5px_var(--color-mac-hairline)]">
        <span
          aria-hidden="true"
          className="relative grid h-[104px] w-[80px] place-items-center rounded-[4px] bg-[#fff] shadow-[0_4px_14px_rgb(0_0_0/0.35)]"
        >
          <FileText size={34} strokeWidth={1.2} className="text-[#8e8e93]" />
          <span className="absolute bottom-2 rounded-[3px] bg-[#c4262e] px-1.5 py-px text-[9px] font-bold text-[#fff]">
            PDF
          </span>
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-semibold break-all text-white">{fileName}</p>
          <p className="mt-1 text-[12.5px] text-white/65">Document PDF</p>
        </div>
        <div className="flex w-full flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={openPdf}
            data-testid={`${testId}-open`}
            className="inline-flex h-11 min-w-[120px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-mac-accent px-4 text-[14px] font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70 focus-visible:ring-offset-2"
          >
            <ExternalLink size={15} aria-hidden="true" /> Ouvrir
          </button>
          <a
            href={url}
            download={fileName}
            data-testid={`${testId}-download`}
            className="inline-flex h-11 min-w-[120px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-white/10 px-4 text-[14px] font-medium text-white outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-mac-blue/70"
          >
            <Download size={15} aria-hidden="true" /> Télécharger
          </a>
        </div>
      </div>
    </div>
  );
}
