"""blender -b -t 4 -P scripts/blender/build.py. Metres, +Y forward, Z up."""
import bpy, math, random
from pathlib import Path
from mathutils import Vector
from math import pi,sin,cos
out=Path(__file__).resolve().parents[2]/'public/models'
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
palette=dict(Skin='9a7156',Teal='293c47',Navy='202639',Seat='344551',Rust='8e3a30',Ash='656568',Pearl='b3aca8',GT='065347',Led='fff4c7',Paint='ff3205',Stripe='ffd512',Helmet='ffbb22',Visor='146488',Carbon='191a20',Rubber='202024',Band='ffdd11',Rim='666872',Disc='423f40',Light='ff0610',Steel='999fa5',White='e6e6de',Glass='284457',Red='de2131',Blue='3269bf',Gold='f89a36')
materials={}
for k,c in palette.items():
    m=bpy.data.materials.new(k)

    bs=m.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value=[(v/255)**2.2 for v in bytes.fromhex(c)]+[1]
    bs.inputs['Metallic'].default_value=.75 if k in ['Rim','Steel','Visor','Disc'] else .3 if k in ['Paint','Glass','Carbon'] else 0
    bs.inputs['Roughness'].default_value=.78 if k in ['Rubber','White','Red','Blue'] else .24
    if k in ['Paint','GT','Helmet']:
        bs.inputs['Coat Weight'].default_value=.88
        bs.inputs['Coat Roughness'].default_value=.13
        bs.inputs['Metallic'].default_value=.58
        bs.inputs['Roughness'].default_value=.19
    if k in ['Carbon','Rubber','Seat','Navy','Skin','Teal','Pearl','Ash','Rust']:
        bs.inputs['Roughness'].default_value=.66
    if k=='Led':
        bs.inputs['Emission Color'].default_value=(1,.9,.74,1)
        bs.inputs['Emission Strength'].default_value=2.2
    materials[k]=m
parts={}
rig='Body'
def mesh(mat,v,f,smooth=False):
    vs,fs=parts.setdefault((rig,mat,smooth),([],[]))
    n=len(vs)
    vs.extend(v)
    fs.extend([tuple(i+n for i in face) for face in f])
def loft(mat,rings,smooth=True):
    n=len(rings[0])
    v=sum(rings,[])
    f=[(i+j,i+(j+1)%n,i+(j+1)%n+n,i+j+n) for i in range(0,len(v)-n,n) for j in range(n)]
    mesh(mat,v,f if rig=="Wheel" and n==48 and mat in ("Band","Rim","Rubber") else f+[tuple(reversed(range(n))),tuple(range(len(v)-n,len(v)))],smooth)
def box(mat,x,y,z,w,d,h,tilt=0):
    loft(mat,[[(x+a*w/2,y+b*d/2,z+t*h/2+tilt*b*d/2) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]] for t in [-1,1]],False)
def tube(mat,a,b,r,n=10):
    a,b=Vector(a),Vector(b)
    u=(b-a).orthogonal().normalized()*r
    v=(b-a).normalized().cross(u)
    loft(mat,[[tuple(p+u*cos(i*2*pi/n)+v*sin(i*2*pi/n)) for i in range(n)] for p in [a,b]])
def shell(mat,rows,p=.68):
    def q(v):return math.copysign(abs(v)**p,v)
    loft(mat,[[(x+w*q(cos(i*pi/12)),y,z-h*q(sin(i*pi/12))) for i in range(24)] for y,x,z,w,h in rows])
def export(name):
    for (group,mat,smooth),(v,f) in parts.items():
        data=bpy.data.meshes.new(mat)
        data.from_pydata(v,[],f)
        data.materials.append(materials[mat])
        for face in data.polygons:face.use_smooth=smooth
        obj=bpy.data.objects.new(group+'_'+mat+str(int(smooth)),data)
        bpy.context.collection.objects.link(obj)
    bpy.ops.export_scene.gltf(filepath=str(out/(name+'.glb')),export_format='GLB',export_yup=True)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    parts.clear()
