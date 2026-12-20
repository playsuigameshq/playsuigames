# Lofi riding animations for the downhill game, using Rigify IK for hands and feet.
# Bike geometry (rig space, metres, rider faces -Y). Must match lofi-downhill/src/bike.js.
import bpy, math
from mathutils import Matrix, Vector, Euler
R = math.radians
rig = bpy.data.objects['RIG_Yeti']; mesh = bpy.data.objects['Yeti']
pb = rig.pose.bones; bones = rig.data.bones

def curl_fingers(mesh, x0=0.805, y0=0.053, r=0.03, thumb_z=1.50, thumb_r=0.03):
    """Bend fingers (and thumb) into a closed grip around a bar of ~4 cm.
    Rest hand: fingers along +-X, thumb up (+Z), palm facing -Y."""
    if mesh.get('fingers_curled'): return
    for side, sgn in (('L', 1), ('R', -1)):
        gi = mesh.vertex_groups['DEF-hand.' + side].index
        for v in mesh.data.vertices:
            w = next((g.weight for g in v.groups if g.group == gi), 0.0)
            if w < 0.1: continue
            x, y, z = v.co.x * sgn, v.co.y, v.co.z
            h = y0 - y
            if x > x0:                                   # four fingers: bend about Z towards the palm
                th = (x - x0) / r
                x = x0 + (r - h) * math.sin(th)
                y = (y0 - r) + (r - h) * math.cos(th)
            elif z > thumb_z and x > 0.70:               # thumb: bend about X towards the palm
                th = (z - thumb_z) / thumb_r
                z = thumb_z + (thumb_r - h) * math.sin(th)
                y = (y0 - thumb_r) + (thumb_r - h) * math.cos(th)
            v.co = (x * sgn, y, z)
    mesh['fingers_curled'] = 1
    mesh.data.update()

curl_fingers(mesh)

BIKE = dict(bb=Vector((0, 0.02, 0.34)), crank=0.17, grip=Vector((0.34, -0.40, 1.08)))
for s in 'LR':
    pb['upper_arm_parent.' + s]['IK_FK'] = 0.0
    pb['thigh_parent.' + s]['IK_FK'] = 0.0
    pb['upper_arm_parent.' + s]['IK_Stretch'] = 0.0
    pb['thigh_parent.' + s]['IK_Stretch'] = 0.0
CTRL = ['torso', 'hips', 'chest', 'neck', 'head'] + [f'{b}.{s}' for s in 'LR' for b in
       ('foot_ik', 'hand_ik', 'thigh_ik_target', 'upper_arm_ik_target', 'shoulder', 'toe_ik', 'foot_heel_ik')]
for n in CTRL:
    pb[n].rotation_mode = 'XYZ'

def reset():
    for n in CTRL:
        pb[n].rotation_euler = (0, 0, 0); pb[n].location = (0, 0, 0)

def place(name, pos=None, rot=None, delta=None, rotm=None):
    """Put a control at an armature-space position (keeping rest orientation, optionally rotated)."""
    b = bones[name]; rest = b.matrix_local.copy()
    p = rest.to_translation()
    tgt = Vector(pos) if pos is not None else p + Vector(delta)
    rm = rest.to_3x3()
    if rot is not None:
        rm = Euler([R(a) for a in rot], 'XYZ').to_matrix() @ rm
    if rotm is not None:
        rm = rotm @ rm
    bpy.context.view_layer.update()
    pb[name].matrix = Matrix.Translation(tgt) @ rm.to_4x4()
    bpy.context.view_layer.update()

BALL = {s: Vector(((0.155 if s == 'L' else -0.155), -0.07, 0.03)) for s in 'LR'}   # ball of foot at rest
FOOT_IK = {s: bones['foot_ik.' + s].matrix_local.to_translation() for s in 'LR'}
WRIST = {s: bones['hand_ik.' + s].matrix_local.to_translation() for s in 'LR'}

