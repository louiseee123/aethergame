/** Shared frontier geometry; the marked route skirts the stockade and stops before the sealed gate. */
export const WORLD_SIZE = 680;
export const WORLD_BOUND = 332;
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

/** Shared portal and arrival positions: UI and the world must never disagree. */
export const WAYGATES = [
  { id: 'waygate_oakridge', name: 'Oakridge Haven', x: -7.5, z: 10.5, spawnX: -5.5, spawnZ: 10.5, frontier: false },
  { id: 'waygate_meadows', name: 'Crossroads', x: 5.5, z: -36, spawnX: 5.5, spawnZ: -33.5, frontier: false },
  { id: 'waygate_mistwood', name: 'Mistwood Sanctuary', x: -50, z: -24, spawnX: -48, spawnZ: -22, frontier: false },
  { id: 'waygate_outlaw', name: 'Eastern Outskirts', x: 88, z: -35, spawnX: 88, spawnZ: -32.5, frontier: true },
  { id: 'waygate_citadel', name: 'Bastion Approach', x: -17, z: -48, spawnX: -17, spawnZ: -45.5, frontier: false },
  { id: 'waygate_northwest', name: 'Northwest Highlands', x: -150, z: -130, spawnX: -147.5, spawnZ: -130, frontier: true },
  { id: 'waygate_western', name: 'Western Frontier', x: -150, z: 65, spawnX: -147.5, spawnZ: 65, frontier: true },
  { id: 'waygate_northeast', name: 'Northeast Wilds', x: 140, z: -110, spawnX: 137.5, spawnZ: -110, frontier: true },
  { id: 'waygate_south', name: 'Southern Wilds', x: -40, z: 150, spawnX: -37.5, spawnZ: 150, frontier: true },
  { id: 'waygate_lair_approach', name: 'Lair Trail', x: 130, z: 102, spawnX: 132.5, spawnZ: 102, frontier: true },
] as const;
export const ASCENSION_GATE = { x: 20, z: -52 } as const;

/** Northward expansion: two independent approaches feed a sealed sovereign fortress. */
export const BASTION = { x: 0, z: -220, entranceZ: -182, halfWidth: 34, backZ: -257 } as const;
export const BASTION_GUARDIANS = [
  { id: 'enemy_bastion_warden_west', name: 'Western Wardkeeper', x: -82, z: -132, definitionId: 'ironclad_warden' },
  { id: 'enemy_bastion_warden_east', name: 'Eastern Wardkeeper', x: 95, z: -133, definitionId: 'crimson_enforcer' },
] as const;
export const BASTION_PATROLS = [
  { id: 'enemy_bastion_patrol_west', x: -73, z: -116, definitionId: 'highway_scavenger' },
  { id: 'enemy_bastion_patrol_east', x: 85, z: -115, definitionId: 'berserk_raider' },
] as const;
export const BASTION_ROUTES: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[0,-69],[-10,-110],[-30,-115],[-82,-120],[-82,-132],[-42,-164],[0,-179]],
  [[0,-69],[30,-75],[82,-75],[95,-82],[95,-133],[45,-164],[0,-179]],
];
const bastionSegments = BASTION_ROUTES.map(route => {
  const lengths = route.slice(1).map((p, i) => Math.hypot(p[0] - route[i][0], p[1] - route[i][1]));
  return { route, lengths, total: lengths.reduce((a,b) => a+b, 0) };
});
export function bastionRoute(x: number, z: number): { distance: number; progress: number } {
  let distance = Infinity, progress = 0;
  for (const {route, lengths, total} of bastionSegments) {
    let walked = 0;
    for (let i = 0; i < lengths.length; i++) {
      const [ax,az] = route[i], [bx,bz] = route[i+1]; const dx = bx-ax, dz = bz-az;
      const u = Math.max(0, Math.min(1, ((x-ax)*dx+(z-az)*dz)/(lengths[i]**2)));
      const d = Math.hypot(x-ax-u*dx, z-az-u*dz);
      if (d < distance) { distance = d; progress = (walked + u*lengths[i])/total; }
      walked += lengths[i];
    }
  }
  return { distance, progress };
}
/** Existing sovereign victories are grandfathered so old saves remain playable. */
export function bastionProgress(island: number, level: number, defeated: ReadonlySet<string>): { open: boolean; remaining: typeof BASTION_GUARDIANS[number][]; requiredLevel: number } {
  const requiredLevel = 3; // A minimum, not an island-scaled grind for returning players.
  const remaining = BASTION_GUARDIANS.filter(g => !defeated.has(`isl_${island}_${g.id}`));
  const bossDown = defeated.has(`isl_${island}_enemy_boss_vane`);
  return { open: bossDown || (remaining.length === 0 && level >= requiredLevel), remaining, requiredLevel };
}

/** A quiet fishing hole north of town, separate from the ward roads. */
export const VILLAGE_FISHING = { x: 15, z: -94, radius: 8, dockX: 15, dockZ: -85.5, fisherX: 10.5, fisherZ: -83.0, hutX: 27, hutZ: -84.5, shedX: 2, shedZ: -100, boatwrightX: 5.5, boatwrightZ: -105, windmillX: 4, windmillZ: -80 } as const;
