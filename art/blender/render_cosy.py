"""Approved cosy cutaway: original native Blender models, one camera, six desks.
Run Blender --background --factory-startup -t 4 --python this.py -- --preview.
Shared logical anchors are canonical for HTML actors and live SVG monitors.
"""
import sys, json, math, random, hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
import render_perspective as kit
from render_perspective import bpy, Vector, material, point, box, rect, cylinder, rod, leaf, area, cityscape
ROOT=Path(__file__).resolve().parents[2]
ARGS=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
OUT=Path(ARGS[ARGS.index('--output')+1]) if '--output' in ARGS else ROOT/'.local/cosy-six-renders'
OUT.mkdir(parents=True,exist_ok=True)
PREVIEW='--preview' in ARGS
LAYOUT=json.loads((Path(__file__).parent/'cosy-layout.json').read_text())
BACK=1.25

def build(night):
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    for m in list(bpy.data.materials):bpy.data.materials.remove(m)
    random.seed(212)
    oak=material('Honey oak','#b78851',texture='wood')
    walnut=material('Walnut and bookcases','#67482e',texture='wood')
    charcoal=material('Warm charcoal plaster','#373530',texture='plaster')
    metal=material('Blackened steel','#212825',rough=.46,metal=.5)
    brass=material('Satin aged brass','#b58b4c',rough=.38,metal=.65)
    paper=material('Ivory paper and ceramics','#d7cbb0')
    sage=material('Olive woven upholstery','#727653',texture='fabric')
    fabric=material('Lounge charcoal linen','#67645a',texture='fabric')
    pillow=material('Warm linen cushions','#c7ae87',texture='fabric')
    leafmat=material('Olive foliage','#5d713f');leaflight=material('Leaf tips','#86944f')
    screen=material('Quiet inactive monitor','#233735',emission=.16)
    glow=material('Amber lamp diffuser','#ffcb78',emission=3 if night else 1)
    rust=material('Terracotta book cloth','#9d6844')
    gold=material('Ochre book cloth','#baa06c')
    # Architecture has true horizontal slabs and window apertures.
    box('Left return wall',(-5.78,-.5,-2.5),(.18,5,6.8),charcoal)
    box('Right return wall',(5.78,-.5,-2.5),(.18,5,6.8),charcoal)
    box('Ceiling',(0,.1,.69),(11.65,3,.12),charcoal)
    rect('Front ceiling fascia',-30,-20,1160,53,-1.1,.12,walnut)
    for x in [-5.6,-3.5,-1.5,.5,2.5,4.5,5.6]:box('Ceiling timber rib',(x,.1,.56),(.06,3,.12),walnut)
    for d in [-.85,.8]:box('Ceiling cross beam',(0,d,.57),(11.6,.1,.14),walnut)
    def floor(name,py,front):
        z=point(550,py)[2]
        for j in range(math.ceil((BACK-front)/.2)):
            dep=front+j*.2+.1
            for i in range(11):
                left=-5.8+i*1.2-(j%3)*.4;right=min(5.8,left+1.198);left=max(-5.8,left)
                if right>left:box(name+' floorboard',((left+right)/2,dep,z-.04),(right-left,.198,.08),oak,.002)
        box(name+' fascia',(0,front-.04,z-.10),(11.6,.12,.21),walnut,.008)
        box(name+' brass edge',(0,front-.108,z+.005),(11.6,.015,.022),brass,.003)
    floor('Upper',300,-.55);floor('Ground',600,-4.8)
    windows=[(590,100,175,134),(813,100,175,134)]+[(x,366,160,132) for x in [130,350,570,790]]
    for label,top,bottom,wy,wh,row in [('Upper',35,282,100,134,windows[:2]),('Lower',295,575,366,132,windows[2:])]:
        rect(label+' lintel',-35,top,1170,wy-top,BACK,.17,charcoal)
        rect(label+' sill wall',-35,wy+wh,1170,bottom-wy-wh,BACK,.17,charcoal)
        cursor=-35
        for x,y,w,h in row:
            rect(label+' wall pier',cursor,wy,x-cursor,wh,BACK,.17,charcoal)
            cursor=x+w
        rect(label+' final pier',cursor,wy,1135-cursor,wh,BACK,.17,charcoal)
    cityscape(night)
    if night:
        for mat in bpy.data.materials:
            if mat.name.startswith('Facade'):
                for node in mat.node_tree.nodes:
                    if node.type=='MATH' and node.operation=='GREATER_THAN' and abs(node.inputs[1].default_value-.62)<.001:node.inputs[1].default_value=.83
    for idx,(x,y,w,h) in enumerate(windows):
        for xx in [x-3,x+w/2-1.5,x+w-2]:rect('Black window mullion',xx,y-3,4,h+6,BACK-.15,.18,metal,.008)
        for yy in [y-3,y+h*.55,y+h-2]:rect('Black window crossbar',x-3,yy,w+6,4,BACK-.15,.18,metal,.008)
        rect('Oak window sill',x-5,y+h+1,w+10,5,BACK-.27,.4,walnut)
        # Small exterior sources produce actual frame shadows in scattering air.
        loc=Vector(point(x+15,y+10,2.0));target=loc+Vector((1.25,-4,-1.5))
        light=area('Moon window shaft' if night else 'Sun window shaft',loc,target,65 if night else 350,(.48,.65,1) if night else (1,.88,.65),.075)
        light.data.shape='RECTANGLE';light.data.size_y=.10
    def plant(x,y,s=.7,d=.15):
        root=Vector(point(x,y,d))
        cylinder('Ivory planter',root+Vector((0,0,.10*s)),.13*s,.22*s,paper,24,top_radius=.17*s)
        for i in range(7):
            a=i*2.4;tip=root+Vector((math.cos(a)*.20*s,math.sin(a)*.12*s,(.37+i*.05)*s))
            rod('Stem',root+Vector((0,0,.18*s)),tip,.008*s,walnut)
            leaf('Rounded leaf',tip,(.14*s,.055*s,.08*s),(0,math.sin(a)*.6,a),leafmat if i%2 else leaflight)
    def shelf(x,y,w,h):
        rect('Bookcase backing',x,y,w,h,.9,.18,walnut)
        for xx in [x,x+w-4]:rect('Bookcase side',xx,y,4,h,.65,.4,walnut)
        for yy in [y,y+h/3,y+2*h/3,y+h-3]:
            rect('Bookcase shelf',x,yy,w,4,.65,.42,oak)
            if yy<y+h-6:
                for i in range(int((w-10)/5)):
                    bh=random.uniform(h/6,h/4)
                    rect('Cloth book',x+5+i*5,yy+h/3-bh,random.uniform(2.4,4),bh,.59,.17,[rust,gold,paper,sage][i%4],.002)
    # Bookcases and quiet decor match the approved silhouette.
    shelf(1016,365,62,178);plant(1053,580,1.0)
    shelf(140,112,120,70);plant(252,181,.45,.55)
    for x,y in [(95,280),(978,282),(47,580),(1071,282),(94,741),(1028,736)]:plant(x,y,.85)
    def desk(x,y,manager=False):
        prefix='Manager' if manager else 'Worker'
        rect(prefix+' chair back',x-25,y-66,50,46,.40,.18,sage,.07)
        rect(prefix+' chair seat',x-27,y-21,54,10,.20,.45,sage,.05)
        rod('Chair pedestal',point(x,y-17,.22),point(x,y-2,.22),.02,metal)
        for dx in [-21,21]:rod('Chair wheel base',point(x,y-4,.22),point(x+dx,y-1,.04),.018,metal)
        rect(prefix+' desktop',x-78,y-48,156,8,-.14,.65,oak,.026)
        for dx in [-71,67]:rect('Desk leg',x+dx,y-40,5,40,-.04,.12,metal)
        rect('Desk frame',x-69,y-39,138,4,-.04,.12,walnut)
        if manager:
            rect('Manager drawer cabinet',x+36,y-40,36,40,-.01,.45,walnut)
            for dy in [-30,-15]:rect('Brass drawer pull',x+47,y+dy,13,2,-.26,.025,brass)
        rect('Monitor casing',x-29,y-102,62,40,-.03,.09,metal,.03)
        rect('Monitor glass',x-25,y-98,54,32,-.08,.008,screen,.004)
        rect('Monitor stand',x-1,y-62,4,11,-.02,.09,metal)
        rect('Monitor base',x-14,y-51,30,3,-.03,.22,metal)
        rect('Keyboard',x-18,y-52,36,3,-.37,.18,metal)
        for i in range(3):rect('Paper stack',x-62,y-52-i*2,25,1.8,-.32,.18,paper,.001)
        cylinder('Desk mug',point(x+59,y-53,-.2),.045,.10,paper,24)
        rod('Task lamp stem',point(x-63,y-52),point(x-63,y-82),.014,brass)
        rod('Task lamp arm',point(x-63,y-82),point(x-44,y-94),.014,brass)
        shade=cylinder('Task lamp shade',point(x-43,y-93),.085,.07,brass,24,top_radius=.045);shade.rotation_euler[1]=-.4
        area('Desk lamp pool',point(x-43,y-91,-.05),point(x-28,y-48,-.2),4 if night else 1,(1,.72,.37),.22)
    for d in LAYOUT['desks']:desk(d['x'],d['y'],d['agent']=='manager')
    def pendant(x,y):
        rod('Pendant cord',point(x,y,.5),point(x,y+24,.5),.007,metal)
        cylinder('Brass pendant dome',point(x,y+28,.5),.22,.09,brass,40,top_radius=.07)
        cylinder('Pendant diffuser',point(x,y+33,.5),.21,.008,glow,40)
        area('Pendant warm pool',point(x,y+35,.5),point(x,y+140,0),28 if night else 10,(1,.72,.40),.75)
    for x in [235,790]:pendant(x,62)
    for x in [210,430,650,870]:pendant(x,334)
    for x,y in [(97,160),(530,205),(1006,170),(316,427),(536,427),(756,427),(981,427)]:
        rect('Sconce mount',x-5,y-14,10,30,.99,.10,brass)
        rect('Sconce diffuser',x-3,y-12,6,25,.90,.07,glow)
        area('Wall sconce glow',point(x,y,.82),point(x,y+40,.1),4 if night else 1.4,(1,.65,.28),.3)
    # Suite partition: open doorway, thin black/brass glass framing. No opaque
    # screen in front of actors; subtle upper glass only.
    glass=material('Smoked suite transom','#6c7a70',rough=.22)
    bs=glass.node_tree.nodes.get('Principled BSDF');bs.inputs['Transmission Weight'].default_value=.92;bs.inputs['IOR'].default_value=1.45
    pane=rect('Suite upper transom',75,47,435,37,.08,.012,glass,.001)
    pane.visible_camera=False # avoid an oversized reflected fixture in the frontal cutaway
    for xx in [71,510]:
        rect('Suite steel upright',xx,44,4,251,.04,.055,metal)
        rect('Suite fine brass edge',xx+.5,44,.65,251,-.01,.008,brass,.001)
    for yy in [44,85]:rect('Suite cross frame',71,yy,443,3,.04,.055,metal)
    rect('Suite door handle',500,195,2,20,.02,.03,brass)
    lounge_start=set(bpy.context.scene.objects)
    # Fireplace, couch and rug are genuine geometry, not a painted overlay.
    rect('Fireplace surround',951,137,83,55,.99,.25,walnut)
    rect('Fireplace black firebox',957,144,71,42,.81,.06,metal)
    rect('Hearth stone',948,189,89,6,.68,.35,metal)
    flame=material('Amber flame','#ff9b29',emission=5 if night else 3)
    core=material('Golden flame heart','#ffdc88',emission=7 if night else 4)
    for i in range(7):
        x=966+i*8;h=10+(i%3)*5
        leaf('Sculpted flame',point(x,185-h/2,.69),(.027,.024,h/180),(0,(-1)**i*.18,0),flame)
        leaf('Flame heart',point(x,185-h/3,.66),(.018,.018,h/300),(0,0,0),core)
    area('Fireplace amber glow',point(988,174,.63),point(994,240,-.2),16 if night else 5,(1,.35,.08),.55)
    # Horizontal textile rug lies on the floor, under the whole lounge.
    box('Suite woven rug',(-2.02,.05,point(550,300)[2]+.012),(3.15,1.45,.025),material('Oat rug','#8d785c',texture='fabric'),.018)
    rect('Couch back',967,205,103,33,.22,.20,fabric,.065)
    rect('Couch lower base',963,240,110,12,-.08,.45,walnut)
    for x in [970,1015]:rect('Couch seat cushion',x,234,44,11,-.10,.43,fabric,.05)
    for x in [961,1065]:rect('Couch padded arm',x,219,12,28,-.10,.45,fabric,.05)
    for x in [979,1038]:rect('Linen couch cushion',x,216,24,20,-.02,.13,pillow,.04)
    for x in [970,1062]:rect('Couch foot',x,252,4,6,-.08,.05,metal)
    cylinder('Round coffee table',point(923,240,-.08),.28,.055,oak,48)
    cylinder('Round table pedestal',point(923,250,-.08),.20,.17,walnut,48)
    cylinder('Coffee table vase',point(923,228,-.08),.04,.15,paper)
    for i in range(5):leaf('Small ivory flower',point(923+(i-2)*2,217+(i%2)*3,-.08),(.045,.03,.035),(0,0,0),paper)
    for obj in set(bpy.context.scene.objects)-lounge_start:
        if obj.name=='Suite woven rug':continue
        factor=1+obj.location.y/kit.D
        obj.location.x-=5.79*factor
        obj.location.z-=.38*factor
    # Far-left stair connects the two visible floors and leaves all actor lanes clear.
    for i in range(12):
        x=12+i*7;y=304+i*25
        rect('Stair riser',x,y,34,15,.1,.18,walnut)
        rect('Stair oak tread',x-1,y,39,4,-.07,.5,oak)
    rod('Stair stringer',point(22,312,.15),point(103,600,.15),.055,metal)
    for i in [0,4,8,11]:
        x=14+i*7;y=303+i*25
        rod('Stair railing upright',point(x,y,-.35),point(x,y-36,-.35),.014,brass)
    rod('Continuous stair handrail',point(14,267,-.35),point(91,542,-.35),.023,brass)
    # Actual bounded volume: light cannot shine through solid floors or mullions.
    fog=bpy.data.materials.new('Clear air with restrained light streaks');fog.use_nodes=True
    n=fog.node_tree.nodes;n.clear();out=n.new('ShaderNodeOutputMaterial');scatter=n.new('ShaderNodeVolumeScatter')
    scatter.inputs['Density'].default_value=.016 if night else .016;scatter.inputs['Anisotropy'].default_value=.3
    fog.node_tree.links.new(scatter.outputs[0],out.inputs['Volume'])
    box('Room air',(0,-.6,-2.6),(11.5,4.0,6.0),fog,0)
    world=bpy.data.worlds.new('Night' if night else 'Day');world.use_nodes=True
    world.node_tree.nodes['Background'].inputs[0].default_value=(.13,.20,.34,1) if night else (.6,.72,.85,1)
    world.node_tree.nodes['Background'].inputs[1].default_value=.06 if night else .20;bpy.context.scene.world=world
    area('Soft camera fill',(0,-7,1),(0,0,-2),100 if night else 200,(.66,.72,.86) if night else (.88,.92,1),8)
    area('Warm timber bounce',(-4,-2,.2),(0,0,-2),50 if night else 70,(1,.72,.44),5)
    scene=bpy.context.scene;camdata=bpy.data.cameras.new('Cosy frontal perspective');cam=bpy.data.objects.new('Office camera',camdata);bpy.context.collection.objects.link(cam)
    cam.location=(0,-kit.D,0);cam.rotation_euler=(Vector((0,0,0))-cam.location).to_track_quat('-Z','Y').to_euler()
    camdata.type='PERSP';camdata.sensor_width=36;camdata.sensor_fit='HORIZONTAL';camdata.lens=45;camdata.shift_y=-(400-kit.HORIZON)/1100;scene.camera=cam
    scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=12 if PREVIEW else 24;scene.cycles.use_denoising=True
    scene.cycles.use_adaptive_sampling=True;scene.cycles.adaptive_threshold=.07;scene.cycles.adaptive_min_samples=6;scene.cycles.volume_bounces=0
    scene.cycles.max_bounces=5;scene.cycles.diffuse_bounces=3;scene.cycles.glossy_bounces=2
    scene.render.threads_mode='FIXED';scene.render.threads=4
    scene.render.resolution_x=1100 if PREVIEW else 2200;scene.render.resolution_y=800 if PREVIEW else 1600;scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB';scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=.6 if night else .05
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update();checks=[]
    for d in LAYOUT['desks']:
        for px,py,depth in [(d['x'],LAYOUT['feet'][d['floor']],0),(d['x']-25,d['y']-98,-.08)]:
            uv=world_to_camera_view(scene,cam,Vector(point(px,py,depth)));error=max(abs(uv.x*1100-px),abs((1-uv.y)*800-py));checks.append({'point':[px,py,depth],'errorPixels':error})
            if error>.05:raise RuntimeError('Projection mismatch')
    scene['provenance']='Original procedural geometry. Approved Ryan/Jenn cosy concept. No characters baked.'
    scene['layout_contract']=json.dumps(LAYOUT)
    label='night' if night else 'day';scene.render.filepath=str(OUT/('ryan-hq-'+label+'.png'))
    if not PREVIEW:bpy.ops.wm.save_as_mainfile(filepath=str(OUT/('ryan-hq-'+label+'.blend')),compress=True)
    print('COSY_BUILD_READY '+label,flush=True);bpy.ops.render.render(write_still=True)
    geometry=[(o.name,[round(v,6) for v in o.location],[round(v,6) for v in o.dimensions]) for o in sorted(scene.objects,key=lambda o:o.name) if o.type=='MESH' and o.name!='Moon']
    receipt={'mode':label,'preview':PREVIEW,'camera':'45mm perspective','layout':LAYOUT,'projectionChecks':checks,'sharedGeometrySha256':hashlib.sha256(json.dumps(geometry).encode()).hexdigest()}
    (OUT/('ryan-hq-'+label+'.json')).write_text(json.dumps(receipt,indent=2)+'\n');print('COSY_RENDER_COMPLETE '+label,flush=True)
for night in ([True] if '--night-only' in ARGS else [False] if '--day-only' in ARGS else [False,True]):build(night)
