"""Correct the authored periodic night-sky image without regenerating geometry."""
import bpy,numpy as np,math,os
OUT='/workspace/scene'
bpy.ops.wm.open_mainfile(filepath=OUT+'/corridor.blend')
N=1024
yy,xx=np.mgrid[0:N,0:N];v=yy/N
glow=.5-.5*np.cos(v*math.tau)
c=np.stack([.12+glow*.07,.17+glow*.09,.23+glow*.12],axis=-1)
trunks=np.zeros((N,N),dtype=bool)
for tx,lean in [(.16,.018),(.53,-.025),(.84,.02)]:
    center=(tx+np.sin(v*math.tau)*lean)%1
    dist=np.abs(xx/N-center);dist=np.minimum(dist,1-dist)
    trunks|=dist<(.005+.004*(1+np.cos(v*math.tau)))
    for by,direction in [(.23,-1),(.40,1),(.60,-1),(.72,1)]:
        branch=(tx+math.sin(by*math.tau)*lean+(v-by)*direction*.55)%1
        bd=np.abs(xx/N-branch);bd=np.minimum(bd,1-bd)
        trunks|=(v>by)&(v<by+.24)&(bd<.0035*(1-(v-by)/.3))
c[trunks]*=.20
rgba=np.ones((N,N,4),dtype=np.float32);rgba[:,:,:3]=c
im=bpy.data.images['dirty_window_albedo']
im.pixels.foreach_set(rgba.ravel())
im.filepath_raw=OUT+'/dirty_window_albedo.jpg'
im.file_format='JPEG';im.save()
# Reload the saved file into a fresh datablock: repacking an already packed
# image can retain the stale packed payload even when its pixel buffer changed.
old=im
im=bpy.data.images.load(OUT+'/dirty_window_albedo.jpg',check_existing=False)
im.pack()
for mat in bpy.data.materials:
    if not mat.use_nodes:continue
    for node in mat.node_tree.nodes:
        if node.type=='TEX_IMAGE' and node.image==old:node.image=im
bpy.data.images.remove(old)
im.name='dirty_window_albedo'
static=bpy.data.objects['school_corridor_static']
bpy.ops.object.select_all(action='DESELECT');static.select_set(True)
bpy.context.view_layer.objects.active=static
bpy.ops.export_scene.gltf(filepath=OUT+'/corridor.glb',export_format='GLB',
    use_selection=True,export_texcoords=True,export_normals=True,export_tangents=True,
    export_materials='EXPORT',export_image_format='AUTO',export_yup=True,
    export_cameras=False,export_lights=False,export_extras=False)
bpy.ops.wm.save_as_mainfile(filepath=OUT+'/corridor.blend')
