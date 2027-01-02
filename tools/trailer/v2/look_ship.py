import sys,os; from PIL import Image; sys.argv,ARG=[sys.argv[0]],sys.argv[1:]
sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))); from shots3 import *
from look_gb import studio; import warship as WS
W_=int(ARG[1]); SPP=int(ARG[2]); H_=round(W_*804/1920/2)*2; sd=V((.42,-.60,.55)); studio(W_,H_,SPP,key=tuple(sd),power=7.)
for o in [o for o in bpy.data.objects if o.type=='LIGHT' and o.data.type=='AREA']: bpy.data.objects.remove(o)
stars(.7,.03,res=4096); jupiter(62000,(-60000,170000,-20000),sd,Quaternion((0,1,0),.5)@Quaternion((0,0,1),2.)); sun((-.5,-.2,-.6),.16,.4,(1,.66,.42)); sun((-.9,.3,.25),.9,.05,(.5,.66,1))
O=WS.warship(aim=(-40,-32,-24,-44)); o=O['hull']
def glowmat(n,c,s):
    m,g,out=steel.mat(n); g.put(out.inputs[0],g('ShaderNodeEmission',{'Color':(*c,1),'Strength':s}).outputs[0]); return m
import steel, gunboat as GB; from steel import Build
T_=glowmat('tracer',(1,.91,.77),26); FL=glowmat('flash',(1,.80,.55),60); rr=random.Random(4)
def sticks(segs,m,r):
    V_,F_=[],[]
    for a,b_ in segs:
        d=(b_-a).normalized(); u=d.orthogonal().normalized(); w=d.cross(u); k=len(V_); V_+=[tuple(p+(u*math.cos(t)+w*math.sin(t))*r*q) for p,q in((a,.35),(b_,1.)) for t in(0,1.57,3.14,4.71)]; F_+=[(k+i,k+(i+1)%4,k+4+(i+1)%4,k+4+i) for i in range(4)]+[(k+3,k+2,k+1,k),(k+4,k+5,k+6,k+7)]
    me=bpy.data.meshes.new('tr'); me.from_pydata(V_,[],F_); me.materials.append(m); x=link(bpy.data.objects.new('tr',me)); x.visible_shadow=False; return x
def face(name,to):
    """The ball of a gun turns until its barrels point at `to`; its foot has to be able to see that point."""
    x=O[name]; bpy.context.view_layer.update(); M_=x.matrix_world; d=(V(to)-M_.translation).normalized(); n=(O[name.replace('pdc','foot')].matrix_world.to_3x3()@V((0,0,1))).normalized(); assert d.dot(n)>-.05,(name,d.dot(n)); z=(n-d*n.dot(d)).normalized(); x.rotation_quaternion=o.matrix_world.to_quaternion().inverted()@Matrix((d,z.cross(d),z)).transposed().to_quaternion(); bpy.context.view_layer.update(); return x.matrix_world
def burst(name,to,n=80,gap=4.2,ln=2.3,r=.032):
    M_=face(name,to); p=M_@V((5.0,0,0)); d=(V(to)-p).normalized(); assert (M_.to_3x3()@V((1,0,0))).normalized().dot(d)>.9999,name; S_=[]
    for i in range(n): a=p+d*(i*gap+rr.uniform(0,5))+V((rr.gauss(0,1),rr.gauss(0,1),rr.gauss(0,1)))*.010*i*gap; S_.append((a,a+d*ln))
    sticks(S_,T_,r); flash(p,d,1.1,22)
def flash(p,d,s,e):
    f=Build(); q=d.to_track_quat('X','Z'); f.lathe(tuple(p),tuple(d),[(0,.12*s),(.5*s,.34*s),(1.3*s,.2*s),(2.4*s,0)],'lamp',10); x=f.done('fl',0); x.data.materials.clear(); x.data.materials.append(FL); x.visible_shadow=False; lp=bpy.data.lights.new('f','POINT'); lp.energy=e*70; lp.color=(1,.78,.5); lp.shadow_soft_size=.4; y=link(bpy.data.objects.new('f',lp)); y.location=p+d*s*1.5
import fx
if ARG[0] in('hero','mid','aft'):
    for y,z,r in((0,0,4.9),(-7.,6.,3.5),(7.,6.,3.5),(-7.,-6.,3.5),(7.,-6.,3.5)): hull_flame(o,(-95.5-r*2.8,y,z),(-1,0,0),r*34)(1.,0)
    for g_,to in(('pdc1-',(190,-150,95)),('pdc0-',(60,-190,120)),('pdc2-',(260,-120,60)),('pdc4-',(190,-130,-70)))[:3 if ARG[0]=='hero' else 4]: burst(g_,to) # in the wide view the last one would fire across its own escort
    for g_ in('gun0','gun1'): M_=O[g_].matrix_world; [flash(M_@V((16.6,y,1.5)),(M_@V((17.6,y,1.5))-M_@V((16.6,y,1.5))).normalized(),1.7,60) for y in(-1.05,1.05)]
    def missile(at,d,k=1.):
        f=Build(); f.lathe((0,0,0),(1,0,0),[(0,.34),(.1,.42),(5.,.42),(5.5,.34),(6.1,.16),(6.4,0)],'light',26); [f.box((.6,.62*math.cos(a),.62*math.sin(a)),(1.,.5,.06),'dark',Quaternion((1,0,0),a)) for a in(0,1.57,3.14,4.71)]; f.lathe((1.6,0,0),(1,0,0),[(0,.425),(0,.435),(.35,.435),(.35,.425)],'accent',20,False); x=f.done('ms',.01); x.location=at; x.rotation_mode='QUATERNION'; x.rotation_quaternion=V(d).to_track_quat('X','Z'); hull_flame(x,(0,0,0),(-1,0,0),26*k,('core',))(1.,3); return x
    import fx
    for key,L_,r1,d_,k_ in(((-1,1,-1),17.,7.5,V((.10,-.40,.90)),1.),((-1,4,1),46.,15.,V((.30,-.36,.86)),2.)):
        p,cn=O['cells'][key]; d_=d_.normalized(); at=p+d_*L_; x=missile(at,d_,.28); fx.trail(tuple(at-d_*.25),-d_,L_*1.02,.42,r1,dens=3.6 if k_<2 else 2.2,seed=k_*2.3,glow=60.); fx.warm(tuple(at-d_*2.4),8000,(1,.74,.48)); k_<2 and fx.splash(tuple(p-cn*.3),tuple(cn),11,5,dens=.10,seed=1.,col=(.9,.9,.9))
    for at,a in(((84,-106,-4),-12),):
        G=GB.gunboat(turret=(0,4))
        if G: g0=G['body']; g0.rotation_mode='QUATERNION'; g0.location=at; g0.rotation_quaternion=Quaternion((0,0,1),math.radians(-3))@Quaternion((1,0,0),math.radians(a)); [hull_flame(g0,p,(-1,0,0),L_)(1.,0) for p,L_ in(((-16.6,0,.62),46),((-15.5,2.35,.2),28),((-15.5,-2.35,.2),28))]
at,to,lens={'hero':((96,-232,40),(12,0,2),33),'mid':((92,-50,30),(33,0,4),27),'aft':((-128,-96,46),(-50,0,2),32),'hangar':((26,-40,6),(6,-8,1),34)}[ARG[0]]; camera(at,to,lens)
n='ws_'+ARG[0]; still(ROOT+f'v2/{n}.exr'); import post; Image.fromarray(post.finish(post.read(ROOT+f'v2/{n}.exr'),1.0)).save(ROOT+f'v2/{n}.png')
