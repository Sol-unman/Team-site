import bpy, math, random, os, json, struct, zlib
import numpy as np
from mathutils import Vector

random.seed(510)
OUT='/workspace/scene'
os.makedirs(OUT,exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials): bpy.data.materials.remove(m)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=32
scene.cycles.use_denoising=True
scene.cycles.max_bounces=5
scene.cycles.diffuse_bounces=3
scene.cycles.glossy_bounces=2
scene.render.threads_mode='FIXED'
scene.render.threads=4
scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.11,.16,.22,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=.08
scene.view_settings.view_transform='AgX'
scene.render.resolution_x=1280
scene.render.resolution_y=800
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
N=1024
rng=np.random.default_rng(7105)

def noise(k):
    a=rng.random((k+1,k+1))
    # Periodic lattice endpoints: both values and derivatives join at UV wraps.
    a[-1,:]=a[0,:]
    a[:,-1]=a[:,0]
    p=np.linspace(0,k,N,endpoint=False)
    lo=p.astype(int); f=p-lo; f=f*f*(3-2*f)
    v=a[lo[:,None],lo[None,:]]*(1-f[:,None])*(1-f[None,:])
    v+=a[lo[:,None]+1,lo[None,:]]*f[:,None]*(1-f[None,:])
    v+=a[lo[:,None],lo[None,:]+1]*(1-f[:,None])*f[None,:]
    v+=a[lo[:,None]+1,lo[None,:]+1]*f[:,None]*f[None,:]
    return v

def img(name,a,noncolor=False):
    im=bpy.data.images.new(name,width=N,height=N,alpha=True)
    if noncolor: im.colorspace_settings.name='Non-Color'
    rgba=np.ones((N,N,4),dtype=np.float32)
    if a.ndim==2: rgba[:,:,:3]=a[:,:,None]
    else: rgba[:,:,:3]=a
    im.pixels.foreach_set(rgba.ravel())
    if name.endswith('_normal') or name.endswith('_orm'):
        im.scale(512,512)
    ext='.jpg' if name.endswith('_albedo') else '.png'
    im.filepath_raw=os.path.join(OUT,name+ext)
    im.file_format='JPEG' if ext=='.jpg' else 'PNG'
    im.save()
    im.pack()
    return im

