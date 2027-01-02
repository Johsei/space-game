"""New shots for the second cut."""
from shots import *; import cruiser2; from cheese import jetmesh
# --- a ship turns while it drifts -------------------------------------------------------------------------------------
class Jets:
    """Cold gas at bow and stern; power(f) 0..1 per group."""
    def __init__(s,ship,spots):
        s.h=[]
        for p,d,L,grp in spots:
            o=link(bpy.data.objects.new('rcs',jetmesh())); o.parent=ship.o; o.location=p; o.rotation_mode='QUATERNION'; o.rotation_quaternion=V(d).to_track_quat('Z','Y'); o.visible_shadow=False; s.h.append((o,L,grp))
    def set(s,f,pw):
        for i,(o,L,g) in enumerate(s.h): p=pw(g,f); o.hide_render=p<.01; o.scale=(L*(.5+.5*p),)*3; o.color=(2.4*p,(f*.045+i*.3)%1,0,1)
def rcs(ship):
    S=[]
    for z,y in((52,3.6),(47,4.2)): S+= [((-1,-y,z),(0,-1,.1),34,0),((1.5,-y,z),(0,-1,-.1),34,0),((-1,y,z),(0,1,.1),34,1),((1.5,y,z),(0,1,-.1),34,1)]
    for z,y in((-44,11),(-49,11)): S+= [((-2,y,z),(0,1,.1),34,0),((3,y,z),(0,1,-.1),34,0),((-2,-y,z),(0,-1,.1),34,1),((3,-y,z),(0,-1,-.1),34,1)]
    return Jets(ship,S)
def swing(t0,t1,t2,t3,deg):
    """Angle that speeds up from t0 to t1, goes on evenly, and is caught from t2 to t3; rad."""
    w=deg/((t1-t0)/2+(t2-t1)+(t3-t2)/2)
    def a(t):
        if t<t0: return 0
        x=min(t,t1)-t0; r=w*x*x/(2*(t1-t0))
        if t>t1: r+=w*(min(t,t2)-t1)
        if t>t2: x=min(t,t3)-t2; r+=w*x-w*x*x/(2*(t3-t2))
        return math.radians(r)
    return a
def puff(t0,t1,t2,t3):
    def p(g,f):
        on=(t0<=f<t1) if g==0 else (t2<=f<t3); return (.85+.15*math.sin(f*2.9)) if on else 0
    return p
# One turn for both pictures: 140 degrees in 6.5 s, the ship 140 m long. Nose goes 22 degrees a second, its tip pulls 1 g.
TURN=(18,44,142,172); ANG=swing(*TURN,140); PUFF=puff(*TURN)
def drifting(st,f0,burn_from=None):
    sd=V((-.84,-.12,.5)); sun(sd,5.5); stars(.4,.012,res=st.pv); backdrop(sd,(40000,150000,-30000)); tr=Rounds(); h=Ship('heron',(.8,.76,.72),lit=True); j=rcs(h)
    def pos(t): x=max(0,t-(burn_from or 1e9))/FPS; a=ANG(1e3); return V((math.cos(a),math.sin(a),0))*(.5*32*x*x)
    def q(t): a=ANG(t); return turn((math.cos(a),math.sin(a),0),(-.10*math.sin(a),.16*math.sin(a),1))
    st.move(h.o,lambda f:(pos(f+f0),q(f+f0))); pw=lambda t:(.9*(1-smooth(4,13,t)) if t<60 else 1.5*smooth(burn_from,burn_from+3,t) if burn_from else 0)
    st.each.append(lambda f:(h.burn(pw(f+f0),f),j.set(f+f0,PUFF),tr.at(f)))
    for s_ in(-1,1): tr.stream(lambda t,s_=s_:pos(t+f0)+q(t+f0)@V((-9,8*s_,12)),lambda t,s_=s_:V((2400,-500+900*s_+20*math.sin(t*.2),260+60*math.sin(t*.13+s_))),-10,130,1.15,1500,.008,CA,.12,.7,40,3+s_)
    # the others keep their own counsel: one burns on, one turns later and the other way
    w=Ship('heron',(.78,.74,.72)); st.move(w.o,lambda f:(V((-210,330,70))+V((1.1,.15,0))*(f+f0),turn((1,.14,.02),(0,-.2,1)))); k=Ship('kestrel',(.8,.78,.74)); b=swing(60,90,170,200,-120); st.move(k.o,lambda f:(V((-60,210,-65))+V((.2,.0,0))*(f+f0),turn((math.cos(b(f+f0)),0,math.sin(b(f+f0))),(0,1,.2)))); st.each.append(lambda f:(w.burn(.95,f),k.burn(.8*(1-smooth(48,58,f+f0)),f)))
    far=Fleet(st,(3600,1700,350),(-1,-.1,0),B_,(('dread',2),('albatross',4),('heron',16)),21,spread=(700,1300,420),speed=70,power=1.); st.each.append(far.burn); return h,tr,pos,q
