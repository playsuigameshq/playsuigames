# Bake skiing animations onto Quaternius characters for lofi-ski. Clip names match the downhill game:
#   Ride = ski stance, Pedal = double pole push, Crouch = tuck, Air = airborne.
# Usage: blender -b -P npc_ski.py -- <Model> [<Model> ...]
import bpy, sys, os, math
from mathutils import Vector, Matrix
R = math.radians
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'glb')
OUT = os.path.join(HERE, '..', '..', '..', 'lofi-ski', 'assets', 'npc')
BB = Vector((0, 0.02, 0.34)); CRANK = 0.17
GRIP = Vector((0.34, -0.40, 1.08))
models = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['Casual_Male']
os.makedirs(OUT, exist_ok=True)
LEG_K = 1.45      # stretch the legs below the hip joints
HEAD_K = 0.86     # shrink the head a little

def edit_proportions(arm):
    """Give the chibi characters longer legs and a smaller head before rigging them onto the bike."""
    MW = arm.matrix_world
    hip_z = (MW @ arm.data.bones['UpperLeg.L'].head_local).z
    neck = MW @ arm.data.bones['Head'].head_local
    def leg(v):          # world-space stretch below the hips, then lift so the feet stay on the ground
        z = v.z
        if z < hip_z: z = hip_z - (hip_z - z) * LEG_K
        return Vector((v.x, v.y, z + (LEG_K - 1) * hip_z))
    lift = (LEG_K - 1) * hip_z
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
        OW = o.matrix_world; OI = OW.inverted()
        gi = o.vertex_groups['Head'].index if 'Head' in o.vertex_groups else None
        for v in o.data.vertices:
            w = OW @ v.co
            hw = 0.0
            if gi is not None:
                for g in v.groups:
                    if g.group == gi: hw = g.weight
            if hw > 0:
                k = 1 - (1 - HEAD_K) * hw
                w = neck + (w - neck) * k
            v.co = OI @ leg(w)
        o.data.update()
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    AI = MW.inverted()
    for eb in arm.data.edit_bones:
        h, t = MW @ eb.head, MW @ eb.tail
        if eb.name in ('Head',):
            t = neck + (t - neck) * HEAD_K
        eb.head = AI @ leg(h); eb.tail = AI @ leg(t)
    bpy.ops.object.mode_set(mode='OBJECT')
    print('proportions: hip', round(hip_z, 3), 'lift', round(lift, 3))

def pedal(side, ang):
    a = ang + (0 if side == 'L' else math.pi)
    return Vector((0.13 if side == 'L' else -0.13, BB.y - CRANK * math.cos(a), BB.z + CRANK * math.sin(a) + 0.03))

