"""Second cut: flight and battle."""
import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); from war import *
# 140 degrees in 3.7 s: hard puffs at both ends, 44 degrees a second between
TURN=(14,25,90,102); ANG=swing(*TURN,140)
def gas(t): # strong bursts while it speeds up and while it is caught; short corrections after
    return lambda g,f:(lambda on:(.9+.25*math.sin(f*2.9)) if on else 0)((TURN[0]<=f<TURN[1]) if g==0 else (TURN[2]<=f<TURN[3]) or 106<=f<108)
HERON=[((-1,0),22),((-1,0),-32),((1,0),8),((1,0),-20),((-.5,-1),30),((-.5,1),30),((-.3,-1),-28),((-.3,1),-28),((.7,-1),-6),((.7,1),-6)]
def duel(st,f0):
    """One clock for both pictures: t = f + f0."""
    install(); sd=V((-.84,-.12,.5)); sun(sd,5.5); fill((.7,-.6,-.2),.35 if f0<60 else .9); stars(.4,.012,res=st.pv); backdrop(sd,(40000,150000,-30000)); h=Ship('heron',(.8,.76,.72),lit=True); j=rcs(h); [setattr(o,'scale',o.scale*1.7) for o,_,_ in j.h]; j.h=[(o,L*1.6,g) for o,L,g in j.h]
    B0=107
    def pos(t): x=max(0,t-B0)/FPS; a=ANG(1e3); return V((math.cos(a),math.sin(a),0))*(.5*34*x*x)
    def q(t): a=ANG(t); return turn((math.cos(a),math.sin(a),0),(-.10*math.sin(a),.16*math.sin(a),1))
    pose=lambda f:(pos(f+f0),q(f+f0)); st.move(h.o,pose); st.each.append(lambda f:(h.burn(.95*(1-smooth(6,13,f+f0))+1.5*smooth(B0,B0+3,f+f0),f),j.set(f+f0,gas(0))))
    sp=Sparks(4); rd=Rounds(); bl=[]; sw=Swarm(st,1.35,34); foe=lambda t:V((820-5.6*t,120,150)); R=random.Random(2)
    # what comes in: (arrives at, where it is stopped)
    IN=[(30,(88,10,38)),(38,(70,62,-6)),(47,(96,34,10)),(55,(64,-22,36)),(64,(84,70,30)),(72,(52,26,42)),(84,(88,-14,20)),(96,(74,48,40)),(112,(60,20,30)),(122,(50,-30,26)),(136,(30,34,40)),(150,(10,-16,46)),(164,(-20,24,40))]; th=[]
    for i,(t,at) in enumerate(IN):
        p=homing(V((1500,500+R.uniform(-500,300),260+R.uniform(-300,260))),V(at)+pos(t),t-62-f0,t-f0,60,i,1.15); sw.add(p,t-62-f0,t-f0,light=True); kill(st,bl,sp,p,t-f0,9+R.random()*5,i); th.append((t-15-f0,t-f0,p))
    spots=[m for d,z in HERON for m in [mount(h.o,d,z)] if m]; T,done=battery(st,h.o,pose,spots,th,rd,1.15,3,.05,every=.30,speed=1250,spread=.0045,r=.045); print('GUNS',len(spots),'ENGAGED',sorted({round(a+f0) for a,_ in done}),len(done),flush=True)
    # the other side's guns: long, thin streams that search for the ship and mostly pass it by
    near=lambda t,k:pose(t)[0]+(lambda a:V((0,(74+16*math.sin(t*.19+k))*math.cos(a),(44+12*math.sin(t*.23+k))*math.sin(a))))(t*.045+k*1.57+.5*math.sin(t*.11+k))
    if f0<60:
        for k in range(4): rd.stream(lambda t,k=k:V((2100,420+160*k-300,330-130*k)),lambda t,k=k:near(t,k),-30,100,.52,1500,.0035,PALE,.05,.22,60,50+k)
    # both bays open: four missiles pushed out, engines light when they are clear
    O_=[(y,z) for z in(-16.5,-10.9) for y in(-11.6,11.6)]
    for i,(y,z) in enumerate(O_):
        t0=88+i*5-f0; m=mount(h.o,(-1,0),z,-y)
        if m is None: continue
        P,Q=pose(t0); a=P+Q@m[0]; out=Q@V((-1,y*.02,0)); tgt=V((860-i*40,160+60*i,120)); ign=t0+9
        def path(t,a=a,out=out,t0=t0,ign=ign,tgt=tgt):
            x=max(0,t-t0); p=a+out*(1.25*x); y_=max(0,t-ign)
            if y_>0: d=(tgt-(a+out*11)).normalized(); w=smooth(0,16,y_); p=p+(out*.35*(1-w)+d*w)*(.085*y_*y_)+d*.0
            return p
        sw.add(path,t0,400,ign,scale=1.5)
    return h,pose,rd,sp,sw,foe
