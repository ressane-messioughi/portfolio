import { assetUrl } from "@/lib/api";
import { cv } from "@/content/cv";
import { notifyCvDownload } from "@/api/push";

/**
 * Téléchargement du CV (API v1.10) : `<a download>` si le PDF est servi par le site, sinon nouvel onglet
 * (autre origine en https). Partagé par le bouton CV, l'app CV et la commande `cv download`.
 */
export function cvDownloadProps(cvUrl: string): {
  href: string;
  download?: string;
  target?: string;
  rel?: string;
  onClick: () => void;
} {
  const href = assetUrl(cvUrl);
  let sameOrigin: boolean;
  try {
    sameOrigin = new URL(href, window.location.href).origin === window.location.origin;
  } catch {
    sameOrigin = true;
  }
  // v1.13 : chaque téléchargement notifie l'admin (push, best-effort).
  const onClick = notifyCvDownload;
  return sameOrigin
    ? { href, download: cv.fileName, onClick }
    : { href, target: "_blank", rel: "noopener noreferrer", onClick };
}

export function downloadCv(cvUrl: string): void {
  notifyCvDownload();
  const props = cvDownloadProps(cvUrl);
  const link = document.createElement("a");
  link.href = props.href;
  if (props.download) link.download = props.download;
  if (props.target) {
    link.target = props.target;
    link.rel = props.rel ?? "";
  }
  document.body.appendChild(link);
  link.click();
  link.remove();
}
