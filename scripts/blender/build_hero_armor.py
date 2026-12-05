"""Author modular low-poly hero armor in Blender and export local-joint mesh data.

Run with bpy 4.2: python scripts/blender/build_hero_armor.py
Coordinates are in the game's joint-local convention: +Y up, +Z forward.
The resulting JSON is geometry only; the game supplies recolorable materials and its IK rig.
"""
import bpy, bmesh, json, math, os
from pathlib import Path
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
out = ROOT / 'src/assets/models'
out.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
objects = []

def add_mesh(role, material, verts, faces, bevel=0):
    mesh = bpy.data.meshes.new(role+'_'+material)
    mesh.from_pydata(verts, [], faces); mesh.update()
    obj = bpy.data.objects.new(role+'_'+material, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj['part'], obj['material_key'] = role, material
    if bevel:
        mod = obj.modifiers.new('soft forged edges', 'BEVEL')
        mod.width = bevel; mod.segments = 2
    objects.append(obj)
    return obj

def fit_z(role,x,y,z):
    # Project breastplate layers onto the tapered elliptical torso, rather than
    # placing flat shields at a fixed distance in front of the body.
    if role == 'torso' and abs(z) > .16:
        rings=[(-.14,.235,.17),(.02,.25,.18),(.25,.30,.21),(.48,.34,.22),(.59,.26,.17)]
        yy=max(rings[0][0],min(rings[-1][0],y))
        for (y0,rx0,rz0),(y1,rx1,rz1) in zip(rings,rings[1:]):
            if yy <= y1:
                t=(yy-y0)/(y1-y0);rx=rx0+(rx1-rx0)*t;rz=rz0+(rz1-rz0)*t;break
        surface=rz*math.sqrt(max(.025,1-(x/rx)**2))
        return math.copysign(surface+max(.006,abs(z)-.21),z)
    if abs(z) < .07: return z
    curvature = 2.0 if ('Forearm' in role or 'Shin' in role or 'Leg' in role) else 1.0 if 'Arm' in role else .45 if role.startswith('head') else 0
    return z - math.copysign(curvature*x*x,z)

def plate(role, mat, xy, z, depth=.028, bevel=.008):
    n=len(xy)
    v=[(x,y,z-depth/2) for x,y in xy]+[(x,y,z+depth/2) for x,y in xy]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    # Subdivide the broad faces before wrapping, so the centre follows the
    # curved body too; bending only the perimeter makes a floating flat slab.
    fitted=role == 'torso' and abs(z)>.16
    face_fitted=role == 'head' and z>=.14
    obj=add_mesh(role,mat,v,faces,0 if fitted or face_fitted else bevel)
    if fitted or face_fitted:
        bm=bmesh.new();bm.from_mesh(obj.data)
        bmesh.ops.triangulate(bm,faces=list(bm.faces))
        bmesh.ops.subdivide_edges(bm,edges=list(bm.edges),cuts=4 if face_fitted else 3,use_grid_fill=True)
        for vertex in bm.verts:
            x,y,zz=vertex.co
            if face_fitted:
                # Fit every face layer to the actual head shell, not to a flat
                # plane floating in front of it. Clamp the silhouette at the
                # cheek/jaw and retain thin layered offsets for eyes and trim.
                rings=[(-.15,.10,.10),(-.11,.145,.145),(.04,.17,.16),(.16,.15,.15),(.24,.11,.10),(.27,.025,.025)]
                yy=max(rings[0][0],min(rings[-1][0],y))
                for (y0,rx0,rz0),(y1,rx1,rz1) in zip(rings,rings[1:]):
                    if yy<=y1:
                        t=(yy-y0)/(y1-y0);rx=rx0+(rx1-rx0)*t;rz=rz0+(rz1-rz0)*t;break
                x=max(-rx*.94,min(rx*.94,x));vertex.co.x=x
                surface=rz*math.sqrt(max(0,1-(x/rx)**2))
                vertex.co.z=surface+.014+(z-.16)*.32+(zz-z)*.32
            else:
                vertex.co.z=fit_z(role,x,y,z)+(zz-z)
        bm.to_mesh(obj.data);bm.free();obj.data.update()
    else:
        for vertex in obj.data.vertices:
            x,y,zz=vertex.co;vertex.co.z=fit_z(role,x,y,z)+(zz-z)
        obj.data.update()
    return obj

def box(role,mat,center,size,bevel=.004):
    x,y,z=center; a,b,c=[v/2 for v in size]
    return add_mesh(role,mat,[(x+dx*a,y+dy*b,z+dz*c) for dx,dy,dz in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]],[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],bevel)

