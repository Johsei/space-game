"""Puts the pictures together: grade, size, writing, sound. python cut.py <folder> <file> [width] [step]"""
import sys,os,subprocess; sys.path.insert(0,'.'); import numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from cutlist import *
A=os.environ.get('TRAILER','.')+'/assets/'; font=lambda s:ImageFont.truetype(A+'b612b.ttf',s)
def spaced(d,x,y,t,f,track):
    for ch in t: d.text((x,y),ch,font=f,fill=255,anchor='ls'); x+=d.textlength(ch,font=f)+track
def write(im,texts,f):
    W,H=im.size; u=W/1920
    k0=max([0]+[max(0,min(1,(f-a)/9,(b-f)/9)) for t,a,b,place in texts if place=='low'])
    if k0>0: y=np.linspace(0,1,H)[:,None,None]; x=np.linspace(-1,1,W)[None,:,None]; im=Image.fromarray((np.asarray(im,np.float32)*(1-.55*k0*np.clip((y-.72)/.2,0,1)**1.3*np.exp(-(x/.62)**4))).astype(np.uint8)) # a soft shade under the writing
    for t,a,b,place in texts:
        k=max(0,min(1,(f-a)/(9 if place=='low' else 4),(b-f)/(9 if place=='low' else 4)))
        if k<=0: continue
        L=Image.new('L',(W*2,H*2),0); d=ImageDraw.Draw(L); s=2*u
        if place=='low': ft=font(round(40*s)); tr=(3.4+.012*(f-a))*s; w=sum(d.textlength(c,font=ft)+tr for c in t)-tr; spaced(d,(W*2-w)/2,H*2-72*s,t,ft,tr)
        else: ft=font(round(28*s)); d.rectangle((88*s,H*2-94*s,91*s,H*2-64*s),fill=255); spaced(d,106*s,H*2-69*s,t,ft,1.2*s)
        L=L.resize((W,H),Image.LANCZOS).point(lambda v:int(v*.96*k)); im.paste(Image.new('RGB',(W,H),(0,0,0)),(0,0),L.filter(ImageFilter.GaussianBlur(9*u)).point(lambda v:min(200,int(v*2.3)))); im.paste(Image.new('RGB',(W,H),(246,242,234)),(0,0),L)
    return im
def picture(a):
    folder,f0,W=a; H=round(W*804/1920/2)*2; i=max(k for k in range(len(CUT)) if START[k]<=f0); c=CUT[i]; f=f0-START[i]; n=c[1]+f
    if c[0]=='system':
        im=Image.open(f'sys/{n:04d}.png').convert('RGB'); im=im if im.size==(W,H) else im.resize((W,H),Image.LANCZOS)
        if f<10: import post; o=CUT[i-1]; y=Image.fromarray(post.finish(post.read(f'{folder}/saturn/{o[1]+o[2]+f:04d}.exr'),o[3],seed=f0,grain=0.)).resize((W,H),Image.LANCZOS); g=(f+1)/11; im=Image.blend(y,im,g*g*(3-2*g)) # the shot of Saturn runs on under the way out
    else:
        import post; src=n; p=lambda k:f'{folder}/{c[0]}/{k:04d}.exr'
        while not os.path.exists(p(src)) and src>0: src-=1
        k=1.
        if i==0: k=min(1,f/22)
        if c[0]=='entry': k=min(1,max(0,(f-5)/14))
        if c[0]=='landing': k=min(1,(f+2)/8)
        if not os.path.exists(p(src)): y=np.zeros((H,W,3),np.float32)+30
        else:
            y=post.finish(post.read(p(src)),c[3],seed=f0,grain=0.); im=Image.fromarray(y)
            if im.size!=(W,H): im=im.resize((W,H),Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.3,55,0))
            y=np.asarray(im,np.float32); from scipy.ndimage import gaussian_filter; g=gaussian_filter(np.random.default_rng(f0).normal(0,1,(H,W,1)).astype(np.float32),(.6,.6,0)); y=(y+g*3.4*(1-.6*y.mean(-1,keepdims=True)/255))*k
        im=Image.fromarray((y+.5).clip(0,255).astype(np.uint8))
    return np.asarray(write(im,c[4],f)).tobytes(),H
if __name__=='__main__':
    folder,out=sys.argv[1:3]; W=int(sys.argv[3]) if len(sys.argv)>3 else 1920; step=int(sys.argv[4]) if len(sys.argv)>4 else 1; from multiprocessing import get_context; ff=None
    with get_context('spawn').Pool(4) as p:
        for b,H in p.imap(picture,[(folder,f,W) for f in range(0,TOTAL,step)],chunksize=4):
            if not ff: ff=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',f'{FPS}/{step}','-i','-','-i','sound.wav','-r','24','-vf','format=yuv420p','-c:v','libx264','-crf','17','-preset','slow' if step==1 else 'veryfast','-af','volume=-1.8dB','-c:a','aac','-b:a','256k','-shortest','-movflags','+faststart',out],stdin=subprocess.PIPE)
            ff.stdin.write(b)
        ff.stdin.close(); ff.wait()
    print(TOTAL,'pictures',round(TOTAL/FPS,1),'s',out)
