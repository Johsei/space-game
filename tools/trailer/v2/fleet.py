"""Puts the new great ship into the fleets, and the gunboat beside it; both as one light mesh."""
from arms import *; import kit, warship
def joined(O,keys=None):
    dg=bpy.context.evaluated_depsgraph_get(); bpy.context.view_layer.update(); V_,F_,M_,U_,mats=[],[],[],[],[]; C_=[]
    for k,o in O.items():
        if not hasattr(o,'type') or o.type!='MESH' or (keys and not keys(k)): continue
        me=o.data; n=sum(map(len,V_)); mw=np.array(o.matrix_world); co=np.zeros(len(me.vertices)*3); me.vertices.foreach_get('co',co); C_.append(co.reshape(-1,3).copy()); co=co.reshape(-1,3)@mw[:3,:3].T+mw[:3,3]; V_.append(co); mi=[]
        for m in me.materials:
            if m not in mats: mats.append(m)
            mi.append(mats.index(m))
        F_+=[tuple(n+i for i in p.vertices) for p in me.polygons]; M_+=[mi[p.material_index] for p in me.polygons]; u=np.zeros(len(me.loops)*2); me.uv_layers['m'].data.foreach_get('uv',u); U_.append(u)
    return np.concatenate(V_),F_,M_,np.concatenate(U_),mats,np.concatenate(C_)
def asship(O,name):
    """x forward, z up -> the axes of the other ships: z forward, -x up."""
    P,F,M,U,mats,C=joined(O); P=np.stack([-P[:,2],P[:,1],P[:,0]],1); mats=[hot_far() if m.name.startswith('hotplate') else m for m in mats]; me=bpy.data.meshes.new(name); me.from_pydata(P.tolist(),[],F); me.uv_layers.new(name='m').data.foreach_set('uv',U.astype(np.float32)); [me.materials.append(m) for m in mats]; me.polygons.foreach_set('material_index',M); me.attributes.new('lc','FLOAT_VECTOR','POINT').data.foreach_set('vector',C.astype(np.float32).ravel()); me.update(); return me
def hot_far():
    """The radiators again, but measured along the plate itself, since here all parts are one."""
    m=steel.hotplate().copy(); m.name='hotfar'; t=m.node_tree; a=t.nodes.new('ShaderNodeAttribute'); a.attribute_name='lc'
    for l in list(t.links):
        if l.from_node.type=='TEX_COORD': s=l.to_socket; t.links.remove(l); t.links.new(a.outputs[1],s)
    return m
def drop(O):
    for o in list(O.values()):
        if hasattr(o,'type'): bpy.data.objects.remove(o)
def install():
    """Every 'dread' from now on is the new great ship; 'shrike' the gunboat."""
    before=set(bpy.data.objects); O=warship.warship(aim=(-28,24,150,-35)); big=asship(O,'dread'); [bpy.data.objects.remove(o) for o in set(bpy.data.objects)-before]; ORIG=kit.dreadnought; kit.MESH['dread']=big
    eng=[(0,0,4.9),(6.,-7.,3.5),(6.,7.,3.5),(-6.,-7.,3.5),(-6.,7.,3.5)]; kit.ENGINES['dread']=[(-z,y,-95.5-r*2.8) for z,y,r in eng]; kit.dreadnought=lambda:big; kit.SIZE['dread']=1.35
    import gunboat; before=set(bpy.data.objects); G=gunboat.gunboat(turret=(0,4)); G={k:o for k,o in G.items() if hasattr(o,'type')}; gb=asship(G,'shrike'); [bpy.data.objects.remove(o) for o in set(bpy.data.objects)-before]; kit.MESH['shrike']=gb; kit.ENGINES['shrike']=[(-.62,0,-16.6),(-.2,2.35,-15.5),(-.2,-2.35,-15.5)]; kit.SIZE['shrike']=.4; return big,gb