def shell(role,mat,rings,n=16):
    # rings = (height, width-radius, depth-radius); capped faceted armor forms.
    verts=[]
    for y,rx,rz in rings:
        for i in range(n):
            a=2*math.pi*i/n; verts.append((rx*math.sin(a),y,rz*math.cos(a)))
    faces=[tuple(reversed(range(n)))]
    for j in range(len(rings)-1):
        for i in range(n):
            a=j*n+i; b=j*n+(i+1)%n; faces.append((a,b,b+n,a+n))
    faces.append(tuple((len(rings)-1)*n+i for i in range(n)))
    # Arms and legs run downward from the joint: reverse their winding so
    # the outside remains visible with normal front-face culling.
    if rings[-1][0] < rings[0][0]: faces=[tuple(reversed(face)) for face in faces]
    return add_mesh(role,mat,verts,faces,.004)

def stud(role,mat,x,y,z,r=.012):
    n=8; v=[(x,y,fit_z(role,x,y,z)+.009)]+[(x+r*math.cos(i*math.tau/n),y+r*math.sin(i*math.tau/n),fit_z(role,x+r*math.cos(i*math.tau/n),y+r*math.sin(i*math.tau/n),z)) for i in range(n)]
    return add_mesh(role,mat,v,[(0,1+i,1+(i+1)%n) for i in range(n)])

def stroke(role,mat,points,z,width=.009):
    for (x1,y1),(x2,y2) in zip(points,points[1:]):
        dx=x2-x1;dy=y2-y1;l=max(.0001,math.hypot(dx,dy)); nx=-dy/l*width/2;ny=dx/l*width/2
        plate(role,mat,[(x1+nx,y1+ny),(x1-nx,y1-ny),(x2-nx,y2-ny),(x2+nx,y2+ny)],z,.009,.001)

def mirrored(points,s): return [(x*s,y) for x,y in points] if s>0 else [(x*s,y) for x,y in reversed(points)]

