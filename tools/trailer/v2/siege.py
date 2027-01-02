"""The great ship under fire: its real hull with rooms behind it, its own guns at work, and holes that go through as far as the shot went."""
import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); from shots4 import *; from arms import _flash,_P; import cheese,warship
KX,KZ,LX,LZ=cheese.KX,cheese.KZ,cheese.LX,cheese.LZ; CX,Y0,CZ=24.,-13.2,0.
LINE=V((KX,-1,KZ)).normalized() # where the fire comes from: ahead, a little above, our side
def pierce(m,holes):
    """The same surface with holes: everything on one line of fire is open at the same moment."""
    key='P_'+m.name
    if key in bpy.data.materials: return bpy.data.materials[key]
    m=m.copy(); m.name=key; g=N(m.node_tree); out=[n for n in m.node_tree.nodes if n.type=='OUTPUT_MATERIAL'][0]; old=out.inputs[0].links[0].from_socket; x,y,z=g('ShaderNodeSeparateXYZ',{0:g('ShaderNodeTexCoord').outputs['Object']}).outputs; dep=g.m('MAXIMUM',g.m('SUBTRACT',y,Y0),0); u=g.m('DIVIDE',g.m('ADD',g.m('ADD',x,g.m('MULTIPLY',dep,KX)),LX/2-CX),LX); v=g.m('DIVIDE',g.m('ADD',g.m('ADD',z,g.m('MULTIPLY',dep,KZ)),LZ/2-CZ),LZ); uv=g('ShaderNodeCombineXYZ',{0:u,1:v}).outputs[0]
    D,B=[g('ShaderNodeSeparateColor',{0:g('ShaderNodeTexImage',{'Vector':uv},image=holes.im[i],extension='EXTEND',interpolation=k).outputs[0]}) for i,k in((0,'Linear'),(1,'Closest'))]; t=cheese.clocknode(g); hole=burn=hot=None
    for i,(deep,cool,wide,gl) in enumerate(((5.5,7,1.9,7),(99,14,1.6,14),(12,15,1.26,5))):
        on_=g.m('GREATER_THAN',t,B.outputs[i]); d=D.outputs[i]; lim=1. if i<2 else g.m('SUBTRACT',1,g.m('DIVIDE',dep,14)); near=g.m('LESS_THAN',dep,deep); h=g.m('MULTIPLY',g.m('MULTIPLY',on_,near),g.m('LESS_THAN',d,lim)); e=g.m('MULTIPLY',g.m('MULTIPLY',g.m('SUBTRACT',1,g.m('DIVIDE',g.m('SUBTRACT',d,lim),wide-1),clamp=True),near),on_); hh=g.m('MULTIPLY',g.m('MULTIPLY',g.m('POWER',e,3),g.m('MINIMUM',g.m('EXPONENT',g.m('DIVIDE',g.m('SUBTRACT',B.outputs[i],t),cool)),1)),gl)
        hole=h if hole is None else g.m('MAXIMUM',hole,h); burn=e if burn is None else g.m('MAXIMUM',burn,e); hot=hh if hot is None else g.m('ADD',hot,hh)
    sc=g('ShaderNodeBsdfPrincipled',{'Base Color':(.018,.016,.015,1),'Roughness':.75,'Metallic':.3}); ad=g('ShaderNodeAddShader',{0:g('ShaderNodeMixShader',{0:g.m('POWER',burn,1.6),1:old,2:sc.outputs[0]}).outputs[0],1:g('ShaderNodeEmission',{'Color':(1,.30,.06,1),'Strength':hot}).outputs[0]}); g.put(out.inputs[0],g('ShaderNodeMixShader',{0:hole,1:ad.outputs[0],2:g('ShaderNodeBsdfTransparent').outputs[0]})); return m
