import sys, shutil, json
from gradio_client import Client, handle_file
c=Client("https://tencent-hunyuan3d-2mv.hf.space", verbose=False)
r=c.predict("", None, handle_file("view_front.png"), handle_file("view_back.png"), None, handle_file("view_side.png"),
            30, 5.0, 1234, 380, True, 8000, False, api_name="/shape_generation")
print(json.dumps(r, default=str)[:1500])
for i,x in enumerate(r[:1]):
    p = x if isinstance(x,str) else (x.get('value') or x.get('path'))
    if p: shutil.copy(p, f"out_{i}"+p[p.rfind('.'):]); print("saved", f"out_{i}"+p[p.rfind('.'):])
