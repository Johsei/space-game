"""A small gunboat that can do both: long ways through space and the air of a planet. 34 m, a crew of five. x forward, z up, y to the left."""
from steel import *
R_=random.Random(7)
def S(x,pts): return [(x,y,z) for y,z in pts]
def sec(x,top,sh,low,bel,zt,zs,zl,zb):
    """Eight corners: roof, shoulder, waist, belly (half widths and heights)."""
    return S(x,[(bel,zb),(low,zl),(sh,zs),(top,zt),(-top,zt),(-sh,zs),(-low,zl),(-bel,zb)])
def belly(n,c): return 'tile' if n.z<-.35 else None
HULL=[(-12.6,1.9,2.9,2.7,2.0,2.35,1.0,-.7,-1.35),(-10.5,2.3,3.4,3.1,2.3,2.75,1.15,-.9,-1.7),(-2.,2.4,3.5,3.2,2.4,2.8,1.2,-.95,-1.8),(3.2,2.1,3.1,2.9,2.1,2.35,.95,-.9,-1.7),(8.6,1.35,2.25,2.1,1.5,1.35,.45,-.75,-1.4),(12.2,1.02,1.72,1.66,1.2,.62,.08,-.72,-1.2),(14.1,.66,1.12,1.08,.78,.14,-.14,-.68,-.98)]
def at(x):
    for a,b in zip(HULL,HULL[1:]):
        if a[0]<=x<=b[0]: t=(x-a[0])/(b[0]-a[0]); return [lerp(p,q,t) for p,q in zip(a[1:],b[1:])]
def side(x,t,k=1):
    """Point and normal on the flank: t 0 waist .. 1 shoulder, 1..2 up to the roof."""
    top,sh,low,bel,zt,zs,zl,zb=at(x); d=.01; f=lambda x_:(lambda a:V((x_,lerp(a[2],a[1],t),lerp(a[6],a[5],t))) if t<=1 else V((x_,lerp(a[1],a[0],t-1),lerp(a[5],a[4],t-1))))(at(x_)); p=f(x); u=(f(x+d)-p); w=(V((x,sh,zs))-V((x,low,zl))) if t<=1 else (V((x,top,zt))-V((x,sh,zs))); n=u.cross(w).normalized(); n=n if n.y>0 or (t>1 and n.z>0) else -n; return p,n
def plate(b,x,t,L,H,D,m,k=1,lift=0.,cut=0.):
    p,n=side(x,t); q=on(p,n,(1,0,0)); b.box(tuple(p+n*(D/2+lift-.03)),(L,H,D),m,q,cut=cut)
def nozzle(b,a,ax,r,L,petals=True):
    """A drive: throat with glowing coils, a deep bell, plates around it."""
    a=V(a); ax=V(ax).normalized(); k=r
    b.lathe(a,ax,[(0,k*.34),(L*.10,k*.36),(L*.3,k*.58),(L*.62,k*.85),(L,k*.98),(L,k*1.03),(L*.97,k*1.05),(L*.6,k*.93),(L*.28,k*.68),(0,k*.5)],'burnt',44)
    for i in range(5): t=.16+.16*i; rr=k*(.43+.56*t**.8); b.lathe(a+ax*(L*t),ax,[(0,rr*1.04),(0,rr*1.13),(L*.05,rr*1.15),(L*.05,rr*1.06)],'metal',44,False)
    b.lathe(a+ax*L*.02,ax,[(0,0),(.0,k*.30),(L*.05,k*.30)],'glow',28); [b.lathe(a+ax*(L*(.16+.14*i)),ax,[(0,k*(.46+.13*i)-.06),(.05,k*(.46+.13*i)-.09),(.1,k*(.48+.13*i)-.06)],'heat',44) for i in range(3)]
    if petals:
        q=ax.to_track_quat('Z','Y')
        for i in range(12):
            th=2*math.pi*(i+.5)/12; d=q@V((math.cos(th),math.sin(th),0)); w=2*math.pi*r*1.16/12*.9; m=a+ax*(L*.30)+d*(r*1.17); b.box(tuple(m),(.16,w,L*1.0),'boat2' if i%3 else 'metal',Matrix((d,ax.cross(d),ax)).transposed().to_quaternion(),taper=.93)
