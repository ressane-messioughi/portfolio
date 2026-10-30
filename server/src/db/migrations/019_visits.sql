-- v1.10 (API §6 undecies) : mesure d'audience. JAMAIS d'IP ni de user-agent ; le sel du jour vit en mémoire seulement (R-02).
-- `visitor_hash` = HMAC-SHA256(sel du jour, IP + "\n" + UA) tronqué à 16 octets (hex), mis à NULL pour les jours passés
-- après agrégation dans `visit_daily` (R-01). `created_at` arrondi à la minute.
CREATE TABLE visits (
  id            TEXT    PRIMARY KEY,
  day           TEXT    NOT NULL,
  created_at    TEXT    NOT NULL,
  visitor_hash  TEXT    CHECK (visitor_hash IS NULL OR length(visitor_hash) = 32),
  path          TEXT    NOT NULL CHECK (length(path) BETWEEN 1 AND 200),
  referrer_host TEXT,
  layout        TEXT    NOT NULL CHECK (layout IN ('desktop', 'ipad', 'iphone')),
  browser       TEXT    NOT NULL CHECK (browser IN ('chrome', 'safari', 'firefox', 'edge', 'opera', 'samsung', 'other')),
  lang          TEXT,
  duration_sec  INTEGER CHECK (duration_sec IS NULL OR duration_sec BETWEEN 0 AND 14400)
);

CREATE INDEX visits_day ON visits (day, visitor_hash);
CREATE INDEX visits_created ON visits (created_at);
CREATE INDEX visits_path ON visits (path);
CREATE INDEX visits_referrer ON visits (referrer_host);

-- Visiteurs uniques des jours passés (agrégés à la rotation, R-01).
CREATE TABLE visit_daily (
  day      TEXT    PRIMARY KEY,
  visitors INTEGER NOT NULL DEFAULT 0 CHECK (visitors >= 0)
);

-- Compteur public agrégé (somme des visiteurs uniques de chaque jour depuis `since`) : non purgé, sans donnée individuelle.
-- `since` NULL = fixé au jour courant (APP_TIMEZONE) au premier démarrage.
CREATE TABLE visit_totals (
  id    INTEGER PRIMARY KEY CHECK (id = 1),
  total INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
  since TEXT
);
INSERT INTO visit_totals (id, total, since) VALUES (1, 0, NULL);
