/**
 * v1.13 : carillon des notifications (synthétisé, aucun fichier) : deux notes cristallines douces, façon « Verre »
 * de macOS. Réglage par appareil (localStorage), activé par défaut.
 */
const KEY = "rmosx-notification-sound";

export function chimeEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setChimeEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Stockage indisponible : le réglage ne survit pas au rechargement.
  }
}

let ctx: AudioContext | null = null;

export function playChime(): void {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const now = ctx.currentTime + 0.02;
    const master = ctx.createGain();
    master.gain.value = 0.22;
    master.connect(ctx.destination);
    // Mi6 puis Si6, chacune avec une harmonique légère et une longue chute.
    [
      { freq: 1318.5, at: 0 },
      { freq: 1975.5, at: 0.12 },
    ].forEach(({ freq, at }) => {
      for (const [mult, level] of [
        [1, 1],
        [2.01, 0.18],
      ] as const) {
        const osc = ctx!.createOscillator();
        const gain = ctx!.createGain();
        osc.type = "sine";
        osc.frequency.value = freq * mult;
        gain.gain.setValueAtTime(0, now + at);
        gain.gain.linearRampToValueAtTime(level, now + at + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 1.1);
        osc.connect(gain).connect(master);
        osc.start(now + at);
        osc.stop(now + at + 1.2);
      }
    });
  } catch {
    // Web Audio indisponible : silence.
  }
}

/** Écoute le service worker : chaque notification push reçue, site ouvert, joue le carillon. */
export function listenForPushChime(): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent<{ type?: string }>) => {
    if (event.data?.type === "rmosx-push" && chimeEnabled()) playChime();
  });
}
