"""Life between the stars: a habitat, a landing on Mars, the first lamp on a rock."""
from shots2 import *; from people import *
def sock(g,out): return out.inputs[0].links[0].from_socket
def hazed(m,col,far,power=1.,key='hz'):
    """The same surface seen through air."""
    if m.name.startswith(key): return m
    q=bpy.data.materials.get(key+m.name) or None
    if q: return q
    q=m.copy(); q.name=key+m.name; g=N(q.node_tree); out=[n for n in q.node_tree.nodes if n.type=='OUTPUT_MATERIAL'][0]; old=sock(g,out); d=g('ShaderNodeCameraData').outputs[2]; k=g.m('SUBTRACT',1,g.m('EXPONENT',g.m('DIVIDE',d,-far))); g.put(out.inputs[0],g('ShaderNodeMixShader',{0:k,1:old,2:g('ShaderNodeEmission',{'Color':(*col,1),'Strength':power}).outputs[0]})); return q
def haze_all(objs,col,far,power=1.):
    for me in {o.data for o in objs if o.type=='MESH'}:
        for i,m in enumerate(me.materials): me.materials[i]=hazed(m,col,far,power)
def plain(name,col,rough=.7,metal=0.,em=None,es=1.):
    if name in bpy.data.materials: return bpy.data.materials[name]
    m,g,o=mat(name); b=g('ShaderNodeBsdfPrincipled',{'Base Color':(*col,1),'Roughness':rough,'Metallic':metal}); g.put(o.inputs[0],b)
    if em: b.inputs['Emission Color'].default_value=(*em,1); b.inputs['Emission Strength'].default_value=es
    return m
def grid(name,P,uv=None):
    """Mesh from an array (n,m,3)."""
    n,m=P.shape[:2]; i,j=np.meshgrid(np.arange(m-1),np.arange(n-1)); q=(j*m+i).ravel(); F=np.stack([q,q+1,q+m+1,q+m],1).ravel().astype(np.int32); me=bpy.data.meshes.new(name); me.vertices.add(n*m); me.vertices.foreach_set('co',P.astype(np.float32).ravel()); me.loops.add(len(F)); me.loops.foreach_set('vertex_index',F); k=len(F)//4; me.polygons.add(k); me.polygons.foreach_set('loop_start',np.arange(0,4*k,4,dtype=np.int32)); me.polygons.foreach_set('use_smooth',np.ones(k,bool))
    if uv is not None: me.uv_layers.new(name='UVMap').data.foreach_set('uv',uv.reshape(-1,2)[F].astype(np.float32).ravel())
    me.update(calc_edges=True); return link(bpy.data.objects.new(name,me))
def noise2(X,Y,scale,sd):
    q=np.random.default_rng(sd).normal(size=(64,64)); q=np.pad(q,((0,1),(0,1)),'wrap'); u,v=(X/scale)%64,(Y/scale)%64; i,j=u.astype(int),v.astype(int); a,b=u-i,v-j; a,b=a*a*(3-2*a),b*b*(3-2*b); return (q[j,i]*(1-a)+q[j,i+1]*a)*(1-b)+(q[j+1,i]*(1-a)+q[j+1,i+1]*a)*b
# --- a habitat from inside --------------------------------------------------------------------------------------------
CYR,CYH,CYL=230.,188.,1500.
def tree(seed):
    r=np.random.default_rng(seed); V_=[];F=[];n0=0; M=[]; k=10 if seed<50 else 7
    def blob(c,s,mi):
        nonlocal n0
        a,b=np.meshgrid(np.linspace(0,2*np.pi,k*2,endpoint=False),np.linspace(.12,np.pi-.12,k)); p=np.stack([np.sin(b)*np.cos(a),np.sin(b)*np.sin(a),np.cos(b)],-1).reshape(-1,3); p*=(1+.22*np.sin(p@r.normal(size=3)*6)+.16*np.sin(p@r.normal(size=3)*11)+r.normal(size=len(p))*.05)[:,None]; V_.append(p*s+c)
        for j in range(k-1):
            for i in range(2*k): F.append((n0+j*2*k+i,n0+j*2*k+(i+1)%(2*k),n0+(j+1)*2*k+(i+1)%(2*k),n0+(j+1)*2*k+i)); M.append(mi)
        n0+=len(p)
    h=r.uniform(3.2,5); blob(np.array([0,0,h*.5]),np.array([.22,.22,h*.62]),1)
    for _ in range(14): d=r.normal(size=3); d/=np.linalg.norm(d); blob(np.array([0,0,h+1.6])+d*(1.9,1.9,1.4)*r.uniform(.5,1),np.array([1,1,.85])*r.uniform(.8,1.6),0)
    me=bpy.data.meshes.new('tree'); me.from_pydata(np.concatenate(V_).tolist(),[],F); me.polygons.foreach_set('material_index',M); me.polygons.foreach_set('use_smooth',[True]*len(F))
    if 'leaf' not in bpy.data.materials:
        m,g,o=mat('leaf'); ob=g('ShaderNodeTexCoord').outputs['Object']; n=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':3.2,'Detail':6,'Roughness':.75}).outputs[0]; ri=g('ShaderNodeObjectInfo').outputs['Random']; c=g.mix(g.m('MULTIPLY',ri,.8),g.mix(g.ramp(n,[(.35,(0,0,0)),(.65,(1,1,1))]),(.018,.05,.012,1),(.11,.20,.04,1)),(.20,.17,.03,1)); g.put(o.inputs[0],g('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':.8,'Normal':g('ShaderNodeBump',{'Strength':1,'Distance':.35,'Height':n}).outputs[0]}))
    me.materials.append(bpy.data.materials['leaf']); me.materials.append(plain('bark',(.07,.045,.03),.9)); return me
