"""Everything that moves or burns. Times in frames (24 a second), lengths in metres."""
import os
from lib import *
import random
FPS=24
ROOT=os.environ.get('TRAILER','.')+'/'
def link(o): bpy.context.scene.collection.objects.link(o); return o
def smooth(a,b,x): t=min(1,max(0,(x-a)/(b-a))); return t*t*(3-2*t)
def lerp(a,b,t): return a+(b-a)*t
V=Vector
def turn(nose,up=(0,0,1)):
    z=V(nose).normalized(); u=V(up); u=u-z*u.dot(z)
    if u.length<1e-4: u=V((1,0,0))-z*z.x
    x=-u.normalized(); y=z.cross(x); return Matrix((x,y,z)).transposed().to_quaternion()
def look(at,to,up=(0,0,1)):
    z=(V(at)-V(to)).normalized(); x=V(up).cross(z).normalized(); return Matrix((x,z.cross(x),z)).transposed().to_quaternion()
# --- movement -----------------------------------------------------------------------------------------------------
class Stage:
    """Movers give place and turn for any time; three keys around the picture make the motion blur true."""
    def __init__(s): s.movers=[]; s.each=[]
    def move(s,o,fn):
        o.rotation_mode='QUATERNION'; o.keyframe_insert('location',frame=0); o.keyframe_insert('rotation_quaternion',frame=0)
        a=o.animation_data; bag=a.action.layers[0].strips[0].channelbag(a.action_slot); cs=[]
        for p,n in(('location',3),('rotation_quaternion',4)):
            for i in range(n):
                c=bag.fcurves.find(p,index=i); c.keyframe_points.add(2); [setattr(k,'interpolation','LINEAR') for k in c.keyframe_points]; cs.append(c)
        s.movers.append((o,fn,cs)); return o
    def go(s,f):
        for o,fn,cs in s.movers:
            ks=[]; last=None
            for t in(f-1,f,f+1):
                p,q=fn(t); q=q.copy()
                if last and last.dot(q)<0: q.negate()
                last=q; ks.append((*p,*q))
            for i,c in enumerate(cs): c.keyframe_points.foreach_set('co',[v for t,k in zip((f-1,f,f+1),ks) for v in(t,k[i])]); c.update()
        for fn in s.each: fn(f)
        bpy.context.scene.frame_set(f)
# --- meshes -------------------------------------------------------------------------------------------------------
MESH={}
def model(name):
    """A whole model as one mesh, so that hundreds of them cost little."""
    if name in MESH: return MESH[name]
    root=load(name); bpy.context.view_layer.update(); parts=[o for o in root.children_recursive if o.type=='MESH']
    for o in parts:
        m=o.matrix_world.copy(); o.data=o.data.copy(); o.data.transform(m); o.parent=None; o.matrix_world=Matrix()
        if 'UVMap' not in o.data.uv_layers and o.data.uv_layers: o.data.uv_layers[0].name='UVMap'
    with bpy.context.temp_override(active_object=parts[0],selected_objects=parts,selected_editable_objects=parts): bpy.ops.object.join()
    me=parts[0].data; bpy.data.objects.remove(parts[0])
    for o in [root,*root.children_recursive]: bpy.data.objects.remove(o)
    MESH[name]=me; return me
