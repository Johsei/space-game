"""Fire control and damage for the battles: who shoots at what, and where every round ends."""
from fleet import *; from arms import _P,_flash
BV={}
def bvh(o):
    me=o.data
    if me.name not in BV: BV[me.name]=BVHTree.FromPolygons([v.co[:] for v in me.vertices],[tuple(p.vertices) for p in me.polygons])
    return BV[me.name]
def mount(o,d,z,side=0.,out=90):
    """Place on the hull at height z seen from direction d (x,y), a little to the side; gives place and normal of the ship's general shape."""
    d=V((d[0],d[1],0)).normalized(); w=V((-d.y,d.x,0)); P,N=[],V((0,0,0)); t=bvh(o)
    for a,b in((0,0),(1.2,0),(-1.2,0),(0,1.2),(0,-1.2)):
        h=t.ray_cast(d*out+w*(side+a)+V((0,0,z+b)),-d,out*1.2)
        if h[0]: P.append(h[0]); N+=h[1] if h[1].dot(d)>0 else -h[1]
    if not P: return None
    p=max(P,key=lambda q:q.dot(d)); return p-d*.25,(N.normalized()+d*.8).normalized()
def battery(st,o,pose,spots,threats,rounds,scale=1.,per=2,free=.12,seed=0,**k):
    """Gives each threat (t0,t1,where(t)) the guns that can see it past their own ship; a gun turns only to one thing at a time."""
    t=bvh(o); plans={i:[] for i in range(len(spots))}; done=[]
    for a,b,to in sorted(threats,key=lambda x:x[0]):
        good=[]
        for i,(p,n) in enumerate(spots):
            if any(a-5<y and x<b+2 for x,y,_ in plans[i]): continue
            ok=1e9
            for x in(a,(a+b)/2,b):
                P,Q=pose(x); m=P+Q@(p+n*scale); d=(V(to(x))-m).normalized(); c=(Q@n).dot(d); ld=Q.inverted()@d
                if c<free or t.ray_cast(p+n*scale*1.1+ld*5.2*scale,ld,400)[0] is not None: ok=-1; break
                ok=min(ok,c)
            if ok>0: good.append((ok,i))
        for _,i in sorted(good,reverse=True)[:per]: plans[i].append((a,b,to)); done.append((a,i))
    T=[]
    for i,(p,n) in enumerate(spots): x=Turret(st,pose,p,n,plans[i] or [],scale,rounds,seed=seed+i,**k) if plans[i] else idle(st,pose,p,n,scale,seed+i); T.append(x)
    return T,done
def idle(st,pose,p,n,scale,seed):
    f,b=gunparts(); foot,ball=link(f.copy()),link(b.copy()); q=on(0,n,(0,0,1))
    for o in(foot,ball): o.hide_render=False; o.scale=(scale,)*3
    st.move(foot,lambda t:(lambda P,Q:(P+Q@(p+n*.2*scale),Q@q))(*pose(t))); st.move(ball,lambda t:(lambda P,Q:(P+Q@(p+n*.95*scale),Q@q@Quaternion((0,1,0),-.25)))(*pose(t)))
