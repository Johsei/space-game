"""A cruiser under fire: holes are worked out along the line of fire, so that every deck behind is pierced where the shot went on."""
from kit import *
KX,KZ=.22,.07 # the shots come slightly from ahead and above
LX,LZ,PX=140.,34.,28. # covered by the picture of the holes, m and texels per m
class Holes:
    def __init__(s,seed=2):
        w,h=int(LX*PX),int(LZ*PX); s.dist=np.full((h,w,3),4.,np.float32); s.born=np.full((h,w,3),1e6,np.float32); s.r=np.random.default_rng(seed); s.list=[]; s.seed=seed
        s.n1=zoomnoise(h,w,40,s.r); s.n2=zoomnoise(h,w,9,s.r)
    def add(s,kind,x,z,rad,t):
        """kind 0 small rounds, 1 slugs, 2 craters."""
        h,w,_=s.dist.shape; cx,cz=(x+LX/2)*PX,(z+LZ/2)*PX; R=int(rad*PX*4)+2; x0,x1,z0,z1=max(0,int(cx)-R),min(w,int(cx)+R),max(0,int(cz)-R),min(h,int(cz)+R)
        if x1<=x0 or z1<=z0: return
        yy,xx=np.mgrid[z0:z1,x0:x1]; dx,dz=(xx+.5-cx)/PX/rad,(yy+.5-cz)/PX/rad; ang=np.arctan2(dz,dx); ph=s.r.random(4)*6.28
        jag=1+(.10,.07,.16)[kind]*(np.sin(ang*5+ph[0])+.7*np.sin(ang*9+ph[1])+.5*np.sin(ang*17+ph[2]))+(.1,.05,.45)[kind]*(s.n2 if kind<2 else s.n1)[z0:z1,x0:x1]
        d=np.hypot(dx,dz)/np.maximum(jag,.3); D=s.dist[z0:z1,x0:x1,kind]; B=s.born[z0:z1,x0:x1,kind]; k=d<D; D[k]=d[k]; B[k]=t; s.list.append((kind,x,z,rad,t))
    def images(s):
        s.im=[]
        for a in(s.dist,s.born):
            h,w,_=a.shape; i=bpy.data.images.new('holes',w,h,alpha=False,float_buffer=True); i.colorspace_settings.name='Non-Color'; i.pixels.foreach_set(np.concatenate([a,np.ones((h,w,1),np.float32)],2).ravel()); i.pack(); s.im.append(i)
