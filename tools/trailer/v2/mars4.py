"""The gunboat comes down on Mars: folds away what the air would take, glows, turns its pods, lands, lowers the ramp."""
import sys,os; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); from shots4 import *; import shots3,gunboat as GB
from shots3 import mars,marssky,canyon,settlement,haze_all,hull_flame,grid,sheet,puffmat; from people import Person,facing,yup
K=Matrix(((0,0,-1),(0,1,0),(1,0,0))).to_quaternion() # the boat's axes into those of `turn`
HEAT=lambda f:(.02+1.3*smooth(30,82,f)+.10*math.sin(f*1.7)*smooth(40,70,f)); shots3.HOT=HEAT
def outline(me,n=200):
    """The boat seen from below, as a closed line in the axes of `turn`."""
    co=np.array([v.co[:] for v in me.vertices]); c=np.array([0,0,-3.]); a=np.arctan2(co[:,1],co[:,2]-c[2]); r=np.hypot(co[:,1],co[:,2]-c[2]); k=np.linspace(-np.pi,np.pi,n+1); best=np.zeros(n+1)
    for i,t in enumerate(k): d=np.abs(np.angle(np.exp(1j*(a-t)))); best[i]=r[d<.06].max()
    best=np.convolve(np.r_[best[-4:-1],best,best[1:4]],np.ones(7)/7,'valid'); return np.stack([0*k+1.1,np.sin(k)*best,c[2]+np.cos(k)*best],1)
def folded():
    before=set(bpy.data.objects); G={k:x for k,x in GB.gunboat(radiators=0,fold=1,turret=(0,0)).items() if hasattr(x,'type')}; me=asship(G,'folded'); [bpy.data.objects.remove(x) for x in set(bpy.data.objects)-before]; return me
