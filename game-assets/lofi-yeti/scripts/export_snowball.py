# Lofi for "Lofi Snowball Fight": the base clips (Walk, Run, Idle, Jump) plus Throw, Scoop, Hit and Cheer,
# decimated to a game budget and exported for the web.
#   blender -b ../blend/lofi_yeti_rigged.blend -P export_snowball.py
import bpy, os, math
here = os.path.dirname(__file__)
exec(open(os.path.join(here, 'anim_lofi.py')).read())

# drop the clips the snowball game doesn't use
for t in list(rig.animation_data.nla_tracks):
    if t.name == 'Swim':
        rig.animation_data.nla_tracks.remove(t)
if 'Swim' in bpy.data.actions:
    bpy.data.actions.remove(bpy.data.actions['Swim'])

def legs_stand(rot):
    rot['thigh_fk.L'] = (-8, 0, 0); rot['thigh_fk.R'] = (10, 0, 0)
    rot['shin_fk.L'] = (10, 0, 0); rot['shin_fk.R'] = (8, 0, 0)
    rot['foot_fk.L'] = (-2, 0, 0); rot['foot_fk.R'] = (-6, 0, 0)

# Throw (right hand): ready, wind up behind the head, whip forward, follow through.
THROW_KEYS = {
    0:  dict(ra=(45, 70, 0), la=(40, 30), twist=0, lean=4),
    6:  dict(ra=(165, 105, -20), la=(75, 8), twist=24, lean=-6),
    9:  dict(ra=(95, 15, 10), la=(35, 30), twist=-16, lean=12),
    12: dict(ra=(35, 25, 10), la=(20, 35), twist=-22, lean=16),
    18: dict(ra=(45, 70, 0), la=(40, 30), twist=0, lean=4),
}
def throw(f, n):
    k = THROW_KEYS[f]; rot = {}
    arm(rot, 'R', k['ra'][0], k['ra'][1], k['ra'][2], 4)
    arm(rot, 'L', k['la'][0], k['la'][1], 0, 6)
    legs_stand(rot)
    rot['hips'] = (0, k['twist'] * 0.35, 0)
    rot['chest'] = (k['lean'], k['twist'], 0)
    rot['head'] = (-k['lean'] * 0.5, -k['twist'] * 0.8, 0)
    return {'rot': rot}
make('Throw', sorted(THROW_KEYS), throw)

# Scoop: crouch and pack a snowball with both hands (loops while reloading).
def scoop(f, n):
    ph = 2 * math.pi * f / n; s = math.sin(ph); rot = {}
    for side in 'LR':
        arm(rot, side, 55 + 18 * s, 40 + 30 * max(0, -s), 10, 14 - 10 * max(0, -s))
    for side in 'LR':
        rot['thigh_fk.' + side] = (-78, 0, 0); rot['shin_fk.' + side] = (118, 0, 0); rot['foot_fk.' + side] = (-38, 0, 0)
    rot['chest'] = (32 + 4 * s, 0, 0); rot['head'] = (-18, 0, 0)
    return {'rot': rot, 'loc': {'torso': (0, 0, -0.42)}}
make('Scoop', [0, 6, 12, 18, 24], scoop)

# Hit: knocked back by a snowball.
def hit(f, n):
    a = {0: 0.0, 3: 1.0, 8: 0.6, 14: 0.0}[f]; rot = {}
    for side in 'LR':
        arm(rot, side, 10 + 30 * a, 20 + 50 * a, 0, 8 + 30 * a)
    legs_stand(rot)
    rot['chest'] = (-16 * a, 0, 0); rot['head'] = (-14 * a, 8 * a, 0)
    return {'rot': rot, 'loc': {'torso': (0, 0, -0.05 * a)}}
make('Hit', [0, 3, 8, 14], hit)

# Cheer: both arms up, bouncing.
def cheer(f, n):
    ph = 2 * math.pi * f / n; s = math.sin(ph); rot = {}
    for side in 'LR':
        arm(rot, side, 165 + 8 * s, 15 + 15 * max(0, s), 0, 16)
    for side in 'LR':
        rot['thigh_fk.' + side] = (-8 - 10 * max(0, -s), 0, 0); rot['shin_fk.' + side] = (10 + 20 * max(0, -s), 0, 0)
    rot['chest'] = (-6, 0, 0); rot['head'] = (-10, 0, 0)
    return {'rot': rot, 'loc': {'torso': (0, 0, 0.05 * max(0, s) - 0.04 * max(0, -s))}}
make('Cheer', [0, 4, 8, 12, 16], cheer)

reset()
mesh = bpy.data.objects['Yeti']
bpy.context.view_layer.objects.active = mesh
d = mesh.modifiers.new('dec', 'DECIMATE'); d.ratio = 12000 / 139997
while mesh.modifiers[0].name != 'dec': bpy.ops.object.modifier_move_up(modifier='dec')
bpy.ops.object.modifier_apply(modifier='dec')
for img in bpy.data.images:
    if img.size[0] > 1024: img.scale(1024, 1024)
for o in bpy.data.objects: o.select_set(o in (mesh, rig))
out = os.path.join(here, '../../../lofi-snowball/assets/lofi.glb')
os.makedirs(os.path.dirname(out), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=out, use_selection=True,
    export_def_bones=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_step=1,
    export_image_format='JPEG', export_jpeg_quality=85, export_apply=False, export_yup=True,
    export_morph=False, export_optimize_animation_size=True)
print('EXPORTED', out, os.path.getsize(out) // 1024, 'KB', [t.name for t in rig.animation_data.nla_tracks])
