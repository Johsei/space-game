import bpy, json, math, os, struct
import numpy as np
from mathutils import Vector, Matrix, Quaternion
A=os.environ.get('TRAILER','.')+'/assets/'; P=os.path.dirname(os.path.abspath(__file__))+'/../../app/public/'
INFO=json.load(open(A+'info.json'))
def reset(w=1920,h=804,spp=48):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles; c.device='CPU'; c.samples=spp
    c.use_adaptive_sampling=True; c.adaptive_threshold=0.02; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'
    c.denoising_input_passes='RGB_ALBEDO_NORMAL'
    c.max_bounces=5; c.diffuse_bounces=2; c.glossy_bounces=3; c.transparent_max_bounces=48; c.transmission_bounces=2; c.volume_bounces=0
    c.sample_clamp_indirect=6; c.caustics_reflective=False; c.caustics_refractive=False
    s.render.resolution_x=w; s.render.resolution_y=h; s.render.fps=24; s.render.use_persistent_data=True
    s.view_settings.view_transform='Raw' if 'Raw' in [] else 'Standard'
    i=s.render.image_settings; i.file_format='OPEN_EXR'; i.color_depth='16'; i.color_mode='RGB'
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True
    return s
def img(path,data=False):
    i=bpy.data.images.load(path,check_existing=True); i.colorspace_settings.name='Non-Color' if data else 'sRGB'; return i
class N:
    """Short way to write node graphs."""
    def __init__(s,tree): s.t=tree
    def __call__(s,kind,inp={},**kw):
        n=s.t.nodes.new(kind)
        for k,v in kw.items(): setattr(n,k,v)
        for k,v in inp.items(): s.put(n.inputs[k],v)
        return n
    def put(s,sock,v):
        if hasattr(v,'outputs'): v=v.outputs[0]
        if isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,sock)
        else: sock.default_value=v
    def m(s,op,a,b=0.,c=0.,clamp=False):
        n=s.t.nodes.new('ShaderNodeMath'); n.operation=op; n.use_clamp=clamp
        for i,v in enumerate((a,b,c)): s.put(n.inputs[i],v)
        return n.outputs[0]
    def dot(s,a,b):
        n=s.t.nodes.new('ShaderNodeVectorMath'); n.operation='DOT_PRODUCT'; s.put(n.inputs[0],a); s.put(n.inputs[1],b); return n.outputs['Value']
    def ramp(s,f,stops,interp='LINEAR'):
        n=s.t.nodes.new('ShaderNodeValToRGB'); s.put(n.inputs[0],f); e=n.color_ramp.elements; n.color_ramp.interpolation=interp
        for i,(p,c) in enumerate(stops):
            x=e[i] if i<len(e) else e.new(p); x.position=p; x.color=(*c,1) if len(c)==3 else c
        return n.outputs[0]
    def mix(s,f,a,b,blend='MIX'):
        n=s.t.nodes.new('ShaderNodeMix'); n.data_type='RGBA'; n.blend_type=blend; s.put(n.inputs[0],f); s.put(n.inputs[6],a); s.put(n.inputs[7],b); return n.outputs[2]
def mat(name):
    m=bpy.data.materials.new(name); m.use_nodes=True; m.node_tree.nodes.clear(); g=N(m.node_tree); o=g('ShaderNodeOutputMaterial'); return m,g,o
