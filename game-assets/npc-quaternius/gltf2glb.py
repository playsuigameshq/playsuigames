import json, base64, struct, sys, glob, os
for f in sorted(glob.glob('uac2/gITF/*.gltf')):
    j = json.load(open(f)); bufs = []
    for b in j['buffers']:
        u = b.pop('uri'); bufs.append(base64.b64decode(u.split(',',1)[1]))
    # merge buffers into one
    off = []; data = b''
    for d in bufs:
        off.append(len(data)); data += d + b'\0' * ((4 - len(d) % 4) % 4)
    for bv in j['bufferViews']:
        bi = bv.get('buffer', 0); bv['byteOffset'] = bv.get('byteOffset', 0) + off[bi]; bv['buffer'] = 0
    j['buffers'] = [{'byteLength': len(data)}]
    js = json.dumps(j, separators=(',',':')).encode(); js += b' ' * ((4 - len(js) % 4) % 4)
    out = b''.join([struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(data)),
        struct.pack('<I4s', len(js), b'JSON'), js, struct.pack('<I4s', len(data), b'BIN\0'), data])
    name = os.path.basename(f).replace('Salinan ', '')[:-5] + '.glb'
    open('glb/' + name, 'wb').write(out)
