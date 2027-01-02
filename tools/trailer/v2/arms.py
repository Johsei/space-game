"""Weapons at work, for every battle of the second cut: guns that turn to what they shoot at, pale rounds that miss or really hit, missiles with body and exhaust."""
import sys; sys.path[:0]=[__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__))),__import__('os').path.dirname(__import__('os').path.abspath(__file__))]
from shots2 import *; import steel; from steel import Build,on
from mathutils.bvhtree import BVHTree
PALE=(15,12.2,8.6)
_P={}
def gunparts():
    if 'pdc' in _P: return _P['foot'],_P['pdc']
    c=Build(); c.lathe((0,0,-.9),(0,0,1),[(0,1.55),(1.0,1.55),(1.16,1.40),(1.16,1.16),(.9,1.1),(.9,0)],'slate',32); f=c.done('foot',.04,1,.6)
    c=Build(); c.lathe((0,0,0),(0,0,1),[(1.08*math.sin(a),1.08*math.cos(a)) for a in np.linspace(-math.pi/2,math.pi/2,20)],'plate',32); [c.lathe((0,s*1.02,0),(0,s,0),[(0,.42),(.14,.42),(.18,.34),(.18,0)],'slate',20) for s in(-1,1)]; c.box((.75,0,0),(1.1,.78,.78),'slate',cut=.14); c.tube((1.2,0,0),(2.2,0,0),.36,.34,'slate',20); [c.tube((2.1,.19*math.cos(k*math.pi/3),.19*math.sin(k*math.pi/3)),(4.9,.19*math.cos(k*math.pi/3),.19*math.sin(k*math.pi/3)),.066,.066,'gun',8) for k in range(6)]; [c.lathe((x,0,0),(1,0,0),[(0,.29),(.12,.29)],'gun',20,False) for x in(3.2,4.2,4.6)]; c.box((.45,0,.98),(.7,.55,.34),'slate',cut=.1); p=c.done('pdc',.03,1,.6)
    for o in(f,p): o.hide_render=True; o.location=(0,0,-9e6)
    _P['foot'],_P['pdc']=f,p; return f,p
def _flash():
    if 'fl' in _P: return _P['fl']
    f=Build(); f.lathe((0,0,0),(1,0,0),[(0,.10),(.35,.30),(1.0,.20),(2.3,0)],'lamp',10); x=f.done('flash',0); m,g,out=mat('flash2'); z=g('ShaderNodeSeparateXYZ',{0:g('ShaderNodeTexCoord').outputs['Object']}).outputs[0]; e=g('ShaderNodeEmission',{'Color':(1,.80,.55,1),'Strength':g.m('MULTIPLY',55,g.m('EXPONENT',g.m('MULTIPLY',z,-.7)))}); g.put(out.inputs[0],e); x.data.materials.clear(); x.data.materials.append(m); x.hide_render=True; x.location=(0,0,-9e6); _P['fl']=x; return x
