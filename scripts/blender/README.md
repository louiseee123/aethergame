# Blender model sources

`build_hero_armor.py` and `build_wolf.py` use Blender's Python API (`bpy`, tested with Blender 4.2) to build and export the mesh data in `src/assets/models/`. Run from the repository root using Blender's bundled Python or a Python environment with `bpy` installed. For example:

```sh
python scripts/blender/build_hero_armor.py
python scripts/blender/build_wolf.py
```

The hero assets are organized in local coordinates for the existing animation joints. Materials are resolved by the game, not baked into the geometry, so look customization continues to work. The wolf body, head and muzzle fit the existing quadruped rig. These are original procedural Blender meshes, not downloaded marketplace models. Visual references consulted for shapes and proportions include the [Sketchfab samurai armor gallery](https://sketchfab.com/tags/samurai-armor) and [modular fantasy character proportions](https://www.fab.com/listings/a013690b-1872-4001-8f5b-fba061738357).

## Pose references

The hero's idle guard is inspired by the [sword-guard discussion in Game Developer](https://www.gamedeveloper.com/art/art-of-war-animating-realistic-sword-combat) and a [drawn iaido pose sequence](https://www.pinterest.com/eduardosart8/rpg-warrior-poses/): staggered planted feet, a modest knee bend, and the weapon held in front. The class idles retain distinct weapon-handling silhouettes; they are original procedural poses rather than copied animation data. The [idle animation overview](https://mocaponline.com/blogs/mocap-news/idle-animation-game-dev-guide) also informed subtle breathing and weight shifts.
