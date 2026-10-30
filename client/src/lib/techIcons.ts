import {
  siClaude,
  siCss,
  siDocker,
  siExpress,
  siFigma,
  siFramer,
  siGit,
  siGithub,
  siGithubactions,
  siGnubash,
  siHtml5,
  siJavascript,
  siJest,
  siJsonwebtokens,
  siLaravel,
  siLinux,
  siMongodb,
  siMysql,
  siNextdotjs,
  siNginx,
  siNodedotjs,
  siOllama,
  siPhp,
  siPm2,
  siPostman,
  siPython,
  siReact,
  siSass,
  siSocketdotio,
  siSpringboot,
  siSqlite,
  siSymfony,
  siTailwindcss,
  siThreedotjs,
  siTypescript,
  siVite,
  siVitest,
  siVuedotjs,
  siWordpress,
  siZod,
} from "simple-icons";
import { contrast, ensureContrast, hexToRgb, mix, rgbToHex, type Rgb } from "./color";

/** Logo de marque (simple-icons, CC0 : tracé SVG 24×24) ou pictogramme générique pour les notions sans marque. */
export type TechGlyph = { kind: "brand"; path: string } | { kind: "generic"; name: GenericGlyph };
export type GenericGlyph = "agile" | "api" | "oop" | "database" | "nosql" | "cli" | "llm" | "cicd" | "code";

type TechDef = { label: string; hex: string; glyph: TechGlyph };

const brand = (icon: { title: string; hex: string; path: string }, label = icon.title): TechDef => ({
  label,
  hex: `#${icon.hex}`,
  glyph: { kind: "brand", path: icon.path },
});
const generic = (label: string, hex: string, name: GenericGlyph): TechDef => ({
  label,
  hex,
  glyph: { kind: "generic", name },
});

/** Technos du CV (CONTENT §2/§4) et des projets ; clé = `techKey()`. */
const TECHS: Record<string, TechDef> = {
  javascript: brand(siJavascript),
  typescript: brand(siTypescript),
  express: brand(siExpress),
  react: brand(siReact),
  vue: brand(siVuedotjs, "Vue.js"),
  tailwind: brand(siTailwindcss, "Tailwind CSS"),
  php: brand(siPhp),
  symfony: brand(siSymfony),
  agile: generic("Agile", "#ff9f0a", "agile"),
  git: brand(siGit),
  github: brand(siGithub),
  apirest: generic("API REST", "#0a84ff", "api"),
  postman: brand(siPostman),
  socket: brand(siSocketdotio, "Socket.IO"),
  html: brand(siHtml5, "HTML"),
  css: brand(siCss, "CSS"),
  htmlcss: brand(siHtml5, "HTML/CSS"),
  docker: brand(siDocker),
  vitest: brand(siVitest),
  jest: brand(siJest),
  poo: generic("POO", "#bf5af2", "oop"),
  figma: brand(siFigma),
  python: brand(siPython),
  sql: generic("SQL", "#64d2ff", "database"),
  nosql: generic("NoSQL", "#47a248", "nosql"),
  node: brand(siNodedotjs, "Node.js"),
  cli: brand(siGnubash, "CLI"),
  linux: brand(siLinux),
  llm: generic("LLM", "#ff375f", "llm"),
  claude: brand(siClaude),
  ollama: brand(siOllama),
  springboot: brand(siSpringboot, "Spring Boot"),
  cicd: brand(siGithubactions, "CI/CD"),
  mysql: brand(siMysql),
  nginx: brand(siNginx),
  pm2: brand(siPm2),
  three: brand(siThreedotjs, "Three.js"),
  vite: brand(siVite),
  sqlite: brand(siSqlite),
  jwt: brand(siJsonwebtokens, "JWT"),
  mongodb: brand(siMongodb),
  next: brand(siNextdotjs, "Next.js"),
  sass: brand(siSass),
  laravel: brand(siLaravel),
  wordpress: brand(siWordpress),
  zod: brand(siZod),
  framer: brand(siFramer, "Framer Motion"),
};