class Turret:
    """A ball gun on a ship. pose(t) -> (place, turn) of the ship; plan: [(t0,t1,target(t))] in the order in which it turns to them."""
    def __init__(s,st,pose,at,n,plan,scale=1.,rounds=None,every=.34,speed=1150,spread=.004,r=.05,seed=0,life=60,slew=8.,parent=None,fire=None):
        f,p=gunparts(); s.pose,s.at,s.n,s.plan,s.k=pose,V(at),V(n).normalized(),plan,scale; s.speed=speed; s.fire=fire
        s.foot=link(f.copy()); s.ball=link(p.copy()); s.fl=link(_flash().copy())
        for o in(s.foot,s.ball,s.fl): o.hide_render=False; o.scale=(scale,)*3
        s.fl.visible_shadow=False; qf=on(0,s.n,(1,0,0) if abs(s.n.x)<.9 else (0,0,1)); st.move(s.foot,lambda t:(lambda P,Q:(P+Q@(s.at+s.n*.2*scale),Q@qf))(*pose(t))); st.move(s.ball,lambda t:(s.pivot(t),s.turn(t)))
        st.move(s.fl,lambda t:(s.pivot(t)+s.turn(t)@V((4.95*scale,0,0)),s.turn(t))); l=bpy.data.lights.new('mf','POINT'); l.color=(1,.78,.5); l.shadow_soft_size=.5*scale; s.l=link(bpy.data.objects.new('mf',l)); R=random.Random(seed)
        def each(t):
            on_=any(a<=t<b for a,b,_ in plan) and math.sin(t*7.3+seed)>-.75; s.fl.hide_render=not on_; k=.7+.6*R.random(); s.fl.scale=(scale*k*1.3,scale*k,scale*k); s.l.location=s.pivot(t)+s.turn(t)@V((6.5*scale,0,0)); s.l.data.energy=1700*scale*scale*k if on_ else 0
        st.each.append(each)
        for i,(a,b,to) in enumerate(plan):
            if rounds: rounds.stream(lambda t:s.pivot(t)+s.turn(t)@V((5*scale,0,0)),lambda t,to=to:s.lead(t,to),a,b,every,speed,spread,PALE,r,.20,life,seed*13+i)
    def pivot(s,t): P,Q=s.pose(t); return P+Q@(s.at+s.n*.95*s.k)
    def lead(s,t,to):
        p=s.pivot(t); q=V(to(t))
        for _ in range(3): q=V(to(t+(q-p).length/s.speed*FPS))
        return q
    def aimdir(s,t):
        """Where it looks: at its target while it fires, and on the way between targets smoothly round."""
        L=s.plan
        for i,(a,b,to) in enumerate(L):
            if t<a:
                p=s.pivot(t); d1=(s.lead(a,to)-p).normalized()
                if i==0: P,Q=s.pose(t); d0=(Q@(s.n*.35+V(s.rest if hasattr(s,'rest') else (0,0,1)))).normalized(); t0=a-9
                else: d0=(s.lead(L[i-1][1],L[i-1][2])-p).normalized(); t0=max(L[i-1][1],a-9)
                k=smooth(t0,a,t); return d0.slerp(d1,k) if d0.dot(d1)>-.999 else d1
            if t<=b: return (s.lead(t,to)-s.pivot(t)).normalized()
        a,b,to=L[-1]; return (s.lead(b,to)-s.pivot(t)).normalized()
    def turn(s,t):
        d=s.aimdir(t); P,Q=s.pose(t); n=Q@s.n; z=(n-d*n.dot(d)); z=z.normalized() if z.length>1e-3 else d.orthogonal().normalized(); return Matrix((d,z.cross(d),z)).transposed().to_quaternion()
    def clear(s,times):
        """Smallest angle over its own deck while it fires, sine; below zero it would shoot into its own ship."""
        return min((s.pose(t)[1]@s.n).dot(s.aimdir(t)) for t in times for a,b,_ in s.plan if a<=t<=b) if s.plan else 1
def missilemesh():
    if 'ms' in _P: return _P['ms']
    f=Build(); f.lathe((0,0,0),(1,0,0),[(0,.30),(.1,.40),(4.6,.40),(5.1,.33),(5.8,.14),(6.0,0)],'smooth',18); [f.box((.55,.58*math.cos(a),.58*math.sin(a)),(.9,.42 if abs(math.cos(a))>.5 else .05,.05 if abs(math.cos(a))>.5 else .42),'slate') for a in(0,1.57,3.14,4.71)]; f.lathe((1.5,0,0),(1,0,0),[(0,.405),(0,.415),(.3,.415),(.3,.405)],'red_',18,False); x=f.done('ms',0); _P['ms']=x.data; bpy.data.objects.remove(x); return _P['ms']
def trailmat():
    m,g,out=mat('trailm'); a=g('ShaderNodeSeparateXYZ',{0:g('ShaderNodeAttribute',attribute_name='tv').outputs[1]}); age,ln,hot=a.outputs; geo=g('ShaderNodeNewGeometry'); fc=g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])); tc=g('ShaderNodeTexCoord').outputs['Object']
    n=g('ShaderNodeTexNoise',{'Vector':tc,'Scale':.28,'Detail':6,'Roughness':.62}).outputs[0]; al=g.m('MULTIPLY',g.m('MULTIPLY',g.m('POWER',fc,2.2),g.m('POWER',g.m('SUBTRACT',1,age,clamp=True),1.7)),g.m('MULTIPLY',g.m('MULTIPLY_ADD',n,3.2,-1.05,clamp=True),.42),clamp=True)
    b=g('ShaderNodeBsdfDiffuse',{'Color':(.82,.80,.78,1)}); e=g('ShaderNodeEmission',{'Color':g.mix(hot,(1,.42,.16,1),(1,.86,.66,1)),'Strength':g.m('MULTIPLY',g.m('POWER',hot,1.6),34.)}); mx=g('ShaderNodeMixShader',{0:al,1:g('ShaderNodeBsdfTransparent').outputs[0],2:b.outputs[0]}); g.put(out.inputs[0],g('ShaderNodeAddShader',{0:mx.outputs[0],1:g('ShaderNodeMixShader',{0:g.m('POWER',fc,1.4),1:g('ShaderNodeBsdfTransparent').outputs[0],2:e.outputs[0]}).outputs[0]}) if 0 else g('ShaderNodeMixShader',{0:g.m('MULTIPLY',hot,g.m('POWER',fc,.8),clamp=True),1:mx.outputs[0],2:e.outputs[0]}).outputs[0]); return m