def collide(rd,ships,sparks,rate=1.,holes=None,size=.05,n=7,speed=60,wait=0,big=0.):
    """ships: (object, pose(t), reach). Every round that would meet a hull ends there; sparks fly."""
    t0,p,v=(np.array(x,float) for x in(rd.t,rd.p,rd.v)); R=random.Random(5); k=0; end=list(rd.end)
    for o,pose,reach in ships:
        b=bvh(o); s=o.scale[0]; C=np.array([pose(t)[0]-V((0,0,0)) for t in np.arange(-140,260,20)],float); g=(t0[:,None]+np.arange(0,70,2.)[None]); i=np.clip((g+140)/20,0,18.99); j=i.astype(int); f=(i-j)[...,None]; where=C[j]*(1-f)+C[j+1]*f; pos=p[:,None]+v[:,None]*np.arange(0,70,2.)[None,:,None]; L=np.linalg.norm(v,axis=1); near=np.linalg.norm(pos-where,axis=2).min(1)<reach+L
        for q in np.nonzero(near)[0]:
            a=V(p[q]); w=V(v[q]); t=t0[q]; tc=t; P,Q=pose(t)
            if (P-a).length<reach: continue # its own ship
            for _ in range(3): tc=t+max(0,(P-a).dot(w)/w.length_squared); P,Q=pose(tc)
            qi=Q.inverted(); start=max(tc-reach*1.3/w.length,t+.12); lp=qi@(a+w*(start-t)-P)/s; ld=qi@w.normalized(); h=b.ray_cast(lp,ld,(tc-start)*w.length/s+reach*1.3/s)
            if h[0] is None: continue
            th=start+h[3]*s/w.length
            if th-t>=end[q] or th<wait: continue
            end[q]=th-t; k+=1
            if R.random()>rate: continue
            nn=h[1] if h[1].dot(ld)<0 else -h[1]; vel=(pose(th+.5)[0]-pose(th-.5)[0])*FPS
            if holes and o in holes: holes[o].add(h[0],nn,th,Q@(nn-ld*.6),sp=(n*2,speed))
            else: sparks.burst(pose(th)[0]+Q@(h[0]*s),th,n,speed,tuple(Q@(nn*1.-ld*.5)),1.1,size,12,34,base=tuple(vel))
    rd.end=end; return k
def chunks(st,at,t,n,speed,base=(0,0,0),size=1.,col=(.5,.5,.52),d=None,seed=0):
    """Torn plates that tumble away."""
    R=random.Random(seed); k=f'chunk{seed%4}'
    if k not in _P:
        b=Boxes(); q=random.Random(seed%4); [b.box((q.uniform(-.5,.5),q.uniform(-.5,.5),q.uniform(-.08,.08)),(q.uniform(.4,1.4),q.uniform(.3,1.2),q.uniform(.04,.16)),q.choice(('hull','dark','steel')),turn=Quaternion((q.random(),q.random(),.2),q.random()*.8)) for _ in range(3)]; _P[k]=b.done(k)
    for i in range(n):
        o=link(bpy.data.objects.new('chunk',_P[k])); z=size*R.uniform(.25,1.)**1.6; o.scale=(z,)*3; o.color=(*col,1); u=V((R.gauss(0,1),R.gauss(0,1),R.gauss(0,1))).normalized(); u=(V(d).normalized()+u*.75).normalized() if d is not None else u; vel=(u*speed*R.uniform(.25,1.)+V(base))/FPS; ax=V((R.gauss(0,1),R.gauss(0,1),R.gauss(0,1))).normalized(); w=R.uniform(-.28,.28); p0=V(at); st.move(o,lambda f,p0=p0,vel=vel,ax=ax,w=w:(p0+vel*max(0,f-t),Quaternion(ax,w*f))); st.each.append(lambda f,o=o:setattr(o,'hide_render',bool(f<t)))
class Pop(Blast):
    """A small blast in the void: bright for a moment, then gone; no cloud stays."""
    def set(s,f):
        super().set(f); a=f-s.t
        for i,o in enumerate(s.o):
            if not o.hide_render: o.hide_render=bool(a>15); k=max(0.,1-a/15)**1.6; o.color=(float(o.color[0]*k),o.color[1],o.color[2],1)
def kill(st,bl,sp,path,t,size=11,seed=0,shards=160):
    """A missile is torn open in flight: flash, and its pieces fly on the way it was going."""
    p=V(path(t)); v=(V(path(t))-V(path(t-1)))*FPS; b=Pop(p,t,size,v*.35,seed=seed); bl.append(b); st.each.append(b.set); sp.burst(p,t,shards,95,tuple(v.normalized()),1.5,.07,34,40,base=tuple(v*.45)); chunks(st,p,t,7,40,v*.6,.9,seed=seed)
def posed(st): return {id(m[0]):m[1] for m in st.movers}