def habitat():
    R=random.Random(4); old=set(bpy.data.objects); n,m=520,760; th=np.linspace(-np.pi,np.pi,m); y=np.linspace(0,1,n)**1.25*CYL; T,Y=np.meshgrid(th,y); U=T*CYR; river=(U-60-34*np.sin(Y/120)-14*np.sin(Y/47))
    def height(U,Y): r_=(U-60-34*np.sin(Y/120)-14*np.sin(Y/47)); h=noise2(U+2e3,Y,70,1)*3.6+noise2(U+2e3,Y,24,2)*1.1; return h*(1-np.exp(-(r_/26)**2))-3.2*np.exp(-(r_/9.)**2)
    H=height(U,Y); r=CYR-H; P_=np.stack([r*np.sin(T),Y,CYH-r*np.cos(T)],-1); o=grid('land',P_,np.stack([U/100,Y/100],-1)); mt,g,out=mat('land'); uv=g('ShaderNodeUVMap').outputs[0]
    fld=g('ShaderNodeTexVoronoi',{'Vector':uv,'Scale':2.1},distance='MANHATTAN'); pick=g('ShaderNodeSeparateColor',{0:fld.outputs['Color']}).outputs[0]; col=g.ramp(pick,[(0,(.045,.10,.022)),(.25,(.10,.17,.035)),(.45,(.30,.24,.07)),(.6,(.06,.12,.03)),(.8,(.17,.20,.05)),(.95,(.20,.12,.06))],'CONSTANT'); n1=g('ShaderNodeTexNoise',{'Vector':uv,'Scale':22,'Detail':9,'Roughness':.7}).outputs[0]
    edge=g('ShaderNodeTexVoronoi',{'Vector':uv,'Scale':2.1},feature='DISTANCE_TO_EDGE').outputs[0]; wv=g('ShaderNodeTexWave',{'Vector':uv,'Scale':26,'Distortion':1.5}).outputs[1]; c=g.mix(1,col,g.ramp(n1,[(.3,(.5,.5,.5)),(.7,(1.35,1.3,1.2))]),'MULTIPLY'); c=g.mix(.25,c,g.ramp(wv,[(0,(.4,.4,.4)),(1,(1.2,1.2,1.2))]),'MULTIPLY'); c=g.mix(g.ramp(edge,[(.008,(1,1,1)),(.016,(0,0,0))]),c,(.38,.33,.26,1))
    wm=g('ShaderNodeAttribute',attribute_name='water').outputs[0]; wt=g('ShaderNodeBsdfPrincipled',{'Base Color':(.012,.045,.06,1),'Roughness':.08,'Normal':g('ShaderNodeBump',{'Strength':.25,'Distance':.5,'Height':g('ShaderNodeTexNoise',{'Vector':uv,'Scale':90,'Detail':3}).outputs[0]}).outputs[0]}); g.put(out.inputs[0],g('ShaderNodeMixShader',{0:wm,1:g('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':.95}).outputs[0],2:wt.outputs[0]})); o.data.attributes.new('water','FLOAT_VECTOR','POINT').data.foreach_set('vector',np.repeat((np.abs(river)<6.3).astype(np.float32).ravel(),3)); o.data.materials.append(mt)
    TR=[tree(i) for i in range(5)]
    def place(me,u,yy,s=1.,rot=0.,z=0.):
        t=u/CYR; h=float(height(np.array([[u]]),np.array([[yy]]))[0,0]); r=CYR-h-z; x=link(bpy.data.objects.new('p',me)); x.location=(r*math.sin(t),yy,CYH-r*math.cos(t)); x.rotation_mode='QUATERNION'; x.rotation_quaternion=Quaternion((0,1,0),-t)@Quaternion((0,0,1),rot); x.scale=(s,)*3; return x
    for i in range(4600):
        yy=CYL*R.random()**1.5; u=R.uniform(-math.pi,math.pi)*CYR
        if R.random()<.55: k=R.randrange(60); q=random.Random(k); u=q.uniform(-700,700)+R.gauss(0,22); yy=abs(q.uniform(30,1400)+R.gauss(0,30))
        rv=abs(u-60-34*math.sin(yy/120)-14*math.sin(yy/47))
        if rv<8 or (yy<14 and abs(u)<60): continue
        place(R.choice(TR),u,yy,R.uniform(.7,1.7),R.random()*6.28,-.3)
    HS=[]
    for k in range(6):
        b=Boxes(); w,d,h=R.uniform(7,14),R.uniform(7,10),R.choice((3.4,6.4,9.4)); b.box((0,0,h/2),(w,d,h),'shell'); b.box((0,0,h+.2),(w+1,d+1,.5),'hull'); b.box((w*.2,0,h+1.4),(w*.4,d*.6,2.2),'shell')
        for f in np.arange(1.8,h,3.):
            for x in np.arange(-w/2+1.2,w/2-.6,1.9): R.random()<.75 and [b.box((x,s_*d/2,f),(1.1,.12,1.3),'window') for s_ in(-1,1)]
        HS.append(b.done('house'))
    for i in range(330):
        q=random.Random(i%24+100); u=q.uniform(-700,700)+R.gauss(0,32); yy=abs(q.uniform(70,1380)+R.gauss(0,38)); rv=abs(u-60-34*math.sin(yy/120)-14*math.sin(yy/47))
        if rv>14: x=place(R.choice(HS),u,yy,1.,R.choice((0,1.57))+.1*q.random(),-.5); x.color=(.8,.78,.72,1)
    cap=Boxes(); cap.tube((0,CYL,CYH),(0,CYL+4,CYH),CYR+4,CYR+4,'hull',96); [cap.tube((0,CYL-2-k,CYH),(0,CYL-1-k,CYH),CYR*(.2+.16*k),CYR*(.2+.16*k)+.01,'lamp',96,False) for k in range(5)]; cap.tube((0,CYL-30,CYH),(0,CYL,CYH),16,26,'armor',32); link(bpy.data.objects.new('cap',cap.done('cap')))
    line=Boxes(); line.tube((0,60,CYH),(0,CYL,CYH),1.6,1.6,'sunline',20); q=plain('sunline',(1,1,1),.5,0,(1,.70,.40),14); lo=link(bpy.data.objects.new('line',line.done('line',lambda n:q))); lo.visible_diffuse=False; lo.visible_shadow=False
    for yy in np.linspace(40,CYL-90,9): l=bpy.data.lights.new('s','POINT'); l.energy=1.5e6; l.color=(1,.74,.48); l.shadow_soft_size=7; x=link(bpy.data.objects.new('s',l)); x.location=(0,yy,CYH)
    haze_all([o for o in bpy.data.objects if o not in old and o.name!='line'],(.74,.58,.50),1150,.27)
class Plan:
    """What the crew looks at: the planets on their ways, and a journey that draws itself."""
    def __init__(s,at,R=.55):
        s.at=np.array(at,float); s.R=R; s.st=Streaks('plan'); l=bpy.data.lights.new('h','POINT'); l.energy=13; l.color=(.35,.7,1); l.shadow_soft_size=.25; o=link(bpy.data.objects.new('h',l)); o.location=at
    def set(s,t):
        a,b,r,c=[],[],[],[]; k=np.linspace(0,2*np.pi,121); rad=(.10,.16,.23,.33,.62,.85,1.); hue=((.9,.8,.6),(1,.85,.5),(.3,.7,1),(1,.35,.15),(1,.7,.4),(1,.85,.55),(.5,.9,1)); pos=[]
        for i,(q,h) in enumerate(zip(rad,hue)):
            p=np.stack([np.cos(k)*q,np.sin(k)*q,0*k],1); a.append(p[:-1]); b.append(p[1:]); r.append(np.full(120,.0024)); c.append(np.tile([.5,2.4,5.5],(120,1))); w=i*2.1+t*.10/(q+.12); d=np.array([math.cos(w)*q,math.sin(w)*q,0]); pos.append(d); a.append([d-(0,0,1e-4)]); b.append([d]); r.append([.013+.006*(i>3)]); c.append([np.array(h)*16])
        a.append([[0,0,-1e-4]]); b.append([[0,0,0]]); r.append([.032]); c.append([[50,34,15]])
        p0,p1=pos[2],pos[5]; n=60; u=np.linspace(0,1,n+1)*smooth(.6,2.3,t); way=p0+(p1-p0)*u[:,None]+np.array([0,0,.16])*np.sin(np.pi*u)[:,None]; on=np.arange(n)%3<2; a.append(way[:-1][on]); b.append(way[1:][on]); r.append(np.full(on.sum(),.007)); c.append(np.tile([32,13,2.4],(on.sum(),1)))
        a,b,r,c=(np.concatenate([np.asarray(x,float) for x in z]) for z in(a,b,r,c)); T=.30; M=np.array([[1,0,0],[0,math.cos(T),-math.sin(T)],[0,math.sin(T),math.cos(T)]]); s.st.set(a@M.T*s.R+s.at,b@M.T*s.R+s.at,r,c)
