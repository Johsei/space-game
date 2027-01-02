"""Surfaces and shapes for ships that look built: shared corners with bevelled edges, plates, wear, soot, painted marks. Metres, x forward, z up."""
import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__))))
from kit import *
import bmesh
from PIL import Image,ImageDraw,ImageFont
ASS=ROOT+'assets/'
def _sm(s,a,b,x): n=s.t.nodes.new('ShaderNodeMapRange'); n.interpolation_type='SMOOTHSTEP'; s.put(n.inputs[0],x); n.inputs[1].default_value=a; n.inputs[2].default_value=b; return n.outputs[0]
N.smooth=_sm
# --- surfaces -----------------------------------------------------------------------------------------------------
SKIN={ # colour, second colour, roughness, metal, panel size (m), wear, soot
 'paint':((.235,.245,.25),(.185,.195,.20),.46,.25,(2.4,1.15),1.,1.),
 'paint2':((.105,.115,.125),(.08,.09,.10),.50,.25,(1.9,.95),1.,1.),
 'light':((.43,.44,.43),(.37,.38,.375),.44,.2,(2.8,1.4),.8,1.),
 'accent':((.33,.045,.02),(.27,.035,.018),.45,.15,(2.,1.),1.2,1.),
 'tile':((.022,.021,.021),(.034,.032,.031),.72,.0,(.42,.42),.25,.5),
 'metal':((.30,.29,.28),(.22,.215,.21),.34,.95,(1.2,.6),.3,1.2),
 'dark':((.035,.037,.04),(.05,.052,.055),.55,.5,(1.1,.55),.6,.8),
 'gun':((.055,.057,.06),(.07,.07,.075),.33,.9,(9,9),.8,.6),
 'burnt':((.10,.075,.06),(.13,.10,.12),.38,.95,(.9,.5),.2,1.6),
 'rubber':((.02,.02,.02),(.025,.025,.025),.8,0.,(9,9),.0,.6)}