EM={'window':9,'lamp':30,'red':25,'green':20,'panel':8,'ember':6,'garden':.6,'radiator':.06,'bay':1.2}
PAINT={'hull':1,'shell':1,'armor':1,'orange':0.0,'blue':0.0}
def material(name):
    key='G_'+name
    if key in bpy.data.materials: return bpy.data.materials[key]
    x=INFO['materials'][name]; m,g,o=mat(key); uv=g('ShaderNodeUVMap'); uv.uv_map='UVMap'
    def tex(t,data):
        mp=g('ShaderNodeMapping',{'Vector':uv.outputs[0],'Scale':(t['rep'][0],t['rep'][1],1)})
        return g('ShaderNodeTexImage',{'Vector':mp.outputs[0]},image=img(A+f"tex-{t['id']}.png",data))
    b=g('ShaderNodeBsdfPrincipled'); col=(*x['color'],1)
    if name=='pane':
        g.put(o.inputs[0],g('ShaderNodeMixShader',{0:.08,1:g('ShaderNodeBsdfTransparent').outputs[0],2:g('ShaderNodeBsdfGlossy',{'Roughness':.03}).outputs[0]}).outputs[0]); return m
    base=g.mix(1,tex(x['map'],False).outputs[0],col,'MULTIPLY') if x.get('map') else None
    geo=g('ShaderNodeNewGeometry')
    if base is not None:
        # Grime: large soft stains and wear, from the place of the surface, that the game cannot afford
        tc=g('ShaderNodeTexCoord'); n1=g('ShaderNodeTexNoise',{'Vector':tc.outputs['Object'],'Scale':.11,'Detail':9,'Roughness':.68})
        st=g('ShaderNodeMapping',{'Vector':tc.outputs['Object'],'Scale':(1.3,1.3,.05)}); n2=g('ShaderNodeTexNoise',{'Vector':st.outputs[0],'Scale':1,'Detail':6})
        dirt=g.m('MULTIPLY',g.ramp(n1.outputs[0],[(.35,(.55,)*3),(.62,(1,)*3)]),g.ramp(n2.outputs[0],[(.3,(.72,)*3),(.6,(1,)*3)]))
        base=g.mix(1,base,dirt,'MULTIPLY'); g.put(b.inputs['Base Color'],base)
    else: b.inputs['Base Color'].default_value=col
    if name in PAINT:
        oc=g('ShaderNodeObjectInfo').outputs['Color']; g.put(b.inputs['Base Color'],g.mix(PAINT[name],base if base is not None else col,oc,'MULTIPLY' if name not in('orange','blue') else 'MIX'))
    if x.get('orm'):
        s=g('ShaderNodeSeparateColor',{0:tex(x['orm'],True).outputs[0]}); g.put(b.inputs['Roughness'],g.m('MULTIPLY_ADD',s.outputs[1],.8,.1)); g.put(b.inputs['Metallic'],s.outputs[2])
    else: b.inputs['Roughness'].default_value=x['rough']; b.inputs['Metallic'].default_value=x['metal']
    if x.get('normal'):
        nm=g('ShaderNodeNormalMap',{'Strength':x['ns'] or 1,'Color':tex(x['normal'],True).outputs[0]}); nm.uv_map='UVMap'; g.put(b.inputs['Normal'],nm.outputs[0])
    if x['ei']>0 and max(x['em'])>0:
        b.inputs['Emission Color'].default_value=(*x['em'],1); b.inputs['Emission Strength'].default_value=EM.get(name,x['ei'])
        if x.get('emap'): g.put(b.inputs['Emission Color'],g.mix(1,tex(x['emap'],False).outputs[0],(*x['em'],1),'MULTIPLY'))
    g.put(o.inputs[0],b); return m
SRC={}
def load(name):
    """A model of the game under one empty: nose along +Z."""
    old=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=A+name+'.glb'); new=[o for o in bpy.data.objects if o not in old]
    root=bpy.data.objects.new(name,None); bpy.context.scene.collection.objects.link(root); root.rotation_mode='QUATERNION'
    for o in new:
        if o.parent is None: o.parent=root
        if o.type=='MESH':
            for s in o.material_slots:
                n=s.material.name.split('.')[0] if s.material else ''
                if n in INFO['materials']: s.material=material(n)
    return root
def sun(d,power=5.,angle=.0093,color=(1,.96,.9)):
    l=bpy.data.lights.new('sun','SUN'); l.energy=power; l.angle=angle; l.color=color; o=bpy.data.objects.new('sun',l); bpy.context.scene.collection.objects.link(o)
    o.rotation_mode='QUATERNION'; o.rotation_quaternion=Vector(d).normalized().to_track_quat('Z','Y'); return o
