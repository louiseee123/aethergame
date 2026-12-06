// The land BEHIND the village (+z): the plaza, hall and houses face the highway and the citadel, but the back garden used to be
// empty apart from the monster's den. These extra patrols and roaming wild beasts fill it. Positions are chosen to stay clear of
//   - the safe zone round the plaza (r 17.5 at (0, 8)),
//   - the monster dens (r 17 round data/monsters.ts: den.at) and
//   - water (Game skips a spawn whose waypoints are wet on that island).
// The scenery keeps a small circle round every waypoint free of trees and rocks (WorldEnvironment.buildIslandBiome).
import type { EnemySpawnConfig } from '../systems/EnemyAIController';
import { EXTRA_COMPANION_IDS } from './companionsExtra';

/** Keep the road brigand away from the village entrance and skyfall arrival. */
export const VILLAGE_ROAD_PATROL: EnemySpawnConfig = {
  instanceId: 'enemy_road_1', definitionId: 'highway_scavenger',
  waypoints: [[-24, -110], [-30, -115]], detectionRadius: 12.5, fovDegrees: 84,
};

export const BACKYARD_SPAWNS: EnemySpawnConfig[] = [
  // ---- roaming wild beasts (tamable; teal sight cones) ----
  { instanceId: 'wild_wolf_back_w', definitionId: 'wild_timber_wolf', waypoints: [[-45, 37], [-43, 31], [-48, 44]], detectionRadius: 11.5 },
  { instanceId: 'wild_wolf_back_e', definitionId: 'wild_timber_wolf', waypoints: [[45, 44], [48, 38], [42, 40]], detectionRadius: 11.5 },
  { instanceId: 'wild_stag_back', definitionId: 'wild_aether_stag', waypoints: [[-27, 52], [-22, 44], [-33, 58]], detectionRadius: 11.5 },
  { instanceId: 'wild_lynx_back', definitionId: 'wild_cinder_lynx', waypoints: [[46, 30], [54, 38], [48, 24]], detectionRadius: 12 },
  { instanceId: 'wild_hawk_back', definitionId: 'wild_stormhawk', waypoints: [[-38, 66], [-46, 72], [-30, 72]], detectionRadius: 12 },
  { instanceId: 'wild_bear_back', definitionId: 'wild_ironhide_bear', waypoints: [[48, 62], [56, 56], [54, 68]], detectionRadius: 12 },

  // A tamable fire-lion cub in the first realm, away from the town walls.
  { instanceId: 'wild_fire_lion', definitionId: 'wild_fire_lion', waypoints: [[-58, 66], [-64, 72], [-52, 72]], detectionRadius: 11 },

  { instanceId: 'wild_sporeling_grove', definitionId: 'wild_sporeling', waypoints: [[-75, 20], [-78, 26], [-70, 25]], detectionRadius: 10 },
  { instanceId: 'wild_pricklet_grove', definitionId: 'wild_pricklet', waypoints: [[74, 25], [78, 32], [70, 31]], detectionRadius: 10 },
  { instanceId: 'wild_sunwing_grove', definitionId: 'wild_sunwing', waypoints: [[-74, -36], [-80, -42], [-68, -42]], detectionRadius: 11 },

  { instanceId: 'wild_starling_grove', definitionId: 'wild_starling', waypoints: [[-102, 46], [-108, 52], [-98, 52]], detectionRadius: 10 },
  { instanceId: 'wild_duskbat_grove', definitionId: 'wild_duskbat', waypoints: [[105, 38], [111, 44], [100, 46]], detectionRadius: 11 },

  { instanceId: 'wild_emberfox_orchard', definitionId: 'wild_emberfox', waypoints: [[-13, 92], [-18, 96], [-10, 98]], detectionRadius: 11 },
  { instanceId: 'wild_raptor_frontier', definitionId: 'wild_raptor', waypoints: [[95, 85], [101, 90], [92, 92]], detectionRadius: 12 },
  { instanceId: 'wild_amberwasp_orchard', definitionId: 'wild_amberwasp', waypoints: [[16, 98], [21, 102], [12, 104]], detectionRadius: 11 },

  // Five fantastical friends in the first realm, with no dependence on island rotation.
  { instanceId:'wild_glimmerbee', definitionId:'wild_glimmerbee', waypoints:[[-190,-30],[-187,-28],[-192,-27]], detectionRadius:10 },
  { instanceId:'wild_cloudpuff', definitionId:'wild_cloudpuff', waypoints:[[-160,-30],[-157,-28],[-162,-27]], detectionRadius:10 },
  { instanceId:'wild_ripplefin', definitionId:'wild_ripplefin', waypoints:[[185,-60],[188,-58],[183,-57]], detectionRadius:10 },
  { instanceId:'wild_cycloon', definitionId:'wild_cycloon', waypoints:[[185,-120],[188,-118],[183,-117]], detectionRadius:10 },
  { instanceId:'wild_cindrake', definitionId:'wild_cindrake', waypoints:[[-190,-60],[-187,-58],[-192,-57]], detectionRadius:10 },

  { instanceId:'wild_wispkin', definitionId:'wild_wispkin', waypoints:[[-190,-180],[-187,-178],[-192,-177]], detectionRadius:10 },
  { instanceId:'wild_pebblit', definitionId:'wild_pebblit', waypoints:[[155,-180],[158,-178],[153,-177]], detectionRadius:10 },
  { instanceId:'wild_bubbletide', definitionId:'wild_bubbletide', waypoints:[[110,-45],[113,-43],[108,-42]], detectionRadius:10 },

  // Distant frontier patrols, away from the marked road and lair entrance.
  { instanceId: 'wild_frontier_stag', definitionId: 'wild_aether_stag', waypoints: [[-180, 120], [-190, 128], [-176, 135]], detectionRadius: 12 },
  { instanceId: 'wild_frontier_bear', definitionId: 'wild_ironhide_bear', waypoints: [[165, -155], [174, -146], [182, -160]], detectionRadius: 12 },
  // ---- foes lurking behind the houses and past the den (amber sight cones) ----
  { instanceId: 'enemy_back_scav_w', definitionId: 'highway_scavenger', waypoints: [[-44, 26], [-48, 33]], detectionRadius: 12.5, fovDegrees: 84 },
  { instanceId: 'enemy_back_scav_e', definitionId: 'highway_scavenger', waypoints: [[45, 34], [44, 27]], detectionRadius: 12.5, fovDegrees: 84 },
  { instanceId: 'enemy_back_raider', definitionId: 'berserk_raider', waypoints: [[40, 54], [48, 48]], detectionRadius: 13 },
  { instanceId: 'enemy_back_warden', definitionId: 'ironclad_warden', waypoints: [[-48, 54], [-56, 46]], detectionRadius: 12.5 },
  { instanceId: 'enemy_back_marksman', definitionId: 'clockwork_marksman', waypoints: [[24, 78], [32, 72]], detectionRadius: 14 },
  { instanceId: 'enemy_back_ronin', definitionId: 'ronin_duelist', waypoints: [[-26, 78], [-18, 84]], detectionRadius: 13.5 },
];

