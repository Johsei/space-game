"""At home, at night: the same flight on the phone and on the computer. The camera goes into the picture."""
import sys; sys.path[:0]=[__import__('os').path.dirname(__import__('os').path.abspath(__file__)),__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))]; import os; from shots4 import *; import steel,shots; from steel import Build,spot; from people import Person; sys.path.append(ROOT); import post
from PIL import Image,ImageDraw,ImageFont
def feed(st,pv):
    """The flight to Saturn once more, from close behind the own ship: the picture on the phone."""
    shots.saturn(st,pv); n=V((-.93,.33,.08)).normalized(); c=cam(32); base=V((-95,560,-62)); side=V((.33,.93,0)).normalized(); st.move(c,track(c,lambda f:base+n*f*1.25+V((120+f*.15,-330,62)),lambda f:base+n*f*1.25+V((62,0,4)))); bpy.context.scene.camera=c; return 112
F_=lambda s,b=0:ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-'+('SemiBold' if b else 'Medium')+'.otf',s)
def phone_ui(w,h,f):
    im=Image.new('RGBA',(w,h)); d=ImageDraw.Draw(im); a=(226,236,246,235); b=(150,172,196,220); k=w/1000; t=lambda x,y,s,z,c=a,an='la',bo=0:d.text((x*k,y*k),s,font=F_(int(z*k),bo),fill=c,anchor=an)
    t(52,30,'03:14',30,a,'la',1); t(948,30,'84 %',26,b,'ra'); t(500,28,'UNDER WAY TO SATURN',25,(255,196,110,255),'ma',1); t(500,64,'arrival in 6 h 42 min',24,b,'ma')
    for i,(n_,v) in enumerate((('SPEED','214 km/s'),('THRUST','0.30 g'),('CREW','4 · all well'))): t(52,300+i*52,n_,17,b); t(52,320+i*52,v,27,a,'la',1)
    d.rounded_rectangle((690*k,352*k,950*k,420*k),18*k,fill=(20,34,52,150),outline=(120,170,220,160),width=max(1,int(1.5*k))); t(820,386,'Autopilot on',26,a,'mm',1)
    d.ellipse((880*k,120*k,892*k,132*k),fill=(120,230,160,255)); t(868,126,'12 ships in convoy',21,b,'rm'); return im
def pc_ui(w,h,f):
    im=Image.new('RGBA',(w,h)); d=ImageDraw.Draw(im); a=(226,236,246,225); b=(150,172,196,200); t=lambda x,y,s,z,c=a,an='la',bo=0:d.text((x,y),s,font=F_(z,bo),fill=c,anchor=an)
    t(w/2,18,'UNDER WAY TO SATURN',17,(255,196,110,255),'ma',1); t(w/2,42,'arrival in 6 h 42 min',15,b,'ma'); t(28,18,'ALBATROSS',17,a,'la',1); t(28,42,'Autopilot on · crew asleep',14,b)
    for i,(n_,v) in enumerate((('SPEED','214 km/s'),('THRUST','0.30 g'),('DISTANCE','5.2 million km'))): t(28,h-132+i*38,n_,11,b); t(28,h-118+i*38,v,18,a,'la',1)
    d.rounded_rectangle((w-236,18,w-22,132),10,fill=(14,24,38,130),outline=(110,160,210,120)); t(w-222,28,'CONVOY',13,b,'la',1); [t(w-222,50+i*19,n_,14,a) or t(w-36,50+i*19,v,14,b,'ra') for i,(n_,v) in enumerate((('Ada','0.4 km'),('Ben','0.9 km'),('Mika','1.3 km'),('+ 8 more','')))]
    return im
lin=lambda im:np.asarray(im,np.float32)/255.
class Screen:
    """A picture that changes: numbers of light straight from the render, writing laid over it. Every picture is a new image, or the renderer keeps the old one."""
    def __init__(s,name,w,h): s.w,s.h,s.name=w,h,name; s.nodes=[]; s.im=None; s.key=None
    def set(s,key,rgb,ui=None,k=1.):
        if key==s.key: return
        s.key=key; x=np.asarray(rgb(),np.float32)
        if x.shape[:2]!=(s.h,s.w): x=np.stack([np.asarray(Image.fromarray(x[...,c]).resize((s.w,s.h),Image.LANCZOS)) for c in range(3)],-1)
        if ui is not None and k>0: u=lin(ui); a=u[...,3:]*k; x=x*(1-a)+(u[...,:3]**2.2)*a*.9
        o=np.ones((s.h,s.w,4),np.float32); o[...,:3]=np.maximum(x,0)[::-1]; old=s.im; s.im=bpy.data.images.new(s.name,s.w,s.h,alpha=False,float_buffer=True); s.im.colorspace_settings.name='Linear Rec.709'; s.im.pixels.foreach_set(o.ravel()); s.im.update()
        for n in s.nodes: n.image=s.im
        if old: bpy.data.images.remove(old)