def sphere(name,r,at,seg=1536):
    n,m=seg,seg//2; lon=np.linspace(0,2*np.pi,n+1); lat=np.linspace(-np.pi/2,np.pi/2,m+1); lo,la=np.meshgrid(lon,lat)
    v=np.stack([np.cos(la)*np.cos(lo),np.cos(la)*np.sin(lo),np.sin(la)],-1).reshape(-1,3); uv=np.stack([lo/(2*np.pi),la/np.pi+.5],-1).reshape(-1,2)
    i,j=np.meshgrid(np.arange(n),np.arange(m)); k=(j*(n+1)+i).ravel(); q=np.stack([k,k+1,k+n+2,k+n+1],1).ravel().astype(np.int32)
    me=bpy.data.meshes.new(name); me.vertices.add(len(v)); me.vertices.foreach_set('co',(v*r).astype(np.float32).ravel()); me.loops.add(len(q)); me.loops.foreach_set('vertex_index',q)
    F=len(q)//4; me.polygons.add(F); me.polygons.foreach_set('loop_start',np.arange(0,4*F,4,dtype=np.int32)); l=me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',uv[q].astype(np.float32).ravel())
    me.polygons.foreach_set('use_smooth',np.ones(F,bool)); me.update(calc_edges=True)
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); o.location=at; o.rotation_mode='QUATERNION'; return o
def atmosphere(r,at,sd,color=(.18,.42,1.),dusk=(1.,.33,.08),power=1.,H=.0016,top=.014,ring=None):
    """A shell whose light is worked out from how near each ray comes to the ground."""
    o=sphere('air',r*(1+top),at,1024); m,g,out=mat('air'); geo=g('ShaderNodeNewGeometry')
    c=g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])); c2=g.m('MULTIPLY',c,c)
    b=g.m('MULTIPLY',g.m('SQRT',g.m('SUBTRACT',1,c2)),1+top) # of the radius
    h=g.m('SUBTRACT',b,1.)
    dens=g.m('EXPONENT',g.m('DIVIDE',g.m('MULTIPLY',g.m('MAXIMUM',h,0),-1),H))
    # over the disc the way through the air gets shorter towards the middle
    cosg=g.m('SQRT',g.m('MAXIMUM',g.m('SUBTRACT',1,g.m('MULTIPLY',b,b)),0)); over=g.m('DIVIDE',.045 if not ring else .0006,g.m('ADD',cosg,.045 if not ring else .03))
    disc=g.m('LESS_THAN',h,0); dens=g.m('ADD',g.m('MULTIPLY',dens,g.m('SUBTRACT',1,disc)),g.m('MULTIPLY',over,disc))
    fade=g.m('SMOOTH_MIN',g.m('DIVIDE',c,.05),1,.1,clamp=True)
    # where the ray comes nearest to the ground, or meets it
    way=g.m('SUBTRACT',g.m('MULTIPLY',c,1+top),cosg)
    sc=lambda v,k:(lambda n:(g.put(n.inputs['Scale'],k),n)[1])(g('ShaderNodeVectorMath',{0:v},operation='SCALE')).outputs[0]
    hit=g('ShaderNodeVectorMath',{0:sc(geo.outputs['Normal'],1+top),1:sc(geo.outputs['Incoming'],way)},operation='SUBTRACT').outputs[0]
    s=g.dot(hit,tuple(Vector(sd).normalized()))
    lit=g.ramp(g.m('MULTIPLY_ADD',s,.5,.5),[(.43,(0,0,0)),(.475,tuple(.10*x for x in dusk)),(.505,tuple(.9*x for x in dusk)),(.56,tuple(.5*a+.35*b for a,b in zip(color,(1,.8,.6)))),(.70,color)])
    if ring: lit=ring
    # looking into the Sun the air glows much more
    fw=g.m('POWER',g.m('MAXIMUM',g.m('MULTIPLY',g.dot(geo.outputs['Incoming'],tuple(Vector(sd).normalized())),-1),0),24)
    st=g.m('MULTIPLY',g.m('MULTIPLY',dens,fade),g.m('MULTIPLY',power,g.m('MULTIPLY_ADD',fw,14,1)))
    front=g.m('SUBTRACT',1,geo.outputs['Backfacing'])
    e=g('ShaderNodeEmission',{'Color':lit,'Strength':g.m('MULTIPLY',st,front)})
    g.put(out.inputs[0],g('ShaderNodeAddShader',{0:e.outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]})); o.data.materials.append(m); o.visible_shadow=False; o.visible_diffuse=False
    return o