def terrace():
    b=Boxes(); X0,X1,Y0,Y1=-11,12,-9,6.2; wood=(lambda: None)
    b.box((.5,-1.4,-.25),(X1-X0,Y1-Y0,.5),'floor'); b.box((.5,Y1,-.05),(X1-X0,.35,.9),'steelx')
    for x in np.arange(X0,X1+.1,2.3): b.box((x,Y1,.62),(.06,.10,1.25),'steelx')
    b.box((.5,Y1,1.13),(X1-X0,.14,.06),'oak'); b.box((.5,Y1,.62),(X1-X0,.02,.85),'glassx')
    for x in(-8.8,-3.2,5.2,10.4): b.tube((x,4.9,0),(x,4.9,3.5),.09,.09,'steelx',14)
    for y in np.arange(-6,6.3,1.35): b.box((.5,y,3.62),(X1-X0,.10,.24),'oak')
    for y in(4.9,-1.): b.box((.5,y,3.42),(X1-X0,.16,.18),'steelx')
    for y in(2.2,-3.2): b.box((.5,y,3.47),(X1-X0-2,.05,.05),'strip')
    for x,y,w in((-6.2,5.0,3.6),(7.9,4.9,3.2),(9.9,1.2,1.0)): b.box((x,y,.28),(w,.75,.56),'stone'); b.box((x,y,.57),(w-.12,.63,.05),'soil')
    c=(1.25,2.5); b.tube((*c,0),(*c,.08),.55,.5,'steelx',40); b.tube((*c,.08),(*c,.86),.16,.22,'steelx',32); b.tube((*c,.86),(*c,.92),.74,.80,'steelx',64); b.tube((*c,.92),(*c,.935),.76,.76,'dark2',64); [b.tube((*c,.936),(*c,.94),q,q,'ringx',64,False) for q in(.70,.705)]
    for x,y in((-5.2,2.6),(6.6,1.8)): b.tube((x,y,.0),(x,y,.72),.05,.05,'steelx',12); b.tube((x,y,.72),(x,y,.76),.42,.42,'oak',32); b.tube((x+.1,y+.1,.76),(x+.1,y+.1,.88),.04,.045,'cup',14); b.tube((x-.15,y,.76),(x-.15,y,.87),.04,.045,'cup',14)
    b.box((-7.9,-.6,.52),(1.,5.6,1.04),'oak'); b.box((-7.9,-.6,1.07),(1.25,5.9,.06),'stone'); b.box((-7.36,-.6,.06),(.03,5.5,.05),'strip'); [b.tube((-7.8+.2*math.sin(i*5),-3+i*.55,1.1),(-7.8+.2*math.sin(i*5),-3+i*.55,1.36),.035,.03,('cup','bottle')[i%2],12) for i in range(9)]; b.box((-10.6,-.6,1.5),(.5,6,3),'oak'); [b.box((-10.3,-.6,z),(.25,5.6,.04),'strip') for z in(1.2,1.9,2.6)]; [b.tube((-10.2,-3.2+.23*i,z+.03),(-10.2,-3.2+.23*i,z+.3),.045,.03,('bottle','cup','bottle2')[i%3],10) for i in range(23) for z in(1.2,1.9)]
    def own(n):
        if n in('floor','oak'):
            if 'T_'+n in bpy.data.materials: return bpy.data.materials['T_'+n]
            m,g,o=mat('T_'+n); ob=g('ShaderNodeTexCoord').outputs['Object']
            if n=='floor': br=g('ShaderNodeTexBrick',{'Vector':ob,'Color1':(.34,.31,.28,1),'Color2':(.27,.245,.22,1),'Mortar':(.05,.05,.05,1),'Scale':1.,'Mortar Size':.006,'Brick Width':1.2,'Row Height':.6}).outputs[0]; no=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':5,'Detail':8}).outputs[0]; g.put(o.inputs[0],g('ShaderNodeBsdfPrincipled',{'Base Color':g.mix(1,br,g.ramp(no,[(.3,(.7,)*3),(.7,(1.1,)*3)]),'MULTIPLY'),'Roughness':g.m('MULTIPLY_ADD',no,.35,.12)}))
            else: wv=g('ShaderNodeTexNoise',{'Vector':g('ShaderNodeMapping',{'Vector':ob,'Scale':(1.2,18,18)}).outputs[0],'Detail':7}).outputs[0]; g.put(o.inputs[0],g('ShaderNodeBsdfPrincipled',{'Base Color':g.ramp(wv,[(.3,(.17,.085,.04)),(.7,(.38,.21,.10))]),'Roughness':.45}))
            return m
        if n=='glassx':
            if 'glassx' in bpy.data.materials: return bpy.data.materials['glassx']
            m,g,o=mat('glassx'); g.put(o.inputs[0],g('ShaderNodeMixShader',{0:.10,1:g('ShaderNodeBsdfTransparent',{'Color':(.93,.97,.96,1)}).outputs[0],2:g('ShaderNodeBsdfGlossy',{'Roughness':.02}).outputs[0]})); return m
        return {'steelx':lambda:plain('steelx',(.32,.33,.35),.35,.9),'strip':lambda:plain('strip',(1,1,1),.5,0,(1,.75,.45),9),'stone':lambda:plain('stone',(.42,.40,.37),.55),'soil':lambda:plain('soil',(.03,.02,.012),1),'dark2':lambda:plain('dark2',(.01,.012,.015),.15),'ringx':lambda:plain('ringx',(1,1,1),.5,0,(.3,.75,1),8),'cup':lambda:plain('cup',(.75,.72,.68),.4),'bottle':lambda:plain('bottle',(.05,.12,.06),.1),'bottle2':lambda:plain('bottle2',(.25,.09,.03),.1)}[n]()
    link(bpy.data.objects.new('terrace',b.done('terrace',own))); R=random.Random(8); bush=[tree(60+i) for i in range(3)]
    for x,y,w in((-6.2,5.0,3.6),(7.9,4.9,3.2),(9.9,1.2,1.0)):
        for i in range(int(w*5)): o=link(bpy.data.objects.new('bush',R.choice(bush))); s_=R.uniform(.09,.17); o.scale=(s_,)*3; o.location=(x+R.uniform(-w/2+.2,w/2-.2),y+R.uniform(-.2,.2),.58-4*s_*.7); o.rotation_euler=(0,0,R.random()*6.28)
def concourse(st,pv):
    """Friends over a table, a whole country behind them."""
    w=bpy.context.scene.world.node_tree; w.nodes.clear(); g=N(w); g.put(g('ShaderNodeOutputWorld').inputs[0],g('ShaderNodeBackground',{'Color':(.5,.52,.75,1),'Strength':.045})); habitat(); terrace(); pl=Plan((1.25,2.5,1.36),.74)
    for x,y in((-3,-1.5),(4,-1.5),(0,3.)): area((x,y,3.4),(x,y,0),1.6,34,(1,.80,.58))
    c0=np.array([1.25,2.5]); G=(.055,.075,.10); cast=[]
    def at(p,xy,to): p.root.location=(*xy,0); p.root.rotation_quaternion=facing((to[0]-xy[0],to[1]-xy[1])); return p
    def rel(p,w_): # a place of the room in the axes of the person
        q=p.root.rotation_quaternion.inverted()@(V(w_)-p.root.location); return yup(q)
    for key,ang,cl,mk,off in(('f1',205,(.09,.11,.15),(.75,.33,.05),0.),('m2',118,(.16,.14,.12),(.10,.42,.50),3.1),('f3',55,(.07,.12,.11),(.70,.62,.50),6.),('m4',-18,(.17,.08,.07),(.55,.55,.58),8.3)):
        a=math.radians(ang); xy=c0+np.array([math.cos(a),math.sin(a)])*1.22; p=at(Person(key,cl,mk),xy,c0); cast.append((p,off,key))
    def group(f):
        t=f/FPS
        for p,off,key in cast:
            def more(r,p=p,key=key):
                tip=V((1.25,2.5,1.32))
                if key=='f1': k=smooth(4,22,f); d=V((.30+.25*smooth(16,54,f),.12*math.sin(t*2)-.05,.02)); r.lean(.10*k); r.reach('R',rel(p,tip+V((-.42,-.28,-.02))+d*.5),k); r.look(rel(p,tip+d*.6))
                elif key=='m2': k=smooth(50,66,f); r.look(rel(p,tip if f<46 else (c0[0]+math.cos(3.58)*1.2,c0[1]+math.sin(3.58)*1.2,1.55)),.9)
                elif key=='f3': r.lean(.16); r.reach('L',rel(p,(c0[0]+.52,c0[1]+.56,.98)),1); r.look(rel(p,tip))
                else: k=smooth(56,76,f); r.look(rel(p,tip)); r.reach('L',rel(p,tip+V((.50,-.12,.10))),k)
            p.act(t+off,'stand',more=more)
    st.each+= [group,lambda f:pl.set(f/FPS)]
    def walker(key,p0,d,off,cl,mk):
        p=Person(key,cl,mk); d=V((*d,0)).normalized(); v=p.rig.M['walk']['stride']/(p.rig.M['walk']['poses']/p.rig.M['walk']['rate']); q=facing(d); st.move(p.root,lambda f:(V((*p0,0))+d*v*f/FPS,q)); st.each.append(lambda f:p.act(f/FPS+off,'walk'))
    walker('m1',(-6.2,.2),(1,.10),0,(.13,.15,.17),(.5,.5,.5)); walker('f2',(-6.9,.95),(1,.08),.5,(.15,.09,.06),(.7,.5,.2)); walker('m3',(8.6,4.0),(-1,.02),.3,(.08,.10,.13),(.75,.33,.05)); walker('f4',(9.6,.4),(-1,-.10),.8,(.10,.13,.10),(.3,.6,.6))
    for key,xy,to,off in(('m5',(-2.6,5.55),(-1.6,30),2.),('f2',(-1.75,5.6),(-2.4,20),5.),('f3',(5.0,5.6),(7,30),1.)):
        p=at(Person(key,(.12,.13,.15),(.45,.42,.38),fine=0),xy,to); st.each.append(lambda f,p=p,off=off:p.act(f/FPS+off,'stand',more=lambda r:(r.lean(.12),r.reach('L',np.array([.24,1.17,.44])),r.reach('R',np.array([-.24,1.17,.44])))))
    c=cam(23,4.); c.data.dof.focus_distance=4.3; st.move(c,track(c,lambda f:V((-1.9,-1.55,1.50)).lerp(V((-.55,-.95,1.60)),smooth(-30,130,f)),lambda f:V((1.15,4.2,1.58)).lerp(V((1.25,4.2,1.66)),f/110))); return 112