# Monocoque, nose, cockpit surround, engine spine
shell('Paint',[(y,0,z,w,h) for y,z,w,h in [(-2.03,.27,.16,.13),(-1,.34,.44,.29),(-.45,.36,.41,.32),(.32,.37,.365,.30),(.65,.39,.31,.26),(1.3,.39,.235,.19),(1.95,.32,.16,.12),(2.52,.19,.107,.082),(2.66,.16,.065,.045)]])
shell('Carbon',[(-.52,0,.655,.22,.04),(-.23,0,.67,.31,.06),(.27,0,.655,.28,.045),(.49,0,.63,.12,.03)])
shell('Paint',[(-2.09,0,.39,.07,.07),(-1.78,0,.48,.13,.17),(-1.1,0,.61,.21,.31),(-.6,0,.72,.24,.38),(-.42,0,.81,.215,.30),(-.36,0,.955,.185,.15)])
shell('Carbon',[(-.36,0,.976,.15,.093),(-.345,0,.976,.145,.09)])
box('Stripe',0,-.52,1.13,.36,.074,.054)
box('Paint',0,-1.295,.803,.021,1.24,.151,.318)
for m,z,w,h in [('Helmet',.81,.156,.163),('Visor',.847,.16,.064),('Stripe',.775,.159,.013)]:
    shell(m,[(i*.174+(.012 if m=='Visor' else 0),0,z,w*max(.03,1-i*i)**.5,h*max(.03,1-i*i)**.5) for i in [j/10 for j in range(-10,11)]],1)
tube('Carbon',(0,.5,.63),(0,.355,.935),.029)
for s in [-1,1]:
    path=[(0,.355,.935),(.16,.3,.933),(.273,.165,.913),(.315,-.1,.881),(.3,-.29,.82),(.25,-.41,.66)]
    for a,b in zip(path,path[1:]):tube('Carbon',(a[0]*s,*a[1:]),(b[0]*s,*b[1:]),.031)
    tube('Carbon',(s*.29,.44,.52),(s*.68,.37,.692),.016)
    box('Paint',s*.69,.375,.69,.22,.07,.066)
    box('Visor',s*.69,.335,.69,.194,.011,.051)
    # high inlet and downwash ramp
    rows=[(-1.78,.23,.235,.105,.092),(-1.2,.35,.242,.211,.154),(-.85,.479,.296,.313,.19),(-.38,.539,.396,.34,.223),(.035,.566,.489,.319,.168),(.24,.571,.536,.293,.12),(.28,.56,.545,.256,.095)]
    shell('Paint',[(y,x*s,z,w,h) for y,x,z,w,h in rows])
    shell('Stripe',[(y,x*s,z+h*.43,w*1.015,.026) for y,x,z,w,h in rows])
    shell('Carbon',[(.279,.57*s,.547,.245,.076),(.29,.57*s,.547,.244,.076)])
    box('Carbon',s*.46,-.31,.083,.902,2.445,.065)
    for j in range(3):
        box('Carbon',s*(.84+j*.041),-.36,.117+j*.022,.026,1.73,.04)
        box('Carbon',s*(.32+j*.205),.68,.167,.026,.49,.192,.24)
    for j in range(5):box('Carbon',s*(.075+j*.146),-1.917,.123,.018,.817,.155,-.197)
    for y in [1.647,-1.93]:
        for h in [.197,.46]:
            for dy in [-.38,.38]:tube('Carbon',(s*.18,y+dy,h+.065),(s*.81,y,h),.023)
        tube('Rim',(s*.213,y+.1,.534),(s*.8,y,.152),.016)
    for layer in range(2):
        loft('Carbon' if not layer else 'Paint',[
            [(s*x,y,z) for y,z in [(2.04,.059),(2.61,.054),(2.677,.128),(2.48,.174),(2.18,.332),(2.08,.311)]]
            for x in [.963+layer*.018,.979+layer*.018]],False)
    for x in [.34,.76]:
        tube('Carbon',(x*s,2.53,.097),(x*s,2.24,.269),.009,6)
    box('Paint',s*.6,-2.24,.708,.031,.477,.539,-.31)
    tube('Carbon',(s*.146,-2.126,.277),(s*.146,-2.32,.913),.033)
# Four swept, cambered foils with an arched centre section.
for j in range(4):
    rings=[]
    for i in range(-32,33):
        u=i/32;x=.977*u
        y=2.636-.121*j-.12*u*u
        h=.067+.045*j+.048*cos(u*pi)**2+.026*abs(u)
        chord=.184-.012*j
        rings.append([(x,y+chord*(a-.5),h+.019*sin(a*pi)+(.5-a)*(.043+.012*j)+b)
           for a,b in [(0,0),(.2,.007),(.55,.011),(.85,.009),(1,0),(.92,-.008),(.6,-.009),(.24,-.006)]])
    loft(['Carbon','Carbon','Paint','Carbon'][j],rings)