mats={}
scales={}
def textured(name,color,kind,meters=2.0,rough=.85):
    n=noise(5)*.38+noise(19)*.28+noise(63)*.20+noise(241)*.14
    fine=rng.random((N,N))
    h=n*.07+fine*.006
    c=np.array(color)[None,None,:]*(.65+n[:,:,None]*.65)
    if kind in ('plaster','ceiling'):
        damage=noise(11)*.60+noise(49)*.28+noise(151)*.12
        mask=damage>.64
        substrate=np.stack([.30+n*.20,.28+n*.16,.22+n*.12],axis=-1)
        if kind=='ceiling':
            stain=np.maximum(0,noise(7)-.44)*1.0
            c*=1-stain[:,:,None]
        c[mask]=substrate[mask]
        h+=mask*.035
        # Hairline fissures, not thick decorative noise.
        cracks=(np.abs(noise(25)-.5)<.006)&(noise(7)>.53)
        c[cracks]*=.6
    elif kind=='floor':
        c=np.array(color)[None,None,:]*(.94+n[:,:,None]*.12)
        yy,xx=np.mgrid[0:N,0:N]
        grout=((xx%32)<1)|((yy%32)<1)
        flecks=fine>.962
        c[flecks]*=.53
        c[grout]*=.81
        h+=flecks*.008-grout*.02
        scuffs=(noise(131)>.58)&(noise(13)>.52)
        c[scuffs]*=.88
    elif kind=='wood':
        grain=noise(100)
        grain=np.repeat(grain[:,:256],4,axis=1)
        c*=.7+grain[:,:,None]*.5
        xx=np.arange(N)[None,:]
        scratches=(np.sin(xx*.45+noise(9)*4)>.997)&(noise(21)>.55)
        c[scratches]*=1.6
        h+=grain*.025
    elif kind=='metal':
        rust=(noise(12)*.65+noise(81)*.35)>.61
        c[rust]=np.stack([.19+n*.15,.085+n*.1,.025+n*.065],-1)[rust]
        h+=rust*.02
    elif kind=='glass':
        yy,xx=np.mgrid[0:N,0:N]
        v=yy/N
        glow=.5-.5*np.cos(v*math.tau)
        sky=np.stack([.12+glow*.07,.17+glow*.09,.23+glow*.12],axis=-1)
        # Authored winter trees, periodic in U. No outside photographs.
        trunks=np.zeros((N,N),dtype=bool)
        for tx,lean in [(.16,.018),(.53,-.025),(.84,.02)]:
            center=(tx+np.sin(v*math.tau)*lean)%1
            dist=np.abs(xx/N-center);dist=np.minimum(dist,1-dist)
            trunks|=dist<(.005+.004*(1+np.cos(v*math.tau)))
            for by,direction in [(.23,-1),(.40,1),(.60,-1),(.72,1)]:
                branch=(tx+math.sin(by*math.tau)*lean+(v-by)*direction*.55)%1
                bd=np.abs(xx/N-branch);bd=np.minimum(bd,1-bd)
                trunks|=(v>by)&(v<by+.24)&(bd<.0035*(1-(v-by)/.3))
        c=sky
        c[trunks]*=.20
    c=np.clip(c,0,1)
    # File stores sRGB albedo. Values supplied above are already display-referred.
    base=img(name+'_albedo',c)
    dx=np.roll(h,-1,axis=1)-np.roll(h,1,axis=1)
    dy=np.roll(h,-1,axis=0)-np.roll(h,1,axis=0)
    norm=np.stack([-dx*10,-dy*10,np.ones_like(dx)],axis=-1)
    norm/=np.linalg.norm(norm,axis=-1)[:,:,None]
    normal=img(name+'_normal',norm*.5+.5,True)
    # glTF ORM: occlusion=1, roughness=G, metalness=B.
    orm=np.stack([np.ones_like(n),np.clip(rough+(n-.5)*.2,.3,1),np.zeros_like(n)],-1)
    packed=img(name+'_orm',orm,True)
    m=bpy.data.materials.new(name); m.use_nodes=True
    nt=m.node_tree; bs=nt.nodes.get('Principled BSDF')
    t=nt.nodes.new('ShaderNodeTexImage');t.image=base
    nt.links.new(t.outputs['Color'],bs.inputs['Base Color'])
    if kind=='glass':
        nt.links.new(t.outputs['Color'],bs.inputs['Emission Color'])
        bs.inputs['Emission Strength'].default_value=.48
    t=nt.nodes.new('ShaderNodeTexImage');t.image=normal
    no=nt.nodes.new('ShaderNodeNormalMap');no.inputs['Strength'].default_value=.65
    nt.links.new(t.outputs['Color'],no.inputs['Color'])
    nt.links.new(no.outputs['Normal'],bs.inputs['Normal'])
    t=nt.nodes.new('ShaderNodeTexImage');t.image=packed
    sep=nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(t.outputs['Color'],sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'],bs.inputs['Roughness'])
    bs.inputs['Specular IOR Level'].default_value=.27
    mats[name]=m;scales[name]=meters
    return m

textured('worn_sage_paint',(.20,.29,.25),'plaster',2.4)
textured('chalk_plaster',(.62,.61,.49),'plaster',2.8)
textured('leaking_ceiling',(.55,.56,.49),'ceiling',5.0)
N=2048
textured('terrazzo',(.25,.28,.26),'floor',32.0,.77)
N=1024
textured('old_oak',(.22,.115,.055),'wood',1.6,.78)
textured('painted_iron',(.24,.28,.25),'metal',1.3,.8)
textured('dirty_window',(.055,.095,.13),'glass',2.0,.66)

def solid(name,col,rough=.8,metal=0,emission=None):
    m=bpy.data.materials.new(name);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*col,1)
    p.inputs['Roughness'].default_value=rough
    p.inputs['Metallic'].default_value=metal
    if emission:
        p.inputs['Emission Color'].default_value=(*emission[0],1)
        p.inputs['Emission Strength'].default_value=emission[1]
    mats[name]=m;scales[name]=1
    return m