def entry(st,pv):
    """Out of the black: radiators in, turret down, guns to the stern; then the air begins to burn."""
    install(); R=33900; h=760; sd=V((.72,-.52,.42)).normalized(); mars(R,(0,0,-R-h),sd,Quaternion((1,0,0),1.1)@Quaternion((0,0,1),2.6),1.9); sun(sd,6.); fill((-.3,-.9,.25),.7); stars(.35,.012,res=pv)
    O=GB.gunboat(gear=0,radiators=1,fold=0,turret=(35,6)); o=O['body']; fw=V((1,.06,-.10)).normalized(); al=math.radians(34); nose=(fw*math.cos(al)+V((0,0,1))*math.sin(al)).normalized(); q0=turn(nose,(0,.22,1)); qs=turn((1,.02,.10),(.1,.35,1)); wob=lambda f:Quaternion((0,1,0),.014*math.sin(f*.21)*smooth(20,50,f))@Quaternion(nose,.05*math.sin(f*.09)+.06)@qs.slerp(q0,smooth(4,40,f)); place=lambda f:shake(f*.9,.05*smooth(24,60,f)); st.move(o,lambda f:(place(f),wob(f)@K)) if 0 else st.move(o,lambda f:(place(f),wob(f)@K))
    tz=O['turret'].location.copy(); rq={k:O[k].rotation_quaternion.copy() for k in('rad_l','rad_r','pdc_l','pdc_r')}
    def fold(f):
        a=smooth(4,24,f); 
        for k,s_ in(('rad_l',1),('rad_r',-1)): O[k].scale=(1,max(.02,1-a),1); O[k].hide_render=bool(a>.985)
        b=smooth(10,26,f); O['turret'].location=tz-V((0,0,.62*b)); O['turret'].rotation_quaternion=Quaternion((0,0,1),math.radians(35*(1-smooth(0,14,f))))
        for k in('pdc_l','pdc_r'): O[k].rotation_quaternion=rq[k]@Quaternion((0,0,1),math.pi*smooth(8,24,f)*(1 if k=='pdc_l' else -1))
    st.each.append(fold); E_=[hull_flame(o,p,(-1,0,0),L_) for p,L_ in(((-16.6,0,.62),40),((-15.5,2.35,.2),24),((-15.5,-2.35,.2),24))]; st.each.append(lambda f:[e(.9*(1-smooth(0,10,f)),f) for e in E_])
    jets=[hull_flame(o,a,d,7,('core',)) for a,d in(((9.5,1.3,1.2),(.2,.5,1)),((9.5,-1.3,1.2),(.2,-.5,1)),((-13,1.6,-.9),(0,.3,-1)),((-13,-1.6,-.9),(0,-.3,-1)))]; st.each.append(lambda f:[j(.5*((6<=f<15 and i>1) or (32<=f<40 and i<2)),f) for i,j in enumerate(jets)])
    Q=np.array(q0.to_matrix()); big=folded(); ol=outline(big); F=np.array(fw); back=-F@Q; TS=[]; mid=ol.mean(0)
    for i,(off,grow,neck,L,c0,c1,s_,fall,sp,born) in enumerate(((.30,1.005,.16,110,(1,.60,.28),(1,.15,.05),.85,12,7.,0),(.5,1.02,.05,150,(1,.34,.16),(.62,.08,.16),.50,30,6.,4),(.8,1.03,-.10,190,(1,.24,.20),(.30,.07,.32),.26,55,5.,9))):
        v=np.linspace(0,1,60)**1.8*L; U=np.linspace(0,130,len(ol)); P0=mid+(ol-mid)*grow+np.array([off,0,0]); pts=P0[None]*(1-neck*(1-np.exp(-v/30)))[:,None,None]+back*v[:,None,None]; uv=np.stack([np.broadcast_to(U,(60,len(U))),np.broadcast_to(v[:,None],(60,len(U)))],-1); w=grid(f'sheet{i}',pts,uv); m,t=sheet(f'sheet{i}',c0,c1,s_,fall,sp,i,born); w.data.materials.append(m); w.visible_shadow=False; TS.append(t); st.move(w,lambda f:(place(f),wob(f)))
    me=big.copy(); co=np.array([v.co[:] for v in me.vertices]); k=co*(1,1.004,1.002); k[:,0]+=.16; me.vertices.foreach_set('co',k.astype(np.float32).ravel()); me.materials.clear(); m,g,out=mat('shock'); geo=g('ShaderNodeNewGeometry'); nn=g('ShaderNodeVectorTransform',{0:geo.outputs['Normal']},vector_type='NORMAL',convert_from='WORLD',convert_to='OBJECT').outputs[0]; face=g.m('POWER',g.m('MAXIMUM',g.dot(nn,tuple(-back)),0),1.5); fr=g.m('POWER',g.m('SUBTRACT',1,g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])),clamp=True),1.5); KK=g('ShaderNodeValue'); e=g('ShaderNodeEmission',{'Color':(1,.34,.10,1),'Strength':g.m('MULTIPLY',g.m('MULTIPLY',face,g.m('MULTIPLY_ADD',fr,1.8,.55)),g.m('MULTIPLY',KK.outputs[0],1.5))}); g.put(out.inputs[0],g('ShaderNodeAddShader',{0:e.outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]})); me.materials.append(m); me.polygons.foreach_set('material_index',[0]*len(me.polygons)); x=link(bpy.data.objects.new('shock',me)); x.visible_shadow=False; st.move(x,lambda f:(place(f),wob(f))); st.each.append(lambda f:(setattr(KK.outputs[0],'default_value',HEAT(f)*(1+.1*math.sin(f*2.1))),setattr(x,'hide_render',bool(f<24))))
    for p,e_ in((fw*7+V((0,0,-7)),1.1e4),(fw*-11+V((0,-4,-8)),.6e4)): l=bpy.data.lights.new('hot','POINT'); l.color=(1,.42,.16); l.shadow_soft_size=4; x=link(bpy.data.objects.new('hot',l)); x.location=p; st.each.append(lambda f,l=l,e_=e_:setattr(l,'energy',e_*HEAT(f)*(1+.18*math.sin(f*1.9)+.10*math.sin(f*3.7))))
    r=np.random.default_rng(3); n=900; ph=r.random(n); pk=r.integers(0,len(ol),n); L=2+20*r.random(n)**2; sz=.008+.030*r.random(n)**3; hot=r.random(n)**2; S=Streaks('shreds'); P1=(mid+(ol[pk]-mid)*r.uniform(.86,1.10,n)[:,None]+np.stack([r.uniform(-.2,1.6,n),0*ph,0*ph],1))@Q.T
    def shreds(f):
        S.o.hide_render=bool(f<30); u=(ph+f*.050)%1; w=P1*(1+.05*u[:,None])-F*(150*u)[:,None]; k=np.exp(-u*4)*(1-np.exp(-u*60)); S.set(w,w-F*L[:,None],sz,np.stack([1+0*hot,.35+.4*hot,.10+.35*hot],1)*(k*(.6+8*hot)*max(0,HEAT(f)-.02))[:,None])
    st.each+=[shreds,lambda f:[t(f) for t in TS]]; c=cam(28); st.move(c,track(c,lambda f:(lambda a,d:V((d*math.sin(a),-d*math.cos(a),lerp(17,10,smooth(-10,100,f)))))(math.radians(lerp(52,-24,smooth(-20,116,f))),lerp(40,44,smooth(0,60,f)))+shake(f*1.3,.03+.12*HEAT(f)),lambda f:V((lerp(1,-7,smooth(0,90,f)),0,lerp(.5,1,f/96)))+shake(f,.08,3))); return 98