def zoomnoise(h,w,cell,r):
    from scipy.ndimage import zoom; a=r.normal(size=(h//cell+4,w//cell+4)); return zoom(a,cell,order=1)[:h,:w].astype(np.float32)*.6
CLOCK=[]
def clocknode(g):
    v=g('ShaderNodeValue'); CLOCK.append(v.outputs[0]); return v.outputs[0]
def pierced(holes,own=None):
    def make(name):
        key='H_'+name
        if key in bpy.data.materials: return bpy.data.materials[key]
        m=(own(name) if own else None) or material(name); m=m.copy(); m.name=key; g=N(m.node_tree); out=[n for n in m.node_tree.nodes if n.type=='OUTPUT_MATERIAL'][0]; old=out.inputs[0].links[0].from_socket
        q=g('ShaderNodeSeparateXYZ',{0:g('ShaderNodeTexCoord').outputs['Object']}); x,y,z=q.outputs; dep=g.m('MAXIMUM',y,0); u=g.m('DIVIDE',g.m('ADD',g.m('ADD',x,g.m('MULTIPLY',dep,KX)),LX/2),LX); v=g.m('DIVIDE',g.m('ADD',g.m('ADD',z,g.m('MULTIPLY',dep,KZ)),LZ/2),LZ)
        uv=g('ShaderNodeCombineXYZ',{0:u,1:v}).outputs[0]; D=g('ShaderNodeSeparateColor',{0:g('ShaderNodeTexImage',{'Vector':uv},image=holes.im[0],extension='EXTEND').outputs[0]}); B=g('ShaderNodeSeparateColor',{0:g('ShaderNodeTexImage',{'Vector':uv},image=holes.im[1],extension='EXTEND',interpolation='Closest').outputs[0]}); t=clocknode(g); hole=None; burn=None; hot=None
        for i,(deep,cool,wide,glowing) in enumerate(((4.5,7,1.9,7),(99,14,1.6,14),(9,24,1.35,8))):
            on=g.m('GREATER_THAN',t,B.outputs[i]); d=D.outputs[i]
            lim=1. if i<2 else g.m('SUBTRACT',1,g.m('DIVIDE',dep,11)); near=g.m('LESS_THAN',dep,deep); h=g.m('MULTIPLY',g.m('MULTIPLY',on,near),g.m('LESS_THAN',d,lim)); hole=h if hole is None else g.m('MAXIMUM',hole,h)
            e=g.m('SUBTRACT',1,g.m('DIVIDE',g.m('SUBTRACT',d,lim),wide-1),clamp=True); e=g.m('MULTIPLY',g.m('MULTIPLY',e,near),on); burn=e if burn is None else g.m('MAXIMUM',burn,e)
            k=g.m('EXPONENT',g.m('DIVIDE',g.m('SUBTRACT',B.outputs[i],t),cool)); hh=g.m('MULTIPLY',g.m('MULTIPLY',g.m('POWER',e,3),g.m('MINIMUM',k,1)),glowing); hot=hh if hot is None else g.m('ADD',hot,hh)
        sc=g('ShaderNodeBsdfPrincipled',{'Base Color':(.018,.016,.015,1),'Roughness':.75,'Metallic':.3}); mx=g('ShaderNodeMixShader',{0:g.m('POWER',burn,1.6),1:old,2:sc.outputs[0]}); em=g('ShaderNodeEmission',{'Color':(1,.30,.06,1),'Strength':hot}); ad=g('ShaderNodeAddShader',{0:mx.outputs[0],1:em.outputs[0]})
        g.put(out.inputs[0],g('ShaderNodeMixShader',{0:hole,1:ad.outputs[0],2:g('ShaderNodeBsdfTransparent').outputs[0]})); return m
    return make
POWER=[]
def roomlight(name):
    """Lamps inside go out when the air is gone and the cables are cut."""
    if name not in('lamp','window'): return None
    m,g,o=mat('R_'+name); v=g('ShaderNodeValue'); POWER.append((v.outputs[0],14 if name=='lamp' else 6)); g.put(o.inputs[0],g('ShaderNodeEmission',{'Color':(1,.84,.62,1),'Strength':v.outputs[0]})); return m
def cruiser(holes):
    """Near side at y=0, 24 m deep; x along the ship, z up."""
    b=Boxes(); R=random.Random(7); X0,X1=-62,58
    # skin in plates
    x=X0
    while x<X1:
        w=R.uniform(4,9); w=min(w,X1-x)
        for z0,z1 in((-12,-7),(-7,-2.4),(-2.4,2.6),(2.6,7.2),(7.2,12)): b.box((x+w/2,.16+R.uniform(-.06,.05),(z0+z1)/2),(w-.07,.32,z1-z0-.07),R.choices(('hull','armor','dark'),(7,2,1))[0])
        x+=w
    b.box(((X0+X1)/2,.42,0),(X1-X0,.1,24),'dark')
    for s_ in(-1,1): # slanting plates above and below
        q=Quaternion((1,0,0),s_*math.radians(-48)); b.box(((X0+X1)/2,3.3,s_*15.3),(X1-X0,.35,9.6),'hull',turn=q); b.box(((X0+X1)/2,12.5,s_*18.4),(X1-X0,13,.5),'armor')
    b.box(((X0+X1)/2,24,0),(X1-X0,.4,26),'hull')
    for i in range(330): # things on the skin
        x=R.uniform(X0+2,X1-2); z=R.uniform(-11.5,11.5); L,H,D=(R.uniform(2,7),R.uniform(.6,2.2),R.uniform(.15,.5)) if R.random()<.5 else (R.uniform(.5,1.8),R.uniform(.4,1.6),R.uniform(.2,1.)); b.box((x,-D/2,z),(L,D,H),R.choices(('hull','dark','armor','steel'),(5,4,3,1))[0])
    for z in(-10.3,-4.6,8.9): b.tube((X0,-.35,z),(X1,-.35,z),.16,.16,'steel',8)
    for z in(.3,4.9,-6.3): # windows
        x=X0+4
        while x<X1-4:
            n=R.randint(2,6)
            for j in range(n): b.box((x+j*1.7,-.02,z),(.95,.16,.62),'window')
            x+=n*1.7+R.uniform(3,12)
    b.box((-20,-.1,10.6),(16,.25,1.1),'orange')
    # decks, walls, rooms
    for z in(-12,-7.2,-2.4,2.4,7.2,12): b.box(((X0+X1)/2,12,z),(X1-X0,23,.28),'panelling')
    for lv in range(5):
        z=-9.6+4.8*lv
        x=X0
        while x<X1:
            w=R.choice((6,8,12)); b.box((x+w/2,3.4,z),(w-1.4,.18,4.5),'panelling'); b.box((x+w/2,12,z),(w-.1,.18,4.5),'panelling'); b.box((x+.1,8,z),(.2,9,4.5),'panelling')
            b.box((x+w/2,1.9,z+2.15),(w*.62,.35,.08),'lamp'); b.box((x+w/2,7.5,z+2.15),(w*.5,1.,.08),'lamp')
            for k in range(3): # beds, lockers, machines
                h=R.uniform(.5,3.2); b.box((x+R.uniform(1,w-1),R.uniform(4.3,11),z-2.25+h/2),(R.uniform(.6,2.6),R.uniform(.6,1.6),h),R.choice(('dark','steel','hull','orange')))
            w_=R.uniform(.5,1); b.box((x+w*.5,3.1,z-2.25+.55),(1.2,.45,1.1),R.choice(('dark','orange','steel')))
            x+=w
        for k,(yy,zz,r) in enumerate(((.95,1.9,.13),(1.2,1.75,.07),(3.05,1.7,.1),(2.8,1.95,.06))): b.tube((X0,yy,z+zz),(X1,yy,z+zz),r,r,'steel' if k%2 else 'orange',8)
        for x in np.arange(X0+3,X1,6): b.box((x,.62,z),(.35,.35,4.5),'dark'); b.box((x,1.9,z+2.0),(.35,2.6,.3),'dark')
    me=b.done('cruiser',pierced(holes,lambda n: roomlight(n) or (wall() if n=='panelling' else None))); o=link(bpy.data.objects.new('cruiser',me)); o.color=(.34,.36,.40,1)
    c=Boxes() # bow, stern and tower stay whole
    c.box((74,12,0),(32,20,20),'hull',turn=None); c.box((96,12,0),(14,14,13),'armor'); c.box((-74,12,0),(24,27,27),'dark'); c.box((-92,12,0),(12,20,20),'hull')
    for y,z in((6,6),(18,6),(6,-6),(18,-6)): c.tube((-98,y,z),(-112,y,z),3,5.4,'nozzle',28,False); [c.tube((-100-3*k,y,z),(-100.7-3*k,y,z),3.5+.55*k,3.5+.55*k,'steel',28) for k in range(4)]
    c.box((-30,13,24),(26,11,12),'hull'); c.box((-28,13,33),(14,8,7),'armor'); c.box((-20.8,13,34),(.5,7,1.4),'window')
    for x in(18,40): c.tube((x,10,18.5),(x,10,21),4.2,3.6,'armor',10); c.box((x+1,10,22.5),(6.5,5,3.2),'hull'); [c.tube((x+4,10+y,22.6),(x+14,10+y,22.6),.42,.32,'dark',10) for y in(-1.3,1.3)]
    for i in range(220): x=R.choice((R.uniform(60,90),R.uniform(-86,-62))); w=10 if x>0 else 13.5; L=R.uniform(.6,5); c.box((x,(2 if x>0 else -1.5)-.2,R.uniform(-w+1,w-1)),(L,.7,R.uniform(.5,2.5)),R.choice(('hull','dark','armor','steel')))
    rest=link(bpy.data.objects.new('rest',c.done('rest'))); rest.color=(.34,.36,.40,1); return o,rest
def wall():
    m,g,o=mat('panelling'); ob=g('ShaderNodeTexCoord').outputs['Object']; n=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':1.3,'Detail':7}).outputs[0]; br=g('ShaderNodeTexBrick',{'Vector':g('ShaderNodeMapping',{'Vector':ob,'Rotation':(1.5708,0,0)}).outputs[0],'Color1':(.34,.36,.38,1),'Color2':(.27,.29,.31,1),'Mortar':(.05,.05,.055,1),'Scale':.55,'Mortar Size':.008,'Brick Width':.9,'Row Height':.45},offset=0.).outputs[0]
    g.put(o.inputs[0],g('ShaderNodeBsdfPrincipled',{'Base Color':g.mix(1,br,g.ramp(n,[(.3,(.5,)*3),(.65,(1,)*3)]),'MULTIPLY'),'Roughness':.5,'Metallic':.1})); return m
def jetmesh():
    if 'jet' in FL: return FL['jet']
    v=[];f=[];k=40;S=18
    for w in(.18,.5):
        q=len(v)
        for j in range(S+1): t=j/S; v+=[(t**1.0*w*math.cos(2*math.pi*i/k)+.012*math.cos(2*math.pi*i/k),t*w*math.sin(2*math.pi*i/k)+.012*math.sin(2*math.pi*i/k),t) for i in range(k)]
        for j in range(S):
            for i in range(k): f.append((q+j*k+i,q+j*k+(i+1)%k,q+(j+1)*k+(i+1)%k,q+(j+1)*k+i))
    me=bpy.data.meshes.new('jet'); me.from_pydata(v,[],f); me.polygons.foreach_set('use_smooth',[True]*len(f)); m,g,out=mat('jet'); tc=g('ShaderNodeTexCoord').outputs['Object']; z=g('ShaderNodeSeparateXYZ',{0:tc}).outputs[2]; geo=g('ShaderNodeNewGeometry'); oi=g('ShaderNodeSeparateColor',{0:g('ShaderNodeObjectInfo').outputs['Color']})
    fc=g.m('POWER',g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])),1.2); nv=g('ShaderNodeVectorMath',{0:g('ShaderNodeMapping',{'Vector':tc,'Scale':(16,16,3.2)}).outputs[0],1:g('ShaderNodeCombineXYZ',{2:g.m('MULTIPLY',oi.outputs[1],-60)}).outputs[0]},operation='ADD').outputs[0]
    n=g('ShaderNodeTexNoise',{'Vector':nv,'Detail':5,'Roughness':.6}).outputs[0]; st=g.m('MULTIPLY',g.m('MULTIPLY',g.m('EXPONENT',g.m('MULTIPLY',z,-4.2)),g.m('SUBTRACT',1,z,clamp=True)),g.m('MULTIPLY',fc,g.m('MULTIPLY_ADD',n,2.4,-.6,clamp=True)))
    e=g('ShaderNodeEmission',{'Color':(.86,.93,1,1),'Strength':g.m('MULTIPLY',g.m('MULTIPLY',st,oi.outputs[0]),1.7)}); g.put(out.inputs[0],g('ShaderNodeAddShader',{0:e.outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]})); me.materials.append(m); FL['jet']=me; return me