solid('aged_brass',(.20,.15,.065),.48,.65)
solid('black_rubber',(.015,.018,.016),.95)
solid('paper',(.46,.43,.31),.95)
solid('ink',(.022,.029,.025))
solid('lamp_diffuser',(.42,.47,.38),.73,emission=((.64,.8,.57),1.8))
solid('exit_sign',(.018,.10,.038),.75,emission=((.04,.37,.12),.8))
objects=[]

def uv_world(obj):
    me=obj.data
    uv=me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    scale=scales.get(obj.data.materials[0].name,1)
    for p in me.polygons:
        axis=max(range(3),key=lambda i:abs(p.normal[i]))
        axes=[i for i in range(3) if i!=axis]
        for li in p.loop_indices:
            v=obj.matrix_world@me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv=(v[axes[0]]/scale,v[axes[1]]/scale)

def cube(name,loc,dims,mat,bevel=.0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    ob=bpy.context.object;ob.name=name
    ob.dimensions=dims
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    ob.data.materials.append(mats[mat])
    if bevel:
        mod=ob.modifiers.new('worn edges','BEVEL');mod.width=bevel;mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
        mod=ob.modifiers.new('weighted corner normals','WEIGHTED_NORMAL')
        bpy.ops.object.modifier_apply(modifier=mod.name)
    uv_world(ob); objects.append(ob);return ob

def cylinder(name,loc,radius,depth,mat,rot=(0,0,0),vertices=10):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=radius,depth=depth,location=loc,rotation=rot)
    ob=bpy.context.object;ob.name=name;ob.data.materials.append(mats[mat])
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    uv_world(ob);objects.append(ob);return ob

fontpath='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
font=bpy.data.fonts.load(fontpath) if os.path.isfile(fontpath) else None
def text(name,body,loc,size,mat,rotation=(math.pi/2,0,0)):
    cu=bpy.data.curves.new(name,'FONT');cu.body=body;cu.size=size;cu.align_x='CENTER'
    cu.extrude=.0004;cu.resolution_u=2
    if font:cu.font=font
    ob=bpy.data.objects.new(name,cu);bpy.context.collection.objects.link(ob)
    ob.location=loc;ob.rotation_euler=rotation;cu.materials.append(mats[mat])
    bpy.context.view_layer.objects.active=ob;ob.select_set(True)
    for o in list(bpy.context.selected_objects):
        if o!=ob:o.select_set(False)
    bpy.ops.object.convert(target='MESH');uv_world(ob);objects.append(ob)
    return ob

# Metres, Blender Z up. Exporter maps (x,y,z) -> (x,z,-y).
cube('continuous terrazzo slab',(0,12,-.09),(4.8,24.5,.18),'terrazzo')
cube('ceiling slab',(0,12,3.38),(4.8,24.5,.16),'leaking_ceiling')
# Right classroom side is completely sealed, doors sit within a shallow recess.
cube('right green wall',(2.31,12,.67),(.22,24,1.34),'worn_sage_paint')
cube('right upper plaster',(2.31,12,2.33),(.22,24,1.98),'chalk_plaster')
cube('right dado trim',(2.185,12,1.34),(.065,24,.045),'painted_iron',.008)
cube('right skirting',(2.18,12,.065),(.07,24,.13),'painted_iron',.008)
# Four genuine window bays, with substantial sill/reveal depth.
windows=[3.5,8.5,13.5,18.5]
cube('left lower wall',(-2.31,12,.48),(.22,24,.96),'worn_sage_paint')
cube('left upper header',(-2.31,12,3.13),(.22,24,.50),'chalk_plaster')
segments=[(0,2.1),(4.9,7.1),(9.9,12.1),(14.9,17.1),(19.9,24)]
for a,b in segments:
    cube('window pier green',(-2.31,(a+b)/2,1.15),(.22,b-a,.38),'worn_sage_paint')
    cube('window pier plaster',(-2.31,(a+b)/2,2.11),(.22,b-a,1.54),'chalk_plaster')