class Boxes:
    """Builds from boxes and prisms with the surfaces of the game, one tile = 8 m."""
    def __init__(s): s.v=[];s.f=[];s.m=[];s.names=[];s.uv=[];s.smooth=[]
    def mat(s,n):
        if n not in s.names: s.names.append(n)
        return s.names.index(n)
    def face(s,pts,mat,smooth=False):
        k=len(s.v); s.v+=pts; s.f.append(tuple(range(k,k+len(pts)))); s.m.append(s.mat(mat)); s.smooth.append(smooth)
        a,b,c=(V(p) for p in pts[:3]); n=(b-a).cross(c-a); i=max(range(3),key=lambda j:abs(n[j])); u,w=[j for j in range(3) if j!=i]
        s.uv+=[(p[u]/8,p[w]/8) for p in pts]
    def box(s,c,d,mat,turn=None,taper=1.):
        q=turn or Quaternion(); h=V(d)/2; c=V(c)
        P=[tuple(c+q@V((x*h.x*(taper if z>0 else 1),y*h.y*(taper if z>0 else 1),z*h.z))) for z in(-1,1) for y in(-1,1) for x in(-1,1)]
        for q_ in((0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)): s.face([P[i] for i in q_],mat)
    def prism(s,z0,z1,ring0,ring1,mat,caps=True,smooth=False):
        n=len(ring0); A=[(x,y,z0) for x,y in ring0]; B=[(x,y,z1) for x,y in ring1]
        for i in range(n): j=(i+1)%n; s.face([A[i],A[j],B[j],B[i]],mat,smooth)
        if caps: s.face(A[::-1],mat); s.face(B,mat)
    def tube(s,a,b,r0,r1,mat,n=16,caps=True):
        a,b=V(a),V(b); q=(b-a).to_track_quat('Z','Y'); A,B=([tuple(c+q@V((r*math.cos(2*math.pi*i/n),r*math.sin(2*math.pi*i/n),0))) for i in range(n)] for c,r in((a,r0),(b,r1)))
        for i in range(n): j=(i+1)%n; s.face([A[i],A[j],B[j],B[i]],mat,True)
        if caps: s.face(A[::-1],mat); s.face(B,mat)
    def done(s,name,materials=None):
        me=bpy.data.meshes.new(name); me.from_pydata(s.v,[],s.f); uv=me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv',np.array(s.uv,np.float32).ravel())
        for n in s.names: me.materials.append((materials or material)(n))
        me.polygons.foreach_set('material_index',s.m); me.polygons.foreach_set('use_smooth',s.smooth); me.update(); return me
def ring(w,h,cut): return [(w-cut,-h),(w,-h+cut),(w,h-cut),(w-cut,h),(-w+cut,h),(-w,h-cut),(-w,-h+cut),(-w+cut,-h)]
BIG_ENGINES=[(0,0,-212),(17,13,-206),(-17,13,-206),(17,-13,-206),(-17,-13,-206)]
def dreadnought():
    """A capital ship, 420 m: plates of armour around a spine, towers, turrets, radiators."""
    if 'dread' in MESH: return MESH['dread']
    b=Boxes(); R=random.Random(4)
    secs=[(-190,24,20),(-150,30,25),(-60,27,22),(-52,20,16),(-30,20,16),(-22,34,26),(70,31,23),(78,22,16),(96,22,16),(104,27,19),(175,15,10),(206,5,4)]
    for (z0,w0,h0),(z1,w1,h1) in zip(secs,secs[1:]): b.prism(z0,z1,ring(w0,h0,min(w0,h0)*.42),ring(w1,h1,min(w1,h1)*.42),'hull' if abs(z1-z0)>20 else 'dark')
    def at(z):
        for (z0,w0,h0),(z1,w1,h1) in zip(secs,secs[1:]):
            if z0<=z<=z1: t=(z-z0)/(z1-z0); return lerp(w0,w1,t),lerp(h0,h1,t)
        return 0,0
    for i in range(1500):
        z=R.uniform(-188,172); w,h=at(z); side=R.choice((0,1,2,3)); k=R.random()
        L,W,D=(R.uniform(8,26),R.uniform(5,12),R.uniform(.5,1.6)) if k<.28 else (R.uniform(1.5,7),R.uniform(1,4),R.uniform(.4,2.6)); mat=R.choices(('hull','armor','dark','steel','shell'),(6,3,3,1,1))[0]
        if side<2: s_=1 if side else -1; y=R.uniform(-h*.55,h*.55); b.box((s_*(w+D*.3),y,z),(D,W,L),mat)
        else: s_=1 if side==3 else -1; x=R.uniform(-w*.55,w*.55); b.box((x,s_*(h+D*.3),z),(W,D,L),mat)
    for z0,z1 in((-145,-64),(-18,66),(108,160)): # rows of windows
        for s_ in(-1,1):
            for row in range(5):
                z=z0
                while z<z1:
                    n=R.randint(2,9)
                    if R.random()<.55:
                        for j in range(n):
                            w,h=at(z+j*1.5); b.box((s_*(w+.25),(row-2)*h*.2,z+j*1.5),(.9,.7,.8),'window')
                    z+=n*1.5+R.uniform(2,9)
    # towers on the top, which is -x
    b.box((-44,0,-95),(34,16,46),'hull',taper=.8); b.box((-62,0,-98),(16,22,26),'armor'); b.box((-64,0,-84),(8,24,2.2),'window'); b.box((-72,0,-100),(10,8,14),'dark')
    for y in(-5,0,5): b.tube((-75,y,-102),(-98-abs(y)*2,y,-102),.35,.1,'steel',6)
    b.box((-98,0,-102),(1,1,1),'red')
    for z,x in((20,-1),(45,-1),(-120,1),(-90,1),(20,1),(50,1),(125,-1),(125,1)): # twin turrets
        w,h=at(z); c=V((x*(w+3.2),0,z)); b.tube(c-V((x*4,0,0)),c+V((x*2.4,0,0)),6.5,5.2,'armor',10); b.box(c+V((x*3.6,0,1)),(5,8,11),'hull')
        for y in(-2,2): b.tube(c+V((x*3.8,y,5)),c+V((x*3.8,y,24)),.75,.55,'dark',10)
    for s_ in(-1,1): # radiators
        for z in(-170,-142,-35): b.box((0,s_*52,z),(.7,46,20),'radiator'); b.box((0,s_*52,z+11),(1.6,50,1.6),'steel')
    b.box((0,0,-196),(44,38,14),'dark')
    for x,y,z in BIG_ENGINES:
        r=10 if x==0 else 7.5; b.tube((x,y,z+18),(x,y,z+9),r*.5,r*.55,'steel',24); b.tube((x,y,z+9),(x,y,z),r*.55,r,'nozzle',32,False)
        for k in range(4): b.tube((x,y,z+1+2*k),(x,y,z+1.7+2*k),r*(1-.045*k)*1.0,r*(1-.045*k)*1.0,'steel',32)
    for s_ in(-1,1):
        for z in(-30,40): b.box((0,s_*(at(z)[1]+.5),z),(7,.8,26),'orange')
    me=b.done('dread'); MESH['dread']=me; return me
