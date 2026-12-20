# Lofi game animations (Walk, Run, Idle, Jump, Swim) authored on Rigify FK controls.
# Measured axis conventions on RIG_Yeti (character faces -Y):
#   thigh_fk  +X = leg back      shin_fk   +X = knee bend     foot_fk +X = toes down
#   upper_arm_fk +X = arm forward (after the -74/+74 Z drop)   forearm_fk +X = elbow bend
#   torso location Z = up        hips/chest local Y = twist   chest +X = lean forward
import bpy, math
R = math.radians
rig = bpy.data.objects['RIG_Yeti']; mesh = bpy.data.objects['Yeti']
pb = rig.pose.bones
for s in ('L', 'R'):
    pb['upper_arm_parent.' + s]['IK_FK'] = 1.0
    pb['thigh_parent.' + s]['IK_FK'] = 1.0
CTRL = ['torso', 'hips', 'chest', 'neck', 'head'] + [f'{b}.{s}' for s in 'LR' for b in
       ('thigh_fk', 'shin_fk', 'foot_fk', 'upper_arm_fk', 'forearm_fk', 'hand_fk', 'shoulder')]
for n in CTRL:
    pb[n].rotation_mode = 'XYZ'

def reset():
    for n in CTRL:
        pb[n].rotation_euler = (0, 0, 0); pb[n].location = (0, 0, 0)

def key(f, pose):
    reset()
    for n, (rx, ry, rz) in pose.get('rot', {}).items():
        pb[n].rotation_euler = (R(rx), R(ry), R(rz))
    for n, loc in pose.get('loc', {}).items():
        pb[n].location = loc
    for n in CTRL:
        pb[n].keyframe_insert('rotation_euler', frame=f); pb[n].keyframe_insert('location', frame=f)

def make(name, frames, fn):
    act = bpy.data.actions.new(name); rig.animation_data_create(); rig.animation_data.action = act
    for f in frames: key(f, fn(f, frames[-1]))
    tr = rig.animation_data.nla_tracks.new(); tr.name = name
    tr.strips.new(name, int(frames[0]), act); rig.animation_data.action = None
    act.use_fake_user = True

def g(p, mu, w):
    """Gaussian bump on a looping phase in [0,1)."""
    d = (p - mu + 0.5) % 1.0 - 0.5
    return math.exp(-(d / w) ** 2)

def arm(rot, side, swing, elbow, wrist=0, spread=0):
    z = -74 if side == 'L' else 74
    z += spread if side == 'L' else -spread
    rot['upper_arm_fk.' + side] = (swing, 0, z)
    rot['forearm_fk.' + side] = (elbow, 0, 0)
    rot['hand_fk.' + side] = (wrist, 0, 0)

def gait(stride, knee_swing, knee_load, push, heel, arm_amp, elbow_base, elbow_amp,
         bob, lean, twist, sway, run=False):
    def fn(f, n):
        t = (f / n) % 1.0
        rot, loc = {}, {}
        for side, off in (('L', 0.0), ('R', 0.5)):
            p = (t + off) % 1.0                      # 0 = heel strike, leg forward
            c = math.cos(2 * math.pi * p)
            # hip: forward at contact, back at toe-off; swing is quicker than stance
            hip = -stride * math.cos(2 * math.pi * (p - 0.06 * math.sin(2 * math.pi * p)))
            knee = 4 + knee_load * g(p, 0.12, 0.08) + knee_swing * g(p, 0.70, 0.13)
            ankle = (-heel * g(p, 0.0, 0.07)          # toes up at heel strike
                     + push * g(p, 0.55, 0.07)        # push-off
                     - 0.45 * heel * g(p, 0.80, 0.10)  # toes up to clear ground in swing
                     - 0.5 * hip * 0.25)              # keep sole roughly level in stance
            rot['thigh_fk.' + side] = (hip, 0, 0)
            rot['shin_fk.' + side] = (knee, 0, 0)
            rot['foot_fk.' + side] = (ankle, 0, 0)
            # opposite arm: arm forward while this side's leg is back, with a little lag
            pa = (p - 0.06) % 1.0
            a = arm_amp * -math.cos(2 * math.pi * pa)
            el = elbow_base + elbow_amp * max(0.0, -math.cos(2 * math.pi * (pa - 0.05)))
            wr = 8 * math.sin(2 * math.pi * (pa - 0.12))
            arm(rot, side, a, el, wr, spread=6 if run else 2)
        s2 = math.cos(4 * math.pi * t)               # 2 bounces per cycle
        if run:
            up = bob * (0.5 - 0.5 * s2)               # lowest at contact, airborne mid-step
        else:
            up = -bob * (0.5 + 0.5 * s2)              # lowest at contact, highest when passing
        sw = math.sin(2 * math.pi * t)
        loc['torso'] = (sway * sw, 0, up)
        rot['hips'] = (0, twist * sw, -3 * sw)
        rot['chest'] = (lean + 2 * s2, -twist * 1.4 * sw, 0)
        rot['neck'] = (-lean * 0.4, twist * 0.5 * sw, 0)
        rot['head'] = (-lean * 0.3 - 1.5 * s2, twist * 0.3 * sw, 0)
        return {'rot': rot, 'loc': loc}
    return fn