for z in [.371,.467,.797]:box('Carbon',0,-2.26,z,1.19,.244,.041,-.395)
box('Carbon',0,-1.831,.177,1.532,1,.052,-.21)
tube('Rim',(0,-1.93,.533),(0,-2.245,.533),.061)
box('Light',0,-2.391,.288,.092,.042,.143)
rig='DRS'
box('Paint',0,.099,.005,1.17,.212,.048)
box('Stripe',0,.007,.028,1.18,.022,.019)
rig='Wheel'
def lathe(mat,profile):
    loft(mat,[[(x,r*cos(i*pi/24),r*sin(i*pi/24)) for i in range(48)] for x,r in profile])
lathe('Rubber',[(-.17,.236),(-.17,.301),(-.164,.333),(-.14,.356),(-.1,.36),(.108,.36),(.14,.356),(.164,.337),(.17,.301),(.17,.236)])
for r,w in [(.306,.008),(.251,.003)]:lathe('Band',[(.171,r-w),(.172,r+w)])
lathe('Rim',[(.141,.229),(.171,.237),(.174,.229),(.166,.215)])
lathe('Disc',[(.144,.194),(.15,.194)])
lathe('Carbon',[(.153,.112),(.18,.105)])
lathe('Rim',[(.18,.059),(.19,.048)])
for j in range(20):
    a=j*pi/10
    tube('Carbon',(.17,.091*cos(a),.091*sin(a)),(.17,.224*cos(a+.21),.224*sin(a+.21)),.013,6)
export('apex')
rig='Stand'
for j in range(14):
    box('Steel',0,j*.91,1+j*.49,23.97,.92,.49)
    box('Seat',0,j*.91,1.33+j*.49,23.8,.48,.19)
random.seed(17)
for j in range(14):
    for i in range(40):
        if i%13==0 or random.random()<.12:continue
        x,y,z=i*.59-11.65+random.uniform(-.06,.06),j*.91,1.78+j*.49+random.random()*.14
        shirt=random.choice(['Navy','Teal','Carbon','Ash','Ash','Pearl','Rust','Navy','Seat']+(['Pearl','White','Gold'] if j<6 else ['Carbon','Navy']))
        tube(shirt,(x,y,z-.3),(x,y-.06,z+.17),.186,6)
        tube('Skin',(x,y-.09,z+.21),(x,y-.11,z+.36),.101,6)
        tube(random.choice(['Navy','Carbon','Rust','Pearl']),(x,y-.09,z+.34),(x,y-.1,z+.417),.116,6)
for k in range(-10,11,2):
    tube('Steel',(k,12,10.8),(k,-2.4,9.45),.082,6)
    tube('Steel',(k,12,9.9),(k,-2.4,9.45),.052,6)
for x in [-11,0,11]:
    tube('Steel',(x,12,0),(x,12,13),.16)
    tube('Steel',(x,12,13),(x,-2,9.86),.095)
    tube('Steel',(x,12,13),(x,7,10.56),.085)
box('White',0,5,10.36,24,15,.221,.083)
box('Red',0,-2.46,9.7,24,.16,.6)
export('stand')
rig='Pit'
box('Ash',0,6,6.68,20,12,4.3)
box('Glass',0,-.21,6.59,20,.55,3.22)
for j in range(16):
    box('Steel',j*1.25-9.5,-.555,6.6,.073,.15,3.28)
for z in [5.4,7.8,8.18]:box('Steel',0,-.59,z,20,.11,.076)
for x in [-5,5]:
    box('Carbon',x,7,2.15,10,.2,4.4)
    box('Ash',x,3.45,.04,10,7,.1)
    box('White',x-4.85,3,2.18,.31,7,4.51)
    box('Navy',x,-.19,4.21,10,.44,.84)
    box('Red',x,-.42,3.83,10,.14,.1)
    for j in [-3,0,3]:
        box('Carbon',x+j,4,1.18,2.57,1,2.34)
        for z in [.52,.86,1.2,1.54,1.88]:box('Steel',x+j,3.48,z,2.43,.03,.035)
        box('Glass',x+j,3.41,2.72,2.1,.13,.66)
    for k in [1.1,2.7,4.6]:
        box('Led',x,k,3.64,8.4,.12,.06)
    for side in [-1,1]:
        box('Steel',x+4.41*side,1.82,1.82,.14,3.9,3.67)
        box('Led',x+4.3*side,.1,1.93,.045,.09,3.04)
for z in [4.82,8.68]:box('White',0,5,z,20,14,.28)
export('pits')