def rooms():
    """Decks lie across the way it is pushed. Near side only is furnished; x is up in there."""
    b=Boxes(); R=random.Random(7); r=12.0
    def deck(x0,h,mach=False):
        hangar=x0+h>-3.6 and x0<13.6
        for c,d in(((0,0),(9.9,23.8)),((-8.4,0),(7,10)),((8.4,0),(7,10)),((-6.9,0),(3.9,17)),((6.9,0),(3.9,17))):
            if not hangar: b.box((x0,*c),(.25,*d),'panelling')
        for z in(-8.6,-4.4,0,4.4,8.6):
            if hangar and abs(z)<6: continue
            w=5.6 if abs(z)>6 else 8; b.box((x0+h/2,-w/2-3.4,z),(h-.25,w-1,.16),'panelling')
        if not hangar: b.box((x0+h/2,-4,0),(h-.2,.18,20),'panelling'); b.box((x0+h/2,3.2,0),(h-.2,.18,20),'panelling')
        for z in(-6.5,-2.2,2.2,6.5):
            if hangar and abs(z)<6: continue
            y=-9.2 if abs(z)<4 else -7.2; b.box((x0+h-.17,y,z),(.07,1.5,2.4),'lamp')
            for _ in range(3): k=R.uniform(.5,h*.8); b.box((x0+.13+k/2,R.uniform(y-1.2,-4.8),z+R.uniform(-1.6,1.6)),(k,R.uniform(.4,1.5),R.uniform(.4,1.7)),R.choice(('dark','steel','orange','hull','steel')))
            if mach: [b.tube((x0+.2,y+q,z+1.3),(x0+h-.2,y+q,z+1.3),.18,.18,R.choice(('steel','orange')),10) for q in(0,.7)]
        for k in range(5): z=R.uniform(-9,9); hangar or b.tube((x0+.2,-11.1,z),(x0+h-.2,-11.1,z),.09,.09,R.choice(('steel','orange','dark')),8)
    x=-25.; 
    while x<28: deck(x,3.3); x+=3.3
    x=42.
    while x<74: deck(x,4.,True); x+=4.
    return b