def skin(n,flow=(1,0,0)):
    k='skin_'+n
    if n in CLEAN: return bpy.data.materials.get(k) or clean(n)
    if n=='L_tile': n='L_dark'
    if k in bpy.data.materials: return bpy.data.materials[k]
    m,g,out=mat(k); geo=g('ShaderNodeNewGeometry'); oi=g('ShaderNodeObjectInfo'); tc=g('ShaderNodeTexCoord').outputs['Object']
    if n in EMIT:
        col,st,var=EMIT[n]; r=geo.outputs['Random Per Island']; s_=g.m('MULTIPLY',st,g.m('ADD',1-var,g.m('MULTIPLY',var*2,r)))
        if n.startswith('window'): s_=g.m('MULTIPLY',s_,g.m('GREATER_THAN',r,.28 if n=='window' else .1))
        b=g('ShaderNodeBsdfPrincipled',{'Base Color':(.01,.01,.012,1),'Roughness':.12 if n[:3]!='hot' else .55,'Emission Color':(*col,1),'Emission Strength':s_}); g.put(out.inputs[0],b.outputs[0]); return m
    L=3.2 if n[:2]=='L_' else 1.; n=n[2:] if L>1 else n; c0,c1,ro,me,(pw,ph),wear,soot=SKIN[n]; pw,ph=pw*L*.9,ph*L*.8; uv=g('ShaderNodeUVMap',uv_map='m'); isl=geo.outputs['Random Per Island']
    br=g('ShaderNodeTexBrick',{'Vector':uv.outputs[0],'Color1':(0,0,0,1),'Color2':(1,1,1,1),'Mortar':(.5,.5,.5,1),'Scale':1.,'Mortar Size':(.012 if n!='tile' else .016)*(2.2 if L>1 else 1),'Mortar Smooth':.3,'Brick Width':pw,'Row Height':ph},offset=.37 if n!='tile' else .5,offset_frequency=2,squash=1.6 if n!='tile' else 1,squash_frequency=3)
    line=br.outputs['Fac']; cell=g('ShaderNodeSeparateColor',{0:br.outputs['Color']}).outputs[0]
    big=g('ShaderNodeTexNoise',{'Vector':tc,'Scale':.35/L*1.3,'Detail':5,'Roughness':.62}).outputs[0]; fine=g('ShaderNodeTexNoise',{'Vector':tc,'Scale':7./L*1.4,'Detail':6,'Roughness':.7}).outputs[0]
    st=g('ShaderNodeMapping',{'Vector':tc,'Scale':(.16/L,2.6/L*1.5,2.6/L*1.5)}); streak=g('ShaderNodeTexNoise',{'Vector':st.outputs[0],'Scale':1.3,'Detail':5,'Roughness':.66}).outputs[0]
    mixf=lambda a,b,t:g.mix(t,a,b)
    col=mixf((*c0,1),(*c1,1),g.m('ADD',g.m('MULTIPLY',cell,.55),g.m('MULTIPLY',isl,.45)))
    col=mixf(col,(*(x*.72 for x in c0),1),g.m('MULTIPLY',g.smooth(.46,.68,big),.55*soot,clamp=True)) # faded and dirty areas
    sk=g.m('MULTIPLY',g.smooth(.52,.72,streak),.62*soot,clamp=True); col=mixf(col,(.035,.030,.026,1),g.m('MULTIPLY',sk,.75)) # streaks along the flow
    col=mixf(col,(*(x*.25 for x in c0),1),g.m('MULTIPLY',line,.8)) # gaps
    rough=g.m('ADD',ro-.10,g.m('ADD',g.m('MULTIPLY',fine,.16),g.m('ADD',g.m('MULTIPLY',sk,.22),g.m('MULTIPLY',cell,.07))),clamp=True); metal=me
    if wear>0: # bare metal where edges get rubbed
        bv=g('ShaderNodeBevel',{'Radius':.05*L*.8},samples=4); ed=g.m('SUBTRACT',1,g.dot(bv.outputs[0],geo.outputs['Normal'])); ew=g.m('MULTIPLY',g.smooth(.012,.10,ed),g.smooth(.50,.63,g.m('ADD',g.m('MULTIPLY',fine,.75),g.m('MULTIPLY',big,.25))),clamp=True)
        chips=g.smooth(.685,.72,g.m('ADD',g.m('MULTIPLY',fine,.72),g.m('MULTIPLY',big,.30))); w=g.m('MULTIPLY',g.m('MAXIMUM',ew,g.m('MULTIPLY',chips,.6)),min(1,wear)*.85,clamp=True)
        col=mixf(col,(.40,.385,.37,1),w); metal=g.m('ADD',me,g.m('MULTIPLY',w,.9-me)); rough=g.m('ADD',g.m('MULTIPLY',rough,g.m('SUBTRACT',1,w)),g.m('MULTIPLY',w,.36))
    nor={}
    if n in RELIEF: # the relief: steps, hatches, bolts, pipes, and what dirt and wear make of them
        kind,sc,dp=RELIEF[n]; sc*=1.9 if L>1 else 1; wn=g('ShaderNodeTexWhiteNoise',{'W':g.m('MULTIPLY',isl,917.)},noise_dimensions='1D').outputs['Color']
        q=g('ShaderNodeVectorMath',{0:g('ShaderNodeVectorMath',{0:uv.outputs[0],1:(1/(20.48*sc),)*3},operation='MULTIPLY').outputs[0],1:wn},operation='ADD').outputs[0]
        def im(w): p=f'rel_{kind}_{w}.png'; i=bpy.data.images.get(p) or bpy.data.images.load(ROOT+'v2/'+p); i.colorspace_settings.name='Non-Color'; return g('ShaderNodeTexImage',{0:q},image=i,interpolation='Linear').outputs[0]
        H=im('h'); A=g('ShaderNodeSeparateColor',{0:im('m')}); D=g('ShaderNodeSeparateColor',{0:im('d')}); tn,cav,edg=A.outputs; dr,mk,al=D.outputs
        col=mixf(col,(*(min(1,x*1.75) for x in c0),1),g.m('MULTIPLY',g.smooth(.5,.95,tn),.85)); col=mixf(col,(*(x*.42 for x in c0),1),g.m('MULTIPLY',g.smooth(.5,.08,tn),.85)) # every sheet a little different
        col=mixf(col,(*[(.16,.05,.02),(.30,.30,.29)][n in('paint2','dark')],1),g.m('MULTIPLY',al,.55)) # parts painted anew in primer
        col=mixf(col,(.62,.60,.55,1),g.m('MULTIPLY',mk,.8)); w2=g.m('MULTIPLY',edg,g.smooth(.38,.60,big)); col=mixf(col,(.46,.44,.42,1),g.m('MULTIPLY',w2,.8))
        col=mixf(col,(.045,.036,.028,1),g.m('MULTIPLY',dr,.68)); col=mixf(col,(.012,.011,.010,1),g.m('MULTIPLY',cav,.80))
        rough=g.m('ADD',rough,g.m('ADD',g.m('MULTIPLY',dr,.25),g.m('ADD',g.m('MULTIPLY',cav,.2),g.m('MULTIPLY',g.m('SUBTRACT',tn,.5),.22))),clamp=True); metal=g.m('MAXIMUM',metal,g.m('MULTIPLY',w2,.9)) if not isinstance(metal,(int,float)) else g.m('ADD',metal,g.m('MULTIPLY',w2,.9-metal))
        b0=g('ShaderNodeBump',{'Height':H,'Distance':1.*sc*dp,'Strength':1.}); nor={'Normal':b0.outputs[0]}
    h=g.m('ADD',g.m('MULTIPLY',line,-1. if n not in RELIEF else -.6),g.m('ADD',g.m('MULTIPLY',cell,.22 if n=='tile' else .10),g.m('MULTIPLY',fine,.05))); bp=g('ShaderNodeBump',{'Height':h,'Distance':.02*L,'Strength':.7 if n not in RELIEF else .4,**nor})
    b=g('ShaderNodeBsdfPrincipled',{'Base Color':col,'Roughness':rough,'Metallic':metal,'Normal':bp.outputs[0]}); g.put(out.inputs[0],b.outputs[0]); return m