ENGINES={**{n:[tuple((e[0],-e[2],e[1])) for e in INFO['looks'][n]['engines']] for n in('kestrel','heron','albatross')},'dread':BIG_ENGINES}
SIZE={'kestrel':.6,'heron':.95,'albatross':1.,'dread':2.6}
FL={}
def flamemesh(kind):
    if kind in FL: return FL[kind]
    L,r0,r1,S,k={'core':(1,.02,.012,24,48),'veil':(1,.022,.085,24,64),'wide':(1.2,.03,.26,24,64)}[kind]; v=[];f=[]
    for j in range(S+1):
        s=j/S; r=r0+(r1-r0)*s**.75
        if kind=='core': r=r0*(1-.75*s)
        v+=[(r*math.cos(2*math.pi*i/k),r*math.sin(2*math.pi*i/k),-L*s) for i in range(k)]
    for j in range(S):
        for i in range(k): f.append((j*k+i,j*k+(i+1)%k,(j+1)*k+(i+1)%k,(j+1)*k+i))
    me=bpy.data.meshes.new('fl'+kind); me.from_pydata(v,[],f); me.polygons.foreach_set('use_smooth',[True]*len(f))
    m,g,out=mat('fl'+kind); tc=g('ShaderNodeTexCoord').outputs['Object']; zz=g.m('DIVIDE',g.m('MULTIPLY',g('ShaderNodeSeparateXYZ',{0:tc}).outputs[2],-1),L); geo=g('ShaderNodeNewGeometry')
    st,p,fall,col={'core':(42,1.4,3.,(.72,.86,1)),'veil':(2.6,1.7,4.2,(.28,.5,1)),'wide':(.6,1.5,3.6,(.22,.36,1))}[kind]
    fc=g.m('POWER',g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])),p); oi=g('ShaderNodeObjectInfo'); pw=g('ShaderNodeSeparateColor',{0:oi.outputs['Color']})
    mp=g('ShaderNodeMapping',{'Vector':tc,'Scale':(45,45,1.7)}); W=g.m('MULTIPLY',pw.outputs[1],100); no=g('ShaderNodeTexNoise',{'Vector':mp.outputs[0],'Detail':4,'W':W},noise_dimensions='4D')
    fd=g.m('MULTIPLY',g.m('EXPONENT',g.m('MULTIPLY',zz,-fall)),g.m('SUBTRACT',1,zz,clamp=True))
    e=g('ShaderNodeEmission',{'Color':(*col,1),'Strength':g.m('MULTIPLY',g.m('MULTIPLY',fd,fc),g.m('MULTIPLY',g.m('MULTIPLY',pw.outputs[0],st),g.m('MULTIPLY_ADD',no.outputs[0],1.2,.4)))})
    g.put(out.inputs[0],g('ShaderNodeAddShader',{0:e.outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]})); me.materials.append(m); FL[kind]=me; return me