def jet(o,at,d,L,r):
    """Gas from a nozzle into thin air: it swells at once, pulses in shock cells, and tears into the dust."""
    F=[]
    for i,(a,b,l,st_,fall,p,c0,c1) in enumerate(((.80,.30,.42,9.,2.0,1.2,(.90,.94,1),(.62,.74,1)),(.98,1.9,1.,2.3,3.0,1.5,(.66,.76,1),(.95,.52,.34)),(1.05,3.4,1.25,.45,2.6,1.3,(.75,.62,.66),(.80,.42,.24)))):
        k,S=40,40; v=[]; 
        for j in range(S+1):
            u=j/S; q=r*(a+(b-a)*u**.65)*(1+(.16*math.sin(u*17)*(1-u) if i==0 else .07*math.sin(u*13)*(1-u))); v+=[(q*math.cos(2*math.pi*n/k),q*math.sin(2*math.pi*n/k),-L*l*u) for n in range(k)]
        me=bpy.data.meshes.new('jet'); me.from_pydata(v,[],[(j*k+n,j*k+(n+1)%k,(j+1)*k+(n+1)%k,(j+1)*k+n) for j in range(S) for n in range(k)]); me.polygons.foreach_set('use_smooth',[True]*(S*k)); m,g,out=mat(f'jet{i}'); tc=g('ShaderNodeTexCoord').outputs['Object']; z=g.m('DIVIDE',g.m('MULTIPLY',g('ShaderNodeSeparateXYZ',{0:tc}).outputs[2],-1),L*l); geo=g('ShaderNodeNewGeometry'); pw=g('ShaderNodeSeparateColor',{0:g('ShaderNodeObjectInfo').outputs['Color']}); fc=g.m('POWER',g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])),p)
        mv=g('ShaderNodeVectorMath',{0:g('ShaderNodeMapping',{'Vector':tc,'Scale':(1.3,1.3,.42)}).outputs[0],1:g('ShaderNodeCombineXYZ',{2:g.m('MULTIPLY',pw.outputs[1],100)}).outputs[0]},operation='ADD').outputs[0]; no=g('ShaderNodeTexNoise',{'Vector':mv,'Detail':4,'Roughness':.65}).outputs[0]; tear=g.m('MULTIPLY_ADD',g.m('SUBTRACT',no,.5),g.m('MULTIPLY_ADD',z,5.,.6),1.,clamp=False); tear=g.m('MAXIMUM',tear,0)
        fd=g.m('MULTIPLY',g.m('EXPONENT',g.m('MULTIPLY',z,-fall)),g.m('POWER',g.m('SUBTRACT',1,z,clamp=True),.8)); g.put(out.inputs[0],g('ShaderNodeAddShader',{0:g('ShaderNodeEmission',{'Color':g.mix(z,(*c0,1),(*c1,1)),'Strength':g.m('MULTIPLY',g.m('MULTIPLY',g.m('MULTIPLY',fc,fd),tear),g.m('MULTIPLY',pw.outputs[0],st_))}).outputs[0],1:g('ShaderNodeBsdfTransparent').outputs[0]})); me.materials.append(m)
        x=link(bpy.data.objects.new('jet',me)); x.parent=o; x.location=at; x.rotation_mode='QUATERNION'; x.rotation_quaternion=V(d).to_track_quat('-Z','X'); x.visible_shadow=x.visible_diffuse=False; F.append(x)
    def set(p,f):
        for i,x in enumerate(F): x.hide_render=bool(p<=.01); x.color=(float(p*(1+.16*math.sin(f*2.3+i))),(f*.0135+i*.37)%1,0,1); x.scale=(1,1,.35+.65*min(1,p))
    return set
