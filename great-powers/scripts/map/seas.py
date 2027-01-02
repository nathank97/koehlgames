import json, math
import numpy as np
from shapely.geometry import shape, Point, LineString, box, mapping, MultiPolygon, Polygon
from shapely.ops import unary_union, polygonize
W='/home/claude/mapwork/'
import io,contextlib,warnings; warnings.filterwarnings('ignore')
src=open(W+'build.py').read().split("def dens(g)")[0]
# reuse the projection from build.py without rebuilding
pre=src[src.index("# project + magnify"):]
exec("import numpy as np\nfrom pyproj import Transformer\n"+pre)
m=lambda lo,la,_f=toMap: tuple(float(v) for v in _f(lo,la))
land=json.load(open(W+'land.json'))
P={f['properties']['id']:shape(f['geometry']).buffer(0) for f in land['features']}
LAND=unary_union(list(P.values()))
frame=box(0,0,2000,H)
water=frame.difference(LAND)
J1=(-8.6,49.3); J2=(-12.0,50.4)
cuts=dict(
 nat_nrg=[(-4.9,58.35),(-5.2,59.2),(-7.0,62.0),(-10.5,63.2),(-15.2,64.5)], nat_nrg2=[(-18.5,65.8),(-19,69),(-22,80)],
 nrg_nth=[(-3.35,58.45),(-3.0,59.0),(-1.3,60.3),(2,61.0),(5.6,61.6)], nrg_bar=[(25.6,70.6),(25.8,72),(26.5,82)],
 nth_ska=[(7.3,58.2),(7.6,57.6),(9.0,57.05)], nth_hel=[(8.7,55.95),(7.4,55.6),(6.3,54.9),(5.7,54.1),(5.55,53.15)],
 bal_bot=[(16.6,58.8),(19.3,58.3),(22.2,57.3)], nth_eng=[(1.0,51.2),(1.6,51.22),(2.6,51.35),(3.05,51.05)],
 iri_eng=[J1,(-5.2,50.3)], eng_mid=[J1,(-4.2,48.45)], iri_mid=[J2,J1], ire=[J2,(-9.4,51.9)], nat_mid=[(-60,49.0),(-30,50.2),J2],
 nat_iri=[(-6.1,54.45),(-4.5,54.25),(-3.0,54.52)], mid_wes=[(-5.55,36.3),(-5.5,35.5)],
 wes_gol=[(-0.6,38.75),(1.4,39.0),(3.0,39.65),(4.1,40.0),(8.9,40.1)], gol_tyn=[(11.2,43.1),(10.3,42.75),(9.2,42.6)], bonif=[(9.1,41.7),(9.2,40.9)],
 wes_tyn=[(8.9,39.3),(8.9,38.6),(9.5,36.9)], tyn_ion=[(13.2,37.7),(11.9,37.3),(10.7,36.75)], messina=[(15.35,38.1),(16.1,38.2)],
 ion_adr=[(17.9,40.25),(18.9,40.3),(20.1,40.45)], ion_aeg=[(22.6,37.0),(23.0,36.3),(23.5,35.6),(24.1,35.3)], ion_eas=[(24.6,35.2),(24.4,33.5),(24,28)],
 aeg_eas=[(25.7,35.1),(26.9,35.4),(28.0,36.2),(28.9,37.1)], dard=[(26.0,40.25),(26.9,40.05)], bosp=[(28.8,41.15),(29.4,41.15)],
)
bridge=[]
lines=[water.boundary]
for k,pts in cuts.items():
    q=[m(*p) for p in pts]
    # smooth long open-sea borders a little
    ls=LineString(q)
    if k in('nth_hel','nat_nrg','bal_bot','wes_gol','aeg_eas','nrg_nth','nat_mid'):
        for _ in range(3):
            c=list(ls.coords); n=[c[0]]
            for a,b in zip(c,c[1:]): n+=[(a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25),(a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75)]
            ls=LineString(n+[c[-1]])
    lines.append(ls)
faces=[f for f in polygonize(unary_union(lines)) if water.buffer(0.01).contains(f.representative_point())]
seed=dict(nat=(-14,56),nrg=(0,65),bar=(36,71.5),nth=(3,56),ska=(9.5,57.8),hel=(7.6,54.4),bal=(17,55.3),bot=(20,62.5),iri=(-7,50.8),eng=(-3.5,49.6),mid=(-12,45),wes=(2,37.8),gol=(5,42),
 tyn=(12,40),ion=(18,37),adr=(16,42.8),aeg=(25,38.3),eas=(31,34.3),bla=(35,43.3),marmara=(28.2,40.7),caspian=(50,42.5),persian=(49,29.3))
SE={k:[] for k in seed}; rest=[]
pts={k:Point(m(*v)) for k,v in seed.items()}
for f in sorted(faces,key=lambda f:-f.area):
    hit=[k for k,p in pts.items() if f.contains(p)]
    if hit:
        if len(hit)>1: print('!! seas joined',hit)
        SE[hit[0]].append(f)
    else: rest.append(f)
for k,v in SE.items():
    if not v: print('no face for',k, pts[k].wkt)
fj={'type':'FeatureCollection','features':[]}
ids=[k for k in SE if SE[k]]
for f in rest:
    best=min(ids,key=lambda k:(-f.buffer(.3).intersection(SE[k][0]).area, f.distance(SE[k][0])))
    if f.area>120: print('leftover',round(f.area),'->',best,[round(v) for v in f.centroid.coords[0]])
    SE[best].append(f)
SS={k:unary_union([x.buffer(0.02) for x in v]).buffer(-0.02) for k,v in SE.items() if v}
json.dump({k:mapping(v) for k,v in SS.items()},open(W+'seas.json','w'))
# compare what touches in the drawing with the rules
import re
adj=json.load(open(W+'adj.json'))
ALL={**{k:v for k,v in P.items()},**{k:v for k,v in SS.items() if k not in('marmara','caspian','persian')}}
ALL={k:v for k,v in ALL.items() if k not in('isl','swi')}
want={tuple(sorted(x)) for x in adj}
got={}
ks=sorted(ALL)
for i,a in enumerate(ks):
    A=ALL[a].buffer(0.6)
    for b in ks[i+1:]:
        if A.intersects(ALL[b]):
            ln=A.intersection(ALL[b].buffer(0.6)).area/1.2
            got[(a,b)]=ln
print('missing in drawing:',sorted(x for x in want if x not in got))
print('thin contact:',{k:round(v,1) for k,v in got.items() if k in want and v<9})
print('extra in drawing:',{k:round(v,1) for k,v in got.items() if k not in want})

# islands that sit inside the water only count as scenery
json.dump({k:[list(m(*p)) for p in v] for k,v in dict(stpnc=[(39.5,65.3)],stpsc=[(31.2,59.3)],spanc=[(-5.3,42.9)],spasc=[(-2.6,37.7)],bulec=[(27.1,42.9)],bulsc=[(25.2,41.25)],
  cross=[(12.35,55.75),(13.2,55.8)],belt1=[(9.62,55.5),(9.95,55.46)],belt2=[(10.6,55.35),(11.35,55.42)],kiel=[(9.1,53.95),(10.1,54.4)],bosp=[(29.0,41.05),(29.15,41.2)],dard=[(26.3,40.1),(26.7,40.35)]).items()},open(W+'spots.json','w'))
waterlines=[l.intersection(water) for l in lines[1:]]
json.dump([mapping(l) for l in waterlines if not l.is_empty],open(W+'sealines.json','w'))