class Ship:
    def __init__(s,kind,paint=(1,1,1),lit=False,flames=('core','veil','wide'),scale=1.):
        s.kind=kind; s.o=link(bpy.data.objects.new(kind,dreadnought() if kind=='dread' else model(kind))); s.o.color=(*paint,1); s.o.rotation_mode='QUATERNION'; s.o.scale=(scale,)*3; s.fl=[]; s.lights=[]
        k=SIZE[kind]; L=95*k
        for e in ENGINES.get(kind,[]):
            for n in flames:
                o=link(bpy.data.objects.new('fl',flamemesh(n))); o.parent=s.o; o.location=e; o.scale=(L,)*3; o.visible_shadow=False; o.visible_diffuse=False; s.fl.append((o,L))
            if lit: l=bpy.data.lights.new('f','POINT'); l.color=(.45,.65,1); l.shadow_soft_size=2*k; o=link(bpy.data.objects.new('f',l)); o.parent=s.o; o.location=V(e)+V((0,0,-9*k)); s.lights.append((l,9e5*k*k))
        s.burn(0)
    def burn(s,p,f=0):
        """Power 0..1 and how far the gas has come."""
        for i,(o,L) in enumerate(s.fl):
            o.hide_render=p<=.002; o.color=(p*(1+.12*math.sin(f*2.3+i)),(f*.013+i*.37)%1,0,1); o.scale=(L*min(1,.6+.4*p),)*2+(L*(.25+.75*min(1,p)),)
        for l,e in s.lights: l.energy=e*p
# --- light without bodies -----------------------------------------------------------------------------------------
def glow(name='glow',attr='hv'):
    """Emission by the colour at the corners; lets everything behind it through."""
    if name in bpy.data.materials: return bpy.data.materials[name]
    m,g,o=mat(name); a=g('ShaderNodeAttribute',attribute_name=attr); e=g('ShaderNodeEmission',{'Color':a.outputs[0],'Strength':1}); g.put(o.inputs[0],e); return m
class Streaks:
    """Many thin glowing needles in one mesh, made anew for every picture: tracers, sparks, ice."""
    def __init__(s,name='streaks',material_=None): s.me=bpy.data.meshes.new(name); s.me.materials.append(material_ or glow()); s.o=link(bpy.data.objects.new(name,s.me)); s.o.visible_shadow=False
    def set(s,a,b,r,col):
        """From a to b (n,3), radius r (n,), colour (n,3) as light."""
        n=len(a); s.me.clear_geometry()
        if not n: return
        a=np.asarray(a,float);b=np.asarray(b,float); r=np.broadcast_to(np.asarray(r,float),(n,)); d=b-a; L=np.linalg.norm(d,axis=1); d=np.where(L[:,None]>1e-6,d/np.maximum(L,1e-9)[:,None],[0,0,1.]); short=L<2*r; a=np.where(short[:,None],(a+b)/2-d*r[:,None],a); b=np.where(short[:,None],a+2*d*r[:,None],b)
        u=np.cross(d,np.where(np.abs(d[:,2:3])<.9,[0,0,1.],[1.,0,0])); u/=np.linalg.norm(u,axis=1,keepdims=True); w=np.cross(d,u); mid=a*.35+b*.65
        k=[mid+(u*math.cos(t)+w*math.sin(t))*r[:,None] for t in(0,2.094,4.189)]; v=np.stack([a,*k,b],1).reshape(-1,3); base=np.arange(n)[:,None,None]*5
        F=(np.array([[0,2,1],[0,3,2],[0,1,3],[4,1,2],[4,2,3],[4,3,1]])[None]+base).reshape(-1)
        me=s.me; me.vertices.add(5*n); me.vertices.foreach_set('co',v.astype(np.float32).ravel()); me.loops.add(len(F)); me.loops.foreach_set('vertex_index',F.astype(np.int32)); me.polygons.add(6*n); me.polygons.foreach_set('loop_start',np.arange(0,18*n,3,dtype=np.int32)); me.update(calc_edges=True)
        c=me.attributes.get('hv') or me.attributes.new('hv','FLOAT_VECTOR','POINT'); c.data.foreach_set('vector',np.repeat(np.asarray(col,float),5,0).astype(np.float32).ravel()); me.update()
