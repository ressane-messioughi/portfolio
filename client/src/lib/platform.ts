/**
 * iPhone, iPod, iPad (y compris iPadOS 13+ qui se présente comme « MacIntel » avec plusieurs points de contact).
 * WebKit iOS n'affiche que la première page d'un PDF dans une <iframe> (souvent blanche) : on propose alors une carte.
 */
export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/iPhone|iPod|iPad/.test(navigator.userAgent)) return true;
  return /Macintosh|MacIntel/.test(navigator.userAgent + navigator.platform) && navigator.maxTouchPoints > 1;
}
