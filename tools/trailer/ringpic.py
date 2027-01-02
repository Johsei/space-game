"""The ring of the title: the air of a planet with the Sun right behind it."""
from shots import *
s=reset(1920,804,40); R=63710; sd=V((0,1,0)); D=38/36*1920*R/300; sun(sd,4); stars(.55,.03,res=8192); o=sphere('dark',R,(0,D,0),512); m,g,out=mat('dark'); g.put(out.inputs[0],g('ShaderNodeEmission',{'Color':(0,0,0,1)})); o.data.materials.append(m); atmosphere(R,(0,D,0),sd,color=(.5,.65,1),dusk=(1.,.5,.22),power=1.5,H=.0062,top=.03,ring=(1,.80,.60,1)); st=Stage(); c=cam(38); st.move(c,lambda f:(V((0,0,0)),look(V((0,0,0)),(0,D,0)))); st.go(0); still(ROOT+'assets/ring.exr')
import post; a=post.read(ROOT+'assets/ring.exr'); np.save(ROOT+'assets/ring.npy',a); print('OK',a.max(),a[402].max(1).argmax(),a[300:500,900:1020].max())