# --- Mars -------------------------------------------------------------------------------------------------------------
def swift():
    """A ship for worlds with air: one wing, a flat dark belly against the heat, 46 m long. Nose +Z, top -X."""
    if 'swift' in MESH: return MESH['swift']
    n,m=220,160; s=np.linspace(0,1,n); k=np.linspace(-1,1,m//2)
    W=np.interp(s,[0,.02,.06,.15,.35,.52,.66,.82,.93,1],[.02,.55,1.15,2.1,3.3,4.6,7.6,11.4,12.6,12.2]); W=np.convolve(np.pad(W,6,'edge'),np.ones(13)/13,'valid'); W[0]=.02; BW=np.interp(s,[0,.05,.2,.5,.8,1],[.03,.9,2.0,2.7,2.9,2.6]); BH=np.interp(s,[0,.03,.1,.22,.34,.6,.85,1],[.02,.45,1.05,2.0,2.75,2.7,2.2,1.6]); BE=np.interp(s,[0,.04,.15,.5,1],[.02,.42,.8,1.0,.7]); z=23-46*s
    rows=[]
    for i in range(n):
        u=np.sin(k*np.pi/2); y=u*W[i]; th=.34*(1-np.abs(u)**6)**.5*min(1,W[i]/2); hump=BH[i]*np.maximum(0,1-np.minimum(1,np.abs(y)/(BW[i]*1.55))**2)**1.35; top=-(th+hump); bot=BE[i]*(1-np.abs(u)**3.2)**.62+.10*min(1,W[i])
        rows.append(np.concatenate([np.stack([top,y,np.full_like(y,z[i])],1),np.stack([bot,y,np.full_like(y,z[i])],1)[::-1]]))
    P_=np.stack(rows); P_=np.concatenate([P_,P_[:,:1]],1); o=grid('swift',P_[:,::-1]); me=o.data; bpy.data.objects.remove(o)
    m_,g,out=mat('swift'); tc=g('ShaderNodeTexCoord').outputs['Object']; q=g('ShaderNodeSeparateXYZ',{0:tc}); nx=g('ShaderNodeSeparateXYZ',{0:g('ShaderNodeVectorTransform',{0:g('ShaderNodeNewGeometry').outputs['Normal']},vector_type='NORMAL',convert_from='WORLD',convert_to='OBJECT').outputs[0]}).outputs[0]
    bel=g.ramp(g.m('MULTIPLY_ADD',nx,.5,.5),[(.50,(0,0,0)),(.53,(1,1,1))]); pq=g('ShaderNodeCombineXYZ',{0:q.outputs[2],1:q.outputs[1]}).outputs[0]
    br=g('ShaderNodeTexBrick',{'Vector':pq,'Color1':(1,1,1,1),'Color2':(.90,.90,.90,1),'Mortar':(.0,.0,.0,1),'Scale':1,'Mortar Size':.018,'Brick Width':3.1,'Row Height':1.35}); ti=g('ShaderNodeTexBrick',{'Vector':pq,'Color1':(.075,.075,.08,1),'Color2':(.045,.045,.05,1),'Mortar':(.05,.05,.05,1),'Scale':1,'Mortar Size':.012,'Brick Width':.55,'Row Height':.5})
    no=g('ShaderNodeTexNoise',{'Vector':g('ShaderNodeMapping',{'Vector':tc,'Scale':(1,1,.12)}).outputs[0],'Scale':.9,'Detail':8}).outputs[0]; white=g.mix(1,(.74,.75,.76,1),g.ramp(no,[(.3,(.72,.70,.68)),(.62,(1,1,1))]),'MULTIPLY'); white=g.mix(1,white,g.ramp(br.outputs[0],[(0,(.25,)*3),(.5,(1,)*3)]),'MULTIPLY')
    ay=g.m('ABSOLUTE',q.outputs[1]); st_=g.m('MULTIPLY',g.m('GREATER_THAN',ay,g.m('MULTIPLY_ADD',q.outputs[2],-.18,5.2)),g.m('LESS_THAN',ay,g.m('MULTIPLY_ADD',q.outputs[2],-.18,6.1))); white=g.mix(st_,white,(.75,.20,.035,1))
    heat=g('ShaderNodeValue'); heat.label='HEAT'; heat.outputs[0].default_value=0; edge=g.m('POWER',g.m('SUBTRACT',1,g.m('ABSOLUTE',nx),clamp=True),1.6); bow=g.ramp(g.m('MULTIPLY_ADD',q.outputs[2],1/46,.5),[(0,(.10,)*3),(.6,(.16,)*3),(.88,(.45,)*3),(1,(1,)*3)]); hx=g.m('MULTIPLY',g.ramp(g.m('MULTIPLY_ADD',nx,.5,.5),[(.40,(0,0,0)),(.55,(1,1,1))]),g.m('MULTIPLY',g.m('MULTIPLY_ADD',edge,1.1,bow),g.ramp(ti.outputs[0],[(.03,(.72,)*3),(.08,(1,)*3)]))); glowc=g.mix(hx,(.9,.10,.01,1),(1,.55,.16,1))
    b=g('ShaderNodeBsdfPrincipled',{'Base Color':g.mix(bel,white,ti.outputs[0]),'Roughness':g.m('MULTIPLY_ADD',bel,.45,.25),'Emission Color':glowc,'Emission Strength':g.m('MULTIPLY',hx,heat.outputs[0]),'Normal':g('ShaderNodeBump',{'Strength':.5,'Distance':.02,'Height':br.outputs[0]}).outputs[0]}); b.inputs['Coat Weight'].default_value=.3; g.put(out.inputs[0],b); me.materials.append(m_)
    MESH['swift']=me; MESH['heat']=heat; return me
def swift_ship():
    o=link(bpy.data.objects.new('swift',swift())); o.rotation_mode='QUATERNION'; b=Boxes(); W=(.74,.75,.76)
    for s_ in(-1,1): # canted fins
        c=[(-.4,8.6*s_,-13.5),(-.4,8.9*s_,-22.3),(-6.6,11.2*s_,-23.6),(-6.4,11.0*s_,-20.2)]; q=[(x,y+.26*s_,z) for x,y,z in c]; b.face(c[::s_],'fin'); b.face(q[::-s_],'fin'); [b.face([c[i],c[(i+1)%4],q[(i+1)%4],q[i]][::s_],'fin') for i in range(4)]
        b.tube((-.35,2.6*s_,-22.2),(-.35,2.6*s_,-24.6),.85,1.25,'nozzle',28,False); b.tube((-.35,2.6*s_,-20.5),(-.35,2.6*s_,-22.4),.8,.8,'steel',20); b.box((-.5,12.3*s_,-19.5),(.2,.15,.5),'green' if s_>0 else 'red')
    b.tube((-1.5,0,-22.2),(-1.5,0,-24.9),.9,1.35,'nozzle',28,False)
    for i,(z,y,w) in enumerate(((13.9,0,1.3),(13.7,1.15,.7),(13.7,-1.15,.7))): pass
    f=link(bpy.data.objects.new('swiftparts',b.done('swiftparts',lambda n:plain('fin',W,.3) if n=='fin' else material(n)))); f.parent=o
    # windows follow the curve of the nose
    me=swift(); co=np.array([v.co[:] for v in me.vertices]); w=Boxes()
    def top(z,y): d=(co[:,2]-z)**2+(co[:,1]-y)**2+(co[:,0]>-.05)*99; return co[d.argmin(),0]
    for y0,y1 in((-1.35,-.72),(-.64,-.04),(.04,.64),(.72,1.35)):
        a=[(top(z,y)-.05,y,z) for z,y in((15.0,y0*.8),(15.0,y1*.8),(12.9,y1),(12.9,y0))]; w.face(a,'pane2')
    for s_ in(-1,1):
        for z in np.arange(8.5,-6,-1.25): y=2.05*s_; w.face([(top(zz,yy)-.04,yy,zz) for zz,yy in((z,y),(z,y+.42*s_),(z-.55,y+.42*s_),(z-.55,y))][::s_],'window')
    g=link(bpy.data.objects.new('wins',w.done('wins',lambda n:plain('pane2',(.01,.012,.016),.04,0,(1,.6,.3),.35) if n=='pane2' else material(n)))); g.parent=o; return o
def hull_flame(o,at,d,L,kinds=('core','veil')):
    F=[]
    for n in kinds: x=link(bpy.data.objects.new('fl',flamemesh(n))); x.parent=o; x.location=at; x.rotation_mode='QUATERNION'; x.rotation_quaternion=V(d).to_track_quat('-Z','X'); x.visible_shadow=False; x.visible_diffuse=False; F.append((x,L))
    def set(p,f):
        for i,(x,L) in enumerate(F): x.hide_render=p<=.01; x.color=(p*(1+.12*math.sin(f*2.3+i)),(f*.013+i*.37)%1,0,1); x.scale=(L*.9,L*.9,L*(.3+.7*min(1,p)))
    return set
HOT=lambda f:.16+1.15*smooth(4,66,f)+.10*math.sin(f*1.7)*smooth(20,60,f)
def wakemat(name,c0,c1,st,fall,speed):
    m,g,out=mat(name); tc=g('ShaderNodeTexCoord').outputs['Object']; z=g.m('MULTIPLY',g('ShaderNodeSeparateXYZ',{0:tc}).outputs[2],-1); geo=g('ShaderNodeNewGeometry'); v=g('ShaderNodeValue'); v.label='T'; kk=g('ShaderNodeValue'); fc=g.m('POWER',g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])),1.5)
    nv=g('ShaderNodeVectorMath',{0:g('ShaderNodeMapping',{'Vector':tc,'Scale':(.55,.55,.035)}).outputs[0],1:g('ShaderNodeCombineXYZ',{2:v.outputs[0]}).outputs[0]},operation='ADD').outputs[0]; n=g('ShaderNodeTexNoise',{'Vector':nv,'Detail':6,'Roughness':.62,'Distortion':.6}).outputs[0]
    fd=g.m('EXPONENT',g.m('DIVIDE',z,-fall)); fd=g.m('MULTIPLY',fd,g.m('SUBTRACT',1,g.m('EXPONENT',g.m('MULTIPLY_ADD',z,-.11,-1.55)),clamp=True)); s=g.m('MULTIPLY',g.m('MULTIPLY',fc,fd),g.m('POWER',g.m('MULTIPLY_ADD',n,2.3,-.55,clamp=True),1.5)); e=g('ShaderNodeEmission',{'Color':g.mix(fd,(*c1,1),(*c0,1)),'Strength':g.m('MULTIPLY',g.m('MULTIPLY',s,st),kk.outputs[0])}); g.put(out.inputs[0],g('ShaderNodeAddShader',{0:e.outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]})); return m,lambda f:(setattr(v.outputs[0],'default_value',f*speed),setattr(kk.outputs[0],'default_value',HOT(f)))
