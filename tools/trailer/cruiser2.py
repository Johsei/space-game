"""The great ship again, built like one: blocks, trenches, sponsons, a hangar, tanks, trusses, a gun along the spine. Near side faces -Y, x along the ship."""
import cheese; from cheese import *
def surf(x,z):
    """How far back the skin lies."""
    a=abs(z); y=0 if a<5.2 else (a-5.2)*.62
    if -62<=x<-31: y-=2.6
    elif -31<=x<-24: y+=3.1
    elif 9<=x<15: y+=3.1
    elif 41<=x<=60: y-=1.8
    return y
def cruiser2(holes):
    R=random.Random(11); b=Boxes(); X0,X1=-62,60
    def plate(x,z,w,h,t,m,out=0.):
        """A plate that lies on the skin, tilted with it."""
        y0,y1=surf(x,z-h/2),surf(x,z+h/2); a=math.atan2(y1-y0,h); b.box((x,(y0+y1)/2-out-t/2+.3,z),(w,t,math.hypot(h,y1-y0)),m,turn=Quaternion((1,0,0),-a))
    rows=((-12,-8.6),(-8.6,-5.2),(-5.2,-1.8),(-1.8,1.8),(1.8,5.2),(5.2,8.6),(8.6,12)); cuts=[-62,-31,-24,9,15,41,60]
    for x0,x1 in zip(cuts,cuts[1:]):
        trench=x1-x0<8
        for z0,z1 in rows:
            x=x0
            while x<x1-.01:
                w=min(R.uniform(3,8.5),x1-x); w=x1-x if x1-x-w<1.4 else w
                if not(15<=x and x1<=41 and -8.7<z0 and z1<1.9 and x+w>19 and x<36): plate(x+w/2,(z0+z1)/2,w-.1,z1-z0-.1,.34,R.choices(('hull','steel') if trench else ('hull','armor','shell','dark'),(5,2) if trench else (8,3,2,1))[0],R.uniform(0,.12))
                x+=w
        for z in np.arange(-11,12,1.5): # inner side of steps
            for xx in(x0,x1): b.box((xx,1.4,z),(.5,5.2,1.52),'hull'); b.box((xx,-1.3+surf(xx,z)*.3,z),(.7,.5,1.52),'armor')
    for x in np.arange(-60,60,4.2): # ribs over the slanting parts
        if -31<x<-24 or 9<x<15: continue
        for s_ in(-1,1): plate(x,s_*9.2,.5,5.2,.9,'armor',.3)
    # a second skin of thick armour with gaps between its slabs
    for x0,x1,z0,z1 in((-60,-47,-4.6,4.4),(-46,-33,-4.6,4.4),(-21,-8,-7.5,-2.6),(-6,7,-7.5,-2.6),(-21,-13,5.6,10.8),(42.5,50,-8,7),(51,58,-8,7)):
        w,h=x1-x0,z1-z0; y=min(surf((x0+x1)/2,z0),surf((x0+x1)/2,z1)); Q=.9; A=[((x0,y-.1,z0),(x1,y-.1,z0),(x1,y-.1,z1),(x0,y-.1,z1)),((x0+Q,y-.95,z0+Q),(x1-Q,y-.95,z0+Q),(x1-Q,y-.95,z1-Q),(x0+Q,y-.95,z1-Q))]
        b.face([A[1][i] for i in(0,1,2,3)],'armor'); [b.face([A[0][i],A[0][(i+1)%4],A[1][(i+1)%4],A[1][i]],'armor') for i in range(4)]
    for i in range(900): # things on the skin
        x=R.uniform(X0+1,X1-1); z=R.uniform(-11.6,11.6)
        if 18<x<37 and -9<z<2.4: continue
        k=R.random(); L,H,D=(R.uniform(2,6),R.uniform(.35,1.4),R.uniform(.12,.4)) if k<.35 else (R.uniform(.3,1.5),R.uniform(.3,1.3),R.uniform(.2,.9)) if k<.9 else (R.uniform(.3,.6),R.uniform(2,4),R.uniform(.3,.6)); plate(x,z,L,min(H,3),D,R.choices(('hull','dark','armor','steel'),(5,4,3,2))[0],.25)
    for x0,x1 in((-31,-24),(9,15)): # pipes, tanks and frames in the trenches
        for k in range(7): x=x0+.9+k*(x1-x0-1.8)/6; r=R.uniform(.16,.42); [b.tube((x,surf(x,z)-r-.15,z),(x,surf(x,z+3)-r-.15,z+3),r,r,('steel','orange','dark')[k%3],10,False) for z in np.arange(-12,11.9,3)]
        for z in(-9.5,-3.4,3.4,9.5): b.box(((x0+x1)/2,surf(x0+1,z)-1.6,z),(x1-x0,.5,.6),'steel'); [b.box((x0+q*(x1-x0),surf(x0+1,z)-1.95,z),(1.1,.25,.3),'lamp') for q in(.25,.75)]
        for z in(-6.4,6.4): b.tube((x0+1.2,surf(x0+1,z)-1,z),(x1-1.2,surf(x0+1,z)-1,z),1.05,1.05,'shell',20)
    for z in(-.3,3.4,-3.6,7.1): # windows
        x=X0+3
        while x<X1-3:
            n=R.randint(2,7)
            if not any(a<=x<=c for a,c in((-32,-22),(8,16),(17,42))) or z>3: [plate(x+j*1.5,z,.85,.5,.16,'window',.18) for j in range(n)]
            x+=n*1.5+R.uniform(3,10)
    # hangar: an open hall with light in it
    b.box((27.5,11.5,-3.4),(18,.4,10.4),'dark'); b.box((27.5,6,-8.7),(18,11,.4),'dark'); b.box((27.5,6,1.9),(18,11,.4),'dark'); [b.box((x,6,-3.4),(.4,11,10.4),'dark') for x in(18.5,36.5)]
    for x in np.arange(20.5,36,3.5): b.box((x,6,1.6),(1.6,7,.14),'lamp'); b.box((x,11.2,-3.4),(.35,.4,10),'steel')
    for z in(-8.5,1.9): b.box((27.5,-.5,z),(19.6,1.5,1.0),'armor'); [b.box((x,-1.35,z),(1,.12,.35),'orange') for x in np.arange(19,37,2)]
    for x in(18.1,36.9): b.box((x,-.5,-3.3),(1.0,1.5,11.2),'armor')
    for x,z in((23,-6.8),(31.5,-6.8)): b.box((x,5.5,z+1.1),(5.4,6,2.2),'hull'); b.box((x,2.6,z+1.5),(3,.3,.9),'window'); b.tube((x-1.6,8.8,z+1),(x-1.6,9.9,z+1),.6,.9,'nozzle',14); b.tube((x+1.6,8.8,z+1),(x+1.6,9.9,z+1),.6,.9,'nozzle',14); b.box((x,5.5,z-.3),(4,5,.5),'orange')
    # guns on sponsons
    for x,z,u in((-40,8.3,1),(-3,8.3,1),(-38,-8.6,-1),(46,-10.2,-1),(51,9.4,1)):
        y=surf(x,z); b.tube((x,y+1,z),(x,y-1.5,z-.1*u),3.1,2.7,'armor',16); b.tube((x,y-1.5,z),(x,y-3.2,z),2.0,1.5,'hull',16); b.box((x+.6,y-2.6,z),(3.4,1.9,2.2),'dark'); [b.tube((x-1,y-2.8,z+q),(x-7.5,y-4.4,z+q+.5*u),.24,.17,'steel',8) for q in(-.55,.55)]
    for i in range(4): # covers of the missile tubes
        for j in range(2): x,z=-57+i*3.1,7.1+j*2.9-.4; y=surf(x,z); b.tube((x,y+.5,z),(x,y-.55,z),1.15,1.05,'dark',18); b.tube((x,y-.5,z),(x,y-.62,z),.8,.75,'orange',18)
    plate(-50,-7,16,1.0,.12,'orange',.5); plate(-1,1,0.1,.1,.1,'dark'); [plate(43+k*2.2,-.5,1.0,11,.1,'orange',1.15) for k in range(3)]
    # decks and rooms behind it, as before
    for z in(-12,-7.2,-2.4,2.4,7.2,12): b.box((-1,15,z),(X1-X0,17,.28),'panelling') if z not in(-7.2,-2.4) else [b.box(((p+q)/2,14,z),(q-p,18,.28),'panelling') for p,q in((X0,18),(37,X1))]
    for lv in range(5):
        z=-9.6+4.8*lv; x=X0
        while x<X1:
            w=R.choice((6,8,12)); hang=lv in(0,1,2) and x+w>18 and x<37
            if not hang:
                b.box((x+w/2,5.4,z),(w-1.4,.18,4.5),'panelling'); b.box((x+w/2,12,z),(w-.1,.18,4.5),'panelling'); b.box((x+.1,9,z),(.2,7,4.5),'panelling'); b.box((x+w/2,4.3,z+2.15),(w*.62,.5,.08),'lamp'); b.box((x+w/2,8.5,z+2.15),(w*.5,1.4,.08),'lamp')
                for k in range(3): h=R.uniform(.5,3.2); b.box((x+R.uniform(1,w-1),R.uniform(6,11),z-2.25+h/2),(R.uniform(.6,2.6),R.uniform(.6,1.6),h),R.choice(('dark','steel','hull','orange')))
            x+=w
    own=lambda n: roomlight(n) or (wall() if n=='panelling' else None); me=b.done('cruiser2',pierced(holes,own) if holes else (lambda n:own(n) or material(n))); o=link(bpy.data.objects.new('cruiser2',me)); o.color=(.60,.61,.64,1)
    c=Boxes() # what stays whole
    c.box((-1,20,0),(122,16,23.6),'dark'); c.box((-1,28.4,0),(120,1,17),'hull')
    for k,(x,w,h,d) in enumerate(((-34,40,5.5,19),(-31,30,5,15),(-28,20,4.5,11),(-26,13,5,8))): c.box((x,15,14.3+k*4.9),(w,d,h),'hull' if k%2 else 'armor',taper=.9) # the tower
    for z,x0,x1,y in((15.2,-52,-16,5.2),(19.8,-44,-17,7.2),(24.3,-36,-19,9.2)): [c.box((x,y+.1,z),(.9,.5,.55),'window') for x in np.arange(x0,x1,1.7) if R.random()<.7]
    c.box((-23,11.6,29.6),(6,1.6,1.3),'window'); c.box((-20.2,15,29.6),(1.6,7,1.3),'window')
    for x,y,h in((-28,15,15),(-25,17,10),(-31,13,8)): c.tube((x,y,31),(x,y,31+h),.35,.1,'steel',8); c.box((x,y,31+h),(.7,.7,.7),'red')
    c.tube((-35,13,31.5),(-36.5,10,34),3.4,3.9,'shell',28,False); c.tube((-35,13,31.5),(-34.9,13.1,31.3),3.4,.2,'dark',28)
    for x,z in((2,1),(22,1),(44,1),(-14,-1),(10,-1),(36,-1)): # large turrets above and below
        z0=12.3*z; c.tube((x,13,z0),(x,13,z0+2.6*z),5.2,4.6,'armor',14); c.box((x-.5,13,z0+4.2*z),(8,7.4,3.6),'hull',taper=.8); [c.tube((x-3,13+q,z0+4.3*z),(x-16,13+q,z0+5.4*z),.5,.38,'dark',12) for q in(-1.9,0,1.9)]; [c.tube((x-15,13+q,z0+5.3*z),(x-16.4,13+q,z0+5.42*z),.62,.62,'steel',12) for q in(-1.9,0,1.9)]
    for x in np.arange(-56,58,7.5): c.box((x,13,-13.4),(1.2,13,2.6),'armor'); c.box((x,13,13.1),(1.2,13,1.8),'armor')
    for x in(-46,-34): # radiators below
        c.box((x,13,-31),(9,.5,34),'radiator'); [c.box((x,13,z),(10,.9,.7),'steel') for z in(-15,-26,-37,-47.6)]
    # bow: two long jaws around the gun
    Oc=lambda w,h,k=.35:ring(w,h,min(w,h)*k); T=Quaternion((0,1,0),math.pi/2)
    def along(x0,x1,w0,h0,w1,h1,m,y=13,z=0):
        P0,P1=Oc(h0/2,w0/2),Oc(h1/2,w1/2); A0=[(x0,y+p[1],z+p[0]) for p in P0]; A1=[(x1,y+p[1],z+p[0]) for p in P1]; n=len(A0); [c.face([A0[i],A0[(i+1)%n],A1[(i+1)%n],A1[i]],m) for i in range(n)]; c.face(A0[::-1],m); c.face(A1,m)
    for i in range(420):
        x=R.uniform(69,111); t=(x-68)/44; w=lerp(12,7,t) if x>94 or x<90 else 6.5; h=lerp(10,6,t); k=R.randrange(3); L=R.uniform(.5,4.5)
        if k<2: c.box((x,13-w*.98,R.uniform(-h*.55,h*.55)),(L,R.uniform(.5,1.3),R.uniform(.3,1.8)),R.choice(('hull','dark','armor','steel','shell')))
        else: c.box((x,13+R.uniform(-w*.5,w*.5),h*.94),(L,R.uniform(.4,2),R.uniform(.5,1.5)),R.choice(('hull','dark','armor','steel')))
    for x in np.arange(70,90,1.6): R.random()<.6 and c.box((x,1.25+(x-68)*.11,1.5),(.8,.5,.5),'window')
    along(60,68,25,23,24,20,'dark'); along(68,90,24,21,18,15,'hull'); along(90,94,15,13,15,13,'dark'); along(94,112,19,15,13,10,'armor'); [along(112,140,11,4.2,5,1.6,'hull',z=q*3.6) for q in(-1,1)]; [c.box((x,13-5.3+(x-112)*.105,q*3.6),(1.,.8,5.-(x-112)*.12),'armor') for q in(-1,1) for x in np.arange(114,138,4)]; c.box((79,2.3,-3),(14,.5,1.1),'orange'); c.box((79,2.3,-4.8),(14,.5,.5),'orange'); c.tube((100,13,0),(136,13,0),1.5,1.2,'steel',20)
    for x in np.arange(114,137,3.2): c.tube((x,13,0),(x+1.1,13,0),2.2,2.2,'dark',20)
    # stern: tanks in a truss, then the engines
    along(-62,-70,25,23,20,20,'dark'); [c.tube((-69,13+p,q),(-96,13+p,q),.7,.7,'steel',10) for p in(-9,9) for q in(-9,9)]
    for i,x in enumerate(np.arange(-72,-97,-6)): [c.tube((x,13+p,-9),(x-6 if x>-95 else x,13+p,9),.3,.3,'steel',8) for p in(-9,9)]; [c.tube((x,4,q),(x-6 if x>-95 else x,22,q),.3,.3,'steel',8) for q in(-9,9)]; c.box((x,13,9),(.8,18,.8),'dark'); c.box((x,13,-9),(.8,18,.8),'dark')
    for x in(-76.5,-88.5): [c.tube((x+5*math.sin(a0),13,0),(x+5*math.sin(a1),13,0),7.6*math.cos(a0)+.1,7.6*math.cos(a1)+.1,'shell',28,False) for a0,a1 in zip(np.linspace(-1.5,1.5,13),np.linspace(-1.5,1.5,13)[1:])]
    along(-96,-112,24,24,28,28,'hull'); along(-112,-116,26,26,26,26,'dark')
    for y,z in CR_ENG: r=6.2; c.tube((-116,y,z),(-121,y,z),2.4,2.9,'steel',24); c.tube((-121,y,z),(-131,y,z),2.9,r,'nozzle',32,False); [c.tube((-123-2.2*k,y,z),(-123.6-2.2*k,y,z),3.7+.72*k,3.7+.72*k,'steel',32) for k in range(4)]
    for i in range(520):
        x=R.choice((R.uniform(61,111),R.uniform(-112,-96),R.uniform(-50,-20))); s_=R.random()
        if x<-96: c.box((x,-.4-(x+96)*-.12,13+R.uniform(-11,11)-13),(R.uniform(.5,4),.8,R.uniform(.4,2)),R.choice(('hull','dark','armor','steel')))
        elif x>60: t=(x-68)/44; w=lerp(12,7,max(0,min(1,t))); h=lerp(10,5.5,max(0,min(1,t))); c.box((x,13-w-.1,R.uniform(-h*.5,h*.5)),(R.uniform(.5,4),.8,R.uniform(.3,1.6)),R.choice(('hull','dark','armor','steel')))
        else: k=R.randrange(3); c.box((x*.55-12,15-(19,15,11)[k]/2*.95,14.3+k*4.9+R.uniform(-1.8,1.8)),(R.uniform(.4,3),.6,R.uniform(.3,1.4)),R.choice(('hull','dark','armor','steel')))
    for x,z in((-60,11.8),(58,11.8),(108,6),(-110,13),(138,4)): c.box((x,12.5,z+.5),(.6,.6,.6),'red')
    rest=link(bpy.data.objects.new('rest2',c.done('rest2'))); rest.color=(.60,.61,.64,1); return o,rest