RELIEF={}
CLEAN={ # colour, roughness, metal, relief, size of its tile, wear, soot. A white coat throws off heat and takes up little sunlight
 'white':((.60,.61,.615),.46,.0,'shield',1.,.5,1.),'grey':((.115,.122,.132),.52,.10,'shield',1.,.9,1.),'mid':((.30,.312,.325),.48,.05,'shield',1.,.8,1.),'smooth':((.57,.58,.585),.42,.0,None,1.,.6,.8),'slate':((.15,.155,.165),.46,.15,None,1.,.8,.8),
 'tank':((.78,.77,.755),.40,1.,'ring',1.,.0,.7),'black':((.022,.022,.023),.62,.0,None,1.,.2,.5),'copv':((.042,.036,.032),.30,.1,None,1.,.0,.5),'foil':((.83,.52,.20),.26,1.,None,1.,.0,.4),'yellow':((.62,.33,.02),.45,.0,None,1.,.5,.5),'red_':((.36,.028,.016),.45,.0,None,1.,.4,.5),'plate':((.56,.57,.575),.47,.0,'plate',1.3,.9,1.25),'plate2':((.27,.283,.298),.48,.06,'plate',1.3,1.,1.25),'plate3':((.085,.092,.102),.52,.12,'plate',1.3,1.1,1.2),'frame':((.085,.088,.092),.50,.35,'grid',1.5,.7,1.1),'boat':((.27,.28,.285),.46,.1,'plate',.5,.9,1.2),'boat2':((.10,.108,.118),.48,.15,'plate',.5,.9,1.2),'boatl':((.46,.465,.455),.45,.0,'plate',.5,.8,1.2)}