def turn_a(st,pv):
    st.pv=pv; drifting(st,0); c=cam(24); st.move(c,track(c,lambda f:V((66,-100,46)).lerp(V((34,-122,34)),smooth(-30,110,f))+shake(f*.4,.06),lambda f:V((10,0,-4)).lerp(V((2,4,-2)),f/90))); return 90
def turn_b(st,pv):
    st.pv=pv; h,tr,pos,q=drifting(st,122,182); d=Ship('dread',B_,flames=('core','veil')); D=lambda f:V((640-f*6.2,70,150)); st.move(d.o,lambda f:(D(f),turn((-1,.06,0),(0,.1,1)))); st.each.append(lambda f:d.burn(.8,f))
    for z in range(6): tr.stream(lambda t,z=z:D(t)+V((z*55-120,-18,-24)),lambda t,z=z:V((-40+14*math.sin(t*.2+z),4+26*math.sin(t*.3+z),-14)),z*3,118,1.5,1300,.02,CB,.14,.7,34,40+z)
    c=cam(24); st.move(c,track(c,lambda f:V((58,-150,-44)).lerp(V((-34,-166,-40)),smooth(0,116,f))+shake(f,.9*smooth(60,64,f)*(1-smooth(78,116,f))),lambda f:V((-6,0,20)).lerp(V((-46,12,30)),smooth(30,112,f)))); return 116
def bridge_turn(st,pv):
    """The sky goes past while nobody is pressed into their seat."""
    sd=V((-.75,-.45,.35)); S=sun(sd,4); area((0,4.2,2.4),(0,-1,1.2),2.4,40,(.8,.68,.5)); stars(.9,.03,res=pv); mp=[n for n in bpy.context.scene.world.node_tree.nodes if n.type=='MAPPING'][0]; J=jupiter(62000,(0,0,0),sd,Quaternion((0,1,0),.5)@Quaternion((0,0,1),2.)); air=[o for o in bpy.data.objects if o.name.startswith('air')][0]; b=Bridge(0); light(b); h=Holo((0,1.55,1.62),.40); fl=Fleet(st,(0,2600,160),(.2,-1,0),B_,(('dread',2),('heron',14)),5,spread=(300,900,330),speed=40,power=1.2)
    base=[(o,V(p)) for o,p in [(x.o,p) for x,p,_,_ in fl.ships]]; st.movers=[m for m in st.movers if m[0] not in [o for o,_ in base]]
    A=lambda f:math.radians(34-.94*f)
    for o,p in base: o.animation_data_clear(); q=o.rotation_quaternion.copy(); st.move(o,lambda f,p=p:(Quaternion((0,0,1),A(f))@(p+V((900,0,0))),Quaternion((0,0,1),A(f))@turn((.2,-1,0))))
    for o in(J,air): r0=o.rotation_quaternion.copy(); st.move(o,lambda f,r0=r0:(Quaternion((0,0,1),A(f))@V((20000,150000,8000)),Quaternion((0,0,1),A(f))@r0))
    def sky(f): mp.inputs['Rotation'].default_value=(0,0,-A(f)); S.rotation_quaternion=(Quaternion((0,0,1),A(f))@sd).to_track_quat('Z','Y')
    st.each+= [sky,fl.burn,lambda f:b.pose(1.6+f/FPS),lambda f:h.set(4+f/FPS)]; c=cam(20); st.move(c,track(c,lambda f:V((.22,-.55,1.92))+V((-.001,.004,0))*f+shake(f*.3,.004),lambda f:V((0,3,1.42)))); return 52