def wake(w0,w1,h0,h1,L,z0=0.,n=60,k=96):
    """Open tube that widens: what streams past the ship."""
    s=np.linspace(0,1,n); a=np.linspace(0,2*np.pi,k); S,A_2=np.meshgrid(s,a,indexing='ij'); W=w0+(w1-w0)*S**.6; H=h0+(h1-h0)*S**.6; return np.stack([H*np.cos(A_2),W*np.sin(A_2),z0-L*S],-1)
def mars(r,at,sd,q,air=1.):
    o=sphere('mars',r,at,1536); o.rotation_quaternion=q; m,g,out=mat('mars'); tc=g('ShaderNodeTexCoord'); ob=g('ShaderNodeMapping',{'Vector':tc.outputs['Object'],'Scale':(1/r,)*3}).outputs[0]; n0=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':34,'Detail':12,'Roughness':.66,'Distortion':.5}); off=g('ShaderNodeVectorMath',{0:g('ShaderNodeVectorMath',{0:n0.outputs[1],1:(.5,.5,.5)},operation='SUBTRACT').outputs[0],1:(.010,.008,0)},operation='MULTIPLY').outputs[0]; t=g('ShaderNodeTexImage',{'Vector':g('ShaderNodeVectorMath',{0:tc.outputs['UV'],1:off}).outputs[0]},image=img(P+'textures/mars.jpg'),interpolation='Cubic').outputs[0]
    n1=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':150,'Detail':12,'Roughness':.7}).outputs[0]; h=g.m('MULTIPLY_ADD',n1,1.2,g.m('MULTIPLY',n0.outputs[0],2.4))
    for s_,a in((46,1.),(120,.55),(300,.3)): d=g('ShaderNodeTexVoronoi',{'Vector':ob,'Scale':s_}).outputs['Distance']; h=g.m('ADD',h,g.m('MULTIPLY',g.ramp(d,[(0,(0,)*3),(.18,(.1,)*3),(.28,(1,)*3),(.42,(.6,)*3)]),a))
    c=g.mix(.75,g('ShaderNodeGamma',{'Color':t,'Gamma':.95}).outputs[0],g.ramp(n1,[(.3,(.62,.60,.62)),(.5,(1.25,1.32,1.42)),(.7,(1.7,1.85,2.05))]),'MULTIPLY'); g.put(out.inputs[0],g('ShaderNodeBsdfDiffuse',{'Color':c,'Roughness':1,'Normal':g('ShaderNodeBump',{'Strength':1,'Distance':r*.0016,'Height':h}).outputs[0]})); o.data.materials.append(m); atmosphere(r,at,sd,color=(.80,.52,.34),dusk=(.35,.55,.95),power=.55*air,H=.0030,top=.02); return o
def planform():
    """The outline of the ship seen from the front of the flight, nose to tail and back, as points in the ship's axes."""
    co=np.array([v.co[:] for v in swift().vertices]); z=np.linspace(22.9,-22.9,70); r=[]
    for a in z: k=np.abs(co[:,2]-a)<.45; r.append(co[k][:,1].max())
    r=np.array(r); tail=np.linspace(1,-1,26)[1:-1]*r[-1]; L=np.stack([0*z,r,z],1); T=np.stack([0*tail,tail,0*tail-22.9],1); R=L[::-1]*(1,-1,1); o=np.concatenate([L,T,R]); d=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(o,axis=0),axis=1))]); u=np.linspace(0,d[-1],200); return np.stack([np.interp(u,d,o[:,i]) for i in range(3)],1)
