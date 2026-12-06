// Hostile fauna are deliberately separate from COMPANIONS_DB: they can never be caught.
import type { CompanionDefinition, EnemyDefinition } from '../core/types';
import type { AnimalKind } from '../world/creature/ImportedAnimal';
import type { EnemySpawnConfig } from '../systems/EnemyAIController';

type Hostile = { id: string; name: string; model: AnimalKind; tint: number; size: number; skill: string; position: [number, number]; flying?: boolean };
const roster: Hostile[] = [
  {id:'mosswidow', name:'Moss Widow', model:'Spider', tint:0x93b966, size:1.12, skill:'sp_web', position:[-130,-90]},
  {id:'ashspinner', name:'Ash Spinner', model:'Spider', tint:0xc87569, size:.95, skill:'sp_fang', position:[-160,-120]},
  {id:'frostweaver', name:'Frost Weaver', model:'Spider', tint:0x9ed7ef, size:1.2, skill:'sp_web', position:[-190,-90]},
  {id:'gloomfang', name:'Gloomfang Spider', model:'Spider', tint:0x9b78bf, size:1.05, skill:'sp_pounce', position:[-100,-60]},
  {id:'rusthornet', name:'Rust Hornet', model:'Wasp', tint:0xe89060, size:1, skill:'sp_fang', position:[95,-90], flying:true},
  {id:'dreadwasp', name:'Dread Wasp', model:'Wasp', tint:0xb085d0, size:1.16, skill:'sp_pounce', position:[125,-75], flying:true},
  {id:'mirestinger', name:'Mire Stinger', model:'Wasp', tint:0x91c26b, size:.93, skill:'sp_web', position:[155,-75], flying:true},
  {id:'ironsting', name:'Ironsting', model:'Wasp', tint:0xaab2c5, size:1.22, skill:'sp_shell', position:[185,-90], flying:true},
  {id:'thornbee', name:'Thorn Bee', model:'Armabee', tint:0xb2cb70, size:1.1, skill:'sp_fang', position:[-70,-90], flying:true},
  {id:'cinderbee', name:'Cinder Bee', model:'Armabee', tint:0xf49b74, size:1, skill:'ty_bite', position:[-85,-120], flying:true},
  {id:'stormbee', name:'Storm Bee', model:'Armabee', tint:0x93b8ee, size:.9, skill:'sp_pounce', position:[-55,-120], flying:true},
  {id:'nightdrone', name:'Night Drone', model:'Armabee', tint:0xad8bce, size:1.17, skill:'sp_shell', position:[-55,-150], flying:true},
  {id:'bramblecoil', name:'Bramble Coil', model:'Snake', tint:0x89b56c, size:1.05, skill:'sp_fang', position:[-130,-150]},
  {id:'emberscale', name:'Emberscale Serpent', model:'Snake', tint:0xed9468, size:1.2, skill:'ty_bite', position:[-160,-150]},
  {id:'mistcoil', name:'Mist Coil', model:'Snake', tint:0x9bd7d5, size:.95, skill:'sp_web', position:[-190,-150]},
  {id:'nightadder', name:'Night Adder', model:'Snake', tint:0x9d86cb, size:1.1, skill:'sp_pounce', position:[-130,-180]},
  {id:'bogmaw', name:'Bogmaw', model:'Frog', tint:0x8dbb69, size:1.15, skill:'ty_stomp', position:[80,-60]},
  {id:'blighttoad', name:'Blight Toad', model:'Frog', tint:0xc89acc, size:1.24, skill:'sp_shell', position:[140,-45]},
  {id:'ruinrat', name:'Ruin Rat', model:'Rat', tint:0xc19d7d, size:1.1, skill:'ty_bite', position:[125,-150]},
  {id:'shardgnaw', name:'Shardgnaw', model:'Rat', tint:0x8cb7df, size:1.05, skill:'sp_pounce', position:[155,-135]},
];

export const HOSTILE_CREATURES: Record<string, Hostile & { rig: CompanionDefinition }> = Object.fromEntries(roster.map(h => [h.id, {
  ...h,
  rig: { id:`hostile_${h.id}`, name:h.name, title:'Hostile Creature', species:h.flying ? 'hawk' : 'wolf', rarity:'Uncommon', lore:'',
    baseHp:70, baseAttack:16, baseDefense:9, baseSpeed:17, baseCatchRate:0, passiveAuraText:'', passiveBonus:{},
    signatureSkill:{name:'Strike',description:'',powerMultiplier:1,cooldown:2},
    visual:{primaryColor:h.tint,secondaryColor:0x303040,eyeOrGlowColor:0xff5555,scale:h.size,flies:h.flying} } as CompanionDefinition,
}]));

export function hostileEnemyDefinitions(): EnemyDefinition[] {
  return roster.map((h, i) => {
    const hp = 65 + (i % 4) * 10;
    return { id:`hostile_${h.id}`, name:h.name, title:'Hostile Creature · Cannot be captured', archetype:'WildBeast', hostileCreatureId:h.id,
      level:3 + i % 4, attributes:{ maxHp:hp, hp, attack:15 + i % 5, defense:8 + i % 4, speed:14 + i % 6, accuracy:95, critChance:10, critDamage:1.5 },
      weaponId:'iron_shortsword', naturalWeapon:{name:'Fangs and Claws',category:'melee',subType:'Heavy Blade',skillIds:[],baseDamage:15 + i % 5},
      extraSkillIds:[h.skill], aiHealCharges:0, xpReward:55 + i % 4 * 10, goldReward:20 + i % 4 * 5,
      lootTable:[{itemId:'aether_shard',chance:.15}], challengeQuote:`The ${h.name} attacks!`,
      visual:{coatColor:h.tint,trimColor:0x332a34,hatType:'bandana',scale:h.size} };
  });
}

export const HOSTILE_SPAWNS: EnemySpawnConfig[] = roster.map(h => {
  const [x,z] = h.position;
  return { instanceId:`hostile_${h.id}`, definitionId:`hostile_${h.id}`, waypoints:[[x,z],[x+3,z+2],[x-2,z+3]], detectionRadius:11, fovDegrees:105 };
});