def fill(d,p): l=sun(d,p,.3,(.72,.82,1)); return l
# --- the great ship ---------------------------------------------------------------------------------------------------
def cheese_out2(st,pv):
    sd=V((-.62,-.62,.48)); sun(sd,4.8); stars(.4,.012,res=pv); backdrop(sd,(-20000,150000,-30000)); fill((.6,-.8,.05),.55); q=cruiser2.Siege2(16); st.each.append(q.set); fl=Fleet(st,(-300,1500,150),(1,.1,0),C_,(('dread',2),('albatross',4),('heron',9)),31,spread=(900,300,330),speed=70,power=1.); st.each.append(fl.burn); eng(st,1.)
    c=cam(24); st.move(c,track(c,lambda f:V((148,-138,52)).lerp(V((26,-47,9)),smooth(-14,92,f))+shake(f,.14),lambda f:V((4,6,4)).lerp(V((-9,2,-1)),smooth(0,90,f)))); return 104
def eng(st,p):
    F=[]
    for y,z in cruiser2.CR_ENG:
        for n in('core','veil'): o=link(bpy.data.objects.new('fl',flamemesh(n))); o.location=(-131,y,z); o.rotation_mode='QUATERNION'; o.rotation_quaternion=V((1,0,0)).to_track_quat('Z','Y'); o.scale=(150,)*3; o.visible_shadow=False; o.visible_diffuse=False; F.append(o)
    st.each.append(lambda f:[setattr(o,'color',(p*(1+.1*math.sin(f*2.3+i)),(f*.013+i*.37)%1,0,1)) for i,o in enumerate(F)])
def cheese_end2(st,pv):
    sd=V((-.62,-.62,.48)); sun(sd,4.8); stars(.4,.012,res=pv); backdrop(sd,(30000,150000,-20000)); fill((.6,-.8,.05),.55); q=cruiser2.Siege2(-62,jets=60); st.each.append(q.set); c=cam(24); st.move(c,track(c,lambda f:V((-40,-44,14))+V((.32,.12,-.05))*f+shake(f,.1),lambda f:V((-8,3,.5))+V((.24,0,-.01))*f)); return 62
def parts2():
    o,r=cruiser2.cruiser2(None); [setattr(v,'default_value',p) for v,p in cheese.POWER]
    with bpy.context.temp_override(active_object=r,selected_objects=[r,o],selected_editable_objects=[r,o]): bpy.ops.object.join()
    me=r.data; bpy.data.objects.remove(r); out=[]; import bmesh
    for s_ in(1,-1):
        m=me.copy(); b=bmesh.new(); b.from_mesh(m); dead=[]
        for f in b.faces:
            p=f.calc_center_median()
            if s_*(p.x-(11+4*math.sin(p.z*.5)+4*math.cos(p.y*.55)+2.5*math.sin(p.z*1.7+p.y)))<0: dead.append(f)
        bmesh.ops.delete(b,geom=dead,context='FACES'); b.to_mesh(m); b.free(); out.append(m)
    return out
