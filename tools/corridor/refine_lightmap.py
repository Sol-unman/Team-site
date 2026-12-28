import bpy, numpy as np, os, struct, zlib, json
OUT='/workspace/scene'
bpy.ops.wm.open_mainfile(filepath=OUT+'/corridor.blend')
scene=bpy.context.scene
static=bpy.data.objects['school_corridor_static']
bpy.ops.object.select_all(action='DESELECT')
static.select_set(True);bpy.context.view_layer.objects.active=static
lm=bpy.data.images.new('refined_lightmap',width=2048,height=2048,alpha=False,float_buffer=True)
lm.colorspace_settings.name='Linear Rec.709'
for m in static.data.materials:
    n=m.node_tree.nodes.new('ShaderNodeTexImage');n.name='BAKE_LIGHTMAP';n.image=lm
    m.node_tree.nodes.active=n
static.data.uv_layers.active_index=1
static.data.uv_layers[0].active_render=True
scene.cycles.samples=128
scene.render.bake.use_pass_direct=True
scene.render.bake.use_pass_indirect=True
scene.render.bake.use_pass_color=False
scene.render.bake.margin=5
bpy.ops.object.bake(type='DIFFUSE')
linear=np.array(lm.pixels[:],dtype=np.float32).reshape(2048,2048,4)[:,:,:3]/5
srgb=np.where(linear<=.0031308,linear*12.92,1.055*np.power(np.clip(linear,0,None),1/2.4)-.055)
rgb=(np.clip(srgb,0,1)*255+.5).astype(np.uint8)[::-1]
def chunk(tag,data):
    return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data)&0xffffffff)
png=b'\x89PNG\r\n\x1a\n'
png+=chunk(b'IHDR',struct.pack('>IIBBBBB',2048,2048,8,2,0,0,0))
png+=chunk(b'sRGB',b'\x00')
png+=chunk(b'IDAT',zlib.compress(b''.join(b'\x00'+row.tobytes() for row in rgb),6))
png+=chunk(b'IEND',b'')
with open(OUT+'/lightmap.png','wb') as f:f.write(png)
with open(OUT+'/scene.json') as f:meta=json.load(f)
meta['lightmap_scale']=5.0
with open(OUT+'/scene.json','w') as f:json.dump(meta,f,indent=2)
with open(OUT+'/stats.json') as f:stats=json.load(f)
stats['lightmap_linear_max_before_scale']=float(linear.max()*5)
stats['lightmap_samples']=128
stats['files']['lightmap.png']=os.path.getsize(OUT+'/lightmap.png')
with open(OUT+'/stats.json','w') as f:json.dump(stats,f,indent=2)
print('REFINED',stats,flush=True)