def head_base(kind, role, mat, accent):
    # Each face has its own silhouette rather than sharing a featureless mask.
    shell(role, mat, [(-.15,.10,.10),(-.11,.145,.145),(.04,.17,.16),(.16,.15,.15),(.24,.11,.10),(.27,.025,.025)], 20)
    if kind == 'marksman':
        # A human face below a scarf and a single brass sight lens.
        plate(role,'face',[(-.12,.11),(-.09,.15),(.09,.15),(.12,.11),(.10,-.06),(.065,-.12),(0,-.145),(-.065,-.12),(-.10,-.06)],.155,.045,.012)
        plate(role,'leatherDark',[(-.12,-.015),(.12,-.015),(.11,-.095),(0,-.15),(-.11,-.095)],.19,.022,.008)
        plate(role,'faceLight',[(-.025,.045),(.025,.045),(.027,-.01),(0,-.025),(-.027,-.01)],.19,.025,.006)
        for s in [-1,1]:
            plate(role,'voidFace',mirrored([(.025,.085),(.105,.09),(.10,.06),(.025,.055)],s),.188,.009,.002)
            plate(role,'eyes',mirrored([(.045,.077),(.08,.077),(.08,.062),(.045,.062)],s),.199,.004,.002)
        plate(role,'gold',[(.015,.105),(.11,.105),(.13,.09),(.13,.045),(.11,.025),(.015,.025)],.207,.014,.004)
        plate(role,'eyes',[(.033,.09),(.105,.09),(.11,.08),(.11,.05),(.033,.05)],.217,.006,.003)
        return
    if kind == 'samurai':
        plate(role,'lac2',[(-.16,.08),(-.13,.16),(-.07,.17),(0,.14),(.07,.17),(.13,.16),(.16,.08),(.12,-.10),(0,-.18),(-.12,-.10)],.16,.04,.01)
        plate(role,'voidFace',[(-.115,.08),(-.02,.06),(0,.045),(.02,.06),(.115,.08),(.10,.015),(0,-.005),(-.10,.015)],.19,.015,.004)
        plate(role,'lacRed',[(-.105,-.035),(-.075,-.11),(0,-.145),(.075,-.11),(.105,-.035)],.198,.022,.007)
        for s in [-1,1]:
            plate(role,'gold',mirrored([(.02,-.03),(.045,-.03),(.04,-.10),(.025,-.07)],s),.216,.01,.002)
            stroke(role,'gold',mirrored([(.095,.02),(.105,-.07),(.06,-.11)],s),.212,.008)
    elif kind == 'cavalier':
        plate(role,'steel2',[(-.15,.12),(-.10,.17),(.10,.17),(.15,.12),(.14,-.06),(.09,-.15),(0,-.18),(-.09,-.15),(-.14,-.06)],.16,.05,.01)
        plate(role,'voidFace',[(-.12,.075),(-.03,.06),(0,.05),(.03,.06),(.12,.075),(.10,.02),(0,.005),(-.10,.02)],.192,.012,.003)
        stroke(role,'gold',[(0,.16),(0,-.15)],.22,.015)
        for y in [-.035,-.065,-.095]:
            for s in [-1,1]: stroke(role,'voidFace',mirrored([(.035,y),(.095,y+.01)],s),.22,.009)
    elif kind == 'celestial':
        plate(role,'steel',[(-.145,.09),(-.11,.15),(.11,.15),(.145,.09),(.10,-.10),(0,-.16),(-.10,-.10)],.16,.045,.01)
        plate(role,'voidFace',[(-.115,.075),(-.03,.06),(0,.045),(.03,.06),(.115,.075),(.10,.02),(0,.005),(-.10,.02)],.19,.012,.003)
        plate(role,'steel2',[(-.09,-.015),(0,-.035),(.09,-.015),(.07,-.105),(0,-.14),(-.07,-.105)],.205,.018,.006)
        for s in [-1,1]: stroke(role,'gold',mirrored([(.11,.02),(.085,-.08),(.02,-.13)],s),.22,.008)
    elif kind == 'assassin':
        # A visible brow and fitted leather half-mask within the hood.
        plate(role,'face',[(-.12,.12),(-.09,.16),(.09,.16),(.12,.12),(.10,-.06),(0,-.14),(-.10,-.06)],.159,.035,.008)
        plate(role,'leatherDark',[(-.125,.01),(0,-.015),(.125,.01),(.10,-.105),(0,-.16),(-.10,-.105)],.191,.024,.007)
        for s in [-1,1]: stroke(role,'trim',mirrored([(.11,-.02),(.085,-.09),(.015,-.13)],s),.208,.005)
        stroke(role,'lacRed',[(-.07,-.04),(0,-.055),(.07,-.04)],.212,.006)
    else: # mage, a hooded arcane mask
        plate(role,'blk2',[(-.14,.10),(-.09,.16),(.09,.16),(.14,.10),(.11,-.09),(0,-.16),(-.11,-.09)],.16,.045,.012)
        plate(role,'voidFace',[(-.115,.08),(-.03,.06),(0,.045),(.03,.06),(.115,.08),(.10,.015),(0,0),(-.10,.015)],.19,.012,.003)
        plate(role,'gold',[(-.035,-.035),(0,.005),(.035,-.035),(0,-.075)],.215,.012,.004)
        for s in [-1,1]: stroke(role,'trim',mirrored([(.12,.035),(.08,-.08),(.02,-.13)],s),.21,.009)
    for s in [-1,1]:
        plate(role,'eyes',mirrored([(.025,.05),(.105,.065),(.095,.037),(.03,.025)],s),.209,.007,.002)