def finish(st,h,pose,rd,sp,more=()):
    arm=Armour.__new__(Armour); Armour.__init__(arm,st,h,pose,sp,.42); k=collide(rd,[(h.o,pose,72)]+list(more),sp,1.,{h.o:arm},n=9,speed=75); st.each+= [sp.at,rd.at]; print('HITS',k,arm.n,flush=True); return arm
def turn_a(st,pv):
    st.pv=pv; h,pose,rd,sp,sw,foe=duel(st,0); R=random.Random(1)
    # twice it is caught for real
    for t0,tg in((41,V((-7,-9,18))),(70,V((-5,8,-26)))): rd.stream(lambda t:V((2100,250,300)),lambda t,tg=tg:(lambda P,Q:P+Q@(tg+V((0,0,1))*((t-t0-34)*3.)))(*pose(t)),t0-34,t0-28,.4,1500,.0022,PALE,.05,.22,60,int(t0))
    arm=finish(st,h,pose,rd,sp); far=Fleet(st,(3600,1700,350),(-1,-.1,0),(.42,.27,.25),(('dread',3),('albatross',4),('heron',16)),21,spread=(700,1300,420),speed=70,power=1.); st.each.append(far.burn); w=Ship('heron',(.78,.74,.72)); st.move(w.o,lambda f:(V((-210,330,70))+V((1.1,.15,0))*f,turn((1,.14,.02),(0,-.2,1)))); st.each.append(lambda f:w.burn(.95,f))
    c=cam(24); st.move(c,track(c,lambda f:V((70,-122,50)).lerp(V((30,-142,36)),smooth(-30,104,f))+shake(f*.4,.10),lambda f:V((10,0,-2)).lerp(V((6,4,-4)),f/90))); return 90
def turn_b(st,pv):
    st.pv=pv; F0=78; h,pose,rd,sp,sw,foe=duel(st,F0); d=Ship('dread',(.34,.285,.27),flames=('core','veil'),lit=True); D=lambda f:(V((560-5.2*f,118,112)),turn((-1,.06,0),(0,.35,1))); st.move(d.o,D); st.each.append(lambda f:d.burn(.9,f))
    ds=[m for e,z in(((-1,-.0),(40)),((-.8,-1),23),((-.8,1),23),((.8,1),67),((.8,-1),67),((-.8,-1),67),((-.8,1),67),((.6,-1),25),((.6,1),25),((.8,1),-20),((.8,-1),-20),((-.8,1),-15),((-.8,-1),-15)) for m in [mount(d.o,e,z)] if m]
    def aim(k): # past the bow, past the stern, seldom across
        def w(t):
            P,Q=pose(t); d=(D(t)[0]-P).normalized(); n=Q@V((0,0,1)); u=(n-d*n.dot(d)).normalized(); v=d.cross(u); L=80*abs(n.dot(u))+16; a=t*.085+k*1.9; return P+u*(L*math.cos(a))+v*((46+12*math.sin(t*.2+k))*math.sin(a))
        return w
    T,done=battery(st,d.o,D,ds,[(4+13*i+3*k,4+13*i+3*k+22,aim(i+k*2.)) for i in range(7) for k in range(2)],rd,1.25,1,.05,seed=70,every=.42,speed=1300,spread=.006,r=.05); print('FOE',len(ds),len(done),flush=True)
    for t0,tg in((34,V((-6,-6,10))),(64,V((-3,-24,-50)))): rd.stream(lambda t:D(t)[0]+D(t)[1]@V((-9,0,60)),lambda t,tg=tg,t0=t0:(lambda P,Q:P+Q@(tg+V((0,0,1))*((t-t0+8)*2.6)))(*pose(t+8)),t0-9,t0-4,.42,1300,.002,PALE,.05,.22,60,int(t0))
    arm=finish(st,h,pose,rd,sp,[(d.o,D,130)]); hp,hq=pose(64); tip=hp+hq@V((-3,-26,-50)); chunks(st,tip,64,16,34,(0,0,0),2.2,(.45,.30,.28),seed=3)
    c=cam(24); st.move(c,track(c,lambda f:V((66,-138,-34)).lerp(V((-18,-158,-34)),smooth(0,112,f))+shake(f,.9*smooth(28,32,f)*(1-smooth(50,96,f))),lambda f:V((4,0,16)).lerp(V((-34,10,26)),smooth(24,112,f)))); return 116
