# Map data for the newer tracks: OpenStreetMap road lines and USGS 3DEP elevation, kept in a work folder so nothing is fetched twice.
import subprocess,json,os,math,time,glob,numpy as np,tifffile
from concurrent.futures import ThreadPoolExecutor
from scipy.ndimage import map_coordinates,gaussian_filter1d as g1

def osm(d,box,nx,ny):
    os.makedirs(d,exist_ok=True);W,S,E,N=box
    for i in range(nx):
        for j in range(ny):
            f=f'{d}/osm_{i}_{j}.json'
            if os.path.exists(f): continue
            b=[W+(E-W)*i/nx,S+(N-S)*j/ny,W+(E-W)*(i+1)/nx,S+(N-S)*(j+1)/ny]
            subprocess.run(['curl','-sSf','-m','120','--retry','2','-o',f,'https://api.openstreetmap.org/api/0.6/map.json?bbox='+','.join('%.5f'%v for v in b)],check=True)
    nodes,ways,rels={},{},{}
    for f in sorted(glob.glob(d+'/osm_*.json')):
        for e in json.load(open(f))['elements']: {'node':nodes,'way':ways,'relation':rels}[e['type']][e['id']]=e
    return nodes,ways,rels
def chain(ways,order,rev):          # join road pieces end to end
    ids=[]
    for w in order:
        ns=ways[w]['nodes'][::-1] if rev else list(ways[w]['nodes'])
        if ids and ids[-1]!=ns[0]: ns=ns[::-1]
        assert not ids or ids[-1]==ns[0],w
        ids+=ns if not ids else ns[1:]
    return ids
URL='https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox={:.7f},{:.7f},{:.7f},{:.7f}&bboxSR=4326&imageSR=4326&size={},{}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&adjustAspectRatio=false&f=json'
def piece(f,b,px,py):
    if os.path.exists(f): return
    for k in range(8):
        o=subprocess.run(['curl','-sS','-m','100',URL.format(*b,px,py)],capture_output=True,text=True).stdout
        try:
            subprocess.run(['curl','-sS','-m','200','-o',f+'.t',json.loads(o)['href']]);assert tifffile.imread(f+'.t').shape==(py,px);os.rename(f+'.t',f);return
        except Exception: time.sleep(2+3*k)
    raise SystemExit('could not get '+f)
class Layer:                        # one square of elevation
    def __init__(s,A,b): s.A,s.b=A,b;s.dx=(b[2]-b[0])/A.shape[1];s.dy=(b[3]-b[1])/A.shape[0]
    def at(s,lon,lat,order=1):      # height, and how far inside the square we are (0 at the rim, 1 from 40 cells in)
        c=(lon-s.b[0])/s.dx-.5;r=(s.b[3]-lat)/s.dy-.5;h,w=s.A.shape
        e=np.minimum(np.minimum(c-2,r-2),np.minimum(w-3-c,h-3-r));return map_coordinates(s.A,[r,c],order=order,mode='nearest'),np.clip(e/40,0,1)
def grid(d,name,b,m,tile=1000):     # a big square, fetched in pieces
    kx=111320*math.cos(math.radians((b[1]+b[3])/2));nx=math.ceil((b[2]-b[0])*kx/m/tile);ny=math.ceil((b[3]-b[1])*111200/m/tile);px,py=nx*tile,ny*tile;dx=(b[2]-b[0])/px;dy=(b[3]-b[1])/py
    J=[(f'{d}/{name}_{i}_{j}.tif',(b[0]+i*tile*dx,b[3]-(j+1)*tile*dy,b[0]+(i+1)*tile*dx,b[3]-j*tile*dy),i,j) for i in range(nx) for j in range(ny)]
    with ThreadPoolExecutor(4) as ex: list(ex.map(lambda q:piece(q[0],q[1],tile,tile),J))
    A=np.zeros((py,px),np.float32)
    for f,_,i,j in J: A[j*tile:(j+1)*tile,i*tile:(i+1)*tile]=tifffile.imread(f)
    return Layer(A,b)
def strips(d,P,u,spans,KX,KY,LON0,LAT0,m=1.0,side=175,step=560):   # 1 m ground beside each stretch of road we keep
    J=[]
    for q,(a,b) in enumerate(spans):
        n=max(1,round((b-a)/step))
        for i in range(n):
            lo,hi=a+(b-a)*i/n-60,a+(b-a)*(i+1)/n+60;p=P[(u>=lo)&(u<=hi)];x0,z0=p.min(0)-side;x1,z1=p.max(0)+side
            J.append((f'{d}/fine_{round(a)}_{round(b)}_{i}.tif',(x0/KX+LON0,-z1/KY+LAT0,x1/KX+LON0,-z0/KY+LAT0),int((x1-x0)/m),int((z1-z0)/m)))
    with ThreadPoolExecutor(4) as ex: list(ex.map(lambda q:piece(*q),J))
    return [Layer(tifffile.imread(f),b) for f,b,_,_ in J]
def resample(P,step):
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))];n=int(d[-1]/step)+1;u=np.linspace(0,d[-1],n);return np.c_[np.interp(u,d,P[:,0]),np.interp(u,d,P[:,1])],u
