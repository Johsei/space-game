"""The shots of the trailer. Each gives back how long it is and what moves."""
import sys,time; from bridge import *; import cheese
A_,B_,C_=(.62,.60,.58),(.20,.17,.17),(.34,.42,.52) # paint of the three sides
CA,CB,CC=(38,19,6),(40,5,2.5),(8,26,40)           # and of their tracers
def track(c,at,to,up=None):
    return lambda f:((lambda p,t:(p,look(p,t,up(f) if callable(up) else up or (0,0,1))))(V(at(f)),V(to(f))))
def free(ship,p0,v,nose=None,up=(0,0,1)):
    q=turn(nose or v,up); p0,v=V(p0),V(v)/FPS; return lambda f:(p0+v*f,q)
class Fleet:
    def __init__(s,st,at,heading,paint,n,seed,spread=(900,1500,420),speed=60,power=.55,flames=('core','veil')):
        R=random.Random(seed); s.ships=[]; q=turn(heading); at=V(at); h=V(heading).normalized(); side=V((0,0,1)).cross(h).normalized(); up=h.cross(side)
        put=[]
        for kind,k in n:
            for i in range(k):
                for _ in range(200):
                    a,b,c=R.uniform(-1,1),R.uniform(-1,1),R.uniform(-1,1)
                    if a*a+b*b+c*c>1: continue
                    p=at+h*a*spread[0]+side*b*spread[1]+up*c*spread[2]; r=SIZE[kind]*95
                    if all((p-o).length>r+x for o,x in put): break
                put.append((p,r)); x=Ship(kind,tuple(c*R.uniform(.8,1.2) for c in paint),flames=flames); d=(h+V((R.gauss(0,1),R.gauss(0,1),R.gauss(0,1)))*.02).normalized(); st.move(x.o,free(x,p,h*speed*R.uniform(.96,1.04),d)); s.ships.append((x,p,h*speed,power*R.uniform(.7,1.2)))
    def burn(s,f):
        for x,p,v,k in s.ships: x.burn(k,f)
    def where(s,i,f): x,p,v,k=s.ships[i%len(s.ships)]; return p+v*f/FPS
MIX=(('dread',3),('albatross',9),('heron',26))
def backdrop(sd,place=(60000,150000,-34000),r=62000,tilt=.5): return jupiter(r,place,sd,Quaternion((0,1,0),tilt)@Quaternion((0,0,1),2.))
# ---------------------------------------------------------------------------------------------------------------------
def sunrise(st,pv):
    R=63710; h=3000; earth(R,(0,0,0),(1,0,0),Quaternion((1,0,0),math.radians(-38))@Quaternion((0,0,1),math.radians(float(os.environ.get('LON','20')))),light=2.2,air=.8); sun((1,0,0),6); sunball((1,0,0)); stars(.7,.02,res=pv)
    s=Ship('kestrel',(.8,.8,.8)); dip=math.acos(R/(R+h))
    def frame(f): a=math.pi/2+dip+math.radians(2.3-4.4*f/110); u=V((math.cos(a),math.sin(a),0)); fw=V((math.sin(a),-math.cos(a),0)); return u,fw,V((0,0,1))
    def loc(f,x,y,z): u,fw,sd=frame(f); return u*(R+h)+fw*x+sd*y+u*z
    st.move(s.o,lambda f:(loc(f,300,-52+f*.22,-98),turn(frame(f)[1]*.55+V((0,0,1))*.85,frame(f)[0]))); c=cam(30)
    st.move(c,lambda f:(loc(f,0,0,0),look(loc(f,0,0,0),loc(f,1000,0,-330),frame(f)[0]))); return 110
def station(st,pv):
    sd=V((-.55,-.62,.35)); R=63710; earth(R,(30000,52000,-46000),sd,Quaternion((1,0,0),math.radians(-50))@Quaternion((0,0,1),math.radians(250)),air=.8); sun(sd,5); stars(.35,.012,res=pv); old=set(bpy.data.objects); root=load('carillon'); lv=[o for o in bpy.data.objects if o not in old and o.name.startswith('LEVEL')]
    root.rotation_quaternion=Quaternion((0,1,0),.16)
    base=[(o,o.rotation_quaternion.copy() if o.rotation_mode=='QUATERNION' else o.rotation_euler.to_quaternion(),o.location.copy()) for o in lv]
    for i,(o,q,p) in enumerate(base): st.move(o,lambda f,q=q,p=p,i=i:(p,q@Quaternion((0,1,0) if False else (0,0,1),(1 if i%2 else -1)*.0032*f)))
    h=Ship('heron',(.75,.75,.75),lit=True); d=V((.35,.5,.75)).normalized(); st.move(h.o,lambda f:(V((-300,-420,-330))+d*(f*2.1),turn(d))); st.each.append(lambda f:h.burn(.7,f)); c=cam(24)
    st.move(c,track(c,lambda f:V((-250,-430,-480)).lerp(V((-640,-1330,40)),smooth(-25,125,f)),lambda f:V((0,0,-210)).lerp(V((60,0,60)),smooth(-20,110,f)))); return 100