for y in windows:
    cube('deep stone sill',(-2.22,y,.98),(.46,3.03,.12),'chalk_plaster',.015)
    cube('window opaque night pane',(-2.34,y,1.94),(.055,2.8,1.86),'dirty_window')
    for yy in [y-1.42,y,y+1.42]:
        cube('flaking window upright',(-2.265,yy,1.94),(.115,.075,1.96),'chalk_plaster',.008)
    for zz in [1.0,2.43,2.88]:
        cube('window horizontal frame',(-2.265,y,zz),(.115,2.91,.075),'chalk_plaster',.007)
    # Iron radiators are fixed below sill, not in walking lane.
    for i in range(15):
        cube('radiator cast rib',(-2.02,y-.85+i*.122,.47),(.23,.07,.60),'painted_iron',.025)
    for z in [.24,.7]:
        cylinder('radiator manifold',(-2.02,y,z),.036,1.9,'painted_iron',(math.pi/2,0,0))
    for yy in [y-.85,y+.85]:
        cylinder('radiator wall pipe',(-2.09,yy,.20),.019,.38,'painted_iron')
for a,b in segments:
    cube('left skirting',(-2.18,(a+b)/2,.06),(.07,b-a,.12),'painted_iron',.005)
    cube('left paint line',(-2.18,(a+b)/2,1.34),(.07,b-a,.04),'painted_iron',.005)

# Closed classroom doors, signage, hinges, steel threshold and tactile hardware.
for i,y in enumerate([3.0,8.0,13.0,18.0,22.3]):
    cube('dark door reveal',(2.176,y,1.15),(.035,1.23,2.30),'black_rubber')
    cube('classroom door',(2.143,y,1.12),(.06,1.05,2.19),'old_oak',.012)
    for yy in [y-.62,y+.62]:
        cube('door casing',(2.10,yy,1.17),(.13,.10,2.34),'old_oak',.009)
    cube('door lintel',(2.10,y,2.34),(.13,1.34,.105),'old_oak',.009)
    # inset vertical wood panels and lower kick plate
    for yy in [y-.255,y+.255]:
        cube('raised wood panel',(2.103,yy,1.11),(.03,.43,1.53),'old_oak',.018)
    cube('door kick plate',(2.095,y,.20),(.025,.92,.24),'painted_iron',.004)
    cube('brass escutcheon',(2.077,y-.37,1.02),(.025,.05,.18),'aged_brass',.007)
    cylinder('door handle spindle',(2.038,y-.37,1.08),.019,.065,'aged_brass',(0,math.pi/2,0))
    cylinder('lever handle',(2.008,y-.31,1.08),.014,.15,'aged_brass',(math.pi/2,0,0))
    for z in [.38,1.85]:
        cylinder('hinge',(2.08,y+.53,z),.021,.13,'aged_brass')
    cube('number plaque',(2.079,y,2.04),(.024,.23,.115),'paper',.005)
    text('class number',str(201+i),(2.060,y,2.009),.065,'ink',(math.pi/2,0,-math.pi/2))
    cube('steel threshold',(2.12,y,.012),(.2,1.24,.024),'painted_iron',.003)

# End walls, entrance return, and heavy double exit doors.
for y in [0,24]:
    cube('end green wall',(0,y,.67),(4.55,.22,1.34),'worn_sage_paint')
    cube('end plaster wall',(0,y,2.32),(4.55,.22,1.96),'chalk_plaster')
for x in [-.54,.54]:
    cube('end oak double door',(x,23.86,1.19),(1.04,.09,2.36),'old_oak',.016)
    cube('end wire glass',(x,23.795,1.67),(.73,.023,.83),'dirty_window',.008)
    for xx in [x-.40,x+.40]:
        cube('end glass wood trim',(xx,23.77,1.67),(.045,.035,.91),'old_oak',.006)
    for zz in [1.22,2.12]:
        cube('end glass frame',(x,23.77,zz),(.85,.035,.045),'old_oak',.006)
    cylinder('end pull grip',(x+(.30 if x<0 else -.30),23.73,1.01),.015,.24,'aged_brass')
