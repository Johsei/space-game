"""From Saturn out over the whole Solar System, and its last orbit turns into the ring of the title.
Planets stand where they stand on 2 January 2027; times of travel come from the simulation core (1 g all the way)."""
import numpy as np, math, sys
from PIL import Image,ImageDraw,ImageFont
from scipy.ndimage import gaussian_filter,map_coordinates
import post
W,H=1920,804; FPS=24; NF=430; RF=262; A='assets/'; AU=149597870.7
F=lambda s,b=1:ImageFont.truetype(A+('b612b.ttf' if b else 'b612r.ttf'),s)
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); ease=lambda a,b,x:(lambda t:t*t*t*(t*(6*t-15)+10))(np.clip((x-a)/(b-a),0,1))
# a, e, i, L, long. perihelion, node and change per century (Standish, J2000 ecliptic, 1800-2050)
EL={'Mercury':((.38709927,.20563593,7.00497902,252.25032350,77.45779628,48.33076593),(3.7e-7,1.906e-5,-.00594749,149472.67411175,.16047689,-.12534081)),
'Venus':((.72333566,.00677672,3.39467605,181.97909950,131.60246718,76.67984255),(3.9e-6,-4.107e-5,-.00078890,58517.81538729,.00268329,-.27769418)),
'Earth':((1.00000261,.01671123,-.00001531,100.46457166,102.93768193,0.),(5.62e-6,-4.392e-5,-.01294668,35999.37244981,.32327364,0.)),
'Mars':((1.52371034,.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891),(1.847e-5,7.882e-5,-.00813131,19140.30268499,.44441088,-.29257343)),
'Jupiter':((5.20288700,.04838624,1.30439695,34.39644051,14.72847983,100.47390909),(-1.1607e-4,-1.3253e-4,-.00183714,3034.74612775,.21252668,.20469106)),
'Saturn':((9.53667594,.05386179,2.48599187,49.95424423,92.59887831,113.66242448),(-1.25060e-3,-5.0991e-4,.00193609,1222.49362201,-.41897216,-.28867794)),
'Uranus':((19.18916464,.04725744,.77263783,313.23810451,170.95427630,74.01692503),(-1.96176e-3,-4.397e-5,-.00242939,428.48202785,.40805281,.04240589)),
'Neptune':((30.06992276,.00859048,1.77004347,-55.12002969,44.96476227,131.78422574),(2.6291e-4,5.105e-5,.00035372,218.45945325,-.32241464,-.00508664))}
HUE={'Mercury':(.75,.66,.58),'Venus':(1,.86,.58),'Earth':(.35,.68,1),'Mars':(1,.42,.20),'Jupiter':(1,.74,.48),'Saturn':(1,.84,.55),'Uranus':(.55,.92,.95),'Neptune':(.32,.50,1)}
SIZE=dict(Mercury=4,Venus=5.6,Earth=6,Mars=5,Jupiter=10.5,Saturn=9,Uranus=7.5,Neptune=7.5)
def el(n,d=0.):
    T=(2461407.5+d-2451545.)/36525; a,b=EL[n]; return [x+y*T for x,y in zip(a,b)] # 2461407.5 = 2 Jan 2027
def place(a,e,i,O,w,E):
    x,y=a*(np.cos(E)-e),a*math.sqrt(1-e*e)*np.sin(E); i,O,w=map(math.radians,(i,O,w)); cO,sO,cw,sw,ci,si=math.cos(O),math.sin(O),math.cos(w),math.sin(w),math.cos(i),math.sin(i)
    return np.stack([(cO*cw-sO*sw*ci)*x+(-cO*sw-sO*cw*ci)*y,(sO*cw+cO*sw*ci)*x+(-sO*sw+cO*cw*ci)*y,sw*si*x+cw*si*y],-1)
def planet(n,d=0.):
    a,e,i,L,wp,O=el(n,d); M=math.radians((L-wp)%360); E=M
    for _ in range(20): E-=(E-e*math.sin(E)-M)/(1-e*math.cos(E))
    return place(a,e,i,O,wp-O,np.array(E)),E
