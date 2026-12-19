# Build the Lofi the Yeti model: import Hunyuan3D shape, clean/scale, project the
# 3 reference drawings through a shader, bake to a 4K UV texture, set up studio.
import bpy, math, json, os, numpy as np
D=os.path.dirname(bpy.data.filepath) if bpy.data.filepath else os.getcwd()
D=os.getcwd()+"/"
meta=json.load(open(D+"proj_meta.json"))
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=D+"out_0.glb")
ob=[o for o in bpy.data.objects if o.type=='MESH'][0]; ob.name="Yeti"
for o in list(bpy.data.objects):
    if o!=ob: bpy.data.objects.remove(o)
ob.parent=None
bpy.context.view_layer.objects.active=ob; ob.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
# keep the largest connected piece only, decimate
import bmesh
bm=bmesh.new(); bm.from_mesh(ob.data)
seen=set(); comps=[]
for v in bm.verts:
    if v in seen: continue
    st=[v]; seen.add(v); c=[]
    while st:
        x=st.pop(); c.append(x)
        for e in x.link_edges:
            y=e.other_vert(x)
            if y not in seen: seen.add(y); st.append(y)
    comps.append(c)
comps.sort(key=len,reverse=True)
for c in comps[1:]: bmesh.ops.delete(bm,geom=c,context='VERTS')
bm.to_mesh(ob.data); bm.free()
print("COMPONENTS",len(comps))
md=ob.modifiers.new("dec",'DECIMATE'); md.ratio=140000/len(ob.data.polygons)
bpy.ops.object.modifier_apply(modifier="dec")
me=ob.data; n=len(me.vertices)
# remove the thin stray strand between head and hand (generation artifact), then tiny islands
co0=np.array([v.co for v in me.vertices]); m0,M0=co0.min(0),co0.max(0); sc0=1.80/(M0[2]-m0[2])
cx=(m0[0]+M0[0])/2
bm=bmesh.new(); bm.from_mesh(me)
kill=[v for v in bm.verts if 0.22<abs((v.co.x-cx)*sc0)<0.66 and (v.co.z-m0[2])*sc0>1.53]
bmesh.ops.delete(bm,geom=kill,context='VERTS')
longe=[e for e in bm.edges if e.calc_length()*sc0>0.08]
print("LONG_EDGES",len(longe)); bmesh.ops.delete(bm,geom=longe,context='EDGES')
seen=set(); comps=[]
for v in bm.verts:
    if v in seen: continue
    st=[v]; seen.add(v); c=[]
    while st:
        x=st.pop(); c.append(x)
        for e in x.link_edges:
            y=e.other_vert(x)
            if y not in seen: seen.add(y); st.append(y)
    comps.append(c)
comps.sort(key=len,reverse=True)
for c in comps[1:]: bmesh.ops.delete(bm,geom=c,context='VERTS')
print("STRAND_KILL",len(kill),"ISLANDS",len(comps)-1)
bm.to_mesh(me); bm.free(); n=len(me.vertices)
co=np.empty(n*3,np.float32); me.vertices.foreach_get("co",co); co=co.reshape(n,3)
mn,mx=co.min(0),co.max(0); print("RAWDIMS",mx-mn)
H=1.80; s=H/(mx[2]-mn[2])
co=(co-[(mn[0]+mx[0])/2,(mn[1]+mx[1])/2,mn[2]])*s
me.vertices.foreach_set("co",co.ravel()); me.update()
mn,mx=co.min(0),co.max(0); print("DIMS",mx-mn, "faces",len(me.polygons))
for p in me.polygons: p.use_smooth=True
json.dump({"mn":mn.tolist(),"mx":mx.tolist()},open(D+"bounds.json","w"))

