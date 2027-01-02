import json, math, warnings; warnings.filterwarnings('ignore')
import numpy as np
from shapely.geometry import shape, Point, LineString, box, Polygon, mapping
from shapely.ops import unary_union, linemerge
from shapely import prepare, contains_xy, distance, points
W='/home/claude/mapwork/'; G='/home/claude/koehlgames/great-powers/'
src=open(W+'build.py').read().split("def dens(g)")[0]
exec("import numpy as np\nfrom pyproj import Transformer\n"+src[src.index("# project + magnify"):])
M=lambda lo,la,_f=toMap: tuple(float(v) for v in _f(lo,la))
HH=round(H)
land={f['properties']['id']:shape(f['geometry']).buffer(0) for f in json.load(open(W+'land.json'))['features']}
seas={k:shape(v) for k,v in json.load(open(W+'seas.json')).items()}
clip=box(-4,-4,2004,HH+4)
def ring(r):
    c=[(round(x*10),round(y*10)) for x,y in r.coords]
    o=f'M{c[0][0]/10:g} {c[0][1]/10:g}l'; px,py=c[0]; b=[]
    for x,y in c[1:-1]:
        if x==px and y==py: continue
        b.append(f'{(x-px)/10:g} {(y-py)/10:g}'); px,py=x,y
    return __import__('re').sub(r'(?<![\d.])0\.','.',(o+' '.join(b)+'z').replace(' -','-'))
def polys(g): return [p for p in (g.geoms if hasattr(g,'geoms') else [g]) if p.geom_type=='Polygon' and p.area>6]
def path(g): return ''.join(ring(r) for p in polys(g) for r in [p.exterior,*p.interiors])
def line(g,prec=1):
    o=''
    for l in (g.geoms if hasattr(g,'geoms') else [g]):
        if l.geom_type!='LineString' or l.length<3: continue
        c=list(l.coords); o+='M'+' '.join(f'{x:.{prec}f} {y:.{prec}f}' for x,y in c)
    return o
LAND=unary_union([g.buffer(.15) for g in land.values()]).buffer(-.15)
city=dict(edi=(-3.2,55.95),lvp=(-2.9,53.4),lon=(-0.1,51.5),bre=(-4.0,48.4),par=(2.35,48.85),mar=(5.4,43.45),ber=(13.4,52.5),kie=(10.0,54.25),mun=(11.6,48.15),nap=(14.6,40.95),rom=(12.5,41.9),ven=(12.0,45.55),tri=(14.1,45.65),bud=(19.05,47.5),vie=(16.4,48.2),mos=(37.6,55.75),sev=(33.9,44.9),stp=(30.9,59.9),war=(21,52.2),ank=(32.85,39.9),con=(28.5,41.2),smy=(27.4,38.4),bel=(4.4,50.85),bul=(23.5,42.7),den=(12.1,55.6),gre=(23.5,38.1),hol=(4.9,52.3),nwy=(10.7,60.0),por=(-8.9,38.85),rum=(26.1,44.5),ser=(20.5,44.6),spa=(-3.7,40.4),swe=(17.6,59.4),tun=(10.0,36.6))
named={'stp/nc':(41.5,64.6),'stp/sc':(33.6,59.9),'spa/nc':(-5.6,42.75),'spa/sc':(-3.4,37.9),'bul/ec':(27.0,42.9),'bul/sc':(25.0,41.35)}
# hand-set spots where the automatic choice reads badly
UNIT=json.load(open(W+'unit_override.json')) if __import__('os').path.exists(W+'unit_override.json') else {}
out={}
inside=box(40,40,1960,HH-40)
def grid(g,step=5):
    x0,y0,x1,y1=g.bounds; xs,ys=np.meshgrid(np.arange(x0,x1,step),np.arange(y0,y1,step)); xs,ys=xs.ravel(),ys.ravel()
    k=contains_xy(g,xs,ys); return xs[k],ys[k]