def heat(t):
    """Colour of glowing metal, t 1 hot .. 0 cold."""
    t=np.clip(np.asarray(t,float),0,1)[:,None]; return np.concatenate([t**.8,t**1.9*.62,t**3.6*.35],1)
class Sparks:
    """Fragments that fly off in straight lines for ever and cool down."""
    def __init__(s,seed=0): s.r=np.random.default_rng(seed); s.p=[];s.v=[];s.t=[];s.k=[];s.size=[];s.life=[]; s.st=Streaks('sparks')
    def burst(s,at,t,n,speed,dirn=None,spread=1.,size=.05,life=30,power=40,base=(0,0,0)):
        d=s.r.normal(size=(n,3)); d/=np.linalg.norm(d,axis=1,keepdims=True)
        if dirn is not None: d=np.array(V(dirn).normalized())+d*spread*s.r.random((n,1)); d/=np.linalg.norm(d,axis=1,keepdims=True)
        s.p.append(np.tile(np.array(at,float),(n,1))); s.v.append(d*(speed*s.r.random((n,1))**.6+speed*.08)/FPS+np.array(base)/FPS); s.t.append(np.full(n,float(t))); s.k.append(np.full(n,float(power))); s.size.append(size*(.4+s.r.random(n)**2*1.6)); s.life.append(life*(.35+s.r.random(n)))
    def pack(s): s.p,s.v,s.t,s.k,s.size,s.life=(np.concatenate(x) for x in(s.p,s.v,s.t,s.k,s.size,s.life)); return s
    def at(s,f):
        if isinstance(s.p,list):
            if not s.p: return
            s.pack()
        a=f-s.t; on=(a>=0)&(a<s.life); a=a[on]; q=a/s.life[on]; p0=s.p[on]+s.v[on]*np.maximum(a-.25,0)[:,None]; p1=s.p[on]+s.v[on]*(a+.25)[:,None]
        s.st.set(p0,p1,s.size[on],heat((1-q)**1.3)*s.k[on][:,None]*((1-q)**1.5)[:,None])
# --- explosions ---------------------------------------------------------------------------------------------------
def ball():
    if 'ball' in FL: return FL['ball']
    o=sphere('b',1,(0,0,0),96); me=o.data; bpy.data.objects.remove(o); m,g,out=mat('ball'); geo=g('ShaderNodeNewGeometry'); oi=g('ShaderNodeSeparateColor',{0:g('ShaderNodeObjectInfo').outputs['Color']}); tc=g('ShaderNodeTexCoord').outputs['Object']
    fc=g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])); n=g('ShaderNodeTexNoise',{'Vector':tc,'Scale':2.6,'Detail':7,'Roughness':.62,'Distortion':.9,'W':g.m('MULTIPLY',oi.outputs[2],50)},noise_dimensions='4D').outputs[0]
    k=g.m('MULTIPLY',g.m('POWER',fc,2.6),g.m('POWER',g.m('MULTIPLY_ADD',n,2.4,-.75,clamp=True),1.6)); c=g.ramp(g.m('MULTIPLY',oi.outputs[1],g.m('MULTIPLY_ADD',n,1.,.4)),[(0,(.10,.03,.02)),(.3,(.9,.16,.03)),(.6,(1,.5,.14)),(.95,(1,.93,.8))])
    e=g('ShaderNodeEmission',{'Color':c,'Strength':g.m('MULTIPLY',k,oi.outputs[0])}); g.put(out.inputs[0],g('ShaderNodeAddShader',{0:e.outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]})); me.materials.append(m); FL['ball']=me; return me
