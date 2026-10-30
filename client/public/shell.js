// Coquille statique d'index.html, réglée avant le premier rendu (script bloquant : la CSP interdit le JS en ligne).
// - variante : démarrage (1re visite, cf. src/os/boot/store.ts), barre de menus ou barre d'état iOS (appareil, cf.
//   src/mobile/useDeviceClass.ts) ;
// - fond : le dernier affiché, mémorisé par src/lib/wallpaperShell.ts (image en cache + aperçu flou, ou dégradé des
//   scènes) ; sans mémoire, noir. Jamais un fond par défaut qui serait remplacé ensuite.
(function () {
  var root = document.documentElement;
  // v1.10 — accent posé avant le premier rendu (cache des réglages), orange par défaut : aucun flash bleu.
  var accents = ["orange", "blue", "purple", "pink", "red", "yellow", "green", "graphite"];
  var accent = "orange";
  try {
    var cachedSettings = JSON.parse(localStorage.getItem("settings_cache") || "null");
    if (cachedSettings && accents.indexOf(cachedSettings.accentColor) >= 0) accent = cachedSettings.accentColor;
  } catch (e) {}
  root.setAttribute("data-accent", accent);
  var seen = false;
  try {
    seen = localStorage.getItem("boot_seen") === "1";
  } catch (e) {
    seen = true; // stockage indisponible : on ne promet pas un démarrage qui pourrait ne pas venir
  }
  var coarse = window.matchMedia("(pointer: coarse)").matches;
  var ipad = /iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  var mobile = window.innerWidth <= 743 || coarse || ipad;
  root.setAttribute("data-shell", seen ? (mobile ? "mobile" : "desktop") : "boot");

  var SAFE_URL = /^(\/(?!\/)|https:\/\/)[^"'()\\\s]+$/;
  var wallpaper = null;
  try {
    wallpaper = JSON.parse(localStorage.getItem("wallpaper_shell_" + (mobile ? "mobile" : "desktop")) || "null");
  } catch (e) {
    wallpaper = null;
  }
  if (wallpaper && wallpaper.kind === "scene") {
    root.setAttribute("data-shell-bg", "scene");
  } else if (
    wallpaper &&
    wallpaper.kind === "image" &&
    typeof wallpaper.src === "string" &&
    SAFE_URL.test(wallpaper.src)
  ) {
    root.setAttribute("data-shell-bg", "image");
    root.style.setProperty("--shell-src", 'url("' + wallpaper.src + '")');
    // Fond mémorisé (photo ou poster de la vidéo) : préchargé dès le <head>, en priorité normale — Chrome écarte du
    // LCP les images plein écran ; l'élément LCP mesuré est le widget photo, qui garde la priorité haute.
    // Mobile : pas de preload (poster vidéo ou photo de fond), la bande passante va au widget photo (LCP).
    if (!mobile) {
      var preload = document.createElement("link");
      preload.rel = "preload";
      preload.as = "image";
      preload.href = wallpaper.src;
      document.head.appendChild(preload);
    }
    if (
      typeof wallpaper.lqip === "string" &&
      /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(wallpaper.lqip)
    ) {
      root.style.setProperty("--shell-lqip", 'url("' + wallpaper.lqip + '")');
    }
    if (typeof wallpaper.color === "string" && /^#[0-9a-f]{6}$/i.test(wallpaper.color)) {
      root.style.setProperty("--shell-color", wallpaper.color);
    }
  }

  // Heure de la barre d'état iOS (contenu généré : le <body> n'est pas encore analysé).
  var time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date());
  root.style.setProperty("--shell-time", JSON.stringify(time));
})();