reset()
make('Walk', list(range(0, 25)), gait(stride=26, knee_swing=55, knee_load=14, push=22, heel=16,
     arm_amp=24, elbow_base=22, elbow_amp=16, bob=0.035, lean=5, twist=7, sway=0.012))
make('Run', list(range(0, 17)), gait(stride=42, knee_swing=100, knee_load=26, push=30, heel=10,
     arm_amp=42, elbow_base=70, elbow_amp=18, bob=0.06, lean=16, twist=11, sway=0.008, run=True))

def idle(f, n):
    ph = 2 * math.pi * f / n; rot = {}
    for side in 'LR':
        arm(rot, side, 4 + 3 * math.sin(ph - 0.4), 18 + 3 * math.sin(ph - 0.8), 4 * math.sin(ph - 1.2), 3)
    rot['thigh_fk.L'] = (-3, 0, 0); rot['thigh_fk.R'] = (2, 0, 0)
    rot['shin_fk.L'] = (5, 0, 0); rot['shin_fk.R'] = (5, 0, 0)
    rot['foot_fk.L'] = (-1, 0, 0); rot['foot_fk.R'] = (-3, 0, 0)
    rot['chest'] = (2 + 2 * math.sin(ph), 0, 0)
    rot['head'] = (3 * math.sin(ph + 1), 4 * math.sin(ph * 0.5), 0)
    return {'rot': rot, 'loc': {'torso': (0, 0, -0.012 + 0.008 * math.sin(ph))}}
make('Idle', list(range(0, 61, 5)), idle)

def jump(f, n):
    rot = {}
    for side in 'LR':
        arm(rot, side, 55, 40, -10, 18)
    rot['thigh_fk.L'] = (-45, 0, 0); rot['shin_fk.L'] = (75, 0, 0); rot['foot_fk.L'] = (20, 0, 0)
    rot['thigh_fk.R'] = (-12, 0, 0); rot['shin_fk.R'] = (35, 0, 0); rot['foot_fk.R'] = (25, 0, 0)
    rot['chest'] = (6, 0, 0); rot['head'] = (-6, 0, 0)
    return {'rot': rot}
make('Jump', [0, 10], jump)

def swim(f, n):
    ph = 2 * math.pi * f / n; s = math.sin(ph); rot = {}
    rot['upper_arm_fk.L'] = (80 * s, 0, -20); rot['upper_arm_fk.R'] = (-80 * s, 0, 20)
    rot['forearm_fk.L'] = (25 + 20 * max(0, -s), 0, 0); rot['forearm_fk.R'] = (25 + 20 * max(0, s), 0, 0)
    rot['thigh_fk.L'] = (20 * math.sin(2 * ph), 0, 0); rot['thigh_fk.R'] = (-20 * math.sin(2 * ph), 0, 0)
    rot['shin_fk.L'] = (15 + 15 * max(0, math.sin(2 * ph)), 0, 0); rot['shin_fk.R'] = (15 + 15 * max(0, -math.sin(2 * ph)), 0, 0)
    rot['foot_fk.L'] = (35, 0, 0); rot['foot_fk.R'] = (35, 0, 0)
    rot['chest'] = (10, 0, 0)
    return {'rot': rot}
make('Swim', list(range(0, 31, 2)), swim)