def ignition(st,pv):
    sd=V((.45,-.75,.35)); R=63710; earth(R,(-9000,60000,-38000),sd,Quaternion((1,0,0),math.radians(-35))@Quaternion((0,0,1),math.radians(70)),air=.8); sun(sd,4.5); stars(.35,.012,res=pv); h=Ship('heron',(.75,.75,.75),lit=True); n=V((.93,.28,.12)); q=turn(n,(0,-.3,1))
    def p(f): a=max(0,f-26)/FPS; return n.normalized()*(.5*85*a*a+f*.05)
    st.move(h.o,lambda f:(p(f),q)); pw=lambda f: .05*smooth(8,18,f)*(1+.5*math.sin(f*3)) if f<24 else lerp(.1,1.15,smooth(24,28,f))-.4*smooth(30,44,f); st.each.append(lambda f:h.burn(pw(f),f)); c=cam(30,4); c.data.dof.focus_distance=110
    st.move(c,lambda f:(lambda a:(a,look(a,p(f)*.72+n.normalized()*(-40+26*smooth(20,60,f)))))(V((-150,-78,30))+V((.02,.05,0))*f+shake(f,.35*smooth(24,27,f)*(1-smooth(36,60,f))))); return 62
def moonbase(st,pv):
    sd=V((-.8,-.35,.42)); R=52000; moon(R,(16000,42000,-R*.93),Quaternion((1,0,0),.6)@Quaternion((0,0,1),1.2)); earth(5200,(-150000,330000,52000),sd,Quaternion((0,0,1),2.),air=.7); sun(sd,5); stars(.35,.01,res=pv); old=set(bpy.data.objects); root=load('tidewater'); new=[o for o in bpy.data.objects if o not in old]
    root.rotation_quaternion=turn((.9,.42,.1)); root.location=(200,900,0); L=[o for o in new if o.name.startswith(('LIVING','FIELDS'))]
    for i,o in enumerate(L):
        q=o.rotation_quaternion.copy(); p_=o.location.copy(); st.move(o,lambda f,q=q,p_=p_,i=i:(p_,q@Quaternion((0,0,1),(1 if i else -1)*.006*f)))
    a=Ship('albatross',(.7,.7,.72),lit=True); d=V((.55,.8,.03)).normalized(); st.move(a.o,lambda f:(V((-250,-330,-34))+d*f*4.2,turn(d))); st.each.append(lambda f:a.burn(.8,f)); c=cam(26); st.move(c,track(c,lambda f:V((-170,-560,60))+V((.55,.9,.1))*f,lambda f:V((60,700,-60)))); return 64
def fleets(st,pv):
    sd=V((-.88,.34,.34)); sun(sd,5.5); stars(.4,.012,res=pv); backdrop(sd)
    a=Fleet(st,(0,900,0),(0,1,.02),A_,MIX,1,speed=150); b=Fleet(st,(-1500,7600,350),(.28,-1,-.05),B_,MIX,2,spread=(1000,2300,520),speed=150,power=.9); c_=Fleet(st,(3300,6400,-250),(-.62,-.8,.04),C_,MIX,3,spread=(900,1700,420),speed=150,power=.9); st.each+= [a.burn,b.burn,c_.burn]
    c=cam(27); st.move(c,track(c,lambda f:V((-260,-1100,250))+V((1.3,9.5,-.6))*f,lambda f:V((350,5200,40)))); return 92
def formation(st,pv):
    sd=V((-.86,.20,.45)); sun(sd,5.5); stars(.4,.012,res=pv); backdrop(sd,(90000,120000,-20000)); a=Fleet(st,(0,500,0),(0,1,0),A_,(('dread',2),('albatross',10),('heron',26)),11,spread=(900,420,170),speed=120); st.each.append(a.burn); l=Ship('heron',(.85,.8,.75),lit=True); st.move(l.o,free(l,(14,-40,-6),(0,125,0),(0,1,0))); st.each.append(lambda f:l.burn(.7,f)); b=Fleet(st,(-300,6500,100),(.05,-1,0),B_,MIX,2,spread=(600,2300,420),speed=150,power=1.); st.each.append(b.burn); c=cam(24)
    st.move(c,track(c,lambda f:V((-46,95,20)).lerp(V((40,-118,26)),smooth(-34,74,f))+V((0,5.2*f,0)),lambda f:V((10,60+5.2*f,0)).lerp(V((0,600+5.2*f,-10)),smooth(0,50,f)))); return 58
def outside_bridge(pv,rot=0): sun((-.5,.75,.35),3.2); stars(.5,.014,res=pv)
def bridge_wide(st,pv):
    outside_bridge(pv); b=Bridge(0); light(b); h=Holo((0,1.55,1.62),.40); st2=Fleet(st,(0,2600,120),(0,-1,0),B_,(('dread',2),('heron',14)),5,spread=(300,1500,330),speed=40,power=1.2); st.each+= [st2.burn,lambda f:b.pose(f/FPS),lambda f:h.set(f/FPS)]; c=cam(20); st.move(c,track(c,lambda f:V((.5,-1.9,2.15)).lerp(V((.12,-.9,1.95)),f/80)+shake(f*.3,.004),lambda f:V((0,3,1.3)))); return 76
def helmlight():
    for x,y in((-.86,2.535),(.90,2.63)): l=bpy.data.lights.new('face','POINT'); l.energy=.32; l.color=(.75,.9,1); l.shadow_soft_size=.02; o=link(bpy.data.objects.new('face',l)); o.location=(x,y,1.10)
def bridge_face(st,pv):
    outside_bridge(pv); b=Bridge(0); light(b); h=Holo((0,1.55,1.62),.40); helmlight()
    st.each+= [lambda f:b.pose(1.2+f/FPS),lambda f:h.set(3+f/FPS)]; c=cam(50,2.0); c.data.dof.focus_distance=1.45; st.move(c,track(c,lambda f:V((.38,3.55,1.27))+V((-.0022,0,.0006))*f,lambda f:V((-.88,2.45,1.2)))); return 46