class Blast:
    """Without air there is no fire ball that hangs: a flash, a thin shell that flies apart, glowing pieces."""
    def __init__(s,at,t,size,base=(0,0,0),light=True,seed=0):
        s.at,s.t,s.size,s.base=V(at),t,size,V(base)/FPS; s.o=[link(bpy.data.objects.new('ball',ball())) for _ in range(3)]; s.seed=seed
        for i,o in enumerate(s.o): o.visible_shadow=False; o.visible_diffuse=False; o.rotation_euler=(seed*1.7+i*2,seed+i,i*1.3)
        s.l=None
        if light: l=bpy.data.lights.new('b','POINT'); l.color=(1,.66,.36); s.l=l; s.lo=link(bpy.data.objects.new('b',l)); l.shadow_soft_size=size*.3
    def set(s,f):
        a=f-s.t; on=a>=0
        for i,o in enumerate(s.o):
            o.hide_render=not on or a>46
            if not o.hide_render:
                o.location=s.at+s.base*a; x=a/FPS; r=s.size*(.16+(.9+.5*i)*(1-math.exp(-2.6*x*(1+.2*i)))); o.scale=(r,)*3; h=math.exp(-a/7); o.color=((13*math.exp(-a/1.8)+1.7*math.exp(-a/9))*(1-.25*i),.25+.75*h,(s.seed*.13+i*.31)%1,1)
        if s.l: s.lo.location=s.at+s.base*max(a,0); s.l.energy=(s.size**2*2.6e4*(math.exp(-a/1.8)+.06*math.exp(-a/10)) if on else 0)
class Rounds:
    """Fire of guns: every round flies straight from where the gun was."""
    def __init__(s): s.t=[];s.p=[];s.v=[];s.c=[];s.r=[];s.L=[];s.end=[]; s.st=Streaks('rounds')
    def stream(s,gun,to,t0,t1,every=1.2,speed=1100,spread=.006,col=(34,15,4),r=.16,length=.8,life=60,seed=0,base=(0,0,0)):
        """gun(t) -> place, to(t) -> target place; speed in m/s."""
        R=np.random.default_rng(seed); ts=np.arange(t0,t1,every)
        for t in ts:
            a=np.array(gun(t),float); d=np.array(to(t),float)-a; L=np.linalg.norm(d); d=d/L+R.normal(size=3)*spread; s.t.append(t); s.p.append(a); s.v.append(d*speed/FPS+np.array(base)/FPS); s.c.append(np.array(col)*(.6+R.random()*.8)); s.r.append(r); s.L.append(length); s.end.append(life)
    def at(s,f):
        if not s.t: return
        t,p,v,c,r,L,e=(np.array(x) for x in(s.t,s.p,s.v,s.c,s.r,s.L,s.end)); a=f-t; on=(a>0)&(a<e); a=a[on][:,None]; h=p[on]+v[on]*a; s.st.set(h-v[on]*np.minimum(a,L[on][:,None]),h,r[on],c[on])
class Missiles:
    """Burning all the way, on curves: fn(t) in place, life t0..t1."""
    def __init__(s): s.m=[]; s.st=Streaks('missiles')
    def add(s,p0,v0,p1,t0,t1,bend=0.,seed=0):
        R=np.random.default_rng(seed); p0,v0,p1=(np.array(x,float) for x in(p0,v0,p1)); s.m.append((p0,v0,p1,t0,t1,R.normal(size=3)*bend))
    def pos(s,m,t):
        p0,v0,p1,t0,t1,b=m; x=np.clip((t-t0)/(t1-t0),0,1); w=x**1.7; return p0+v0*(t-t0)/FPS*(1-w)+(p1-p0)*w+b*np.sin(np.pi*x)
    def at(s,f):
        a,b,r,c=[],[],[],[]
        for m in s.m:
            if m[3]<f<m[4]:
                h=s.pos(m,f); q=s.pos(m,f-.7); d=h-q; n=np.linalg.norm(d)+1e-6; d/=n; a+= [h-d*46,h-d*14,h-d*3]; b+=[h,h,h]; r+=[.35,.8,1.1]; c+=[(1.2,2.,5),(9,13,26),(60,64,80)]
        s.st.set(a,b,r,c) if a else s.st.set(np.zeros((0,3)),np.zeros((0,3)),0,np.zeros((0,3)))
def sunball(sd,dist=3e6,power=900):
    o=sphere('sunball',dist*.0062,V(sd).normalized()*dist,64); m,g,out=mat('sunball'); g.put(out.inputs[0],g('ShaderNodeEmission',{'Color':(1,.95,.86,1),'Strength':power})); o.data.materials.append(m); o.visible_diffuse=False; o.visible_glossy=False; o.visible_shadow=False; return o
