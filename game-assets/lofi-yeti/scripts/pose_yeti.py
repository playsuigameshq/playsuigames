# Pose RIG_Yeti (from T-pose) and render front + 3/4 views. Usage: -- <pose> <outdir>
import bpy, sys, math
from mathutils import Matrix, Vector
argv=sys.argv[sys.argv.index("--")+1:]; pose=argv[0]; out=argv[1]
rig=bpy.data.objects["RIG_Yeti"]; vl=bpy.context.view_layer
X,Y,Z=Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1))
def P(n): return rig.pose.bones[n]
def rot(n,axis,deg):
    vl.update(); pb=P(n); M=pb.matrix.copy(); h=M.translation.copy()
    pb.matrix=Matrix.Translation(h)@Matrix.Rotation(math.radians(deg),4,axis)@Matrix.Translation(-h)@M; vl.update()
def move(n,d):
    vl.update(); pb=P(n); M=pb.matrix.copy(); M.translation+=Vector(d); pb.matrix=M; vl.update()
for s in "LR":
    P("upper_arm_parent."+s)["IK_FK"]=1.0
    P("thigh_parent."+s)["IK_FK"]=0.0 if pose=="squat" else 1.0
vl.update()
if pose=="arms_up":
    rot("upper_arm_fk.L",Y,-72); rot("upper_arm_fk.R",Y,72)
    rot("forearm_fk.L",Y,-10); rot("forearm_fk.R",Y,10)
    rot("shoulder.L",Y,-12); rot("shoulder.R",Y,12)
elif pose=="walk":
    rot("upper_arm_fk.L",Y,72); rot("upper_arm_fk.R",Y,-72)        # arms down to the sides
    rot("upper_arm_fk.R",X,-30); rot("upper_arm_fk.L",X,25)        # swing
    rot("forearm_fk.R",X,-30); rot("forearm_fk.L",X,-12)
    rot("thigh_fk.L",X,-55); rot("shin_fk.L",X,75); rot("foot_fk.L",X,-15)
    rot("thigh_fk.R",X,5)
elif pose=="squat":
    move("torso",(0,0.14,-0.40))
    rot("chest",X,22); rot("hips",X,-6)
    for s,sg in (("L",1),("R",-1)):
        rot("shoulder."+s,Z,-sg*15); rot("upper_arm_fk."+s,Z,-sg*63); rot("upper_arm_fk."+s,X,8)
vl.update()
sc=bpy.context.scene; sc.view_settings.exposure=-0.6; sc.cycles.samples=48; sc.cycles.use_denoising=True
sc.render.resolution_x,sc.render.resolution_y=1000,1000
cam=sc.camera; cam.constraints.clear(); cam.data.type='PERSP'
cam.data.lens=50; cam.data.sensor_fit='VERTICAL'; cam.data.sensor_height=24
tgt=Vector((0,0,0.95 if pose!="squat" else 0.80))
for view,ang in (("front",0),("q34",40)):
    a=math.radians(ang); d=6.4
    cam.location=tgt+Vector((-math.sin(a)*d,-math.cos(a)*d,0.25))
    cam.rotation_mode='QUATERNION'; cam.rotation_quaternion=(tgt-cam.location).to_track_quat('-Z','Y')
    sc.render.filepath=f"{out}/pose_{pose}_{view}.png"; bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=f"{out}/pose_{pose}.blend",copy=True)
print("DONE",pose)
