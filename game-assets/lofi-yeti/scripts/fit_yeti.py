# Fit the Rigify basic_human metarig to the Lofi Yeti mesh (T-pose). Positions in metres.
import bpy
from mathutils import Vector as V
rig=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
bpy.context.view_layer.objects.active=rig
for o in bpy.context.selected_objects: o.select_set(False)
rig.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
bpy.ops.object.mode_set(mode='EDIT'); eb=rig.data.edit_bones
orig={b.name:b.use_connect for b in eb}
P={
 "spine":((0,0.02,0.90),(0,0.02,1.02)),"spine.001":((0,0.02,1.02),(0,0.02,1.14)),
 "spine.002":((0,0.02,1.14),(0,0.02,1.27)),"spine.003":((0,0.02,1.27),(0,0.02,1.42)),
 "spine.004":((0,0.02,1.42),(0,0.02,1.47)),"spine.005":((0,0.02,1.47),(0,0.02,1.52)),
 "spine.006":((0,0.02,1.52),(0,0.02,1.80)),
 "shoulder.L":((0.03,0.0,1.43),(0.19,0.02,1.41)),
 "upper_arm.L":((0.21,0.02,1.39),(0.45,0.045,1.39)),
 "forearm.L":((0.45,0.045,1.39),(0.67,0.03,1.40)),
 "hand.L":((0.67,0.03,1.40),(0.86,0.03,1.43)),
 "breast.L":((0.09,-0.10,1.30),(0.09,-0.18,1.30)),
 "pelvis.L":((0,0.02,0.92),(0.12,-0.08,1.02)),
 "thigh.L":((0.12,0.03,0.88),(0.14,0.0,0.47)),
 "shin.L":((0.14,0.0,0.47),(0.15,0.05,0.12)),
 "foot.L":((0.15,0.05,0.12),(0.16,-0.12,0.03)),
 "toe.L":((0.16,-0.12,0.03),(0.17,-0.22,0.03)),
 "heel.02.L":((0.09,0.14,0.0),(0.22,0.14,0.0)),
}
def setb(n,h,t):
    b=eb[n]; b.use_connect=False; b.head=V(h); b.tail=V(t)
for n,(h,t) in P.items():
    setb(n,h,t)
    if n.endswith(".L"): setb(n[:-2]+".R",(-h[0],h[1],h[2]),(-t[0],t[1],t[2]))
for n,c in orig.items(): eb[n].use_connect=c
for s in "LR":
    for n in (f"upper_arm.{s}",f"forearm.{s}",f"hand.{s}"): eb[n].align_roll(V((0,1,0)))
    for n in (f"thigh.{s}",f"shin.{s}"): eb[n].align_roll(V((0,-1,0)))
bpy.ops.object.mode_set(mode='OBJECT')
print("META",rig.name)
bpy.ops.wm.save_as_mainfile(filepath=bpy.path.abspath("//fitted.blend"))