# --- planets of the trailer ---------------------------------------------------------------------------------------
def jupiter(r,at,sd,q):
    o=sphere('jupiter',r,at,1024); o.rotation_mode='QUATERNION'; o.rotation_quaternion=q; m,g,out=mat('jup'); tc=g('ShaderNodeTexCoord'); uv=tc.outputs['UV']; ob=tc.outputs['Object']
    st=g('ShaderNodeMapping',{'Vector':ob,'Scale':(7/r,7/r,26/r)}).outputs[0]; n1=g('ShaderNodeTexNoise',{'Vector':st,'Scale':1.,'Detail':8,'Roughness':.6,'Distortion':1.2})
    off=g('ShaderNodeVectorMath',{0:n1.outputs[1],1:(.5,.5,.5)},operation='SUBTRACT').outputs[0]; of=g('ShaderNodeVectorMath',{0:off,1:(.016,.010,0)},operation='MULTIPLY').outputs[0]; u=g('ShaderNodeVectorMath',{0:uv,1:of}).outputs[0]
    t=g('ShaderNodeTexImage',{'Vector':u},image=img(P+'textures/jupiter.jpg'),interpolation='Cubic').outputs[0]
    s2=g('ShaderNodeMapping',{'Vector':ob,'Scale':(22/r,22/r,120/r)}).outputs[0]; n2=g('ShaderNodeTexNoise',{'Vector':s2,'Scale':1.,'Detail':9,'Roughness':.65,'Distortion':2.2}).outputs[0]
    c=g.mix(.55,t,g.ramp(n2,[(.3,(.62,.55,.5)),(.52,(1,1,1)),(.7,(1.25,1.2,1.12))]),'MULTIPLY'); c=g.mix(1,g('ShaderNodeGamma',{'Color':c,'Gamma':1.7}).outputs[0],(.78,.62,.48,1),'MULTIPLY')
    b=g('ShaderNodeBsdfDiffuse',{'Color':c,'Roughness':1}); geo=g('ShaderNodeNewGeometry'); g.put(out.inputs[0],b); o.data.materials.append(m)
    atmosphere(r,at,sd,color=(.75,.62,.5),dusk=(.9,.4,.18),power=.16,H=.0012,top=.006); return o
def moon(r,at,q):
    o=sphere('moon',r,at,1024); o.rotation_mode='QUATERNION'; o.rotation_quaternion=q; m,g,out=mat('moon'); tc=g('ShaderNodeTexCoord'); t=g('ShaderNodeTexImage',{'Vector':tc.outputs['UV']},image=img(P+'textures/moon.jpg'),interpolation='Cubic').outputs[0]
    sc=g('ShaderNodeMapping',{'Vector':tc.outputs['Object'],'Scale':(1/r,)*3}).outputs[0]; n=g('ShaderNodeTexNoise',{'Vector':sc,'Scale':60,'Detail':10,'Roughness':.62}).outputs[0]
    h=g.m('MULTIPLY',n,1.); v=[]
    for s_,a in((28,1.),(75,.5),(190,.25),(480,.12)):
        d=g('ShaderNodeTexVoronoi',{'Vector':sc,'Scale':s_}).outputs['Distance']; h=g.m('ADD',h,g.m('MULTIPLY',g.ramp(d,[(0,(0,)*3),(.22,(.1,)*3),(.34,(1,)*3),(.5,(.55,)*3)]),a))
    rel=g('ShaderNodeTexImage',{'Vector':tc.outputs['UV']},image=img(P+'textures/moon-relief.jpg',True),interpolation='Cubic').outputs[0]
    bp=g('ShaderNodeBump',{'Strength':1,'Distance':r*.0016,'Height':h}); c=g.mix(.5,t,g.ramp(n,[(.3,(.7,)*3),(.7,(1.15,)*3)]),'MULTIPLY'); g.put(out.inputs[0],g('ShaderNodeBsdfDiffuse',{'Color':c,'Roughness':1,'Normal':bp.outputs[0]})); o.data.materials.append(m); return o
def cam(lens=35,f=None):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.sensor_width=36; c.clip_start=.05; c.clip_end=8e6; o=link(bpy.data.objects.new('c',c)); bpy.context.scene.camera=o
    if f: c.dof.use_dof=True; c.dof.aperture_fstop=f
    return o
def shake(t,a,seed=0): return V([a*(math.sin(t*1.9+seed+i*2.1)+.6*math.sin(t*4.3+seed*2+i)+.35*math.sin(t*9.1+i*3)) for i in range(3)])
