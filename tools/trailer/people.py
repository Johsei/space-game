"""People of the game outside of it: bodies, heads, suits and recorded motions. Person's axes: feet at the origin, z up, looking along -Y."""
import gzip,glob
from bridge import *
def pack(name):
    d=gzip.decompress(open(glob.glob(f'{P}people/{name}.*.bin')[0],'rb').read()); k=struct.unpack('<I',d[:4])[0]; return json.loads(d[4:4+k]),d[4+k:]
def arr(d,a): return np.frombuffer(d,a['type'],a['n'],a['at'])
def qmul(a,b):
    a,b=np.broadcast_arrays(a,b); ax,ay,az,aw=np.moveaxis(a,-1,0); bx,by,bz,bw=np.moveaxis(b,-1,0)
    return np.stack([aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw,aw*bw-ax*bx-ay*by-az*bz],-1)
def qrot(q,v): u=q[:3]; return v+2*np.cross(u,np.cross(u,v)+q[3]*v)
def qinv(q): return q*np.array([-1,-1,-1,1.])
def unit(v): return v/(np.linalg.norm(v)+1e-12)
def between(a,b):
    a,b=unit(a),unit(b); c=np.cross(a,b); q=np.array([*c,1+a@b]); return q/np.linalg.norm(q)
def qabout(ax,an): return np.array([*(unit(np.array(ax,float))*math.sin(an/2)),math.cos(an/2)])
def qmat(q):
    x,y,z,w=np.moveaxis(q,-1,0); return np.stack([np.stack([1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],-1),np.stack([2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],-1),np.stack([2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)],-1)],-2)