class Air:
    """What streams out of the holes: a jet that grows weaker with the pressure, and ice that glitters in the Sun."""
    def __init__(s,holes,hold=42,limit=70,seed=3):
        s.h=[]; R=np.random.default_rng(seed); ls=holes.list; small=[h for h in ls if h[0]==0]; big=[h for h in ls if h[0]]; pick=big+[small[i] for i in R.permutation(len(small))[:limit]]; p,v,t,l,sz=[],[],[],[],[]
        for k,x,z,r,t0 in pick:
            o=link(bpy.data.objects.new('jet',jetmesh())); o.visible_shadow=False; o.rotation_mode='QUATERNION'; d=V((R.normal()*.14,-1,R.normal()*.14)); o.rotation_quaternion=d.to_track_quat('Z','Y'); o.location=(x,-.1,z); s.h.append((o,t0,(7,13,26)[k]*(.7+.6*R.random()),hold*(.5+R.random()),R.random(),(1,1.3,1.7)[k]))
            n=(16,60,260)[k]; q=np.array(d.normalized())+R.normal(size=(n,3))*.28; p.append(np.array([x,-.1,z])+R.normal(size=(n,3))*r*.5*(1,0,1)); v.append(q*(R.uniform(8,46,(n,1)))/FPS); t.append(t0+R.exponential(hold*.4,n)); l.append(R.uniform(60,160,n)); sz.append(R.uniform(.012,.05,n)*(1,1.2,1.5)[k])
        s.p,s.v,s.t,s.l,s.sz=(np.concatenate(a) for a in(p,v,t,l,sz)); s.g=R.random(len(s.t))*6.28; s.w=R.uniform(.4,1.9,len(s.t)); s.st=Streaks('ice')
    def set(s,f):
        for o,t0,L,hold,ph,k in s.h:
            a=f-t0; o.hide_render=a<0
            if a>=0: o.scale=(L*min(1,.25+a/7),)*3; o.color=(k*math.exp(-a/hold)*(1.6 if a<5 else 1),((f*.021+ph)%1),0,1)
        a=f-s.t; on=(a>0)&(a<s.l); q=s.p[on]+s.v[on]*a[on][:,None]; gl=np.maximum(0,np.sin(s.g[on]+s.w[on]*f))**6; s.st.set(q,q+s.v[on]*.5,s.sz[on],np.outer(.25+9*gl,[.9,.96,1.]))