def limbs(k):
    # Entirely new tapered thigh, shin, boot and sleeve shapes on the animated joint groups.
    plate_mat={'samurai':'lac','cavalier':'steel','celestial':'steel2','mage':'blk2','marksman':'leatherDark','assassin':'blk2'}[k]
    trim='gold' if k in ('samurai','cavalier','celestial') else 'trim'
    under='cloth' if k in ('marksman','mage') else 'blk'
    for side,prefix in [(1,'left'),(-1,'right')]:
        arm=prefix+'Arm'; fore=prefix+'Forearm'; thigh=prefix+'Leg'; shin=prefix+'Shin'; foot=prefix+'Foot'
        shell(arm,under,[(.015,.104,.10),(-.12,.095,.092),(-.30,.07,.075)],16)
        # A flexible under-sleeve at the elbow overlaps both shells as they
        # bend, rather than exposing their flat ends as detached cylinders.
        shell(arm,under,[(-.235,.04,.04),(-.26,.068,.068),(-.31,.082,.082),(-.36,.066,.066),(-.385,.035,.035)],16)
        shell(fore,plate_mat,[(.025,.085,.085),(-.08,.10,.095),(-.23,.075,.074),(-.32 if side==1 else -.28,.068,.065)],16)
        plate(fore,trim,[(-.067,-.06),(.067,-.06),(.055,-.23),(0,-.26),(-.055,-.23)],.078,.02,.005)
        plate(fore,plate_mat,[(-.045,-.075),(.045,-.075),(.035,-.21),(0,-.23),(-.035,-.21)],.092,.012,.004)
        for y in [-.085,-.15,-.21]: stud(fore,trim,0,y,.105,.007)
        shell(thigh,under,[(.035,.12,.12),(-.08,.13,.125),(-.30,.105,.105),(-.49,.085,.085)],18)
        shell(thigh,under,[(-.41,.045,.045),(-.44,.072,.072),(-.49,.089,.089),(-.54,.07,.07),(-.57,.04,.04)],16)
        plate(thigh,plate_mat,[(-.105,-.075),(.105,-.075),(.085,-.32),(0,-.39),(-.085,-.32)],.10,.04,.009)
        stroke(thigh,trim,[(-.08,-.13),(0,-.18),(.08,-.13)],.128,.009)
        shell(shin,under,[(.02,.09,.09),(-.10,.105,.10),(-.28,.075,.075),(-.39,.068,.07)],16)
        plate(shin,plate_mat,[(-.10,.035),(0,.07),(.10,.035),(.085,-.27),(0,-.33),(-.085,-.27)],.08,.04,.008)
        plate(shin,trim,[(-.064,-.02),(0,.01),(.064,-.02),(.05,-.21),(0,-.26),(-.05,-.21)],.106,.012,.004)
        plate(shin,plate_mat,[(-.045,-.035),(0,-.015),(.045,-.035),(.035,-.20),(0,-.23),(-.035,-.20)],.118,.01,.003)
        # Long rounded shoe with a toe cap instead of the old spherical toe.
        box(foot,plate_mat,(0,-.03,.065),(.15,.085,.30),.018)
        plate(foot,trim,[(-.07,-.015),(-.06,.02),(.06,.02),(.07,-.015),(.045,-.065),(-.045,-.065)],.215,.025,.006)
        for y in [-.06,-.11,-.16]: stroke(shin,trim,[(-.07,y),(.07,y)],.126,.006)

