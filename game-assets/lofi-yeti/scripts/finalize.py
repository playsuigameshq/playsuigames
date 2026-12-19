# Pack textures and save the delivery .blend (rig in rest T-pose, metarig kept for regeneration).
import bpy
for im in bpy.data.images:
    if im.source=='FILE' or im.name=="YetiTex":
        try: im.pack()
        except Exception as e: print("PACKFAIL",im.name,e)
rig=bpy.data.objects["RIG_Yeti"]
for pb in rig.pose.bones:
    pb.location=(0,0,0); pb.rotation_quaternion=(1,0,0,0); pb.rotation_euler=(0,0,0); pb.scale=(1,1,1)
meta=bpy.data.objects.get("META_Yeti")
if meta: meta.hide_set(True); meta.hide_render=True
bpy.ops.wm.save_as_mainfile(filepath=bpy.path.abspath("//out/lofi_yeti_rigged.blend"),compress=True)
print("SAVED")
