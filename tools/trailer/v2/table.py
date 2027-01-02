"""Three people at a table with the planets on it: one draws the way with a finger, one leans on the edge, one thinks it over."""
import sys; sys.path[:0]=[__import__('os').path.dirname(__import__('os').path.abspath(__file__)),__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))]; import os; from shots3 import *; import shots3; from shots4 import main; import people
from people import *
from people import qmul,qinv,qrot,between,qabout
C0=V((1.25,2.5,1.27)); RR=.66; T_=.22; MT=np.array([[1,0,0],[0,math.cos(T_),-math.sin(T_)],[0,math.sin(T_),math.cos(T_)]])
RAD=(.10,.16,.24,.33,.60,.84,1.); HUE=((.9,.8,.6),(1,.85,.5),(.3,.7,1),(1,.35,.15),(1,.7,.4),(1,.85,.55),(.5,.9,1)); SIZ=(.010,.014,.016,.012,.030,.026,.018)
ANG0=(1.,2.6,math.radians(128),.3,math.radians(96),math.radians(52),4.2)
def planet(i,t): a=ANG0[i]+t*.006/(RAD[i]+.1); return MT@np.array([math.cos(a)*RAD[i],math.sin(a)*RAD[i],0])*RR
def way(u,t): # from the Earth past Jupiter to Saturn
    a,b,c=planet(2,t),planet(4,t),planet(5,t); u=np.atleast_1d(u)[:,None]; w=2*b-.5*(a+c); w=w+np.array([0,0,.05]); return a*(1-u)**2+2*w*u*(1-u)+c*u**2
def reached(f): return .96*smooth(20,66,f)+.04*smooth(66,76,f)
class Plan2:
    def __init__(s):
        s.st=Streaks('plan'); s.l=[]
        for k in range(2): l=bpy.data.lights.new('h','POINT'); l.energy=9; l.color=(.35,.7,1); l.shadow_soft_size=.22; o=link(bpy.data.objects.new('h',l)); o.location=C0+V((0,(-.2,.25)[k],.05)); s.l.append(l)
        s.sp=[]
        for i,(r,h) in enumerate(zip(SIZ,HUE)):
            o=sphere('pl',r,(0,0,0),32); m,g,out=mat(f'pl{i}'); geo=g('ShaderNodeNewGeometry'); fr=g.m('SUBTRACT',1,g.m('ABSOLUTE',g.dot(geo.outputs['Normal'],geo.outputs['Incoming'])),clamp=True); g.put(out.inputs[0],g('ShaderNodeEmission',{'Color':(*h,1),'Strength':g.m('MULTIPLY_ADD',g.m('POWER',fr,1.5),3.2,.95)})); o.data.materials.clear(); o.data.materials.append(m); o.visible_shadow=False; s.sp.append(o)
    def set(s,f):
        t=f/FPS; a,b,r,c=[],[],[],[]; k=np.linspace(0,2*np.pi,181)
        def add(p,q,w,col): a.append(p); b.append(q); r.append(np.full(len(p),w)); c.append(np.tile(col,(len(p),1)))
        for i,q in enumerate(RAD):
            p=np.stack([np.cos(k)*q,np.sin(k)*q,0*k],1)@MT.T*RR; on=slice(None); add(p[:-1],p[1:],.0013,[.45,2.0,4.6]); s.sp[i].location=C0+V(planet(i,t))
        for q in np.linspace(.25,1.15,10)[::3]: k2=np.linspace(0,2*np.pi,61); p=np.stack([np.cos(k2)*q,np.sin(k2)*q,0*k2-.10],1)@MT.T*RR; add(p[:-1:2],p[1::2],.0007,[.10,.5,1.2])
        add(np.array([[0,0,-1e-4]]),np.array([[0,0,0.]]),.030,[50,34,15]); u=reached(f)
        if u>.01: p=way(np.linspace(0,u,90),t); add(p[:-1],p[1:],.0042,[30,13,2.6]); 
        # where the finger is, and the two worlds the way joins
        e=way(u,t)[0]; kk=np.linspace(0,2*np.pi,33); 
        if f>12: w=.020+.004*math.sin(f*.5); ring_=np.stack([np.cos(kk)*w,np.sin(kk)*w,0*kk],1)@MT.T; add(e+ring_[:-1],e+ring_[1:],.0016,[34,16,4])
        for i,t0 in((2,16),(5,68)):
            z=smooth(t0,t0+8,f)
            if z>0: w=.045+.05*(1-z); ring_=np.stack([np.cos(kk)*w,np.sin(kk)*w,0*kk],1)@MT.T; p=planet(i,t); add(p+ring_[:-1],p+ring_[1:],.0014,np.array([30,14,3.])*z)
        a,b,r,c=(np.concatenate([np.asarray(x,float) for x in z]) for z in(a,b,r,c)); o=np.array(C0); s.st.set(a+o,b+o,r,c)
def hand(r,side,d,curl,roll=0.,thumb=.3,spread=0.):
    """The hand points along d (axes of the person, y up). curl: index, middle, ring, little; 0 straight, 1 a fist."""
    h=r.i(side+' Hand'); now=unit(r.wt[r.i(side+' Finger2')]-r.wt[h]); d=unit(np.array(d,float)); q=qmul(between(now,d),r.wq[h]); q=qmul(qabout(d,roll),q); r.setw(h,q); r.solve()
    palm=r.wt[r.i(side+' Finger0')]-r.wt[h]; lat=unit(r.wt[r.i(side+' Finger1')]-r.wt[r.i(side+' Finger4')]); ax=unit(np.cross(lat,np.cross(d,lat))); 
    hinge=lat*(1 if side=='R' else -1)
    for n,c in zip((1,2,3,4),curl):
        for j,k in(('',1.15),('1',1.45),('2',.95)):
            i=r.i(f'{side} Finger{n}{j}'); r.q[i]=r.rest[i].copy(); r.solve()
            base=r.wt[i]; r.setw(i,qmul(qabout(hinge,CS*k*c),r.wq[i])); r.solve()