def valley(st,pv,pad_r=24,names=0):
    sd=V((.62,-.42,.80)).normalized(); marssky(sd); sun(sd,6.5,.012,(1,.86,.70)); old=set(bpy.data.objects); gr,high=canyon(n=int(os.environ.get("CANYON",900))); g0=high(0,0); pad=Boxes(); pad.tube((0,0,-5),(0,0,.5),24,24,'dark',64); pad.tube((0,0,.5),(0,0,.56),20,20,'steel',64); [pad.box((22.3*math.cos(a),22.3*math.sin(a),.75),(.5,.5,.4),'lamp') for a in np.arange(0,6.28,.262)]; p=link(bpy.data.objects.new('pad',pad.done('pad'))); p.location.z=g0; R=random.Random(3)
    P_=settlement(high); pick=[(1,-62,70,.2),(2,64,96,-.3),(7,-128,20,0),(1,-98,-40,1.2),(7,-190,-20,0),(3,-150,-70,0),(3,-96,118,0),(4,-80,124,0),(2,-20,150,.5),(0,-34,-8,0),(0,10,62,0),(0,84,30,0),(0,-60,38,0),(13,-150,70,.3),(7,-170,150,0),(2,120,170,.9),(0,-110,70,0),(0,150,60,0),(5,60,180,0)]
    for i,x,y,rot in pick: q=link(bpy.data.objects.new('base',P_[i][0])); q.location=(x,y,high(x,y)); q.rotation_euler=(0,0,rot); q.color=(.78,.74,.68,1)
    far=[o for o in bpy.data.objects if o not in old]; rk=sphere('rk',1,(0,0,0),18); co=np.array([v.co[:] for v in rk.data.vertices]); rr=np.random.default_rng(1); w_=rr.normal(size=(7,3)); w_/=np.linalg.norm(w_,axis=1,keepdims=True); rk.data.vertices.foreach_set('co',(co*np.minimum(1.15,1/np.maximum((co@w_.T).max(1),.70))[:,None]*(1,.8,.7)).astype(np.float32).ravel()); rk.data.materials.append(bpy.data.materials['mground']); rkm=rk.data; bpy.data.objects.remove(rk)
    for i in range(1300): a=R.random()*6.28; d=30+420*R.random()**1.3; x,y=d*math.cos(a),d*math.sin(a); s_=min(.22*R.random()**-.6,5); q=link(bpy.data.objects.new('rk',rkm)); q.location=(x,y,high(x,y)+s_*.15); q.scale=(s_,)*3; q.rotation_euler=(R.random()*6,R.random()*6,R.random()*6); far.append(q)
    haze_all(far,(.60,.37,.215),6500,.95); return sd,high,g0,g0+.56