def earth(r,at,sd,turn,light=1.,air=1.):
    o=sphere('earth',r,at); o.rotation_quaternion=turn; m,g,out=mat('earth'); uv=g('ShaderNodeTexCoord').outputs['UV']
    day=g('ShaderNodeTexImage',{'Vector':uv},image=img(A+'earth16.png')).outputs[0]
    cl=g('ShaderNodeTexImage',{'Vector':uv},image=img(A+'clouds16.png',True)).outputs[0]
    off=g('ShaderNodeMapping',{'Vector':uv,'Location':(.0004,.0004,0)}); sh=g('ShaderNodeTexImage',{'Vector':off.outputs[0]},image=img(A+'clouds16.png',True)).outputs[0]
    surf=g('ShaderNodeSeparateColor',{0:g('ShaderNodeTexImage',{'Vector':uv},image=img(P+'textures/earth-surface-4k.jpg',True)).outputs[0]})
    cloud=g.ramp(cl,[(.06,(0,0,0)),(.75,(1,1,1))]); shade=g.ramp(sh,[(.1,(1,1,1)),(.8,(.35,.38,.45))])
    base=g.mix(1,day,shade,'MULTIPLY'); geo=g('ShaderNodeNewGeometry'); s=g.dot(geo.outputs['Normal'],tuple(Vector(sd).normalized()))
    bump=g('ShaderNodeBump',{'Strength':.55,'Distance':r*.0011,'Height':cl})
    land=g('ShaderNodeBsdfPrincipled',{'Base Color':base,'Roughness':g.m('MULTIPLY_ADD',surf.outputs[1],.65,.3),'Specular IOR Level':.5})
    top=g('ShaderNodeBsdfDiffuse',{'Color':(.92,.94,.97,1),'Normal':bump.outputs[0]})
    mx=g('ShaderNodeMixShader',{0:cloud,1:land.outputs[0],2:top.outputs[0]})
    li=g('ShaderNodeTexImage',{'Vector':uv},image=img(P+'textures/earth-lights-4k.jpg',True)).outputs[0]
    night=g.m('MULTIPLY',g.ramp(g.m('MULTIPLY_ADD',s,.5,.5),[(.44,(1,1,1)),(.5,(0,0,0))]),g.m('SUBTRACT',1,g.m('MULTIPLY',cloud,.85)))
    e=g('ShaderNodeEmission',{'Color':(1,.62,.28,1),'Strength':g.m('MULTIPLY',g.m('MULTIPLY',g.m('POWER',li,1.5),night),1.6*light)})
    g.put(out.inputs[0],g('ShaderNodeAddShader',{0:mx.outputs[0],1:e.outputs[0]})); o.data.materials.append(m)
    return o,atmosphere(r,at,sd,power=air)
def planet(name,file,r,at,turn,bump=0,rough=1.,sharpen=None):
    o=sphere(name,r,at); o.rotation_quaternion=turn; m,g,out=mat(name); uv=g('ShaderNodeTexCoord').outputs['UV']
    t=g('ShaderNodeTexImage',{'Vector':uv},image=img(P+'textures/'+file),interpolation='Cubic').outputs[0]
    b=g('ShaderNodeBsdfDiffuse',{'Color':t,'Roughness':rough}); 
    if sharpen: g.put(b.inputs['Color'],sharpen(g,t))
    if bump: 
        bb=g('ShaderNodeBump',{'Strength':1,'Distance':bump,'Height':t}); g.put(b.inputs['Normal'],bb.outputs[0])
    g.put(out.inputs[0],b); o.data.materials.append(m); return o
