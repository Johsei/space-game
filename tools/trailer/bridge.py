"""The bridge of the Heron with its crew, taken out of the running game; forward is +Y, up +Z."""
from kit import *
B=A+'bridge/'
TO=np.array([[1,0,0],[0,0,-1],[0,1,0]],float)
def heads():
    import gzip,glob
    return None
class Bridge:
    def __init__(s,at=0.):
        D=json.load(open(B+'mesh.json')); raw=np.fromfile(B+'mesh.bin',np.uint8); s.D=D
        f=lambda e,k=1,t=np.float32: raw[e[0]:e[0]+e[1]*4].view(t).reshape(-1,k) if k>1 else raw[e[0]:e[0]+e[1]*4].view(t)
        s.motion=np.fromfile(B+'motion.bin',np.float32).reshape(-1,5,100,16); s.skins=[]; s.hard=[]; s.mats={}; s.alarm=[]; s.screens=[]
        heads=[i for i,e in enumerate(D['list']) if 'light' not in e and e.get('skinned') and 'extra' in e and 'make' not in e['extra']]
        for i,e in enumerate(D['list']):
            if 'light' in e: continue
            M=D['mats'][e['mats'][0]]; kind=M['type']
            if kind=='MeshBasicNodeMaterial' and 'screen' not in e and M.get('ei') is None: continue
            if i==1: continue # the player's own body
            p=f(e['pos'],3).astype(float); m=np.array(e['m']).reshape(4,4).T; w=p@m[:3,:3].T+m[:3,3]
            idx=f(e['index'],1,np.uint32).astype(np.int32) if 'index' in e else np.arange(len(p),dtype=np.int32)
            if e['range'][1]>=0: idx=idx[e['range'][0]:e['range'][0]+e['range'][1]]
            idx=idx[:len(idx)//3*3]; me=bpy.data.meshes.new(f'b{i}'); me.vertices.add(len(w)); me.vertices.foreach_set('co',(w@TO.T).astype(np.float32).ravel()); me.loops.add(len(idx)); me.loops.foreach_set('vertex_index',idx); n=len(idx)//3
            me.polygons.add(n); me.polygons.foreach_set('loop_start',np.arange(0,3*n,3,dtype=np.int32))
            if 'uv' in e: me.uv_layers.new(name='UVMap').data.foreach_set('uv',f(e['uv'],2)[idx].ravel())
            if 'make' in e.get('extra',{}):
                k=f(e['extra']['make'][1:],4); c=me.color_attributes.new('make','FLOAT_COLOR','POINT'); c.data.foreach_set('color',k.astype(np.float32).ravel())
            if e.get('skinned') or 'skinned' in e or kind=='MeshStandardNodeMaterial': me.polygons.foreach_set('use_smooth',np.ones(n,bool))
            me.update(calc_edges=True); me.validate(); o=link(bpy.data.objects.new(f'b{i}',me)); me.materials.append(s.material(e,M,len(p)))
            if 'skel' in e:
                si=f(e['si'],4).astype(int); sw=f(e['sw'],4).astype(float); sw/=np.maximum(sw.sum(1,keepdims=True),1e-6); s.skins.append((o,f(e['rest'],3).astype(float),si,sw,e['skel'],m)); s.last=(e['skel'],m)
            elif kind=='MeshStandardNodeMaterial': s.hard.append((o,w,s.last)) # a helmet moves with the head of the one before it
        s.pose(at)
    def material(s,e,M,n):
        key=(e['mats'][0],e.get('screen'))
        if key in s.mats: return s.mats[key]
        m,g,out=mat(f'B{key}'); s.mats[key]=m; uv=g('ShaderNodeUVMap').outputs[0]; b=g('ShaderNodeBsdfPrincipled',{'Roughness':M.get('rough') or .5,'Metallic':M.get('metal') or 0,'Base Color':(*(M.get('color') or (1,1,1)),1)}); g.put(out.inputs[0],b)
        def tex(t,data=False):
            mp=g('ShaderNodeMapping',{'Vector':uv,'Scale':((t.get('rep') or (1,1))[0],(t.get('rep') or (1,1))[1],1)}); return g('ShaderNodeTexImage',{'Vector':mp.outputs[0]},image=img(B+t['file'],data))
        if 'screen' in e:
            t=g('ShaderNodeTexImage',{'Vector':uv},image=img(B+('en-' if os.path.exists(B+'en-'+e['screen']) else '')+e['screen'])).outputs[0]; v=g('ShaderNodeValue'); v.outputs[0].default_value=3.2; s.screens.append(v); em=g('ShaderNodeEmission',{'Color':t,'Strength':v.outputs[0]}); gl=g('ShaderNodeBsdfGlossy',{'Color':(.05,.05,.05,1),'Roughness':.12}); g.put(out.inputs[0],g('ShaderNodeAddShader',{0:em.outputs[0],1:gl.outputs[0]})); return m
        u=M.get('user',{})
        if 'suit' in u:
            a=g('ShaderNodeAttribute',attribute_name='make'); q=g('ShaderNodeSeparateColor',{0:a.outputs[0]}); fold=g.m('MULTIPLY',g.m('SINE',g.m('MULTIPLY',q.outputs[0],6.2832)),q.outputs[1]); k=q.outputs[2]
            no=g('ShaderNodeTexNoise',{'Vector':g('ShaderNodeTexCoord').outputs['Object'],'Scale':35,'Detail':6}).outputs[0]
            zo=g('ShaderNodeSeparateColor',{0:tex(u['zones'],True).outputs[0]}).outputs[1] if u.get('zones') and not u['zones'].get('err') and os.path.exists(B+u['zones']['file']) else 0.
            base=g.mix(g.m('GREATER_THAN',zo,.5),(.42,.44,.47,1),(*u['mark'][:3],1)) ; base=g.mix(1,base,g.ramp(no,[(.3,(.72,)*3),(.7,(1.05,)*3)]),'MULTIPLY')
            c=g.ramp(g.m('DIVIDE',k,4),[(0,(1,1,1)),(.13,(0,0,0))],'CONSTANT'); dark=g.ramp(g.m('DIVIDE',k,4),[(0,(.02,.022,.026)),(.38,(.3,.31,.33)),(.63,(.01,.01,.01))],'CONSTANT')
            g.put(b.inputs['Base Color'],g.mix(c,dark,base)); b.inputs['Roughness'].default_value=.62; g.put(b.inputs['Normal'],g('ShaderNodeBump',{'Strength':.8,'Distance':.006,'Height':fold}).outputs[0]); g.put(b.inputs['Emission Color'],(.05,.55,.75,1)); g.put(b.inputs['Emission Strength'],g.m('MULTIPLY',g.m('GREATER_THAN',k,2.5),1.5)); return m
        if 'colour' in u:
            import glob; fem={6654:'f',6493:'m',7312:'f',6498:'m'}
            who=s.who(e,n); skin=u.get('relief') is not None; f_=glob.glob(P+f'people/head-{who}-'+('colour' if skin else 'hair')+'.*.webp')
            if f_:
                t=g('ShaderNodeTexImage',{'Vector':uv},image=img(f_[0])); b.inputs['Roughness'].default_value=.5 if skin else .45; g.put(b.inputs['Base Color'],t.outputs[0])
                if skin: b.inputs['Subsurface Weight'].default_value=.12; b.inputs['Subsurface Radius'].default_value=(.012,.005,.003)
                else: g.put(b.inputs['Alpha'],t.outputs[1])
            else: g.put(b.inputs['Base Color'],(.45,.28,.2,1))
            return m
        if kind_glass(n): g.put(out.inputs[0],g('ShaderNodeMixShader',{0:g.m('MULTIPLY_ADD',g('ShaderNodeLayerWeight',{'Blend':.25}).outputs[1],.5,.05),1:g('ShaderNodeBsdfTransparent').outputs[0],2:g('ShaderNodeBsdfGlossy',{'Roughness':.03}).outputs[0]})); return m
        for k,i in(('map','Base Color'),('roughnessMap',None),('normalMap',None)):
            t=M.get(k)
            if not t or t.get('err'): continue
            if k=='map': g.put(b.inputs[i],g.mix(1,tex(t).outputs[0],(*M['color'],1),'MULTIPLY'))
            elif k=='roughnessMap': sp=g('ShaderNodeSeparateColor',{0:tex(t,True).outputs[0]}); g.put(b.inputs['Roughness'],g.m('MULTIPLY_ADD',sp.outputs[1],.75,.08)); g.put(b.inputs['Metallic'],g.m('MAXIMUM',sp.outputs[2],M['metal']))
            else: g.put(b.inputs['Normal'],g('ShaderNodeNormalMap',{'Color':tex(t,True).outputs[0],'Strength':1}).outputs[0])
        if M.get('em') and max(M['em'])>0:
            b.inputs['Emission Color'].default_value=(*M['em'],1); b.inputs['Emission Strength'].default_value=(M.get('ei') or 1)*2.2
            if kind_amber(M): s.alarm.append(b)
        return m
    def who(s,e,n): return {6654:'f1',462:'f1',6493:'m3',202:'m3',7312:'f4',564:'f4',6498:'m1',432:'m1'}[n]
    def pose(s,t):
        """Time in seconds of the film in the game, 12 pictures a second."""
        x=min(max(t*12,0),len(s.motion)-1.001); i=int(x); k=x-i; Mo=s.motion[i]*(1-k)+s.motion[i+1]*k; ref=s.motion[0]
        for o,rest,si,sw,sk,m in s.skins:
            R=Mo[sk].reshape(100,4,4).transpose(0,2,1); T=(R[si]*sw[...,None,None]).sum(1); p=np.einsum('nij,nj->ni',T[:,:3,:3],rest)+T[:,:3,3]; p=p@m[:3,:3].T+m[:3,3]; o.data.vertices.foreach_set('co',(p@TO.T).astype(np.float32).ravel()); o.data.update()
        for o,w,(sk,m) in s.hard:
            H=lambda Q:m@Q[sk].reshape(100,4,4).transpose(0,2,1)[5]; D_=H(Mo)@np.linalg.inv(H(ref)); p=w@D_[:3,:3].T+D_[:3,3]; o.data.vertices.foreach_set('co',(p@TO.T).astype(np.float32).ravel()); o.data.update()
def kind_glass(n): return n==949
def kind_amber(M): return M['em'][0]>.9 and M['em'][1]<.5
class Holo:
    """Three fleets as points of light over the middle console."""
    def __init__(s,at=(0,2.0,1.42),R=.42):
        s.at,s.R=np.array(at),R; s.st=Streaks('holo'); r=np.random.default_rng(3); s.p=[]; s.v=[]; s.c=[]
        for c,d,col in(((-.62,-.35,.0),(1,.55,0),(1.,.42,.1)),((.68,-.25,.12),(-1,.4,-.1),(1,.07,.04)),((.05,.72,-.1),(-.05,-1,.1),(.12,.6,1))):
            n=42; s.p.append(np.array(c)+r.normal(size=(n,3))*(.13,.13,.07)); s.v.append(np.tile(d,(n,1))); s.c.append(np.tile(col,(n,1)))
        s.p,s.v,s.c=(np.concatenate(x) for x in(s.p,s.v,s.c))
        l=s.l=bpy.data.lights.new('h','POINT'); l.energy=9; l.color=(.3,.62,1); l.shadow_soft_size=.2; o=link(bpy.data.objects.new('h',l)); o.location=at
    def set(s,t):
        a,b,r,c=[],[],[],[]; rot=.25*t; Rz=np.array([[math.cos(rot),-math.sin(rot),0],[math.sin(rot),math.cos(rot),0],[0,0,1]])
        for q in(.25,.5,.75,1.):
            k=np.linspace(0,2*np.pi,97); ring=np.stack([np.cos(k)*q,np.sin(k)*q,0*k],1); a.append(ring[:-1]);b.append(ring[1:]);r.append(np.full(96,.0011 if q<1 else .0022));c.append(np.tile([.25,.9,2.2],(96,1))*(.5 if q<1 else 1.4))
        for i in range(12): k=i*math.pi/6; d=np.array([[math.cos(k),math.sin(k),0]]); a.append(d*.25); b.append(d); r.append([.0007]); c.append([[.1,.4,1.]])
        p=s.p+s.v*.045*t; a.append(p-s.v*.05); b.append(p); r.append(np.full(len(p),.006)); c.append(s.c*9)
        g=p*(1,1,0); a.append(g); b.append(p); r.append(np.full(len(p),.0006)); c.append(s.c*.6)
        a,b,r,c=(np.concatenate(x) for x in(a,b,r,c)); tilt=np.array([[1,0,0],[0,math.cos(.16),-math.sin(.16)],[0,math.sin(.16),math.cos(.16)]]).T; M=tilt@Rz
        s.st.set(a@M.T*s.R+s.at,b@M.T*s.R+s.at,r,c)
def area(at,to,size,power,col):
    l=bpy.data.lights.new('a','AREA'); l.size=size; l.energy=power; l.color=col; o=link(bpy.data.objects.new('a',l)); o.location=at; o.rotation_mode='QUATERNION'; o.rotation_quaternion=look(at,to); return l
def light(br):
    """Battle stations: red from above, cold light of the displays, the Sun through the windows."""
    return [area((0,-1.5,3.3),(0,0,0),3,150,(1,.10,.05)),area((-3,3,3.2),(0,1,.8),1.2,90,(1,.14,.07)),area((3,3,3.2),(0,1,.8),1.2,90,(1,.14,.07)),area((0,1.6,1.0),(0,-1,1.3),.8,26,(.3,.65,1))]