def bridge_burn(st,pv):
    outside_bridge(pv); b=Bridge(0); L=light(b); h=Holo((0,1.55,1.62),.40); E=[l.energy for l in L]; helmlight()
    def fl(f):
        for l,e in zip(L,E): l.energy=e*(1+.45*math.sin(f*1.1))
    st.each+= [lambda f:b.pose(2.35+f/FPS),lambda f:h.set(5+f/FPS),fl]; c=cam(24); st.move(c,track(c,lambda f:V((.05,3.75,1.62))+shake(f*1.6,.022*smooth(3,7,f)),lambda f:V((0,2.1,1.12))+shake(f*1.3,.02*smooth(3,7,f),2))); return 34
def flip(st,pv):
    """Engines off, over the nose, and braking hard under the giant: speed stays what it was."""
    sd=V((-.84,-.12,.5)); sun(sd,5.5); stars(.4,.012,res=pv); backdrop(sd,(40000,150000,-30000)); tr=Rounds(); S=[]
    T0,T1,T2=16,46,50
    def path(f,off,lag):
        g=f-lag; x=0 if g<T2 else .5*95*((g-T2)/FPS)**2; return V(off)+V((-x,0,0))+V((0,-.35*max(0,g-T2)*1.,-.0*g))
    for i,(off,lag) in enumerate((((0,0,0),0),((-95,85,30),3),((-120,-62,-22),6))):
        h=Ship('heron',(.8,.76,.72),lit=True); S.append((h,lag))
        def fn(f,off=off,lag=lag,i=i):
            g=f-lag; a=math.pi*smooth(T0,T1,g)*(1,1,-1)[i]; n=V((math.cos(a),.0,math.sin(a))); u=V((-math.sin(a),0,math.cos(a))); return path(f,off,lag),turn(n,u)
        st.move(h.o,fn)
        for s_ in(-1,1): tr.stream(lambda t,fn=fn,s_=s_:fn(t)[0]+V((0,9*s_,5)),lambda t:V((900-t*11.5,30,150)),T1+6+lag,118,1.1,1500,.02,CA,.12,.7,34,i*2+s_+1)
    def burn(f):
        for h,l in S: g=f-l; h.burn(.9 if g<T0-4 else .9*(1-smooth(T0-4,T0,g)) if g<T2 else 1.7*smooth(T2,T2+3,g),f)
    d=Ship('dread',B_,flames=('core','veil')); st.move(d.o,lambda f:(V((1250-f*14.5,60,132)),turn((-1,.04,0),(0,0,1)))); tr2=tr
    for z in range(6): tr.stream(lambda t,z=z:V((1250-t*14.5+z*55-120,40,108)),lambda t:V((-20,-10+20*math.sin(t*.3+z),-10)),T0+z*3,118,1.5,1300,.03,CB,.16,.7,30,20+z)
    st.each+= [burn,lambda f:d.burn(.9,f),tr.at]; c=cam(25); st.move(c,track(c,lambda f:V((62,-150,-46)).lerp(V((-20,-165,-40)),smooth(0,100,f))+shake(f,1.1*smooth(60,68,f)*(1-smooth(85,110,f))),lambda f:V((lerp(-30,-50,smooth(40,110,f)),0,18+20*smooth(40,75,f))))); return 112
def battle(st,pv,seed=1,cast=MIX):
    sd=V((-.88,.24,.42)); sun(sd,5.5); stars(.4,.012,res=pv); backdrop(sd,(70000,140000,-40000)); R=random.Random(seed)
    F=[Fleet(st,(-500,900,-60),(.6,.8,.02),A_,cast,1+seed,spread=(800,800,330),speed=90,power=.9),Fleet(st,(500,1700,160),(-.5,-.85,-.03),B_,cast,2+seed,spread=(800,900,380),speed=90,power=.9),Fleet(st,(1300,900,-120),(-.9,.3,.02),C_,cast,3+seed,spread=(700,900,330),speed=90,power=.9)]; st.each+= [x.burn for x in F]; tr=Rounds(); ms=Missiles(); bl=[]; sp=Sparks(seed)
    for i in range(70):
        a=R.randrange(3); b=(a+R.choice((1,2)))%3; m=R.randrange(len(F[a].ships)); n=min(range(len(F[b].ships)),key=lambda j:(F[b].where(j,0)-F[a].where(m,0)).length+R.uniform(0,500)); t=R.uniform(-30,90); tr.stream(lambda t,a=a,m=m:F[a].where(m,t)+V((0,0,8)),lambda t,b=b,n=n:F[b].where(n,t+10),t,t+R.uniform(14,46),R.choice((1.1,1.6)),1500,.012,(CA,CB,CC)[a],.34,.8,50,i)
    for i in range(84): a=R.randrange(3); b=(a+R.choice((1,2)))%3; m,n=R.randrange(len(F[a].ships)),R.randrange(len(F[b].ships)); t=R.uniform(-40,70); d=R.uniform(36,80); ms.add(F[a].where(m,t),F[a].ships[m][2]*1+V((R.gauss(0,90),R.gauss(0,90),R.gauss(0,90))),F[b].where(n,t+d),t,t+d,110,i); hit=F[b].where(n,t+d); (i%3<2) and (bl.append(Blast(hit,t+d,R.uniform(26,62),F[b].ships[n][2],seed=i)),sp.burst(hit,t+d,160,110,size=.5,life=44,power=40,base=F[b].ships[n][2]))
    st.each+= [tr.at,ms.at,sp.at]+[b.set for b in bl]; return F,tr,ms,bl,sp