def clean(n):
    """A surface made in one go: even colour, thin joints, hardly any dirt; soot only as broad, faint shading."""
    m,g,out=mat('skin_'+n); c,ro,me,kind,sc,wear,soot=CLEAN[n]; geo=g('ShaderNodeNewGeometry'); uv=g('ShaderNodeUVMap',uv_map='m').outputs[0]; tc=g('ShaderNodeTexCoord').outputs['Object']; mixf=lambda a,b,t:g.mix(t,a,b); isl=geo.outputs['Random Per Island']
    big=g('ShaderNodeTexNoise',{'Vector':tc,'Scale':.11 if kind!='ring' else .3,'Detail':6,'Roughness':.6}).outputs[0]; fine=g('ShaderNodeTexNoise',{'Vector':tc,'Scale':5.,'Detail':6,'Roughness':.66}).outputs[0]; str_=g('ShaderNodeTexNoise',{'Vector':g('ShaderNodeMapping',{'Vector':tc,'Scale':(.05,1.1,1.1)}).outputs[0],'Detail':5,'Roughness':.62}).outputs[0]
    col=mixf((*c,1),(*[x*y for x,y in zip(c,(.80,.785,.755))],1),g.m('MULTIPLY',g.smooth(.45,.72,big),.55*soot)); col=mixf(col,(*[x*y for x,y in zip(c,(.56,.53,.49))],1),g.m('MULTIPLY',g.smooth(.54,.78,str_),.45*soot)); rough=g.m('ADD',ro-.05,g.m('ADD',g.m('MULTIPLY',fine,.10),g.m('MULTIPLY',g.smooth(.5,.75,str_),.12))); nor={}; metal=me
    if kind:
        q=g('ShaderNodeVectorMath',{0:uv,1:(1/(20.48*sc),)*3},operation='MULTIPLY').outputs[0]
        def im(w): p=f'rel_{kind}_{w}.png'; i=bpy.data.images.get(p) or bpy.data.images.load(ROOT+'v2/'+p); i.colorspace_settings.name='Non-Color'; return g('ShaderNodeTexImage',{0:q},image=i).outputs[0]
        if kind=='plate': wn=g('ShaderNodeTexWhiteNoise',{'W':g.m('MULTIPLY',isl,917.)},noise_dimensions='1D'); q=g('ShaderNodeVectorMath',{0:q,1:g('ShaderNodeVectorMath',{0:wn.outputs['Color'],1:(.2,.2,0)},operation='SNAP').outputs[0]},operation='ADD').outputs[0]; v_=wn.outputs['Value']; col=mixf(col,(*[x*y for x,y in zip(c,(.66,.655,.64))],1),g.m('MULTIPLY',g.smooth(.72,.80,v_),.9)); col=mixf(col,(*[min(.8,x*y) for x,y in zip(c,(1.22,1.2,1.14))],1),g.m('MULTIPLY',g.smooth(.16,.10,v_),.9))
        A=g('ShaderNodeSeparateColor',{0:im('m')}).outputs; D=g('ShaderNodeSeparateColor',{0:im('d')}).outputs
        col=mixf(col,(*[x*.80 for x in c],1),g.m('MULTIPLY',g.smooth(.55,.15,A[0]),.9)); col=mixf(col,(*[min(.8,x*1.14) for x in c],1),g.m('MULTIPLY',g.smooth(.5,.9,A[0]),.8)); rough=g.m('ADD',rough,g.m('MULTIPLY',g.m('SUBTRACT',A[0],.5),.16 if kind=='shield' else .14),clamp=True)
        col=mixf(col,(.03,.03,.032,1) if sum(c)>.9 else (.6,.6,.57,1),g.m('MULTIPLY',D[1],.8)); col=mixf(col,(.10,.085,.07,1),g.m('MULTIPLY',D[0],.50*soot)); col=mixf(col,(.03,.029,.028,1),g.m('MULTIPLY',A[1],.72)); nor={'Normal':g('ShaderNodeBump',{'Height':im('h'),'Distance':.125*sc*(1.6 if kind=='ring' else 1.),'Strength':1.}).outputs[0]}
    if n=='foil': q_=g('ShaderNodeTexVoronoi',{'Vector':tc,'Scale':3.2},feature='F1').outputs['Color']; nor={'Normal':g('ShaderNodeBump',{'Height':g('ShaderNodeTexNoise',{'Vector':tc,'Scale':4.5,'Detail':3,'Distortion':1.6}).outputs[0],'Distance':.16,'Strength':1.}).outputs[0]}
    if wear:
        bv=g('ShaderNodeBevel',{'Radius':.05},samples=4); w=g.m('MULTIPLY',g.smooth(.015,.10,g.m('SUBTRACT',1,g.dot(bv.outputs[0],geo.outputs['Normal']))),g.m('MULTIPLY',g.smooth(.52,.64,fine),wear*.7)); col=mixf(col,(.36,.35,.335,1),w)
    col=g.mix(1,col,g('ShaderNodeObjectInfo').outputs['Color'],'MULTIPLY') # paint of the side it belongs to
    b=g('ShaderNodeBsdfPrincipled',{'Base Color':col,'Roughness':rough,'Metallic':metal,**nor}); g.put(out.inputs[0],b.outputs[0]); return m
