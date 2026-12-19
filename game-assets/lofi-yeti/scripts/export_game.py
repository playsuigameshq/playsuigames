import bpy
exec(open(__import__('os').path.join(__import__('os').path.dirname(__file__), 'anim_lofi.py')).read())
mesh = bpy.data.objects['Yeti']; rig = bpy.data.objects['RIG_Yeti']
bpy.context.view_layer.objects.active = mesh
d = mesh.modifiers.new('dec','DECIMATE'); d.ratio = 14000/139997
while mesh.modifiers[0].name != 'dec': bpy.ops.object.modifier_move_up(modifier='dec')
bpy.ops.object.modifier_apply(modifier='dec')
print('TRIS', sum(len(p.vertices)-2 for p in mesh.data.polygons))
for img in bpy.data.images:
    if img.size[0] > 1024: img.scale(1024,1024); print('scaled', img.name)
for o in bpy.data.objects: o.select_set(o in (mesh, rig))
bpy.ops.export_scene.gltf(filepath=__import__('os').path.join(__import__('os').path.dirname(__file__), '../../../lofi-city/assets/lofi.glb'), use_selection=True,
    export_def_bones=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_step=1,
    export_image_format='JPEG', export_jpeg_quality=85, export_apply=False, export_yup=True,
    export_morph=False, export_optimize_animation_size=True)