def chaos_wide(st,pv): F,*_=battle(st,pv); c=cam(24); st.move(c,track(c,lambda f:V((-900,-650,260))+V((4.5,3.2,-1.2))*f,lambda f:V((350,1250,20)))); return 54
def chaos_in(st,pv):
    F,tr,ms,bl,sp=battle(st,pv,4); l=Ship('heron',(.85,.8,.74),lit=True); d=V((.55,.83,.0)); p=lambda f:V((-380,-60,40))+d*f*9+V((0,0,18*math.sin(f*.07))); st.move(l.o,lambda f:(p(f),turn(d+V((0,0,.12*math.cos(f*.07))),(-.5*math.cos(f*.05),.2,1)))); st.each.append(lambda f:l.burn(1.,f))
    for s_ in(-1,1): tr.stream(lambda t,s_=s_:p(t)+V((7*s_,0,6)),lambda t:p(t)+V((500+260*math.sin(t*.09),900,90*math.cos(t*.2))),0,80,.8,1700,.012,CA,.13,.8,40,90+s_)
    n=V((.83,-.55,0)); b=Blast(p(34)+n*90+V((0,0,20)),34,40,seed=77); st.each.append(b.set); c=cam(22); st.move(c,track(c,lambda f:p(f)-d*92-n*(34-.3*f)+V((0,0,26))+shake(f,.9),lambda f:p(f)+d*140+V((0,0,4)))); return 60
def halves():
    me=dreadnought(); out=[]
    for s_ in(1,-1):
        m=me.copy(); import bmesh; b=bmesh.new(); b.from_mesh(m); R=random.Random(1); dead=[f for f in b.faces if s_*(f.calc_center_median().z-(-26+5*math.sin(f.calc_center_median().x*.35)+5*math.cos(f.calc_center_median().y*.4)))<0]; bmesh.ops.delete(b,geom=dead,context='FACES'); b.to_mesh(m); b.free(); out.append(m)
    return out
def breakup(st,pv):
    sd=V((-.84,-.10,.5)); sun(sd,5); stars(.4,.012,res=pv); backdrop(sd,(60000,130000,-50000)); R=random.Random(3); ax=V((1,.25,.05)).normalized(); q=turn(ax); H=[]
    for s_,m in zip((1,-1),halves()):
        o=link(bpy.data.objects.new('half',m)); o.color=(*B_,1); k=V((.06*s_,1,.25)).normalized(); st.move(o,lambda f,s_=s_,k=k:(ax*s_*max(0,f-14)*.85+V((0,0,s_*.22*max(0,f-14))),Quaternion(k,-s_*.0065*max(0,f-14))@q))
    gut=Boxes(); 
    for i in range(340): gut.box((R.gauss(0,11),R.gauss(0,9),-26+R.gauss(0,13)),(R.uniform(.6,9),R.uniform(.6,9),R.uniform(.3,7)),R.choice(('dark','steel','orange','hull','dark')),turn=Quaternion((R.random(),R.random(),R.random()),R.random()*3))
    for i in range(70): gut.box((R.gauss(0,11),R.gauss(0,9),-26+R.gauss(0,9)),(R.uniform(.5,3),.3,.3),'ember',turn=Quaternion((R.random(),R.random(),R.random()),R.random()*3))
    me=gut.done('gut'); 
    for s_ in(1,-1): o=link(bpy.data.objects.new('gut',me)); st.move(o,lambda f,s_=s_:(ax*s_*(3+max(0,f-14)*.6),Quaternion((0,1,0),-s_*.006*max(0,f-14))@q))
    deb=Boxes(); [deb.box((R.uniform(-.5,.5),R.uniform(-.5,.5),0),(R.uniform(.4,1.5),R.uniform(.4,1.5),R.uniform(.1,.6)),R.choice(('hull','dark','steel'))) for _ in range(5)]; dm=deb.done('chunk')
    for i in range(170):
        d=V((R.gauss(0,.5),R.gauss(0,1),R.gauss(0,1))).normalized()*R.uniform(8,62)/FPS; o=link(bpy.data.objects.new('chunk',dm)); o.scale=(R.uniform(.6,5),)*3; o.color=(*B_,1); p0=q@V((R.gauss(0,10),R.gauss(0,10),-26+R.gauss(0,9))); k=V((R.random(),R.random(),R.random())).normalized(); w=R.uniform(-.12,.12); st.move(o,lambda f,p0=p0,d=d,k=k,w=w:(p0+d*max(0,f-12),Quaternion(k,w*f)))
    mid=q@V((0,0,-26)); bl=[Blast(mid+V((R.gauss(0,1),R.gauss(0,1),R.gauss(0,1)))*s_,t,z,seed=i) for i,(t,z,s_) in enumerate(((4,26,12),(8,34,16),(12,64,2),(17,48,26),(26,30,34)))]; sp=Sparks(8); sp.burst(mid,12,1500,120,size=.28,life=70,power=45); sp.burst(mid,4,300,80,size=.25,life=40,power=45); ms=Missiles(); [ms.add(mid+V((-700+90*i,-900,200-60*i)),(0,0,0),mid+V((i*6,0,0)),-60,3+i*2,40,i) for i in range(4)]; tr=Rounds(); [tr.stream(lambda t,i=i:mid+V((-600,-700+i*60,-200+90*i)),lambda t,i=i:mid+V((i*30-60,0,0)),-20,70,1.3,1500,.01,(CA,CC)[i%2],.2,.8,50,i) for i in range(4)]
    st.each+= [b.set for b in bl]+[sp.at,ms.at,tr.at]; h=Ship('heron',(.85,.8,.74),lit=True); hp=lambda f:V((-330,-215,-78))+V((6.6,1.9,.55))*f; st.move(h.o,lambda f:(hp(f),turn((6.6,1.9,.55),(-.2,.5,1)))); st.each.append(lambda f:h.burn(1,f)); c=cam(26); st.move(c,track(c,lambda f:V((-70,-395,-64))+V((.35,.3,.2))*f+shake(f,1.6*smooth(12,14,f)*(1-smooth(20,46,f))),lambda f:V((-22,0,0)))); return 78