for x in [-1.13,1.13]:
    cube('exit door jamb',(x,23.78,1.23),(.12,.15,2.46),'old_oak',.008)
cube('exit lintel',(0,23.78,2.47),(2.39,.15,.12),'old_oak',.008)
cube('exit sign housing',(0,23.70,2.79),(.86,.11,.27),'black_rubber',.014)
cube('exit sign face',(0,23.635,2.79),(.8,.02,.22),'exit_sign',.005)
text('exit typography','ВЫХОД',(0,23.618,2.714),.21,'paper')

# Ceiling beams, suspended fluorescent housings and old conduit.
for y in [1.5,6.5,11.5,16.5,21.5]:
    cube('concrete ceiling seam',(0,y,3.285),(4.40,.055,.04),'chalk_plaster')
    for yy in [y-.52,y+.52]:
        cylinder('fixture suspension',(0,yy,3.20),.009,.20,'painted_iron',vertices=6)
    cube('fluorescent chassis',(0,y,3.07),(.36,1.36,.12),'painted_iron',.022)
    cube('diffuser gasket',(0,y,2.996),(.285,1.22,.027),'black_rubber',.006)
    # one dead fixture helps the pools of darkness read naturally
    mat='chalk_plaster' if y==11.5 else 'lamp_diffuser'
    cube('fluorescent ribbed diffuser',(0,y,2.973),(.25,1.18,.034),mat,.011)
    for j in range(12):
        cube('diffuser ribs',(0,y-.55+j*.10,2.949),(.24,.008,.012),'painted_iron',.002)
cylinder('ceiling conduit',(1.92,12,3.245),.017,23.8,'painted_iron',(math.pi/2,0,0))
for y in [1.5,6.5,11.5,16.5,21.5]:
    cube('electrical junction',(1.92,y,3.23),(.13,.13,.07),'painted_iron',.009)
    cylinder('lamp cross conduit',(.96,y,3.245),.013,1.92,'painted_iron',(0,math.pi/2,0))

# Two slatted benches; legs terminate exactly on floor.
for y in [6.0,16.0]:
    for xx in [-1.98,-1.84,-1.70]:
        cube('bench seat oak slat',(xx,y,.455),(.115,1.80,.055),'old_oak',.014)
    for zz in [.70,.87]:
        cube('bench back oak slat',(-2.075,y,zz),(.065,1.80,.12),'old_oak',.012)
    for yy in [y-.68,y+.68]:
        for xx in [-2.00,-1.69]:
            cube('bench metal leg',(xx,yy,.21),(.035,.045,.42),'painted_iron',.006)
        cube('bench cross support',(-1.845,yy,.40),(.40,.045,.045),'painted_iron',.006)
        cube('bench back upright',(-2.09,yy,.63),(.035,.045,.56),'painted_iron',.006)
    for yy in [y-.68,y+.68]:
        for xx in [-1.98,-1.84,-1.70]:
            cylinder('bench screw',(xx,yy,.486),.007,.002,'aged_brass',vertices=6)

# Original noticeboard: fictional timetable, safety notice, no photographs.
cube('noticeboard wood frame',(2.105,10.7,1.81),(.15,1.55,1.02),'old_oak',.015)
cube('noticeboard dark backing',(2.014,10.7,1.81),(.03,1.39,.87),'worn_sage_paint')
for y,z,w,h in [(10.28,1.79,.34,.54),(10.75,1.86,.38,.58),(11.16,1.73,.29,.43)]:
    cube('notice paper',(1.993,y,z),(.008,w,h),'paper',.002)
    # typeset lines represented by low-poly ink strips, not fake microtext
    for j in range(6):
        cube('notice text line',(1.986,y,z+h*.3-j*.050),(.004,w*.76,.006),'ink')
    cylinder('notice pin',(1.980,y,z+h*.45),.009,.009,'aged_brass',(0,math.pi/2,0),6)