def shoulders(k, mat, trim, kind):
    for side,role in [(1,'leftArm'),(-1,'rightArm')]:
        # A closed, curved pauldron surrounds the shoulder pivot; the layered
        # panels below sit on it instead of floating in front of the sleeve.
        shell(role,mat,[(.12,.10,.10),(.07,.15,.14),(-.05,.15,.14),(-.16,.115,.11)],18)
        if kind=='assassin':
            shell(role,'leatherDark',[(.09,.105,.105),(.03,.125,.12),(-.10,.12,.115),(-.15,.10,.10)],18)
            for i in range(3):
                stroke(role,'trim',mirrored([(-.075,-.025-i*.035),(.075,-.025-i*.035)],side),.12,.005)
        elif kind=='samurai':
            for i in range(3):
                y=.055-i*.085; w=.22+i*.035
                plate(role,mat,mirrored([(-.12,y+.035),(.13,y+.035),(.16+i*.01,y-.055),(-.14,y-.06)],side),.08+i*.008,.035,.007)
                stroke(role,trim,mirrored([(-.11,y-.035),(.14,y-.035)],side),.107+i*.008,.008)
        elif kind=='cavalier':
            plate(role,mat,mirrored([(-.17,.055),(-.12,.16),(.10,.18),(.22,.07),(.18,-.08),(.10,-.14),(-.12,-.12)],side),.065,.07,.012)
            plate(role,trim,mirrored([(-.12,.07),(-.07,.13),(.10,.14),(.16,.055),(.11,-.015),(-.10,-.035)],side),.11,.018,.005)
            plate(role,mat,mirrored([(.11,.12),(.20,.25),(.17,.07)],side),.045,.045,.004)
        else:
            plate(role,mat,mirrored([(-.16,.07),(-.09,.13),(.12,.13),(.18,.04),(.13,-.08),(-.13,-.09)],side),.075,.055,.009)
            plate(role,trim,mirrored([(-.115,.06),(-.06,.10),(.10,.09),(.14,.04),(.09,-.025),(-.10,-.035)],side),.11,.015,.003)
        for i in range(3): stud(role,trim,side*(-.085+i*.085),-.055,.132,.009)

def torso(k):
    if k=='samurai': main,edge='lac','gold'
    elif k=='cavalier': main,edge='steel','gold'
    elif k=='celestial': main,edge='steel2','gold'
    elif k=='marksman': main,edge='leatherDark','trim'
    elif k=='mage': main,edge='clothDark','trim'
    else: main,edge='blk2','lilac'
    shell('torso',main,[(-.14,.235,.17),(.02,.25,.18),(.25,.30,.21),(.48,.34,.22),(.59,.26,.17)],20)
    if k=='samurai':
        # Separate lacquer lames, contrasting cords and metal fasteners.
        for i in range(5):
            y=-.11+i*.125; w=.25+i*.017
            plate('torso','lac2',[(-w,y),(-w-.02,y+.095),(w+.02,y+.095),(w,y)],.215+i*.003,.03,.008)
            stroke('torso','lacRed',[(-w+.045,y+.025),(w-.045,y+.025)],.24+i*.003,.012)
            for x in [-w+.055,-w/2,0,w/2,w-.055]: stud('torso','gold',x,y+.065,.24+i*.003,.009)
        plate('torso','lac',[(-.29,.45),(-.19,.58),(.19,.58),(.29,.45),(.21,.37),(-.21,.37)],.24,.034,.009)
        stroke('torso','gold',[(-.25,.46),(0,.39),(.25,.46)],.265,.013)
        plate('torso','gold',[(-.046,.46),(0,.505),(.046,.46),(0,.415)],.28,.012,.003)
    elif k in ('cavalier','celestial'):
        plate('torso','steel2',[(-.29,.49),(-.22,.56),(0,.48),(.22,.56),(.29,.49),(.24,.10),(0,-.10),(-.24,.10)],.225,.06,.014)
        plate('torso',main,[(-.235,.44),(0,.37),(.235,.44),(.19,.12),(0,-.04),(-.19,.12)],.27,.035,.009)
        stroke('torso',edge,[(-.23,.44),(0,.36),(.23,.44)],.295,.018)
        stroke('torso',edge,[(-.19,.13),(0,-.035),(.19,.13)],.295,.014)
        plate('torso',edge,[(-.065,.29),(0,.37),(.065,.29),(0,.20)],.305,.012,.004)
        for side in [-1,1]:
            for i in range(3): stud('torso',edge,side*(.14+i*.022),.3-i*.07,.30,.012)
    else:
        # Deep sculpted lapels and a fitted, visibly different central garment.
        plate('torso','cloth',[(-.22,.47),(-.13,.57),(0,.43),(.13,.57),(.22,.47),(.17,-.10),(-.17,-.10)],.21,.055,.012)
        for s in [-1,1]:
            plate('torso',main,mirrored([(.04,.44),(.19,.56),(.30,.46),(.23,.17),(.15,-.10),(.04,-.07),(.12,.20)],s),.25,.045,.009)
            stroke('torso',edge,mirrored([(.19,.53),(.10,.37),(.15,.24),(.06,-.04)],s),.28,.014)
            for i in range(4): stud('torso',edge,s*.04,.27-i*.075,.29,.01)
        if k=='marksman':
            stroke('torso','gold',[(-.22,.44),(.20,-.02)],.29,.04)
            for i in range(4): stud('torso','gold',-.16+i*.09,.37-i*.095,.31,.017)
        elif k=='mage':
            plate('torso','gold',[(-.065,.35),(0,.43),(.065,.35),(0,.27)],.30,.02,.004)
        elif k=='assassin':
            stroke('torso','leather',[(-.23,.45),(.20,.02)],.30,.048)
            stroke('torso','lacRed',[(.23,.44),(-.17,.03)],.302,.027)
            for i in range(4): stud('torso','trim',-.18+i*.095,.40-i*.095,.31,.009)
            plate('torso','trim',[(-.035,.25),(0,.285),(.035,.25),(0,.215)],.315,.012,.003)
    # Built-up back panel, visible while following the hero in third person.
    plate('torso', main, [(-.22,.48),(-.18,.54),(.18,.54),(.22,.48),(.18,.04),(0,-.08),(-.18,.04)], -.218, .045, .009)
    plate('torso', edge, [(-.17,.40),(0,.33),(.17,.40),(.14,.12),(0,.015),(-.14,.12)], -.247, .015, .004)
    plate('torso', main, [(-.145,.37),(0,.30),(.145,.37),(.12,.14),(0,.04),(-.12,.14)], -.26, .016, .004)
    for side in [-1,1]:
        stroke('torso',edge,mirrored([(.035,.29),(.10,.25),(.075,.12)],side),-.274,.009)
    plate('torso',edge,[(-.04,.22),(0,.26),(.04,.22),(0,.18)],-.28,.012,.003)
    shoulders(k, main, edge, k)