def cheese_out(st,pv):
    sd=V((-.5,-.8,.42)); sun(sd,4.6); stars(.4,.012,res=pv); backdrop(sd,(-20000,150000,-30000)); q=cheese.Siege(0); st.each.append(q.set); c=cam(27); st.move(c,track(c,lambda f:V((-66,-62,22)).lerp(V((-34,-46,13)),smooth(-10,100,f))+shake(f,.12),lambda f:V((-4,2,0)).lerp(V((2,2,0)),f/90))); return 84
def cheese_in(st,pv):
    sd=V((.22,-.95,.22)); sun(sd,13); stars(.4,.012,res=pv); q=cheese.Siege(0,inside=True); st.each.append(lambda f:q.set(f+8)); [area((x,1.9,2.0),(x,1.9,0),1.6,85,(1,.86,.66)) for x in range(-16,40,7)]; c=cam(20); st.move(c,track(c,lambda f:V((-15,1.55,-.35))+V((.02,0,0))*f+shake(f*1.5,.03),lambda f:V((20,1.75,.25))+shake(f*1.2,.25,3))); return 42
def cheese_end(st,pv):
    sd=V((-.5,-.8,.42)); sun(sd,4.6); stars(.4,.012,res=pv); backdrop(sd,(30000,150000,-20000)); q=cheese.Siege(-70,jets=60); st.each.append(q.set); c=cam(25); st.move(c,track(c,lambda f:V((-10,-30,7))+V((.13,.10,-.03))*f,lambda f:V((3,3,-.5)))); return 62
# --- peace -----------------------------------------------------------------------------------------------------------
def asteroid(n=900,seed=5):
    """Ground of an asteroid: craters, ridges, and a horizon that bends away after a kilometre."""
    from scipy.ndimage import zoom; r=np.random.default_rng(seed); k=np.linspace(-1,1,n); ax=np.sign(k)*(np.abs(k)**2.2)*2600+k*260; X,Y=np.meshgrid(ax,ax); Z=-(X**2+Y**2)/(2*2600.)
    def noise(scale,sd):
        q=np.random.default_rng(sd).normal(size=(64,64)); q=np.pad(q,((0,1),(0,1)),'wrap'); u,v=(X/scale)%64,(Y/scale)%64; i,j=u.astype(int),v.astype(int); a,b=u-i,v-j; a,b=a*a*(3-2*a),b*b*(3-2*b); return (q[j,i]*(1-a)+q[j,i+1]*a)*(1-b)+(q[j+1,i]*(1-a)+q[j+1,i+1]*a)*b
    D=np.hypot(X,Y); flat=np.clip((D-215)/330,0,1); flat=flat*flat*(3-2*flat)
    for s_,a in((900,95),(380,38),(150,13),(60,4.6),(24,1.7),(10,.6),(4.2,.24),(1.8,.10)): Z+=noise(s_,int(s_*10))*a*(flat if s_>20 else .5+.5*flat)
    for i in range(330):
        R=8*(r.random()**-.62); R=min(R,420); a=r.random()*6.28; d=r.uniform(70,2500)*(.3+.7*r.random()); cx,cy=d*math.cos(a),d*math.sin(a)
        if d<R*1.3+215: continue
        q=np.hypot(X-cx,Y-cy)/R; Z+=R*.21*np.where(q<1,(q**2-1)*.9+.18,.18*np.exp(-(q-1)*3.4))
    v=np.stack([X,Y,Z],-1).reshape(-1,3); i,j=np.meshgrid(np.arange(n-1),np.arange(n-1)); q=(j*n+i).ravel(); F=np.stack([q,q+1,q+n+1,q+n],1).ravel().astype(np.int32); me=bpy.data.meshes.new('ground'); me.vertices.add(len(v)); me.vertices.foreach_set('co',v.astype(np.float32).ravel()); me.loops.add(len(F)); me.loops.foreach_set('vertex_index',F); me.polygons.add(len(F)//4); me.polygons.foreach_set('loop_start',np.arange(0,len(F),4,dtype=np.int32)); me.polygons.foreach_set('use_smooth',np.ones(len(F)//4,bool)); me.update(calc_edges=True); o=link(bpy.data.objects.new('ground',me))
    m,g,out=mat('ground'); ob=g('ShaderNodeTexCoord').outputs['Object']; n1=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':.02,'Detail':12,'Roughness':.66}).outputs[0]; n2=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':1.1,'Detail':9,'Roughness':.7}).outputs[0]; vo=g('ShaderNodeTexVoronoi',{'Vector':ob,'Scale':.55}).outputs[0]
    c=g.mix(g.ramp(n1,[(.35,(0,0,0)),(.66,(1,1,1))]),(.17,.145,.125,1),(.36,.32,.28,1)); bp=g('ShaderNodeBump',{'Strength':1,'Distance':.5,'Height':g.m('SUBTRACT',n2,g.m('MULTIPLY',vo,.22))}); g.put(out.inputs[0],g('ShaderNodeBsdfDiffuse',{'Color':g.mix(1,c,g.ramp(n2,[(.3,(.7,)*3),(.7,(1.2,)*3)]),'MULTIPLY'),'Roughness':1,'Normal':bp.outputs[0]})); me.materials.append(m)
    def high(x,y):
        a=np.abs(ax-x).argmin(); b=np.abs(ax-y).argmin(); return float(Z[b,a])
    rk=[]
    for s_ in range(4): b=sphere('rock',1,(0,0,0),28); co=np.array([v.co[:] for v in b.data.vertices]); w=r.normal(size=(7,3)); w/=np.linalg.norm(w,axis=1,keepdims=True); k=1+sum(.16*np.sin(co@a*(2+i*1.3)+i) for i,a in enumerate(w)); k=np.minimum(k,1/np.maximum((co@w.T).max(1),.72)); b.data.vertices.foreach_set('co',(co*k[:,None]*(1,.8,.7)).astype(np.float32).ravel()); b.data.materials.append(m); rk.append(b.data); bpy.data.objects.remove(b)
    for i in range(1500):
        d=18+560*r.random()**1.5; a=r.random()*6.28; x,y=d*math.cos(a),d*math.sin(a); S=min(.28*(r.random()**-.62),9)
        if d<92 and S>.7: continue
        o=link(bpy.data.objects.new('rock',rk[i%4])); o.location=(x,y,high(x,y)+S*.15); o.scale=(S,)*3; o.rotation_euler=tuple(r.random(3)*6.28)
    return high
