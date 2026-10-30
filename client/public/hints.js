// Préchargements d'un lien profond (#/projets…), lus dans la table #boot-hints générée au build (vite.config.ts, bootHints).
// Script asynchrone et autonome : il n'appelle aucune API, il ajoute seulement des <link rel="modulepreload|preload">.
(function () {
  var data = document.getElementById("boot-hints");
  if (!data) return;
  var hints;
  try {
    hints = JSON.parse(data.textContent || "{}");
  } catch (e) {
    return;
  }
  function add(rel, href, as) {
    var link = document.createElement("link");
    link.rel = rel;
    link.href = href;
    if (as) link.as = as;
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  }
  var slug = (location.hash.replace(/^#\/?/, "").split("/")[0] || "").toLowerCase();
  var app = slug && hints.apps && hints.apps[slug];
  if (!app) return;
  app.js.forEach(function (file) {
    add("modulepreload", file);
  });
  (app.css || []).forEach(function (file) {
    add("preload", file, "style");
  });
  // Donnée de la page d'accueil de l'app (#/projets, pas #/projets/<slug>), même URL que son useFetch.
  if (app.api && location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).length === 1)
    add("preload", app.api, "fetch");
})();