CR_ENG=[(6,7),(20,7),(6,-7),(20,-7),(13,0)]
class Siege2(Siege):
    def __init__(s,T=0,jets=70):
        s.inside=False; s.T=T; s.holes=Holes(); volley(s.holes,T); s.holes.images(); s.o,s.rest=cruiser2(s.holes); s.air=Air(s.holes,limit=jets); s.sp=Sparks(5); s.rd=Rounds(); s.bl=[]
        for o,*_ in s.air.h: o.location.y=surf(o.location.x,o.location.z)-.15
        s.air.p[:,1]=[surf(x,z)-.15 for x,_,z in s.air.p]
        for k,x,z,r,t in s.holes.list:
            y=surf(x,z); s.sp.burst((x,y-.3,z),t,(7,60,300)[k],(40,90,120)[k],(0,-1,0),.8,(.03,.05,.07)[k],(14,26,40)[k],(22,38,40)[k]); e=V((x,y,z)); a=e+V((-KX,-1,-KZ))*260; L=(a-e).length
            if k<2: sp=(1500,9000)[k]; t0=t-L/sp*FPS; s.rd.stream(lambda _,a=a:a,lambda _,e=e:e,t0,t0+.1,1,sp,0,((40,17,5),(40,60,110))[k],(.07,.10)[k],(.75,.5)[k],L/sp*FPS)
            else: s.bl.append(Blast((x,y-3,z),t,8,seed=int(x)))