text('noticeboard title','ИНФОРМАЦИЯ',(1.987,10.7,2.16),.068,'paper',(math.pi/2,0,-math.pi/2))

# Dust and a few flat torn sheets, never obstruct the central path.
for i in range(9):
    y=random.uniform(2,23);x=random.choice([-1,1])*random.uniform(1.5,2.05)
    ob=cube('fallen paper',(x,y,.0035),(random.uniform(.11,.20),random.uniform(.12,.27),.004),'paper')
    ob.rotation_euler.z=random.uniform(-.6,.6)

# Building-services panel and modest red safety box make a recognisable school.
cube('service panel',(2.12,5.4,1.72),(.12,.52,.65),'painted_iron',.012)
for z in [1.52,1.59,1.66]:
    cube('service panel louvre',(2.049,5.4,z),(.012,.31,.009),'black_rubber')
text('voltage warning','220 В',(2.048,5.4,1.87),.065,'paper',(math.pi/2,0,-math.pi/2))
solid('oxide_red',(.22,.035,.024),.88)
cube('fire cabinet',(2.09,20.3,1.15),(.18,.58,.78),'oxide_red',.02)
cube('fire cabinet dark window',(1.989,20.3,1.19),(.02,.40,.45),'black_rubber',.008)
text('fire label','ПК',(1.975,20.3,1.50),.10,'paper',(math.pi/2,0,-math.pi/2))

lights=[]
def area(name,loc,power,color,size,target,size_y=None):
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.color=color
    d.shape='RECTANGLE';d.size=size;d.size_y=size if size_y is None else size_y
    o=bpy.data.objects.new(name,d);bpy.context.collection.objects.link(o);o.location=loc
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
    return o
for y in [1.5,6.5,16.5,21.5]:
    area('dim fluorescent',(0,y,2.91),32,(.68,.82,.65),.25,(0,y,0),1.1)
    lights.append({'pos':[0,2.91,-y],'color':[.68,.82,.65],'intensity':.7,'range':4.5,'flicker':y==16.5})
for y in windows:
    area('cold moonlight',(-2.12,y,2.10),53,(.32,.49,.79),2.1,(1.8,y+1.5,.8),1.4)
area('exit sign bounce',(0,23.5,2.72),3,(.12,.7,.28),.6,(0,22.5,1.4),.15)

# Join all authored static geometry to reduce node overhead, retaining material sections.
bpy.ops.object.select_all(action='DESELECT')
for o in objects:o.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.object.join()
static=bpy.context.object;static.name='school_corridor_static'
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
mod=static.modifiers.new('explicit game triangles','TRIANGULATE')
bpy.ops.object.modifier_apply(modifier=mod.name)
uv=static.data.uv_layers.new(name='Lightmap')
static.data.uv_layers.active=uv
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.003,area_weight=.7,correct_aspect=True,scale_to_bounds=True)
bpy.ops.object.mode_set(mode='OBJECT')
# UV0 remains the material set even though Lightmap is active for baking.
static.data.uv_layers[0].active_render=True

# Three standing-height, wide-angle views for visual inspection.
bpy.ops.object.camera_add()
cam=bpy.context.object;cam.name='inspection camera';scene.camera=cam
cam.data.lens=23;cam.data.sensor_width=36
views=[
    ('preview_entrance',(0,1.7,1.68),(-.05,14,1.6)),
    ('preview_middle',(.65,10.7,1.68),(-.50,21,1.6)),
    ('preview_reverse',(-.65,21.6,1.68),(.45,7,1.6)),
    ('preview_materials',(-.55,5.0,1.68),(2.14,8.2,1.35)),
]
for name,pos,target in views:
    cam.location=pos;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=os.path.join(OUT,name+'.png')
    bpy.ops.render.render(write_still=True)