class Siege3:
    """t = f + T. Fire control, holes, air, loose things, lamps."""
    def __init__(s,st,T=0,jets=80,fight=True):
        s.T=T; s.st=st; P_=lambda t:(V((0,0,0)),Quaternion()); O=s.O=warship.warship(aim=(0,0,0,0)); s.hull=O['hull']; s.tree=bvh(s.hull); hs=s.holes=cheese.Holes(4); R=np.random.default_rng(3); pts=[]
        def row(x0,z0,x1,z1,t0,t1,n): # a burst walks over the hull
            for i in range(n): q=i/n; pts.append((0,x0+(x1-x0)*q+R.normal()*.9,z0+(z1-z0)*q+R.normal()*.7,R.uniform(.10,.24),t0+(t1-t0)*q))
        row(74,5,44,-4,20,40,46); row(30,-7,-24,4,34,62,66); row(-22,8,26,6,58,84,56); row(70,-5,20,2,66,90,44)
        pts+=[(1,x,z,r,t) for x,z,r,t in((56,2.,.75,30),(-8,-7.,.85,43),(21,3.5,.8,52),(64,-3.5,.9,60),(-17,1.5,.9,68),(26,-4.5,.8,76),(48,5.,.85,84))]; pts+=[(2,53,-1.5,3.3,47),(2,18.5,-2.5,3.9,70)]
        for k,x,z,r,t in pts: hs.add(k,x-CX,z,r,t+T)
        hs.images()
        for m in s.hull.data.materials: pass
        [s.hull.data.materials.__setitem__(i,pierce(m,hs)) for i,m in enumerate(list(s.hull.data.materials))]
        b=rooms(); own=lambda n:pierce(cheese.roomlight(n) or (cheese.wall() if n=='panelling' else material(n)),hs); me=b.done('rooms',own); s.rooms=link(bpy.data.objects.new('rooms',me)); s.rooms.color=(.6,.6,.62,1)
        s.at=lambda x,z:(lambda h:h[0] if h[0] is not None and h[0].y<-4 else None)(s.tree.ray_cast(V((x,-40,z))+V((0,0,0)),V((0,1,0))))
        s.good=keep=[(k,x+CX,z,r,t) for k,x,z,r,t in hs.list]; s.sp=Sparks(5); s.rd=Rounds(); s.bl=[]; good=[]
        src=V((CX,0,0))+LINE*1500
        for k,x,z,r,t in keep:
            e=s.at(x,z)
            if e is None: continue
            good.append((k,x,z,r,t)); s.sp.burst(e+V((0,-.2,0)),t,(6,45,190)[k],(45,80,105)[k],(.1,-1,0),.8,(.022,.035,.05)[k],(14,26,40)[k],(24,40,42)[k]); L=(src-e).length; sp=(1500,9000)[k>0]; t0=t-L/sp*FPS
            if k<2: s.rd.stream(lambda _:src,lambda _,e=e:e,t0,t0+.05,1,sp,0,(PALE,(40,36,30))[k],(.05,.08)[k],(.22,.35)[k],L/sp*FPS,seed=int(x*7)%99)
            else: s.bl.append(Blast(e+V((0,-2,0)),t,8,seed=int(x))); chunks(st,e,t,26,26,size=2.,col=(.62,.63,.64),d=(0.1,-1,0),seed=int(x))
            if k==1: # comes out on the far side and takes more with it
                q=s.tree.ray_cast(V((x-26*KX,40,z-26*KZ)),V((0,-1,0)))[0]; q is not None and s.sp.burst(q,t,160,110,(-.2,1,0),.7,.06,34,40); chunks(st,e,t,5,20,size=1.,col=(.62,.63,.64),d=(.1,-1,0),seed=int(x)+1)
        s.holes2=type('H',(),{})(); s.holes2.list=good; s.air=cheese.Air(s.holes2,limit=jets)
        for o,*_ in s.air.h: o.location=s.at(o.location.x,o.location.z)+V((0,-.1,0))
        ys=np.array([(lambda h:h.y if h else -12.9)(s.at(x,z)) for x,_,z in s.air.p]); s.air.p[:,1]=ys-.1
        # what passes by above and below, and does no harm
        for i in range(9): z0=(-1)**i*(22+5*(i%4)); a0=-10+12*i+T; s.rd.stream(lambda t:src+V((0,0,30)),lambda t,z0=z0,i=i:V((CX+55*math.sin(t*.05+i*1.3),0,z0+5*math.sin(t*.13+i))),a0-20,a0+14,.5,1500,.0012,PALE,.05,.22,60,200+i)
        st.each.append(s.set); s.lights=[]
        for x,y,z in((-14,-7,2),(0,-8,9),(24,-8,-3),(50,-8,-2),(62,-8,3),(20,-8,5)): l=bpy.data.lights.new('room','POINT'); l.energy=0; l.color=(1,.82,.6); l.shadow_soft_size=.6; o=link(bpy.data.objects.new('room',l)); o.location=(x,y,z); s.lights.append(l)
        if fight: s.fight(P_)
        for k,o in O.items():
            if k=='rad1': s.tear(o,74+T)
    def fight(s,P_):
        """Main guns slew and fire; each point defence gun takes the missile it can see best."""
        st,T,O=s.st,s.T,s.O; foe=V((CX,0,0))+LINE*1500
        for n,(g_,lag) in enumerate((('gun0',0),('gun1',4),('gun2',7),('gun3',2))):
            o=O[g_]; base=o.rotation_quaternion.copy(); inv=base.inverted(); p=o.location.copy(); d=inv@(foe-p); az=math.atan2(d.y,d.x); s0=(.9 if n%2 else -.7); q=lambda t,base=base,az=az,s0=s0,lag=lag:base@Quaternion((0,0,1),az+s0*(1-smooth(2+lag,24+lag,t-T))); o.parent=None; shots=[26+lag+13*i+T for i in range(7)]
            st.move(o,lambda t,p=p,q=q:(p,q(t))); fl=link(_flash().copy()); fl.hide_render=False; fl.visible_shadow=False; l=bpy.data.lights.new('gf','POINT'); l.color=(1,.8,.55); l.shadow_soft_size=2; lo=link(bpy.data.objects.new('gf',l)); sc=1.32
            def muz(t,y,p=p,q=q): return p+q(t)@(V((16.6,y,1.5))*sc)
            def each(t,fl=fl,l=l,lo=lo,shots=shots,muz=muz,q=q):
                a=min([t-x for x in shots if t>=x] or [99]); i=int((t-T)//13)%2; y=(-1.05,1.05)[i]; fl.hide_render=bool(a>1.5); fl.location=muz(t,y); fl.rotation_mode='QUATERNION'; fl.rotation_quaternion=q(t); k=5.5*math.exp(-a*.7); fl.scale=(k*1.4,k,k); lo.location=muz(t,y)+V((0,0,1.)); l.energy=9e4*math.exp(-a*1.1) if a<6 else 0
            st.each.append(each)
            for i,t0 in enumerate(shots): y=(-1.05,1.05)[int((t0-T)//13)%2]; a=muz(t0,y); s.rd.stream(lambda _,a=a:a,lambda _,a=a,q=q,t0=t0:a+q(t0)@V((900,0,0)),t0,t0+.05,1,9000,0,(40,36,30),.07,.35,20); s.sp.burst(a,t0,40,60,tuple(q(t0)@V((1,0,0))),.5,.04,10,30)
        spots=[]
        for k in list(O):
            if k.startswith('foot'): o=O[k]; n=o.rotation_quaternion@V((0,0,1)); spots.append((o.location-n*.2,n)); bpy.data.objects.remove(o); b=O.pop('pdc'+k[4:]); bpy.data.objects.remove(b); O.pop(k)
        sw=s.sw=Swarm(st,1.35,36); R=random.Random(6); th=[]
        for i,(t,at) in enumerate(((14,(104,-74,34)),(24,(38,-86,44)),(33,(84,-62,-18)),(41,(120,-44,12)),(54,(70,-78,38)),(63,(12,-70,26)),(75,(64,-60,-20)),(88,(40,-58,30)),(102,(20,-60,20)))):
            e=V(at); q=homing(e+V((820+R.uniform(0,300),R.uniform(-330,120),R.uniform(120,620))),e,t-58+T,t+T,46,i+9,1.15); sw.add(q,t-58+T,t+T); kill(st,s.bl2 if hasattr(s,'bl2') else [],s.sp,q,t+T,9+3*R.random(),i+60,90); th.append((t-17+T,t+T,q))
        for i,t in enumerate((47,70)): e=s.at(*((53,-1.5),(18.5,-2.5))[i]); q=homing(e+LINE*1100+V((200,0,-160+300*i)),e,t-50+T,t+T,30,i+30,1.3); sw.add(q,t-50+T,t+T)
        _,done=battery(st,s.hull,P_,spots,th,s.rd,1.18,3,.05,seed=300,every=.3,speed=1250,spread=.0042,r=.05); print('ENGAGED',len(spots),len(done),flush=True); collide(s.rd,[(s.hull,P_,150)] if 0 else [],s.sp)
        cells=[k for k in O['cells'] if k[0]<0]; tgt=foe
        for i,key in enumerate(((-1,1,-1),(-1,4,1),(-1,2,0),(-1,3,0))):
            if key not in O['cells']: key=cells[(i*5)%len(cells)]
            p,n=O['cells'][key]; t0=4+i*11+T; ign=t0+8
            def path(t,p=p,n=n,t0=t0,ign=ign,i=i): x=max(0,t-t0); y_=max(0,t-ign); d=(tgt-p).normalized(); w=smooth(0,18,y_); return p+n*(1.1*x-1)+(n*(1-w)*.5+d*w+V((0,0,.25))*(1-w))*(.085*y_*y_)
            sw.add(path,t0,300+T,ign,scale=1.3)
    def tear(s,o,t0):
        """A slug cuts a radiator: the outer part drifts off, hot liquid sprays out as drops."""
        import bmesh
        H=19.; M0=o.matrix_world.copy() if o.parent is None else s.hull.matrix_world@o.matrix_parent_inverse@Matrix.LocRotScale(o.location,o.rotation_quaternion,o.scale); q=link(o.copy()); q.data=o.data.copy(); q.parent=None; R=random.Random(4)
        for x,sg in((o,1),(q,-1)):
            x.data=x.data.copy(); b=bmesh.new(); b.from_mesh(x.data); ge=b.verts[:]+b.edges[:]+b.faces[:]; bmesh.ops.bisect_plane(b,geom=ge,plane_co=(0,0,H),plane_no=V((.18,0,1)).normalized(),clear_outer=sg>0,clear_inner=sg<0); b.to_mesh(x.data); b.free()
        L,Q,_=M0.decompose(); mid=L+Q@V((-6,0,H+8)); off=Q.inverted()@(mid-L); k=V((.5,.3,.8)).normalized(); st=s.st; st.move(q,lambda f:(lambda g:(lambda Z:(mid+V((-.16,-.10,.13))*g-Z@(Q@off),Z@Q))(Quaternion(k,.011*g)))(max(0,f-t0))); cut=L+Q@V((-4,0,H)); s.sp.burst(cut,t0,500,70,tuple(Q@V((0,0,1))),1.6,.07,46,40)
        for i in range(14): s.sp.burst(cut+Q@V((R.uniform(-8,6),0,0)),t0+i*3,60,13,tuple(Q@V((0,0,1))),.9,.10,70,16)
        chunks(st,cut,t0,16,18,size=1.6,col=(.08,.08,.08),seed=5)
    def set(s,f):
        for c in cheese.CLOCK: c.default_value=f
        a=f-s.T; fl=1 if a<47 else (.15 if math.sin(a*2.7)+math.sin(a*1.3)>.2 else .9) if a<96 else .12*(math.sin(a*1.9)+math.sin(a*.7)>1.2)
        for v,p in cheese.POWER: v.default_value=p*max(fl,.01)
        for l in s.lights: l.energy=260*max(fl,.10)
        s.air.set(f); s.sp.at(f); s.rd.at(f); [b.set(f) for b in s.bl]
def flames(st,p=1.,k=1.):
    F=[]
    for y,z,r in((0,0,4.9),(-7.,6.,3.5),(7.,6.,3.5),(-7.,-6.,3.5),(7.,-6.,3.5)):
        for n in('core','veil'): o=link(bpy.data.objects.new('fl',flamemesh(n))); o.location=(-95.5-r*2.8,y,z); o.rotation_mode='QUATERNION'; o.rotation_quaternion=V((1,0,0)).to_track_quat('Z','Y'); o.scale=(r*30*k,)*3; o.visible_shadow=False; o.visible_diffuse=False; F.append(o)
    st.each.append(lambda f:[setattr(o,'color',(p*(1+.1*math.sin(f*2.3+i)),(f*.013+i*.37)%1,0,1)) for i,o in enumerate(F)])
def around(st,pv): sd=V((-.62,-.62,.48)); sun(sd,5.2); stars(.4,.012,res=pv); fill((.6,-.8,.05),.8); return sd
def siege_out(st,pv):
    sd=around(st,pv); backdrop(sd,(-20000,150000,-30000)); install(); q=Siege3(st); flames(st); sides(st,[(((-300,1700,150),(1,.1,0),PC,(('dread',3),('albatross',4),('heron',9)),31),dict(spread=(900,300,330),speed=70,power=1.))])
    c=cam(24); st.move(c,track(c,lambda f:V((158,-150,62)).lerp(V((52,-56,15)),smooth(-14,98,f))+shake(f,.16),lambda f:V((18,0,2)).lerp(V((18,0,-1)),smooth(0,96,f)))); return 104
def siege_end(st,pv):
    sd=around(st,pv); backdrop(sd,(30000,150000,-20000)); q=Siege3(st,-76,jets=70,fight=False); c=cam(24); st.move(c,track(c,lambda f:V((-2,-46,13))+V((.34,.12,-.05))*f+shake(f,.1),lambda f:V((24,0,0))+V((.26,0,-.01))*f)); return 62
def cutmesh(o,x0,keep):
    """One half of a part, torn along a jagged edge at x0 (own axes)."""
    import bmesh
    R=random.Random(8); b=bmesh.new(); b.from_mesh(o.data); jag=lambda y,z:x0+1.1*math.sin(y*1.3+z*.7)+.8*math.sin(z*2.1-y)+.5*math.sin(y*4.1+z*3.3); dead=[f for f in b.faces if ((lambda c:c.x-jag(c.y,c.z))(f.calc_center_median())>0)!=(keep>0)]; bmesh.ops.delete(b,geom=dead,context='FACES'); q=o.data.copy(); b.to_mesh(q); b.free(); return q
def breakup(st,pv):
    """The neck between crew and weapons gives way; the halves turn apart, each by what it got."""
    sd=around(st,pv); backdrop(sd,(60000,130000,-50000)); install(); q=Siege3(st,-96,jets=40,fight=False); O=q.O; NX=36.5; T=14; ax=V((1,.22,.05)).normalized(); Q0=V((1,0,0)).rotation_difference(ax); R=random.Random(3); mid=Q0@V((NX,0,0))
    parts={1:[],-1:[]}; bpy.context.view_layer.update()
    for k,o in list(O.items()):
        if not hasattr(o,'type') or o.type!='MESH': continue
        if o is q.hull: continue
        parts[1 if o.matrix_world.translation.x>NX else -1].append((o,o.matrix_world.copy()))
    for o in(q.hull,q.rooms):
        for s_ in(1,-1): h=link(o.copy()); h.data=cutmesh(o,NX,s_); parts[s_].append((h,o.matrix_world.copy()))
        o.hide_render=True
    for o,*_ in q.air.h: o.location.z+=900
    for s_ in(1,-1):
        k=V((.10*s_,1,.28)).normalized(); w=s_*.0095
        def body(f,s_=s_,k=k,w=w): g=max(0,f-T); Z=Quaternion(k,w*g)@Q0; return mid-Z@V((NX,0,0))+ax*s_*g*.72+V((0,0,s_*.13*g)),Z
        for o,M in parts[s_]:
            l,r,_=M.decompose(); o.parent=None; st.move(o,lambda f,l=l,r=r,body=body:(lambda P,Z:(P+Z@l,Z@r))(*body(f)))
        g_=Boxes(); R2=random.Random(5+s_)
        for i in range(220): g_.box((NX+s_*abs(R2.gauss(0,3.2))-s_*1.5,R2.gauss(0,5),R2.gauss(0,5)),(R2.uniform(.4,5),R2.uniform(.2,1.8),R2.uniform(.15,1.4)),R2.choice(('dark','steel','orange','dark','steel')),turn=Quaternion((R2.random(),R2.random(),R2.random()),R2.random()*.9))
        for i in range(70): g_.box((NX+s_*abs(R2.gauss(0,2.5))-s_*1.,R2.gauss(0,5),R2.gauss(0,5)),(R2.uniform(.4,2.6),.16,.16),'ember',turn=Quaternion((R2.random(),R2.random(),R2.random()),R2.random()*3))
        x=link(bpy.data.objects.new('gut',g_.done('gut'+str(s_)))); st.move(x,body)
    sp=Sparks(8); bl=[Blast(mid+V((R.gauss(0,1),R.gauss(0,1)-.8,R.gauss(0,1)))*s_,t,z,seed=i) for i,(t,z,s_) in enumerate(((2,11,10),(7,15,11),(13,34,2),(17,22,16),(26,13,22)))]; sp.burst(mid,13,1100,95,size=.13,life=70,power=45); sp.burst(mid,2,260,60,size=.11,life=40,power=45)
    for i in range(6): chunks(st,mid+V((R.gauss(0,5),R.gauss(0,5),R.gauss(0,5))),12+i,26,42,size=3.4,col=(.60,.61,.62),seed=i)
    fl=[]; rd=Rounds(); src=mid+LINE*1500; [rd.stream(lambda t,i=i:src+V((0,0,60*i)),lambda t,i=i:mid+V((30*math.sin(t*.1+i),0,18*math.sin(t*.17+i*2))),-30,2,.5,1500,.004,PALE,.05,.2,56,i) for i in range(3)]
    sw=Swarm(st,1.35,36); [sw.add(homing(mid+V((900,-260+200*i,420-160*i)),mid+V((i*7-8,-9,0)),-58,2+i*5,40,i,1.2),-58,2+i*5) for i in range(3)]; st.each+=[b.set for b in bl]+[sp.at,rd.at]
    h=Ship('heron',(.85,.8,.74),lit=True); hp=lambda f:V((-215,-120,-58))+V((4.7,1.1,.45))*f; st.move(h.o,lambda f:(hp(f),turn((4.7,1.1,.45),(-.2,.5,1)))); st.each.append(lambda f:h.burn(1,f)); c=cam(25); st.move(c,track(c,lambda f:V((6,-206,-34))+V((.25,.25,.2))*f+shake(f,1.*smooth(13,15,f)*(1-smooth(20,46,f))),lambda f:V((34,8,0)))); return 80
if __name__=='__main__': main(globals())
