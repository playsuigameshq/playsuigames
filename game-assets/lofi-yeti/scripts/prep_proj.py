# Background cut-out + outline-erode + colour bleed for vertex-colour projection
import numpy as np, json
from PIL import Image, ImageDraw, ImageFilter
meta={}
FACE={'front':[(500,730,60,240)],'side':[(600,780,60,330)],'back':[]}
for n in ["front","side","back"]:
    im=Image.open(f"ref_{n}.png").convert("RGB"); a=np.asarray(im).astype(np.float32)/255
    bgc=a[3,3]; near=(np.abs(a-bgc).max(2)<0.06)
    # flood fill from border over background-coloured pixels
    m=Image.fromarray((near*255).astype(np.uint8)); 
    lab=m.copy(); W,H=lab.size
    for p in [(0,0),(W-1,0),(0,H-1),(W-1,H-1)]:
        if lab.getpixel(p)==255: ImageDraw.floodfill(lab,p,128)
    bg=np.asarray(lab)==128; fg=~bg
    ys,xs=np.where(fg); bbox=[int(xs.min()),int(xs.max()),int(ys.min()),int(ys.max())]
    # erase dark outline strokes within 28 px of the silhouette (keep face line-art)
    fgimg=Image.fromarray((fg*255).astype(np.uint8))
    inner=np.asarray(fgimg.filter(ImageFilter.MinFilter(57)))>0
    dark=a.max(2)<0.45
    keep=np.zeros_like(fg)
    for (x0,x1,y0,y1) in FACE[n]: keep[y0:y1,x0:x1]=True
    fg=fg&~(dark&~inner&~keep)
    er=np.asarray(Image.fromarray((fg*255).astype(np.uint8)).filter(ImageFilter.MinFilter(13)))>0
    col=a.copy(); col[~er]=0; mm=er.astype(np.float32)
    for _ in range(60):
        acc=np.zeros_like(col); cnt=np.zeros_like(mm)
        for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
            acc+=np.roll(col*mm[...,None],(dy,dx),(0,1)); cnt+=np.roll(mm,(dy,dx),(0,1))
        new=(mm==0)&(cnt>0); col[new]=acc[new]/cnt[new][:,None]; mm[new]=1
    Image.fromarray((col*255).astype(np.uint8)).save(f"proj_{n}.png")
    meta[n]=bbox; print(n,bbox)
json.dump(meta,open("proj_meta.json","w"))
