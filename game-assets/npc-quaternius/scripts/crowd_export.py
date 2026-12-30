# Export lightweight character GLBs that keep only some clips (default: Idle and Victory, the Lofi Downhill crowd).
# blender -b -P crowd_export.py -- Casual_Female Chef_Male ...
import bpy, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'glb')
OUT = os.environ.get('OUT') or os.path.join(HERE, '..', '..', '..', 'lofi-downhill', 'assets', 'crowd')
KEEP = set(os.environ.get('KEEP', 'Idle,Victory').split(','))   # e.g. KEEP=Idle,Run,Walk OUT=dir
names = sys.argv[sys.argv.index('--') + 1:]
os.makedirs(OUT, exist_ok=True)
for name in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, name + '.glb'))
    for a in list(bpy.data.actions):
        base = a.name.split('|')[-1]
        if not any(base == k or base.startswith(k + '.') or a.name.endswith(k) for k in KEEP):
            bpy.data.actions.remove(a)
    for o in bpy.data.objects:
        if o.animation_data:
            o.animation_data.action = None
            for t in list(o.animation_data.nla_tracks):
                o.animation_data.nla_tracks.remove(t)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    arm.animation_data_create()
    for a in bpy.data.actions:
        tr = arm.animation_data.nla_tracks.new(); tr.name = a.name.split('|')[-1]
        tr.strips.new(tr.name, int(a.frame_range[0]), a)
    out = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS',
                              export_apply=False, export_yup=True)
    print('EXPORTED', name, [a.name for a in bpy.data.actions], os.path.getsize(out) // 1024, 'KB')