EMIT={'window':((1,.80,.52),7.,.45),'windowcold':((.62,.80,1),6.,.4),'lamp':((1,.92,.80),30.,.1),'red':((1,.06,.03),60.,0),'green':((.1,1,.35),40.,0),'strip':((.75,1,.55),3.2,0),'cabin':((1,.62,.30),1.6,.5),'glow':((1,.22,.06),5.,.3),'heat':((1,.16,.03),1.7,.35)}
def hotplate():
    """Radiator: black plate, tubes side by side; glows at the root and is dark at the rim."""
    if 'hotplate' in bpy.data.materials: return bpy.data.materials['hotplate']
    m,g,out=mat('hotplate'); tc=g('ShaderNodeTexCoord').outputs['Object']; x,y,z=g('ShaderNodeSeparateXYZ',{0:tc}).outputs; n=g('ShaderNodeTexNoise',{'Vector':g('ShaderNodeMapping',{'Vector':tc,'Scale':(.55,1,.05)}).outputs[0],'Detail':4}).outputs[0]; T=g.m('ADD',g.m('DIVIDE',g.m('SUBTRACT',z,3.),38.),g.m('MULTIPLY',g.m('SUBTRACT',n,.5),.30),clamp=True); tube=g.m('ABSOLUTE',g.m('SINE',g.m('MULTIPLY',g.m('MULTIPLY_ADD',z,.34,x),11.))); k=g.m('MULTIPLY',g.m('POWER',g.m('SUBTRACT',1,T),3.2),g.m('MULTIPLY_ADD',g.m('POWER',tube,2.),.72,.28))
    b=g('ShaderNodeBsdfPrincipled',{'Base Color':(.035,.034,.034,1),'Roughness':.55,'Emission Color':g.mix(g.m('POWER',g.m('SUBTRACT',1,T),2.),(1,.045,.004,1),(1,.26,.06,1)),'Emission Strength':g.m('MULTIPLY',k,3.4),'Normal':g('ShaderNodeBump',{'Height':tube,'Distance':.05,'Strength':.8}).outputs[0]}); g.put(out.inputs[0],b.outputs[0]); return m