def volley(holes,T=0,seed=1):
    """First rows of small rounds, then slugs, then two missiles."""
    R=np.random.default_rng(seed)
    for x0,z0,x1,z1,t0,t1,n in((-44,-6,14,6,4,40,64),(30,8,-26,-3,24,62,58),(-10,-9,48,1,44,84,58)):
        for i in range(n): q=i/n; holes.add(0,x0+(x1-x0)*q+R.normal()*1.1,z0+(z1-z0)*q+R.normal()*.9,R.uniform(.12,.30),T+t0+(t1-t0)*q)
    for x,z,t in((6,1.5,16),(-18,-3.2,34),(20,4.2,46),(2,-6.5,58),(-7,5.2,70),(33,-1,78)): holes.add(1,x,z,R.uniform(.55,.95),T+t)
    for x,z,r,t in((-27,3.5,3.4,52),(13,-4.2,4.3,88)): holes.add(2,x,z,r,T+t)
class Siege:
    """The whole scene: ship, holes, air, sparks, rounds and lamps."""
    def __init__(s,T=0,jets=70,inside=False):
        s.inside=inside
        s.T=T; s.holes=Holes(); volley(s.holes,T); s.holes.images(); s.o,s.rest=cruiser(s.holes); s.air=None if inside else Air(s.holes,limit=jets); inside and s.draught(); s.sp=Sparks(5); s.rd=Rounds(); s.bl=[]
        for k,x,z,r,t in s.holes.list:
            s.sp.burst((x,.5 if inside else -.2,z),t,(5,50,260)[k],(40,90,120)[k],(0,1 if inside else -1,0),.8,(.03,.05,.07)[k],(14,26,40)[k],(22,38,40)[k]); d=V((KX,1,KZ)).normalized()*-1
            a=V((x,0,z))+V((-KX,-1,-KZ))*260; L=(a-V((x,0,z))).length
            if k<2: sp=(1500,9000)[k]; t0=t-L/sp*FPS; s.rd.stream(lambda _:a,lambda _,e=V((x,0,z)):e,t0,t0+.1,1,sp,0,((40,17,5),(40,60,110))[k],(.07,.10)[k],(.75,.5)[k],L/sp*FPS)
            elif not inside: s.bl.append(Blast((x,-3,z),t,8,seed=int(x)))
    def draught(s):
        """Inside: dust, paper and splinters are dragged along the corridor to the nearest holes."""
        R=np.random.default_rng(9); hs=[h for h in s.holes.list if h[0]<2 and -2<h[2]<2.3 and -14<h[1]<26]; n=1500; k=R.integers(0,len(hs),n); s.q=np.array([(hs[i][1],.3,hs[i][2]) for i in k]); s.qt=np.array([hs[i][4] for i in k])+R.uniform(0,46,n); s.qa=s.q+np.stack([R.normal(size=n)*5,R.uniform(.3,2.6,n),R.normal(size=n)*1.1],1); s.qa[:,2]=np.clip(s.qa[:,2],-2.1,2.2); s.qr=R.uniform(.003,.014,n); s.st=Streaks('draught'); m,g,o=mat('paper'); g.put(o.inputs[0],g('ShaderNodeBsdfDiffuse',{'Color':(.8,.8,.78,1)})); s.st.me.materials.clear(); s.st.me.materials.append(m)
    def blow(s,f):
        a=(f-s.qt)/16; on=(a>-.5)&(a<1); a=np.clip(a[on],0,1)[:,None]; P0=lambda w:s.qa[on]+(s.q[on]-s.qa[on])*w**2.2; s.st.set(P0(a),P0(np.minimum(a+.03,1)),s.qr[on],np.ones((on.sum(),3)))
    def set(s,f):
        for c in CLOCK: c.default_value=f
        a=f-s.T; fl=1 if a<50 else (.15 if math.sin(a*2.7)+math.sin(a*1.3)>.2 else .9) if a<96 else .0
        for v,p in POWER: v.default_value=p*max(fl,.02)*(3 if s.inside else 1)
        s.air.set(f) if s.air else s.blow(f); s.sp.at(f); s.rd.at(f); [b.set(f) for b in s.bl]