CS=1.
def person(key,ang,dist,cl,mk):
    a=math.radians(ang); xy=np.array([C0.x+math.cos(a)*dist,C0.y+math.sin(a)*dist]); p=Person(key,cl,mk); p.root.location=(*xy,0); p.root.rotation_quaternion=facing((C0.x-xy[0],C0.y-xy[1])); return p
def rel(p,w_): q=p.root.rotation_quaternion.inverted()@(V(w_)-p.root.location); return yup(q)
def reld(p,d): return yup(p.root.rotation_quaternion.inverted()@V(d))
def table(st,pv):
    w=bpy.context.scene.world.node_tree; w.nodes.clear(); g=N(w); g.put(g('ShaderNodeOutputWorld').inputs[0],g('ShaderNodeBackground',{'Color':(.5,.52,.75,1),'Strength':.045})); habitat(); terrace(); pl=Plan2()
    for x,y in((-3,-1.5),(4,-1.5),(0,3.)): area((x,y,3.4),(x,y,0),1.6,34,(1,.80,.58))
    area((.2,.9,3.1),(1.3,3.4,1.3),1.2,22,(1,.84,.66))
    A=person('f1',92,1.08,(.09,.11,.15),(.75,.33,.05)); B=person('m2',18,1.02,(.16,.14,.12),(.10,.42,.50)); Q=person('f3',166,1.16,(.07,.12,.11),(.70,.62,.50))
    def group(f):
        t=f/FPS; tip=C0+V(way(reached(f),t)[0]); k=smooth(0,17,f)*(1-smooth(84,100,f))
        def draws(r):
            r.lean(.26*k); target=rel(A,tip+V((0,0,.004))); sh=r.wt[r.i('R UpperArm')]; d=unit(target-sh); d=unit(d+np.array([0,-.30,0])); wrist=target-d*.185; rest=r.wt[r.i('R Hand')].copy(); r.reach('R',rest+(wrist-rest)*k,1.); now=unit(r.wt[r.i('R Finger2')]-r.wt[r.i('R Hand')]); hand(r,'R',unit(now*(1-k)+d*k),(.04*k+.25*(1-k),.25+.55*k,.25+.62*k,.25+.66*k),-.75*k)
            r.reach('L',rel(A,A_L:=C0+V((.42,.56,-.30))),.0); r.look(rel(A,tip.lerp(V((B.root.location.x,B.root.location.y,1.62)),smooth(78,92,f))),.85)
        A.act(t+.4,'stand',more=draws)
        def leans(r):
            r.lean(.36); 
            for s_,da in(('L',-22),('R',26)):
                a=math.radians(18+da); e=V((C0.x+math.cos(a)*.70,C0.y+math.sin(a)*.70,.965)); r.reach(s_,rel(B,e+V((0,0,.022))),1.); d=(C0-e); d.z=0; d=V((d.x,d.y,0)).normalized(); d=(d+V((-math.sin(a),math.cos(a),0))*(.25 if s_=='L' else -.25)).normalized(); hand(r,s_,reld(B,d),(.10,.08,.10,.14),(1.45 if s_=='L' else -1.45))
            r.look(rel(B,tip.lerp(V((A.root.location.x,A.root.location.y,1.62)),smooth(70,82,f)*(1-smooth(104,112,f)))),.8)
        B.act(t+3.1,'stand',more=leans)
        Q.act(t*1.0+2.2,'think',more=lambda r:r.look(rel(Q,tip+V((0,0,.02+.10*math.sin(f*.55)*smooth(72,76,f)*(1-smooth(96,104,f))))),.7))
    st.each+=[group,lambda f:pl.set(f)]
    def walker(key,p0,d,off,cl,mk):
        p=Person(key,cl,mk,fine=0); d=V((*d,0)).normalized(); v=p.rig.M['walk']['stride']/(p.rig.M['walk']['poses']/p.rig.M['walk']['rate']); q=facing(d); st.move(p.root,lambda f:(V((*p0,0))+d*v*f/FPS,q)); st.each.append(lambda f:p.act(f/FPS+off,'walk'))
    walker('m1',(-4.2,4.9),(1,.02),0,(.13,.15,.17),(.5,.5,.5)); walker('f4',(7.6,4.5),(-1,.02),.8,(.10,.13,.10),(.3,.6,.6))
    for key,xy,to,off in(('m5',(-2.6,5.55),(-1.6,30),2.),('f2',(-1.75,5.6),(-2.4,20),5.),('m3',(5.0,5.6),(7,30),1.)):
        p=Person(key,(.12,.13,.15),(.45,.42,.38),fine=0); p.root.location=(*xy,0); p.root.rotation_quaternion=facing((to[0]-xy[0],to[1]-xy[1])); st.each.append(lambda f,p=p,off=off:p.act(f/FPS+off,'calm'))
    z=os.environ.get('NEAR'); c=cam(34 if not z else 62,4.); c.data.dof.focus_distance=2.5; st.move(c,track(c,lambda f:V((.10,.02,1.66)).lerp(V((.55,.30,1.60)),smooth(-30,140,f)),lambda f:(V((1.25,2.75,1.24)) if z else V((1.30,2.9,1.36)).lerp(V((1.36,2.9,1.38)),f/110)))); return 112
if __name__=='__main__': main(globals())