def orbit(n,k=720): a,e,i,L,wp,O=el(n); E0=planet(n)[1]; return place(a,e,i,O,wp-O,E0-np.linspace(0,2*np.pi,k)) # starts at the planet, runs back
def ring_(a,k=240): t=np.linspace(0,2*np.pi,k); return np.stack([a*np.cos(t),a*np.sin(t),0*t],-1)
TRIPS=[('Earth','Mars',2.74,'2 d 18 h',92,(1,.62,.20)),('Mars','Jupiter',8.33,'8 d 8 h',108,(1,.62,.20)),('Earth','Saturn',12.50,'12 d 12 h',126,(1,.62,.20)),('Jupiter','Neptune',25.0,'25 d',158,(1,.62,.20))]
PL={n:planet(n)[0] for n in EL}; OB={n:orbit(n) for n in EL}; SAT=PL['Saturn']
SKY=np.load(A+'sky4096.npy') if __name__=='__main__' else None; SP=None
class Cam:
    def __init__(s,f):
        # out from Saturn: the distance grows evenly on a log scale; the target goes over to the Sun; the view tips to straight down
        s.D=math.exp(float(LOGD(min(f,238)))); u=float(sm(math.log(2.5),math.log(13),math.log(s.D))); s.T=SAT*(1-u); el_=math.radians(13+45*ease(70,140,f)+32*ease(140,236,f)); az=math.atan2(SAT[1],SAT[0])+math.radians(110-45*ease(50,150,f)); s.f=FL
        s.fw=-np.array([math.cos(el_)*math.cos(az),math.cos(el_)*math.sin(az),math.sin(el_)]); s.rt=np.array([-math.sin(az),math.cos(az),0]); s.up=np.cross(s.rt,s.fw); s.at=s.T-s.fw*s.D
    def see(s,p): q=np.asarray(p,float)-s.at; z=q@s.fw; z_=np.maximum(z,1e-9); return np.stack([W/2+FL*(q@s.rt)/z_,H/2-FL*(q@s.up)/z_,z],-1)
