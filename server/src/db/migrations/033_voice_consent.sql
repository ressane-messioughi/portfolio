-- v1.12 (avis S4, R-68) : preuve du consentement de chaque message vocal (version du libellé CONTENT §16, 1 au départ).
ALTER TABLE voice_messages ADD COLUMN consent_at TEXT;
ALTER TABLE voice_messages ADD COLUMN consent_version INTEGER NOT NULL DEFAULT 1 CHECK (consent_version >= 1);
UPDATE voice_messages SET consent_at = created_at WHERE consent_at IS NULL;
