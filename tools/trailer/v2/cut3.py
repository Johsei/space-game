"""Puts the second version together: grade, size, writing, sound. python cut3.py <file> [width] [step] [first] [last]"""
import sys,os,subprocess; D_=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[D_,os.path.join(D_,'..')]; import numpy as np; src=open(os.path.join(D_,'..','cut.py')).read(); src=src[:src.index('def picture(a):')].replace('from cutlist import *','from cutlist3 import *'); exec(src)
NEW={'opening','table','fleets','formation','turn_a','bridge_turn','turn_b','chaos_wide','chaos_in','siege_out','inside','siege_end','breakup','entry','descent','touchdown','home'}
R_=os.path.join(D_,'..','')
def raw(c,n): # picture n of a shot, or the last one there is before it
    d=f"{R_}{'fin2' if c[0] in NEW else 'fin'}/{c[0]}/"
    for k in range(n,-1,-1):
        if os.path.exists(d+f'{k:04d}.exr'):
            try: return post_.read(d+f'{k:04d}.exr')
            except Exception: pass
    return None
def graded(c,n,f0,W,H):
    x=raw(c,n)
    if x is None: return np.zeros((H,W,3),np.float32)+26
    im=Image.fromarray(post_.finish(x,c[3],seed=f0,grain=0.)); im=im if im.size==(W,H) else im.resize((W,H),Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.3,55,0)); return np.asarray(im,np.float32)
def picture(a):
    global post_; import post as post_
    f0,W=a; H=round(W*804/1920/2)*2; i=max(k for k in range(len(CUT)) if START[k]<=f0); c=CUT[i]; f=f0-START[i]; n=c[1]+f
    if c[0]=='system':
        im=Image.open(f'{R_}sys/{n:04d}.png').convert('RGB'); im=im if im.size==(W,H) else im.resize((W,H),Image.LANCZOS)
        if f<10: o=CUT[i-1]; y=Image.fromarray(graded(o,min(115,o[1]+o[2]+f),f0,W,H).astype(np.uint8)); g=(f+1)/11; im=Image.blend(y,im,g*g*(3-2*g)) # the shot of Saturn runs on under the way out
    else:
        y=graded(c,n,f0,W,H); k=1.
        if c[0]=='saturn' and f<5: g=(f+1)/6; h=CUT[i-1]; y=y*g+graded(h,h[1]+h[2]-1,f0,W,H)*(1-g) # through the screen
        if i==0: k=min(1,f/22)
        if c[0]=='entry': k=min(1,(f+1)/7)
        if c[0]=='landing': k=min(1,(f+2)/8)
        if c[0]=='home': k=min(1,(f+1)/12)
        from scipy.ndimage import gaussian_filter; g=gaussian_filter(np.random.default_rng(f0).normal(0,1,(H,W,1)).astype(np.float32),(.6,.6,0)); y=(y+g*3.4*(1-.6*y.mean(-1,keepdims=True)/255))*k; im=Image.fromarray((y+.5).clip(0,255).astype(np.uint8))
    return np.asarray(write(im,c[4],f)).tobytes(),H
if __name__=='__main__':
    out=sys.argv[1]; W=int(sys.argv[2]) if len(sys.argv)>2 else 1920; step=int(sys.argv[3]) if len(sys.argv)>3 else 1; a=int(sys.argv[4]) if len(sys.argv)>4 else 0; b_=int(sys.argv[5]) if len(sys.argv)>5 else TOTAL; from multiprocessing import get_context; ff=None
    with get_context('spawn').Pool(int(os.environ.get('P','4'))) as p:
        for b,H in p.imap(picture,[(f,W) for f in range(a,b_,step)],chunksize=4):
            if not ff: ff=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',f'{FPS}/{step}','-i','-','-ss',str(a/FPS),'-i',os.path.join(D_,'sound3.wav'),'-r','24','-vf','format=yuv420p','-c:v','libx264','-crf','17','-preset','slow' if step==1 else 'veryfast','-af','volume=-1.2dB','-c:a','aac','-b:a','256k','-shortest','-movflags','+faststart',out],stdin=subprocess.PIPE)
            ff.stdin.write(b)
        ff.stdin.close(); ff.wait()
    print((b_-a)//step,'pictures',round((b_-a)/FPS,1),'s',out)
