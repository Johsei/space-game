"""Inside the great ship while it is being shot to pieces: a passage, the crew on the run, holes with daylight in them, and a door that has to close."""
import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); import siege; from siege import *; from people import Person,facing,yup
W,H,L0,L1=1.30,2.45,-3.2,20.; YO=-W
def setup_holes():
    cheese.LX,cheese.LZ,cheese.PX=20.,5.,200.; siege.LX,siege.LZ=20.,5.; siege.CX,siege.Y0,siege.CZ=9.,-W-.45,1.25
def passage(h):
    """Walls in panels on ribs; along them what people need: rails, lamps, lines, lockers."""
    b=Build(); R=random.Random(4); S=1.6; n=int((L1-L0)/S)
    dec=lambda t,w,h_,c: b.mats.__setitem__(t,steel.decal(t,w,h_,fill=c,wear=.25)) or t
    for s_ in(-1,1):
        y=s_*W
        for i in range(n):
            x=L0+(i+.5)*S
            b.box((x,y+s_*.06,.62),(S-.03,.12,1.12),('boat2','boat2','mid')[R.randrange(3)],cut=0); b.box((x,y+s_*.06,1.72),(S-.03,.12,1.04),('boatl','boatl','smooth')[R.randrange(3)]); b.box((x,y+s_*.10,1.19),(S,.10,.05),'black')
            if R.random()<.45: b.box((x+R.uniform(-.3,.3),y-s_*.05,1.72+R.uniform(-.15,.15)),(R.uniform(.35,.8),.12,R.uniform(.3,.6)),R.choice(('boat2','slate','smooth')),cut=0); 
            if R.random()<.25: b.box((x,y-s_*.06,.55),(.9,.14,.7),'slate'); b.box((x+.3,y-s_*.135,.72),(.16,.02,.05),'metal')
            b.box((x,y-s_*.015,.10),(S-.1,.03,.035),'floorlight')
        b.box(((L0+L1)/2,y+s_*.34,1.25),(L1-L0,.06,2.7),'slate') # the skin behind the panels
        b.tube((L0,y-s_*.10,1.02),(L1,y-s_*.10,1.02),.022,.022,'yellow',10); [b.tube((x,y-s_*.10,1.02),(x,y,1.02),.016,.016,'metal',8) for x in np.arange(L0+.4,L1,1.6)]
    for i in range(n+1): # ribs all round, corners cut
        x=L0+i*S
        for s_ in(-1,1): b.box((x,s_*(W-.05),H/2),(.16,.16,H),'slate'); b.box((x,s_*(W-.24),H-.20),(.15,.60,.14),'slate',Quaternion((1,0,0),s_*.80))
        b.box((x,0,H-.03),(.16,2*W,.12),'slate')
        if i%3==1: b.box((x,0,H-.13),(.34,.20,.10),'beacon')
    b.box(((L0+L1)/2,0,-.06),(L1-L0,2*W+.3,.10),'black'); [b.box((L0+(i+.5)*.8,0,0),(.77,1.9,.03),'slate') for i in range(int((L1-L0)/.8))]; [b.box((L0+(i+.5)*.8,q,.02),(.5,.05,.02),'black') for i in range(int((L1-L0)/.8)) for q in np.linspace(-.8,.8,9)]
    b.box(((L0+L1)/2,0,H+.14),(L1-L0,2*W+.3,.10),'black')
    for y,z,r,m in((-.55,H-.10,.075,'smooth'),(-.34,H-.07,.04,'red_'),(-.20,H-.07,.03,'metal'),(.30,H-.08,.06,'metal'),(.50,H-.10,.09,'foil'),(.72,H-.09,.045,'yellow')): b.tube((L0,y,z),(L1,y,z),r,r,m,12)
    for i in range(n): i%2==0 and (b.box((L0+(i+.5)*S,-.02,H-.06),(1.1,.22,.05),'ceil'))
    b.quad((4.35,W-.035,1.80),(1.15,0,0),(0,0,.26),dec('DECK 7',1.15,.26,(38,44,54))); b.quad((9.9,W-.035,1.80),(1.5,0,0),(0,0,.20),dec('DAMAGE CONTROL',1.5,.20,(150,30,15))); b.quad((1.9,-W+.035,1.72),(-1.2,0,0),(0,0,.22),dec('FRAME 41',1.2,.22,(38,44,54)))
    for x,y in((3.2,W-.14),(12.2,W-.14)): b.lathe((x,y,.55),(0,0,1),[(0,.0),(0,.085),(.42,.085),(.50,.04),(.55,.03),(.55,0)],'red_',20); b.box((x,y+.08,.75),(.22,.05,.5),'slate')
    b.box((L1+.05,0,H/2),(.1,2*W+.4,H+.3),'slate'); EM=steel.EMIT; EM['floorlight']=((1,.16,.06),5.,0); EM['beacon']=((1,.10,.03),1.,0); EM['ceil']=((1,.92,.80),1.,0)
    return b