def legs(o,z=-33,r=13):
    b=Boxes()
    for i in range(4): a=math.pi/4+i*math.pi/2; c,s_=math.cos(a),math.sin(a); b.tube((c*6,s_*6,z+22),(c*r,s_*r,z),.7,.45,'steel',10); b.tube((c*6,s_*6,z+10),(c*r*.95,s_*r*.95,z+2),.35,.3,'dark',8); b.tube((c*r,s_*r,z),(c*r,s_*r,z-.6),2.2,2.5,'dark',14)
    l=link(bpy.data.objects.new('legs',b.done('legs'))); l.parent=o; return l
def foot(kind): m=model(kind); return min(v.co.z for v in m.vertices)
def landing(st,pv):
    sd=V((-.80,-.28,.36)); sun(sd,6); stars(.55,.02,res=pv); high=asteroid(); s=Ship('heron',(.85,.82,.78),lit=True); z0=foot('heron')-4; legs(s.o,z0,15); g0=high(0,0)
    zz=lambda f:g0-z0+.6+105*(1-smooth(-45,84,f))**1.25; st.move(s.o,lambda f:(V((0,0,zz(f))),turn((0,0,1),(.5,-.8,0)))); pw=lambda f:.42*(1-smooth(82,88,f)); st.each.append(lambda f:s.burn(pw(f),f)); r=np.random.default_rng(4); n=5200; t0=r.uniform(6,88,n); a=r.random(n)*6.283; el=np.abs(r.normal(size=n))*.10+.015; v=r.uniform(26,90,n); d=np.stack([np.cos(a)*np.cos(el),np.sin(a)*np.cos(el),np.sin(el)],1); sz=r.uniform(.03,.16,n); q=Streaks('dust'); m,g,o=mat('dust'); g.put(o.inputs[0],g('ShaderNodeBsdfDiffuse',{'Color':(.42,.36,.31,1)})); q.me.materials.clear(); q.me.materials.append(m); k=np.array([1-smooth(6,60,zz(t)+z0-g0) for t in t0]); use=r.random(n)<k
    def dust(f): a=(f-t0)/FPS; on=(a>0)&(a<5)&use; p=np.array([0,0,g0+.3])+d[on]*(v[on]*a[on]+9)[:,None]; q.set(p,p+d[on]*(v[on]*.035)[:,None],sz[on],np.ones((on.sum(),3)))
    st.each.append(dust); c=cam(21); st.move(c,track(c,lambda f:V((74,-128,high(74,-128)+26))+V((-.16,.08,-.12))*f,lambda f:V((0,0,lerp(44,g0+24,smooth(0,90,f)))))); return 100
