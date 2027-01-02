"""Stills for the designs: the gunboat in space and on Mars."""
import sys,os; from PIL import Image; sys.argv,ARG=[sys.argv[0]],sys.argv[1:]
sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))); from shots3 import *
import gunboat as GB, steel
from look_gb import studio
W_=int(ARG[1]); SPP=int(ARG[2]); H_=round(W_*804/1920/2)*2 if len(ARG)<4 else int(ARG[3])
def save(name,e):
    still(ROOT+f'v2/{name}.exr'); import post; Image.fromarray(post.finish(post.read(ROOT+f'v2/{name}.exr'),e)).save(ROOT+f'v2/{name}.png')
def space():
    studio(W_,H_,SPP,key=(.35,.75,.42),power=6.2); w=bpy.context.scene.world.node_tree
    for o in [o for o in bpy.data.objects if o.type=='LIGHT' and o.data.type=='AREA']: o.data.energy*=.7
    stars(.7,.03,res=4096); R=71492.; jupiter(62000,(-190000,-110000,-30000),V((.35,.75,.42)),Quaternion((0,1,0),.5)@Quaternion((0,0,1),2.))
    O=GB.gunboat(turret=(24,6)); o=O['body']; o.rotation_mode='QUATERNION'; o.rotation_quaternion=Quaternion((1,0,0),math.radians(-9))@Quaternion((0,1,0),math.radians(-4))
    for a,r,L in(((-16.6,0,.62),1.75,70),((-15.5,2.35,.2),.7,26),((-15.5,-2.35,.2),.7,26)): hull_flame(o,a,(-1,0,0),L*1.1)(1.,0)
    camera((26.5,25,8.5),(-1.2,0,.9),34); save('gb_space',1.25)
def mars_(shot):
    reset(W_,H_,SPP); sd=V((.62,.42,.62)).normalized(); marssky(sd); sun(sd,6.,.012,(1,.86,.70)); sun(V((.2,.9,.15)),.8,.3,(1,.7,.5)); old=set(bpy.data.objects); gr,high=canyon(); g0=high(0,0)
    pad=Boxes(); pad.tube((0,0,-5),(0,0,.5),24,24,'dark',64); pad.tube((0,0,.5),(0,0,.56),20,20,'steel',64); [pad.box((22.3*math.cos(a),22.3*math.sin(a),.75),(.5,.5,.4),'lamp') for a in np.arange(0,6.28,.262)]; p=link(bpy.data.objects.new('pad',pad.done('pad'))); p.location.z=g0
    P_=settlement(high); pick=[(1,-62,70,.2),(2,-64,-96,-.3),(7,-128,20,0),(1,-98,-40,1.2),(7,-90,-60,0),(3,-150,-70,0),(3,-96,118,0),(4,-80,124,0),(0,-44,-38,0),(0,10,62,0),(0,-60,38,0),(13,-150,70,.3)]
    for i,x,y,rot in pick: q=link(bpy.data.objects.new('base',P_[i][0])); q.location=(x,y,high(x,y)); q.rotation_euler=(0,0,rot); q.color=(.78,.74,.68,1)
    far=[o for o in bpy.data.objects if o not in old]; haze_all(far,(.60,.37,.215),6500,.95); z0=g0+.56
    if shot=='land':
        O=GB.gunboat(gear=1,tilt=84,radiators=0,fold=.6,turret=(0,0)); o=O['body']; o.rotation_mode='QUATERNION'; o.location=(0,0,z0+6.2); o.rotation_quaternion=Quaternion((0,0,1),math.radians(18))@Quaternion((0,1,0),math.radians(-5))
        for n in('pod_l','pod_r'): hull_flame(O[n],(-3.,0,0),(-1,0,0),17)(1.,0)
        for a in((6.6,.9,-1.5),(6.6,-.9,-1.5)): hull_flame(o,a,(0,0,-1),11)(.9,0)
        l=bpy.data.lights.new('jet','POINT'); l.color=(.55,.70,1); l.energy=5e3; l.shadow_soft_size=1.5; lo=link(bpy.data.objects.new('jet',l)); lo.location=(-2,0,z0+2.5)
        import fx; fx.splash((-2,0,z0-.02),(0,0,1),38,10,dens=.16,seed=2.,col=(.78,.44,.24),hole=.10,name='dust'); fx.splash((-3,1,z0-.02),(0,0,1),17,3.2,dens=.22,seed=5.,col=(.80,.47,.27),name='dust2')
        camera((25,17,z0+2.4),(-1.5,-.5,z0+5.6),31); save('gb_land',1.1)
    else:
        O=GB.gunboat(gear=1,ramp=1,tilt=84,radiators=.0,turret=(-30,0)); o=O['body']; o.location=(0,0,z0+4.05); o.rotation_mode='QUATERNION'
        for k,(key,x,y,d) in enumerate((('f1',12.5,7.4,(1,.35)),('m2',9.6,8.6,(.9,.1)),('m4',1.2,4.9,(-1,.2)))): p=Person(key,mark=((.8,.3,.05),(.1,.45,.55),(.6,.6,.62))[k],suited=True); p.root.location=(x,y,z0); p.root.rotation_quaternion=facing(d); p.act(.3+k*.7,'stand' if k!=1 else 'walk')
        camera((21,15,z0+2.0),(1.5,1.5,z0+3.2),33); save('gb_mars',1.1)
{'space':space,'land':lambda:mars_('land'),'mars':lambda:mars_('mars')}[ARG[0]]()
