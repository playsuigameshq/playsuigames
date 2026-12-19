import bpy, numpy as np
co=np.array([v.co for v in bpy.data.objects["Yeti"].data.vertices])
print("ARM: x, zmin zc zmax, yc")
for x in np.arange(0.15,0.92,0.05):
    m=(np.abs(co[:,0]-x)<0.012)&(co[:,2]>1.2)
    if m.sum(): print(f"x{x:.2f} z[{co[m,2].min():.3f} {np.median(co[m,2]):.3f} {co[m,2].max():.3f}] y{np.median(co[m,1]):.3f} n{m.sum()}")
print("BODY: z, xmin xmax (x>0) yc, ymin ymax")
for z in np.arange(0.0,1.81,0.05):
    m=(np.abs(co[:,2]-z)<0.012)&(co[:,0]>0)&(co[:,0]<0.3)
    if m.sum(): print(f"z{z:.2f} x[{co[m,0].min():.3f} {co[m,0].max():.3f}] y[{co[m,1].min():.3f} {np.median(co[m,1]):.3f} {co[m,1].max():.3f}] n{m.sum()}")