PA,PB,PC=(.92,.91,.89),(.36,.29,.27),(.44,.54,.68)
MIX2=(('dread',4),('albatross',8),('heron',20),('shrike',10))
def sides(st,L): F=[Fleet(st,*a,**k) for a,k in L]; st.each+=[x.burn for x in F]; return F
def hero(st,paint,p,v,up=(0,0,1),power=1.,kind='dread',lit=True):
    o=Ship(kind,paint,flames=('core','veil'),lit=lit); fn=free(o,p,V(v)*FPS,v,up); st.move(o.o,fn); st.each.append(lambda f:o.burn(power,f)); return o,fn
def fleets(st,pv):
    install(); sd=V((-.88,-.30,.40)); sun(sd,5.5); stars(.4,.012,res=pv); backdrop(sd,(75000,150000,-20000))
    sides(st,[(((0,1100,0),(0,1,.02),PA,MIX2,1),dict(speed=150)),(((-1500,6600,350),(.28,-1,-.05),PB,MIX2,2),dict(spread=(1000,2300,520),speed=150,power=.9)),(((3300,5600,-250),(-.62,-.8,.04),PC,MIX2,3),dict(spread=(900,1700,420),speed=150,power=.9))])
    hero(st,PA,(-62,-740,168),(0,6.25,.1)); hero(st,PA,(-360,-520,100),(0,6.25,.1)); hero(st,PA,(130,-330,60),(0,6.25,.1)); hero(st,PA,(-215,-880,214),(0,6.25,.1),kind='shrike'); hero(st,PA,(-268,-830,196),(0,6.25,.1),kind='shrike')
    c=cam(27); st.move(c,track(c,lambda f:V((-210,-1080,262))+V((1.1,8.3,-.35))*f,lambda f:V((350,4200,30)))); return 92
def formation(st,pv):
    install(); sd=V((-.86,-.30,.45)); sun(sd,5.5); stars(.4,.012,res=pv); backdrop(sd,(90000,120000,-20000)); sides(st,[(((0,620,0),(0,1,0),PA,(('dread',4),('albatross',8),('heron',20),('shrike',8)),11),dict(spread=(900,420,170),speed=120)),(((-300,5600,100),(.05,-1,0),PB,MIX2,2),dict(spread=(600,2300,420),speed=150,power=1.))])
    hero(st,(1,1,1),(20,-30,-8),(0,5.2,0),power=.8); hero(st,(1,1,1),(-170,40,26),(0,5.2,0),kind='shrike'); hero(st,(1,1,1),(-210,-10,16),(0,5.2,0),kind='shrike'); hero(st,PA,(190,120,-50),(0,5.2,0)); c=cam(24)
    st.move(c,track(c,lambda f:V((-92,-20,8)).lerp(V((-70,-250,58)),smooth(-24,66,f))+V((0,5.2*f,0)),lambda f:V((30,30+5.2*f,-2)).lerp(V((60,420+5.2*f,-14)),smooth(0,54,f)))); return 58
def battle(st,pv,seed=1,cast=MIX2,wait=0):
    """Three sides. Every burst and every missile comes from a ship and is meant for one; what meets a hull ends there."""
    install(); sd=V((-.88,-.16,.42)); sun(sd,5.5); stars(.4,.012,res=pv); backdrop(sd,(70000,140000,-40000)); R=random.Random(seed)
    F=sides(st,[(((-500,900,-60),(.6,.8,.02),PA,cast,1+seed),dict(spread=(800,800,330),speed=90,power=.9)),(((500,1700,160),(-.5,-.85,-.03),PB,cast,2+seed),dict(spread=(800,900,380),speed=90,power=.9)),(((1300,900,-120),(-.9,.3,.02),PC,cast,3+seed),dict(spread=(700,900,330),speed=90,power=.9))]); rd=Rounds(); sp=Sparks(seed); sw=Swarm(st,2.2,36); bl=[]
    for i in range(150): # short bursts, many, all alike
        a=R.randrange(3); b=(a+R.choice((1,2)))%3; m=R.randrange(len(F[a].ships)); n=min(range(len(F[b].ships)),key=lambda j:(F[b].where(j,0)-F[a].where(m,0)).length+R.uniform(0,400)); t=R.uniform(-30,90); off=V((R.gauss(0,1),R.gauss(0,1),R.gauss(0,1)))*R.choice((0,70,100,140,180)); dist=(F[b].where(n,t)-F[a].where(m,t)).length; rd.stream(lambda t,a=a,m=m:F[a].where(m,t)+V((0,0,10)),lambda t,b=b,n=n,off=off,dist=dist:F[b].where(n,t+dist/1500*FPS)+off,t,t+R.uniform(8,26),.5,1500,.0045,PALE,.10,.16,46,i)
    for i in range(74):
        a=R.randrange(3); b=(a+R.choice((1,2)))%3; m,n=R.randrange(len(F[a].ships)),R.randrange(len(F[b].ships)); t=R.uniform(-45,66); d=R.uniform(40,84); p0=F[a].where(m,t); v0=F[a].ships[m][2]; p1=F[b].where(n,t+d); side=V((R.gauss(0,1),R.gauss(0,1),R.gauss(0,1)))*80
        path=(lambda p0,p1,v0,t,d,side:lambda f:(lambda x:p0+v0*((f-t)/FPS)*(1-max(0,x)**1.7)+(p1-p0)*(max(0,x)**1.7)+side*math.sin(math.pi*max(0,min(1,x))))((f-t)/d))(p0,p1,v0,t,d,side); hit=i%3<2; sw.add(path,t,t+d*(1 if hit else .82),t+4,light=False)
        if hit: bl.append(Blast(p1,t+d,R.uniform(20,46),F[b].ships[n][2],seed=i)); sp.burst(p1,t+d,170,120,size=.4,life=40,power=40,base=F[b].ships[n][2]); chunks(st,p1,t+d,5,60,F[b].ships[n][2],7,(.5,.48,.46),seed=i)
        else: bl.append(Pop(path(t+d*.82),t+d*.82,18,seed=i)); sp.burst(path(t+d*.82),t+d*.82,90,120,size=.3,life=26,power=40)
    st.each+=[b.set for b in bl]; P=posed(st); ships=[(x.o,P[id(x.o)],130*x.o.scale[0] if x.kind=='dread' else 75) for G in F for x,_,_,_ in G.ships]; return F,rd,sp,ships