def pedal_pos(side, ang):
    """Pedal position. ang=0: left crank forward-horizontal."""
    a = ang + (0 if side == 'L' else math.pi)
    bb = BIKE['bb']; c = BIKE['crank']
    x = 0.155 if side == 'L' else -0.155
    return Vector((x, bb.y - c * math.cos(a), bb.z + c * math.sin(a) + 0.025))

TORSO_LEAN = 38

def pose(ang=0.0, crouch=0.0, bob=0.0, air=0.0, look=0.0, sway=0.0):
    reset()
    # feet on pedals (foot_ik moved so the ball of the foot sits on the pedal)
    for s in 'LR':
        pp = pedal_pos(s, ang)
        place('foot_ik.' + s, pos=FOOT_IK[s] + (pp - BALL[s]))
        place('thigh_ik_target.' + s, delta=(0.06 if s == 'L' else -0.06, -0.10, 0.40))
    # hips back over the bottom bracket, knees bent; crouch lowers the body
    up = 0.16 - 0.10 * crouch + 0.06 * air + bob
    pb['torso'].location = (0, 0, 0)
    place('torso', delta=(sway, 0.15 + 0.04 * crouch, up))
    pb['torso'].rotation_euler = (R(TORSO_LEAN + 10 * crouch - 8 * air), 0, 0)
    pb['hips'].rotation_euler = (R(-10), 0, 0)
    pb['chest'].rotation_euler = (R(8 + 4 * crouch), 0, 0)
    pb['neck'].rotation_euler = (R(-20 - 4 * crouch), R(look), 0)
    pb['head'].rotation_euler = (R(-24 - 6 * crouch), R(look * 0.5), 0)
    # hands on grips, palms down, fingers pointing forward
    for s in 'LR':
        g = BIKE['grip'].copy(); g.x = g.x if s == 'L' else -g.x
        # rotate the hand so the knuckle line runs along the bar and the palm faces down,
        # then put the centre of the curled fingers on the grip
        if s == 'L':
            RM = Matrix(((0, 0, -1), (-1, 0, 0), (0, 1, 0)))
            off = Vector((0.04, 0.135, 0.007))
        else:
            RM = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0)))
            off = Vector((-0.04, 0.135, 0.007))
        place('hand_ik.' + s, pos=g + off, rotm=RM)
        place('upper_arm_ik_target.' + s, delta=(0.25 if s == 'L' else -0.25, 0.05, -0.35))
    bpy.context.view_layer.update()

def keyall(f):
    for n in CTRL:
        pb[n].keyframe_insert('rotation_euler', frame=f); pb[n].keyframe_insert('location', frame=f)

def make(name, frames, fn):
    act = bpy.data.actions.new(name); rig.animation_data_create(); rig.animation_data.action = act
    for f in frames:
        fn(f, frames[-1]); keyall(f)
    tr = rig.animation_data.nla_tracks.new(); tr.name = name
    tr.mute = True  # keep finished clips from overriding the next bake
    tr.strips.new(name, int(frames[0]), act); rig.animation_data.action = None
    act.use_fake_user = True

def clear_old():
    rig.animation_data_create()
    for t in list(rig.animation_data.nla_tracks): rig.animation_data.nla_tracks.remove(t)
    rig.animation_data.action = None

clear_old()
# Ride: coasting in attack position, small absorption bob. Pedals level.
make('Ride', list(range(0, 41, 4)), lambda f, n: pose(0, 0.15, 0.012 * math.sin(2 * math.pi * f / n),
                                                    look=3 * math.sin(2 * math.pi * f / n)))
# Pedal: one full crank revolution in 20 frames, seated-ish standing pedalling.
make('Pedal', list(range(0, 21)), lambda f, n: pose(-2 * math.pi * f / n, 0.0,
                                                    0.015 * math.cos(4 * math.pi * f / n),
                                                    sway=0.015 * math.sin(2 * math.pi * f / n)))
make('Crouch', [0, 10], lambda f, n: pose(0, 1.0))
make('Air', [0, 10], lambda f, n: pose(0, 0.0, air=1.0))
make('LookL', [0, 10], lambda f, n: pose(0, 0.15, look=25))
for t in rig.animation_data.nla_tracks: t.mute = False
