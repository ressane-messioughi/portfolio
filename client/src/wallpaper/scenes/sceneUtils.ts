/** Générateur pseudo-aléatoire déterministe (mêmes étoiles à chaque rendu). */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Ciel étoilé statique (dessiné une fois, net en pleine résolution). */
export function drawStars(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  { seed = 7, density = 0.00018, maxY = 1 }: { seed?: number; density?: number; maxY?: number } = {},
) {
  const random = seeded(seed);
  const count = Math.round(width * height * density);
  ctx.clearRect(0, 0, width, height);
  for (let i = 0; i < count; i += 1) {
    const x = random() * width;
    const y = Math.pow(random(), 1.4) * height * maxY;
    const size = random() < 0.92 ? 0.6 + random() * 0.8 : 1.4 + random() * 1.1;
    ctx.globalAlpha = 0.25 + random() * 0.7;
    ctx.fillStyle = random() < 0.15 ? "#cfe0ff" : random() < 0.1 ? "#ffe9c8" : "#ffffff";
    ctx.fillRect(x, y, size, size);
  }
  ctx.globalAlpha = 1;
}