class Rig:
    CACHE={}
    def __init__(s,sex):
        if sex not in Rig.CACHE:
            h,_=pack('body-'+sex); mh,md=pack('moves-'+sex); M={}
            for k,m in mh['moves'].items():
                T=np.cumsum(arr(md,m['turns']).astype(np.int16).reshape(m['poses'],-1),0,dtype=np.int16); S=np.cumsum(arr(md,m['shifts']).astype(np.int16).reshape(m['poses'],-1),0,dtype=np.int16)
                M[k]=dict(poses=m['poses'],rate=m['rate'],stride=m.get('stride'),turn=m['turn'],T=T.reshape(m['poses'],-1,4)/32767.,fixed=m['fixed'],still=arr(md,m['still']).reshape(-1,4)/32767.,move=m['move'],S=S.reshape(m['poses'],-1,3)*1e-4)
            Rig.CACHE[sex]=(h['names'],h['parents'],np.array(h['at'],float).reshape(-1,3),np.array(h['turn'],float).reshape(-1,4),M)
        s.names,s.par,s.at,s.rest,s.M=Rig.CACHE[sex]; s.q=s.rest.copy(); s.t=s.at.copy(); s.solve(); s.rq,s.rt=s.wq.copy(),s.wt.copy(); s.ahead=qrot(qinv(s.wq[5]),np.array([0,0,1.]))
    def i(s,n): return s.names.index(n)
    def play(s,clip,t,share=1.):
        m=s.M[clip]; a=(t*m['rate'])%m['poses']; i=int(a); j=(i+1)%m['poses']; f=a-i; A,B_=m['T'][i],m['T'][j]; B_=np.where((A*B_).sum(1,keepdims=True)<0,-B_,B_); q=A*(1-f)+B_*f; q/=np.linalg.norm(q,axis=1,keepdims=True); new=s.rest.copy(); new[m['turn']]=q; new[m['fixed']]=m['still']; tt=s.at.copy(); tt[m['move']]+=m['S'][i]*(1-f)+m['S'][j]*f
        if share<1: new=np.where((s.q*new).sum(1,keepdims=True)<0,-new,new); new=s.q*(1-share)+new*share; new/=np.linalg.norm(new,axis=1,keepdims=True); tt=s.t*(1-share)+tt*share
        s.q,s.t=new,tt; s.solve()
    def solve(s):
        s.wq=np.zeros_like(s.q); s.wt=np.zeros_like(s.t)
        for i,p in enumerate(s.par):
            if p<0: s.wq[i],s.wt[i]=s.q[i],s.t[i]
            else: s.wq[i]=qmul(s.wq[p],s.q[i]); s.wt[i]=s.wt[p]+qrot(s.wq[p],s.t[i])
    def setw(s,i,q): s.q[i]=qmul(qinv(s.wq[s.par[i]]),q); s.wq[i]=q
    def limb(s,names,goal,knee=None,hold=None):
        a,b,c=(s.i(n) for n in names); A,B_,C=s.wt[a].copy(),s.wt[b].copy(),s.wt[c].copy(); la,lb=np.linalg.norm(B_-A),np.linalg.norm(C-B_); l=goal-A; d=min(max(np.linalg.norm(l),abs(la-lb)+.01),la+lb-.005); n=unit(l); out=np.array(knee,float) if knee is not None else B_-A; bend=unit(out-n*(out@n)); x=(la*la-lb*lb+d*d)/(2*d); E=A+n*x+bend*math.sqrt(max(0,la*la-x*x)); F=A+n*d; hq=s.wq[c].copy() if hold is None else hold
        qa=qmul(between(B_-A,E-A),s.wq[a]); qb=qmul(between(C-B_,F-E),s.wq[b]); s.setw(a,qa); s.setw(b,qb); s.setw(c,hq); s.solve()
    def reach(s,side,goal,share=1.,hold=None):
        w=s.wt[s.i(side+' Hand')]; s.limb([side+' UpperArm',side+' Forearm',side+' Hand'],w+(np.array(goal)-w)*share,hold=hold)
    def look(s,at,share=1.):
        f=qrot(s.wq[5],s.ahead); e=(s.wt[s.i('LEye')]+s.wt[s.i('REye')])/2; to=unit(np.array(at)-e); y=math.atan2(to[0],to[2])-math.atan2(f[0],f[2]); y=max(-1.1,min(1.1,math.atan2(math.sin(y),math.cos(y)))); p=max(-.7,min(.6,math.asin(to[1])))-math.asin(f[1]); w=qmul(qabout((0,1,0),y*share),qabout(np.cross((0,1,0),f),-p*share)); keep=[(s.i(k+' Clavicle'),s.wq[s.i(k+' Clavicle')].copy(),s.wt[s.i(k+' Clavicle')].copy()) for k in 'LR']; s.setw(5,qmul(w,s.wq[5])); s.solve()
    def lean(s,fwd):
        for n,k in(('Spine',.4),('Spine1',.35),('Spine2',.25)): i=s.i(n); s.q[i]=qmul(qmul(qinv(s.wq[s.par[i]]),qmul(qabout((1,0,0),fwd*k),s.wq[s.par[i]])),s.q[i]); s.solve()
    def crouch(s,d):
        F=[(k,s.wt[s.i(k+' Foot')].copy(),s.wq[s.i(k+' Foot')].copy()) for k in 'LR']; s.t[0]+=np.array([0,-d,-.28*d]); s.solve(); [s.limb([k+' Thigh',k+' Calf',k+' Foot'],p,(.25 if k=='L' else -.25,0,1),q) for k,p,q in F]
    def skin(s):
        """4x4 for every bone: from rest to now."""
        R=qmat(s.wq)@np.swapaxes(qmat(s.rq),1,2); M=np.tile(np.eye(4),(len(s.q),1,1)); M[:,:3,:3]=R; M[:,:3,3]=s.wt-np.einsum('nij,nj->ni',R,s.rt); return M