class Dust:
    """Sand driven off by the jets: fast sheets of grains close to the ground, and behind them clouds that roll outward and slow down."""
    def __init__(s,g0,from_,to_,n=105,seed=6,grains=5200,life=60):
        pm=puffmat()
        for q in pm.node_tree.nodes:
            if q.type=='TEX_NOISE': q.inputs['Detail'].default_value=3
        bm=sphere('pf',1,(0,0,0),40).data; bpy.data.objects.remove([x for x in bpy.data.objects if x.data==bm][0]); bm.materials.append(pm); r=np.random.default_rng(seed); s.g0=g0; s.P=[]; s.life=life
        for i in range(n): x=link(bpy.data.objects.new('puff',bm)); x.visible_shadow=x.visible_diffuse=x.visible_glossy=False; s.P.append((x,r.uniform(from_,to_),r.random()*6.28,r.uniform(12,40),r.uniform(3.2,8.5),r.uniform(.55,1),r.random()*6))
        s.a=r.random(grains)*6.28; s.v=r.uniform(20,60,grains); s.t=r.uniform(from_,to_,grains); s.h=r.random(grains)**3*1.5; s.z=r.uniform(.006,.022,grains); s.st=Streaks('sand'); m,g,o=mat('sandgrain'); g.put(o.inputs[0],g('ShaderNodeBsdfDiffuse',{'Color':(.62,.36,.20,1)})); s.st.me.materials.clear(); s.st.me.materials.append(m)
    def set(s,f,c):
        for x,t0,a,v,z,k,w in([] if os.environ.get('NOPUFF') else s.P):
            g_=f-t0; on_=0<g_<s.life; x.hide_render=not on_
            if on_: r=7+v*(1-math.exp(-g_/15))*1.6; u=g_/s.life; zz=z*(.35+g_/15); x.location=(c.x+r*math.cos(a),c.y+r*math.sin(a),s.g0+zz*.30+.02*g_); x.scale=(zz*1.5,zz*1.5,zz*.62); x.rotation_euler=(0,0,a+w); x.color=(k*.55*smooth(0,5,g_)*(1-smooth(.35,1,u)),g_*.02,0,1)
        g_=f-s.t; on_=(g_>0)&(g_<26); d=lambda q:6+s.v*(1-np.exp(-q/12)); a=s.a[on_]; q=g_[on_]; 
        def P(q,lag=0): r=d(q)[on_] if 0 else 6+s.v[on_]*(1-np.exp(-q/12)); return np.stack([c.x+r*np.cos(a),c.y+r*np.sin(a),s.g0+.05+s.h[on_]*(1+q*.06)],1)
        s.st.set(P(np.maximum(q-.9,0)),P(q),s.z[on_]*(1-q/26),np.ones((on_.sum(),3)))
def descent(st,pv):
    """High and fast past the rock, pods swing down, gear out, and the ground begins to run away from under it."""
    from scipy.interpolate import PchipInterpolator as PC
    sd,high,g0,z0=valley(st,pv); O=GB.gunboat(gear=1,tilt=0,radiators=0,fold=1.,turret=(0,0)); o=O['body']; ts=[-30,0,24,48,70,92,120]; X_,Y_,Z_,T_=(PC(ts,a) for a in([-330,-214,-120,-50,-14,-2,0],[980,640,360,150,42,6,0],[330,232,150,80,38,15,4.3],[12,14,15,13,7,2,0])); pos=lambda f:V((float(X_(f)),float(Y_(f)),z0+float(Z_(f)))); y=V((.34,-.94,0)).normalized()
    def qq(f): p=math.radians(float(T_(f))); return turn(y*math.cos(p)+V((0,0,math.sin(p))),(.16*(1-smooth(20,80,f)),0,1))@K
    st.move(o,lambda f:(pos(f),qq(f))); PJ=[jet(O[n],(-3.,0,0),(-1,0,0),12,.78) for n in('pod_l','pod_r')]; BJ=[jet(o,a,(0,0,-1),7,.30) for a in((6.6,.9,-1.5),(6.6,-.9,-1.5))]; M_=[hull_flame(o,p,(-1,0,0),L_) for p,L_ in(((-16.6,0,.62),34),((-15.5,2.35,.2),20),((-15.5,-2.35,.2),20))]
    l=bpy.data.lights.new('jet','POINT'); l.color=(.62,.74,1); l.shadow_soft_size=1.6; lo=link(bpy.data.objects.new('jet',l)); lo.parent=o; lo.location=(-4,0,-4.5); legs={n:O[n].location.copy() for n in('leg_f','leg_l','leg_r')}; D=Dust(g0,56,122)
    def each(f):
        t=smooth(12,54,f); [setattr(O[n],'rotation_quaternion',Quaternion((0,1,0),-math.radians(88*t+5*math.sin(f*.5)*smooth(60,70,f)))) for n in('pod_l','pod_r')]; p=(.55+.4*smooth(30,60,f))*(.88+.12*math.sin(f*1.7)); [j(p,f) for j in PJ]; [j(.85*smooth(38,52,f)*(.85+.15*math.sin(f*2.3)),f) for j in BJ]; [m(.7*(1-smooth(4,26,f)),f) for m in M_]; l.energy=2.4e4*p*smooth(30,60,f)
        e=smooth(44,64,f); [setattr(O[n],'location',legs[n]+V((0,0,1.95*(1-e)))) for n in legs]; D.set(f,pos(f))
    st.each.append(each); c=cam(25); st.each.append(lambda f:setattr(c.data,'lens',lerp(62,34,smooth(6,76,f)))); base=V((52,-25,high(52,-25)+7)); sun(V((.5,-.85,.1)),.7,.3,(1,.7,.5)); st.move(c,track(c,lambda f:base+V((-.05,-.02,.02))*f+shake(f,.14*smooth(66,92,f)),lambda f:pos(f)+V((0,0,lerp(1,2.6,smooth(20,90,f)))))); return 122
