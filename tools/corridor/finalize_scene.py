"""Run with Blender after generate_scene.py; repair exporter corner tangents
and prove the exported UV convention against the source loops."""
import bpy, struct, json, math, os
OUT='/workspace/scene'
bpy.ops.wm.open_mainfile(filepath=OUT+'/corridor.blend')
blob=bytearray(open(OUT+'/corridor.glb','rb').read())
jsonlen=struct.unpack_from('<I',blob,12)[0]
g=json.loads(blob[20:20+jsonlen])
binstart=20+jsonlen+8

def records(ai):
    a=g['accessors'][ai];v=g['bufferViews'][a['bufferView']]
    count={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
    code={5126:'f',5125:'I',5123:'H',5121:'B'}[a['componentType']]
    width=struct.calcsize('<'+code*count)
    stride=v.get('byteStride',width)
    start=binstart+v.get('byteOffset',0)+a.get('byteOffset',0)
    return [(start+i*stride,struct.unpack_from('<'+code*count,blob,start+i*stride)) for i in range(a['count'])]

fixed=0
for mesh in g['meshes']:
    for p in mesh['primitives']:
        attrs=p['attributes']
        if 'TANGENT' not in attrs:continue
        normals=records(attrs['NORMAL'])
        for i,(offset,t) in enumerate(records(attrs['TANGENT'])):
            if sum(c*c for c in t[:3])<.5:
                n=normals[i][1]
                axis=(0,0,1) if abs(n[2])<.9 else (0,1,0)
                cross=(axis[1]*n[2]-axis[2]*n[1],axis[2]*n[0]-axis[0]*n[2],axis[0]*n[1]-axis[1]*n[0])
                length=math.sqrt(sum(c*c for c in cross))
                struct.pack_into('<4f',blob,offset,*(c/length for c in cross),1.0)
                fixed+=1
with open(OUT+'/corridor.glb','wb') as f:f.write(blob)

source=bpy.data.objects['school_corridor_static']
me=source.data
lookup={}
for i,loop in enumerate(me.loops):
    v=me.vertices[loop.vertex_index].co
    p=(v.x,v.z,-v.y)
    u0=me.uv_layers[0].data[i].uv
    u1=me.uv_layers[1].data[i].uv
    key=tuple(round(x,4) for x in (*p,u0.x,1-u0.y))
    lookup.setdefault(key,[]).append((u1.x,1-u1.y))
checks=0
maxerror=0.
primitives=g['meshes'][0]['primitives']
triangles=0
for prim in primitives:
    a=prim['attributes']
    assert 'TEXCOORD_0' in a and 'TEXCOORD_1' in a
    positions=records(a['POSITION'])
    uv0=records(a['TEXCOORD_0']);uv1=records(a['TEXCOORD_1'])
    triangles+=g['accessors'][prim['indices']]['count']//3
    for i in range(0,len(positions),max(1,len(positions)//64)):
        key=tuple(round(x,4) for x in (*positions[i][1],*uv0[i][1]))
        candidates=lookup.get(key,[])
        assert candidates, ('source position/material UV did not match',key)
        u=uv1[i][1]
        error=min(max(abs(u[0]-c[0]),abs(u[1]-c[1])) for c in candidates)
        assert error<.0001,('UV1 not glTF-top-left',error)
        maxerror=max(maxerror,error);checks+=1
    assert all(-.00001<=v<=1.00001 for _,u in uv1 for v in u)
assert triangles<=150000
report={
 'triangles':triangles,'material_sections':len(primitives),
 'uv_convention':'glTF top-left; exporter writes v_glTF=1-v_Blender for both UV sets',
 'sampled_exported_vertices':checks,'maximum_uv1_difference':maxerror,
 'lightmap_png_rows':'top-down sRGB; encoder reverses bottom-up Blender bake rows before PNG writing',
 'zero_corner_tangents_repaired':fixed,
 'all_primitives_have_TEXCOORD_0_and_1':True,
 'all_lightmap_uvs_within_unit_square':True,
 'external_texture_uris':sum('uri' in im for im in g['images']),
 'compression_extensions':[x for x in g.get('extensionsUsed',[]) if any(z in x.lower() for z in ['draco','meshopt','basisu'])],
}
assert report['external_texture_uris']==0
assert not report['compression_extensions']
with open(OUT+'/uv-convention-check.json','w') as f:json.dump(report,f,indent=2)
print('FINAL_EXPORT_CHECK',report)