def rings(r,at,tilt,n=4096):
    """Saturn's rings as a strip of brightness and density by the distance, after the real C, B, A and the gaps."""
    rng=np.random.default_rng(5); x=np.linspace(1.11,2.27,n); nz=sum(np.interp(x,np.linspace(1.11,2.27,k),rng.random(k))*w for k,w in((60,.25),(260,.35),(900,.25),(2600,.15)))
    def seg(a,b,lo,hi,e=.004): return (1/(1+np.exp(-(x-a)/e)))*(1/(1+np.exp((x-b)/e)))*(lo+(hi-lo)*nz)
    d=seg(1.11,1.24,.01,.08)+seg(1.24,1.525,.06,.34)+seg(1.525,1.95,.55,1.25)+seg(2.03,2.214,.45,.85)+seg(2.22,2.27,.4,.8); d*=1-.95*np.exp(-((x-2.214)/.0025)**2)
    d=np.clip(d,0,.985); c=np.stack([.80+.1*nz,.70+.1*nz,.55+.1*nz],1); px=np.concatenate([c,d[:,None]],1).astype(np.float32)
    im=bpy.data.images.new('rings',n,1,alpha=True,float_buffer=True); im.colorspace_settings.name='Non-Color'; im.alpha_mode='CHANNEL_PACKED'; im.pixels.foreach_set(px.ravel()); im.pack()
    k=1024; v=[];f=[]
    for i in range(k):
        a=2*math.pi*i/k; v+= [(1.1*r*math.cos(a),1.1*r*math.sin(a),0),(2.28*r*math.cos(a),2.28*r*math.sin(a),0)]
    for i in range(k): j=(i+1)%k; f.append((2*i,2*i+1,2*j+1,2*j))
    me=bpy.data.meshes.new('rings'); me.from_pydata(v,[],f); o=bpy.data.objects.new('rings',me); bpy.context.scene.collection.objects.link(o); o.location=at; o.rotation_mode='QUATERNION'; o.rotation_quaternion=tilt
    m,g,out=mat('rings'); L=g('ShaderNodeVectorMath',{0:g('ShaderNodeTexCoord').outputs['Object']},operation='LENGTH').outputs['Value']
    u=g.m('DIVIDE',g.m('SUBTRACT',g.m('DIVIDE',L,r),1.11),1.16); t=g('ShaderNodeTexImage',{'Vector':g('ShaderNodeCombineXYZ',{0:u,1:.5}).outputs[0]},image=im,extension='EXTEND')
    # lit through and lit from the front
    lit=g('ShaderNodeMixShader',{0:.42,1:g('ShaderNodeBsdfDiffuse',{'Color':t.outputs[0]}).outputs[0],2:g('ShaderNodeBsdfTranslucent',{'Color':t.outputs[0]}).outputs[0]})
    g.put(out.inputs[0],g('ShaderNodeMixShader',{0:t.outputs[1],1:g('ShaderNodeBsdfTransparent').outputs[0],2:lit.outputs[0]})); me.materials.append(m); return o
def stars(strength=1.,galaxy=.05,turn=(0,0,0),res=8192):
    """The catalogue and the Milky Way on one big picture around everything."""
    f=A+f'sky{res}.npy'
    if not os.path.exists(f):
        h=res//2; sky=np.zeros((h,res,3),np.float32); d=np.fromfile(P+'stars-8m.bin',np.uint8)[:len(open(P+'stars-8m.bin','rb').read())//8*8].reshape(-1,8)
        v=d[:,:6].copy().view('<i2').astype(float)/32767; mag=d[:,6]/25-2; T=d[:,7]*100.+1
        u=(np.arctan2(v[:,1],v[:,0])/(2*np.pi)+.5)*res; w=(np.arcsin(np.clip(v[:,2]/np.linalg.norm(v,axis=1),-1,1))/np.pi+.5)*h; flux=2.512**(2-mag)
        t=np.clip(T,2500,20000); col=np.stack([np.clip((6600/t)**.45,.6,1.5),np.ones_like(t)*.95,np.clip((t/6600)**.55,.35,1.6)],1)
        for du in range(-2,3):
            for dv in range(-2,3):
                x=np.floor(u).astype(int)+du; y=np.floor(w).astype(int)+dv; g=np.exp(-(((x+.5-u)*np.cos((w/h-.5)*np.pi))**2+(y+.5-w)**2)/.5); ok=(y>=0)&(y<h)
                np.add.at(sky,(y[ok],x[ok]%res),(col*(flux**.8*g)[:,None]*1.2)[ok].astype(np.float32))
        np.save(f,sky)
    sky=np.load(f); h,w=sky.shape[:2]; im=bpy.data.images.new('sky',w,h,alpha=False,float_buffer=True); im.colorspace_settings.name='Non-Color'
    im.pixels.foreach_set(np.concatenate([sky,np.ones((h,w,1),np.float32)],2).ravel())
    t=bpy.context.scene.world.node_tree; t.nodes.clear(); g=N(t); mp=g('ShaderNodeMapping',{'Vector':g('ShaderNodeTexCoord').outputs['Generated'],'Rotation':turn})
    s=g('ShaderNodeTexEnvironment',{'Vector':mp.outputs[0]},image=im).outputs[0]; mw=img(P+'textures/milky-way-4k.webp',True); k=g('ShaderNodeTexEnvironment',{'Vector':mp.outputs[0]},image=mw).outputs[0]
    a=g('ShaderNodeBackground',{'Color':s,'Strength':strength}); b=g('ShaderNodeBackground',{'Color':g.mix(1,g.m('POWER',k,1.7),(.95,.85,.8,1),'MULTIPLY'),'Strength':galaxy})
    lp=g('ShaderNodeLightPath').outputs['Is Camera Ray']; ad=g('ShaderNodeAddShader',{0:a.outputs[0],1:b.outputs[0]})
    g.put(g('ShaderNodeOutputWorld').inputs[0],g('ShaderNodeMixShader',{0:lp,1:g('ShaderNodeBackground',{'Color':(0,0,0,1)}).outputs[0],2:ad.outputs[0]}))
    bpy.context.scene.world.cycles.sampling_method='NONE'
