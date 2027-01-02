"""An orchestra out of recordings (Versilian Studios Chamber Orchestra 2 CE, CC0): finds the true pitch of every recording, tunes it, plays notes, sets the players in a hall."""
import numpy as np, os, re, glob, json
from scipy.signal import fftconvolve, butter, sosfilt, resample_poly
from scipy.ndimage import map_coordinates
LIB=os.environ.get('VSCO','.')+'/'; SR=48000; HERE=os.path.dirname(os.path.abspath(__file__))
NN={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def read(p):
    import subprocess
    r=subprocess.run(['ffmpeg','-v','error','-i',p,'-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True).stdout; return np.frombuffer(r,np.float32).reshape(-1,2).astype(np.float64)
def onset(x,k=.02): e=np.abs(x).max(1); i=np.argmax(e>k*e.max()); return max(0,i-int(.004*SR))
def f0(x,guess):
    """Fundamental near one of the octaves of the named note, by the sum over its partials."""
    y=x.mean(1); n=min(len(y),int(1.6*SR)); a=int(min(.25*SR,len(y)*.15)); y=y[a:a+n]; y=y*np.hanning(len(y)); N=1<<18; S=np.abs(np.fft.rfft(y,N)); S/=S.max(); best=(-1,0)
    for o in range(-2,3):
        for c in np.arange(-70,71,2):
            f=440*2**((guess+12*o-69+c/100)/12)
            if f<28 or f>5200: continue
            k=np.arange(1,9)*f*N/SR; k=k[k<len(S)-3]; v=S[np.round(k).astype(int)]; h=(np.arange(1,len(k)+1)-.5)*f*N/SR; u=S[np.round(h[h<len(S)-3]).astype(int)]
            s=(np.sqrt(v)*.86**np.arange(len(v))).sum()-.9*(np.sqrt(u)*.86**np.arange(len(u))).sum()
            if s>best[0]: best=(s,f)
    return 69+12*np.log2(best[1]/440)
CACHE=HERE+'/pitch.json'; PITCH=json.load(open(CACHE)) if os.path.exists(CACHE) else {}
class Inst:
    """A folder of recordings. layers: loudness steps, taken from the v1, v2, ... of the names."""
    def __init__(s,folder,pan=0.,width=.5,pred=.02,wet=.3,only=None,shift=0):
        s.pan,s.width,s.pred,s.wet=pan,width,pred,wet; s.m=[]; s.rr={}; s.x={}
        for p in sorted(glob.glob(LIB+folder+'/*.wav')):
            n=os.path.basename(p); q=re.findall(r'_([A-G])(#?)(\d)(?=_|\.)',n)
            if not q or(only and not re.search(only,n)): continue
            l,h,o=q[-1]; g=NN[l]+(h=='#')+12*(int(o)+1); v=int((re.findall(r'_v(\d)',n) or [1])[0])
            if p not in PITCH: x=read(p); PITCH[p]=float(f0(x[onset(x):],g))
            s.m.append((PITCH[p]-g,g,v,p))
        o=[round(a[0]/12) for a in s.m]; o=max(set(o),key=o.count); s.m=[(g+12*o+(d+6)%12-6+shift,v,p) for d,g,v,p in s.m] # the octave most of them agree on
        json.dump(PITCH,open(CACHE,'w')); s.vs=sorted({v for _,v,_ in s.m}); assert s.m,folder
    def load(s,p):
        if p not in s.x: x=read(p); x=x[onset(x):]; n=int(min(len(x),2.*SR)); r=np.sqrt((x[:n]**2).mean()); s.x[p]=x/(r+1e-9)
        return s.x[p]
    def note(s,midi,dur,vel=.7,att=.0,rel=.18,det=0.,rng=None):
        v=s.vs[min(len(s.vs)-1,int(vel*len(s.vs)))]; c=[a for a in s.m if a[1]==v] or s.m; d=min(abs(a[0]-midi) for a in c); k=sorted([a for a in c if abs(a[0]-midi)<d+.6],key=lambda a:a[2]); i=s.rr[midi]=s.rr.get(midi,-1)+1; a=k[i%len(k)]
        x=s.load(a[2]); r=2**((midi+det/100-a[0])/12); n=int((dur+rel)*SR); need=int(n*r)+8
        if len(x)<need: # goes on by a soft join of the steady part
            A,B=int(len(x)*.35),int(len(x)*.80); f=int(.25*SR); w=np.linspace(0,1,f)[:,None]; y=x[:B]
            while len(y)<need and B-A>2*f: y=np.concatenate([y[:-f],y[-f:]*np.sqrt(1-w)+x[A:A+f]*np.sqrt(w),x[A+f:B]])
            x=y
        t=np.arange(min(n,int((len(x)-4)/r)))*r; y=np.stack([map_coordinates(x[:,c_],[t],order=1 if r<1.02 else 3,mode='nearest') for c_ in(0,1)],1); e=np.ones(len(y)); 
        if att: a_=min(len(y),int(att*SR)); e[:a_]*=np.sin(np.linspace(0,np.pi/2,a_))**1.5
        R=int(rel*SR); R=min(R,len(y)); e[-R:]*=np.cos(np.linspace(0,np.pi/2,R))**1.6; return y*e[:,None]
class Hall:
    """A large hall, all made up: first reflections, then a tail whose treble dies sooner."""
    def __init__(s,rt=2.5,seed=3):
        r=np.random.default_rng(seed); n=int(3.4*SR); t=np.arange(n)/SR; ir=np.zeros((n,2))
        for lo,hi,k in((60,250,1.1),(250,1000,1.),(1000,3500,.72),(3500,9000,.42)): ir+=sosfilt(butter(2,(lo,hi),'band',fs=SR,output='sos'),r.normal(size=(n,2)),axis=0)*np.exp(-6.9*t/(rt*k))[:,None]*(1 if hi<4000 else .6)
        ir*=np.minimum(1,t/.03)[:,None]
        for k in range(14): i=int(r.uniform(.012,.085)*SR); ir[i,k%2]+=r.choice((-1,1))*9*np.exp(-i/SR/.05)
        s.ir=ir/np.sqrt((ir**2).sum(0).mean())
    def __call__(s,x): return np.stack([fftconvolve(x[:,c],s.ir[:,c])[:len(x)] for c in(0,1)],1)
class Score:
    def __init__(s,seconds): s.n=int(seconds*SR); s.b={}
    def add(s,stem,y,t,g=1.,pan=0.,width=.6):
        b=s.b.setdefault(stem,np.zeros((s.n,2),np.float32)); m=y.mean(1,keepdims=True); y=m+(y-m)*width; L,R=np.cos((pan+1)*np.pi/4)*1.414,np.sin((pan+1)*np.pi/4)*1.414; i=int(t*SR)
        if i<0: y=y[-i:]; i=0
        e=min(s.n,i+len(y)); e>i and b.__setitem__(slice(i,e),b[i:e]+y[:e-i]*[L,R]*g)
def loud(x):
    """Loudness of the passages that sound, in dB, roughly as the ear weighs it."""
    y=sosfilt(butter(2,90,'high',fs=SR,output='sos'),x,axis=0); h=sosfilt(butter(1,1800,'high',fs=SR,output='sos'),y,axis=0); y=y+h*.55; k=int(.4*SR); p=(y[:len(y)//k*k]**2).sum(1).reshape(-1,k).mean(1); p=p[p>p.max()*.02]; return 10*np.log10(p.mean()+1e-12)