def breakup2(st,pv):
    sd=V((-.72,-.42,.5)); sun(sd,5); fill((.5,-.8,-.1),.5); stars(.4,.012,res=pv); backdrop(sd,(60000,130000,-50000)); R=random.Random(3); ax=V((1,.25,.05)).normalized(); q=V((1,0,0)).rotation_difference(ax); H=[]; T=14
    for s_,m in zip((1,-1),parts2()):
        o=link(bpy.data.objects.new('half',m)); o.color=(.60,.61,.64,1); k=V((.10*s_,1,.25)).normalized(); w=s_*.0085; pv_=q@V((11,13,0))
        st.move(o,lambda f,s_=s_,k=k,w=w:(lambda g:(lambda Q:(pv_-Q@(q.inverted()@pv_)+ax*s_*g*.95+V((0,0,s_*.16*g)),Q))(Quaternion(k,w*g)@q))(max(0,f-T)))
    gut=Boxes()
    for i in range(300): gut.box((11+R.gauss(0,8),13+R.gauss(0,6),R.gauss(0,6)),(R.uniform(.5,7),R.uniform(.5,5),R.uniform(.25,3)),R.choice(('dark','steel','orange','hull','dark')),turn=Quaternion((R.random(),R.random(),R.random()),R.random()*3))
    for i in range(90): gut.box((11+R.gauss(0,8),13+R.gauss(0,6),R.gauss(0,6)),(R.uniform(.4,2.4),.22,.22),'ember',turn=Quaternion((R.random(),R.random(),R.random()),R.random()*3))
    me=gut.done('gut')
    for s_ in(1,-1): o=link(bpy.data.objects.new('gut',me)); o.hide_render=True; st.move(o,lambda f,s_=s_:(ax*s_*(3+max(0,f-T)*.48),Quaternion((0,1,0),-s_*.005*max(0,f-T))@q)); st.each.append(lambda f,o=o:setattr(o,'hide_render',f<T-2))
    deb=Boxes(); [deb.box((R.uniform(-.5,.5),R.uniform(-.5,.5),0),(R.uniform(.4,1.5),R.uniform(.4,1.5),R.uniform(.1,.6)),R.choice(('hull','dark','steel'))) for _ in range(5)]; dm=deb.done('chunk'); mid=q@V((11,13,0))
    for i in range(190): d=V((R.gauss(0,.5),R.gauss(0,1),R.gauss(0,1))).normalized()*R.uniform(6,48)/FPS; o=link(bpy.data.objects.new('chunk',dm)); o.scale=(R.uniform(.4,3.6),)*3; o.color=(.5,.5,.53,1); p0=mid+q@V((R.gauss(0,7),R.gauss(0,6),R.gauss(0,6))); k=V((R.random(),R.random(),R.random())).normalized(); w=R.uniform(-.12,.12); st.move(o,lambda f,p0=p0,d=d,k=k,w=w:(p0+d*max(0,f-T+2),Quaternion(k,w*f))); st.each.append(lambda f,o=o:setattr(o,'hide_render',f<T-2))
    bl=[Blast(mid+V((R.gauss(0,1),R.gauss(0,1)-.8,R.gauss(0,1)))*s_,t,z,seed=i) for i,(t,z,s_) in enumerate(((3,15,10),(7,20,13),(13,46,2),(18,32,20),(27,20,26)))]; sp=Sparks(8); sp.burst(mid,13,1500,95,size=.2,life=70,power=45); sp.burst(mid,3,300,60,size=.18,life=40,power=45); ms=Missiles(); [ms.add(mid+V((-700+90*i,-900,200-60*i)),(0,0,0),mid+V((i*6,-8,0)),-60,2+i*2,40,i) for i in range(4)]; tr=Rounds(); [tr.stream(lambda t,i=i:mid+V((-600,-700+i*60,-200+90*i)),lambda t,i=i:mid+V((i*30-60,0,0)),-20,70,1.3,1500,.01,(CA,CC)[i%2],.14,.8,50,i) for i in range(4)]
    st.each+= [b.set for b in bl]+[sp.at,ms.at,tr.at]; h=Ship('heron',(.85,.8,.74),lit=True); hp=lambda f:V((-250,-165,-84))+V((5.4,1.3,.5))*f; st.move(h.o,lambda f:(hp(f),turn((5.4,1.3,.5),(-.2,.5,1)))); st.each.append(lambda f:h.burn(1,f)); c=cam(25); st.move(c,track(c,lambda f:V((-46,-268,-46))+V((.3,.3,.2))*f+shake(f,1.1*smooth(13,15,f)*(1-smooth(20,46,f))),lambda f:V((2,10,0)))); return 80
ORDER2=['turn_a','bridge_turn','turn_b','cheese_out2','cheese_end2']
def main(G):
    import argparse; p=argparse.ArgumentParser(); p.add_argument('shot'); p.add_argument('--w',type=int,default=640); p.add_argument('--spp',type=int,default=8); p.add_argument('--step',type=int,default=2); p.add_argument('--frames',default=''); p.add_argument('--a',type=int,default=0); p.add_argument('--b',type=int,default=99999); p.add_argument('--out',default='pre'); p.add_argument('--sky',type=int,default=4096); a=p.parse_args()
    s=reset(a.w,round(a.w*804/1920/2)*2,a.spp); s.render.use_motion_blur=True; s.render.motion_blur_shutter=.5; st=Stage(); t=time.time(); n=G[a.shot](st,a.sky); d=f'{ROOT}{a.out}/{a.shot}/'; os.makedirs(d,exist_ok=True); open(d+'n','w').write(str(n)); fs=[int(x) for x in a.frames.split(',')] if a.frames else range(a.a,min(n,a.b),a.step); print('BUILD',a.shot,n,round(time.time()-t,1),flush=True); t=time.time(); k=0
    for f in fs:
        if os.path.exists(d+f'{f:04d}.exr') and not a.frames: continue
        st.go(f); still(d+f'{f:04d}.exr'); k+=1
    print('DONE',a.shot,k,'pictures',round((time.time()-t)/max(k,1),2),'s each',flush=True)
if __name__=='__main__': main(globals())
