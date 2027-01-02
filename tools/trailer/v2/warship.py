"""Third form. Two layers: a dark milled frame that carries, and light plates on stand-offs that protect. What works lies open only where the plates end.
The great ship, thought through from what each part is for. 245 m, x forward = the way it is pushed, so decks lie across x like floors of a tower.
From aft: drives and thrust frame; shadow shield; tanks of welded steel round a truss, with the two radiators edge-on to everything hot; crew section in a smooth white shield hull with few small ports, one row per deck; a collar with docking rings and lock; weapons section; a layered bow shield with the long gun. One mast carries the sensors."""
from steel import *
P_=3.4
def sect(t,a,b,p=P_):
    if p!=P_: c,s=math.cos(t),math.sin(t); k=(abs(c)**p+abs(s)**p)**(-1/p); return a*k*c,b*k*s
    f=(t+math.pi/8)%(math.pi/4)-math.pi/8; k=1/math.cos(f); return a*k*math.cos(t),b*k*math.sin(t) # eight flat faces # y,z ; t=0 is +y, pi/2 up, pi near side
SHELL=[] # (x0,a0,b0,x1,a1,b1,p)
def surf(x,t):
    """Point and normal on the hull; t angle, pi = near side."""
    for x0,a0,b0,x1,a1,b1,p in SHELL:
        if x0-1e-6<=x<=x1+1e-6:
            f=lambda x_,t_:(lambda u:V((x_,*sect(t_,lerp(a0,a1,u),lerp(b0,b1,u),p))))((x_-x0)/(x1-x0)); q=f(x,t); u=f(min(x1,x+.05),t)-f(max(x0,x-.05),t); w=f(x,t+.004)-f(x,t-.004); n=u.cross(w).normalized(); return q,(n if n.dot(V((0,math.cos(t),math.sin(t))))>0 else -n)
    raise ValueError(x)
def shell(b,x0,a0,b0,x1,a1,b1,mt,p=P_,seg=128,keep=True,hole=None,nx=1,row=20.48/6):
    """A smooth hull part; the joints of its panels run round it without a break."""
    keep and SHELL.append((x0,a0,b0,x1,a1,b1,p)); T=[2*math.pi*(i+.0)/seg for i in range(seg+1)]; ring=[sect(t,(a0+a1)/2,(b0+b1)/2,p) for t in T]; L=[0]
    for q,r in zip(ring,ring[1:]): L.append(L[-1]+math.hypot(r[0]-q[0],r[1]-q[1]))
    k=max(6,round(L[-1]/row/6)*6)*row/L[-1]; xs=sorted({x0,x1,*(x for h in(hole or ()) for x in h[:2]),*[lerp(x0,x1,i/nx) for i in range(nx+1)]}); P=[]; 
    for x in xs: u=(x-x0)/(x1-x0); P+=[(x,*sect(t,lerp(a0,a1,u),lerp(b0,b1,u),p)) for t in T[:-1]]
    F,U=[],[]
    for i in range(len(xs)-1):
        for j in range(seg):
            m=(T[j]+T[j+1])/2; cx=(xs[i]+xs[i+1])/2
            if hole and any(h0<cx<h1 and abs(math.sin(m))*lerp(b0,b1,.5)<zz and math.cos(m)*s_>0 for h0,h1,zz,s_ in hole): continue
            j1=(j+1)%seg; F.append((i*seg+j,i*seg+j1,(i+1)*seg+j1,(i+1)*seg+j)); v0,v1=-L[j]*k,-L[j+1]*k; U.append([(-xs[i] if math.sin(m)<-9 else xs[i],v0),(xs[i],v1),(xs[i+1],v1),(xs[i+1],v0)])
    # outward faces
    if F:
        a,c,d=V(P[F[0][0]]),V(P[F[0][1]]),V(P[F[0][2]]); n=(c-a).cross(d-c); m=(a+d)/2; 
        if n.dot(V((0,m.y,m.z)))<0: F=[f[::-1] for f in F]; U=[u[::-1] for u in U]
    b._put(P,F,mt,U,True)
def cap(b,x,a,bb,mt,d,p=P_,seg=96): # a closing wall
    P=[(x,*sect(2*math.pi*i/seg,a,bb,p)) for i in range(seg)]; b.put(P,[tuple(range(seg)) if d>0 else tuple(range(seg))[::-1]],mt)
STAND=.55
def plates(b,x0,a0,x1,a1,fr,mt,R,skip=(),split=True,D=.34,gap=.16,lay=None):
    """Plates on the eight faces between x0 and x1, joints at the frames fr. skip: (face, xa, xb) stays open. Also carries the frame below."""
    r=lambda x:lerp(a0,a1,(x-x0)/(x1-x0)); SHELL.append((x0,a0,a0,x1,a1,a1,P_)); q=(x0,a0-STAND,x1,a1-STAND); fr=sorted({x0,x1,*[f for f in fr if x0<f<x1]}); C=math.tan(math.pi/8)
    for f in range(8):
        th=f*math.pi/4; n=V((0,math.cos(th),math.sin(th))); w=V((0,-math.sin(th),math.cos(th))); xs=fr
        for i,(xa,xb) in enumerate(zip(xs,xs[1:])):
            if any(f==g_ and xa<xe-.01 and xb>xs_+.01 for g_,xs_,xe in skip): continue
            for v0,v1 in(((-1,0),(0,1)) if split and (i+f)%3 else((-1,1),)):
                P=[]; 
                for h,e in((-D,0.),(-.06,0.),(0.,.07)):
                    for x in(xa+gap/2+e,xb-gap/2-e):
                        for v in(v0,v1): k=(r(x)*C-(gap*.55+e if abs(v)==1 else 0))*v; k+=(gap/2+e)*(1 if v0==v else -1) if v==0 else 0; P.append(tuple(V((x,0,0))+n*(r(x)+h)+w*k))
                b.hull(P,mt if lay is None else lay(f,i,R))
        # rims of openings, and stand-offs seen through the joints
        for g_,xa,xb in skip:
            if g_!=f or xa<x0-.1 or xb>x1+.1: continue
            for x in(xa,xb): k=r(x)*C-.05; b.hull([tuple(V((x+d,0,0))+n*(r(x)+h)+w*s) for d in(-.10,.10) for h in(-.75,.02) for s in(-k,k)],'slate')
            for s in(-1,1): b.hull([tuple(V((x,0,0))+n*(r(x)+h)+w*(s*(r(x)*C-.05)+d)) for x in(xa,xb) for d in(-.10,.10) for h in(-.75,.02)],'slate')
