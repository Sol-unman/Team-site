import bpy, os, math, json
from mathutils import Vector
OUT='/workspace/scene'
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=OUT+'/corridor.glb')
scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.samples=8
scene.cycles.use_denoising=True
scene.render.threads_mode='FIXED';scene.render.threads=4
scene.view_settings.view_transform='AgX'
scene.render.resolution_x=1280;scene.render.resolution_y=800
scene.render.resolution_percentage=100
lm=bpy.data.images.load(OUT+'/lightmap.png')
lm.colorspace_settings.name='sRGB'
meshes=[o for o in scene.objects if o.type=='MESH']
uvname=meshes[0].data.uv_layers[1].name
for m in set(m for o in meshes for m in o.data.materials):
    nt=m.node_tree
    bs=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    out=next(n for n in nt.nodes if n.type=='OUTPUT_MATERIAL')
    tex=nt.nodes.new('ShaderNodeTexImage');tex.image=lm;tex.interpolation='Linear'
    uv=nt.nodes.new('ShaderNodeUVMap');uv.uv_map=uvname
    nt.links.new(uv.outputs['UV'],tex.inputs['Vector'])
    mul=nt.nodes.new('ShaderNodeMixRGB');mul.blend_type='MULTIPLY';mul.inputs[0].default_value=1
    if bs.inputs['Base Color'].is_linked:
        nt.links.new(bs.inputs['Base Color'].links[0].from_socket,mul.inputs[1])
    else:mul.inputs[1].default_value=bs.inputs['Base Color'].default_value
    nt.links.new(tex.outputs['Color'],mul.inputs[2])
    scale=nt.nodes.new('ShaderNodeVectorMath');scale.operation='SCALE';scale.inputs[3].default_value=5.0
    nt.links.new(mul.outputs[0],scale.inputs[0])
    add=nt.nodes.new('ShaderNodeVectorMath');add.operation='ADD'
    nt.links.new(scale.outputs[0],add.inputs[0])
    ec=bs.inputs['Emission Color'].default_value;es=bs.inputs['Emission Strength'].default_value
    if bs.inputs['Emission Color'].is_linked:
        emscale=nt.nodes.new('ShaderNodeVectorMath');emscale.operation='SCALE'
        emscale.inputs[3].default_value=es
        nt.links.new(bs.inputs['Emission Color'].links[0].from_socket,emscale.inputs[0])
        nt.links.new(emscale.outputs[0],add.inputs[1])
    else:
        add.inputs[1].default_value=[c*es for c in ec[:3]]
    em=nt.nodes.new('ShaderNodeEmission')
    nt.links.new(add.outputs[0],em.inputs[0])
    nt.links.new(em.outputs[0],out.inputs['Surface'])
bpy.ops.object.camera_add()
cam=bpy.context.object;scene.camera=cam
cam.data.lens=23;cam.data.sensor_width=36
for name,pos,target in [
    ('preview_baked_entrance',(0,1.7,1.68),(-.05,14,1.6)),
    ('preview_baked_middle',(.65,10.7,1.68),(-.50,21,1.6)),
    ('preview_baked_reverse',(-.65,21.6,1.68),(.45,7,1.6)),
    ('preview_baked_materials',(-.55,5.0,1.68),(2.14,8.2,1.35)),
]:
    cam.location=pos
    cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=OUT+'/'+name+'.png'
    bpy.ops.render.render(write_still=True)
print('ROUNDTRIP', [(len(o.data.vertices),[u.name for u in o.data.uv_layers]) for o in meshes])