class Swarm:
    """Missiles on their way: path(t) while t0<=t<t1, engine from ti on. Body, flame, and exhaust that spreads behind and thins out."""
    def __init__(s,st,big=1.,tail=30):
        s.st,s.L,s.big,s.tail=st,[],big,tail; s.me=bpy.data.meshes.new('trails'); s.me.materials.append(trailmat()); s.o=link(bpy.data.objects.new('trails',s.me)); s.o.visible_shadow=False; st.each.append(s.at)
    def add(s,path,t0,t1,ti=None,light=True,scale=None,wide=1.):
        k=scale or s.big; ti=t0 if ti is None else ti; o=link(bpy.data.objects.new('ms',missilemesh())); o.scale=(k,)*3
        def pose(t):
            d=V(path(t+.5))-V(path(t-.5)); return V(path(t)),(d if t>=ti-1 and d.length>1e-3 else V(path(ti+2))-V(path(ti))).to_track_quat('X','Z')
        s.st.move(o,pose); l=None
        if light: l=bpy.data.lights.new('m','POINT'); l.color=(1,.74,.5); l.shadow_soft_size=.6*k; lo=link(bpy.data.objects.new('m',l)); l=(l,lo)
        s.L.append((path,t0,t1,ti,o,l,k,wide)); return path
    def at(s,f):
        P,F,A=[],[],[]; n=12
        for path,t0,t1,ti,o,l,k,w in s.L:
            live=t0<=f<t1; o.hide_render=not live
            if l:
                l[0].energy=5200*k*k*(1+.15*math.sin(f*5)) if live and f>=ti else 0; l[1].location=V(path(f))-(V(path(f+.5))-V(path(f-.5))).normalized()*5*k
            a0=max(f,f) if f<t1 else t1; old=max(ti,f-s.tail); end=min(f,t1)
            if end<=old: continue
            ts=[end-(end-old)*(i/22)**1.8 for i in range(23)]; q=len(P); L=0; last=None; c=V(path(end))
            for i,t in enumerate(ts):
                p=V(path(t)); d=(V(path(t+.3))-V(path(t-.3))); d=d.normalized() if d.length>1e-6 else V((1,0,0)); u=d.orthogonal().normalized(); v=d.cross(u); age=(f-t)/s.tail; dist=(p-c).length; r=k*w*(.26+.050*min(dist,40)+2.6*age**.8); hot=math.exp(-dist/(7.*k)) if live else 0
                for j in range(n): e=2*math.pi*j/n; P.append(tuple(p+(u*math.cos(e)+v*math.sin(e))*r)); A.append((age,dist,hot))
                if i: F+=[(q+(i-1)*n+j,q+(i-1)*n+(j+1)%n,q+i*n+(j+1)%n,q+i*n+j) for j in range(n)]
        s.me.clear_geometry()
        if not P: return
        s.me.from_pydata(P,[],F); s.me.polygons.foreach_set('use_smooth',[True]*len(F)); c=s.me.attributes.get('tv') or s.me.attributes.new('tv','FLOAT_VECTOR','POINT'); c.data.foreach_set('vector',np.array(A,np.float32).ravel()); s.me.update()
