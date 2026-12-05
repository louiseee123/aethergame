/** Shared frontier geometry; the marked route skirts the stockade and stops before the sealed gate. */
export const WORLD_SIZE = 520;
export const WORLD_BOUND = 252;
// The arena is west of the village, clear of the roads, ponds and fixed landmarks.
export const COLOSSEUM = { x: -86, z: -5, floorRadius: 6.8, floorHeight: 0.32 } as const;
export const DEN_X = 180;
export const DEN_Z = 160;
const towardTown = Math.atan2(8 - DEN_Z, -DEN_X);
export const LAIR_PATH: ReadonlyArray<readonly [number, number]> = [
  [0, -25], [30, -40], [72, -35], [80, -10],
  [DEN_X + Math.cos(towardTown) * 20, DEN_Z + Math.sin(towardTown) * 20],
];
const lengths = LAIR_PATH.slice(1).map((p, i) => Math.hypot(p[0] - LAIR_PATH[i][0], p[1] - LAIR_PATH[i][1]));
const total = lengths.reduce((a, b) => a + b, 0);
export function frontierPath(x: number, z: number): { distance: number; progress: number } {
  let distance = Infinity, progress = 0, walked = 0;
  for (let i = 0; i < lengths.length; i++) {
    const [ax, az] = LAIR_PATH[i], [bx, bz] = LAIR_PATH[i + 1];
    const dx = bx - ax, dz = bz - az;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (lengths[i] ** 2)));
    const d = Math.hypot(x - ax - u * dx, z - az - u * dz);
    if (d < distance) { distance = d; progress = (walked + u * lengths[i]) / total; }
    walked += lengths[i];
  }
  return { distance, progress };
}