def settlement(high):
    """Parts of the works with the time at which they stand."""
    P=[]; R=random.Random(12)
    def add(fn,x,y,t,rot=0): b=Boxes(); fn(b); P.append((b.done('part'),V((x,y,high(x,y))),t,rot))
    def rig(b):
        for a in range(4): c,s_=(-1,1)[a%2]*5,(-1,1)[a//2]*5; b.tube((c,s_,-1),(c*.25,s_*.25,30),.4,.28,'orange',8)
        for z in(4,10,16,22): w=5*(1-z/40); [b.box(p,d,'steel') for p,d in(((0,w,z),(2*w,.25,.25)),((0,-w,z),(2*w,.25,.25)),((w,0,z),(.25,2*w,.25)),((-w,0,z),(.25,2*w,.25)))]
        b.tube((0,0,-2),(0,0,34),.55,.55,'steel',10); b.box((0,0,31),(4,4,3),'dark'); b.box((0,0,33.2),(.8,.8,.8),'red'); b.box((7,0,2),(5,6,4),'hull'); b.box((7,-3.1,2.4),(3,.15,.7),'window')
    def tank(b): b.tube((0,0,2),(0,0,13),6,6,'shell',28); b.tube((0,0,13),(0,0,15.5),6,2.4,'shell',28); [b.tube((0,0,z),(0,0,z+.35),6.2,6.2,'steel',28) for z in(2,6,10)]; [b.tube((4*math.cos(a),4*math.sin(a),-2),(4*math.cos(a),4*math.sin(a),2),.4,.4,'dark',8) for a in(0,1.57,3.14,4.71)]; b.box((0,-6.3,7),(2,.3,1),'orange')
    def hall(b): b.box((0,0,4),(38,17,10),'hull'); b.box((0,0,9.6),(36,13,1.6),'dark'); [b.box((x,-8.7,3),(4,.25,1.1),'window') for x in range(-16,17,6)]; [b.box((x,-8.7,6.4),(4,.25,1.1),'window') for x in range(-16,17,6)]; [b.tube((x,4,9),(x,4,15),.9,.9,'steel',12) for x in(-10,0,10)]; b.box((19.2,0,3),(.4,8,6),'orange'); b.box((0,0,10.6),(20,2,.3),'lamp')
    def dome(b):
        for k in range(7): a0,a1=k*math.pi/14,(k+1)*math.pi/14; b.tube((0,0,15*math.sin(a0)),(0,0,15*math.sin(a1)),15*math.cos(a0),15*math.cos(a1),'window' if k in(1,3) else 'shell',40,False)
        b.tube((0,0,-3),(0,0,.4),16,16,'dark',40)
    def pad(b): b.tube((0,0,-5),(0,0,.5),23,23,'dark',48); b.tube((0,0,.5),(0,0,.62),19,19,'steel',48); [b.box((21.5*math.cos(a),21.5*math.sin(a),.9),(.8,.8,.5),'lamp') for a in np.arange(0,6.28,.3927)]; b.box((0,0,.66),(12,1.6,.06),'orange'); b.box((0,0,.67),(1.6,12,.06),'orange')
    def mast(b): b.tube((0,0,-1),(0,0,15),.3,.2,'steel',8); b.box((0,0,15),(3.4,.6,.7),'lamp')
    def belt(b): [b.box((x,0,6.5-abs(x)*.02),(9.6,2.4,.9),'steel') for x in range(-40,41,10)]; [b.box((x,0,2.8),(.5,2.,7),'dark') for x in range(-40,41,10)]; [b.box((x,1.3,7.3),(.5,.2,.2),'lamp') for x in range(-44,45,4)]
    def sol(b): [b.box((x,y,4),(13,6,.25),'solar',turn=Quaternion((1,0,0),.6)) for x in(-15,0,15) for y in(-9,0,9)]; [b.tube((x,y,-1),(x,y,4),.25,.25,'steel',6) for x in(-15,0,15) for y in(-9,0,9)]
    add(mast,24,-20,4); add(rig,-58,46,8,.4); add(hall,38,34,16,-.2); add(tank,-26,70,22); add(tank,-11,78,25); add(tank,4,84,28); add(mast,-34,-2,18); add(dome,86,14,34); add(pad,-98,-4,38); add(rig,-118,100,42,1.); add(hall,70,92,46,.35); add(belt,-82,74,50,.72); add(rig,-176,64,54,.2); add(sol,128,62,58,.3); add(dome,124,-28,60); add(hall,18,132,64,-.5); add(pad,-176,-38,70); add(rig,-214,150,74,.6); add(hall,-70,150,78,.3); add(tank,-26,160,80); add(tank,-8,168,82); add(dome,60,178,86); add(rig,-20,236,90,.1); add(hall,130,150,92,.8); add(belt,-150,120,88,.9); add(rig,170,210,98,.5); add(pad,196,40,100); add(hall,-240,40,104,1.2)
    for i in range(44):
        for _ in range(60):
            a=R.random()*6.28; d=R.uniform(105,330); x,y=d*math.cos(a),d*math.sin(a)+50
            if y>-95 and all((p-V((x,y,p.z))).length>46 for _,p,_,_ in P): add(R.choice((hall,hall,dome,tank,tank,rig,sol)),x,y,62+i*2.0,R.uniform(-.6,.6)); break
    for i in range(26): a=R.random()*6.28; d=R.uniform(50,230); add(mast,d*math.cos(a),abs(d*math.sin(a))-10,R.uniform(20,110))
    return P
def growth(st,pv):
    """Weeks in seven seconds: shadows sweep, stars turn, and out of one lamp comes a town."""
    N=164; stars(.5,.02,res=pv); high=asteroid(); S=sun((0,0,1),5); w=bpy.context.scene.world.node_tree; mp=[n for n in w.nodes if n.type=='MAPPING'][0]
    def sky(f): a=2.3+f*.047; S.rotation_quaternion=V((math.cos(a),-.55,.34+.44*math.sin(a))).normalized().to_track_quat('Z','Y'); S.data.energy=6*smooth(-.08,.06,.34+.44*math.sin(a)); mp.inputs['Rotation'].default_value=(.3,f*.012,f*.004)
    st.each.append(sky)
    for me,p,t,rot in settlement(high):
        o=link(bpy.data.objects.new('part',me)); o.color=(.72,.70,.66,1); q=Quaternion((0,0,1),rot); o.rotation_mode='QUATERNION'; o.location=p; o.rotation_quaternion=q
        def up(f,o=o,t=t): k=(f-t)/9; o.hide_render=k<=0; e=min(max(k,0),1); e=1-(1-e)**3; o.scale=(.75+.25*e,.75+.25*e,max(.02,e))
        st.each.append(up)
    h=Ship('heron',(.85,.82,.78)); z0=foot('heron')-4; legs(h.o,z0,15); h.o.location=(0,0,high(0,0)-z0+.6); h.o.rotation_quaternion=turn((0,0,1),(.5,-.8,0))
    fr=[]
    for i,(x,y,t,d) in enumerate(((-98,-4,66,1),(-176,-38,84,-1),(-98,-4,98,-1),(196,40,112,1),(-176,-38,118,1),(-98,-4,130,1),(196,40,140,-1),(-176,-38,148,-1))):
        x_=Ship(('albatross','heron','kestrel')[i%3],(.8,.78,.74),lit=i<4); zf=foot(('albatross','heron','kestrel')[i%3]); base=V((x,y,high(x,y)+1.5-zf)); fr.append((x_,base,t,d,i)); st.move(x_.o,lambda f,b=base,t=t,d=d,i=i:(lambda k:(b+V((6*k*k*(1 if i%2 else -1),10*k*k,70*k*k)),turn((.10*k*(1 if i%2 else -1),.1*k,1),(.5,-.8,0))))(max(0,(f-t)*d/9 if d>0 else (t+18-f)/9)))
    def ships(f):
        for x_,b,t,d,i in fr: k=(f-t)*d/9 if d>0 else (t+18-f)/9; on=(-14<f-t<40) if d>0 else (-22<f-t<32); x_.o.hide_render=not on; x_.burn((.8 if k>0 else 0) if on else 0,f)
    st.each.append(ships); c=cam(22); st.move(c,track(c,lambda f:V((58,-115,high(58,-115)+15)).lerp(V((-70,-330,235)),smooth(6,160,f)),lambda f:V((-4,20,high(0,0)+24)).lerp(V((-15,70,-15)),smooth(6,160,f)))); return N
def saturn(st,pv):
    sd=V((.82,-.34,.30)).normalized(); R=20500; at=V((13000,76000,5500)); tilt=Quaternion((0,1,0),math.radians(-17))@Quaternion((1,0,0),math.radians(17)); planet('saturn','saturn.jpg',R,at,tilt,sharpen=lambda g,t:g.mix(1,t,(1.15,1.0,.82,1),'MULTIPLY')); rings(R,at,tilt); sun(sd,6,color=(1,.95,.88)); stars(.5,.02,res=pv); n=V((-.93,.33,.08)).normalized(); a=Ship('albatross',(.85,.84,.82),lit=True); st.move(a.o,lambda f:(V((-95,560,-62))+n*f*1.25,turn(n,(.1,-.25,1)))); st.each.append(lambda f:a.burn(.5,f)); R_=random.Random(5)
    for i in range(11): x=Ship(R_.choice(('albatross','kestrel')),(.8,.79,.77),flames=('core','veil')); off=V((-95,560,-62))-n*(190+i*(150+22*i))+V((R_.uniform(-14,14),R_.uniform(-20,20)+i*26,R_.uniform(-9,9)+i*1.5)); st.move(x.o,lambda f,off=off:(off+n*f*1.25,turn(n,(.1,-.25,1)))); st.each.append(lambda f,x=x:x.burn(.55,f))
    c=cam(28); st.move(c,track(c,lambda f:V((30,0,-14))+V((-.75,.75,.34))*f,lambda f:V((62,330,2))+V((-.95,.75,.20))*f)); return 116
def title(st,pv):
    """The Sun goes behind a planet; only the ring of its air is left."""
    R=63710; sd=V((0,1,0)); D=330000; sun(sd,4); sunball(sd,4e6,1400); stars(.55,.03,res=pv); o=sphere('dark',R,(0,D,0),512); m,g,out=mat('dark'); g.put(out.inputs[0],g('ShaderNodeBsdfDiffuse',{'Color':(.004,.005,.008,1)})); o.data.materials.append(m); atmosphere(R,(0,D,0),sd,color=(.5,.65,1),dusk=(1.,.5,.22),power=1.5,H=.0062,top=.03,ring=(1,.80,.60,1)); c=cam(38)
    st.move(c,lambda f:(lambda p:(p,look(p,(0,D,0))))(V((lerp(-69000,0,smooth(-4,112,f)),0,lerp(20000,0,smooth(-4,112,f)))))); return 168
ORDER=['sunrise','station','ignition','moonbase','fleets','formation','bridge_wide','bridge_face','bridge_burn','flip','chaos_wide','chaos_in','cheese_out','cheese_in','cheese_end','breakup','landing','growth','saturn','title']
if __name__=='__main__':
    import argparse; p=argparse.ArgumentParser(); p.add_argument('shot'); p.add_argument('--w',type=int,default=640); p.add_argument('--spp',type=int,default=8); p.add_argument('--step',type=int,default=2); p.add_argument('--frames',default=''); p.add_argument('--a',type=int,default=0); p.add_argument('--b',type=int,default=99999); p.add_argument('--out',default='pre'); p.add_argument('--sky',type=int,default=4096); a=p.parse_args()
    s=reset(a.w,round(a.w*804/1920/2)*2,a.spp); s.render.use_motion_blur=True; s.render.motion_blur_shutter=.5; st=Stage(); t=time.time(); n=globals()[a.shot](st,a.sky); d=f'{ROOT}{a.out}/{a.shot}/'; os.makedirs(d,exist_ok=True); open(d+'n','w').write(str(n)); fs=[int(x) for x in a.frames.split(',')] if a.frames else range(a.a,min(n,a.b),a.step); print('BUILD',a.shot,n,round(time.time()-t,1),flush=True); t=time.time(); k=0
    for f in fs:
        if os.path.exists(d+f'{f:04d}.exr') and not a.frames: continue
        st.go(f); still(d+f'{f:04d}.exr'); k+=1
    print('DONE',a.shot,k,'pictures',round((time.time()-t)/max(k,1),2),'s each',flush=True)
