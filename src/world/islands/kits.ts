// One architecture kit per island: the same village layout is rebuilt in each culture's materials and shapes.
export type KitStyle = 'timber' | 'adobe' | 'longhouse' | 'forge' | 'mushroom' | 'crystal' | 'pagoda' | 'dome' | 'temple' | 'monolith';

export interface Kit {
  id: string;
  style: KitStyle;
  wall: number;
  wall2: number;
  trim: number;
  roof: number;
  roof2: number;
  base: number;
  accent: number;
  accent2: number;
  glow: number;
  plaza: number;
  plaza2: number;
  /** foliage colour for village trees / planters */
  leaf: number;
}

export const KITS: Kit[] = [
  { id: 'oakridge', style: 'timber', wall: 0xe3d6bd, wall2: 0xcdbb98, trim: 0x4b3621, roof: 0x8a3a2c, roof2: 0x6e2c22, base: 0x777b83, accent: 0xb45309, accent2: 0x2f6b4f, glow: 0xffcf7c, plaza: 0x9a9488, plaza2: 0x7d776c, leaf: 0x3f7d3a },
  { id: 'sunscorch', style: 'adobe', wall: 0xe2b87a, wall2: 0xd49a5a, trim: 0x7a4a2a, roof: 0xd9a35f, roof2: 0xf2d28b, base: 0xb98a5a, accent: 0x1fa5a0, accent2: 0xd94f2b, glow: 0xffb347, plaza: 0xd9b982, plaza2: 0xc19a64, leaf: 0x7a9a3a },
  { id: 'frostspire', style: 'longhouse', wall: 0x8b6b4a, wall2: 0x6d513a, trim: 0x3a2a20, roof: 0xe6eef6, roof2: 0x9fb6c8, base: 0x6b7280, accent: 0x2b6cb0, accent2: 0xb7791f, glow: 0xffd9a0, plaza: 0xc4d3df, plaza2: 0xa4b6c6, leaf: 0x2f6a58 },
  { id: 'caldera', style: 'forge', wall: 0x3b3d46, wall2: 0x2b2d34, trim: 0x1a1b20, roof: 0x4a4f5a, roof2: 0x7a2e1f, base: 0x23252b, accent: 0xff5a1f, accent2: 0xc99e32, glow: 0xff8a3a, plaza: 0x4a433f, plaza2: 0x35302d, leaf: 0x5a3a2a },
  { id: 'mire', style: 'mushroom', wall: 0xcdb98f, wall2: 0xb59e72, trim: 0x4a3b2a, roof: 0x3fa58a, roof2: 0x7c3aa5, base: 0x4a3d2e, accent: 0x7ee081, accent2: 0xe879f9, glow: 0x9dff9a, plaza: 0x5a5a3a, plaza2: 0x474a2e, leaf: 0x3a7a4a },
  { id: 'skycrag', style: 'crystal', wall: 0x7a6d96, wall2: 0x938fb0, trim: 0x3a3050, roof: 0xb48cff, roof2: 0x7a5fd0, base: 0x4b4560, accent: 0xe879f9, accent2: 0x38bdf8, glow: 0xe0b8ff, plaza: 0x7a7092, plaza2: 0x5d5574, leaf: 0x8a6bd0 },
  { id: 'sakura', style: 'pagoda', wall: 0xf5ecdc, wall2: 0xd8c7a6, trim: 0x8b1e1e, roof: 0x3d4a5c, roof2: 0x2b3441, base: 0x8a8a8a, accent: 0xf4a6c0, accent2: 0xc2410c, glow: 0xffe0a0, plaza: 0xd6c9b6, plaza2: 0xb8a98f, leaf: 0xf4a6c0 },
  { id: 'chronopolis', style: 'dome', wall: 0x7fb6b0, wall2: 0x4f8d8a, trim: 0xc99e32, roof: 0x3f7f86, roof2: 0xc99e32, base: 0x57706f, accent: 0xf59e0b, accent2: 0xfb7185, glow: 0x9ff0ff, plaza: 0x6f8f8c, plaza2: 0x587371, leaf: 0xfb7185 },
  { id: 'celestia', style: 'temple', wall: 0xf4efe4, wall2: 0xe2d9c4, trim: 0xd9a82a, roof: 0xf7f2e8, roof2: 0xd9a82a, base: 0xcfc7b4, accent: 0x38bdf8, accent2: 0xd9a82a, glow: 0xfff1b0, plaza: 0xeee6d2, plaza2: 0xd9ceb4, leaf: 0xd9a82a },
  { id: 'nexus', style: 'monolith', wall: 0x4a4478, wall2: 0x5d5694, trim: 0x8b5cf6, roof: 0x2a2450, roof2: 0x6d28d9, base: 0x2c2748, accent: 0x22d3ee, accent2: 0xe879f9, glow: 0x7dd3fc, plaza: 0x4a4370, plaza2: 0x383158, leaf: 0x8b5cf6 },
];

/** colours for the fixed outposts (shrine ruin, outlaw camp, clockwork mill, citadel) so they match each island */
export interface StructPal {
  stone: number;
  wood: number;
  tent: number;
  brick: number;
  rust: number;
  obsidian: number;
  brass: number;
}

export const STRUCT: StructPal[] = [
  { stone: 0x7a8288, wood: 0x5c4028, tent: 0x993322, brick: 0x5c4d46, rust: 0x8b4513, obsidian: 0x2a2d34, brass: 0xd97706 },
  { stone: 0xc9a878, wood: 0x7a5a3a, tent: 0xc2842f, brick: 0xb98a5a, rust: 0x9a5a2a, obsidian: 0x5a4630, brass: 0xe3b73a },
  { stone: 0x9aa7b4, wood: 0x4a3a2c, tent: 0x2b6cb0, brick: 0x6b7482, rust: 0x5a6a7a, obsidian: 0x2c3a4a, brass: 0xb8c6d4 },
  { stone: 0x3a3436, wood: 0x2a2022, tent: 0x7a1f1a, brick: 0x3a2f2e, rust: 0xb4400f, obsidian: 0x1a1618, brass: 0xff7a1a },
  { stone: 0x5a6a52, wood: 0x4a3a28, tent: 0x4a7a3a, brick: 0x4a4a38, rust: 0x6a5a2a, obsidian: 0x2a3a2c, brass: 0xb89a52 },
  { stone: 0x6a5a9a, wood: 0x4a3a60, tent: 0x7a3fb0, brick: 0x544a82, rust: 0x8a62d8, obsidian: 0x2a2050, brass: 0xe0b8ff },
  { stone: 0x9a9a92, wood: 0x5a3a2a, tent: 0xc2301f, brick: 0x6f6a60, rust: 0x8a3a2a, obsidian: 0x2a2a32, brass: 0xd9a82a },
  { stone: 0x7a9a96, wood: 0x4a3a30, tent: 0x3a8a8a, brick: 0x57706f, rust: 0x8a6a3a, obsidian: 0x2a4a50, brass: 0xc99e32 },
  { stone: 0xe2dccb, wood: 0xcdb98a, tent: 0xf4efe4, brick: 0xd9ceb4, rust: 0xd9a82a, obsidian: 0x8a8a90, brass: 0xe3b73a },
  { stone: 0x3a3470, wood: 0x2a2450, tent: 0x6d28d9, brick: 0x2d2658, rust: 0x22d3ee, obsidian: 0x15112b, brass: 0xe879f9 },
];
