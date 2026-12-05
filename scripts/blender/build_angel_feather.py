"""Original soft feather template for the Celestial's articulated wings.
Run from the repository root with Blender Python / bpy. The game instances,
mirrors, layers and flexes this mesh; coordinates are in local feather space.
"""
import bpy
import math
import json
import os

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
rows, cols = 12, 4
vertices, faces = [], []
for j in range(rows + 1):
    t = j / rows
    # Rounded base, broad vane and soft taper. A slight asymmetric notch
    # avoids the sharp, ruler-straight outline of a steel blade.
    width = .5 * (math.sin(math.pi * (t ** .82)) ** .68)
    for i in range(cols + 1):
        across = i / cols * 2 - 1
        asym = 1 + .12 * across
        x = across * width * asym + .065 * t * t
        y = -t
        z = .035 * math.sin(math.pi * t) * (1 - across * across) + .045 * t * t
        # soft, shallow barbs, not a metallic ridge
        z += .003 * math.sin(t * 32 + across * 5) * abs(across)
        vertices.append((x, y, z))
for j in range(rows):
    for i in range(cols):
        a = j * (cols + 1) + i
        faces.extend([(a, a + cols + 1, a + 1), (a + 1, a + cols + 1, a + cols + 2)])
mesh = bpy.data.meshes.new('Angel Feather')
mesh.from_pydata(vertices, [], faces)
mesh.update()
obj = bpy.data.objects.new('Angel Feather', mesh)
bpy.context.collection.objects.link(obj)
for poly in mesh.polygons:
    poly.use_smooth = True
out = {'positions': [round(v, 6) for p in vertices for v in p], 'indices': [v for f in faces for v in f]}
os.makedirs('src/assets/models', exist_ok=True)
with open('src/assets/models/angel-feather.json', 'w') as f:
    json.dump(out, f, separators=(',', ':'))
print('Exported angel feather', len(vertices), len(faces), flush=True)
os._exit(0)