# Bake only static incident lighting, no material colour and no flashlight.
for o in bpy.context.selected_objects:o.select_set(False)
static.select_set(True);bpy.context.view_layer.objects.active=static
lm=bpy.data.images.new('corridor_static_irradiance',width=2048,height=2048,alpha=False,float_buffer=True)
lm.colorspace_settings.name='Linear Rec.709'
for m in static.data.materials:
    node=m.node_tree.nodes.new('ShaderNodeTexImage');node.name='BAKE_LIGHTMAP'
    node.image=lm
    m.node_tree.nodes.active=node
scene.render.bake.use_pass_direct=True
scene.render.bake.use_pass_indirect=True
scene.render.bake.use_pass_color=False
scene.render.bake.margin=5
scene.cycles.samples=128
static.data.uv_layers.active_index=1
bpy.ops.object.bake(type='DIFFUSE')
pixels=np.array(lm.pixels[:],dtype=np.float32).reshape(2048,2048,4)
lightmap_scale=5.0
pixels[:,:,:3]/=lightmap_scale
# Write explicit sRGB bytes: changing generated-image colourspaces after a bake
# invalidates Blender's generated buffer, so never do that to the bake target.
linear=np.clip(pixels[:,:,:3],0,1)
srgb=np.where(linear<=.0031308,linear*12.92,1.055*np.power(linear,1/2.4)-.055)
rgb=(np.clip(srgb,0,1)*255+.5).astype(np.uint8)[::-1]
def chunk(tag,data):
    return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data)&0xffffffff)
png=b'\x89PNG\r\n\x1a\n'
png+=chunk(b'IHDR',struct.pack('>IIBBBBB',2048,2048,8,2,0,0,0))
png+=chunk(b'sRGB',b'\x00')
png+=chunk(b'IDAT',zlib.compress(b''.join(b'\x00'+row.tobytes() for row in rgb),6))
png+=chunk(b'IEND',b'')
with open(os.path.join(OUT,'lightmap.png'),'wb') as f:f.write(png)
for m in static.data.materials:
    m.node_tree.nodes.remove(m.node_tree.nodes['BAKE_LIGHTMAP'])
static.data.uv_layers.active_index=0
static.data.uv_layers[0].active_render=True

# Keep only static geometry in the GLB; lights are metadata, camera is preview-only.
bpy.ops.object.select_all(action='DESELECT');static.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,'corridor.glb'),export_format='GLB',
    use_selection=True,export_texcoords=True,export_normals=True,export_tangents=True,
    export_materials='EXPORT',export_image_format='AUTO',export_yup=True,
    export_cameras=False,export_lights=False,export_extras=False)
triangles=sum(len(p.vertices)-2 for p in static.data.polygons)
metadata={
 'lightmap_scale':lightmap_scale,
 'spawn':{'pos':[0,1.68,-1.8],'yaw_deg':0},
 'eye_height':1.68,
 'walkable':[[-2.15,-23.72,2.15,-.20]],
 'blockers':[[-2.17,-5.04,-1.85,-1.96],[-2.17,-10.04,-1.85,-6.96],
             [-2.17,-15.04,-1.85,-11.96],[-2.17,-20.04,-1.85,-16.96],
             [-2.15,-6.95,-1.60,-5.05],[-2.15,-16.95,-1.60,-15.05],
             [1.94,-20.65,2.16,-19.95],[1.96,-11.50,2.16,-9.90],
             [2.00,-5.70,2.16,-5.10]],
 'lights':lights
}
with open(os.path.join(OUT,'scene.json'),'w') as f:json.dump(metadata,f,indent=2)
with open(os.path.join(OUT,'stats.json'),'w') as f:
    json.dump({'triangles':triangles,'vertices':len(static.data.vertices),
               'materials':len(static.data.materials),'uv_sets':[u.name for u in static.data.uv_layers],
               'lightmap_linear_max_before_scale':float(pixels[:,:,:3].max()*lightmap_scale),
               'files':{n:os.path.getsize(os.path.join(OUT,n)) for n in ['corridor.glb','lightmap.png']}},f,indent=2)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'corridor.blend'))
print('SCENE_COMPLETE',triangles,os.path.getsize(os.path.join(OUT,'corridor.glb')),flush=True)
