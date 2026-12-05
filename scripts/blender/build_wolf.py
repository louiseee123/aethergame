"""Model the wolf's body, head and snout in Blender, in the existing IK rig's local coordinates."""
import bpy, json, math, os
from pathlib import Path
from mathutils import Vector

bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
objects=[]
def loft(part,rings,n=24):
    # z, center y, width, height; fur silhouette runs along the creature's spine.
    vs=[]
    for z,y,rx,ry in rings:
        for i in range(n):
            a=math.tau*i/n; vs.append((math.sin(a)*rx, y+math.cos(a)*ry, z))
    fs=[tuple(range(n))]
    for j in range(len(rings)-1):
        for i in range(n):
            a=j*n+i;b=j*n+(i+1)%n;fs.append((a,a+n,b+n,b))
    fs.append(tuple(reversed([(len(rings)-1)*n+i for i in range(n)])))
    mesh=bpy.data.meshes.new(part);mesh.from_pydata(vs,[],fs);mesh.update()
    obj=bpy.data.objects.new(part,mesh);bpy.context.scene.collection.objects.link(obj);obj['part']=part;objects.append(obj)

def tuft(part, root, tip, width):
    p=Vector(root);q=Vector(tip);d=(q-p).normalized()
    side=d.cross(Vector((0,1,0)))
    if side.length<.01: side=d.cross(Vector((1,0,0)))
    side.normalize();up=d.cross(side).normalized();v=[p+side*width,p+up*width*.55,p-side*width,p-up*width*.55,q]
    m=bpy.data.meshes.new(part);m.from_pydata(v,[],[(0,1,4),(1,2,4),(2,3,4),(3,0,4),(3,2,1,0)]);m.update()
    o=bpy.data.objects.new(part,m);bpy.context.scene.collection.objects.link(o);o['part']=part;objects.append(o)

loft('body',[(-.58,0,.015,.025),(-.50,0,.115,.14),(-.34,.0,.18,.21),(-.12,0,.165,.20),(.08,.01,.18,.22),(.25,.035,.205,.25),(.41,.04,.195,.245),(.55,.03,.15,.19),(.66,.01,.035,.06)],28)
# Strong layered ruff around the withers, not spikes under the saddle.
for side in [-1,1]:
    for i in range(5):
        z=.25+i*.065
        tuft('body',(side*.155,.14,z),(side*(.22+i*.006),.11-i*.009,z-.10),.045)
    for i in range(3): tuft('body',(side*.10,.205,.31+i*.07),(side*.15,.25,.22+i*.06),.035)
loft('head',[(-.11,0,.035,.045),(-.075,.005,.095,.09),(.015,.005,.125,.11),(.10,.005,.105,.088),(.15,-.006,.065,.058)],24)
for side in [-1,1]:
    for i in range(3): tuft('head',(side*.09,-.025-i*.018,-.015),(side*(.16+i*.012),-.07-i*.02,-.095),.025)
    for i in range(2): tuft('head',(side*.055,.065,.005+i*.035),(side*.08,.12,.00+i*.035),.018)
loft('muzzle',[(0,0,.087,.066),(.07,-.002,.081,.057),(.15,-.004,.066,.047),(.235,-.005,.049,.038),(.27,-.005,.015,.02)],20)
result={};deps=bpy.context.evaluated_depsgraph_get()
for o in objects:
    ev=o.evaluated_get(deps);m=ev.to_mesh();m.calc_loop_triangles();d=result.setdefault(o['part'],{'positions':[],'indices':[]}); off=len(d['positions'])//3
    for v in m.vertices:d['positions'].extend(round(float(x),5) for x in (o.matrix_world@v.co))
    for tri in m.loop_triangles:d['indices'].extend(off+i for i in tri.vertices)
    ev.to_mesh_clear()
out=Path(__file__).resolve().parents[2]/'src/assets/models/wolf-sculpt.json';out.write_text(json.dumps(result,separators=(',',':')))
print('Blender wolf:', {k:len(v['indices'])//3 for k,v in result.items()},flush=True);os._exit(0)
