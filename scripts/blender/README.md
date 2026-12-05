# Blender model sources

`build_hero_armor.py` and `build_wolf.py` use Blender's Python API (`bpy`, tested with Blender 4.2) to build and export the mesh data in `src/assets/models/`. Run from the repository root using Blender's bundled Python or a Python environment with `bpy` installed. For example:

```sh
python scripts/blender/build_hero_armor.py
python scripts/blender/build_wolf.py
```

The hero assets are organized in local coordinates for the existing animation joints. Materials are resolved by the game, not baked into the geometry, so look customization continues to work. The wolf body, head and muzzle fit the existing quadruped rig. These are original procedural Blender meshes, not downloaded marketplace models. Visual references consulted for shapes and proportions include the [Sketchfab samurai armor gallery](https://sketchfab.com/tags/samurai-armor) and [modular fantasy character proportions](https://www.fab.com/listings/a013690b-1872-4001-8f5b-fba061738357).

## Pose references

The hero's idle guard is inspired by the [sword-guard discussion in Game Developer](https://www.gamedeveloper.com/art/art-of-war-animating-realistic-sword-combat) and a [drawn iaido pose sequence](https://www.pinterest.com/eduardosart8/rpg-warrior-poses/): staggered planted feet, a modest knee bend, and the weapon held in front. The class idles retain distinct weapon-handling silhouettes; they are original procedural poses rather than copied animation data. The [idle animation overview](https://mocaponline.com/blogs/mocap-news/idle-animation-game-dev-guide) also informed subtle breathing and weight shifts.

### Assassin redesign references

The Assassin's open, fitted leather hood, lower-face mask, crossed harness and
narrow paired blades take visual cues from hooded leather armour and stylized
stealth concepts, not downloaded model assets:

- https://www.darkknightarmoury.com/product/assassin-leather-hood/
- https://wargamesbuildings.co.uk/product/assassin-in-studded-leather-armour/
- https://creator.nightcafe.studio/creation/KoAFgA239GFqTsL8WvrP

The hood, face and harness are authored in Blender; the articulated arms and
continuous cape remain separate rig parts.

### Locomotion frame references

The original procedural gait uses the contact/down/passing/up walk drawings
([Rusty Animator frame chart](https://rustyanimator.com/walk-cycle-animation/))
and the contact/down/push/airborne run drawings
([AnimSchool key poses](https://blog.animschool.edu/2024/04/10/the-key-poses-of-a-run-cycle/))
as timing and silhouette guides. Walk uses overlapping stance phases; run uses
shorter contacts and a flight phase, with stronger recovery, counter-rotation,
forward lean and delayed arm swing. Stride and cadence still follow measured
movement, and weapon-specific carries, IK and action blends remain in control.

### Celestial wing references

The original `build_angel_feather.py` Blender mesh supplies curved, tapered
feathers for two jointed wings. The renderer overlaps long primaries, mid-sized
secondaries and small coverts, with flexible tips and matte two-sided materials.
The layered anatomy and shoulder attachment were informed by [covert feather
anatomy](https://en.wikipedia.org/wiki/Covert_feather) and [angel wing shape and
feather layering](https://www.alibaba.com/product-insights/mastering-the-art-of-drawing-angel-wings-step-by-step-techniques-for-realistic-and-elegant-designs.html).