for model in models:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, model + '.glb'))
    arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    if arm.animation_data:
        for t in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(t)
        arm.animation_data.action = None
    bpy.context.view_layer.update()
    edit_proportions(arm)
    bpy.context.view_layer.update()
    pb = arm.pose.bones; M = arm.matrix_world
    W = lambda b, end='head': M @ getattr(pb[b], end)
    # scale the character to 1.7 m tall (Quaternius characters are chibi: short legs, big head)
    h0 = max((o.matrix_world @ Vector(c)).z for o in bpy.context.scene.objects if o.type == 'MESH' for c in o.bound_box)
    s = 1.70 / h0
    arm.scale = arm.scale * s; bpy.context.view_layer.update(); M = arm.matrix_world
    W = lambda b, end='head': arm.matrix_world @ getattr(pb[b], end)
    leg = (W('UpperLeg.L') - W('Foot.L')).length
    arml = (W('UpperArm.L') - W('LowerArm.L')).length + (W('LowerArm.L') - W('Fist.L')).length
    print(model, 'scale', round(s, 3), 'leg', round(leg, 3), 'arm', round(arml, 3), 'height', round(max(v.z for o in bpy.context.scene.objects if o.type == 'MESH' for v in [o.matrix_world @ Vector(c) for c in o.bound_box]), 3))
    # empties
    def empty(n):
        e = bpy.data.objects.new(n, None); bpy.context.scene.collection.objects.link(e); return e
    E = {k: empty(k) for k in ('footL', 'footR', 'handL', 'handR', 'kneeL', 'kneeR', 'elbL', 'elbR')}
    def ik(bone, tgt, pole, angle):
        c = pb[bone].constraints.new('IK'); c.target = E[tgt]; c.pole_target = E[pole]
        c.chain_count = 2; c.pole_angle = R(angle); c.use_stretch = False
    ik('LowerLeg.L', 'footL', 'kneeL', -90); ik('LowerLeg.R', 'footR', 'kneeR', -90)
    ik('LowerArm.L', 'handL', 'elbL', -90); ik('LowerArm.R', 'handR', 'elbR', -90)
    body0 = pb['Body'].location.copy()
    FIST_LEN = pb['Fist.L'].length * arm.matrix_world.to_scale().x
    FISTDIR = {'L': Vector((-0.05, -0.75, -0.66)).normalized(), 'R': Vector((0.05, -0.75, -0.66)).normalized()}
    FOOT0 = {sd: W('Foot.' + sd) for sd in 'LR'}
    HIP0 = (W('UpperLeg.L') + W('UpperLeg.R')) * 0.5
    print(model, 'hip', tuple(round(v, 3) for v in HIP0), 'foot', tuple(round(v, 3) for v in FOOT0['L']))

    def pose(crouch=0.0, bob=0.0, air=0.0, push=None, sway=0.0):
        lean = 14 + 34 * crouch
        drop = 0.13 + 0.25 * crouch + 0.08 * air - bob
        back = 0.06 + 0.10 * crouch
        if push is not None:
            k = math.sin(math.pi * min(1, push / 0.55)) if push < 0.55 else 0
            lean += 22 * k; drop += 0.07 * k
        lift = 0.15 * air
        for side in 'LR':
            sg = 1 if side == 'L' else -1
            E['foot' + side].location = FOOT0[side] + Vector((0, -0.02 * air, lift))
            E['knee' + side].location = (0.16 * sg, -1.2, 0.6)
            E['elb' + side].location = (0.8 * sg, 0.7, 0.9)
            if push is not None:
                if push < 0.55: t = push / 0.55; hy, hz = -0.40 + 0.68 * t, 0.95 - 0.34 * math.sin(math.pi * t * 0.8)
                else: t = (push - 0.55) / 0.45; hy, hz = 0.28 - 0.68 * (0.5 - 0.5 * math.cos(math.pi * t)), 0.66 + 0.29 * t
                hp = Vector((sg * 0.28, hy, hz))
            else:
                hp = Vector((sg * (0.28 - 0.11 * crouch), -0.32 - 0.13 * crouch, 0.90 - 0.28 * crouch - drop * 0.5 + 0.1 * air))
            E['hand' + side].location = hp - FISTDIR[side] * FIST_LEN * 0.45
        tgt = HIP0 + Vector((sway, back, -drop))
        pb['Body'].location = body0
        bpy.context.view_layer.update()
        hipmid = (W('UpperLeg.L') + W('UpperLeg.R')) * 0.5
        delta_l = (arm.matrix_world.to_3x3() @ pb['Body'].bone.matrix_local.to_3x3()).inverted() @ (tgt - hipmid)
        pb['Body'].location = body0 + delta_l
        for b in ('Abdomen', 'Torso'):
            pb[b].rotation_mode = 'XYZ'; pb[b].rotation_euler = (0, 0, 0)
        bpy.context.view_layer.update()
        axis_w = Vector((1, 0, 0))
        for b in ('Abdomen', 'Torso'):
            ml = (arm.matrix_world.to_3x3() @ pb[b].matrix.to_3x3()).inverted()
            ax = ml @ axis_w
            pb[b].rotation_mode = 'AXIS_ANGLE'
            pb[b].rotation_axis_angle = (R(lean / 2), ax.x, ax.y, ax.z)
        bpy.context.view_layer.update()
        for b in ('Neck', 'Head'):
            pb[b].rotation_mode = 'XYZ'; pb[b].rotation_euler = (0, 0, 0)
        bpy.context.view_layer.update()
        for side in 'LR':
            f = pb['Foot.' + side]; f.rotation_mode = 'QUATERNION'
            tgt_a = arm.matrix_world.inverted() @ E['foot' + side].location
            f.matrix = Matrix.Translation(tgt_a) @ f.bone.matrix_local.to_3x3().to_4x4()
            bpy.context.view_layer.update()
        AW = arm.matrix_world.to_3x3().normalized()
        for side in 'LR':
            fb = pb['Fist.' + side]; fb.rotation_mode = 'QUATERNION'
            rest_w = AW @ fb.bone.matrix_local.to_3x3()
            q = (rest_w @ Vector((0, 1, 0))).normalized().rotation_difference(FISTDIR[side])
            fb.matrix = Matrix.Translation(fb.matrix.to_translation()) @ (AW.inverted() @ q.to_matrix() @ rest_w).to_4x4()
            bpy.context.view_layer.update()
        # head up: look down the slope, not at the snow
        hd = pb['Head']; hd.rotation_mode = 'QUATERNION'
        hd.matrix = Matrix.Translation(hd.matrix.to_translation()) @ (
            arm.matrix_world.to_3x3().inverted() @ Matrix.Rotation(R(-lean * 0.2), 3, 'X') @ arm.matrix_world.to_3x3()
            @ hd.bone.matrix_local.to_3x3()).to_4x4()
        bpy.context.view_layer.update()

    def bake(name, frames, fn):
        act = bpy.data.actions.new(name)
        arm.animation_data_create(); arm.animation_data.action = act
        bones = [b for b in pb]
        for f in frames:
            arm.animation_data.action = None
            fn(f, frames[-1])
            bpy.context.view_layer.update()
            # store visual transforms (constraints applied) as local keys
            mats = {b.name: arm.convert_space(pose_bone=b, matrix=b.matrix, from_space='POSE', to_space='LOCAL') for b in bones}
            arm.animation_data.action = act
            for b in bones:
                b.rotation_mode = 'QUATERNION'
                loc, rot, sc = mats[b.name].decompose()
                b['_k'] = 1
                b.location = loc; b.rotation_quaternion = rot; b.scale = sc
                b.keyframe_insert('location', frame=f); b.keyframe_insert('rotation_quaternion', frame=f); b.keyframe_insert('scale', frame=f)
            # restore editable modes for next pose()
            for b in ('Abdomen', 'Torso', 'Neck', 'Head'):
                pass
        tr = arm.animation_data.nla_tracks.new(); tr.name = name
        tr.mute = True  # keep finished clips from overriding the next bake
        tr.strips.new(name, int(frames[0]), act); arm.animation_data.action = None
        act.use_fake_user = True

    # bake needs constraints evaluated on an un-keyed pose each frame
    def run(fn):
        def g(f, n):
            for b in pb:
                b.location = (0, 0, 0); b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = (1, 0, 0, 0); b.scale = (1, 1, 1)
            fn(f, n)
        return g
    # choose pole angles so knees/elbows point at their pole targets
    pose(0.1)
    for bone, pole in (('LowerLeg.L', 'kneeL'), ('LowerLeg.R', 'kneeR'), ('LowerArm.L', 'elbL'), ('LowerArm.R', 'elbR')):
        c = pb[bone].constraints[0]; best = None
        for a in range(-180, 180, 15):
            c.pole_angle = R(a); bpy.context.view_layer.update()
            d = (W(bone) - E[pole].location).length
            if best is None or d < best[0]: best = (d, a)
        c.pole_angle = R(best[1]); print(model, bone, 'pole', best[1])
    bake('Ride', list(range(0, 41, 4)), run(lambda f, n: pose(0.1, 0.02 * math.sin(2 * math.pi * f / n))))
    bake('Pedal', list(range(0, 25)), run(lambda f, n: pose(0.0, push=f / n)))
    bake('Crouch', [0, 10], run(lambda f, n: pose(1.0)))
    bake('Air', [0, 10], run(lambda f, n: pose(0.25, air=1.0)))
    for t in arm.animation_data.nla_tracks: t.mute = False
    for b in pb:
        for c in list(b.constraints): b.constraints.remove(c)
    for e in E.values(): bpy.data.objects.remove(e)
    # apply the scale so the exported character is already the right size
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, model + '.glb'), use_selection=True,
        export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_step=1,
        export_yup=True, export_apply=False, export_optimize_animation_size=True)
    print('EXPORTED', model)
