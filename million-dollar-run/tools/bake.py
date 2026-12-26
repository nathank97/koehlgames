# Step 5 (used by paint.py): edges, cliffs and the terrain mesh
from layout import *
from scipy.spatial import cKDTree, Delaunay
from scipy.ndimage import minimum_filter1d, median_filter, gaussian_filter
import base64,time
t0=time.time()
def say(*a): print(f'[{time.time()-t0:5.0f}s]',*a,flush=True)
T=build();s,x,z,y,src=T['s'],T['x'],T['z'],T['y'],T['src'];N=len(s)
tx,tz=np.gradient(x,2),np.gradient(z,2);L=np.hypot(tx,tz);tx/=L;tz/=L; nx,nz=-tz,tx      # n points right of travel
h=np.unwrap(np.arctan2(tz,tx));k=g1(np.gradient(h)/2,2)
HW,SH=4.0,1.1                                   # half the pavement, gravel shoulder (metres)
ironton=np.clip((np.minimum(s-2360,3900-s))/60,0,1); sh=SH+1.6*ironton
bank=np.clip(g1(k,4)*-1.6,-.06,.06)             # lean into the corner: + = right side higher
off=T['off'];fin=float(np.interp(PASS,src,s));START=60.
tree=cKDTree(np.c_[x,z])
segtrees=[cKDTree(S[a:b+1]+np.array([dx,dz])) for g,dx,dz,dy,a,b in off]
def patch(n,X,Z):
    g,dx,dz,dy,a,b=off[n];rx,rz=X-dx,Z-dz
    out=samp(GW,rx,rz)
    A,sc,tp=GM;lon=rx/KX+LON0;lat=-rz/KY+LAT0
    e=np.minimum.reduce([(lon-tp[3])/sc[0]-2,(tp[4]-lat)/sc[1]-2,A.shape[1]-3-(lon-tp[3])/sc[0],A.shape[0]-3-(tp[4]-lat)/sc[1]])
    w=np.clip(e/40,0,1);m=w>0
    if m.any(): out[m]=out[m]*(1-w[m])+samp(GM,rx[m],rz[m])*w[m]
    A,sc,tp=G1[g]
    e=np.minimum.reduce([(lon-tp[3])/sc[0]-2,(tp[4]-lat)/sc[1]-2,A.shape[1]-3-(lon-tp[3])/sc[0],A.shape[0]-3-(tp[4]-lat)/sc[1]])
    w=np.clip(e/40,0,1);m=w>0
    if m.any(): out[m]=out[m]*(1-w[m])+samp(G1[g],rx[m],rz[m])*w[m]
    return out+dy,out,lon,lat
def natural(X,Z,extra=False):
    X=np.asarray(X,float).ravel();Z=np.asarray(Z,float).ravel();P=np.c_[X,Z]
    D=np.array([t.query(P)[0] for t in segtrees]);W=(1/(D+20))**6;W/=W.sum(0);W[W<.004]=0;W/=W.sum(0)
    H=np.zeros(len(X));R_=np.zeros(len(X));lo=np.zeros(len(X));la=np.zeros(len(X))
    for n in range(len(off)):
        m=W[n]>0
        if m.any():
            a,b,c,d=patch(n,X[m],Z[m]);H[m]+=W[n][m]*a;R_[m]+=W[n][m]*b;lo[m]+=W[n][m]*c;la[m]+=W[n][m]*d
    return (H,R_,lo,la) if extra else H
def local(X,Z):
    d,i=tree.query(np.c_[X,Z]);dx,dz=X-x[i],Z-z[i];sd=dx*nx[i]+dz*nz[i];return d,i,np.where(sd<0,-d,d)
def ss(t): t=np.clip(t,0,1);return t*t*(3-2*t)
def ground(X,Z,extra=False):
    X=np.asarray(X,float).ravel();Z=np.asarray(Z,float).ravel()
    q=natural(X,Z,True);H=q[0];d,i,sd=local(X,Z);E=HW+sh[i];a=np.abs(sd)
    yr=y[i]+bank[i]*np.clip(sd,-E,E)
    # the cut and the drop both start right past the shoulder, as on the real road
    wd=np.where(H>yr,2.4,1.6);t=ss((a-E)/wd);far=np.where(a<60,ss((a-E)/wd),1)
    out=yr*(1-far)+H*far
    return (out,)+q[1:]+(d,i,sd) if extra else out
say('road',s[-1],'finish',fin)
# ---- edges: rock wall or drop, on each side, every 2 m
ov=np.arange(0,17,.5);edge={}
prof=np.zeros((N,33))
for j,o in enumerate(np.arange(-16,17,1.)): prof[:,j]=ground(x+nx*o,z+nz*o)-y
for name,sg in (('L',-1),('R',1)):
    wall=np.full(N,99.);drop=np.full(N,99.)
    for o in ov[::-1]:
        if o<HW+.6: continue
        dh=ground(x+sg*nx*o,z+sg*nz*o)-(y+bank*sg*min(o,HW+SH))
        # skip where this spot already belongs to another bend
        dd,ii=tree.query(np.c_[x+sg*nx*o,z+sg*nz*o]);own=np.abs(ii-np.arange(N))*2<=o*3+6
        wall[own&(dh>1.1)]=o;drop[own&(dh<-1.4)]=o
    # a ditch is not a cliff: it has to keep falling, and the Ironton flats never count
    far_=np.minimum(drop,16)+7;deep=(ground(x+sg*nx*far_,z+sg*nz*far_)-y<-4.2)&~((s>2300)&(s<3930))
    drop=np.where(deep,drop,99.)
    first=np.minimum(wall,drop);isdrop=drop<wall
    dist=np.where(first>16,16,first)
    kind=np.where(first>16,0,np.where(isdrop,2,1)).astype(float)
    kind=median_filter(kind,9).astype(int)                       # 0 open, 1 rock wall, 2 drop
    dist=g1(minimum_filter1d(median_filter(dist,5),3),1.5);dist=np.maximum(dist,HW+.7)
    edge[name]=(dist,kind);say(name,'open/wall/drop share',[round(float((kind==q).mean()),2) for q in (0,1,2)])