def helmets(k):
    mat={'samurai':'lac','cavalier':'steel','marksman':'leatherDark','mage':'clothDark','assassin':'blk','celestial':'steel2'}[k]
    edge='gold' if k in ('samurai','cavalier','celestial') else 'trim'
    head_base(k,'head',mat,'blk2' if k!='celestial' else 'steel')
    # Three alternatives are independently attached to the head joint for the existing style selector.
    if k=='samurai':
        for r in ('head0','head1','head2'):
            for i in range(3):
                plate(r,'lac', [(-.19-i*.025,-.06-i*.07),(.19+i*.025,-.06-i*.07),(.20+i*.025,-.13-i*.07),(-.20-i*.025,-.13-i*.07)],-.10-i*.005,.025,.005)
            box(r,'gold',(0,.20,.15),(.12,.035,.045))
        for s in [-1,1]:
            plate('head0','gold',mirrored([(.04,.22),(.18,.27),(.27,.46),(.25,.25),(.12,.16)],s),.14,.04,.008)
            plate('head1','lacRed',mirrored([(.09,.21),(.20,.25),(.27,.38),(.23,.20),(.14,.13)],s),.14,.04,.008)
    elif k=='cavalier':
        for r in ('head0','head1','head2'):
            plate(r,'steel2',[(-.17,.16),(-.13,.27),(.13,.27),(.17,.16),(.12,.11),(-.12,.11)],.11,.065,.01)
            stroke(r,'gold',[(0,.26),(0,-.12)],.21,.017)
        for s in [-1,1]:
            plate('head0','gold',mirrored([(.11,.16),(.18,.22),(.29,.43),(.25,.17),(.15,.07)],s),.10,.05,.01)
            plate('head1','steel2',mirrored([(.12,.16),(.18,.24),(.25,.34),(.23,.13)],s),.10,.05,.01)
        plate('head2','gold',[(-.06,.24),(0,.40),(.06,.24)],.12,.04,.01)
    elif k=='marksman':
        for r in ('head0','head2'):
            shell(r,'leatherDark',[(.13,.25,.21),(.17,.23,.19),(.2,.14,.13),(.34,.12,.11),(.37,.10,.095)],16)
            box(r,'gold',(0,.21,.17),(.19,.032,.025))
        plate('head2','trim',[(.06,.30),(.13,.45),(.15,.28)],.03,.012,.002)
        plate('head1','cloth', [(-.19,.05),(-.18,.24),(-.10,.32),(.10,.32),(.18,.24),(.19,.05),(.12,.12),(-.12,.12)],-.03,.06,.009)
    elif k=='mage':
        for r,top in [('head0',.58),('head1',.37),('head2',.27)]:
            plate(r,'clothDark',[(-.23,.10),(-.16,.25),(-.09,top-.08),(0,top),(.09,top-.08),(.16,.25),(.23,.10)],-.04,.20,.012)
            stroke(r,'trim',[(-.21,.12),(0,.23),(.21,.12)],.09,.018)
        plate('head2','gold',[(-.15,.30),(-.14,.43),(.14,.43),(.15,.30),(.13,.32),(.12,.41),(-.12,.41),(-.13,.32)],.01,.015,.004)
    elif k=='assassin':
        # Draped open hood: strips follow the skull around its sides and back,
        # with a peaked brow framing rather than covering the eyes.
        for role, peak in [('head0',.35),('head1',.30),('head2',.32)]:
            n=24; gap=.67
            rings=[(-.16,.18,.17),(-.04,.19,.19),(.11,.205,.19),(.23,.18,.17),(peak,.025,.045)]
            verts=[]
            for y,rx,rz in rings:
                for i in range(n+1):
                    angle=gap+(math.tau-2*gap)*i/n
                    verts.append((rx*math.sin(angle),y,rz*math.cos(angle)-.025))
            faces=[]
            for j in range(len(rings)-1):
                for i in range(n):
                    a=j*(n+1)+i;b=a+1;faces.append((a,b,b+n+1,a+n+1))
            obj=add_mesh(role,'robe',verts,faces)
            plate(role,'robe',[(-.20,.15),(-.145,.25),(0,peak),(.145,.25),(.20,.15),(.135,.17),(0,.22),(-.135,.17)],.165,.03,.005)
            stroke(role,'trim',[(-.19,.14),(-.13,.22),(0,.285),(.13,.22),(.19,.14)],.195,.009)
            if role=='head2': stroke(role,'lacRed',[(-.16,.16),(0,.245),(.16,.16)],.205,.007)
    else:
        for r in ('head0','head1','head2'):
            plate(r,'gold',[(-.20,.17),(-.16,.29),(-.09,.22),(0,.32),(.09,.22),(.16,.29),(.20,.17),(.15,.13),(-.15,.13)],.08,.03,.007)
        for s in [-1,1]:
            plate('head0','gold',mirrored([(.06,.23),(.17,.34),(.22,.46),(.19,.22)],s),.07,.025,.005)
            plate('head1','steel2',mirrored([(.07,.22),(.18,.30),(.21,.35),(.19,.20)],s),.08,.025,.004)
        plate('head2','gold',[(-.06,.23),(0,.40),(.06,.23)],.08,.025,.004)

for k in ['samurai','marksman','cavalier','mage','assassin','celestial']:
    objects.clear(); torso(k); helmets(k); limbs(k)
    deps=bpy.context.evaluated_depsgraph_get(); result={}
    for ob in objects:
        ev=ob.evaluated_get(deps); me=ev.to_mesh(); me.calc_loop_triangles()
        key=ob['part']+':'+ob['material_key']
        data=result.setdefault(key,{'positions':[],'indices':[]})
        offset=len(data['positions'])//3
        for v in me.vertices: data['positions'].extend(round(float(x),5) for x in (ob.matrix_world @ v.co))
        for tri in me.loop_triangles: data['indices'].extend(offset+i for i in tri.vertices)
        ev.to_mesh_clear()
    with (out/(k+'-armor.json')).open('w') as f: json.dump(result,f,separators=(',',':'))
    print(k, len(objects), 'objects', sum(len(d['indices'])//3 for d in result.values()), 'triangles', flush=True)
    for ob in list(objects): bpy.data.objects.remove(ob,do_unlink=True)
# Avoid an upstream bpy headless-exit crash after successful writing.
os._exit(0)
