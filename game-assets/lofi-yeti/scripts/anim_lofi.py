import bpy, math, sys
R = math.radians
rig = bpy.data.objects['RIG_Yeti']; mesh = bpy.data.objects['Yeti']
pb = rig.pose.bones
for s in ('L','R'):
    pb['upper_arm_parent.'+s]['IK_FK'] = 1.0
    pb['thigh_parent.'+s]['IK_FK'] = 1.0
CTRL = ['torso','hips','chest','neck','head'] + [f'{b}.{s}' for s in 'LR' for b in
       ('thigh_fk','shin_fk','foot_fk','upper_arm_fk','forearm_fk','hand_fk','shoulder')]
for n in CTRL:
    pb[n].rotation_mode = 'XYZ'
def reset():
    for n in CTRL:
        pb[n].rotation_euler = (0,0,0); pb[n].location = (0,0,0)
AX = float(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else 1.0   # sign of leg X rotation
def key(f, pose):
    reset()
    for n,(rx,ry,rz) in pose.get('rot',{}).items():
        pb[n].rotation_euler = (R(rx),R(ry),R(rz))
    for n,loc in pose.get('loc',{}).items():
        pb[n].location = loc
    for n in CTRL:
        pb[n].keyframe_insert('rotation_euler', frame=f); pb[n].keyframe_insert('location', frame=f)
def arms_down(p, swingL=0, swingR=0, bend=10):
    # arms from T-pose to down: rotate upper arm around local Z (sideways)
    p['upper_arm_fk.L'] = (swingL, 0, -74*AXA); p['upper_arm_fk.R'] = (swingR, 0, 74*AXA)
    p['forearm_fk.L'] = (bend,0,0); p['forearm_fk.R'] = (bend,0,0)
AXA = float(sys.argv[sys.argv.index('--')+2]) if '--' in sys.argv else 1.0
def make(name, frames, fn):
    act = bpy.data.actions.new(name); rig.animation_data_create(); rig.animation_data.action = act
    for f in frames: key(f, fn(f, frames[-1]))
    for fc in act.fcurves if hasattr(act,'fcurves') else []:
        for k in fc.keyframe_points: k.interpolation = 'BEZIER'
    tr = rig.animation_data.nla_tracks.new(); tr.name = name
    tr.strips.new(name, int(frames[0]), act); rig.animation_data.action = None
    act.use_fake_user = True
def walk_like(amp_leg, amp_knee, amp_arm, bob, lean):
    def fn(f, n):
        ph = 2*math.pi*f/n; s = math.sin(ph); c = math.cos(ph)
        rot = {}
        rot['thigh_fk.L'] = (AX*amp_leg*s,0,0); rot['thigh_fk.R'] = (-AX*amp_leg*s,0,0)
        rot['shin_fk.L'] = (-AX*amp_knee*max(0,-c),0,0); rot['shin_fk.R'] = (-AX*amp_knee*max(0,c),0,0)
        arms_down(rot, -AX*amp_arm*s, AX*amp_arm*s, 15)
        rot['chest'] = (lean, 0, 6*s); rot['hips'] = (0,0,-5*s)
        return {'rot':rot, 'loc':{'torso':(0, bob*abs(math.cos(ph)) - bob, 0)}}
    return fn
reset()
make('Walk', list(range(0,25,3)), walk_like(28, 40, 22, 0.035, 4))
make('Run', list(range(0,17,2)), walk_like(48, 75, 45, 0.07, 14))
def idle(f, n):
    ph = 2*math.pi*f/n; rot={}
    arms_down(rot, 3*math.sin(ph), 3*math.sin(ph), 12)
    rot['chest'] = (2*math.sin(ph),0,0); rot['head'] = (3*math.sin(ph+1),4*math.sin(ph*0.5),0)
    return {'rot':rot,'loc':{'torso':(0,0.01*math.sin(ph),0)}}
make('Idle', list(range(0,61,10)), idle)
def jump(f, n):
    rot={}; arms_down(rot, -40*AX, -40*AX, 30)
    rot['thigh_fk.L']=(AX*35,0,0); rot['thigh_fk.R']=(AX*10,0,0)
    rot['shin_fk.L']=(-AX*60,0,0); rot['shin_fk.R']=(-AX*30,0,0)
    return {'rot':rot}
make('Jump', [0,10], jump)
def swim(f, n):
    ph = 2*math.pi*f/n; s=math.sin(ph); rot={}
    rot['upper_arm_fk.L']=(AX*80*s,0,-20*AXA); rot['upper_arm_fk.R']=(-AX*80*s,0,20*AXA)
    rot['thigh_fk.L']=(AX*20*s,0,0); rot['thigh_fk.R']=(-AX*20*s,0,0)
    rot['chest']=(10,0,0)
    return {'rot':rot}
make('Swim', list(range(0,31,5)), swim)