def gunboat(gear=0.,ramp=0.,fold=0.,tilt=0.,radiators=1.,turret=(20,6),lit=True):
    """fold: how far the turrets are drawn in for the air; tilt: pods from 0 (back) to 90 (down)."""
    O={}; b=Build(); b.both=False
    # body
    b.loft([sec(*h) for h in HULL],'boat',lambda n,c:'tile' if n.z<-.35 else ('boat2' if n.z>.8 and c.x<2 else None))
    b.both=True
    # armour on the flanks: big slabs with gaps, every one its own piece
    for x0,x1,t0,t1,m in((-10.2,-7.2,.12,.92,'boat'),(-7.0,-3.6,.12,.92,'boat2'),(3.4,6.4,.10,.92,'boat'),(6.6,8.5,.10,.92,'boat2'),(-10.2,-6.6,1.10,1.88,'boat2'),(-6.4,-2.2,1.10,1.88,'boat'),(-1.9,2.0,1.10,1.88,'boat2'),(2.3,4.6,1.12,1.86,'boat')):
        P=[];
        for d,g in((-.06,0),(.13,.0),(.20,.10)):
            for x,t in((x0+g,t0),(x1-g,t0),(x1-g,t1),(x0+g,t1)): gg=(t1-t0)*g*.35; p,n=side(x,t+(gg if t==t0 else -gg)); P.append(tuple(p+n*d))
        b.hull(P,m)
    # leading edge and chin in tiles, sharp cheeks
    b.hull([(14.35,0,.22),(14.35,0,-1.0),(14.3,.74,.20),(14.3,.78,-.92),(14.2,1.22,-.10),(14.2,1.16,-.70),(12.9,0,.66),(12.9,1.0,.63),(12.9,1.66,.06),(12.9,1.56,-.76),(12.9,1.08,-1.2),(12.9,0,-1.2)],'tile')
    b.hull([(12.95,1.60,.02),(12.95,1.60,-.60),(9.2,2.33,.32),(9.2,2.28,-.66),(9.4,1.95,-.95),(12.6,1.3,-.98)],'tile')
    for x0,x1,t0,t1,m in((9.9,12.1,1.10,1.90,'boat2'),(11.2,12.2,.14,.90,'boat2')):
        P=[]
        for d,g in((-.05,0),(.10,0),(.15,.08)):
            for x,t in((x0+g,t0),(x1-g,t0),(x1-g,t1),(x0+g,t1)): p,n=side(x,t+((t1-t0)*g*.4 if t==t0 else -(t1-t0)*g*.4)); P.append(tuple(p+n*d))
        b.hull(P,m)
    plate(b,10.6,1.45,.9,.34,.10,'slate',lift=.13,cut=.06); plate(b,11.6,1.5,.34,.34,.10,'boatl',lift=.13,cut=.06)
    # intakes on the shoulders: wedges that swallow air, closed in space
    b.hull([(4.6,3.0,1.9),(4.6,4.2,1.55),(3.6,4.5,.1),(3.6,3.0,-.55),(-9.,3.,2.15),(-9.,4.55,1.7),(-9.,4.9,.0),(-9.,3.,-.8),(-2,3.,2.2),(-2,4.7,1.75),(-2,5.0,.0),(-2,3.,-.8)],'boat',lambda n,c:'slate' if n.x>.6 else ('tile' if n.z<-.5 else ('boat2' if n.z>.6 else None)))
    b.hull([(5.15,2.95,2.02),(5.15,4.28,1.66),(4.3,2.95,2.2),(4.3,4.4,1.82),(4.4,4.35,1.58),(4.4,2.95,1.86)],'boat2'); b.hull([(4.95,4.2,1.66),(4.95,4.34,1.62),(3.4,4.5,.0),(3.4,4.66,-.02),(3.9,4.36,1.7),(3.0,4.5,-.1),(3.9,4.5,1.66),(3.,4.66,-.1)],'tile')
    for i in range(6): z=1.45-i*.33; b.box((4.12-i*.17,3.66+i*.035,z),(.7,1.22-(.05*i),.05),'metal',Quaternion((0,1,0),.5))
    for i in range(9): b.box((-3.2-i*.52,4.74-i*.012,1.0),(.34,.16,.95),'slate',Quaternion((0,0,1),.45)) # louvres
    b.hull([(-9.,3.2,2.0),(-9.,4.5,1.6),(-9.,4.8,.1),(-9.,3.2,-.6),(-12.4,3.0,1.5),(-12.4,3.7,1.3),(-12.4,3.9,.1),(-12.4,3.0,-.3)],'boat2',lambda n,c:'slate' if n.x<-.8 else ('tile' if n.z<-.5 else None))
    # wings: thick, short, drooping, with a cranked tip
    W=lambda y,x0,x1,z,h:[(x0,y,z),(x0-(x0-x1)*.28,y,z+h),(x0-(x0-x1)*.74,y,z+h*.85),(x1,y,z+.02),(x0-(x0-x1)*.74,y,z-h*.6),(x0-(x0-x1)*.28,y,z-h*.75)]
    b.loft([W(4.4,.9,-8.4,.55,.40),W(7.0,-1.9,-8.0,.28,.27),W(8.3,-3.3,-7.8,.14,.20)],'boat',lambda n,c:'tile' if n.z<-.3 else None)
    b.hull([(1.25,4.4,.60),(1.0,4.4,.92),(1.0,4.4,.24),(-1.65,7.0,.30),(-1.9,7.0,.48),(-1.9,7.0,.12),(-3.05,8.35,.15),(-3.3,8.35,.29),(-3.3,8.35,.02)],'tile')
    for y0,y1 in((4.75,6.3),(6.4,7.9)): f=lambda y:lerp(.58,.16,(y-4.4)/3.9); b.hull([(x,y,f(y)+dz) for y in(y0,y1) for x,dz in((-7.9,.10),(-7.9,-.10),(-9.0,.03),(-9.0,-.03))],'boat2') # flaps
    b.box((-4.5,5.6,.90),(3.2,1.2,.07),'boat2',cut=.25); b.box((-4.9,5.6,.95),(1.0,.9,.07),'boatl',cut=.12)
    # twin fins, leaning out
    F=lambda z,y,x0,x1,w:[(x0,y,z),(x0-(x0-x1)*.3,y+w,z),(x1,y+w*.3,z),(x1,y-w*.3,z),(x0-(x0-x1)*.3,y-w,z)]
    b.loft([F(2.1,2.75,-6.6,-12.9,.24),F(4.4,3.65,-9.4,-13.6,.16),F(5.9,4.25,-11.3,-14.1,.10)],'boat',lambda n,c:None); b.hull([(-6.2,2.75,2.1),(-6.9,2.95,2.1),(-6.9,2.55,2.1),(-9.1,3.65,4.4),(-9.5,3.78,4.4),(-9.5,3.52,4.4),(-11.,4.25,5.95),(-11.5,4.34,5.95),(-11.5,4.16,5.95)],'tile'); b.box((-12.7,4.28,6.02),(2.7,.24,.16),'boat2'); b.box((-14.1,4.28,6.02),(.18,.18,.18),'red')
    b.loft([F(5.0,3.895,-10.28,-13.82,.155),F(5.55,4.10,-10.92,-13.98,.135)],'accent'); b.hull([(x,y,z) for x in(-8.1,-8.75) for y,z in((3.1,2.17),(4.62,1.72),(4.93,.0),(3.1,2.0))],'accent')
    # engine block
    b.hull([(-10.8,0,2.9),(-10.8,2.3,2.8),(-10.8,3.3,1.3),(-10.8,3.0,-.9),(-10.8,0,-1.6),(-14.2,0,2.55),(-14.2,2.1,2.45),(-14.2,3.0,1.2),(-14.2,2.7,-.8),(-14.2,0,-1.35)],'slate',lambda n,c:'boat2' if abs(n.x)<.5 else 'slate')
    for i in range(5): b.box((-11.2-.6*i,2.95-.07*i,.25),(.26,.5,1.7),'metal')
    b.both=False; nozzle(b,(-14.0,0,.62),(-1,0,0),1.75,3.5); b.both=True; nozzle(b,(-13.9,2.35,.2),(-1,0,0),.72,1.9,False)
    # roof: spine with hatches, vents and pipes
    b.both=False; b.hull([(2.2,.9,2.45),(2.2,-.9,2.45),(1.2,.75,3.15),(1.2,-.75,3.15),(-10.6,1.0,3.3),(-10.6,-1.0,3.3),(-11.6,1.25,2.7),(-11.6,-1.25,2.7),(-10.6,1.45,2.7),(-10.6,-1.45,2.7),(1.,1.35,2.5),(1.,-1.35,2.5)],'boat',lambda n,c:'boat2' if n.z>.8 else None)
    for i in range(7): b.box((-6.0-i*.55,0,3.32),(.30,1.3,.12),'slate',Quaternion((0,1,0),-.35))
    b.box((.2,0,3.2),(1.0,1.0,.10),'boatl',cut=.2); b.tube((.2,0,3.2),(.2,0,3.33),.34,.30,'metal',18); b.both=True
    for z,r,m in((2.90,.07,'metal'),(2.90,.05,'slate')): y=1.62 if m=='metal' else 1.80; b.tube((.6,y,z),(-9.8,y+.05,z+.05),r,r,m,10); [b.box((.2-1.4*i,y-.04,z-.03),(.12,.34,.18),'slate') for i in range(8)]
    for i in range(70): # small boxes, latches and covers, where hands would put them
        x=R_.uniform(-10.3,10.4); t=R_.choice((R_.uniform(.12,.9),R_.uniform(1.12,1.85)))
        if t<1 and(-9.5<x<9.3): continue
        if t>1 and(x>4.4 or -1.9<x<1.): continue
        L,H,D=R_.choice(((R_.uniform(.3,.9),R_.uniform(.2,.5),.07),(R_.uniform(.12,.3),R_.uniform(.12,.3),.12),(R_.uniform(.8,1.5),.10,.06))); plate(b,x,t,L,H,D,R_.choice(('boat2','slate','boatl','boat2','metal')),lift=.20 if t>1 else .2,cut=.03)
    for x,t in((7.3,1.35),(-9.6,1.5),(12.2,.6)): # thrusters: four small nozzles in a block
        p,n=side(x,t); q=on(p,n,(1,0,0)); b.box(tuple(p+n*.20),(.85,.62,.26),'slate',q,cut=.1); [b.lathe(tuple(p+n*.30+q@V((dx,dy,0))),n,[(0,.05),(.16,.13),(.16,.15),(0,.09)],'metal',16) for dx in(-.22,.22) for dy in(-.15,.15)]
    # cockpit: an armoured box with narrow panes
    b.both=False; g0=[(9.6,.72,1.05),(9.6,-.72,1.05),(6.9,1.25,2.35),(6.9,-1.25,2.35),(3.0,1.55,2.75),(3.0,-1.55,2.75),(8.9,1.35,.80),(8.9,-1.35,.80),(6.9,1.95,1.25),(6.9,-1.95,1.25),(2.8,2.2,1.5),(2.8,-2.2,1.5)]
    b.hull(g0,'boat2')
    def pane(P,c=.12,out=.05,frame=.10):
        P=[V(p) for p in P]; n=(P[1]-P[0]).cross(P[2]-P[0]).normalized(); m=sum(P,V((0,0,0)))/len(P); n=n if n.dot(m-V((5,0,.6)))>0 else -n; Q=[p+(m-p).normalized()*c for p in P]; In=[p+(m-p).normalized()*(c+frame) for p in P]
        b.hull([tuple(p+n*d) for p in Q for d in(-.05,out)],'slate'); b.hull([tuple(p+n*d) for p in In for d in(-.04,out+.012)],'glass')
    a,a_,c_,c__=V(g0[0]),V(g0[1]),V(g0[2]),V(g0[3]); mid=lambda p,q,t:p+(q-p)*t
    for k in(-1,1): # front panes, halves
        T=mid(c_,c__,.5); B=mid(a,a_,.5); P=(a,c_) if k>0 else (a_,c__); pane([mid(B,T,.28),mid(P[0],P[1],.28),mid(P[0],P[1],.94),mid(B,T,.94)])
        s_=1 if k>0 else -1; E=V((8.9,1.35*s_,.80)); G=V((6.9,1.95*s_,1.25)); H_=V((3.,1.55*s_,2.75)); I=V((2.8,2.2*s_,1.5)); pane([mid(P[0],P[1],.34),mid(E,G,.55),mid(G,P[1],.12),mid(P[0],P[1],.96)]); pane([mid(G,P[1],.30),mid(mid(G,I,.42),mid(P[1],H_,.42),.30),mid(mid(G,I,.42),mid(P[1],H_,.42),.90),mid(G,P[1],.92)])
    b.box((5.0,0,2.62),(2.6,1.3,.14),'boatl',Quaternion((0,1,0),.10),cut=.3); b.hull([(9.75,.8,1.0),(9.75,-.8,1.0),(9.2,.95,1.36),(9.2,-.95,1.36),(9.0,1.3,.86),(9.,-1.3,.86)],'tile')
    # masts and sensors
    b.tube((3.1,.55,2.8),(2.9,.55,4.5),.05,.02,'slate',8); b.tube((2.6,-.7,2.8),(2.3,-.7,3.9),.05,.02,'slate',8); b.box((2.5,-.7,3.45),(.1,.7,.1),'slate'); b.tube((3.4,-.2,2.8),(3.4,-.2,3.08),.34,.30,'slate',20); b.lathe((3.4,-.2,3.08),(0,0,1),[(0,.30),(.16,.26),(.26,.13),(.29,0)],'glass',24)
    b.hull([(13.3,.95,-.95),(13.3,.35,-.95),(11.4,1.0,-1.1),(11.4,.3,-1.1),(13.1,.85,-1.5),(13.1,.42,-1.5),(11.6,.9,-1.6),(11.6,.35,-1.6)],'slate'); b.box((13.25,.64,-1.24),(.1,.34,.26),'glass',Quaternion((0,1,0),.35)) # eye below the nose
    # gun in the nose, off the middle, in its own trough
    b.hull([(14.55,-.16,-.30),(14.55,-.62,-.30),(14.55,-.16,-.74),(14.55,-.62,-.74),(12.,-.1,-.2),(12.,-.7,-.2),(12.,-.1,-.8),(12.,-.7,-.8)],'slate'); b.tube((14.4,-.39,-.52),(16.5,-.39,-.52),.13,.115,'gun',18); b.tube((16.3,-.39,-.52),(16.95,-.39,-.52),.175,.175,'gun',18); [b.tube((14.6+.3*i,-.39,-.52),(14.7+.3*i,-.39,-.52),.17,.17,'slate',18) for i in range(4)]; b.tube((14.3,.5,-.2),(15.3,.5,-.2),.035,.015,'metal',8)
    # missile boxes and tanks under the wings
    b.both=True
    for y in(5.35,):
        b.box((-3.4,y,-.02),(3.4,.34,.55),'boat2'); b.box((-3.1,y,-.72),(4.6,1.35,1.0),'boat',cut=.35); b.box((-.78,y,-.72),(.10,1.22,.88),'slate',cut=.1); [b.tube((-.74,y+dy,-.72+dz),(-.66,y+dy,-.72+dz),.18,.18,'accent',18) for dy in(-.38,0,.38) for dz in(-.21,.21)]; [b.box((-2.1-1.1*i,y,-.72),(.12,1.42,1.06),'slate',cut=.36) for i in range(3)]
    b.tube((-.6,7.0,-.42),(-1.7,7.0,-.42),.05,.30,'boatl',20); b.tube((-1.7,7.,-.42),(-5.3,7.,-.42),.30,.30,'boatl',20); b.tube((-5.3,7.,-.42),(-6.3,7.,-.42),.30,.10,'boatl',20); b.box((-3.5,7.,-.08),(1.9,.16,.5),'boat2')
    for x,z in((-2,2.35),(-7.6,2.35)): b.box((x,4.3,z-.42),(.5,.12,.05),'strip')
    for x,y,z in((3.0,3.9,2.06),(9.6,1.55,.40)): b.box((x,y,z),(.16,.16,.06),'lamp') if lit else None
    b.box((-8.35,4.5,1.98),(.30,.05,.3),'strip')
    b.both=False
    # marks
    b.mats['num']=decal('07',2.4,1.5); b.mats['name']=decal('SHRIKE',3.2,.45); b.mats['warn']=decal('warn',3.,.22,(210,150,20),draw=lambda d,W,H:[d.polygon([(x,H),(x+H,0),(x+H*1.9,0),(x+H*.9,H)],fill=255) for x in range(-H,W,int(H*1.9))],wear=.55); b.mats['num2']=decal('07 ',1.5,.95); b.mats['fin']=decal('07  ',1.5,1.0)
    for s_ in(-1,1):
        p0,p1=(-6.6,-3.9); b.quad((-5.4,s_*4.985,.86),(s_*-2.3,0,0),(0,-.24*s_*1,1.35),'num') if False else None
        p,n=side(7.55,.5); u=V((-s_,0,0)); 
        for x,t,w,h,k in((7.55,.52,1.5,.62,'num2'),(4.95,.66,2.4,.34,'name')):
            p,n=side(x,t); p=V((p.x,p.y*s_,p.z)); n=V((n.x,n.y*s_,n.z)); u=V((-s_,0,0)); u=(u-n*u.dot(n)).normalized(); w_=n.cross(u); b.quad(tuple(p+n*.215),tuple(u*w),tuple(w_*h),k)
        b.quad((-5.9,s_*4.0,2.145-.10),(-2.6*s_,0,0),(0,-1.25*s_,.43),'num') if False else None
        b.quad((-5.3,s_*3.55,2.27-.20),(0,-1.1*s_ ,.33),(-2.2,0,0),'num') if False else None
    for s_ in(-1,1): n=V((0,.93*s_,-.36)).normalized(); u=V((-s_,0,0)); w_=n.cross(u); b.quad(tuple(V((-11.0,s_*(3.2+.33),3.7-.0))+n*.26),tuple(u*1.5),tuple(w_*1.0),'fin')
    b.quad((-3.0,0,3.335),(0,-1.5,0),(2.2,0,-.0),'num'); [b.quad((-4.7,y*5.6,.985),(0,-.9*1,0),(.55,0,0),'num2') for y in(-1,1)]; [b.quad((3.15,y*3.62,2.21),(0,-1.3,0),(.20,0,-.02),'warn') for y in(-1,1)]
    O['body']=b.done('gb_body',.022)
    root=O['body']
    def part(name,build,at_,bevel=.018):
        c=Build(); build(c); o=c.done(name,bevel); o.parent=root; o.location=at_; o.rotation_mode='QUATERNION'; O[name]=o; return o
    # turret on the back: two long barrels
    def tur(c):
        c.tube((0,0,-.5),(0,0,.12),1.02,1.0,'slate',28); c.hull([(1.25,.45,.12),(1.25,-.45,.12),(1.1,.42,.62),(1.1,-.42,.62),(.1,.95,.12),(.1,-.95,.12),(-.1,.72,.92),(-.1,-.72,.92),(-1.35,.8,.12),(-1.35,-.8,.12),(-1.25,.55,.78),(-1.25,-.55,.78)],'boat',lambda n,c_:'boat2' if n.z>.8 else None)
        for y in(-.27,.27): c.box((1.2,y,.42),(.7,.34,.34),'slate',cut=.08); c.tube((1.4,y,.42),(2.5,y,.42),.115,.10,'gun',16); c.tube((2.5,y,.42),(4.4,y,.42),.075,.065,'gun',16); c.tube((4.3,y,.42),(4.72,y,.42),.115,.115,'gun',16); [c.tube((1.7+.25*i,y,.42),(1.78+.25*i,y,.42),.15,.15,'slate',16) for i in range(4)]
        c.box((-.3,.0,.98),(.5,.4,.16),'slate'); c.box((.0,0,1.0),(.06,.26,.1),'glass'); c.box((-.9,.66,.45),(.5,.2,.35),'boatl')
    t=part('turret',tur,(-1.9,0,3.2-.62*fold)); t.rotation_quaternion=Quaternion((0,0,1),math.radians(turret[0]))
    def pdc(c): # close defence: a ball with a bundle of barrels
        c.tube((0,0,-.25),(0,0,.1),.44,.42,'slate',24); c.lathe((0,0,.1),(0,0,1),[(0,.42),(.18,.40),(.34,.28),(.42,.1),(.43,0)],'boatl',28); c.box((.1,.33,.22),(.5,.10,.30),'slate'); c.box((.1,-.33,.22),(.5,.10,.30),'slate'); c.tube((.1,0,.22),(.75,0,.22),.17,.15,'slate',18); [c.tube((.7,.085*math.cos(k*math.pi/3),.22+.085*math.sin(k*math.pi/3)),(1.75,.085*math.cos(k*math.pi/3),.22+.085*math.sin(k*math.pi/3)),.03,.03,'gun',8) for k in range(6)]; c.tube((1.55,0,.22),(1.62,0,.22),.13,.13,'gun',18)
    for n,a,q in(('pdc_l',(2.35,2.62,2.33),on(0,(0,.55,.83),(1,0,0))),('pdc_r',(2.35,-2.62,2.33),on(0,(0,-.55,.83),(1,0,0))),('pdc_b',(8.2,0,-1.45),on(0,(0,0,-1),(1,0,0)))): o=part(n,pdc,a); o.rotation_quaternion=q
    # pods at the wing tips, they swing
    def pod(c):
        c.loft([[(x,y*k,z*k) for y,z in((.34,-.72),(.72,-.34),(.72,.34),(.34,.72),(-.34,.72),(-.72,.34),(-.72,-.34),(-.34,-.72))] for x,k in((2.6,.52),(2.1,.80),(1.0,1.),(-1.3,1.02),(-2.3,.82))],'boat',lambda n,c_:'slate' if n.x>.9 else None); c.box((2.55,0,0),(.12,.62,.62),'slate',cut=.1); [c.box((2.64,0,z),(.06,.62,.05),'metal') for z in(-.22,-.07,.08,.23)]
        for a in range(8): th=math.pi/4*(a)+math.pi/8*0; d=V((0,math.cos(th),math.sin(th))); c.box(tuple(d*.76+V((-.2,0,0))),(1.9,.36,.05),'boat2' if a%2 else 'boatl',on(0,d,(1,0,0)),cut=.06)
        nozzle(c,(-2.1,0,0),(-1,0,0),.74,1.35,False); c.tube((0,-1.15,0),(0,1.15,0),.30,.30,'metal',22)
    for n,y in(('pod_l',8.95),('pod_r',-8.95)): o=part(n,pod,(-5.3,y,.10)); o.rotation_quaternion=Quaternion((0,1,0),-math.radians(tilt))
    # radiators: panels that fold out of the back
    if radiators>0:
        for n,s_ in(('rad_l',1),('rad_r',-1)):
            def rad(c,s_=s_):
                for i in range(3): c.box((0,s_*(1.05+2.0*i),0),(4.6,1.9,.05),'slate'); [c.box((-2.0+.5*j,s_*(1.05+2.0*i),.0),(.10,1.8,.09),'heat' if i<2 else 'slate') for j in range(9)]; c.box((2.32,s_*(1.05+2.*i),0),(.1,1.9,.12),'metal'); c.box((-2.32,s_*(1.05+2.*i),0),(.1,1.9,.12),'metal')
                [c.tube((-2.3,s_*(2.05*i+.05),0),(2.3,s_*(2.05*i+.05),0),.07,.07,'metal',10) for i in range(4)]
            o=part(n,rad,(-9.3,s_*1.25,3.2),.008); o.rotation_quaternion=Quaternion((1,0,0),s_*math.radians(52)); o.scale=(1,radiators,1)
    if gear>0:
        def leg(c):
            c.tube((0,0,0),(0,0,-1.2),.16,.16,'boatl',16); c.tube((0,0,-1.1),(0,0,-2.0),.10,.10,'metal',16); c.tube((-.9,0,.0),(-.05,0,-1.15),.07,.07,'slate',10); c.box((0,0,-2.08),(1.5,.72,.16),'slate',cut=.2); c.box((0,0,-2.17),(1.3,.6,.06),'rubber',cut=.18); c.tube((0,-.3,-1.85),(0,.3,-1.85),.13,.13,'metal',14); c.tube((.12,.1,-.2),(.12,.1,-1.7),.025,.025,'slate',8)
        for n,a in(('leg_f',(9.9,0,-1.05)),('leg_l',(-7.,2.7,-1.05)),('leg_r',(-7.,-2.7,-1.05))): o=part(n,leg,(a[0],a[1],a[2]+1.9*(1-gear)))
    if ramp>0:
        def rp(c):
            c.box((-2.1,0,0),(4.2,2.3,.14),'boatl'); [c.box((-.3-.35*i,0,.10),(.07,2.0,.06),'slate') for i in range(11)]; [c.box((-2.1,y,.12),(4.2,.10,.2),'boat2') for y in(-1.12,1.12)]; [c.box((-.5-.9*i,y*1.02,.2),(.25,.05,.05),'lamp') for i in range(4) for y in(-1,1)]
        o=part('ramp',rp,(-1.2,0,-1.72)); o.rotation_quaternion=Quaternion((0,1,0),-math.radians(30*ramp)); c=Build(); c.box((-3.4,0,-1.84),(4.4,2.2,.06),'slate'); c.box((-3.6,0,-1.90),(3.2,.3,.05),'lamp'); o=c.done('well',0); o.parent=root; O['well']=o
    return O