def touchdown(st,pv):
    """Jets off, sand settles, ramp down, and somebody has to be the first."""
    sd,high,g0,z0=valley(st,pv); sun(V((.9,.45,.22)),1.5,.5,(1,.74,.55)); O=GB.gunboat(gear=1,ramp=1,tilt=84,radiators=0,fold=.5,turret=(-24,0)); o=O['body']; Y=Quaternion((0,0,1),math.radians(152)); sink=lambda f:4.05-.20*math.exp(-((f-3)/5.)**2); st.move(o,lambda f:(V((0,0,z0+sink(f))),Y)); rp=O['ramp']; D=Dust(g0,-60,-6,46,11,1500,110)
    st.each.append(lambda f:(setattr(rp,'rotation_quaternion',Quaternion((0,1,0),-math.radians(30*smooth(-12,11,f)))),D.set(f,V((0,0,0))))); PL=[]
    well=lambda p:V((0,0,z0))+Y@V(p); foot_=-1.2-4.2*math.cos(math.radians(30))
    for key,mark,t0,lane in(('f1',(.8,.3,.05),-16,.35),('m2',(.1,.45,.55),8,-.4)):
        p=Person(key,mark=mark,suited=True,fine=0); v=p.rig.M['walk']['stride']/(p.rig.M['walk']['poses']/p.rig.M['walk']['rate'])/FPS*1.25
        def pose(f,lane=lane,t0=t0,v=v):
            s=max(0,f-t0)*v; r=4.2; a=math.radians(30*smooth(-12,11,f)); d=V((-math.cos(a),0,-math.sin(a)))
            x=-1.4-s if s>-9 else 0; top=sink(99)-1.72+.10; z=max(.02,top-math.tan(a)*max(0,(-1.2-x))); return well((x,lane,z)),Y@facing((-1,0))
        st.move(p.root,pose); st.each.append(lambda f,p=p,t0=t0:p.act((f-t0)/FPS*1.25+.3 if f>t0 else .3,'walk' if f>t0 else 'stand',more=lambda r:r.look(yup(V((-3.,-4.,.6))),.5*smooth(t0+20,t0+34,f)))); PL.append(p)
    w=Person('m4',mark=(.6,.6,.62),suited=True,fine=0); a0=well((-10.2,-2.5,0)); w.root.location=a0; w.root.rotation_mode='QUATERNION'; w.root.rotation_quaternion=facing(well((-4,0,0))-a0); st.each.append(lambda f:w.act(f/FPS+1,'stand',more=lambda r:r.reach('R',np.array([-.36,1.74+.03*math.sin(f*.55),.20+.10*math.sin(f*.55)]),smooth(24,36,f)*(1-smooth(62,72,f)))))
    l=bpy.data.lights.new('bounce','AREA'); l.size=16; l.energy=900; l.color=(1,.62,.40); x=link(bpy.data.objects.new('bounce',l)); x.location=well((-8,-2,.05)); x.rotation_euler=(math.pi,0,0); x.visible_camera=x.visible_glossy=False
    spot_=steel.spot(well((-11.5,-3.5,7)),well((-6.,-.6,.8)),1500,(1,.90,.76),110,.6,.4); c=cam(33); st.move(c,track(c,lambda f:well((-16,-27,2.6)).lerp(well((-13.5,-17.,1.9)),smooth(-24,112,f)),lambda f:well((-3.4,0,4.1)).lerp(well((-6.2,0,2.5)),smooth(0,100,f)))); return 98
if __name__=='__main__': main(globals())