def chaos_wide(st,pv):
    F,rd,sp,ships=battle(st,pv); print('HITS',collide(rd,ships,sp,1.,n=5,size=.22,speed=90)); st.each+=[sp.at,rd.at]; c=cam(24); st.move(c,track(c,lambda f:V((-620,-250,190))+V((4.5,3.2,-1.2))*f,lambda f:V((350,1250,20)))); return 54
def chaos_in(st,pv):
    F,rd,sp,ships=battle(st,pv,4); l=Ship('heron',(.85,.8,.74),lit=True); d=V((.55,.83,.0)).normalized(); p=lambda f:V((-420,-120,40))+d*f*8+V((0,0,18*math.sin(f*.07))); pose=lambda f:(p(f),turn(d+V((0,0,.12*math.cos(f*.07))),(-.5*math.cos(f*.05),.2,1))); st.move(l.o,pose); st.each.append(lambda f:l.burn(1.,f)); n=V((.83,-.55,0))
    sw=Swarm(st,1.35,34); IN=[(16,(40,90,30)),(27,(-20,110,16)),(41,(64,80,-10)),(56,(20,120,40))]; th=[]
    for i,(t,at) in enumerate(IN): e=p(t)+V(at); q=homing(e+d*900+n*(-300+220*i)+V((0,0,200-90*i)),e,t-44,t,40,i,1.1); sw.add(q,t-44,t); kill(st,[],sp,q,t,12,i+30); th.append((t-15,t,q))
    battery(st,l.o,pose,[m for a,z in HERON for m in [mount(l.o,a,z)] if m],th,rd,1.15,3,.02,seed=90,every=.3,speed=1250,spread=.0045,r=.045)
    near=lambda t,k:p(t)+(lambda a:V((0,0,46*math.sin(a)))+n*(60*math.cos(a)))(t*.09+k*2.2)
    for k in range(3): rd.stream(lambda t,k=k:V((900-500*k,2200,300-250*k)),lambda t,k=k:near(t+30,k)+d*30,-30,60,.5,1500,.0035,PALE,.05,.2,60,70+k)
    arm=Armour(st,l,pose,sp,.42); print('HITS',collide(rd,[(l.o,pose,72)]+ships,sp,1.,{l.o:arm},n=6,size=.16,speed=85),arm.n); st.each+=[sp.at,rd.at]
    b=Blast(p(34)+n*90+V((0,0,20)),34,34,seed=77); st.each.append(b.set); c=cam(22); st.move(c,track(c,lambda f:p(f)-d*118-n*(40-.3*f)+V((0,0,30))+shake(f,.6),lambda f:p(f)+d*110+n*12+V((0,0,-16)))); return 60
def bridge_turn(st,pv):
    """The sky goes past twice as fast; whoever sits at the middle feels little of it."""
    install(); G=shots2_bridge.__globals__; src=inspect.getsource(shots2_bridge).replace('34-.94*f','42-1.83*f').replace("('dread',2),('heron',14)","('dread',3),('heron',14),('shrike',6)").replace('B_','(.36,.29,.27)'); ns=dict(globals()); exec(src,ns); return ns['bridge_turn'](st,pv)
import inspect,shots2; shots2_bridge=shots2.bridge_turn
if __name__=='__main__': main(globals())