def homing(p0,p1,t0,t1,bend=40,seed=0,pw=1.5):
    """From p0 to p1(t1): gets faster, weaves a little."""
    R=random.Random(seed); b=V((R.gauss(0,1),R.gauss(0,1),R.gauss(0,1)))*bend; p0,p1=V(p0),V(p1); ph=R.random()*6
    return lambda t:(lambda x:p0.lerp(p1,x**pw if x>0 else x)+b*math.sin(math.pi*max(0,min(1,x)))+b.orthogonal().normalized()*(bend*.05*math.sin(t*.42+ph)*max(0,1-x)))((t-t0)/(t1-t0))
class Armour:
    """What a ship's skin does when rounds meet it: each one is followed to the surface; there it stops, sparks fly and a torn hole stays."""
    def __init__(s,st,ship,pose,sparks,size=.34):
        me=ship.data if hasattr(ship,'data') else ship.o.data; s.t=BVHTree.FromPolygons([v.co[:] for v in me.vertices],[tuple(p.vertices) for p in me.polygons]); s.st,s.o,s.pose,s.sp,s.size=st,ship if hasattr(ship,'data') else ship.o,pose,sparks,size; s.n=0
        b=Boxes(); R=random.Random(3); m,g,out=mat('hole'); oi=g('ShaderNodeSeparateColor',{0:g('ShaderNodeObjectInfo').outputs['Color']}); tc=g('ShaderNodeTexCoord').outputs['Object']; rr=g('ShaderNodeVectorMath',{0:tc},operation='LENGTH').outputs['Value']; n=g('ShaderNodeTexNoise',{'Vector':tc,'Scale':2.5,'Detail':4}).outputs[0]; q=g.m('ADD',rr,g.m('MULTIPLY',g.m('SUBTRACT',n,.5),.5)); dk=g('ShaderNodeBsdfDiffuse',{'Color':(.006,.006,.006,1)}); e=g('ShaderNodeEmission',{'Color':(1,.34,.08,1),'Strength':g.m('MULTIPLY',oi.outputs[0],g.m('MULTIPLY',28,g.smooth(.75,.45,g.m('ABSOLUTE',g.m('SUBTRACT',q,.45)))) )}); a=g.smooth(1.,.45,q); g.put(out.inputs[0],g('ShaderNodeMixShader',{0:a,1:g('ShaderNodeBsdfTransparent').outputs[0],2:g('ShaderNodeAddShader',{0:dk.outputs[0],1:e.outputs[0]}).outputs[0]}))
        me=bpy.data.meshes.new('hole'); me.from_pydata([(math.cos(a),math.sin(a),0) for a in np.linspace(0,6.283,17)[:-1]],[],[tuple(range(16))]); me.materials.append(m); s.me=me
    def take(s,rd,base=None,near=True):
        """Goes through all rounds of rd and ends those that meet the ship."""
        for i in range(len(rd.t)):
            t=rd.t[i]; p,v=V(rd.p[i]),V(rd.v[i]); tc=t; P,Q=s.pose(t)
            for _ in range(3): tc=t+max(0,(P-p).dot(v)/v.length_squared); P,Q=s.pose(tc)
            qi=Q.inverted(); lp=qi@(p+v*(tc-t)-v.normalized()*160-P); ld=qi@v.normalized(); h=s.t.ray_cast(lp,ld,320)
            if h[0] is None or (qi@(p-P)-h[0]).dot(ld)>0: continue
            hit=P+Q@h[0]; th=t+(hit-p).length/v.length; rd.end[i]=th-t; n=h[1] if h[1].dot(ld)<0 else -h[1]; s.add(h[0],n,th,Q@(n-ld*.6),base)
    def add(s,lp,n,t,out,base=None,k=1.,sp=(16,70)):
        P,Q=s.pose(t); vel=(s.pose(t+.5)[0]-s.pose(t-.5)[0])*FPS; s.sp.burst(P+Q@lp,t,int(sp[0]*k),sp[1],tuple(out),1.1,.05*k**.5,13,34,base=tuple(vel)); o=link(bpy.data.objects.new('hole',s.me)); z=s.size*k**.5*(.7+.7*random.Random(s.n).random()); o.scale=(z,)*3; q=V(n).to_track_quat('Z','Y'); s.st.move(o,lambda f:(lambda P,Q:(P+Q@(lp+n*.06),Q@q))(*s.pose(f))); s.n+=1
        s.st.each.append(lambda f:(setattr(o,'hide_render',bool(f<t)),setattr(o,'color',(float(math.exp(-max(0,f-t)/9)),0,0,1))))