def sheet(name,c0,c1,st,fall,speed,seed=0,born=0):
    """Light that runs off an edge: u along the edge, v metres down the stream (kept in a uv map)."""
    m,g,out=mat(name); uv=g('ShaderNodeSeparateXYZ',{0:g('ShaderNodeUVMap').outputs[0]}); u,v=uv.outputs[0],uv.outputs[1]; T=g('ShaderNodeValue'); K=g('ShaderNodeValue')
    def no(su,sv,sp,d): return g('ShaderNodeTexNoise',{'Vector':g('ShaderNodeCombineXYZ',{0:g.m('MULTIPLY_ADD',u,su,seed*7.3),1:g.m('MULTIPLY_ADD',v,sv,g.m('MULTIPLY',T.outputs[0],-sp))}).outputs[0],'Scale':1,'Detail':d,'Roughness':.6,'Distortion':.35}).outputs[0]
    n=g.m('MULTIPLY',g.m('POWER',g.m('MULTIPLY_ADD',no(.50,.022,speed*.022,6),3.4,-1.25,clamp=True),1.5),g.m('MULTIPLY_ADD',no(2.6,.010,speed*.010,3),1.3,.1)); fd=g.m('EXPONENT',g.m('DIVIDE',v,-fall)); geo=g('ShaderNodeNewGeometry'); fc=g.m('MULTIPLY_ADD',g.m('SUBTRACT',1,g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming']))),.8,.35)
    base=g.m('EXPONENT',g.m('DIVIDE',v,-4.)); s=g.m('MULTIPLY',g.m('ADD',g.m('MULTIPLY',n,fd),g.m('MULTIPLY',base,.9 if not born else 0)),fc); s=g.m('MULTIPLY',s,g.m('SUBTRACT',1,g.m('EXPONENT',g.m('DIVIDE',v,-born)))) if born else s; e=g('ShaderNodeEmission',{'Color':g.mix(g.m('POWER',fd,1.5),(*c1,1),(*c0,1)),'Strength':g.m('MULTIPLY',g.m('MULTIPLY',s,st),K.outputs[0])}); g.put(out.inputs[0],g('ShaderNodeAddShader',{0:e.outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]})); return m,lambda f:(setattr(T.outputs[0],'default_value',f),setattr(K.outputs[0],'default_value',HOT(f)))
def entry(st,pv):
    """Belly first into the thin air of Mars at dusk: the heat stands under the hull and runs off its edges."""
    R=33900; h=760; sd=V((.80,-.22,.42)).normalized(); mars(R,(0,0,-R-h),sd,Quaternion((1,0,0),1.1)@Quaternion((0,0,1),2.6),1.9); sun(sd,6.); stars(.35,.012,res=pv); o=swift_ship(); fw=V((1,.06,-.10)).normalized(); al=math.radians(36); nose=(fw*math.cos(al)+V((0,0,1))*math.sin(al)).normalized(); q=turn(nose,(0,.22,1)); wob=lambda f:Quaternion((0,1,0),.014*math.sin(f*.21))@Quaternion(nose,.05*math.sin(f*.09)+.08)@q
    place=lambda f:shake(f*.9,.05); st.move(o,lambda f:(place(f),wob(f))); st.each.append(lambda f:setattr(MESH['heat'].outputs[0],'default_value',1.5*HOT(f)))
    Q=np.array(q.to_matrix()); ol=planform(); F=np.array(fw); back=-F@Q # the stream in the axes of the ship
    TS=[]; mid=ol.mean(0)
    for i,(off,grow,neck,L,c0,c1,s_,fall,sp,born) in enumerate(((.30,1.005,.16,150,(1,.60,.28),(1,.15,.05),.85,15,7.,0),(.5,1.02,.05,210,(1,.34,.16),(.62,.08,.16),.50,40,6.,5),(.8,1.03,-.10,260,(1,.24,.20),(.30,.07,.32),.26,75,5.,12))):
        v=np.linspace(0,1,60)**1.8*L; U=np.linspace(0,130,len(ol)); P0=mid+(ol-mid)*grow+np.array([off,0,0]); pts=P0[None]*(1-neck*(1-np.exp(-v/40)))[:,None,None]+mid*0+back*v[:,None,None]; uv=np.stack([np.broadcast_to(U,(60,len(U))),np.broadcast_to(v[:,None],(60,len(U)))],-1); w=grid(f'sheet{i}',pts,uv); m,t=sheet(f'sheet{i}',c0,c1,s_,fall,sp,i,born); w.data.materials.append(m); w.visible_shadow=False; TS.append(t); st.move(w,lambda f:(place(f),wob(f)))
    # the shock: a skin of light that stands off from the belly
    src=swift(); co=np.array([v.co[:] for v in src.vertices]); B=[]
    for i,(d,sc,s_,c) in enumerate(((.6,1.015,.8,(1,.50,.28)),)):
        me=src.copy(); k=co*(1,sc,1+(sc-1)*.6); k[:,0]+=d*np.clip((co[:,0]+1)*.9,0,1); me.vertices.foreach_set('co',k.astype(np.float32).ravel()); me.materials.clear(); m,g,out=mat(f'shock{i}'); geo=g('ShaderNodeNewGeometry'); nn=g('ShaderNodeVectorTransform',{0:geo.outputs['Normal']},vector_type='NORMAL',convert_from='WORLD',convert_to='OBJECT').outputs[0]; face=g.m('POWER',g.m('MAXIMUM',g.dot(nn,tuple(-back)),0),1.5); fr=g.m('POWER',g.m('SUBTRACT',1,g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])),clamp=True),1.5); K=g('ShaderNodeValue'); e=g('ShaderNodeEmission',{'Color':(*c,1),'Strength':g.m('MULTIPLY',g.m('MULTIPLY',face,g.m('MULTIPLY_ADD',fr,1.5,.10)),g.m('MULTIPLY',K.outputs[0],s_))}); g.put(out.inputs[0],g('ShaderNodeAddShader',{0:e.outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]})); me.materials.append(m); x=link(bpy.data.objects.new('shock',me)); x.visible_shadow=False; B.append(K); st.move(x,lambda f:(place(f),wob(f)))
    st.each.append(lambda f:[setattr(k.outputs[0],'default_value',HOT(f)*(1+.10*math.sin(f*2.1+i))) for i,k in enumerate(B)])
    for p,e_ in((fw*9+V((0,0,-10)),1.6e4),(fw*-16+V((0,-5,-12)),.8e4)):
        l=bpy.data.lights.new('hot','POINT'); l.color=(1,.42,.16); l.shadow_soft_size=5; x=link(bpy.data.objects.new('hot',l)); x.location=p; st.each.append(lambda f,l=l,e_=e_:setattr(l,'energy',e_*HOT(f)*(1+.18*math.sin(f*1.9)+.10*math.sin(f*3.7))))
    pass
    r=np.random.default_rng(3); n=900; ph=r.random(n); pk=r.integers(0,len(ol),n); L=2+26*r.random(n)**2; sz=.010+.040*r.random(n)**3; hot=r.random(n)**2; S=Streaks('shreds'); P1=(mid+(ol[pk]-mid)*r.uniform(.86,1.10,n)[:,None]+np.stack([r.uniform(-.2,2.2,n),0*ph,0*ph],1))@Q.T
    def shreds(f): u=(ph+f*.050)%1; w=P1*(1+.05*u[:,None])-F*(190*u)[:,None]; k=np.exp(-u*4)*(1-np.exp(-u*60)); S.set(w,w-F*L[:,None],sz,np.stack([1+0*hot,.35+.4*hot,.10+.35*hot],1)*(k*(.6+8*hot)*HOT(f))[:,None])
    st.each+= [shreds,lambda f:[t(f) for t in TS]]; c=cam(27); st.move(c,track(c,lambda f:(lambda a:V((61*math.sin(a),-61*math.cos(a),lerp(21,15,smooth(-10,96,f)))))(math.radians(lerp(46,-26,smooth(-20,108,f))))+shake(f*1.3,.05+.15*HOT(f)),lambda f:V((lerp(-4,-9,f/88),0,lerp(-1,1,f/88)))+shake(f,.10,3))); return 88
def marssky(sd):
    """Butter yellow dust, and round the Sun the blue that only Mars has."""
    t=bpy.context.scene.world.node_tree; t.nodes.clear(); g=N(t); d=g('ShaderNodeTexCoord').outputs['Generated']; z=g('ShaderNodeSeparateXYZ',{0:d}).outputs[2]; base=g.ramp(z,[(0,(.62,.36,.20)),(.06,(.60,.37,.22)),(.25,(.36,.235,.155)),(.7,(.12,.085,.065)),(1,(.07,.052,.045))]); s=g.m('MAXIMUM',g.dot(d,tuple(V(sd).normalized())),0); hal=g.m('ADD',g.m('MULTIPLY',g.m('POWER',s,22),.75),g.m('MULTIPLY',g.m('POWER',s,260),2.2)); disc=g.m('MULTIPLY',g.m('GREATER_THAN',s,.99996),900); sky=g.mix(g.m('MINIMUM',g.m('MULTIPLY',g.m('POWER',s,9),.85),1),base,(.42,.52,.66,1)); a=g('ShaderNodeBackground',{'Color':sky,'Strength':1}); b=g('ShaderNodeBackground',{'Color':(.60,.78,1,1),'Strength':g.m('ADD',hal,disc)}); g.put(g('ShaderNodeOutputWorld').inputs[0],g('ShaderNodeAddShader',{0:a.outputs[0],1:b.outputs[0]}))