def screenmat(name,scr,gain=1.,gloss=.04):
    m,g,out=mat(name); uv=g('ShaderNodeTexCoord').outputs['UV']; tn=g('ShaderNodeTexImage',{0:uv},extension='EXTEND'); scr.nodes.append(getattr(tn,'n',tn)); t=tn.outputs[0]; e=g('ShaderNodeEmission',{'Color':t,'Strength':gain}).outputs[0]; gl=g('ShaderNodeBsdfGlossy',{'Roughness':.12,'Color':(1,1,1,1)}).outputs[0]; G=g('ShaderNodeValue'); G.outputs[0].default_value=gloss; g.put(out.inputs[0],g('ShaderNodeAddShader',{0:e,1:g('ShaderNodeMixShader',{0:G.outputs[0],1:g('ShaderNodeBsdfDiffuse',{'Color':(0,0,0,1)}).outputs[0],2:gl}).outputs[0]})); return m,G.outputs[0]
def quad(name,c,u,w,m): me=bpy.data.meshes.new(name); c,u,w=V(c),V(u)/2,V(w)/2; me.from_pydata([c-u-w,c+u-w,c+u+w,c-u+w],[],[(0,1,2,3)]); me.uv_layers.new(name='UVMap').data.foreach_set('uv',[0,0,1,0,1,1,0,1]); me.materials.append(m); return link(bpy.data.objects.new(name,me))
def pbr(name,col,rough=.6,metal=0.,bump=0.,scale=40,em=None,stretch=(1,1,1),var=.25):
    m,g,o=mat(name); tc=g('ShaderNodeMapping',{'Vector':g('ShaderNodeTexCoord').outputs['Object'],'Scale':stretch}).outputs[0]; n=g('ShaderNodeTexNoise',{'Vector':tc,'Scale':scale,'Detail':6}).outputs[0]; b=g('ShaderNodeBsdfPrincipled',{'Base Color':g.mix(g.m('MULTIPLY',n,var*2),(*col,1),(*[c*.45 for c in col],1)),'Roughness':g.m('MULTIPLY_ADD',n,.2,rough-.1),'Metallic':metal}); 
    if bump: g.put(b.inputs['Normal'],g('ShaderNodeBump',{'Strength':bump,'Distance':.002,'Height':n}).outputs[0])
    if em: b.inputs['Emission Color'].default_value=(*em[:3],1); b.inputs['Emission Strength'].default_value=em[3]
    g.put(o.inputs[0],b); return m