def bay(b,xa,xb,f,r,what,R):
    """An open bay in the shield: its machines stand in rows and are joined up."""
    th=f*math.pi/4; n=V((0,math.cos(th),math.sin(th))); w=V((0,-math.sin(th),math.cos(th))); W=r*math.tan(math.pi/8)-.5; L=xb-xa; q=on(0,n,(1,0,0)); g=lambda x,v,h:tuple(V((x,0,0))+w*v+n*(r-STAND-.6+h)); sgn=1 if (q@V((0,1,0))).dot(w)>0 else -1
    if what=='gas': # bottles of pressed gas on a common line
        k=int(L//2.1); [ (b.lathe(g(xa+(i+.5)*L/k,v,-.05),tuple(n),[(0,0),(.0,.25),(.3,.78),(.8,.92),(1.3,.72),(1.6,.3),(1.66,0)],'copv',32),b.tube(g(xa+(i+.5)*L/k,v,1.4),g(xa+(i+.5)*L/k,0,1.15),.06,.06,'metal',8),b.lathe(g(xa+(i+.5)*L/k,v,.72),tuple(n),[(0,.90),(0,.96),(.12,.96),(.12,.90)],'slate',32,False)) for i in range(k) for v in(-W*.55,W*.55)]; b.tube(g(xa+.3,0,1.15),g(xb-.3,0,1.15),.11,.11,'metal',12)
    if what=='cool': # pumps and lines of the cooling loop, on the way to the radiators
        for v in(-W*.72,-W*.45,W*.45,W*.72): b.tube(g(xa+.15,v,.62),g(xb-.15,v,.62),.24,.24,'smooth',18); [b.box(g(x,v,.42),(.16,.66,.8),'slate',q) for x in np.arange(xa+.8,xb-.4,1.7)]
        k=max(2,int(L//3)); 
        for i in range(k): x=xa+(i+.5)*L/k; b.tube(g(x-.85,0,.72),g(x+.55,0,.72),.58,.58,'slate',28); b.tube(g(x+.55,0,.72),g(x+.95,0,.72),.42,.30,'metal',24); [b.tube(g(x+d,s*.5,.72),g(x+d,s*W*.45,.62),.15,.15,'smooth',12) for d,s in((-.4,1),(.75,-1))]; b.box(g(x-.3,0,1.33),(.7,.45,.16),'yellow',q,cut=.06)
    if what=='power': # boxes of electronics in a rack, cables in one bundle
        k=int(L//1.25); [b.box(g(xa+(i+.5)*L/k,v,.55),(L/k-.16,W*.62,.9),('slate','smooth','slate','mid')[(i+j)%4],q,cut=.05) for i in range(k) for j,v in enumerate((-W*.66,W*.66))]; [b.tube(g(xa+.2,v,.35),g(xb-.2,v,.35),.075,.075,m,8) for v,m in((-.3,'slate'),(-.13,'red_'),(.04,'slate'),(.21,'metal'),(.38,'slate'))]; [b.box(g(x,.04,.3),(.1,1.0,.4),'metal',q) for x in np.arange(xa+.7,xb,1.25)]
def warship(aim=(0,0,0,0),cells=2,seed=3,**_):
    SHELL.clear(); R=random.Random(seed); b=Build(); O={}; near=math.pi
    def at(x,t,d=0.): p,n=surf(x,t); return p+n*d,n
    def put(x,t,size,mt,lift=0.,cut=0.,tap=1.,roll=0.): p,n=surf(x,t); q=on(0,n,(1,0,0))@Quaternion((0,0,1),roll); b.box(tuple(p+n*(size[2]/2+lift)),size,mt,q,tap,cut); return p,n,q
    # ---- drives: five nozzles in a heat-stained skirt on the thrust frame
    shell(b,-95,11.9,11.9,-88.5,11.9,11.9,'frame',keep=False); plates(b,-95,12.6,-88.5,12.6,(-91.8,),None,R,lay=lambda f,i,R:'plate',skip=((3,-95,-91.8),(1,-95,-91.8),(5,-95,-91.8),(7,-95,-91.8))); cap(b,-95,11.9,11.9,'frame',-1); cap(b,-88.5,11.9,11.9,'frame',1); shell(b,-88.4,8.4,8.4,-85,8.4,8.4,'black',keep=False); cap(b,-85,8.4,8.4,'black',1)
    for f in(1,3,5,7): bay(b,-94.9,-91.9,f,12.6,'cool',R)
    for f in range(8):
        th=f*math.pi/4; n=V((0,math.cos(th),math.sin(th))); w=V((0,-math.sin(th),math.cos(th))); q=lambda x,r_,v:tuple(V((x,0,0))+n*r_+w*v)
        b.hull([q(x,r_+h,v*k) for x,r_,k in((-96.2,12.3,4.6),(-103.5,13.5,3.5)) for v in(-1,1) for h in(0,.22)],'burnt'); [b.tube(q(-95,11.,v),q(-99.5,12.5,v*.8),.16,.16,'metal',10) for v in(-3,3)]
    for y_,z_ in((-8.7,0),(0,-8.7),(8.7,0),(0,8.7)): b.tube((-85.4,y_*.8,z_*.8),(-81.6,y_,z_),.75,.95,'smooth',24); b.tube((-88.6,y_*.8,z_*.8),(-85.2,y_*.8,z_*.8),.78,.78,'foil',24); [b.tube((-88.5,y_*.8+d,z_*.8+e_),(-82.3,y_+d*3.2,z_+e_*3.2),.14,.14,'slate',8) for d,e_ in((1.1,0),(0,1.1),(-1.1,0),(0,-1.1))]
    for y,z,r in((0,0,4.9),(-7.,6.,3.5),(7.,6.,3.5),(-7.,-6.,3.5),(7.,-6.,3.5)):
        a=V((-95.5,y,z)); L=r*2.9; b.lathe(a,(-1,0,0),[(0,r*.34),(L*.16,r*.30),(L*.30,r*.46),(L*.52,r*.74),(L*.78,r*.93),(L,r*1.02),(L,r*1.05),(L*.97,r*1.06),(L*.78,r*.97),(L*.52,r*.78),(L*.30,r*.50),(L*.16,r*.35),(0,r*.40)],'burnt',56); [b.lathe(a-V((L*x,0,0)),(-1,0,0),[(0,r*q),(0,r*(q+.035)),(.16,r*(q+.04)),(.16,r*(q+.005))],'metal',56,False) for x,q in((.42,.64),(.62,.84),(.84,.97))]; b.lathe(a-V((L*.12,0,0)),(-1,0,0),[(0,0),(0,r*.28),(L*.02,r*.28)],'glow',28)
    # ---- tanks: four steel ones round a truss, pipes along it
    TK={(-1,-1):(-8.7,0),(1,-1):(0,-8.7),(1,1):(8.7,0),(-1,1):(0,8.7)}
    for s in(-1,1):
        for z in(-1,1):
            y0,z0=TK[(s,z)]; r=5.35; prof_=[(r*math.sin(a),r*math.cos(a)*.55) for a in np.linspace(math.pi/2,0,10)]; X0,X1=-80.,-33.; n=72
            T=[2*math.pi*i/n for i in range(n+1)]; P=[(x,y0+r*math.cos(t),z0+r*math.sin(t)) for x in(X0,X1) for t in T[:-1]]; F=[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]; U=[[(X0,i/n*20.48*2),(X0,(i+1)/n*20.48*2),(X1,(i+1)/n*20.48*2),(X1,i/n*20.48*2)] for i in range(n)]; b._put(P,[f[::-1] for f in F],'tank',[u[::-1] for u in U],True)
            for x,d in((X0,-1),(X1,1)): b.lathe((x,y0,z0),(d,0,0),[(r*.55*math.sin(a),r*math.cos(a)) for a in np.linspace(0,math.pi/2,12)],'tank',n)
            A0=math.atan2(z0,y0)
            for xa,xb in((-79.2,-69.),(-44.6,-34.)): # shield shells, on the outer side only
                m=18; rr=r+.42; P=[(x,y0+q*math.cos(A0+v),z0+q*math.sin(A0+v)) for q in(rr,rr+.10) for x in(xa,xb) for v in np.linspace(-1.02,1.02,m)]; I=lambda q,x,i:(q*2+x)*m+i; Fq=[(I(1,0,i),I(1,0,i+1),I(1,1,i+1),I(1,1,i)) for i in range(m-1)]+[(I(0,0,i+1),I(0,0,i),I(0,1,i),I(0,1,i+1)) for i in range(m-1)]+[(I(0,x,i),I(0,x,i+1),I(1,x,i+1),I(1,x,i)) for x in(0,1) for i in range(m-1)]+[(I(0,0,i),I(0,1,i),I(1,1,i),I(1,0,i)) for i in(0,m-1)]; a_,c_,d_=[V(P[j]) for j in Fq[0][:3]]
                if (c_-a_).cross(d_-c_).dot(V((0,math.cos(A0),math.sin(A0))))<0: Fq=[f[::-1] for f in Fq]
                b.put(P,Fq,'plate')
                for v in(-.8,0,.8): [b.box((x,y0+(r+.2)*math.cos(A0+v),z0+(r+.2)*math.sin(A0+v)),(.25,.25,.5),'slate',Quaternion((1,0,0),A0+v-math.pi/2)) for x in(xa+.6,xb-.6)]
            for v,q,m_ in((-1.25,.16,'smooth'),(-1.34,.09,'metal')): yy,zz=y0+(r+.34)*math.cos(A0+v),z0+(r+.34)*math.sin(A0+v); b.tube((-84.5,yy,zz),(-31,yy,zz),q,q,m_,12); [b.box((x,yy,zz),(.14,.5,.5),'slate') for x in np.arange(-78,-34,5.5)]
            for x in(X0+.4,-62.5,-56.7,-50.9,X1-.4): b.lathe((x-.35,y0,z0),(1,0,0),[(0,r-.02),(0,r+.14),(.7,r+.14),(.7,r-.02)],'slate',n,False)
    for y in(-1.6,1.6):
        for z in(-1.6,1.6): b.tube((-86,y,z),(-27,y,z),.32,.32,'slate',12)
    for x in(-79.6,-56.7,-33.4): b.box((x,0,0),(.9,8.6,8.6),'slate')
    for x in np.arange(-84,-28,3.9): [b.tube((x,y0,z0),(x+1.95,y1,z1),.13,.13,'slate',8) for y0,z0,y1,z1 in((-1.6,-1.6,-1.6,1.6),(1.6,-1.6,1.6,1.6),(-1.6,1.6,1.6,1.6),(-1.6,-1.6,1.6,-1.6))]
    for y,r,m in((-.55,.34,'smooth'),(.55,.34,'smooth')): [b.tube((-84,y*1.2+s*0,z*1.9),(-27,y*1.2,z*1.9),r,r,m,14) for s in(0,) for z in(-1,1)]
    for k in range(4): # the cooling loop: from the pumps in the crew section to the root of each radiator; feed lines beside it
        th=math.pi/4+k*math.pi/2; d=V((0,math.cos(th),math.sin(th))); w=V((0,-math.sin(th),math.cos(th))); [b.tube(tuple(V((-27,0,0))+d*7.4+w*v),tuple(V((-33.5,0,0))+d*4.1+w*v),.30,.30,'smooth',16) for v in(-.55,.55)]; [b.tube(tuple(V((x0_,0,0))+d*3.9+w*v),tuple(V((x1_,0,0))+d*3.9+w*v),q,q,m_,14) for v,q,m_,x0_,x1_ in((-.62,.28,'smooth',-84.5,-33),(.62,.28,'smooth',-84.5,-33))]; [b.box(tuple(V((x,0,0))+d*3.5),(.4,2.,1.),'slate',on(0,d,(1,0,0))) for x in np.arange(-79,-34,5.6)]
    # ---- crew section: smooth shield hull, hangar, ports in rows per deck
    HX=(-3.,13.); HZ=5.05
    FR=[-29,-25.5,-18.9,-12.1,-3,2.5,8,13,19.6,26.2,29,32]; XB=((3,-25.5,-18.9),(5,13,19.6),(1,-25.5,-18.9),(7,13,19.6)); hang=((4,-3,13),(0,-3,13))
    L1=lambda f,i,R:'plate' if R.random()<.90 else 'plate2'
    shell(b,-29,8.7,8.7,-25.5,12.4,12.4,'frame',keep=False); shell(b,-25.5,12.4,12.4,29,12.4,12.4,'frame',hole=[(*HX,9,-1),(*HX,9,1)],keep=False,seg=128); shell(b,29,12.4,12.4,32,10.5,10.5,'frame',keep=False); cap(b,-29,8.7,8.7,'frame',-1); cap(b,32,10.5,10.5,'frame',1)
    plates(b,-29,9.2,-25.5,13,FR,None,R,lay=L1,split=False); plates(b,-25.5,13,29,13,FR,None,R,skip=XB+hang,lay=L1); plates(b,29,13,32,11,FR,None,R,lay=L1,split=False)
    for f,xa,xb in XB: bay(b,xa,xb,f,13.,'cool' if xa<0 else 'gas',R)
    for x in(-25.3,): shell(b,x,13.03,13.03,x+.5,13.03,13.03,'red_',keep=False) if 0 else None
    DECK=[-23.6,-20.4,-17.,-13.8,-10.2,-7.,16.3,21.6,24.4]
    b.both=False
    for k,x in enumerate(DECK):
        for s in(0,1):
            for j,z in enumerate((7.6,5.9,4.2,2.5,-.9,-2.6,-4.3,-6.)):
                if R.random()<.30 or(x<-20 and z<0): continue
                t=math.atan2(z,-13) if s==0 else math.atan2(z,13); p,n=surf(x,t); u=on(0,n,(1,0,0)); b.lathe(tuple(p-n*.05),tuple(n),[(0,.40),(.10,.40),(.14,.37),(.14,.29),(.06,.27)],'smooth',24,False); b.lathe(tuple(p+n*.02),tuple(n),[(0,.28),(.01,.0)],'window' if R.random()<.8 else 'windowcold',20,False)
    # hangar: a rim, slid doors, inside the boats stand on the aft wall, for under thrust that is the floor
    X0,X1=HX
    for s in(-1,1):
        Y=s*12.9; 
        for z in(-HZ,HZ): b.box(((X0+X1)/2,s*12.55,z*1.02),(X1-X0+1.2,1.1,.5),'slate',cut=.0)
        for x in(X0-.3,X1+.3): b.box((x,s*12.55,0),(.6,1.1,2*(HZ*1.02-.255)),'slate')
        b.box(((X0+X1)/2,s*4.2,0),(X1-X0,.3,2*HZ),'frame'); b.box((X0+.1,s*8.4,0),(.4,8.4,2*HZ),'frame'); b.box((X1-.1,s*8.4,0),(.3,8.4,2*HZ),'plate')
        for z in(-HZ-.05,HZ+.05): b.box(((X0+X1)/2,s*8.4,z),(X1-X0,8.4,.3),'plate')
        for x in(1.,5.,9.): b.box((x,s*8.6,HZ-.18),(.35,6.5,.10),'lamp'); b.box((x,s*4.5,0),(.35,.35,2*HZ),'slate')
        for z in(-2.5,2.5):
            x=X0+4.; B=[(-2.6,-1.5,-1.25),(-2.6,1.5,-1.25),(-2.6,-1.5,1.25),(-2.6,1.5,1.25),(1.6,-1.45,-1.2),(1.6,1.45,-1.2),(1.6,-1.3,1.05),(1.6,1.3,1.05),(3.3,-.75,-.9),(3.3,.75,-.9),(3.1,-.6,.0),(3.1,.6,.0)]
            [b.box((x-1.1,s*(8.9+1.47),z+.30),(1.1,.10,1.15),'slate',cut=.12) for _ in(0,)]; [b.tube((x-1.9+j*.9,s*(8.9+1.38),z-1.05),(x-1.9+j*.9,s*(8.9+1.38),z-1.55),.07,.07,'metal',8) for j in range(4)]; b.tube((x-2.3,s*9.95,z+1.36),(x+1.2,s*9.95,z+1.28),.10,.10,'yellow',10); [b.lathe((x+1.9,s*8.9+y,z-.35),(1,y*.3,0),[(0,.16),(.35,.16),(.36,.12),(.3,0)],'slate',16) for y in(-1.25,1.25)]
            [b.tube((X0+.3,s*(5.2+j*.42),z-1.9+.9*(j%2)),(X1-.3,s*(5.2+j*.42),z-1.9+.9*(j%2)),.11,.11,('smooth','metal','red_')[j],10) for j in range(3)]; [b.box((X1-1.0,s*(6.2+1.25*j),z-1.75),(1.1,1.05,1.05),('slate','boatl','slate')[j],cut=.05) for j in range(3)]
            b.hull([(x+p,s*8.9+q,z+r) for p,q,r in B],'boatl',lambda n,c:'glass' if n.x>.35 and n.z>.35 else None); b.box((x-.2,s*(8.9+1.50),z-.75),(3.6,.06,.20),'red_'); [b.lathe((x-2.6,s*8.9+y,z),(-1,0,0),[(0,.22),(.5,.42),(.5,.36),(.1,.1)],'burnt',20) for y in(-.7,.7)]; [b.tube((X0+.3,s*8.9+y,z+d),(x-2.5,s*8.9+y,z+d),.09,.09,'yellow',10) for y in(-1.1,1.1) for d in(-.8,.8)]
        b.tube((X1-.4,s*9.5,3.6),(X1-3.8,s*9.9,1.4),.20,.20,'yellow',14); b.tube((X1-3.8,s*9.9,1.4),(X1-6.,s*9.7,.6),.16,.14,'yellow',14); [b.lathe((x,s*y,z-.2),(0,0,1),[(0,.0),(0,.28),(.4,.28),(.4,0)],'slate',18,False) for x,y,z in((X1-.5,9.5,3.6),(X1-3.8,9.9,1.4),(X1-6.,9.7,.6))] # arm
    # ---- collar: docking rings left and right, the lock for people above
    shell(b,32,9.4,9.4,40,9.4,9.4,'slate'); 
    for k in range(24):
        th=2*math.pi*(k+.5)/24; d=V((0,math.cos(th),math.sin(th))); 
        if abs(d.z)>.36: b.tube(tuple(V((31.9,0,0))+d*10.1),tuple(V((40.1,0,0))+d*10.1),.17 if k%3 else .30,.17 if k%3 else .30,('metal','smooth','slate')[k%3],12)
        e=V((0,math.cos(th+.26),math.sin(th+.26))); k%2==0 and abs(d.z)>.5 and b.tube(tuple(V((32,0,0))+d*10.6),tuple(V((40,0,0))+e*10.6),.15,.15,'slate',8)
    for x in(32.4,35.9,39.5): shell(b,x-.12,10.35,10.35,x+.12,10.35,10.35,'slate',keep=False) if x!=35.9 else None
    for x in(33.2,38.5): shell(b,x,9.55,9.55,x+.35,9.55,9.55,'smooth',keep=False)
    for s in(-1,1):
        b.lathe((36,s*9.3,0),(0,s,0),[(0,2.5),(1.7,2.3),(1.7,2.15),(1.9,2.15),(1.9,1.75),(1.55,1.7),(1.5,.0)],'smooth',56); b.lathe((36,s*11.18,0),(0,s,0),[(0,2.05),(.05,2.05),(.05,1.9),(0,1.9)],'metal',56,False); [b.box((36+1.95*math.cos(a),s*11.35,1.95*math.sin(a)),(.35,.5,.18),'metal',Quaternion((0,1,0),-a)) for a in(.52,2.62,4.71)]
        b.lathe((36,s*10.85,0),(0,s,0),[(0,.9),(.06,.9),(.06,.8),(0,.8)],'red_',40,False); b.box((36,s*10.9,0),(.10,.04,1.3),'red_'); b.box((36,s*10.9,0),(1.3,.04,.10),'red_'); [b.box((36+2.9*c,s*9.55,2.9*d),(.35,.3,.35),'lamp' ) for c in(-1,1) for d in(-1,1)]
    # ---- weapons section and bow: layered shield, gaps between the layers
    FW=[40,43,49.8,64.2,71,78]; XW=((5,43,49.8),(7,43,49.8),(3,71,78),(1,71,78)); ml=lambda x:lerp(12.6,11.,(x-43)/35)
    L2=lambda f,i,R:'plate2' if R.random()<.86 else 'plate3'
    shell(b,40,10.4,10.4,43,12.,12.,'frame',keep=False); shell(b,43,12.,12.,78,10.4,10.4,'frame',keep=False); cap(b,40,10.4,10.4,'frame',-1); cap(b,78,10.4,10.4,'frame',1); plates(b,40,11.,43,12.6,FW,None,R,lay=L2,split=False); plates(b,43,12.6,78,11.,FW,None,R,skip=XW,lay=L2)
    for f,xa,xb in XW: bay(b,xa,xb,f,ml((xa+xb)/2),'power' if xa<50 else 'gas',R)
    for f in(0,4,2,6): # a second layer of armour over the magazines
        th=f*math.pi/4; n=V((0,math.cos(th),math.sin(th))); w=V((0,-math.sin(th),math.cos(th)))
        if f in(0,4): b.hull([tuple(V((x+e*(1 if x<57 else -1),0,0))+n*(ml(x)+h)+w*v*(ml(x)*.4142-.7-e)) for x in(50.4,63.6) for v in(-1,1) for h,e in((-.05,0),(.34,0),(.46,.14))],'plate3')
    # bow: three collars of sloping armour, each sliding under the next; between them the frame, and instruments that look forward
    for x0,r0,x1,r1,fr in((79.5,11.2,96.4,8.9,(85.,91.)),(97.8,9.0,112.6,6.35,(102.5,107.5)),(114.,6.3,124.4,3.5,(119.,))):
        shell(b,x0+.1,r0-1.1,r0-1.1,x1+1.8,r1-1.3,r1-1.3,'frame',keep=False); plates(b,x0,r0,x1,r1,fr,None,R,lay=lambda f,i,R:'plate3' if R.random()<.9 else 'plate2',split=x0<110,D=.7,gap=.2); cap(b,x1+1.8,r1-1.3,r1-1.3,'slate',1)
        for f in range(8): th=(f+.5)*math.pi/4; d=V((0,math.cos(th),math.sin(th))); b.tube(tuple(V((x1-.6,0,0))+d*(r1-.35)),tuple(V((x1+1.7,0,0))+d*(r1-.55)),.22,.22,'metal',12); b.box(tuple(V((x0-.25,0,0))+V((0,math.cos(f*math.pi/4),math.sin(f*math.pi/4)))*(r0-.62)),(.5,.9,.5),'slate',Quaternion((1,0,0),f*math.pi/4+math.pi/2))
    cap(b,126.2,2.3,2.3,'black',1)
    b.lathe((124.6,0,0),(1,0,0),[(0,1.5),(4.5,1.35),(4.5,.62),(0,.6)],'gun',40); [b.lathe((125.3+1.1*i,0,0),(1,0,0),[(0,1.44),(0,1.66),(.35,1.66),(.35,1.42)],'metal',40,False) for i in range(3)]
    # ---- service things, each where it is needed
    for x in(-91.5,88.,24.4 if 0 else 46.): # thruster quads at both ends, for turning
        for t in(.25*math.pi,.75*math.pi,1.25*math.pi,1.75*math.pi):
            p,n,q=put(x,t,(2.0,1.7,.55),'slate',-.1,.22,.86); r_=q@V((0,1,0)); f=q@V((1,0,0)); [b.lathe(tuple(p+n*.28+d*.72),tuple((d+n*.42).normalized()),[(0,.13),(.5,.27),(.5,.23),(.1,.06)],'burnt',20) for d in(f,-f,r_,-r_)]
    def rail(P,step=2.2): # yellow bars to hold on to, along the ways people take outside
        for (x0,t0),(x1,t1) in zip(P,P[1:]):
            n=max(1,int(abs(x1-x0)/step) or int(abs(t1-t0)*13/step)); Q=[at(lerp(x0,x1,i/n),lerp(t0,t1,i/n)) for i in range(n+1)]; [b.tube(tuple(p),tuple(p+m*.26),.030,.030,'yellow',8) for p,m in Q]; [b.tube(tuple(p+m*.26),tuple(q+k*.26),.032,.032,'yellow',8) for (p,m),(q,k) in zip(Q,Q[1:])]
    for s in(1,-1):
        T=lambda a:math.pi/2+s*a # away from straight up
        rail([(-24,T(.62)),(31,T(.62))]); rail([(44,T(.62)),(77,T(.62))]); rail([(15.2,T(.62)),(15.2,T(1.15))]); pass
        for x,a in((16.8,.86),): # locks for people
            p,n,q=put(x,T(a),(1.9,1.9,.16),'slate',-.02,.45); b.lathe(tuple(p+n*.12),tuple(n),[(0,.72),(.10,.72),(.16,.62),(.16,.0)],'smooth',40,False); b.tube(tuple(p+n*.34+q@V((-.3,0,0))),tuple(p+n*.34+q@V((.3,0,0))),.035,.035,'yellow',8); b.box(tuple(p+n*.2+q@V((1.25,0,0))),(.22,.22,.22),'lamp',q)
    for x,a in((-23.,.9),(27.2,1.25),(76.,.9),(44.8,1.4)): 
        for s in(1,-1): put(x,math.pi/2+s*a,(.34,.34,.22),'lamp',0,.06)
    for x in(-27.3,70.): [b.box(tuple(at(x,0 if s>0 else math.pi,.12)[0]),(.45,.3,.45),'green' if s<0 else 'red') for s in(1,-1)] # running lights
    def stow(x0,x1,t_): 
        Q=[at(x,t_,.75)[0] for x in(x0,(x0+x1)/2+.6,x1)]; n=at(x0,t_)[1]; b.tube(tuple(Q[0]),tuple(Q[1]),.26,.24,'smooth',20); b.tube(tuple(Q[1]),tuple(Q[2]),.22,.20,'smooth',20); [b.lathe(tuple(p-n*(.75 if i==0 else .42)),tuple(n),[(0,.42),(1.15 if i==0 else .84,.42),(1.2 if i==0 else .9,.34),(1.2 if i==0 else .9,0)],'slate',24,False) for i,p in enumerate(Q)]; [b.box(tuple(at(x,t_,.3)[0]),(.3,.9,.7),'yellow',on(0,n,(1,0,0))) for x in(lerp(x0,x1,.22),lerp(x0,x1,.78))]; b.lathe(tuple(Q[2]+V((.3,0,0))),(1,0,0),[(0,.3),(.5,.3),(.55,.16),(.9,.16),(.9,0)],'metal',18,False)
    stow(-11.5,1.5,math.pi/2+.60); stow(1.5,-11.5,math.pi/2-.60)
    # missile cells: lids flush in the skin, two by six, each with its number
    b.both=False; CELL={}
    for s in(-1,1):
        t0=math.pi/2-s*.80 if s>0 else math.pi/2+.80; p,n=surf(57,t0); q=on(0,n,(1,0,0)); b.box(tuple(p+n*.03),(14.2,5.2,.14),'slate',q,cut=.3)
        for i in range(6):
            for j in(-1,1):
                c=p+n*.10+q@V(((i-2.5)*2.25,j*1.22,0)); op=s<0 and (i,j) in((1,-1),(4,1))[:cells]; CELL[(s,i,j)]=(c.copy(),n.copy())
                if op: b.lathe(tuple(c+n*.01),tuple(n),[(0,.86),(.10,.86),(.10,.74),(-.9,.74)],'burnt',36); b.lathe(tuple(c-n*.05),tuple(n),[(0,.74),(.01,0)],'black',30,False); h=q@V((0,j,0)); b.box(tuple(c+h*1.12+n*.95),(1.9,.13,1.9),'smooth',q,cut=0); [b.tube(tuple(c+h*.95+q@V((d,0,.05))),tuple(c+h*1.05+n*1.1+q@V((d,0,0))),.045,.045,'metal',8) for d in(-.7,.7)]
                else: b.box(tuple(c+n*.06),(1.98,2.14,.14),'smooth',q,.985,.16)
    # the mast: looks and listens in all directions; flat arrays, one dish
    def prism(x0,x1,w0,z0,x2,x3,w1,z1,m): b.hull([(x,y*w*k,z) for z,xa,xb,w in((z0,x0,x1,w0),(z1,x2,x3,w1)) for y in(-1,1) for x,k in((xa,.45),(xa+(xb-xa)*.2,1),(xb-(xb-xa)*.2,1),(xb,.45))],m)
    prism(-24,-6,5.,12.4,-21.5,-9.5,3.6,17.3,'plate'); prism(-20.8,-10.2,3.1,17.2,-20.2,-10.9,2.8,18.2,'slate'); prism(-21.8,-9.2,3.9,18.1,-20.8,-10.4,3.3,23.2,'plate'); [b.tube((x,y*3.1,23.2),(x+.3,y*2.2,25.6),.09,.05,'metal',8) for x in(-19,-12.5) for y in(-1,1)]; [b.lathe((x,y,23.95),(0,0,1),[(0,.5),(.35,.5),(.75,.34),(.95,0)],'black',24) for x,y in((-18.6,1.3),(-18.6,-1.3),(-12.8,0))]; prism(-20.3,-11.,3.0,23.15,-19.8,-11.8,2.7,24.,'slate')
    for s in(-1,1): q=on(0,(0,s*1,.105),(1,0,0)); b.box((-15.6,s*3.66,20.4),(5.2,4.2,.16),'black',q,cut=.3); [b.box((-15.6+d*.86,s*3.76,20.4),(.07,4.2,.06),'slate',q) for d in range(-2,3)]; [b.box(tuple(V((-15.6,s*3.76,20.4))+q@V((0,d*.84,0))),(5.2,.07,.06),'slate',q) for d in(-2,-1,0,1,2)]
    for xx,d in((-10.0,1),(-21.35,-1)): b.box((xx+d*.05,0,20.4),(2.4,4.2,.14),'black',on(0,(d*1,0,.2),(0,1,0)),cut=.2)
    b.tube((-15.8,0,24),(-15.8,0,31),.28,.14,'smooth',16); b.lathe((-15.8,0,28.2),(0,0,1),[(0,.0),(0,.9),(.8,.9),(.8,0)],'smooth',28,False); b.tube((-15.8,-2.2,26.3),(-15.8,2.2,26.3),.10,.10,'smooth',10); [b.tube((-15.8,y,26.3),(-15.8,y,29.),.05,.03,'metal',8) for y in(-2.2,2.2)]; b.box((-15.8,0,31.1),(.3,.3,.3),'red')
    b.tube((-22.,0,16.6),(-25.2,0,20.),.22,.22,'smooth',14); b.lathe((-25.2,0,20.2),V((-.75,-.45,.55)),[(0,.3),(.12,1.),(.45,1.9),(.95,2.6),(1.0,2.6),(.5,1.86),(.2,.9),(.1,0)],'smooth',56); b.tube((-25.2,0,20.2),tuple(V((-25.2,0,20.2))+V((-.75,-.45,.55)).normalized()*2.),.06,.05,'metal',8)
    for x,t in((66,math.pi/2),(-6,math.pi*1.5)): p,n=surf(x,t); b.lathe(tuple(p),tuple(n),[(0,1.7),(.5,1.65),(1.3,1.15),(1.65,.5),(1.75,0)],'black',44) # domes of sensors
    # marks
    b.mats['name']=decal('GREY HARBOUR',24.5,2.6,fill=(38,44,54),wear=.12); b.mats['no']=decal('C-214',11.6,4.05,fill=(225,228,230),wear=.16); b.mats['warn']=decal('KEEP CLEAR  MISSILE CELLS',7,.36,fill=(120,20,12),wear=.15); b.mats['soot']=soot(); b.mats['dock']=decal('DOCK 1',3.4,.8,fill=(200,200,195),wear=.1); b.mats['lock']=decal('CREW LOCK',2.3,.32,fill=(38,44,54),wear=.1)
    def mark(x,t,w,h,k,lift=.02): p,n=surf(x,t); u=V((1,0,0)) if p.y<0 else V((-1,0,0)); u=(u-n*u.dot(n)).normalized(); v=n.cross(u); b.quad(tuple(p+n*lift),tuple(u*w),tuple(v*h),k)
    for s in(-1,1):
        N_=(math.pi if s<0 else 0); up=-1 if s<0 else 1
        mark(57,N_+up*-.0,11.6,4.05,'no',.50); mark(57,math.pi/2+.80 if s<0 else math.pi/2-.80,7,.36,'warn',0) if 0 else None; mark(-11,N_-up*.62,26,2.7,'name',.05) if 0 else mark(1.5,N_-up*-.62,28,2.9,'name',.06) if 0 else mark(.6,N_+(.785 if s<0 else -.785),24.5,2.6,'name',.03); mark(36,N_+up*.38,3.4,.8,'dock',.04); mark(16.8,math.pi/2+(.98 if s<0 else -.98),2.3,.32,'lock',.03)
        p,n=surf(57,math.pi/2+.80 if s<0 else math.pi/2-.80); q=on(0,n,(1,0,0)); [b.box(tuple(p+n*.02+q@V((0,y,0))),(15.2,.10,.05),'red_',q) for y in(-2.95,2.95)]; [b.box(tuple(p+n*.02+q@V((x,0,0))),(.10,6.,.05),'red_',q) for x in(-7.55,7.55)]
    for s in(-1,1): T_=math.pi/2+(.80 if s<0 else -.80); mark(57,T_,19,9.5,'soot',.49 if 0 else .015); [mark(x,math.pi/2+(a if s<0 else -a),8,4.2,'soot',.02) for x,a in((26.,1.02),(70.4,1.02),(28.2,2.2))]; [mark(x,math.pi/2+(a if s<0 else -a),7,7,'soot',.02) for x,a in((46,.785),(46,2.356))]
    b.both=False
    def loc(x,t_): p,n=surf(x,t_); return p,n,on(0,n,(1,0,0))
    def grip(x,t_,along=True,L=.55): p,n,q=loc(x,t_); d=q@(V((1,0,0)) if along else V((0,1,0))); [b.tube(tuple(p+d*s*L/2),tuple(p+d*s*L/2+n*.20),.028,.028,'yellow',7) for s in(-1,1)]; b.tube(tuple(p-d*L/2+n*.20),tuple(p+d*L/2+n*.20),.032,.032,'yellow',7)
    def stars_(x,t_): # a pair of star cameras under dark hoods
        p,n,q=loc(x,t_); b.box(tuple(p+n*.25),(1.3,1.0,.5),'foil',q,cut=.1)
        for s in(-1,1): d=(n+q@V((.25,s*.55,0))).normalized(); c_=p+n*.45+q@V((0,s*.28,0)); b.lathe(tuple(c_),tuple(d),[(0,.16),(.25,.18),(.75,.30),(.75,.27),(.2,.12),(.2,0)],'black',24)
    def eye(x,t_,r=.55): # a ball that turns: camera, infrared, laser for distance
        p,n,q=loc(x,t_); b.lathe(tuple(p),tuple(n),[(0,r*1.15),(.25,r*1.15),(.32,r*.95),(.32,0)],'slate',32); c_=p+n*(.25+r*.8); b.lathe(tuple(c_),tuple(n),[(r*math.sin(a),r*math.cos(a)) for a in np.linspace(-1.5,1.57,16)],'smooth',32); d=(n*.55+q@V((.8,.15,0))).normalized(); [b.lathe(tuple(c_+d*r*.80+q@V((0,o_*r,0))),tuple(d),[(0,k_*r),(.22*r+.05,k_*r),(.22*r+.05,k_*r*.8),(.1,0)],m_,20) for o_,k_,m_ in((-.28,.34,'black'),(.36,.20,'glass'))]
    def array(x,t_,L,W): # flat antenna, tile by tile
        p,n,q=loc(x,t_); b.box(tuple(p+n*.10),(L+.3,W+.3,.22),'slate',q,cut=.12); k,m_=round(L/.62),round(W/.62); [b.box(tuple(p+n*.23+q@V(((i-(k-1)/2)*.62,(j-(m_-1)/2)*.62,0))),(.55,.55,.06),'black',q) for i in range(k) for j in range(m_)]
    def decoy(x,t_): # tubes that throw out hot chaff
        p,n,q=loc(x,t_); d=(n+q@V((-.5,0,0))).normalized(); b.hull([tuple(p+q@V((x_,y_,z_))) for x_,z_ in((-1.3,0),(1.3,0),(-.9,.95),(1.0,.35)) for y_ in(-.85,.85)],'slate'); [b.lathe(tuple(p+q@V((-.62+i*.52,(j-1.5)*.38,.86-i*.155))),tuple(d),[(0,.155),(.12,.155),(.12,.12),(-.1,0)],('metal','red_')[(i*3+j)%5==0],16) for i in range(4) for j in range(4)]
    def laser(x,t_): # talks over great distances by light
        p,n,q=loc(x,t_); b.tube(tuple(p),tuple(p+n*.8),.16,.16,'smooth',14); b.box(tuple(p+n*1.05),(.7,.9,.35),'foil',q,cut=.1); d=(n*.6+q@V((-.9,0,0))).normalized(); b.lathe(tuple(p+n*1.35-d*.4),tuple(d),[(0,.0),(0,.40),(.95,.42),(.95,.37),(.3,.3),(.3,0)],'smooth',32)
    def lampcam(x,t_,dx=0.,dv=0.): # light and camera on one arm
        p,n,q=loc(x,t_); e_=p+n*.9; b.tube(tuple(p),tuple(e_),.05,.05,'metal',8); f=(q@V((dx,dv,-.45))).normalized(); q2=on(0,f,tuple(q@V((1,0,.01)))); b.box(tuple(e_),(.55,.30,.28),'slate',q2,cut=.04); b.box(tuple(e_+f*.155+q2@V((.13,0,0))),(.20,.20,.02),'lamp',q2); b.lathe(tuple(e_+f*.13+q2@V((-.13,0,0))),tuple(f),[(0,.09),(.10,.10),(.10,.07),(.04,0)],'black',14)
    def grapple(x,t_): p,n,q=loc(x,t_); b.lathe(tuple(p),tuple(n),[(0,.42),(.05,.42),(.05,0)],'slate',28); b.tube(tuple(p),tuple(p+n*.42),.035,.035,'metal',8); b.lathe(tuple(p+n*.42),tuple(n),[(0,.06),(.05,.06),(.05,0)],'metal',10); [b.hull([tuple(p+q@V((.40*math.cos(a+d),.40*math.sin(a+d),z_))) for d in(-.12,.12) for z_ in(0,.16)]+[tuple(p+q@V((.20*math.cos(a),.20*math.sin(a),0)))],'metal') for a in(.5,2.6,4.7)]
    def blade(x,t_,h_=.7): p,n,q=loc(x,t_); b.hull([tuple(p+q@V((x_,y_,z_))) for x_,y_,z_ in((-.35,-.05,0),(.35,-.05,0),(-.35,.05,0),(.35,.05,0),(-.45,-.02,h_),(-.1,-.02,h_),(-.45,.02,h_),(-.1,.02,h_))],'smooth')
    def dump(x,t_): p,n,q=loc(x,t_); b.lathe(tuple(p),tuple(n),[(0,.34),(.06,.34),(.08,.16),(.34,.20),(.34,.15),(.1,.1),(.1,0)],'metal',20); mark(x-1.6,t_,5.,1.5,'soot',.012)
    def step_(x,t_): p,n,q=loc(x,t_); b.box(tuple(p+n*.12),(.62,.42,.05),'yellow',q); b.tube(tuple(p),tuple(p+n*.1),.05,.05,'metal',8); b.tube(tuple(p+n*.22+q@V((-.25,.08,0))),tuple(p+n*.22+q@V((.25,.08,0))),.03,.03,'yellow',7)
    U=math.pi/2
    for s in(1,-1): # mirrored left and right; a counts from straight up
        for x in(-24.7,-18.2,-11.4,14.,20.4,27.4,44.2,50.6,65.2,70.2): [grip(x,U+s*a,False) for a in(.50,.58,.98,1.06,1.30,1.84,2.02,2.14)] # by every frame, to work your way round
        for x in np.arange(-10,12,2.2): grip(x,U+s*1.13); grip(x,U+s*2.02)
        for x,a in((-7.,1.13),(15.,1.13),(60.,1.13),(-5.,1.13)): step_(x,U+s*a)
        stars_(-27.0,U+s*.35); stars_(75.5,U+s*.16); eye(30.6,U+s*.55); eye(-20.5,U+s*1.95,.5); eye(74.2,U+s*1.98,.6); eye(-91.,U+s*1.05,.5)
        array(67.6,U+s*1.57,4.3,5.0); array(-7.6,U+s*2.36,6.2,5.0); decoy(28.,U+s*.62); decoy(48.2,U+s*1.36); decoy(-27.2,U+s*2.3); laser(23.,U+s*.30); laser(-90.5,U+s*.5)
        lampcam(-3.8,U+s*1.15,1.,-.6*s); lampcam(13.9,U+s*1.15,-1.,-.6*s); lampcam(31.2,U+s*1.3,1.,0); lampcam(41.,U+s*1.3,-1.,0); lampcam(49.,U+s*.55,1.,s*.4); lampcam(65.,U+s*.55,-1.,s*.4)
        grapple(8.5,U+s*.72); grapple(-14.,U+s*.50); grapple(68.8,U+s*.5); dump(-22.,U+s*1.72); dump(17.5,U+s*2.1); dump(-90.,U+s*1.9)
        for x,a in((83.5,.1),(88.5,.72),(100.,.16),(104.5,.80)): blade(x,U+s*a,.6)
        for x in(88.2,105.): p,n,q=loc(x,U+s*1.57); b.box(tuple(p+n*.05),(2.4,1.0,.14),'black',q,cut=.2); b.box(tuple(p+n*.12),(1.9,.5,.06),'glass',q) # slits for eyes in the bow
        p,n,q=loc(20.,U+s*.16); b.tube(tuple(p),tuple(p+n*7.5+V((-1.5,s*1.2,0))),.07,.025,'metal',8); p,n,q=loc(-27.8,U+s*.75); b.tube(tuple(p),tuple(p+n*9+V((-3,0,0))),.08,.03,'metal',8); b.box(tuple(p+n*9+V((-3,0,0))),(.4,.25,.25),'foil') # boom with the field meter, far from the iron
    for x in np.arange(-2,6,2.6): blade(x,U,.8)
    for k in range(8): # round the collar: what has to be near the lock
        th=math.pi/8+k*math.pi/4; d=V((0,math.cos(th),math.sin(th))); q=on(0,d,(1,0,0)); b.box(tuple(V((34.2 if k%2 else 37.4,0,0))+d*10.2),(1.5,1.1,.7),('foil','slate')[k%2],q,cut=.1); b.lathe(tuple(V((37.2 if k%2 else 34.,0,0))+d*9.9),tuple(d),[(0,.5),(.35,.56),(.7,.42),(.9,.0)],'copv',24)
    O['hull']=o=b.done('ws_hull',.035,2,.6); O['cells']=CELL
    def part(n,fn,at_,q=None,bevel=.05,scale=1.): c=Build(); fn(c); x=c.done(n,bevel,2,.6); x.parent=o; x.location=at_; x.rotation_mode='QUATERNION'; x.rotation_quaternion=q or Quaternion(); O[n]=x; x.scale=(scale,)*3; return x
    def big(c): # main turret: low, smooth, two railguns
        c.lathe((0,0,-1.6),(0,0,1),[(0,4.9),(1.7,4.9),(1.95,4.6),(1.95,0)],'slate',64); c.hull([(5.4,1.9,.4),(5.4,-1.9,.4),(4.9,1.7,2.2),(4.9,-1.7,2.2),(1.,4.3,.4),(1.,-4.3,.4),(.2,3.3,3.5),(.2,-3.3,3.5),(-5.2,3.3,.4),(-5.2,-3.3,.4),(-4.6,2.5,3.2),(-4.6,-2.5,3.2)],'plate2')
        for y in(-1.05,1.05):
            c.hull([(4.6,y-.62,.9),(4.6,y+.62,.9),(4.6,y-.62,2.1),(4.6,y+.62,2.1),(6.9,y-.45,1.05),(6.9,y+.45,1.05),(6.9,y-.45,1.95),(6.9,y+.45,1.95)],'slate'); [c.box((11.6,y+d,1.5),(9.8,.16,.62),'gun') for d in(-.24,.24)]; [c.box((7.6+1.6*i,y,1.5),(.38,.86,.86),'slate',cut=.0) for i in range(6)]
        c.box((-1.2,0,3.55),(1.6,1.3,.5),'slate',cut=.15); c.box((-.38,0,3.58),(.06,.9,.3),'glass')
    def foot(c): c.lathe((0,0,-.9),(0,0,1),[(0,1.55),(1.0,1.55),(1.16,1.40),(1.16,1.16),(.9,1.1),(.9,0)],'slate',48); [c.box((1.34*math.cos(a),1.34*math.sin(a),.3),(.24,.24,.10),'metal',Quaternion((0,0,1),a)) for a in np.linspace(0,2*math.pi,13)[:-1]]
    def pdc(c): # origin is the pivot, barrels along +x
        c.lathe((0,-.0,0),(0,0,1),[(1.08*math.sin(a),1.08*math.cos(a)) for a in np.linspace(-math.pi/2,math.pi/2,26)],'plate',48); [c.lathe((0,s*1.02,0),(0,s,0),[(0,.42),(.14,.42),(.18,.34),(.18,0)],'slate',28) for s in(-1,1)]; c.box((.75,0,0),(1.1,.78,.78),'slate',cut=.14); c.tube((1.2,0,0),(2.2,0,0),.36,.34,'slate',28); [c.tube((2.1,.19*math.cos(k*math.pi/3),.19*math.sin(k*math.pi/3)),(4.9,.19*math.cos(k*math.pi/3),.19*math.sin(k*math.pi/3)),.066,.066,'gun',10) for k in range(6)]; [c.lathe((x,0,0),(1,0,0),[(0,.29),(.12,.29)],'gun',28,False) for x in(3.2,4.2,4.6)]; c.box((.45,.0,.98),(.7,.55,.34),'slate',cut=.1); c.box((.81,0,.99),(.04,.38,.20),'glass'); c.tube((-.4,.62,.6),(.9,.50,.55),.12,.12,'metal',10)
    Z=lambda a:Quaternion((0,0,1),math.radians(a)); dn=Quaternion((1,0,0),math.pi)
    for i,(x,u) in enumerate(((8,1),(50,1),(4,-1),(60,-1))): p,n=surf(x,math.pi/2*u); part(f'gun{i}',big,tuple(p+n*.25),Z(aim[i]) if u>0 else dn@Z(-aim[i]),scale=1.32)
    for i,(x,a) in enumerate(((-15.6,1.0),(23.,1.02),(67.6,1.02),(-22.,2.2),(25.5,2.2),(70,2.2),(-90.5,1.57))):
        for s in(-1,1): p,n=surf(x,math.pi/2+(a if s<0 else -a)); face_=round((math.pi/2+(a if s<0 else -a))/(math.pi/4))%8; assert not any(f==face_ and xa-1.4<x<xe+1.4 for f,xa,xe in XB+XW+hang),(i,x); (part(f'foot{i}{"+" if s>0 else "-"}',foot,tuple(p+n*.2),on(0,n,(1,0,0)),scale=1.18),part(f'pdc{i}{"+" if s>0 else "-"}',pdc,tuple(p+n*.95),on(0,n,(1,0,0))@Quaternion((0,1,0),-.22),scale=1.18))
    def rad(c): # thin black plates on a swept frame; hot liquid comes in at the root and is cool at the rim
        c.mats['hp']=hotplate(); SW=.34; H0,H1=3.,37.; L0,L1=22.,12.5; X=lambda u,h:(lerp(L0,L1,(h-H0)/(H1-H0)))*(2*u-1)-SW*(h-H0)
        for i in range(4):
            h0,h1=lerp(H0,H1,i/4)+.09,lerp(H0,H1,(i+1)/4)-.09
            for j in range(5): c.hull([(X((j+e)/5,h)+(.09 if e==0 else -.09),y,h) for e in(0,1) for h in(h0,h1) for y in(-.07,.07)],'hp')
            c.hull([(X(u,h0-.09)+0,y,h0-.09+d) for u in(0,1) for y in(-.12,.12) for d in(-.09,.09)],'smooth')
        for j in range(6): c.hull([(X(j/5,h)+d,y*(1 if h<20 else .5),h) for h in(H0-.6,H1) for d in(-.13,.13) for y in(-.26,.26)],'smooth')
        c.hull([(X(u,H1)+0,y,H1+d) for u in(0,1) for y in(-.14,.14) for d in(-.12,.16)],'slate'); c.tube((X(0,H0),0,H0-.4),(X(1,H0),0,H0-.4),.42,.42,'smooth',18); [c.box((X(u,H1),0,H1+.3),(.5,.3,.3),'red') for u in(0.02,)]
    for k in range(4): th=math.pi/4+k*math.pi/2; part(f'rad{k}',rad,(-55.5,0,0),Quaternion((1,0,0),th-math.pi/2),.02)
    for s in(-1,1): l=bpy.data.lights.new('hg','AREA'); l.energy=900; l.size=9; l.color=(1,.94,.84); q=link(bpy.data.objects.new('hg',l)); q.parent=o; q.location=(5,s*9,4.7)
    for s in(-1,1):
        for a,t_,e in(((36,s*15.5,0),(36,s*9,0),500),((-10,s*15.5,15.5),(-16,s*3,21),2600),((30.,s*17,11.5),(8,s*11.5,9.2),2600)): x=spot(a,t_,e*1.6,size=60,col=(1,.93,.82)); x.parent=o
    return O
for i in(): EMIT[f'hot{i}']=((1,.10+.03*(5-i),.015+.01*(5-i)),(2.6,1.5,.75,.30,.10,.03)[i],.12)