FL=1750.; AZ0=math.atan2(SAT[1],SAT[0])+math.radians(155); RING=300.; DEND=FL*30.07/RING # Neptune's orbit ends as a circle of RING pixels
from scipy.interpolate import PchipInterpolator as PC
LOGD=PC([0,8,48,90,150,238],np.log([2.2e5/AU,2.6e5/AU,.020,4.6,15.,DEND])) # starts as large as in the shot before
SS=2
def draw(f):
    c=Cam(f); im=np.zeros((H,W,3),np.float32); out=ease(RF-40,RF,f) # what is not the ring goes
    # sky
    yy,xx=np.mgrid[0:H:2,0:W:2]; d=c.fw+((xx-W/2)/FL)[...,None]*c.rt-((yy-H/2)/FL)[...,None]*c.up; d/=np.linalg.norm(d,axis=-1,keepdims=True); h,w=SKY.shape[:2]; u=(np.arctan2(d[...,1],d[...,0])/(2*np.pi)+.5)*w; v=(.5-np.arcsin(np.clip(d[...,2],-1,1))/np.pi)*h; sk=np.stack([map_coordinates(SKY[...,k],[v,u],order=1,mode='wrap') for k in range(3)],-1); im+=np.asarray(np.stack([np.array(Image.fromarray(sk[...,k].astype(np.float32)).resize((W,H),Image.BICUBIC)) for k in range(3)],-1))*(.60*(1-.55*sm(0,150,f)))*(1-out)
    lay=Image.new('RGB',(W*SS,H*SS)); dr=ImageDraw.Draw(lay)
    def line(P,col,wd,al):
        q=c.see(P); ok=(q[:,2]>0)&(np.abs(q[:,0]-W/2)<9e3)&(np.abs(q[:,1]-H/2)<9e3); al=np.broadcast_to(al,len(q)-1)
        for j in np.nonzero(ok[:-1]&ok[1:]&(al>.004))[0]: dr.line((q[j,0]*SS,q[j,1]*SS,q[j+1,0]*SS,q[j+1,1]*SS),fill=tuple(int(min(255,255*x*al[j])) for x in col),width=max(1,round(wd*SS)))
    def dot(p,r,col,al): q=c.see(p); (q[2]>0 and al>.02) and dr.ellipse(((q[0]-r)*SS,(q[1]-r)*SS,(q[0]+r)*SS,(q[1]+r)*SS),fill=tuple(int(min(255,255*x*al)) for x in col)); return q
    vis=sm(34,70,f); tail=np.linspace(1,0,719)**1.3
    for n in EL:
        if n=='Neptune': continue
        line(OB[n],HUE[n],2.1,(.22+.68*tail)*vis*(1-out))
    nv=sm(80,130,f); col=np.array(HUE['Neptune'])*(1-out)+np.array((1,.74,.42))*out; tr=ring_(30.07,720); m=OB['Neptune'] if out<=0 else None
    if out<=0: line(OB['Neptune'],col,2.1,(.22+.68*tail)*nv)
    else:
        # the ellipse becomes an exact circle and the tail closes
        a0=np.arctan2(OB['Neptune'][:,1],OB['Neptune'][:,0]); cir=np.stack([30.07*np.cos(a0),30.07*np.sin(a0),0*a0],-1); line(OB['Neptune']*(1-out)+cir*out,col,2.1+1.0*out,(.22+.68*tail)*(1-out)+.95*out)
    # other ships under way, small sparks along straight lanes
    r=np.random.default_rng(12); names=list(EL)
    for k in range(150):
        a,b=r.choice(7,2,replace=False); p,q=PL[names[a]],PL[names[b]]; t0,sp=r.random(),r.uniform(.0006,.0018); s_=(t0+sp*f)%1; x=p+(q-p)*s_; L=np.linalg.norm(q-p); e=x-(q-p)*min(.035,s_); line(np.stack([e+(x-e)*i/5 for i in range(6)]),(.55,.80,1),1.1,np.linspace(.0,.55,5)*vis*(1-out)); dot(x,1.15,(.8,.92,1),vis*(1-out))
    # journeys being planned
    TX=[]
    for a,b,days,txt,t0,cl in TRIPS:
        if days is None: continue
        g=ease(t0,t0+34,f); al=(1-sm(t0+70,t0+96,f))*(1-out)
        if g<=0 or al<=0: continue
        p,q=PL[a],planet(b,days)[0]; u=np.linspace(0,1,121); way=p+(q-p)*u[:,None]; L=np.linalg.norm(q-p); side=np.cross(q-p,(0,0,1)); side=side/np.linalg.norm(side); way=way+(side*.035*L+np.array([0,0,.05*L]))*np.sin(np.pi*u)[:,None]; on=(np.arange(120)%4<3)*(u[:-1]<g); line(way,cl,2.4,on*al*.95)
        h_=way[min(120,int(g*120))]; dot(h_,3.4,(1,.9,.7),al); qe=c.see(q); R=10+16*(1-g); dr.ellipse(((qe[0]-R)*SS,(qe[1]-R)*SS,(qe[0]+R)*SS,(qe[1]+R)*SS),outline=tuple(int(255*x*al*sm(0,.3,g)) for x in cl),width=SS*2)
        if g>.5: TX.append((c.see(way[60]),f'{a.upper()} – {b.upper()}',txt,al*sm(.5,.9,g),np.linalg.norm(c.see(way[120])[:2]-c.see(way[0])[:2])))
    for n in EL: # planets
        al=vis*(1-out) if n!='Saturn' else sm(60,84,f)*(1-out); dot(PL[n],SIZE[n]*(.55+.45*sm(60,230,f)),HUE[n],al)
    L=np.asarray(lay.resize((W,H),Image.LANCZOS),np.float32)/255; L=L**1.7; im+=L*1.5
    gl=sum(np.stack([gaussian_filter(L[...,k],s) for k in range(3)],-1)*g for s,g in((3,.55),(11,.45),(34,.35))); im+=gl*(1+1.6*out)
    # the Sun
    q=c.see((0,0,0))
    if q[2]>0:
        yy,xx=np.mgrid[0:H,0:W]; r=np.hypot(xx-q[0],yy-q[1]); k=(1-out)*(.35+.65*sm(0,120,f)); im+=(np.exp(-(r/3.2)**2)*9+1.1/(1+(r/9)**2)**1.25+.05*np.exp(-r/130))[...,None]*np.array([1,.80,.52])*k
    # Saturn itself, as long as it is more than a dot
    px=2*FL*(60268/AU)/c.D; s_=px/SATPX; sz=(int(SP.shape[1]*s_),int(SP.shape[0]*s_)); q=c.see(SAT)+np.array([222,-215,0])*(1-ease(10,48,f)) # where the shot before left it
    if px>1.5 and f<90:
        t=Image.fromarray; lay4=[np.array(t(SP[...,k]).resize(sz,Image.LANCZOS if s_<1 else Image.BICUBIC)) for k in range(4)]; x0,y0=int(round(q[0]-sz[0]/2)),int(round(q[1]-sz[1]/2)); X0,Y0,X1,Y1=max(0,x0),max(0,y0),min(W,x0+sz[0]),min(H,y0+sz[1]); cut=np.stack([a[Y0-y0:Y1-y0,X0-x0:X1-x0] for a in lay4],-1); al=np.clip(cut[...,3:],0,1); im[Y0:Y1,X0:X1]=im[Y0:Y1,X0:X1]*(1-al)+(lambda x:x*x/(x+.035))(np.maximum(cut[...,:3],0))*1.42
    air=sm(RF-22,RF+26,f)
    if air>0:
        z_=1+.035*max(0,f-RF)/FPS/3; rp=RINGPIC; im=im*(1-air)+air*(1.0+.10*math.sin(f*.05))*np.stack([map_coordinates(rp[...,k],[(np.arange(H)[:,None]-H/2)/z_+H/2+0*np.arange(W)[None],(np.arange(W)[None]-W/2)/z_+W/2+0*np.arange(H)[:,None]],order=1) for k in range(3)],-1)
    y=post.finish(im,1.,seed=f,bloom=.35+.65*air,streak=.25,teal=.03); o=Image.fromarray(y).convert('RGBA'); tx=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(tx)
    done=[]
    def free(b): ok=all(b[2]<e[0] or b[0]>e[2] or b[3]<e[1] or b[1]>e[3] for e in done); ok and done.append(b); return ok
    for n in('Earth','Mars','Jupiter','Saturn','Uranus','Neptune','Venus','Mercury'):
        q=c.see(PL[n]); al=vis*(1-out); r=SIZE[n]+8
        if q[2]>0 and 10<q[0]<W-120 and 10<q[1]<H-20 and free((q[0]+r,q[1]-12,q[0]+r+125,q[1]+12)): d.text((q[0]+r,q[1]-12),n,font=F(21,0),fill=tuple(int(160+95*x) for x in HUE[n])+(int(230*al),))
    for q,a,b,al,L_ in TX:
        if 40<q[0]<W-330 and 30<q[1]<H-70 and free((q[0]+14,q[1]+6,q[0]+250,q[1]+84)): v=int(255*min(1,al)); d.text((q[0]+18,q[1]+16),b,font=F(32),fill=(255,206,140,v)); d.text((q[0]+18,q[1]+56),a,font=F(18),fill=(255,178,96,int(v*.85)))
    g=f-RF
    if g>10:
        def spaced(t,y,fn,gap,al,col=(255,244,230)):
            w=sum(fn.getlength(ch)+gap for ch in t)-gap; x=W/2-w/2
            for ch in t: d.text((x,y),ch,font=fn,fill=(*col,int(255*al)),anchor='ls'); x+=fn.getlength(ch)+gap
        k=sm(10,46,g); gap=26-8*ease(10,170,g); spaced('LIGHT',380,F(74),gap,k); spaced('MINUTES',466,F(74),gap*.72,sm(20,56,g)); spaced('CONCEPT TRAILER',532,F(19,0),7,.8*sm(64,96,g),(255,200,140))
        if g>20: halo=Image.new('RGBA',(W,H)); a_=Image.fromarray((gaussian_filter(np.asarray(tx)[...,3].astype(np.float32),12)*.5).clip(0,255).astype(np.uint8)); halo.paste((255,170,90),(0,0,W,H)); halo.putalpha(a_); o.alpha_composite(halo)
    o.alpha_composite(tx); e_=1-sm(NF-26,NF-4,f)
    if e_<1: o=Image.blend(Image.new('RGBA',(W,H),(0,0,0,255)),o,float(e_))
    return o.convert('RGB')
if __name__=='__main__':
    SP=np.load(A+'saturn.npy'); RINGPIC=np.load(A+'ring.npy'); a=SP[...,3]; SATPX=SP.shape[1]/36*50*2*100/900. # diameter of the globe in the still, px
    import os; out=sys.argv[1]; fs=[int(x) for x in sys.argv[2].split(',')] if len(sys.argv)>2 else range(NF); os.makedirs(out,exist_ok=True)
    for f in fs: draw(f).save(f'{out}/{f:04d}.png')
