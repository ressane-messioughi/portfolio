/* Hôte du lecteur de replay (API v1.10 §6 duodecies, R-22/R-23). Concaténé après rrweb-player (UMD) dans
 * /replay/player-<version>.js, chargé dans une <iframe srcdoc sandbox="allow-scripts allow-same-origin"> à CSP stricte.
 * N'accepte que les messages de window.parent ; retire tout <meta http-equiv> avant rejeu ; jamais de canvas. */
(function () {
  "use strict";
  var parentWindow = window.parent;
  var player = null;
  var Player = typeof rrwebPlayer === "function" ? rrwebPlayer : rrwebPlayer && rrwebPlayer.default;

  function post(message) {
    // Origine opaque : "*" est la seule cible possible ; seuls l'état et le temps de lecture sont transmis.
    parentWindow.postMessage(message, "*");
  }

  function isMetaRefresh(node) {
    if (!node || node.type !== 2 || String(node.tagName).toLowerCase() !== "meta" || !node.attributes) return false;
    return Object.keys(node.attributes).some(function (name) {
      return name.toLowerCase() === "http-equiv";
    });
  }

  // R-29 sur la barre d'adresse Safari (texte libre), refait au rejeu : identifiants et paramètres secrets.
  var addressIds = {};
  function scrubAddress(text) {
    return String(text)
      .replace(/^(\s*(?:[a-z][a-z0-9+.-]*:\/\/)?)[^\s/?#@]+@/i, "$1")
      .replace(/([?&#;])([^=&#;\s]+)=([^&#;\s]*)/g, function (all, sep, name) {
        return SECRET_PARAM.test(name) ? sep + name + "=[masqué]" : all;
      });
  }
  // Liens absolus http(s) (ex. « Ouvrir sur … » de Safari) : même filtre R-29 que frame.url.
  function scrubHref(href) {
    if (!/^https?:/i.test(href)) return href;
    var parsed = cleanFrameUrl(href);
    return parsed ? parsed.href : "";
  }
  function isAddressNode(node) {
    var a = node && node.type === 2 && node.attributes;
    return !!a && ("data-replay-url" in a || a["data-testid"] === "safari-address");
  }

  // Texte affiché de l'adresse (hôte + chemin + query) : ids des éléments concernés et de leurs textes.
  var addressTextIds = {};
  function isAddressText(node) {
    var a = node && node.type === 2 && node.attributes;
    return !!a && ("data-replay-url-text" in a || a["data-testid"] === "safari-host");
  }

  function clean(node, inAddressText) {
    var scrubText = inAddressText || isAddressText(node);
    if (scrubText && node) {
      addressTextIds[node.id] = true;
      if (node.type === 3 && typeof node.textContent === "string") node.textContent = scrubAddress(node.textContent);
    }
    if (isAddressNode(node)) {
      addressIds[node.id] = true;
      if (typeof node.attributes.value === "string") node.attributes.value = scrubAddress(node.attributes.value);
    }
    if (node && node.type === 2 && node.attributes && typeof node.attributes.href === "string") {
      node.attributes.href = scrubHref(node.attributes.href);
    }
    if (!node || !Array.isArray(node.childNodes)) return node;
    node.childNodes = node.childNodes.filter(function (child) {
      return !isMetaRefresh(child);
    });
    node.childNodes.forEach(function (child) {
      clean(child, scrubText);
    });
    return node;
  }

  function sanitize(events) {
    if (!Array.isArray(events)) return [];
    return events.filter(function (event) {
      if (!event || typeof event !== "object" || typeof event.timestamp !== "number") return false;
      var data = event.data;
      if (event.type === 2 && data && data.node) clean(data.node);
      if (event.type === 3 && data && data.source === 0 && Array.isArray(data.adds)) {
        data.adds = data.adds.filter(function (add) {
          return add && !isMetaRefresh(add.node);
        });
        data.adds.forEach(function (add) {
          clean(add.node, !!addressTextIds[add.parentId]);
        });
        if (Array.isArray(data.texts)) {
          data.texts.forEach(function (change) {
            if (change && addressTextIds[change.id] && typeof change.value === "string") {
              change.value = scrubAddress(change.value);
            }
          });
        }
      }
      // Saisie (source 5) et attribut `value` (source 0) de la barre d'adresse.
      if (event.type === 3 && data && data.source === 5 && addressIds[data.id] && typeof data.text === "string") {
        data.text = scrubAddress(data.text);
      }
      if (event.type === 3 && data && data.source === 0 && Array.isArray(data.attributes)) {
        data.attributes.forEach(function (change) {
          if (change && addressIds[change.id] && change.attributes && typeof change.attributes.value === "string") {
            change.attributes.value = scrubAddress(change.attributes.value);
          }
          if (change && change.attributes && typeof change.attributes.href === "string") {
            change.attributes.href = scrubHref(change.attributes.href);
          }
        });
      }
      return true;
    });
  }

  // ─── v1.11 : fond rejoué et panneau « Site visité » (événements personnalisés `wallpaper` et `frame`) ───
  var overlay = { wallpaper: null, frame: null };
  var declared = [];
  var SECRET_PARAM = /token|code|password|session|key|auth|secret|sig|jwt/i;

  // R-29, refait par le lecteur : identifiants retirés, paramètres secrets masqués (query et fragment `k=v`).
  function scrubParams(raw, prefix) {
    if (raw.indexOf("=") === -1) return raw;
    var params = new URLSearchParams(raw.slice(prefix.length));
    var names = [];
    params.forEach(function (_v, name) {
      if (names.indexOf(name) === -1) names.push(name);
    });
    names.forEach(function (name) {
      if (SECRET_PARAM.test(name)) params.set(name, "[masqué]");
    });
    return prefix + params.toString();
  }

  function cleanFrameUrl(raw) {
    try {
      var parsed = new URL(String(raw));
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
      parsed.username = "";
      parsed.password = "";
      if (parsed.search) parsed.search = scrubParams(parsed.search, "?");
      if (parsed.hash) parsed.hash = scrubParams(parsed.hash, "#");
      return parsed;
    } catch (e) {
      return null;
    }
  }
  var SITE_PATH = /^\/(uploads|assets)\/[A-Za-z0-9._\-/]+$/;

  function cssString(value) {
    return (
      '"' +
      String(value)
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')
        .replace(/\n/g, "\\A ") +
      '"'
    );
  }

  function overlayCss() {
    var css = "";
    var w = overlay.wallpaper;
    if (w && (w.mode === "image" || w.mode === "video") && typeof w.url === "string" && SITE_PATH.test(w.url)) {
      css +=
        '[data-testid="wallpaper"]{background:#0b1220 url(' + cssString(w.url) + ") center/cover no-repeat!important}";
    } else if (w && w.mode === "scene") {
      css +=
        '[data-testid="wallpaper"]{background:linear-gradient(160deg,#24314f,#0b1220)!important}' +
        '[data-testid="wallpaper"]::after{content:' +
        cssString("Fond animé : " + (w.scene || "scène")) +
        ";position:absolute;left:18px;bottom:96px;color:rgba(255,255,255,.55);font:12px -apple-system,BlinkMacSystemFont,sans-serif}";
    }
    var f = overlay.frame;
    var parsed = f && cleanFrameUrl(f.url);
    if (parsed) {
      var host = parsed.hostname.replace(/^www\./, "");
      // R-47 : URL déclarée par l'enregistrement, comparée au parcours (hôte + chemin).
      var key = host + parsed.pathname.replace(/\/$/, "");
      var absent = declared.indexOf(key) === -1;
      var title = typeof f.title === "string" ? f.title.slice(0, 200) : "";
      // R-46 : panneau en texte seul (pseudo-éléments CSS), jamais de lien.
      var text =
        "Site visité : " +
        parsed.href.slice(0, 2000) +
        (title ? "\n" + title : "") +
        "\n\nURL déclarée par l'enregistrement" +
        (absent ? " · absente du parcours" : "");
      css +=
        '[data-testid="safari-frame-host"]{background:#f5f5f7!important}' +
        '[data-testid="safari-frame-host"]>*{visibility:hidden!important}' +
        '[data-testid="safari-frame-host"]::before{content:' +
        cssString(host.charAt(0).toUpperCase() || "?") +
        ";position:absolute;left:50%;top:calc(50% - 84px);transform:translateX(-50%);width:56px;height:56px;border-radius:14px;" +
        "background:#ff9500;color:#fff;font:600 28px/56px -apple-system,BlinkMacSystemFont,sans-serif;text-align:center}" +
        '[data-testid="safari-frame-host"]::after{content:' +
        cssString(text) +
        ";position:absolute;left:10%;right:10%;top:calc(50% - 16px);white-space:pre-wrap;word-break:break-all;text-align:center;" +
        "color:#1d1d1f;font:13px/1.45 -apple-system,BlinkMacSystemFont,sans-serif}";
    }
    return css;
  }

  function applyOverlay() {
    var doc = player && player.getReplayer().iframe.contentDocument;
    if (!doc || !doc.head) return;
    var style = doc.getElementById("rr-host-overlay");
    if (!style) {
      style = doc.createElement("style");
      style.id = "rr-host-overlay";
      doc.head.appendChild(style);
    }
    style.textContent = overlayCss();
  }

  function onCustomEvent(event) {
    var data = event && event.data;
    if (!data || typeof data.tag !== "string" || !data.payload || typeof data.payload !== "object") return;
    if (data.tag === "wallpaper") overlay.wallpaper = data.payload;
    else if (data.tag === "frame") overlay.frame = data.payload;
    else return;
    applyOverlay();
  }

  function size() {
    return { width: Math.max(200, window.innerWidth), height: Math.max(150, window.innerHeight) };
  }

  function create(events, options) {
    var dimensions = size();
    player = new Player({
      target: document.getElementById("player"),
      props: {
        events: events,
        width: dimensions.width,
        height: dimensions.height,
        autoPlay: false,
        showController: false,
        skipInactive: !!(options && options.skipInactive),
        speed: 1,
        // v1.11 : traînée de la souris et clics affichés.
        mouseTail: { duration: 600, lineCap: "round", lineWidth: 3, strokeStyle: "rgba(255, 149, 0, 0.55)" },
        UNSAFE_replayCanvas: false,
        // Médias bloqués par la CSP (media-src 'none') : la vidéo de fond rejouée est masquée, sans contrôles natifs.
        insertStyleRules: ["video{visibility:hidden!important}"],
      },
    });
    player.addEventListener("ui-update-current-time", function (event) {
      post({ type: "time", current: event.payload });
    });
    player.addEventListener("ui-update-player-state", function (event) {
      post({ type: "state", state: event.payload });
    });
    var replayer = player.getReplayer();
    replayer.on("custom-event", onCustomEvent);
    replayer.on("fullsnapshot-rebuilded", applyOverlay);
    var meta = player.getMetaData();
    post({ type: "loaded", total: meta.totalTime, start: meta.startTime });
  }

  window.addEventListener("message", function (event) {
    if (event.source !== parentWindow) return;
    var data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "init" && !player) {
      if (data.options && Array.isArray(data.options.declared)) {
        declared = data.options.declared.filter(function (k) {
          return typeof k === "string";
        });
      }
      return create(sanitize(data.events), data.options);
    }
    if (!player) return;
    switch (data.type) {
      case "append":
        sanitize(data.events).forEach(function (e) {
          player.addEvent(e);
        });
        var updated = player.getMetaData();
        post({ type: "loaded", total: updated.totalTime, start: updated.startTime });
        break;
      case "play":
        player.play();
        break;
      case "pause":
        player.pause();
        break;
      case "speed":
        if ([1, 2, 4].indexOf(data.speed) !== -1) player.setSpeed(data.speed);
        break;
      case "skip":
        player.getReplayer().setConfig({ skipInactive: !!data.value });
        break;
      case "goto":
        if (typeof data.ms === "number") player.goto(Math.max(0, data.ms), !!data.play);
        break;
    }
  });

  window.addEventListener("resize", function () {
    if (!player) return;
    player.$set(size());
    player.triggerResize();
  });

  post({ type: "ready" });
})();
