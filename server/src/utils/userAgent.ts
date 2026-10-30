// API v1.10 §6 undecies — le user-agent n'est JAMAIS stocké : seuls « robot ? » et la famille de navigateur en sont déduits.

export type BrowserFamily = "chrome" | "safari" | "firefox" | "edge" | "opera" | "samsung" | "other";

/** Robots, aperçus de liens, navigateurs sans interface et clients HTTP en ligne de commande. */
const BOT_PATTERN =
  /bot|crawl|spider|slurp|headless|lighthouse|preview|prerender|facebookexternalhit|embedly|vkshare|w3c_validator|whatsapp|slack-imgproxy|curl\/|wget\/|python|httpclient|okhttp|axios|node-fetch|undici|go-http|java\/|scrapy|phantomjs|puppeteer|playwright|selenium|pingdom|statuscake|gtmetrix|semrush|ahrefs/i;

/** UA vide ou reconnu comme robot. */
export function isBot(userAgent: string | undefined): boolean {
  const ua = (userAgent ?? "").trim();
  return ua === "" || BOT_PATTERN.test(ua);
}

/** Famille de navigateur (ordre important : Edge/Opera/Samsung s'annoncent aussi « Chrome » et « Safari »). */
export function browserFamily(userAgent: string | undefined): BrowserFamily {
  const ua = userAgent ?? "";
  if (/SamsungBrowser\//.test(ua)) return "samsung";
  if (/\bOPR\/|\bOpera\b|OPiOS\//.test(ua)) return "opera";
  if (/\bEdg(e|A|iOS)?\//.test(ua)) return "edge";
  if (/Firefox\/|FxiOS\//.test(ua)) return "firefox";
  if (/Chrome\/|CriOS\/|Chromium\//.test(ua)) return "chrome";
  if (/Safari\//.test(ua) && /Version\/|Mobile\//.test(ua)) return "safari";
  return "other";
}