for k,g in {**land,**seas}.items():
    if k in('isl','swi','marmara','caspian'): continue
    sea=k in seas; vis=g.intersection(inside); big=max(polys(vis),key=lambda p:p.area)
    X,Y=grid(big,4 if big.area<9000 else 7); cl=distance(points(X,Y),big.boundary)
    c=big.centroid; star=None
    if k in city: star=M(*city[k])
    ov=UNIT.get(k,{})
    if 'star' in ov: star=tuple(ov['star'])
    sc=np.minimum(cl,46)-0.035*np.hypot(X-c.x,Y-c.y)
    if star: sc-=np.maximum(0,40-np.hypot(X-star[0],Y-star[1]))*1.1
    i=int(np.argmax(sc)); u=ov.get('unit') or [float(X[i]),float(Y[i])]
    lw,lh=(40,15) if not sea else (46,17)
    # label: a box that stays clear of unit and star
    def boxclear(dx,dy): return distance(points(X+dx,Y+dy),big.boundary)*np.where(contains_xy(big,X+dx,Y+dy),1,-1)
    lc=np.minimum(np.minimum(boxclear(-lw/2,0),boxclear(lw/2,0)),cl)
    du=np.maximum(np.abs(X-u[0])-(28+lw/2),np.abs(Y-u[1])-(21+lh/2))
    s=np.minimum(lc,14)*1.5-np.maximum(0,2-du)*2.2-0.05*np.hypot(X-u[0],Y-u[1])
    if star: s-=np.maximum(0,2-np.maximum(np.abs(X-star[0])-(9+lw/2),np.abs(Y-star[1])-(9+lh/2)))*2.2
    j=int(np.argmax(s)); l=ov.get('label') or [float(X[j]),float(Y[j])]
    out[k]={'u':[round(v) for v in u],'l':[round(v) for v in l]}
    if star: out[k]['c']=[round(v) for v in star]
for k,v in named.items():
    o=UNIT.get(k,{}).get('unit') or M(*v); out.setdefault(k[:3],{}).setdefault('coast',{})[k[4:]]=[round(x) for x in o]
# seas reach under the land, so there is never a gap to tap through
SEA={}
for k,g in seas.items():
    if k in('marmara','caspian'): continue
    others=unary_union([v for q,v in seas.items() if q!=k])
    big=g.buffer(7).simplify(2.2).difference(others).buffer(0)
    SEA[k]=path(big.intersection(clip))
geo={'w':2000,'h':HH,'land':{k:path(g.intersection(clip)) for k,g in land.items() if k not in('isl','swi')},'sea':SEA,
 'isles':path(land['isl'].intersection(clip)),'swiss':path(land['swi']),
 'coast':path(unary_union([g for g in polys(LAND) if g.area>40]).simplify(.6).intersection(box(-60,-60,2060,HH+60))),
 'inland':path(unary_union([seas['marmara'],seas['caspian']]).intersection(clip)),
 'lakes':path(unary_union([shape(f['geometry']).buffer(0) for f in json.load(open(W+'lakes.json'))['features']]).intersection(LAND)),
 'sealines':''.join(line(shape(x).intersection(clip)) for x in json.load(open(W+'sealines.json')))}
home=dict(england='cly edi lvp lon wal yor',france='bre bur gas mar par pic',germany='ber kie mun pru ruh sil',austria='boh bud gal tri tyr vie',italy='apu nap pie rom tus ven',russia='fin lvn mos sev stp ukr war',turkey='ank arm con smy syr')
nat=[unary_union([land[p] for p in v.split()]) for v in home.values()]
nat+= [land[p] for p in 'alb bel bul den gre hol nwy naf por rum ser spa swe tun swi'.split()]
b=[]
for i,a in enumerate(nat):
    for c in nat[i+1:]:
        y=a.boundary.intersection(c.boundary); ls=[g for g in (y.geoms if hasattr(y,'geoms') else [y]) if g.geom_type=='LineString']
        if ls: b.append(linemerge(ls) if len(ls)>1 else ls[0])
geo['nations']=''.join(line(y) for y in b)
rv=json.load(open(W+'ne_10m_rivers_lake_centerlines.geojson')); R=''
for f in rv['features']:
    p=f['properties']
    if f['geometry'] is None or (p.get('scalerank') or 9)>5: continue
    g=shape(f['geometry'])
    if not g.intersects(box(-10,33,55,70)): continue
    for l in (g.geoms if hasattr(g,'geoms') else [g]):
        q=LineString([M(*c[:2]) for c in l.segmentize(.3).coords]).simplify(1.4).intersection(LAND.intersection(clip)); R+=line(q,0)
geo['rivers']=R
geo['spots']=json.load(open(W+'spots.json'))
geo['at']=out
s=json.dumps(geo,separators=(',',':')); open(G+'src/lib/map/geometry.json','w').write(s)
import gzip; print('geometry',len(s),'gz',len(gzip.compress(s.encode())),{k:(len(v) if isinstance(v,str) else sum(map(len,v.values())) if k in('land','sea') else '') for k,v in geo.items() if k not in('w','h')})
json.dump({'land':mapping(LAND)},open(W+'LAND.json','w'))