def welded(name,p,uv,idx,mat_,extra=None):
    """One corner per place, so that it is smooth over the seams of the picture."""
    k=np.round(p*4e3).astype(np.int64); _,first,inv=np.unique(k,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); f=inv[idx.reshape(-1,3)]; ok=(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,0]!=f[:,2]); f=f[ok].astype(np.int32); li=idx.reshape(-1,3)[ok].ravel()
    me=bpy.data.meshes.new(name); me.vertices.add(len(first)); me.vertices.foreach_set('co',p[first].astype(np.float32).ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index',f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start',np.arange(0,f.size,3,dtype=np.int32)); me.uv_layers.new(name='UVMap').data.foreach_set('uv',uv[li].astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth',np.ones(len(f),bool))
    if extra is not None: me.color_attributes.new('make','FLOAT_COLOR','POINT').data.foreach_set('color',extra[first].astype(np.float32).ravel())
    me.update(calc_edges=True); me.materials.append(mat_); o=link(bpy.data.objects.new(name,me)); return o,first
def ptex(g,uv,name,data=False): return g('ShaderNodeTexImage',{'Vector':uv},image=img(glob.glob(f'{P}people/{name}.*.*')[0],data)).outputs[0]
def relief(g,b,uv,name):
    sp=g('ShaderNodeSeparateColor',{0:ptex(g,uv,name,True)}); c=g('ShaderNodeCombineColor',{0:sp.outputs[0],1:sp.outputs[1],2:.93}); nm=g('ShaderNodeNormalMap',{'Color':c.outputs[0],'Strength':.8}); g.put(b.inputs['Normal'],nm.outputs[0]); g.put(b.inputs['Roughness'],sp.outputs[2])
SKINT={"f1":[0.993,0.793,0.596],"f2":[0.597,0.46,0.239],"f3":[0.96,0.803,0.591],"f4":[0.975,0.816,0.571],"m1":[0.94,1.09,1.083],"m2":[0.279,0.248,0.187],"m3":[0.88,0.856,0.643],"m4":[1.043,1.038,0.562],"m5":[0.794,0.78,0.698]}
def facemat(key,hair):
    n=f'P_{key}_{hair}'
    if n in bpy.data.materials: return bpy.data.materials[n]
    m,g,out=mat(n); uv=g('ShaderNodeUVMap').outputs[0]; b=g('ShaderNodeBsdfPrincipled',{'Metallic':0.}); g.put(out.inputs[0],b); t=g('ShaderNodeTexImage',{'Vector':uv},image=img(glob.glob(f'{P}people/head-{key}-'+('hair' if hair else 'colour')+'.*.webp')[0])); g.put(b.inputs['Base Color'],t.outputs[0])
    if hair: g.put(b.inputs['Alpha'],t.outputs[1]); b.inputs['Roughness'].default_value=.45
    else: relief(g,b,uv,f'head-{key}-relief'); b.inputs['Subsurface Weight'].default_value=.12; b.inputs['Subsurface Radius'].default_value=(.012,.005,.003)
    return m
def clothmat(key,cloth,mark):
    m,g,out=mat('cloth'); uv=g('ShaderNodeUVMap').outputs[0]; b=g('ShaderNodeBsdfPrincipled',{'Metallic':0.}); g.put(out.inputs[0],b); s=key[0]; c=ptex(g,uv,f'body-{s}-colour'); z=g('ShaderNodeSeparateColor',{0:ptex(g,uv,f'body-{s}-zones',True)}); x,y,w=z.outputs[:3]; both=g.m('MAXIMUM',g.m('ADD',x,y),.01)
    dye=g.mix(g.m('DIVIDE',y,both),(*[2*v for v in cloth],1),(*[2*v for v in mark],1)); tint=g.mix(w,g.mix(g.m('MULTIPLY',both,2,clamp=True),(1,1,1,1),dye),(*SKINT[key],1)); g.put(b.inputs['Base Color'],g.mix(1,c,tint,'MULTIPLY')); relief(g,b,uv,f'body-{s}-relief'); return m
class Dump:
    """Suits and helmets out of the bridge that was taken from the game."""
    one=None
    def __init__(s):
        s.D=json.load(open(B+'mesh.json')); s.raw=np.fromfile(B+'mesh.bin',np.uint8); s.mo=np.fromfile(B+'motion.bin',np.float32).reshape(-1,5,100,16)[0]; s.mats={}; s.alarm=[]; s.screens=[]; s.suit={}; s.hel={}; last=None; cnt=0; L=s.D['list']
        for i,e in enumerate(L):
            if 'light' in e: continue
            M=s.D['mats'][e['mats'][0]]
            if 'skel' in e: last=(e['skel'],np.array(e['m']).reshape(4,4).T)
            if 'make' in e.get('extra',{}) and i!=1: n=e['pos'][1]//3; s.suit.setdefault(n,(i,last[0]))
            elif M['type']=='MeshStandardNodeMaterial' and last and 'skel' not in e and i!=1: s.hel.setdefault(last[0],[]).append((i,last))
    def f(s,e,k=1,t=np.float32): a=s.raw[e[0]:e[0]+e[1]*4].view(t); return a.reshape(-1,k) if k>1 else a
class Person:
    def __init__(s,key,cloth=(.10,.13,.18),mark=(.8,.4,.08),suited=False,fine=1):
        s.rig=Rig(key[0]); s.root=link(bpy.data.objects.new('person',None)); s.root.rotation_mode='QUATERNION'; s.parts=[]; s.stiff=[]
        h,d=pack('head-'+key); parts=[('head',h,d,facemat(key,False))]+([('hair',h,d,facemat(key,True))] if 'hair' in h and glob.glob(f'{P}people/head-{key}-hair*') else [])
        if not suited: bh,bd=pack('body-'+key[0]); parts.append(('body',bh,bd,clothmat(key,cloth,mark)))
        for n,h,d,m in parts:
            a=h[n]; p=np.array(a['low'])+arr(d,a['place']).reshape(-1,3)/65535.*np.array(a['size']); uv=arr(d,a['uv']).reshape(-1,2)/65535.; idx=arr(d,a['index']).astype(np.int64); o,first=welded(n,p,uv,idx,m) if n!='hair' else s.plain(n,p,uv,idx,m); s.add(o,p[first],arr(d,a['bones']).reshape(-1,4)[first].astype(int),arr(d,a['weights']).reshape(-1,4)[first].astype(float),fine if n!='hair' else 0)
        if suited:
            D=Dump.one=Dump.one or Dump(); want=key[0]; picks=[(n,i,sk) for n,(i,sk) in D.suit.items()]; n,i,sk=sorted(picks)[0 if want=='f' else -1] if len(picks)>1 else picks[0]
            # which of the two belongs to whom: shoulders of men are wider
            wide={n:np.ptp(D.f(D.D['list'][i]['rest'],3)[:,1]) for n,i,_ in picks}; n=(min if want=='f' else max)(wide,key=wide.get); i,sk=D.suit[n]; e=D.D['list'][i]; M=D.D['mats'][e['mats'][0]]; idx=D.f(e['index'],1,np.uint32).astype(np.int64) if 'index' in e else np.arange(n)
            M=json.loads(json.dumps(M)); M['user']['mark']=list(mark); e2={**e,'mats':[f'{e["mats"][0]}{key}{mark}']}; rest=D.f(e['rest'],3).astype(float); o,first=welded('suit',rest,D.f(e['uv'],2).astype(float),idx[:len(idx)//3*3],Bridge.material(D,e2,M,n),D.f(e['extra']['make'][1:],4)); s.add(o,rest[first],D.f(e['si'],4)[first].astype(int),D.f(e['sw'],4)[first].astype(float),fine)
            for i,(sk_,m) in D.hel[sk if sk in D.hel else next(iter(D.hel))]:
                e=D.D['list'][i]; M=D.D['mats'][e['mats'][0]]; p=D.f(e['pos'],3).astype(float); mm=np.array(e['m']).reshape(4,4).T; w=p@mm[:3,:3].T+mm[:3,3]; H=np.linalg.inv(m@D.mo[sk_].reshape(100,4,4)[5].T); w=w@H[:3,:3].T+H[:3,3]; idx=D.f(e['index'],1,np.uint32).astype(np.int64) if 'index' in e else np.arange(len(p)); o,first=s.plain('helmet',w,D.f(e['uv'],2).astype(float) if 'uv' in e else np.zeros((len(p),2)),idx[:len(idx)//3*3],Bridge.material(D,e,M,len(p))); o.parent=s.root; s.stiff.append((o,w))
        s.pose()
    def plain(s,n,p,uv,idx,m):
        me=bpy.data.meshes.new(n); me.vertices.add(len(p)); me.vertices.foreach_set('co',p.astype(np.float32).ravel()); me.loops.add(len(idx)); me.loops.foreach_set('vertex_index',idx.astype(np.int32)); k=len(idx)//3; me.polygons.add(k); me.polygons.foreach_set('loop_start',np.arange(0,3*k,3,dtype=np.int32)); me.uv_layers.new(name='UVMap').data.foreach_set('uv',uv[idx].astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth',np.ones(k,bool)); me.update(calc_edges=True); me.materials.append(m); return link(bpy.data.objects.new(n,me)),np.arange(len(p))
    def add(s,o,p,si,sw,fine):
        o.parent=s.root; s.parts.append((o,p,si,sw/np.maximum(sw.sum(1,keepdims=True),1e-6)))
        if fine: md=o.modifiers.new('s','SUBSURF'); md.levels=md.render_levels=fine; md.boundary_smooth='PRESERVE_CORNERS'
    def pose(s):
        M=s.rig.skin(); out=lambda p:np.stack([p[:,0],-p[:,2],p[:,1]],1).astype(np.float32).ravel()
        for o,p,si,sw in s.parts: T=(M[si]*sw[...,None,None]).sum(1); o.data.vertices.foreach_set('co',out(np.einsum('nij,nj->ni',T[:,:3,:3],p)+T[:,:3,3])); o.data.update()
        for o,w in s.stiff: o.data.vertices.foreach_set('co',out(w@M[5][:3,:3].T+M[5][:3,3])); o.data.update()
    def act(s,t,clip='stand',share=None,more=None):
        """more(rig) changes the pose: reach, look."""
        s.rig.play(clip,t)
        if share: s.rig.play(share[0],t if len(share)<3 else share[2],share[1])
        if more: more(s.rig)
        s.pose()
def facing(d): return Quaternion((0,0,1),math.atan2(d[0],-d[1]))
def yup(p): return np.array([p[0],p[2],-p[1]])
