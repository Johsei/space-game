import sys; from gunboat import *
def studio(w,h,spp,key=(.5,.62,.55),fill=(.05,.075,.11),power=5.5):
    s=reset(w,h,spp); t=s.world.node_tree; t.nodes.clear(); g=N(t); d=g('ShaderNodeTexCoord').outputs['Generated']; z=g('ShaderNodeSeparateXYZ',{0:d}).outputs[2]; bg=g('ShaderNodeBackground',{'Color':g.ramp(z,[(0,(.012,.017,.026)),(.5,(.010,.013,.020)),(1,(.02,.026,.036))]),'Strength':1.}); g.put(g('ShaderNodeOutputWorld').inputs[0],bg.outputs[0]); sun(key,power,angle=.01)
    def area(at,to,size,e,col): l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=size; l.color=col; o=link(bpy.data.objects.new('a',l)); o.rotation_mode='QUATERNION'; o.location=at; o.rotation_quaternion=(V(at)-V(to)).to_track_quat('Z','Y')
    area((-30,-34,14),(0,0,0),22,16000,(.45,.62,1)); area((8,30,-26),(0,0,0),26,7000,(1,.62,.42)); return s
if __name__=='__main__':
    name=sys.argv[1]; w=int(sys.argv[2]); spp=int(sys.argv[3]); studio(w,round(w*.5/2)*2,spp); O=gunboat()
    at,to,lens={'front':((27,20,8),(1.5,.3,.3),42),'rear':((-30,17,9),(-2,0,.6),40),'low':((21,15,-6),(1,1,.4),38),'nose':((20,7.5,3.2),(7.5,.6,.6),40)}[name]; camera(at,to,lens); still(ROOT+f'v2/gb_{name}.exr'); import post; Image.fromarray(post.finish(post.read(ROOT+f'v2/gb_{name}.exr'),1.2)).save(f'gb_{name}.png')