# Official-car silhouette, lightbar and pit mechanic.
rig='Safety'
shell('GT',[(y,0,z,w,h) for y,z,w,h in [
    (-2.34,.485,.783,.18),(-2.27,.49,.908,.259),(-2.05,.505,.979,.306),(-1.5,.55,1,.332),(-1.1,.56,.98,.31),
    (-.68,.49,.947,.29),(.43,.462,.913,.274),(1.18,.47,.972,.292),(1.55,.456,.994,.27),
    (1.95,.406,.954,.225),(2.25,.348,.867,.161),(2.365,.322,.714,.121)]],.58)
shell('Glass',[(-2.04,0,.761,.708,.023),(-1.42,0,.899,.765,.139),(-.83,0,1.012,.793,.224),(-.36,0,1.006,.79,.255),(.09,0,.932,.785,.242),(.91,0,.709,.79,.045)],.65)
shell('GT',[(-1.49,0,1.005,.536,.026),(-.852,0,1.221,.65,.047),(-.43,0,1.247,.653,.04),(-.064,0,1.209,.623,.031)],.76)
for s in [-1,1]:
    tube('GT',(.64*s,-.072,1.201),(.814*s,.84,.72),.036)
    tube('Carbon',(.738*s,-.58,1.24),(.855*s,-.58,.736),.036)
    tube('Carbon',(.688*s,-.95,1.171),(.869*s,-1.95,.794),.057)
    box('Carbon',s*.987,.344,.826,.201,.139,.066)
    tube('Steel',(.793*s,.41,.766),(.978*s,.344,.819),.031)
    box('Carbon',s*.887,0,.2,.166,2.11,.068)
    for y in [-1.386,1.41]:
        for k in range(16):
            a,b=k*pi/16,(k+1)*pi/16
            tube('GT',(s*.975,y+.395*cos(a),.361+.395*sin(a)),(s*.975,y+.395*cos(b),.361+.395*sin(b)),.037)
    for y in [-1.386,1.41]:
        tube('Rubber',(.732*s,y,.356),(1.002*s,y,.356),.347,36)
        tube('Rim',(1.002*s,y,.356),(1.01*s,y,.356),.247,32)
        for j in range(10):
            a=j*pi/5
            tube('Carbon',(s*1.016,y,.356),(s*1.016,y+.217*cos(a),.356+.217*sin(a)),.022)
    tube('Light',(.21*s,-2.338,.605),(.822*s,-2.315,.646),.027)
    tube('Light',(.595*s,-2.34,.528),(.848*s,-2.302,.568),.016)
    tube('Led',(.46*s,2.254,.455),(.851*s,2.17,.508),.024)
    tube('Carbon',(.51*s,-2.05,.73),(.51*s,-2.19,.971),.034)
    box('Carbon',s*.926,-2.185,.994,.017,.269,.14)
    tube('Steel',(.69*s,-2.2,.279),(.69*s,-2.383,.279),.067)
    tube('Carbon',(.69*s,-2.379,.279),(.69*s,-2.398,.279),.054)
box('Carbon',0,-2.19,.975,1.86,.22,.036,-.136)
box('Carbon',0,-2.281,.211,1.79,.204,.115)
box('Carbon',0,2.316,.337,1.23,.112,.216)
box('Carbon',0,-.5,1.325,.978,.228,.062)
for j in range(12):box('Gold',-.412+j*.075,-.5,1.384,.065,.186,.046)
export('safety')
rig='Crew'
# Kneeling operator facing +Y with a pneumatic wheel gun.
for s in [-1,1]:
    tube('Carbon',(.16*s,-.32,.104),(.16*s,.18,.131),.109)
    tube('Paint',(.16*s,.18,.17),(.115*s,-.17,.447),.122)
    tube('Paint',(.21*s,-.025,.805),(.264*s,.163,.552),.083)
    tube('Paint',(.264*s,.163,.552),(.092*s,.405,.44),.069)
    tube('Carbon',(.09*s,.382,.44),(.075*s,.457,.427),.072)
shell('Paint',[(-.3,0,.52,.145,.144),(-.18,0,.63,.21,.28),(-.012,0,.69,.229,.253),(.138,0,.739,.185,.174)])
shell('Helmet',[(.048,0,1.015,.081,.09),(.175,0,1.033,.164,.18),(.296,0,1.025,.148,.147),(.376,0,1.012,.083,.087)])
box('Visor',0,.346,1.045,.257,.049,.098)
tube('Steel',(0,.347,.429),(0,.655,.392),.055)
export('crew')
