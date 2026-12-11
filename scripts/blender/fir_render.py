import bpy,bmesh,sys,math,mathutils
src,out=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc=bpy.context.scene
trees={o.name.split('_')[-2]:o for o in sc.objects if o.type=='MESH'}

# unlit render of the scanned colour, darkened in crevices, with patches of snow
for m in bpy.data.materials:
    nt=m.node_tree
    bsdf=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    col=bsdf.inputs['Base Color'].links[0].from_socket
    al=bsdf.inputs['Alpha'].links[0].from_socket if bsdf.inputs['Alpha'].links else None
    N=nt.nodes.new
    ao=N('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value=0.5; ao.samples=8
    shade=N('ShaderNodeMapRange'); shade.inputs['To Min'].default_value=0.30; shade.inputs['To Max'].default_value=1.25
    nt.links.new(ao.outputs['AO'],shade.inputs['Value'])
    lit=N('ShaderNodeVectorMath'); lit.operation='SCALE'
    nt.links.new(col,lit.inputs[0]); nt.links.new(shade.outputs[0],lit.inputs['Scale'])
    geo=N('ShaderNodeNewGeometry')
    stretch=N('ShaderNodeVectorMath'); stretch.operation='MULTIPLY'; stretch.inputs[1].default_value=(1,1,2.2)
    nt.links.new(geo.outputs['Position'],stretch.inputs[0])
    noise=N('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value=3.2; noise.inputs['Detail'].default_value=5; noise.inputs['Roughness'].default_value=0.75
    nt.links.new(stretch.outputs[0],noise.inputs['Vector'])
    snow=N('ShaderNodeMapRange'); snow.inputs['From Min'].default_value=0.51; snow.inputs['From Max'].default_value=0.58
    nt.links.new(noise.outputs['Fac'],snow.inputs['Value'])
    white=N('ShaderNodeVectorMath'); white.operation='SCALE'; white.inputs[0].default_value=(0.80,0.85,0.92)
    soft=N('ShaderNodeMapRange'); soft.inputs['To Min'].default_value=0.65; soft.inputs['To Max'].default_value=1.05
    nt.links.new(ao.outputs['AO'],soft.inputs['Value']); nt.links.new(soft.outputs[0],white.inputs['Scale'])
    mix=N('ShaderNodeMix'); mix.data_type='RGBA'
    nt.links.new(snow.outputs[0],mix.inputs[0]); nt.links.new(lit.outputs[0],mix.inputs[6]); nt.links.new(white.outputs[0],mix.inputs[7])
    em=N('ShaderNodeEmission'); nt.links.new(mix.outputs[2],em.inputs['Color'])
    result=em.outputs[0]
    if al:
        tr=N('ShaderNodeBsdfTransparent'); ms=N('ShaderNodeMixShader')
        nt.links.new(al,ms.inputs[0]); nt.links.new(tr.outputs[0],ms.inputs[1]); nt.links.new(em.outputs[0],ms.inputs[2])
        result=ms.outputs[0]
    outn=next(n for n in nt.nodes if n.type=='OUTPUT_MATERIAL')
    nt.links.new(result,outn.inputs['Surface'])

sc.render.engine='CYCLES'
sc.cycles.samples=20
sc.cycles.transparent_max_bounces=96
sc.render.film_transparent=True
sc.view_settings.view_transform='Standard'
sc.render.image_settings.color_mode='RGBA'
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'
co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co

def shot(name,obj,pos,rot,scale,w,h):
    for o in sc.objects:
        if o.type=='MESH': o.hide_render=(o!=obj)
    co.location=pos; co.rotation_euler=rot; cam.ortho_scale=scale
    sc.render.resolution_x=w; sc.render.resolution_y=h
    sc.render.filepath=out+'/'+name+'.png'
    bpy.ops.render.render(write_still=True)

a=trees['a']
shot('tree',a,(0,-20,4.4),(math.pi/2,0,0),9.0,512,1024)

def branch(name,heading,z0,z1,spread):
    """The boughs in one wedge of the crown, seen from above, trunk at the bottom of the picture."""
    o=a.copy(); o.data=a.data.copy(); sc.collection.objects.link(o)
    o.data.transform(a.matrix_world); o.matrix_world=mathutils.Matrix.Identity(4)
    o.data.transform(mathutils.Matrix.Rotation(-heading,4,'Z'))
    bm=bmesh.new(); bm.from_mesh(o.data)
    drop=[]
    for f in bm.faces:
        c=f.calc_center_median()
        if not (z0<c.z<z1 and c.y>0.05 and abs(math.atan2(c.x,c.y))<spread): drop.append(f)
    bmesh.ops.delete(bm,geom=drop,context='FACES')
    ys=sorted(v.co.y for v in bm.verts)
    reach=ys[int(len(ys)*0.995)]
    bm.to_mesh(o.data); bm.free()
    print('BRANCH',name,len(o.data.polygons),round(reach,2))
    shot(name,o,(0,reach/2,20),(0,0,0),reach,512,512)
    bpy.data.objects.remove(o)

branch('branch_a',0.0,1.6,4.2,math.radians(32))
branch('branch_b',math.radians(150),3.2,5.8,math.radians(36))