def door():
    """Frame stays, blade comes down."""
    f=Build()
    for s_ in(-1,1): f.box((0,s_*(W-.10),H/2),(.50,.34,H+.1),'slate',cut=.05); f.box((-.27,s_*(W-.12),H/2),(.03,.16,H-.2),'stripe')
    f.box((0,0,H+.02),(.50,2*W,.36),'slate'); f.box((-.27,0,H-.06),(.03,1.9,.13),'stripe'); f.box((0,0,.01),(.40,2*W,.05),'metal'); f.box((-.28,W-.10,1.30),(.05,.18,.30),'black'); f.box((-.31,W-.10,1.36),(.02,.12,.08),'red')
    m,g,o=mat('stripe'); x,y,z=g('ShaderNodeSeparateXYZ',{0:g('ShaderNodeTexCoord').outputs['Object']}).outputs; k=g.m('GREATER_THAN',g.m('FRACT',g.m('MULTIPLY',g.m('ADD',y,z),4.2)),.5); g.put(o.inputs[0],g('ShaderNodeBsdfPrincipled',{'Base Color':g.mix(k,(.02,.02,.02,1),(.62,.33,.02,1)),'Roughness':.5})); f.mats['stripe']=m
    F=f.done('doorframe',.012); d=Build(); d.mats['stripe']=m; y0=W-.28
    d.box((0,0,.62),(.14,2*y0,1.24),'boat2'); d.box((0,0,2.06),(.14,2*y0,.62),'boat2'); [d.box((0,s_*(y0-.30),1.5),(.14,.60,.52),'boat2') for s_ in(-1,1)]; [d.box((-.09,0,z),(.05,2*y0-.2,.07),'slate') for z in(.3,.75,2.0)]; d.box((-.085,0,.06),(.03,2*y0,.12),'stripe'); d.box((0,0,1.5),(.03,1.1,.52),'glassc')
    gm,g,o=mat('glassc'); g.put(o.inputs[0],g('ShaderNodeMixShader',{0:.10,1:g('ShaderNodeBsdfTransparent',{'Color':(.82,.90,.88,1)}).outputs[0],2:g('ShaderNodeBsdfGlossy',{'Roughness':.03}).outputs[0]})); d.mats['glassc']=gm; return F,d.done('blade',.012)