# tunnel and snowshed: walls both sides
fz=lambda r:float(np.interp(r,src,s))
TUN=(fz(4437),fz(4481));SHED=(fz(8800),fz(8860));BRIDGE=(fz(4906),fz(4936))
for a,b,wd in ((*TUN,4.9),(*SHED,5.2)):
    m=(s>=a)&(s<=b)
    for n in 'LR': edge[n][0][m]=wd;edge[n][1][m]=1
say('tunnel',TUN,'shed',SHED,'bridge',BRIDGE)
# ---- terrain points: rows beside the road, then fewer with distance
rng=np.random.default_rng(7);pts=[];cell={}
def add(P,r):
    for p in P:
        c=(int(p[0]//8),int(p[1]//8));ok=True
        for a in (-1,0,1):
            for b in (-1,0,1):
                for q in cell.get((c[0]+a,c[1]+b),()):
                    if (q[0]-p[0])**2+(q[1]-p[1])**2<min(r,q[2])**2: ok=False;break
                if not ok: break
            if not ok: break
        if ok: cell.setdefault(c,[]).append((p[0],p[1],r));pts.append(p)
idx=np.arange(0,N,2);add(np.c_[x[idx],z[idx]],1.)
rows=[(-.7,4),(0,4),(.9,4),(2.4,4),(4.5,6),(8,6),(12,8),(18,10),(26,14),(37,18),(52,26)]
for o,step in rows:
    ii=np.arange(0,N,step//2)
    for sg in (-1,1):
        w=HW+sh[ii]+o;X=x[ii]+sg*nx[ii]*w;Z=z[ii]+sg*nz[ii]*w
        if o>4: j=rng.normal(0,o*.05,(2,len(ii)));X=X+j[0];Z=Z+j[1]
        d,_=tree.query(np.c_[X,Z]);m=d>w*.93-.05;add(np.c_[X,Z][m],step*.42 if o>1 else 1.1)
say('corridor points',len(pts))
B=(-3600.,3300.,-2900.,7000.)
def grid(st,lo,hi):
    a,b=np.meshgrid(np.arange(B[0],B[1],st),np.arange(B[2],B[3],st));p=np.c_[a.ravel(),b.ravel()]+rng.uniform(-.3,.3,(a.size,2))*st
    d=tree.query(p)[0];return p[(d>lo)&(d<hi)]
pts=np.vstack([np.array(pts),grid(38,75,200),grid(80,200,600),grid(170,600,1500),grid(330,1500,9000)])
c=np.array([[B[0],B[2]],[B[0],B[3]],[B[1],B[2]],[B[1],B[3]]]);pts=np.vstack([pts,c]);say('start points',len(pts))
# add points where the shape is most wrong as seen from the road
cand=np.vstack([grid(9,14,120),grid(16,120,400),grid(32,400,1200),grid(64,1200,2600),grid(120,2600,9000)]);cz=ground(*cand.T);cd=tree.query(cand)[0]
from scipy.interpolate import LinearNDInterpolator
pz=ground(*pts.T)
for r in range(7):
    tri=Delaunay(pts);sx=tri.find_simplex(cand);f=LinearNDInterpolator(tri,pz)(cand);e=np.abs(np.nan_to_num(f-cz,nan=0))/(cd+25)
    e[sx<0]=0;o=np.lexsort((-e,sx));first=np.r_[True,sx[o][1:]!=sx[o][:-1]];pick=o[first];pick=pick[e[pick]>.009];pick=pick[np.argsort(-e[pick])][:4000]
    pts=np.vstack([pts,cand[pick]]);pz=np.r_[pz,cz[pick]];keep=np.ones(len(cand),bool);keep[pick]=False;cand,cz,cd=cand[keep],cz[keep],cd[keep]
    say('round',r,'added',len(pick),'total',len(pts),'worst',round(float(e.max()),3))
    if len(pick)<200: break
G=ground(*pts.T,extra=True);Y,realh,lon,lat,D,I,SD=G
inside=np.abs(SD)<HW+sh[I]-.3; Y=Y.copy();Y[inside]-=.45
tri=Delaunay(pts).simplices;p=pts[tri];ar=(p[:,1,0]-p[:,0,0])*(p[:,2,1]-p[:,0,1])-(p[:,1,1]-p[:,0,1])*(p[:,2,0]-p[:,0,0]);tri[ar>0]=tri[ar>0][:,[0,2,1]]
rim=(pts[:,0]<B[0]+130)|(pts[:,0]>B[1]-130)|(pts[:,1]<B[2]+130)|(pts[:,1]>B[3]-130);tri=tri[~rim[tri].all(1)]   # no slivers standing on edge around the rim
say('triangles',len(tri))
np.savez('tin.npz',pts=pts,Y=Y,tri=tri,realh=realh,lon=lon,lat=lat,D=D,I=I,SD=SD)
import pickle;pickle.dump(dict(edge=edge,prof=prof,TUN=TUN,SHED=SHED,BRIDGE=BRIDGE,fin=fin,bank=bank,sh=sh,HW=HW,START=START),open('edge.pkl','wb'))