const ALIASES: Record<string, string> = {
  js: "javascript",
  ts: "typescript",
  expressjs: "express",
  reactjs: "react",
  vuejs: "vue",
  tailwindcss: "tailwind",
  gitgithub: "git",
  restapi: "apirest",
  api: "apirest",
  socketio: "socket",
  websocket: "socket",
  html5: "html",
  css3: "css",
  oop: "poo",
  nodejs: "node",
  bash: "cli",
  shell: "cli",
  spring: "springboot",
  threejs: "three",
  reactthreefiber: "three",
  r3f: "three",
  jsonwebtoken: "jwt",
  jsonwebtokens: "jwt",
  nextjs: "next",
  scss: "sass",
  framermotion: "framer",
  githubactions: "cicd",
  ia: "llm",
};

/** Clé normalisée : « Node.js », « NodeJS » et « node js » donnent « node » ; « React 19 » donne « react ». */
export function techKey(name: string): string {
  const key = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
  if (TECHS[key]) return key;
  if (ALIASES[key]) return ALIASES[key];
  const unversioned = key.replace(/\d+$/, "");
  return ALIASES[unversioned] ?? unversioned;
}

export type TechStyle = {
  glyph: TechGlyph;
  /** Couleur de marque brute (accents décoratifs). */
  hex: string;
  /** Texte et logo : thème sombre / clair (texte ≥ 4,5:1, logo ≥ 3:1 sur le fond du badge). */
  dark: { fg: string; icon: string; bg: string };
  light: { fg: string; icon: string; bg: string };
  known: boolean;
};

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
// Fonds de fenêtre les plus défavorables (sombre : gris clair ; clair : gris).
const DARK_BASE: Rgb = [52, 52, 56];
const LIGHT_BASE: Rgb = [236, 236, 240];
const cache = new Map<string, TechStyle>();

function themed(hex: string, base: Rgb, toward: Rgb, alpha: number) {
  const brandRgb = hexToRgb(hex);
  const bg = mix(brandRgb, base, alpha);
  const fg = ensureContrast(brandRgb, bg, toward, 4.6);
  const icon = contrast(brandRgb, bg) >= 3 ? brandRgb : ensureContrast(brandRgb, bg, toward, 3.2);
  return { fg: rgbToHex(fg), icon: rgbToHex(icon), bg: `color-mix(in srgb, ${hex} ${alpha * 100}%, transparent)` };
}

/** Style d'un badge : logo + couleurs de marque ajustées au contraste AA ; repli neutre pour une techno inconnue. */
export function techStyle(name: string): TechStyle {
  const key = techKey(name);
  const cached = cache.get(key);
  if (cached) return cached;
  const def = TECHS[key];
  const hex = def?.hex ?? "#8e8e93";
  const style: TechStyle = {
    glyph: def?.glyph ?? { kind: "generic", name: "code" },
    hex,
    dark: themed(hex, DARK_BASE, WHITE, 0.18),
    light: themed(hex, LIGHT_BASE, BLACK, 0.12),
    known: Boolean(def),
  };
  cache.set(key, style);
  return style;
}

export function isKnownTech(name: string): boolean {
  return Boolean(TECHS[techKey(name)]);
}

const TAG_PALETTE = ["#ff6b3d", "#ff3d7f", "#bf5af2", "#5e5ce6", "#0a84ff", "#30b0c7", "#34c759", "#ff9f0a"];

/** Couleur d'un tag de blog : couleur de marque si c'est une techno, sinon teinte stable tirée du nom. */
export function tagColor(tag: string): string {
  const key = techKey(tag);
  if (TECHS[key]) {
    const hex = TECHS[key].hex;
    // Marques noires (Three.js, Express…) : on garde une teinte visible pour les accents.
    return contrast(hexToRgb(hex), [30, 30, 30]) < 1.6 ? "#8e8e93" : hex;
  }
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TAG_PALETTE[hash % TAG_PALETTE.length];
}