def inside(st,pv):
    setup_holes(); hs=cheese.Holes(6); R=np.random.default_rng(5); T1,T2=36,55
    for i in range(15): q=i/14; hs.add(0,13.2-7.4*q+R.normal()*.10-siege.CX,1.95-1.0*q+R.normal()*.10-1.25,R.uniform(.045,.085),T1+12*q) # one burst along the wall
    for i in range(10): q=i/9; hs.add(0,4.6+8*q+R.normal()*.1-siege.CX,.7+1.2*q+R.normal()*.1-1.25,R.uniform(.04,.08),66+9*q)
    hs.add(1,8.3-siege.CX,1.42-1.25,.36,T2); hs.add(2,10.6-siege.CX,1.2-1.25,.50,T2+7); hs.images()
    own=siege.pierce; b=passage(hs); o=b.done('passage',.012)
    # the picture of the holes is centred at z 1.25
    holesz(o,hs); F,blade=door(); sd=V((.30,-1,.30)).normalized(); sun(sd,26,.01); stars(.4,.012,res=pv); far=bpy.context.scene.world
    lamps=[]; ce=steel.skin('ceil')
    for x in(-2.4,.8,4.,7.2,10.4,13.6,16.8): l=area((x,0,H-.18),(x,0,0),.8,0,(1,.90,.76)); lamps.append((l,x))
    be=[]
    for i,x in enumerate((-1.6,3.2,8.,12.8,17.6)): l=bpy.data.lights.new('b','SPOT'); l.spot_size=1.5; l.spot_blend=.6; l.color=(1,.10,.03); l.shadow_soft_size=.06; x_=link(bpy.data.objects.new('b',l)); x_.location=(x,0,H-.26); x_.rotation_mode='QUATERNION'; be.append((l,x_,i))
    front=area((-2.6,.35,2.15),(0,-.1,1.1),.5,0,(1,.86,.70)); fred=area((-2.3,-.9,2.0),(0,.1,1.0),.3,0,(1,.12,.04))
    def light_(f):
        front.energy=10+26*smooth(96,106,f); fred.energy=22*(.5+.5*math.sin(f*.26))
        on_=1. if f<T1 else (1. if math.sin(f*2.9)+math.sin(f*1.1)>-.3 else .15) if f<T2 else (.45 if math.sin(f*2.3)+math.sin(f*.9)>1.0 else .0)
        for l,x in lamps: l.energy=24*on_*(1 if x<5 or f<T2 else .0)+(6 if x<2.5 else 0)
        for l,x_,i in be: a=f*.26+i*1.3; d=V((math.cos(a),math.sin(a),-.35)).normalized(); x_.rotation_quaternion=(-d).to_track_quat('Z','Y'); l.energy=130
        emit('ceil',9*on_+.2); emit('beacon',16)
    def emit(n,v):
        for m in bpy.data.materials:
            if m.name.endswith('skin_'+n):
                for q in m.node_tree.nodes:
                    if q.type=='BSDF_PRINCIPLED' and q.inputs['Emission Strength'].is_linked is False: q.inputs['Emission Strength'].default_value=v
                    elif q.type=='BSDF_PRINCIPLED' and q.inputs['Emission Color'].default_value[0]>.9:
                        for l in list(m.node_tree.links):
                            if l.to_socket==q.inputs['Emission Strength']: m.node_tree.links.remove(l)
                        q.inputs['Emission Strength'].default_value=v
    st.each.append(light_); st.each.append(lambda f:[setattr(c,'default_value',f) for c in cheese.CLOCK])
    drop_=lambda f:smooth(101,109,f)**1.5; st.move(blade,lambda f:(V((0,0,(H+.02)*(1-drop_(f)))),Quaternion()))
    # sparks where a round comes in and where it leaves; daylight stands in the dust as long as there is air
    sp=Sparks(5); BE=[]; line=V((-KX,1,-KZ)).normalized(); bm,g,out=mat('beam'); at_=g('ShaderNodeSeparateColor',{0:g('ShaderNodeObjectInfo').outputs['Color']}); geo=g('ShaderNodeNewGeometry'); fc=g.m('POWER',g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])),1.5); g.put(out.inputs[0],g('ShaderNodeAddShader',{0:g('ShaderNodeEmission',{'Color':(1,.95,.86,1),'Strength':g.m('MULTIPLY',fc,at_.outputs[0])}).outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]}))
    for k,x,z,r,t in hs.list:
        p=V((x+siege.CX,-W,z+1.25)); q=p+line*(2*W/line.y); sp.burst(p,t,(26,260,420)[k],(9,20,16)[k],(0,1,0),.9,(.006,.009,.010)[k],(9,20,26)[k],(26,40,40)[k]); k<2 and sp.burst(q,t,(16,160)[k],9,(0,-1,0),1.,.006,12,26)
        e=p-sd*(1.)*(2.2); bb=Build(); 
        me=bpy.data.meshes.new('beam'); u=sd.orthogonal().normalized(); v=sd.cross(u); n_=14; e=p-sd*2.3; me.from_pydata([tuple(c+(u*math.cos(a)+v*math.sin(a))*r*.9) for c in(p,e) for a in np.linspace(0,2*math.pi,n_+1)[:-1]],[],[(i,(i+1)%n_,n_+(i+1)%n_,n_+i) for i in range(n_)]); me.materials.append(bm); x_=link(bpy.data.objects.new('beam',me)); x_.visible_shadow=False; me.polygons.foreach_set('use_smooth',[True]*n_); BE.append((x_,t,k))
    st.each.append(sp.at); air=lambda f:1-.85*smooth(T2+4,90,f)
    def beams(f):
        for o_,t,k in BE: o_.hide_render=bool(f<t); o_.color=(float((.9,.55,.42)[k]*air(f)*(1+1.2*math.exp(-max(0,f-t)/5))),0,0,1)
    st.each.append(beams)
    # what is loose goes to the nearest big hole
    big=np.array([(8.3,-W,1.42),(10.6,-W,1.2)]); N_=2600; x0=R.uniform(-1,18,N_); A=np.stack([x0,R.uniform(-W+.1,W-.1,N_),R.uniform(.05,2.2,N_)],1); k=(np.abs(A[:,0]-8.3)>np.abs(A[:,0]-10.6)).astype(int); B_=big[k]+R.normal(size=(N_,3))*(.16,0,.16); t_=T2+R.uniform(0,38,N_)+.8*np.abs(A[:,0]-9); S=Streaks('draught'); m,g,o_=mat('bits'); g.put(o_.inputs[0],g('ShaderNodeBsdfDiffuse',{'Color':(.75,.74,.70,1)})); S.st=None; S.me.materials.clear(); S.me.materials.append(m); dur=np.maximum(7,2.2*np.linalg.norm(B_-A,axis=1)); rr=R.uniform(.003,.011,N_)
    def blow(f): a=(f-t_)/dur; on_=(a>-.0)&(a<1); q=np.clip(a[on_],0,1)[:,None]; P=lambda w:A[on_]+(B_[on_]-A[on_])*w**2.; S.set(P(q),P(np.minimum(1,q+.06)),rr[on_],np.ones((on_.sum(),3)))
    st.each.append(blow); q_=random.Random(8)
    for i in range(30): # things: cases, a tablet, a cup, panels off the wall
        bb=Build(); d=(q_.uniform(.06,.34),q_.uniform(.05,.26),q_.uniform(.02,.16)); bb.box((0,0,0),d,q_.choice(('boatl','slate','yellow','smooth','red_'))); ob=bb.done(f'thing{i}',.006); a=V((q_.uniform(2.,15),q_.uniform(-.9,.9),d[2]/2+.02)); tt=T2+q_.uniform(1,26); e=V(big[int(abs(a.x-8.3)>abs(a.x-10.6))])+V((q_.uniform(-.1,.1),-.5,q_.uniform(-.1,.1))); du=q_.uniform(9,18); ax=V((q_.random(),q_.random(),q_.random())).normalized(); w=q_.uniform(-.5,.5); st.move(ob,lambda f,a=a,e=e,tt=tt,du=du,ax=ax,w=w:(lambda u:(a.lerp(e,u**2)+V((0,0,.5*math.sin(math.pi*u))),Quaternion(ax,w*max(0,min(du,f-tt)))))(max(0,min(1,(f-tt)/du)))); st.each.append(lambda f,ob=ob,tt=tt,du=du:setattr(ob,'hide_render',bool(f>tt+du)))
    # the crew
    run=lambda p:p.rig.M['run']['stride']/(p.rig.M['run']['poses']/p.rig.M['run']['rate'])/FPS
    def runner(key,mark,x0,y,sp_,ph,hurt=0):
        p=Person(key,mark=mark,suited=True,fine=0); v=run(p)
        def path(f): # slower once the floor shakes and the wind pulls
            return x0-v*sp_*f if not hurt else x0-v*(sp_*min(f,T2)+.10*max(0,min(f,T2+13)-T2)+1.27*max(0,f-T2-13))
        st.move(p.root,lambda f:(V((path(f),y+(.24*smooth(T2,T2+8,f) if hurt else .0),0)),facing((-1,.10*math.sin(f*.1+ph)))))
        def act(f):
            k=smooth(T2-1,T2+4,f)*(1-smooth(T2+14,T2+22,f)) if hurt else 0
            def more(r):
                r.lean(.22-.52*k if hurt else .22)
                if k>0: hold=V((path(T2+4)-.10,W-.12,1.03)); q=p.root.rotation_quaternion.inverted()@(hold-p.root.location); r.reach('L',yup(q),k); r.look(yup(p.root.rotation_quaternion.inverted()@(V((8.3,-W,1.4))-p.root.location)),.6*k)
            p.act((path(0)-path(f))/(v*FPS)+ph,'run',share=('stand',.75*k) if k>0 else None,more=more)
        st.each.append(act); return p
    runner('m2',(.1,.45,.55),5.6,.42,1.15,0.); runner('f1',(.8,.3,.05),7.0,.50,1.12,.35); runner('m4',(.6,.6,.62),8.5,.36,1.08,.6); runner('f3',(.75,.62,.12),9.6,.30,1.0,.15,1)
    c=cam(21); st.move(c,track(c,lambda f:V((-2.75,-.30,1.52))+shake(f*1.4,.012+.05*math.exp(-abs(f-T2-3)/6.)+.02*(T1<f<T1+12)),lambda f:V((7.,.05,1.22))+shake(f*1.1,.05+.20*math.exp(-abs(f-T2-3)/6.),3))); return 118
def holesz(o,hs):
    for i,m in enumerate(list(o.data.materials)):
        q=siege.pierce(m,hs)
        for n in q.node_tree.nodes: # z of the picture is measured from the middle of the wall
            pass
        o.data.materials[i]=q
if __name__=='__main__': main(globals())
