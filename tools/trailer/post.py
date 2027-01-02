import bpy, numpy as np
from scipy.ndimage import gaussian_filter, zoom
from PIL import Image
def read(p):
    i=bpy.data.images.load(p); i.colorspace_settings.name='Non-Color'; w,h=i.size; a=np.empty(w*h*4,np.float32); i.pixels.foreach_get(a); bpy.data.images.remove(i); return a.reshape(h,w,4)[::-1,:,:3].copy()
def blur(x,s):
    k=max(1,int(s//3)); h,w=x.shape[:2]
    if k==1: return gaussian_filter(x,(s,s,0))
    H,W=h//k*k,w//k*k; y=x[:H,:W].reshape(H//k,k,W//k,k,3).mean((1,3)); y=gaussian_filter(y,(s/k,s/k,0),mode='nearest')
    y=np.asarray(np.stack([np.array(Image.fromarray(y[...,c]).resize((w,h),Image.BICUBIC)) for c in range(3)],-1)); return y
def aces(x):
    a=np.array([[.59719,.35458,.04823],[.076,.90834,.01566],[.0284,.13383,.83777]]); b=np.array([[1.60475,-.53108,-.07367],[-.10208,1.10813,-.00605],[-.00327,-.07276,1.07602]])
    v=x@a.T; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081); return np.clip(v@b.T,0,1)
def finish(x,exposure=1.,seed=0,bloom=1.,streak=1.,teal=.06,fade=1.,grain=1.):
    h,w=x.shape[:2]; x=np.nan_to_num(np.clip(x,0,400))*exposure; hot=np.clip(x-1.1,0,60); hot=hot/(1+hot*.03)
    g=sum(blur(hot,s*w/1920)*k for s,k in((4,.22),(14,.14),(45,.075),(130,.045)))*bloom
    st=np.clip(x-7,0,80); q=gaussian_filter(st,(1.2,0,0)); q=gaussian_filter(np.pad(q,((0,0),(0,0),(0,0))),(0,w*.06,0)); g+=q*np.array([.25,.5,1.])*.35*streak
    x=x+g; 
    yy,xx=np.mgrid[0:h,0:w]; r=((xx/w-.5)**2+((yy/h-.5)*h/w)**2)*4; x*= (1-.32*np.clip(r,0,1)**1.2)[...,None]
    y=aces(x*.9); y=np.clip(y,0,1)**(1/2.2); l=y.mean(-1,keepdims=True)
    y=y+teal*(1-l)**3*np.array([-.25,.05,.28])*(l>.004)+.025*l*np.array([1,.25,-.6]); y=np.clip(l+(y-l)*1.07,0,1)
    n=np.random.default_rng(seed).normal(0,1,(h,w,1)); n=gaussian_filter(n,(.6,.6,0)); y=y+n*.012*grain*(1-.6*l); return (np.clip(y,0,1)*fade*255+.5).astype(np.uint8)
if __name__=='__main__':
    import sys
    Image.fromarray(finish(read(sys.argv[1]),float(sys.argv[3]) if len(sys.argv)>3 else 1)).save(sys.argv[2])
