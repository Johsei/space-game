"""One large still of Saturn with its rings, with transparency, for the way out."""
from shots2 import *
s=reset(3200,1800,24); s.render.film_transparent=True; R=100.; sd=V((.82,-.34,.30)).normalized(); tilt=Quaternion((0,1,0),math.radians(-17))@Quaternion((1,0,0),math.radians(17)); planet('saturn','saturn.jpg',R,(0,0,0),tilt,sharpen=lambda g,t:g.mix(1,t,(1.15,1.0,.82,1),'MULTIPLY')); rings(R,(0,0,0),tilt); sun(sd,6,color=(1,.95,.88)); st=Stage(); c=cam(50); d=V((-.17,-1,-.07)).normalized(); st.move(c,lambda f:(d*900,look(d*900,(0,0,0)))); st.go(0)
s.render.image_settings.color_mode='RGBA'; still(ROOT+'assets/saturn.exr')
i=bpy.data.images.load(ROOT+'assets/saturn.exr'); i.colorspace_settings.name='Non-Color'; w,h=i.size; a=np.empty(w*h*4,np.float32); i.pixels.foreach_get(a); a=a.reshape(h,w,4)[::-1]; np.save(ROOT+'assets/saturn.npy',a); print('OK',a[...,3].mean(),a[...,3].max())
