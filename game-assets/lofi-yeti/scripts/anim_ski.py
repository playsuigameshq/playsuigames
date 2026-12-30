# Lofi skiing animations for lofi-ski, on the Rigify IK controls.
# Clip names match the downhill game so the same blend code drives them:
#   Ride = athletic ski stance, Pedal = double pole push (loop), Crouch = tuck, Air = airborne, LookL = look back.
# Rig space: metres, Lofi faces -Y, feet at Z = 0.
import bpy, math
from mathutils import Matrix, Vector, Euler
R = math.radians
here = __import__('os').path.dirname(__file__)
exec(open(__import__('os').path.join(here, 'anim_ride.py')).read().split("BIKE = dict(")[0])   # rig handles + curl_fingers()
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
    b = bones[name]; rest = b.matrix_local.copy()
    p = rest.to_translation()
    tgt = Vector(pos) if pos is not None else p + Vector(delta)
    rm = rest.to_3x3()
    if rot is not None: rm = Euler([R(a) for a in rot], 'XYZ').to_matrix() @ rm
    if rotm is not None: rm = rotm @ rm
    bpy.context.view_layer.update()
    pb[name].matrix = Matrix.Translation(tgt) @ rm.to_4x4()
    bpy.context.view_layer.update()

FOOT_IK = {s: bones['foot_ik.' + s].matrix_local.to_translation() for s in 'LR'}
# hands grip a vertical pole: fingers forward, palm inward, thumb up (rotation about Z from the T-pose hand)
GRIP_RM = {'L': Matrix(((0, 1, 0), (-1, 0, 0), (0, 0, 1))), 'R': Matrix(((0, -1, 0), (1, 0, 0), (0, 0, 1)))}

def pose(crouch=0.0, bob=0.0, air=0.0, look=0.0, push=None, sway=0.0):
    """crouch 0 = athletic stance, 1 = full tuck. push = phase 0..1 of a double pole push."""
    reset()
    lift = 0.16 * air
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        place('foot_ik.' + s, pos=FOOT_IK[s] + Vector((-sg * 0.03, -0.02 * air, lift)))
        place('thigh_ik_target.' + s, delta=(sg * 0.05, -0.45, 0.05))
    lean = 16 + 34 * crouch
    drop = 0.14 + 0.26 * crouch + 0.10 * air - bob
    back = 0.07 + 0.10 * crouch
    if push is not None:                       # body folds over the poles, then rises again
        k = math.sin(math.pi * min(1, push / 0.55)) if push < 0.55 else 0
        lean += 22 * k; drop += 0.08 * k
    place('torso', delta=(sway, back, -drop))
    pb['torso'].rotation_euler = (R(lean), 0, 0)
    pb['hips'].rotation_euler = (R(-6), 0, 0)
    pb['chest'].rotation_euler = (R(4 + 6 * crouch), 0, 0)
    pb['neck'].rotation_euler = (R(-lean * 0.45), R(look), 0)
    pb['head'].rotation_euler = (R(-lean * 0.45), R(look * 0.6), 0)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        if push is not None:
            # plant forward-high, drive down and back past the hips, swing forward again
            if push < 0.55: t = push / 0.55; hy, hz = -0.42 + 0.72 * t, 1.00 - 0.36 * math.sin(math.pi * t * 0.8)
            else: t = (push - 0.55) / 0.45; hy, hz = 0.30 - 0.72 * (0.5 - 0.5 * math.cos(math.pi * t)), 0.70 + 0.30 * t
            hp = Vector((sg * 0.30, hy, hz))
        else:
            hp = Vector((sg * (0.30 - 0.12 * crouch), -0.34 - 0.14 * crouch, 0.95 - 0.30 * crouch - drop * 0.5 + 0.10 * air))
        place('hand_ik.' + s, pos=hp, rotm=GRIP_RM[s])
        place('upper_arm_ik_target.' + s, delta=(sg * 0.25, 0.25, -0.25))
    bpy.context.view_layer.update()

def keyall(f):
    for n in CTRL:
        pb[n].keyframe_insert('rotation_euler', frame=f); pb[n].keyframe_insert('location', frame=f)

def make(name, frames, fn):
    act = bpy.data.actions.new(name); rig.animation_data_create(); rig.animation_data.action = act
    for f in frames:
        fn(f, frames[-1]); keyall(f)
    tr = rig.animation_data.nla_tracks.new(); tr.name = name
    tr.mute = True
    tr.strips.new(name, int(frames[0]), act); rig.animation_data.action = None
    act.use_fake_user = True

rig.animation_data_create()
for t in list(rig.animation_data.nla_tracks): rig.animation_data.nla_tracks.remove(t)
rig.animation_data.action = None
make('Ride', list(range(0, 41, 4)), lambda f, n: pose(0.1, 0.02 * math.sin(2 * math.pi * f / n), look=3 * math.sin(2 * math.pi * f / n)))
make('Pedal', list(range(0, 25)), lambda f, n: pose(0.0, push=f / n))
make('Crouch', [0, 10], lambda f, n: pose(1.0))
make('Air', [0, 10], lambda f, n: pose(0.25, air=1.0))
make('LookL', [0, 10], lambda f, n: pose(0.1, look=25))
for t in rig.animation_data.nla_tracks: t.mute = False