def glass(tint=(.02,.026,.03)):
    if 'glass' in bpy.data.materials: return bpy.data.materials['glass']
    m,g,out=mat('glass'); b=g('ShaderNodeBsdfPrincipled',{'Base Color':(*tint,1),'Roughness':.06,'Metallic':.0,'IOR':1.6,'Coat Weight':1.,'Coat Roughness':.03,'Emission Color':(1,.56,.26,1),'Emission Strength':g.m('MULTIPLY',.10,g.smooth(.42,.85,g('ShaderNodeTexNoise',{'Vector':g('ShaderNodeTexCoord').outputs['Object'],'Scale':2.2,'Detail':2}).outputs[0]))}); g.put(out.inputs[0],b.outputs[0]); return m
def decal(text,w,h,fill=(215,215,205),size=None,draw=None,wear=.45):
    """Painted mark with worn edges: picture on a thin quad."""
    k='dec_'+text+str(w)
    if k not in bpy.data.images:
        W,H=int(1024*max(1,w/h)) if w<h*8 else 4096,1024; W=min(W,4096); L=Image.new('L',(W,H),0); d=ImageDraw.Draw(L)
        if draw: draw(d,W,H)
        else: f=ImageFont.truetype(ASS+'b612b.ttf',size or int(H*.9)); b_=d.textbbox((0,0),text,font=f); k_=min(1,W*.97/(b_[2]-b_[0])); f=f if k_==1 else ImageFont.truetype(ASS+'b612b.ttf',int((size or H*.9)*k_)); d.text((W/2,H/2),text,font=f,fill=255,anchor='mm')
        a=np.asarray(L,np.float32)[::-1]/255; im=bpy.data.images.new(k,W,H,alpha=False,float_buffer=False); im.colorspace_settings.name='Non-Color'; px=np.ones((H,W,4),np.float32); px[...,:3]=a[...,None]; im.pixels.foreach_set(px.ravel()); im.pack()
    m,g,out=mat('m'+k); uv=g('ShaderNodeUVMap',uv_map='m'); t=g('ShaderNodeTexImage',{0:uv.outputs[0]},image=bpy.data.images[k],extension='CLIP'); tc=g('ShaderNodeTexCoord').outputs['Object']; no=g('ShaderNodeTexNoise',{'Vector':tc,'Scale':6.,'Detail':7,'Roughness':.72}).outputs[0]
    a=g.m('MULTIPLY',t.outputs[0],g.m('SUBTRACT',1,g.m('MULTIPLY',g.smooth(.50,.60,no),wear*1.6),clamp=True)); b=g('ShaderNodeBsdfPrincipled',{'Base Color':(*[(x/255)**2.2*.8 for x in fill],1),'Roughness':.55,'Alpha':a}); g.put(out.inputs[0],b.outputs[0]); return m
def soot():
    m,g,out=mat('msoot'); uv=g('ShaderNodeUVMap',uv_map='m').outputs[0]; x,y,_=g('ShaderNodeSeparateXYZ',{0:uv}).outputs; r=g.m('SQRT',g.m('ADD',g.m('POWER',g.m('MULTIPLY_ADD',x,2,-1),2),g.m('POWER',g.m('MULTIPLY_ADD',y,2,-1),2))); tc=g('ShaderNodeTexCoord').outputs['Object']; n=g('ShaderNodeTexNoise',{'Vector':tc,'Scale':.9,'Detail':7,'Roughness':.66}).outputs[0]; a=g.m('MULTIPLY',g.smooth(1.,.15,g.m('ADD',r,g.m('MULTIPLY',g.m('SUBTRACT',n,.5),.9))),.62)
    g.put(out.inputs[0],g('ShaderNodeBsdfPrincipled',{'Base Color':(.028,.025,.022,1),'Roughness':.85,'Alpha':a}).outputs[0]); return m
