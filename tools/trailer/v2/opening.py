"""First shot: the station over Italy by night, flying east into the sunrise. City lights from VIIRS, 500 m a pixel."""
import sys,os; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))); import shots; from shots import *; import lib
def earth_night(r,at,sd,turn,light=1.,air=1.,moon=.05):
    o=sphere('earth',r,at,2048); o.rotation_quaternion=turn; m,g,out=mat('earth'); tc=g('ShaderNodeTexCoord'); uv=tc.outputs['UV']; ob=tc.outputs['Object']; geo=g('ShaderNodeNewGeometry'); s=g.dot(geo.outputs['Normal'],tuple(Vector(sd).normalized()))
    def T(f,vec=uv,data=True,**k): return g('ShaderNodeTexImage',{'Vector':vec},image=img(f,data),**k).outputs[0]
    day=T(A+'earth16.png',data=False); cl=T(A+'clouds16.png',interpolation='Cubic'); off=g('ShaderNodeMapping',{'Vector':uv,'Location':(.0004,.0004,0)}); sh=T(A+'clouds16.png',off.outputs[0])
    # finer wisps than the map has
    nz=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':.011,'Detail':7,'Roughness':.62}).outputs[0]; cl=g.m('MAXIMUM',g.m('ADD',cl,g.m('MULTIPLY',g.m('MULTIPLY',g.m('SUBTRACT',nz,.5),1.5),g.m('MINIMUM',1,g.m('MULTIPLY',cl,3)))),0)
    cloud=g.ramp(cl,[(.10,(0,0,0)),(.8,(1,1,1))]); surf=g('ShaderNodeSeparateColor',{0:T(P+'textures/earth-surface-4k.jpg')}); shade=g.ramp(sh,[(.1,(1,1,1)),(.8,(.35,.38,.45))])
    land=g('ShaderNodeBsdfPrincipled',{'Base Color':g.mix(1,day,shade,'MULTIPLY'),'Roughness':g.m('MULTIPLY_ADD',surf.outputs[1],.65,.3),'Specular IOR Level':.5})
    top=g('ShaderNodeBsdfDiffuse',{'Color':(.92,.94,.97,1),'Normal':g('ShaderNodeBump',{'Strength':.7,'Distance':r*.0011,'Height':cl}).outputs[0]}); mx=g('ShaderNodeMixShader',{0:cloud,1:land.outputs[0],2:top.outputs[0]})
    wn=g('ShaderNodeMapping',{'Vector':uv,'Location':(-2.75,-3.285714,0),'Scale':(6,5.142857,1)}).outputs[0]
    L=g.m('POWER',T(A+'night_eu.png',wn,extension='CLIP',interpolation='Cubic'),2.); G=g.m('POWER',T(A+'night_eu_glow.png',wn,extension='CLIP',interpolation='Cubic'),2.)
    # blocks and streets below the size of a pixel of the map: points of light, mean kept at one
    vo=g('ShaderNodeTexVoronoi',{'Vector':ob,'Scale':.55}); d=g.m('MAXIMUM',g.m('SUBTRACT',1,g.m('MULTIPLY',vo.outputs['Distance'],1.5)),0); dots=g.m('MULTIPLY_ADD',g.m('POWER',d,3),3.4,.25)
    tint=g('ShaderNodeTexNoise',{'Vector':ob,'Scale':.05,'Detail':3}).outputs[0]; one=g('ShaderNodeSeparateColor',{0:vo.outputs['Color']}).outputs[0]
    col=g.ramp(g.m('ADD',g.m('MULTIPLY',tint,.8),g.m('MULTIPLY',one,.3)),[(.36,(1,.44,.13)),(.55,(1,.60,.28)),(.76,(.92,.90,.86))])
    dark=g.ramp(g.m('MULTIPLY_ADD',s,.5,.5),[(.455,(1,1,1)),(.497,(0,0,0))]); clear=g.m('SUBTRACT',1,g.m('MULTIPLY',cloud,.93))
    e=g('ShaderNodeEmission',{'Color':col,'Strength':g.m('MULTIPLY',g.m('MULTIPLY',g.m('MULTIPLY',L,dots),clear),g.m('MULTIPLY',dark,26*light))})
    e2=g('ShaderNodeEmission',{'Color':(1,.58,.27,1),'Strength':g.m('MULTIPLY',g.m('MULTIPLY',G,g.m('MULTIPLY_ADD',cloud,1.6,.5)),g.m('MULTIPLY',dark,1.1*light))})
    g.put(out.inputs[0],g('ShaderNodeAddShader',{0:g('ShaderNodeAddShader',{0:mx.outputs[0],1:e.outputs[0]}).outputs[0],1:e2.outputs[0]})); o.data.materials.append(m)
    l=bpy.data.lights.new('moon','SUN'); l.energy=moon*6; l.color=(.62,.75,1); l.angle=.01; lo=bpy.data.objects.new('moon',l); bpy.context.scene.collection.objects.link(lo); lo.rotation_mode='QUATERNION'; lo.rotation_quaternion=V((-.35,.9,-.45)).to_track_quat('Z','Y')
    return o,atmosphere(r,at,sd,power=air)
def opening(st,pv,tilt=-137,lon=77):
    R=63710; h=3000; earth_night(R,(0,0,0),(1,0,0),Quaternion((1,0,0),math.radians(tilt))@Quaternion((0,0,1),math.radians(lon)),light=float(os.environ.get('LIGHT','1')),air=.8); sun((1,0,0),6); sunball((1,0,0)); stars(.7,.02,res=pv)
    s=Ship('kestrel',(.8,.8,.8)); dip=math.acos(R/(R+h))
    def frame(f): a=math.pi/2+dip+math.radians(2.3-4.4*f/110); u=V((math.cos(a),math.sin(a),0)); return u,V((math.sin(a),-math.cos(a),0)),V((0,0,1))
    def loc(f,x,y,z): u,fw,sd=frame(f); return u*(R+h)+fw*x+sd*y+u*z
    st.move(s.o,lambda f:(loc(f,300,-52+f*.22,-98),turn(frame(f)[1]*.55+V((0,0,1))*.85,frame(f)[0]))); c=cam(30)
    st.move(c,lambda f:(loc(f,0,0,0),look(loc(f,0,0,0),loc(f,1000,0,-330),frame(f)[0]))); return 110
if __name__=='__main__':
    from shots2 import main; main(globals())
