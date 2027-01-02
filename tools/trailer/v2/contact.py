"""Contact sheet of finished pictures: contact.py shot exposure n"""
import sys; sys.path[:0]=[__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))]; import post,lib,glob,numpy as np; from PIL import Image
out=sys.argv[1]; W=426; rows=[]
for a in sys.argv[2:]:
    shot,ex,n=a.split(':'); n=int(n); fs=sorted(glob.glob(f'{lib.ROOT}fin2/{shot}/*.exr')); pick=[fs[round(i*(len(fs)-1)/(n-1))] for i in range(n)]
    for i in range(0,n,3):
        r=[Image.fromarray((np.clip(post.finish(post.read(p),float(ex)),0,1)*255).astype(np.uint8) if post.finish(post.read(p),float(ex)).dtype!=np.uint8 else post.finish(post.read(p),float(ex))).resize((W,178)) for p in pick[i:i+3]]; im=Image.new('RGB',(W*3,178)); [im.paste(x,(W*k,0)) for k,x in enumerate(r)]; rows.append(im)
o=Image.new('RGB',(W*3,178*len(rows))); [o.paste(r,(0,178*i)) for i,r in enumerate(rows)]; o.save(out)
