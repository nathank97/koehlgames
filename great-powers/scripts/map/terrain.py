import json, math, warnings; warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, zoom
from shapely.geometry import shape
W='/home/claude/mapwork/'; G='/home/claude/koehlgames/great-powers/'
src=open(W+'build.py').read().split("def dens(g)")[0]
exec("import numpy as np\nfrom pyproj import Transformer\n"+src[src.index("# project + magnify"):])
M=lambda lo,la,_f=toMap: tuple(float(v) for v in _f(lo,la))
w,h=2000,round(H); rng=np.random.default_rng(1901)
def noise(scale,oct=5,ridged=False):
    o=np.zeros((h,w)); a=1; t=0
    for k in range(oct):
        s=max(2,scale/2**k); g=rng.standard_normal((int(h/s)+4,int(w/s)+4)); z=zoom(g,(h/(g.shape[0]-3),w/(g.shape[1]-3)),order=3)[:h,:w]
        z=z/2.2
        if ridged: z=1-np.abs(z)*1.6
        o+=a*z; t+=a; a*=.52
    return o/t
ridges=[
(1,26,[(7,44.2),(6.9,45.5),(8,46.4),(10,46.6),(12,47.1),(14,47.3),(15.5,47.5)]),(.9,13,[(-1.8,43.1),(.5,42.7),(2.5,42.5)]),(.5,14,[(-6.8,43),(-4,43.1),(-2,42.9)]),(.4,16,[(-7,40.2),(-3.7,41)]),
(.5,16,[(-5,36.9),(-3,37.2),(-1.5,38)]),(.4,26,[(2.7,45.6),(3.5,44.3)]),(.35,10,[(6,46.3),(7,47.3)]),(.3,9,[(7.1,48.4),(7,47.9)]),(.6,13,[(8.5,44.4),(11,44.1),(13,42.9),(14,41.9),(15.5,40.6),(16.2,39.2),(16,38.2)]),
(.65,19,[(14.5,45.7),(16.5,44.2),(18.5,43.2),(20,42.3),(21,41),(21.3,39.8),(22.2,38.7)]),(.45,11,[(22.8,43.4),(25,42.75),(27,42.7)]),(.5,14,[(23.4,41.8),(25,41.6)]),
(.72,15,[(17.5,48.6),(19.5,49.3),(22,49.1),(24.5,48.2),(25.5,47),(26.2,45.8),(25,45.5),(23,45.3),(22,44.7)]),(.3,16,[(22.6,46.6),(23,46.3)]),(.33,11,[(15,50.8),(16.8,50.2)]),(.28,11,[(12.8,49.3),(14,48.7)]),(.28,8,[(12.5,50.4),(13.8,50.7)]),
(.8,28,[(7,59.5),(8.3,61.5),(12.5,63.5),(14.5,65.5),(17,67.5),(20,69),(25,70)]),(.45,12,[(-5,57.8),(-4.5,56.8),(-3.6,57)]),(.25,8,[(-2.3,54.9),(-2,53.5)]),(.32,9,[(-3.8,52.8),(-3.6,51.9)]),
(1,17,[(37.5,44.6),(40.5,43.5),(44,42.7),(47,41.5),(48.5,41)]),(.6,18,[(41.5,41.3),(44.5,40.8),(46.5,39.5)]),(.6,14,[(32,41.2),(36,40.8),(39,40.6),(41.5,40.8)]),(.7,18,[(29.5,36.9),(31.5,37),(33.5,37.2),(35.5,37.8),(37.5,38.1),(40,38.5),(43,38.2),(44.5,37.5)]),
(.3,18,[(28.5,39.5),(30,39)]),(.8,22,[(44.5,37),(46.5,35.5),(48.5,33.5)]),(.8,14,[(48.5,37.2),(51,36.2)]),(.4,9,[(35.9,34.4),(36,33.2)]),
(.7,24,[(-9,30.5),(-6,31.8),(-3,33),(0,34),(3,34.6),(6,35.3),(8.5,35.7)]),(.5,14,[(-5.3,35),(-3,34.9),(1,36),(4.5,36.4),(7.5,36.5)]),(.6,20,[(58.5,54),(59,57),(59.5,60),(60,63),(63,66.5)]),(.28,8,[(33.6,44.6),(34.8,44.75)]),
(.45,26,[(-21,65),(-17,64.6)]),(.4,8,[(9.1,42.5),(9.1,41.9)]),(.35,10,[(9.2,40.6),(9.3,39.6)]),(.35,9,[(13.5,37.8),(15,37.8)]),(.4,6,[(23.8,35.3),(25.5,35.1)])]
hgt=np.zeros((h,w))
for a,wd,pts in ridges:
    im=Image.new('F',(w,h),0); d=ImageDraw.Draw(im); q=[M(*p) for p in pts]; d.line(q,fill=1.0,width=max(3,int(wd*.9)),joint='curve')
    z=gaussian_filter(np.asarray(im),wd*.72); z=z/(z.max()+1e-9)*a; hgt=np.maximum(hgt,z)