# ---- projection material ----
def projmat():
    m=bpy.data.materials.new("YetiProjection"); nt=m.node_tree; N=nt.nodes; Lk=nt.links
    for x in list(N): N.remove(x)
    out=N.new("ShaderNodeOutputMaterial"); em=N.new("ShaderNodeEmission")
    tc=N.new("ShaderNodeTexCoord"); sp=N.new("ShaderNodeSeparateXYZ"); Lk.new(tc.outputs["Object"],sp.inputs[0])
    sn=N.new("ShaderNodeSeparateXYZ"); Lk.new(tc.outputs["Normal"],sn.inputs[0])
    def lin(sock,a,b):  # a*sock+b
        m1=N.new("ShaderNodeMath"); m1.operation='MULTIPLY_ADD'; Lk.new(sock,m1.inputs[0]); m1.inputs[1].default_value=a; m1.inputs[2].default_value=b; return m1.outputs[0]
    def tex(name,usock,uA,uB,img_meta):
        img=bpy.data.images.load(D+f"proj_{name}.png"); W,Hh=img.size
        x0,x1,y0,y1=img_meta
        # u_img = (x0 + t*(x1-x0))/W ; v_img = 1-(y0+vt*(y1-y0))/H , vt=(mx_z - z)/(mx_z-mn_z)
        uu=lin(usock, uA*(x1-x0)/W, (x0+uB*(x1-x0))/W)
        k=(y1-y0)/Hh; vt_a=-1/(mx[2]-mn[2]); vt_b=mx[2]/(mx[2]-mn[2])
        vv=lin(sp.outputs["Z"], -k*vt_a, 1-(y0/Hh)-k*vt_b)
        cb=N.new("ShaderNodeCombineXYZ"); Lk.new(uu,cb.inputs[0]); Lk.new(vv,cb.inputs[1])
        t=N.new("ShaderNodeTexImage"); t.image=img; t.extension='EXTEND'; t.interpolation='Cubic'
        Lk.new(cb.outputs[0],t.inputs[0]); return t.outputs["Color"]
    rx=mx[0]-mn[0]; ry=mx[1]-mn[1]
    cf=tex("front",sp.outputs["X"],1/rx,-mn[0]/rx,meta["front"])
    cbk=tex("back",sp.outputs["X"],-1/rx,mx[0]/rx,meta["back"])
    cs=tex("side",sp.outputs["Y"],-1/ry,mx[1]/ry,meta["side"])
    def mth(op,a,b=None,v=None):
        m1=N.new("ShaderNodeMath"); m1.operation=op
        Lk.new(a,m1.inputs[0]) if not isinstance(a,float) else None
        if isinstance(a,float): m1.inputs[0].default_value=a
        if b is not None:
            if isinstance(b,float): m1.inputs[1].default_value=b
            else: Lk.new(b,m1.inputs[1])
        return m1.outputs[0]
    wf=mth('ADD',mth('POWER',mth('MAXIMUM',mth('MULTIPLY',sn.outputs["Y"],-1.0),0.0),2.0),0.04)
    wb=mth('ADD',mth('POWER',mth('MAXIMUM',sn.outputs["Y"],0.0),2.0),0.04)
    # side only on head/torso/legs (|x| < 0.27), not on the outstretched arms
    ax=mth('ABSOLUTE',sp.outputs["X"]); mask=mth('MAXIMUM',mth('MINIMUM',mth('MULTIPLY_ADD',ax,-20.0),1.0),0.0)
    m2=N.new("ShaderNodeMath"); m2.operation='MULTIPLY_ADD'; Lk.new(ax,m2.inputs[0]); m2.inputs[1].default_value=-20.0; m2.inputs[2].default_value=0.27*20
    mask=mth('MAXIMUM',mth('MINIMUM',m2.outputs[0],1.0),0.0)
    ws=mth('MULTIPLY',mth('POWER',mth('ABSOLUTE',sn.outputs["X"]),3.0),mask)
    tot=mth('ADD',mth('ADD',wf,wb),ws)
    def scale(c,w):
        v=N.new("ShaderNodeVectorMath"); v.operation='SCALE'; Lk.new(c,v.inputs[0]); Lk.new(mth('DIVIDE',w,tot),v.inputs["Scale"]); return v.outputs[0]
    a1=N.new("ShaderNodeVectorMath"); a1.operation='ADD'; Lk.new(scale(cf,wf),a1.inputs[0]); Lk.new(scale(cbk,wb),a1.inputs[1])
    a2=N.new("ShaderNodeVectorMath"); a2.operation='ADD'; Lk.new(a1.outputs[0],a2.inputs[0]); Lk.new(scale(cs,ws),a2.inputs[1])
    Lk.new(a2.outputs[0],em.inputs["Color"]); Lk.new(em.outputs[0],out.inputs["Surface"])
    return m
pm=projmat(); me.materials.clear(); me.materials.append(pm)
# ---- UV + bake ----
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')
img=bpy.data.images.new("YetiTex",4096,4096); img.colorspace_settings.name='sRGB'
tn=pm.node_tree.nodes.new("ShaderNodeTexImage"); tn.image=img; pm.node_tree.nodes.active=tn
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=1
sc.render.bake.margin=8
bpy.ops.object.bake(type='EMIT')
img.filepath_raw=D+"yeti_basecolor.png"; img.file_format='PNG'; img.save()
# ---- final material ----
fm=bpy.data.materials.new("YetiFur"); nt=fm.node_tree; b=nt.nodes["Principled BSDF"]
t=nt.nodes.new("ShaderNodeTexImage"); t.image=img
nt.links.new(t.outputs["Color"],b.inputs["Base Color"]); b.inputs["Roughness"].default_value=0.85
me.materials.clear(); me.materials.append(fm)
# ---- studio ----
w=sc.world or bpy.data.worlds.new("W"); sc.world=w; w.use_nodes=True
bgn=w.node_tree.nodes["Background"]; bgn.inputs[0].default_value=(1,1,1,1); bgn.inputs[1].default_value=0.55
bpy.ops.mesh.primitive_plane_add(size=40); fl=bpy.context.object; fl.name="Floor"
flm=bpy.data.materials.new("Floor"); flm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value=(0.2,0.2,0.2,1); fl.data.materials.append(flm)
tgt=bpy.data.objects.new("Tgt",None); sc.collection.objects.link(tgt); tgt.location=(0,0,1.0)
def area(loc,e,sz):
    bpy.ops.object.light_add(type='AREA',location=loc); l=bpy.context.object; l.data.energy=e; l.data.size=sz
    c=l.constraints.new('TRACK_TO'); c.target=tgt; c.track_axis='TRACK_NEGATIVE_Z'; c.up_axis='UP_Y'
area((-2.5,-3.5,3.0),500,3); area((3,-2,2),200,3); area((0,3.5,3),350,3)
bpy.ops.object.camera_add(); cam=bpy.context.object; sc.camera=cam; cam.name="Camera"
cam.data.type='ORTHO'; cam.data.ortho_scale=2.15
sc.view_settings.view_transform='Standard'
sc.cycles.samples=64; sc.cycles.use_denoising=True
sc.render.resolution_x=1200; sc.render.resolution_y=1250
bpy.ops.wm.save_as_mainfile(filepath=D+"yeti_model.blend")
print("DONE")