def canyon(seed=3,n=1500):
    """Floor of a valley between walls of layered rock; a flat place in the middle."""
    k=np.linspace(-1,1,n); ax=np.sign(k)*np.abs(k)**2.3*9000+k*420; X,Y=np.meshgrid(ax,ax); D=np.hypot(X,Y); w=noise2(X+4e4,Y,900,seed)*520+noise2(X+4e4,Y,330,seed+1)*150+noise2(X,Y+4e4,120,seed+2)*40; ridge=lambda q,c:1-np.abs(noise2(X+2e4,Y+3e4,q,c)); side=np.abs(X-.20*Y-120)+w*.9+ridge(150,31)*110+ridge(62,32)*46+ridge(27,33)*15; t=np.clip((side-1500)/800,0,1); cliff=0
    for a,b,h in((.0,.13,210),(.22,.30,160),(.42,.55,330),(.75,.9,240)): u=np.clip((t-a)/(b-a),0,1); cliff=cliff+h*u*u*(3-2*u)
    cliff=cliff+np.clip(t*3,0,1)*(noise2(X,Y,300,41)*40); cliff=cliff+.85*(62/6.283)*np.sin(cliff*6.283/62)+.8*(23/6.283)*np.sin(cliff*6.283/23+2)
    cliff=cliff*.62; flat=np.clip((D-110)/260,0,1); Z=cliff+(noise2(X,Y,210,seed+3)*16+noise2(X,Y,70,seed+4)*5)*flat+(noise2(X,Y,23,seed+5)*1.2+noise2(X,Y,7,seed+6)*.28)*(.1+.9*flat)+noise2(X,Y,40,seed+8)*9*np.clip(t*6,0,1)
    for bx,by,br,bh in((-900,3300,520,760),(620,4700,640,980),(-250,6900,800,1150),(1500,2700,330,560)): q=np.hypot((X-bx)*(1+.2*noise2(X,Y,400,9)),(Y-by))/br+noise2(X,Y,160,11)*.10; u=np.clip((1.25-q)/.28,0,1); Z=np.maximum(Z,Z+bh*(u*u*(3-2*u))*(.82+.18*np.clip((1-q)*3,0,1)))
    o=grid('mars-ground',np.stack([X,Y,Z],-1)); m,g,out=mat('mground'); ob=g('ShaderNodeTexCoord').outputs['Object']; geo=g('ShaderNodeNewGeometry'); nz=g('ShaderNodeSeparateXYZ',{0:geo.outputs['Normal']}).outputs[2]; n1=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':.004,'Detail':10,'Roughness':.62}).outputs[0]; zz=g('ShaderNodeSeparateXYZ',{0:ob}).outputs[2]
    la=g('ShaderNodeTexNoise',{'Vector':g('ShaderNodeCombineXYZ',{0:g.m('MULTIPLY',n1,1.6),2:g.m('MULTIPLY',zz,.05)}).outputs[0],'Scale':.55,'Detail':4,'Roughness':.62}).outputs[0]; rock=g.ramp(la,[(.32,(.15,.072,.045)),(.46,(.27,.135,.080)),(.54,(.20,.095,.058)),(.68,(.36,.205,.130))]); rough=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':.045,'Detail':12,'Roughness':.72}).outputs[0]; rock=g.mix(.8,rock,g.ramp(rough,[(.32,(.52,.50,.48)),(.68,(1.3,1.28,1.25))]),'MULTIPLY'); n2=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':.5,'Detail':10,'Roughness':.7}).outputs[0]; sand=g.mix(1,(.40,.20,.105,1),g.ramp(n2,[(.3,(.68,.66,.64)),(.7,(1.15,1.12,1.1))]),'MULTIPLY'); c=g.mix(g.ramp(nz,[(.72,(0,0,0)),(.90,(1,1,1))]),rock,sand); dune=g('ShaderNodeTexWave',{'Vector':ob,'Scale':.16,'Distortion':7,'Detail':3,'Detail Scale':.6}).outputs[1]
    g.put(out.inputs[0],g('ShaderNodeBsdfDiffuse',{'Color':c,'Roughness':1,'Normal':g('ShaderNodeBump',{'Strength':.9,'Distance':1.,'Height':g.m('ADD',g.m('MULTIPLY_ADD',rough,9,n2),g.m('MULTIPLY',dune,.22))}).outputs[0]})); o.data.materials.append(m)
    def high(x,y): return float(Z[np.abs(ax-y).argmin(),np.abs(ax-x).argmin()])
    return o,high
def puffmat():
    if 'puff' in bpy.data.materials: return bpy.data.materials['puff']
    m,g,out=mat('puff'); geo=g('ShaderNodeNewGeometry'); oi=g('ShaderNodeObjectInfo'); al=g('ShaderNodeSeparateColor',{0:oi.outputs['Color']}); fc=g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])); ob=g('ShaderNodeTexCoord').outputs['Object']; n=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':1.7,'Detail':6,'Roughness':.6,'W':g.m('MULTIPLY_ADD',oi.outputs['Random'],30,al.outputs[1])},noise_dimensions='4D').outputs[0]; a=g.m('MULTIPLY',g.m('MULTIPLY',g.m('POWER',fc,2.2),g.m('MULTIPLY_ADD',n,2.2,-.55,clamp=True)),al.outputs[0],clamp=True); g.put(out.inputs[0],g('ShaderNodeMixShader',{0:a,1:g('ShaderNodeBsdfTransparent').outputs[0],2:g('ShaderNodeAddShader',{0:g('ShaderNodeBsdfDiffuse',{'Color':(.33,.185,.105,1)}).outputs[0],1:g('ShaderNodeEmission',{'Color':(.60,.34,.19,1),'Strength':.07}).outputs[0]}).outputs[0]})); return m
def descent(st,pv):
    sd=V((.62,-.42,.80)).normalized(); marssky(sd); S=sun(sd,6.5,.012,(1,.86,.70)); old=set(bpy.data.objects); gr,high=canyon(); g0=high(0,0); R=random.Random(3)
    pad=Boxes(); pad.tube((0,0,-5),(0,0,.9),27,27,'dark',64); pad.tube((0,0,.9),(0,0,1.0),22,22,'steel',64); [pad.box((25.3*math.cos(a),25.3*math.sin(a),1.2),(.7,.7,.5),'lamp') for a in np.arange(0,6.28,.262)]; pad.box((0,0,1.06),(1.2,22,.04),'orange'); pad.box((0,0,1.07),(22,1.2,.04),'orange'); o=link(bpy.data.objects.new('pad',pad.done('pad'))); o.location.z=g0
    P_=settlement(high); pick=[(1,-62,70,.2),(2,64,96,-.3),(7,-128,20,0),(1,-98,-40,1.2),(7,-190,-20,0),(3,-150,-70,0),(3,-96,118,0),(4,-80,124,0),(2,-20,150,.5),(0,-34,-8,0),(0,10,62,0),(0,84,30,0),(0,-60,38,0),(13,-150,70,.3),(7,-170,150,0),(2,120,170,.9),(0,-110,70,0),(0,150,60,0),(5,60,180,0)]
    for i,x,y,rot in pick: me=P_[i][0]; q=link(bpy.data.objects.new('base',me)); q.location=(x,y,high(x,y)); q.rotation_euler=(0,0,rot); q.color=(.78,.74,.68,1)
    far=[o for o in bpy.data.objects if o not in old]
    rk=sphere('rk',1,(0,0,0),18); co=np.array([v.co[:] for v in rk.data.vertices]); rr=np.random.default_rng(1); w_=rr.normal(size=(7,3)); w_/=np.linalg.norm(w_,axis=1,keepdims=True); rk.data.vertices.foreach_set('co',(co*np.minimum(1.15,1/np.maximum((co@w_.T).max(1),.70))[:,None]*(1,.8,.7)).astype(np.float32).ravel()); rk.data.materials.append(bpy.data.materials['mground']); rkm=rk.data; bpy.data.objects.remove(rk)
    for i in range(1300):
        a=R.random()*6.28; d=34+420*R.random()**1.3; x,y=d*math.cos(a),d*math.sin(a); s_=min(.22*R.random()**-.6,5); q=link(bpy.data.objects.new('rk',rkm)); q.location=(x,y,high(x,y)+s_*.15); q.scale=(s_,)*3; q.rotation_euler=(R.random()*6,R.random()*6,R.random()*6); far.append(q)
    haze_all(far,(.60,.37,.215),6500,.95); o=swift_ship(); MESH['heat'].outputs[0].default_value=.0
    # Comes in high with its belly against the wind, rounds out, and sinks on its jets.
    ts=[-30,0,24,48,70,92,120]; px=[-330,-214,-120,-52,-16,-3,0]; py=[980,640,360,160,50,8,0]; pz=[330,232,150,84,44,20,9]; pt=[15,15,14,11,6,2,0]
    from scipy.interpolate import PchipInterpolator as PC; X_,Y_,Z_,T_=(PC(ts,a) for a in(px,py,pz,pt)); pos=lambda f:V((float(X_(f)),float(Y_(f)),g0+float(Z_(f))))
    def qq(f): y=V((.34,-.94,0)).normalized(); p=math.radians(float(T_(f))); return turn(y*math.cos(p)+V((0,0,math.sin(p))),(.10*(1-smooth(20,80,f)),0,1))
    st.move(o,lambda f:(pos(f),qq(f))); J=[(hull_flame(o,(.9,y,z),(1,0,0),26),) for y,z in((3.4,8),(-3.4,8),(5.2,-12),(-5.2,-12))]; M_=[hull_flame(o,(-.35,2.6*s_,-24.6),(0,0,-1),34) for s_ in(-1,1)]
    l=bpy.data.lights.new('jet','POINT'); l.color=(.55,.70,1); l.shadow_soft_size=2.5; lo=link(bpy.data.objects.new('jet',l)); lo.parent=o; lo.location=(7,0,0)
    lg=Boxes(); [(lg.tube((.6,y,z),(4.6,y*1.15,z),.22,.16,'steel',10),lg.tube((.5,y*.7,z+1),(3.4,y*1.1,z),.10,.10,'dark',8),lg.tube((4.5,y*1.15,z),(4.75,y*1.15,z),.7,.75,'dark',16)) for y,z in((1.5,13),(-1.5,13),(5.6,-10),(-5.6,-10))]; leg=link(bpy.data.objects.new('gear',lg.done('gear'))); leg.parent=o
    PF=[]; pm=puffmat(); bm=sphere('pf',1,(0,0,0),40).data; bpy.data.objects.remove([x for x in bpy.data.objects if x.data==bm][0]); bm.materials.append(pm); rr=np.random.default_rng(6)
    for i in range(130): x=link(bpy.data.objects.new('puff',bm)); x.visible_shadow=False; PF.append((x,rr.uniform(50,118),rr.random()*6.28,rr.uniform(14,44),rr.uniform(4,10),rr.uniform(.5,1)))
    def dust(f):
        for x,t0,a,v,s_,k in PF:
            g_=f-t0; on=0<g_<60; x.hide_render=not on
            if on: b=pos(t0); r=8+v*(1-math.exp(-g_/16))*1.7; x.location=(b.x*.9+r*math.cos(a),b.y*.9+r*math.sin(a),g0+s_*.35*(1+g_*.03)); z_=s_*(.35+g_/16); x.scale=(z_*1.3,z_*1.3,z_*.75); x.color=(k*.6*smooth(0,5,g_)*(1-smooth(26,60,g_))*smooth(46,84,t0+6),g_*.02,0,1)
    def burn(f):
        p=smooth(36,52,f)*(.8+.15*math.sin(f*1.7)); [j[0](p,f) for j in J]; l.energy=3.2e5*p*.22; [m(.5*(1-smooth(2,16,f)),f) for m in M_]; e=smooth(40,62,f); leg.location=(-3.6*(1-e),0,0); leg.hide_render=e<=0
    st.each+= [dust,burn]; c=cam(25); st.each.append(lambda f:setattr(c.data,'lens',lerp(50,27,smooth(6,74,f)))); base=V((80,-20,high(80,-20)+17)); sun(V((.5,-.85,.1)),.7,.3,(1,.7,.5)); st.move(c,track(c,lambda f:base+V((-.05,-.02,.02))*f+shake(f,.18*smooth(66,92,f)),lambda f:pos(f)+V((0,0,lerp(3,7,smooth(20,90,f)))))); return 120
