/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base des appels API ; vide = même origine (proxy Vite en dev, Express en prod). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