L_=122; SAT=lambda f:max(0.,min(30.,(6*f/96 if f<96 else 6+24*((f-96)/24.)))) # the picture on the computer runs up to full speed
def home(st,pv):
    install(); w=bpy.context.scene.world.node_tree; w.nodes.clear(); g=N(w); g.put(g('ShaderNodeOutputWorld').inputs[0],g('ShaderNodeBackground',{'Color':(.20,.30,.55,1),'Strength':.05}))
    b=Build(); M=b.mats; M['wood']=pbr('wood',(.20,.115,.062),.42,0,.25,7,stretch=(1,9,9),var=.5); M['wall']=pbr('wall',(.30,.31,.34),.9,0,.25,160); M['floor_']=pbr('floor_',(.13,.085,.055),.5,0,.2,6,stretch=(9,1,1),var=.5); M['dark']=pbr('dark',(.018,.019,.021),.42); M['keys']=pbr('keys',(.035,.037,.042),.55); M['ceram']=pbr('ceram',(.55,.20,.08),.25); M['cloth']=pbr('cloth',(.11,.15,.22),.95,0,.8,260); M['linen']=pbr('linen',(.50,.50,.52),.95,0,.7,300); M['paper']=pbr('paper',(.55,.52,.46),.8); M['led']=pbr('led',(.1,.1,.1),.4,em=(.25,.6,1,3)); M['alu']=pbr('alu',(.5,.51,.53),.32,1.); M['leaf']=pbr('leaf',(.05,.13,.045),.5); M['red_b']=pbr('red_b',(.30,.05,.035),.7); M['blue_b']=pbr('blue_b',(.04,.09,.20),.7)
    b.box((0,1,-.02),(7,8,.04),'floor_'); b.box((0,3.12,1.3),(7,.1,2.8),'wall'); b.box((-2.3,1,1.3),(.1,8,2.8),'wall'); b.box((2.9,1,1.3),(.1,8,2.8),'wall'); b.box((0,3.06,.06),(7,.03,.11),'linen')
    # desk, and on it what stands there
    b.box((.25,2.66,.735),(1.9,.78,.035),'wood',cut=.006); [b.box((x,y,.36),(.045,.045,.72),'dark') for x in(-.64,1.14) for y in(2.34,2.98)]; b.box((.25,2.985,.55),(1.74,.02,.30),'dark')
    MC=V((.15,2.74,1.125)); MW,MH=.80,.80*804/1920; b.box(MC+V((0,.022,0)),(MW+.016,.030,MH+.016),'dark',cut=.008); b.box(MC+V((0,.05,0)),(.30,.05,.2),'dark',cut=.01); b.box((MC.x,MC.y+.07,.90),(.05,.035,.32),'alu',cut=.005); b.box((MC.x,MC.y+.02,.758),(.30,.22,.012),'alu',cut=.02); b.box(MC+V((.36,-.0005,-MH/2-.0045)),(.012,.003,.0015),'led')
    b.box((.12,2.44,.762),(.44,.135,.016),'dark',cut=.006); [b.box((.12-.205+j*.0292+(i%2)*.004,2.39+i*.0262,.774),(.0235,.0215,.010),'keys',cut=.003) for i in range(5) for j in range(15)]; b.box((.47,2.43,.7535),(.28,.23,.003),'cloth'); b.box((.46,2.43,.770),(.062,.108,.030),'dark',cut=.012); 
    b.lathe((-.40,2.50,.753),(0,0,1),[(0,0),(0,.038),(.004,.041),(.092,.041),(.092,.036),(.012,.034),(.010,0)],'ceram',40); [b.tube(V((-.40,2.50,.80))+V((-.041-.022*math.sin(a),0,.030*math.cos(a))),V((-.40,2.50,.80))+V((-.041-.022*math.sin(a+.35),0,.030*math.cos(a+.35))),.005,.005,'ceram',10) for a in np.arange(0,3.0,.33)]
    for i,(h,m) in enumerate(((.21,'red_b'),(.24,'blue_b'),(.19,'paper'),(.225,'slate'),(.20,'ceram'),(.235,'paper'))): b.box((.83+i*.034,2.86,.753+h/2),(.030,.16,h),m,cut=.002)
    b.box((1.10,2.80,.753+.20),(.20,.42,.40),'dark',cut=.01); b.box((1.10,2.588,.97),(.004,.004,.30),'led'); b.box((.25,3.0,1.82),(1.5,.20,.028),'wood',cut=.004) # the computer, a shelf
    for i,(x,h,m) in enumerate(((-.35,.24,'blue_b'),(-.31,.21,'paper'),(-.27,.25,'red_b'),(-.23,.22,'slate'),(.80,.23,'paper'),(.84,.20,'blue_b'),(.88,.25,'ceram'))): b.box((x,2.99,1.834+h/2),(.033,.15,h),m,cut=.002)
    # beside the bed
    b.box((-.36,.72,.27),(.46,.40,.54),'wood',cut=.006); b.box((-.36,.518,.40),(.40,.006,.18),'wood'); b.tube((-.36,.512,.40),(-.36,.495,.40),.011,.009,'alu',20); pc=V((-.335,.64,.617)); tl=math.radians(14); up_=V((0,math.sin(tl),math.cos(tl))); nn=V((0,-math.cos(tl),math.sin(tl))); q=Quaternion((1,0,0),-tl); PW,PH=.150,.0692
    b.box(pc-nn*.0046,(PW+.006,.0085,PH+.006),'dark',q,cut=.004); b.box(pc-nn*.0165-up_*.004,(.10,.010,.05),'alu',q,cut=.003); b.box((-.335,.665,.5455),(.11,.09,.008),'alu',cut=.003); b.box((-.335,.645,.563),(.10,.022,.030),'dark',q,cut=.003)
    b.lathe((-.52,.80,.540),(0,0,1),[(0,0),(0,.034),(.10,.038),(.10,.035),(.006,.031),(.006,0)],'glassw',40); b.box((-.21,.78,.548),(.12,.17,.016),'red_b',Quaternion((0,0,1),.3),cut=.002); M['glassw']=steel.glass()
    # window with the town outside
    WX=-1.45; b.box((WX,3.06,1.55),(1.10,.03,1.30),'linen'); 
    m,gg,o=mat('town'); uv=gg('ShaderNodeTexCoord').outputs['UV']; im=Image.new('RGB',(900,1060)); d=ImageDraw.Draw(im); r=random.Random(4)
    for y in range(1060): t=y/1060; d.line((0,y,900,y),fill=tuple(int(c) for c in(5+12*t,9+18*t,22+30*t)))
    for i in range(70): x,y,s_=r.random()*900,r.random()*700,r.choice((1,1,1,2)); d.ellipse((x,y,x+s_,y+s_),fill=(190,205,235))
    for i in range(26): x=r.random()*900-40; hh=r.uniform(90,330); ww=r.uniform(50,120); d.rectangle((x,1060-hh,x+ww,1060),fill=(7,9,15)); [d.rectangle((x+8+13*a_,1060-hh+10+17*c_,x+14+13*a_,1060-hh+18+17*c_),fill=r.choice(((255,196,120),(255,220,170),(190,215,255)))) for a_ in range(int((ww-14)/13)) for c_ in range(int((hh-12)/17)) if r.random()<.20]
    im.save(ROOT+'v2/town.png'); ti=bpy.data.images.load(ROOT+'v2/town.png',check_existing=True); gg.put(o.inputs[0],gg('ShaderNodeEmission',{'Color':gg('ShaderNodeTexImage',{0:uv},image=ti).outputs[0],'Strength':.9})); quad('town',(WX,3.04,1.55),(1.0,0,0),(0,0,1.2),m); b.box((WX,3.03,1.55),(.03,.02,1.2),'linen'); b.box((WX,3.03,1.72),(1.0,.02,.03),'linen')
    for sx in(-1,1): # curtains
        k=70; xs=np.linspace(0,.34,k); P=[(WX+sx*(.60-x_)+0,2.95+.028*math.sin(x_*95+sx)+.01*math.sin(x_*37),z) for z in(.25,2.38) for x_ in xs]; b.put([V(p) for p in P],[(i,i+1,k+i+1,k+i) for i in range(k-1)],'cloth',smooth=True)
    b.tube((WX-.75,2.95,2.40),(WX+.75,2.95,2.40),.011,.011,'alu',16); ob=b.done('room',.0015)
    # the boat as a model on the shelf
    me=kit.MESH['shrike']; x=link(bpy.data.objects.new('toy',me)); x.scale=(.0092,)*3; x.location=(.28,2.97,1.94); x.rotation_mode='QUATERNION'; x.rotation_quaternion=turn((-.94,-.30,.10),(0,0,1)); bb=Build(); bb.tube((.28,2.97,1.834),(.28,2.97,1.925),.004,.003,'metal',10); bb.tube((.28,2.97,1.834),(.28,2.97,1.842),.05,.048,'black',30); bb.done('foot',.001); area((.28,2.80,2.25),(.28,2.97,1.9),.05,1.3,(1,.80,.55))
    # somebody is asleep
    def soft(name,nx,ny,fn,m): P=[fn(i/(nx-1),j/(ny-1)) for j in range(ny) for i in range(nx)]; me=bpy.data.meshes.new(name); me.from_pydata(P,[],[(j*nx+i,j*nx+i+1,(j+1)*nx+i+1,(j+1)*nx+i) for j in range(ny-1) for i in range(nx-1)]); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); me.materials.append(m); x=link(bpy.data.objects.new(name,me)); md=x.modifiers.new('s','SUBSURF'); md.levels=md.render_levels=1; return x
    nz=lambda x,y,s:math.sin(x*s+1.3*math.sin(y*s*.7))*math.cos(y*s*.9+1.1*math.sin(x*s*.6)); bx0,bx1=.06,1.70
    soft('mattress',60,60,lambda u,v:(lerp(bx0,bx1,u),lerp(-1.3,1.06,v),.47-.10*(max(0,abs(u-.5)*2-.93)/.07)**2),M['linen'])
    def pillow(u,v): a=(1-abs(2*u-1)**5)*(1-abs(2*v-1)**5); x,y=lerp(.12,.78,u),lerp(.60,1.02,v); d=math.exp(-((x-.42)**2+(y-.78)**2)/.018); return(x,y,.475+.13*a**.6-.075*d+.006*nz(x,y,26))
    soft('pillow',50,40,pillow,M['linen'])
    p=Person('f1',(.18,.20,.24),(.30,.32,.36)); p.act(1.,'stand'); hd=p.rig.wt[5]; q=Quaternion((0,0,1),math.radians(6))@Quaternion((1,0,0),math.radians(-90))@Quaternion((0,0,1),math.radians(64)); p.root.rotation_quaternion=q; p.root.location=V((.43,.74,.60))-q@V((hd[0],-hd[2],hd[1]))
    def quilt(u,v): x,y=lerp(.02,1.62,u),lerp(-1.3,.60,v); body=math.exp(-((x-.45)/.24)**2)*(.27-.06*smooth(-.1,-.9,y)+.05*math.exp(-((y-.35)/.2)**2)); e=max(0,(.10-u)/.10); return(x,y-.02*math.sin(x*7),.50+body+.015*nz(x,y,9)+.008*nz(x,y,21)-.22*e*e+.02*smooth(.9,1,v))
    soft('quilt',110,120,quilt,M['cloth'])
    # light: the two screens, a little moon
    pcs=Screen('pcs',1280,536); phs=Screen('phs',1000,462); pm,pg=screenmat('pcm',pcs,1.,.05); hm,hg=screenmat('phm',phs,1.7,.05); quad('pcscreen',MC,(MW,0,0),(0,0,MH),pm); quad('phscreen',pc,(PW,0,0),up_*PH,hm)
    def glowlight(at,to,sx,sy,e,c): l=bpy.data.lights.new('sc','AREA'); l.shape='RECTANGLE'; l.size,l.size_y=sx,sy; l.energy=e; l.color=c; x=link(bpy.data.objects.new('sc',l)); x.location=at; x.rotation_mode='QUATERNION'; x.rotation_quaternion=look(at,to); x.visible_camera=False; x.visible_glossy=False; return l
    area((-.7,-.9,2.3),(.2,.8,.5),1.4,9,(.42,.55,1)); glowlight(MC+V((0,-.01,0)),MC+V((0,-1,-.12)),MW,MH,34,(1,.80,.58)); glowlight(pc+nn*.004,pc+nn+V((.25,0,.1)),PW,PH,1.5,(1,.82,.62)); glowlight(V((WX,2.9,1.7)),V((-.2,.6,.3)),.9,1.1,48,(.42,.58,1)); glowlight(V((1.10,2.55,.97)),V((1.1,1.5,.9)),.01,.3,.25,(.25,.6,1)); glowlight(V((.15,2.99,1.2)),V((.15,3.07,1.2)),.7,.1,2.5,(.30,.5,1))
    import glob; ff=sorted(glob.glob(ROOT+'fin2/feed/*.exr')); sat=lambda i:post.read(f'{ROOT}fin/saturn/{i:04d}.exr')
    def screens(f):
        f=round(f); q=SAT(f); i=int(q); a=q-i; pcs.set(f,lambda:sat(i)*(1-a)+sat(min(115,i+1))*a if a>.01 else sat(i),pc_ui(1280,536,f),1-smooth(84,106,f)); pg.default_value=.05*(1-smooth(90,112,f))
        def mine(): y=post.read(ff[min(len(ff)-1,int(f*.9))]); w_=int(y.shape[0]*1000/462); o=(y.shape[1]-w_)//2; return y[:,max(0,o):max(0,o)+w_]*1.25
        if ff: phs.set(f,mine,phone_ui(1000,462,f))
    st.each.append(screens); D=MW*35/36; end=MC+V((0,-D,0)); c=cam(35,1.8); st.each.append(lambda f:setattr(c.data,'lens',lerp(26,35,smooth(44,104,f)))); start=V((-.300,.235,.700)); from scipy.interpolate import PchipInterpolator as PC
    ts=[-20,0,40,66,92,112,120]; cx,cy,cz=(PC(ts,v) for v in([-.66,-.62,-.47,-.20,.06,.145,end.x],[-.06,.0,.20,.70,1.42,1.86,end.y],[.86,.84,.80,.96,1.10,1.123,end.z])); lx,ly,lz=(PC(ts,v) for v in([.02,.02,-.10,.09,.145,.15,.15],[1.1,1.1,1.3,2.6,2.74,2.74,2.74],[.675,.675,.665,1.07,1.122,1.125,1.125])); fd=PC(ts,[.74,.70,.46,1.95,1.33,.88,D])
    at=lambda f:V((float(cx(f)),float(cy(f)),float(cz(f)))); st.move(c,lambda f:(at(f),look(at(f),V((float(lx(f)),float(ly(f)),float(lz(f))))))); st.each.append(lambda f:(setattr(c.data.dof,'focus_distance',float(fd(f))),setattr(c.data.dof,'aperture_fstop',lerp(4.,11,smooth(70,112,f))))); 
    if os.environ.get('BED'): c2=cam(28); c2.location=(-.75,-.35,1.25); c2.rotation_mode='QUATERNION'; c2.rotation_quaternion=look(c2.location,(.45,.65,.55)); area((-.5,0,2),(.45,.6,.5),.5,30,(1,1,1)); bpy.context.scene.camera=c2
    return 121
if __name__=='__main__': main(globals())