# --- the first lamp ---------------------------------------------------------------------------------------------------
def eva(st,pv):
    sd=V((-.80,-.28,.36)); sun(sd,5.5); stars(.6,.022,res=pv); high=asteroid(); s=Ship('heron',(.85,.82,.78)); z0=foot('heron')-4; legs(s.o,z0,15); g0=high(0,0); s.o.location=(0,0,g0-z0+.6); s.o.rotation_quaternion=turn((0,0,1),(.5,-.8,0)); B0=V((24,-20,0)); B0.z=high(24,-20)
    la=Boxes(); la.box((0,0,0),(3.2,.12,5),'dark'); [la.box((0,-.1,-2+.5*k),(2.6,.2,.08),'steel') for k in range(9)]; x=link(bpy.data.objects.new('ramp',la.done('ramp'))); x.location=(8.5,-8.5,g0+1.9); x.rotation_euler=(-1.05,0,.75); l=area((7,-7,g0+6),(10,-11,g0),2.2,1100,(1,.84,.62)); area((15,-4,g0+5),(20,-16,g0),3,260,(.7,.85,1))
    mast=Boxes(); mast.tube((0,0,-.9),(0,0,2.35),.035,.03,'steel',16); mast.tube((0,0,-.05),(0,0,.9),.055,.055,'dark',16); [mast.tube((.0,0,.62),(.55*math.cos(a),.55*math.sin(a),.02),.018,.018,'steel',8) for a in(.4,2.5,4.6)]; mast.tube((0,0,.98),(0,0,1.16),.052,.052,'orange',16); mo=link(bpy.data.objects.new('mast',mast.done('mast'))); hd=Boxes(); hd.tube((0,0,2.35),(0,0,2.62),.10,.10,'bulb',24); hd.tube((0,0,2.62),(0,0,2.68),.13,.09,'dark',24); bulb=plain('bulb',(.9,.9,.9),.4,0,(1,.80,.50),0); ho=link(bpy.data.objects.new('head',hd.done('head',lambda n:bulb if n=='bulb' else material(n)))); L=bpy.data.lights.new('lamp','POINT'); L.color=(1,.78,.48); L.shadow_soft_size=.12; lo=link(bpy.data.objects.new('lamp',L)); dz=lambda f:.62*(1-smooth(4,30,f))
    for o in(mo,ho): st.move(o,lambda f:(B0+V((0,0,dz(f))),Quaternion((1,0,0),.05*(1-smooth(4,30,f)))))
    lo.location=B0+V((0,0,2.5))
    def glow_(f): k=0 if f<46 else (1 if f in(46,47,50,51) else .15 if f<52 else smooth(50,58,f)); L.energy=520*k; bulb.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=45*k
    a=Person('f1',mark=(.80,.30,.05),suited=True); a.root.location=B0+V((.10,.56,0)); a.root.location.z=high(24.1,-19.4)+.0; a.root.rotation_quaternion=facing((-.1,-1)); b=Person('m2',mark=(.10,.45,.55),suited=True); hp=Person('m4',mark=(.6,.6,.62),suited=True,fine=0)
    def rel(p,w_): return yup(p.root.rotation_quaternion.inverted()@(V(w_)-p.root.location))
    def first(f):
        t=f/FPS*.8; m=B0+V((0,0,dz(f)))
        a.act(t,'stand',more=lambda r:(r.crouch(.16*(1-smooth(20,40,f))),r.lean(.20*(1-smooth(26,44,f))),r.reach('R',rel(a,m+V((-.02,.07,1.22))),1-.999*smooth(58,76,f)),r.reach('L',rel(a,m+V((.02,.07,.98))),1-.999*smooth(40,56,f)),r.look(rel(a,B0+V((0,0,lerp(1.3,2.5,smooth(34,54,f))))))))
    def hop(p,p0,p1,off,t1,rate):
        d=(V(p1)-V(p0)); L_=d.length; q=facing(d); v=p.rig.M['walk']['stride']/(p.rig.M['walk']['poses']/p.rig.M['walk']['rate'])*rate/FPS
        def go(f): s_=min(1,f*v/L_); w=V(p0)+d*s_; w.z=high(w.x,w.y)+(.10*abs(math.sin(f*.13*rate*2)) if s_<1 else 0); return w,q
        st.move(p.root,go); st.each.append(lambda f:p.act(f/FPS*rate+off,'walk',share=('stand',smooth(.92,1.,min(1,f*v/L_)),f/FPS),more=lambda r:r.look(rel(p,B0+V((0,0,2.2))),.8)))
    hop(b,(19.6,-12.6,0),(22.9,-18.6,0),0,0,.62); hop(hp,(11.5,-9.8,0),(17.,-14.5,0),.4,0,.6); st.each+= [glow_,first]
    for p,y in((a,0),(b,0)):
        pass
    c=cam(24,5.6); c.data.dof.focus_distance=3.3; st.move(c,track(c,lambda f:(lambda w:V((w.x,w.y,high(25.6,-23.1)+w.z)))(V((25.75,-23.05,.95))+V((-.0045,-.001,.0012))*f),lambda f:B0+V((-1.15,2.6,1.72)))); return 104
if __name__=='__main__': main(globals())