rd=np.clip(noise(46,6,True),0,1.2); base=noise(160,5)
H0=hgt**.85*(.35+1.05*rd)*30+ (base*1.6+noise(26,3)*.7)
LANDg=shape(json.load(open(W+'LAND.json'))['land'])
m=Image.new('L',(w*2,h*2),0); d=ImageDraw.Draw(m)
for p in LANDg.geoms:
    d.polygon([(x*2,y*2) for x,y in p.exterior.coords],fill=255)
    for r in p.interiors: d.polygon([(x*2,y*2) for x,y in r.coords],fill=0)
mask=np.asarray(m.resize((w,h),Image.LANCZOS))/255.
gy,gx=np.gradient(H0); L=np.array([-.62,-.62,.48]); n=np.sqrt(gx**2+gy**2+1)
sh=(-gx*L[0]-gy*L[1]+L[2])/n-L[2]
sh=sh*np.clip(.35+hgt*1.5,0,1.25)
# paper grain and blotches
grain=noise(90,4)*.035
v=np.clip(sh*1.05+grain,-.62,.5)
# small woods in the north and the middle
trees=Image.new('L',(w*2,h*2),0); td=ImageDraw.Draw(trees); dens=noise(120,3); cnt=0
pts=rng.uniform([0,0],[w,h],(26000,2))
ll=[(-4,57),(10,51),(8,48.2),(14,49.3),(24,47),(20,53.5),(27,53),(33,58),(40,60),(45,57),(50,60),(15,61),(16,64.5),(26,63),(29,66),(36,62),(45,63),(24.5,57.5),(20.5,43.5),(17,44.8),(3,47.3),(-1,44.3)]
zone=np.zeros((h,w)); 
for p in ll:
    x,y=M(*p); yy,xx=np.ogrid[:h,:w]; zone+=np.exp(-((xx-x)**2+(yy-y)**2)/(2*62**2))
for x,y in pts:
    i,j=int(y),int(x)
    if mask[i,j]>.98 and hgt[i,j]<.3 and zone[i,j]*(.45+dens[i,j]*1.6)>.5 and mask[min(h-1,i+7),j]>.9:
        s=rng.uniform(2.6,4.4); X,Y=x*2,y*2; td.polygon([(X,Y-s*2.1),(X-s,Y+s*.7),(X+s,Y+s*.7)],fill=150); td.line([(X,Y+s*.7),(X,Y+s*1.5)],fill=150,width=1); cnt+=1
t=np.asarray(trees.resize((w,h),Image.LANCZOS))/255.
dark=np.clip(-v,0,1)+t*.34; light=np.clip(v,0,1)*.9
A=np.clip(np.maximum(dark,light),0,.72)*mask
rgb=np.where((dark>=light)[...,None],np.array([38,28,14]),np.array([255,248,226]))
im=Image.fromarray(np.dstack([rgb,(A*255)]).astype('uint8'),'RGBA'); im=im.resize((1440,round(1440*h/w)),Image.LANCZOS); im.save(G+'public/terrain.webp',quality=20,alpha_quality=26,method=6)
import os; print('trees',cnt,'bytes',os.path.getsize(G+'public/terrain.webp'))