def flame(ship,at,size=1.,length=90,power=1.):
    """Gas of a main engine: a hot needle in a wide thin veil, in the model's axes (nose +Z)."""
    x,y,z=at; at=Vector((x,-z,y))
    for r0,r1,L,st,p,col in((.9,1.6,.42,60,2.2,(.75,.88,1)),(1.7,8,1.,5,1.6,(.28,.5,1)),(2.2,22,1.15,.55,1.3,(.22,.36,1))):
        k=64;S=24;v=[];f=[];L*=length*size;r0_,r1_=r0*size,r1*size
        for j in range(S+1):
            s=j/S; r=r0_+(r1_-r0_)*s**.7
            v+=[(r*math.cos(2*math.pi*i/k),r*math.sin(2*math.pi*i/k),-L*s) for i in range(k)]
        for j in range(S):
            for i in range(k): f.append((j*k+i,j*k+(i+1)%k,(j+1)*k+(i+1)%k,(j+1)*k+i))
        me=bpy.data.meshes.new('flame'); me.from_pydata(v,[],f); [setattr(q,'use_smooth',True) for q in me.polygons]
        o=bpy.data.objects.new('flame',me); bpy.context.scene.collection.objects.link(o); o.parent=ship; o.location=at; o.visible_shadow=False
        m,g,out=mat('flame'); tc=g('ShaderNodeTexCoord').outputs['Object']; zz=g.m('DIVIDE',g.m('MULTIPLY',g('ShaderNodeSeparateXYZ',{0:tc}).outputs[2],-1),L)
        geo=g('ShaderNodeNewGeometry'); fc=g.m('POWER',g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])),p)
        mp=g('ShaderNodeMapping',{'Vector':tc,'Scale':(.5/size,.5/size,.018/size)}); no=g('ShaderNodeTexNoise',{'Vector':mp.outputs[0],'Detail':4},noise_dimensions='4D'); no.inputs['W'].default_value=0
        fd=g.m('MULTIPLY',g.m('EXPONENT',g.m('MULTIPLY',zz,-3.2)),g.m('SUBTRACT',1,zz,clamp=True))
        e=g('ShaderNodeEmission',{'Color':(*col,1),'Strength':g.m('MULTIPLY',g.m('MULTIPLY',fd,fc),g.m('MULTIPLY',st*power*.5,g.m('MULTIPLY_ADD',no.outputs[0],1.2,.4)))})
        g.put(out.inputs[0],g('ShaderNodeAddShader',{0:e.outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]})); me.materials.append(m)
    l=bpy.data.lights.new('f','POINT'); l.energy=9e5*size*size*power; l.color=(.45,.65,1); l.shadow_soft_size=2*size; o=bpy.data.objects.new('f',l); bpy.context.scene.collection.objects.link(o); o.parent=ship; o.location=at+Vector((0,0,-9*size))
def camera(at,look,lens=35,up=(0,0,1),focus=None,f=2.8):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.sensor_width=36; c.clip_start=.1; c.clip_end=5e6; o=bpy.data.objects.new('c',c); s=bpy.context.scene; s.collection.objects.link(o); s.camera=o; aim(o,at,look,up)
    if focus: c.dof.use_dof=True; c.dof.focus_distance=focus; c.dof.aperture_fstop=f
    return o
def aim(o,at,look,up=(0,0,1)):
    at,look=Vector(at),Vector(look); z=(at-look).normalized(); x=Vector(up).cross(z).normalized(); y=z.cross(x); o.matrix_world=Matrix.Translation(at)@Matrix((x,y,z)).transposed().to_4x4()
def still(path):
    bpy.context.scene.render.filepath=path; bpy.ops.render.render(write_still=True)
def orient(o,nose,up=(0,0,1)):
    """Nose (+Z of the model) and top (-X of it)."""
    z=Vector(nose).normalized(); x=-(Vector(up)-z*Vector(up).dot(z)).normalized(); y=z.cross(x); o.rotation_mode='QUATERNION'; o.rotation_quaternion=Matrix((x,y,z)).transposed().to_quaternion()