// The bubble-like companion is tameable, not a boss, but belongs in the tide realm
// rather than roaming the first village. Other backyard encounters are unchanged.
export function backyardSpawnsForIsland(island: number): EnemySpawnConfig[] {
  return BACKYARD_SPAWNS.filter(spawn => spawn.definitionId !== 'wild_bubbletide' || island === 7);
}

// ---- the extra beasts (data/companionsExtra.ts): five roaming slots round the village; each island fields a different set ----
// Slots keep clear of the plaza safe zone, the front road and the monster den (x within 27 of the middle, z 43..77).
export const ISLAND_BEAST_SLOTS: [number, number][][] = [
  [[-50, 10], [-44, 2], [-54, 18]],
  [[50, 8], [58, 0], [56, 16]],
  [[-20, -64], [-12, -72], [-28, -70]],
  [[55, -75], [61, -82], [52, -84]],
  [[-62, 34], [-56, 26], [-64, 42]],
];

/** which extra beast lives in each slot of an island: every island a different five, all eight appear across the realm */
export function islandBeastId(island: number, slot: number): string {
  return EXTRA_COMPANION_IDS[(island + slot * 3) % EXTRA_COMPANION_IDS.length];
}

export function islandBeastSpawns(island: number): EnemySpawnConfig[] {
  return ISLAND_BEAST_SLOTS.map((waypoints, k) => ({
    instanceId: `wild_new_${k}`,
    definitionId: `wild_${islandBeastId(island, k)}`,
    waypoints,
    detectionRadius: 12,
  }));
}