# --- shapes -------------------------------------------------------------------------------------------------------
class Build:
    """Pieces with shared corners; done() rounds their edges."""
    def __init__(s): s.v=[];s.f=[];s.m=[];s.uv=[];s.names=[];s.sm=[];s.mats={}; s.T=Matrix(); s.both=False
    def mi(s,n):
        if n not in s.names: s.names.append(n)
        return s.names.index(n)
    def _put(s,P,F,mt,uvs=None,smooth=False,mir=False):
        k=len(s.v); P=[s.T@V(p) for p in P]; P=[V((p.x,-p.y,p.z)) for p in P] if mir else P; s.v+=[tuple(p) for p in P]; mts=mt if isinstance(mt,(list,tuple)) else [mt]*len(F)
        for j,f in enumerate(F):
            f_=tuple(f[::-1]) if mir else tuple(f); s.f.append(tuple(k+i for i in f_)); s.m.append(s.mi(mts[j])); s.sm.append(smooth); q=[P[i] for i in f_]; n=V((0,0,0))
            for a,b in zip(q,q[1:]+q[:1]): n+=a.cross(b)
            i=max(range(3),key=lambda c:abs(n[c])); u,w=((1,2),(0,2),(0,1))[i]
            if uvs: z=uvs[j][::-1] if mir else uvs[j]; s.uv+=z
            else: f_=-1 if (i==1 and n.y>0) or (i==0 and n.x<0) or (i==2 and n.z<0) else 1; s.uv+=[(f_*p[u]+31.7,p[w]+17.3) for p in q]
    def put(s,P,F,mt,uvs=None,smooth=False):
        s._put(P,F,mt,uvs,smooth)
        if s.both: s._put(P,F,mt,uvs,smooth,True)
    def hull(s,pts,mt,pick=None):
        """Convex hull of points: a faceted block. pick(normal) may name another surface."""
        bm=bmesh.new(); [bm.verts.new(p) for p in pts]; bm.verts.ensure_lookup_table(); r=bmesh.ops.convex_hull(bm,input=bm.verts); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS'); bmesh.ops.dissolve_limit(bm,angle_limit=.03,verts=bm.verts,edges=bm.edges); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
        bm.verts.index_update(); P=[tuple(v.co) for v in bm.verts]; F=[tuple(v.index for v in f.verts) for f in bm.faces]; M=[(pick(f.normal,f.calc_center_median()) or mt) if pick else mt for f in bm.faces]; bm.free(); s.put(P,F,M)
    def loft(s,secs,mt,pick=None,drop=None):
        """Skin over rings of equal count; ends closed."""
        n=len(secs[0]); P=[p for r in secs for p in r]; F=[];c=V((0,0,0))
        for p in P: c+=V(p)/len(P)
        for a in range(len(secs)-1): F+=[(a*n+i,a*n+(i+1)%n,(a+1)*n+(i+1)%n,(a+1)*n+i) for i in range(n)]
        F+=[tuple(range(n))[::-1],tuple((len(secs)-1)*n+i for i in range(n))]
        def nor(f): q=[V(P[i]) for i in f]; t=V((0,0,0)); [t.__iadd__(a.cross(b)) for a,b in zip(q,q[1:]+q[:1])]; return t.normalized(),sum(q,V((0,0,0)))/len(q)
        nn,cc=nor(F[0]); axis=sum((V(p) for p in secs[0]),V((0,0,0)))/n
        if nn.dot(cc-sum((V(p) for p in secs[0]+secs[1]),V((0,0,0)))/(2*n))<0: F=[f[::-1] for f in F]
        if drop: F=[f for f in F if not drop(*nor(f))]
        M=[(pick(*nor(f)) or mt) if pick else mt for f in F]; s.put(P,F,M)
    def box(s,c,d,mt,turn=None,taper=1.,cut=0.):
        q=turn or Quaternion(); h=V(d)/2; c=V(c)
        if cut: # corners cut in the x-y outline
            k=min(cut,h.x*.9,h.y*.9); O=[(h.x-k,-h.y),(h.x,-h.y+k),(h.x,h.y-k),(h.x-k,h.y),(-h.x+k,h.y),(-h.x,h.y-k),(-h.x,-h.y+k),(-h.x+k,-h.y)]; n=8; P=[tuple(c+q@V((x*(taper if z>0 else 1),y*(taper if z>0 else 1),z*h.z))) for z in(-1,1) for x,y in O]
            s.put(P,[tuple(range(n))[::-1],tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],mt); return
        P=[tuple(c+q@V((x*h.x*(taper if z>0 else 1),y*h.y*(taper if z>0 else 1),z*h.z))) for z in(-1,1) for y in(-1,1) for x in(-1,1)]; s.put(P,((0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)),mt)
    def tube(s,a,b,r0,r1,mt,n=20,caps=True,smooth=True,inner=None):
        a,b=V(a),V(b); q=(b-a).to_track_quat('Z','Y'); P=[tuple(c+q@V((r*math.cos(2*math.pi*(i+.5)/n),r*math.sin(2*math.pi*(i+.5)/n),0))) for c,r in((a,r0),(b,r1)) for i in range(n)]; F=[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]; s.put(P,F,mt,None,smooth)
        if caps: s.put(P,[tuple(range(n))[::-1],tuple(range(n,2*n))],mt)
    def lathe(s,a,axis,prof,mt,n=40,smooth=True):
        """Turned body: profile of (distance along the axis, radius)."""
        a=V(a); q=V(axis).to_track_quat('Z','Y'); P=[tuple(a+q@V((r*math.cos(2*math.pi*(i+.5)/n),r*math.sin(2*math.pi*(i+.5)/n),t))) for t,r in prof for i in range(n)]; s.put(P,[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(len(prof)-1) for i in range(n)],mt,None,smooth)
    def quad(s,c,u,w,mt): # picture side: u to the right, w up
        c,u,w=V(c),V(u)/2,V(w)/2; k=len(s.v); P=[c-u-w,c+u-w,c+u+w,c-u+w]; s._put([tuple(p) for p in P],[(0,1,2,3)],mt,[[(0,0),(1,0),(1,1),(0,1)]])
    def done(s,name,bevel=.025,seg=2,angle=.45):
        me=bpy.data.meshes.new(name); me.from_pydata(s.v,[],s.f); uv=me.uv_layers.new(name='m'); uv.data.foreach_set('uv',np.array(s.uv,np.float32).ravel())
        for n in s.names: me.materials.append(s.mats.get(n) or (glass() if n=='glass' else skin(n)))
        me.polygons.foreach_set('material_index',s.m); me.polygons.foreach_set('use_smooth',s.sm); me.update(); o=link(bpy.data.objects.new(name,me))
        if bevel: b=o.modifiers.new('b','BEVEL'); b.width=bevel; b.segments=seg; b.limit_method='ANGLE'; b.angle_limit=angle; b.use_clamp_overlap=True; b.harden_normals=False
        return o
def spot(at,to,e,col=(1,.86,.68),size=60,blur=.3,soft=.2):
    l=bpy.data.lights.new('s','SPOT'); l.energy=e; l.color=col; l.spot_size=math.radians(size); l.spot_blend=blur; l.shadow_soft_size=soft; o=link(bpy.data.objects.new('s',l)); o.rotation_mode='QUATERNION'; o.location=at; o.rotation_quaternion=(V(at)-V(to)).to_track_quat('Z','Y'); return o
def on(c,n,up=(0,0,1)):
    """Turn that lays a part's z along the normal n and its x as close to `up` as can be."""
    z=V(n).normalized(); x=V(up)-z*V(up).dot(z); x=x.normalized() if x.length>1e-5 else z.orthogonal().normalized(); y=z.cross(x); return Matrix((x,y,z)).transposed().to_quaternion()
