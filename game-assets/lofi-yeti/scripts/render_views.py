# Render orthographic front / side / back views of the current scene.
import bpy, sys, math
from mathutils import Vector
argv=sys.argv[sys.argv.index("--")+1:]; prefix=argv[0]
sc=bpy.context.scene; cam=sc.camera; cam.constraints.clear(); cam.rotation_mode='QUATERNION'
tgt=Vector((0,0,0.90))
for name,d in (("front",(0,-1,0)),("side",(-1,0,0)),("back",(0,1,0))):
    cam.location=tgt+Vector(d)*8
    cam.rotation_quaternion=(tgt-cam.location).to_track_quat('-Z','Y')
    sc.render.filepath=f"{prefix}_{name}.png"; bpy.ops.render.render(write_still=True)
print("DONE")
