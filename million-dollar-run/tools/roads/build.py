# One road file for a newer track:  python3 build.py needles WORKFOLDER ../../needles.js      (needs numpy scipy tifffile matplotlib)
# Same recipe as tools/bake.py and tools/paint.py, which made the first road and must stay as they are.
import sys,os,importlib,base64,json,gzip,time,types
from geo import *
from scipy.spatial import cKDTree,Delaunay
from scipy.ndimage import minimum_filter1d,median_filter,gaussian_filter,maximum_filter,map_coordinates as mc
from scipy.interpolate import LinearNDInterpolator
from matplotlib.path import Path
TR=importlib.import_module(sys.argv[1]);WORK=os.path.join(sys.argv[2],sys.argv[1]);OUT=sys.argv[3];t0=time.time()
def say(*a): print(f'[{time.time()-t0:5.0f}s]',*a,flush=True)
def ss(t): t=np.clip(t,0,1);return t*t*(3-2*t)
def smooth(a,sg): return g1(a,sg,mode='nearest')
LAT0,LON0=TR.LAT0,TR.LON0;KX=111320*math.cos(math.radians(LAT0));KY=111200
OPT=lambda k,d=None:getattr(TR,k,d)              # settings only some roads have
nodes,ways,rels={},{},{}
for q,(b_,n_) in enumerate(OPT('BOXES') or [(TR.BOX,TR.BOXN)]):
    for a_,o_ in zip((nodes,ways,rels),osm(WORK if q==0 else f'{WORK}/box{q}',b_,*n_)): a_.update(o_)
mxy=lambda ids:np.array([[(nodes[i]['lon']-LON0)*KX,-(nodes[i]['lat']-LAT0)*KY] for i in ids if i in nodes])
line=np.vstack([mxy(chain(ways,o_,v_)) for o_,v_ in (OPT('LINES') or [(TR.ORDER,TR.REV)])])         # separate stretches are strung together, and SEG leaves the gaps out
if OPT('EXT'): d_=line[-1]-line[-4];line=np.vstack([line,line[-1]+d_/np.hypot(*d_)*TR.EXT])
P,u=resample(line,1.0)
LAY=[grid(WORK,'wide',TR.WIDE,20)]+[grid(WORK,'mid' if q==0 else f'mid{q}',b_,5) for q,b_ in enumerate(TR.MID if isinstance(TR.MID,list) else [TR.MID])]+strips(WORK,P,u,[(a,b) for _,a,b,_ in TR.SEG],KX,KY,LON0,LAT0)
def elev(X,Z):                                    # real height at a real place: coarse land, sharper near the road
    lon=np.asarray(X,float)/KX+LON0;lat=-np.asarray(Z,float)/KY+LAT0;o=None
    for l in LAY:
        if o is None: o,_=l.at(lon,lat);continue
        m=(lon>l.b[0])&(lon<l.b[2])&(lat>l.b[1])&(lat<l.b[3])
        if m.any(): h,w=l.at(lon[m],lat[m]);o[m]=o[m]*(1-w)+h*w
    return o
# ---- slide the map's road line sideways onto the real road bed: the flattest strip close by
def snap():
    st=np.arange(0,len(P),3);keep=np.zeros(len(st),bool)
    for _,a,b,_ in TR.SEG: keep|=(st>=a-30)&(st<=b+30)
    off=np.zeros(len(P));C=np.c_[smooth(P[:,0],6),smooth(P[:,1],6)];t=np.gradient(C,axis=0);t/=np.hypot(*t.T)[:,None];n=np.c_[-t[:,1],t[:,0]];o=np.arange(-8,8.01,.5);w=np.arange(-3,3.01,1.)
    st=st[keep];H=np.array([elev(C[st,0]+n[st,0]*q,C[st,1]+n[st,1]*q) for q in np.arange(-11,11.01,.5)]).T;co=np.zeros((len(st),len(o)))
    for j in range(len(o)):
        v=H[:,[j+6+int(2*q) for q in w]];sl=np.clip((v[:,-1]-v[:,0])/6,-.08,.08);co[:,j]=np.minimum(np.abs(v-v[:,3:4]-sl[:,None]*w).mean(1),.6)*10+.012*o[j]**2
    for a,b,*_ in TR.TUNNELS: co[(st>a-8)&(st<b+8)]=.012*o**2
    A=np.zeros_like(co);B=np.zeros(co.shape,int);A[0]=co[0];pen=np.array([.5,.12,0,.12,.5])
    for i in range(1,len(st)):
        c=np.full((5,len(o)),1e9)
        for q in range(5): s_=q-2;c[q,max(0,-s_):len(o)-max(0,s_)]=A[i-1][max(0,s_):len(o)+min(0,s_)]+pen[q]
        B[i]=c.argmin(0);A[i]=co[i]+c.min(0)
    j=A[-1].argmin();r=np.zeros(len(st))
    for i in range(len(st)-1,-1,-1): r[i]=o[j];j=j+B[i][j]-2 if i else j
    off=np.interp(u,st,smooth(r,3));say('moved the line onto the road bed: typical',round(float(np.abs(r).mean()),1),'m, most',np.abs(r).max());return C+n*off[:,None]
S=snap();S=np.c_[smooth(S[:,0],4),smooth(S[:,1],4)]
for a_,r_ in OPT('ROUND',[]): w_=np.clip(1.5-np.abs(np.arange(len(S))-a_)/(r_*3.),0,1)[:,None];S=S*(1-w_)+np.c_[smooth(S[:,0],r_),smooth(S[:,1],r_)]*w_      # a square street corner, eased
# ---- the pieces, moved together but never turned
def ang(i): t=S[i+2]-S[i-2];return np.arctan2(t[1],t[0])
def lay():
    X=[];E=[];src=[];seg=[];off=[];prev=None
    for n,(g,ia,ib,L) in enumerate(TR.SEG):
        q=S[ia:ib+1];el=elev(q[:,0],q[:,1])
        for lo,hi in [t[:2] for t in TR.TUNNELS]+TR.FLAT:
            lo-=6;hi+=6
            if ia<hi and ib>lo: i0,i1=max(0,lo-ia),min(len(el)-1,hi-ia);el[i0:i1+1]=np.linspace(el[max(0,i0-3)],el[min(len(el)-1,i1+3)],i1-i0+1)
        el=smooth(median_filter(el,9),14)
        if prev is None: dx=-q[0];dy=-el[0]
        else:
            h0,h1=ang(prev[0]),ang(ia);dh=(h1-h0+np.pi)%(2*np.pi)-np.pi;m=prev[1];t=(np.arange(m)+.5)/m;w=t*t*(3-2*t);hh=h0+dh*w;c=prev[3]+np.cumsum(np.c_[np.cos(hh),np.sin(hh)],axis=0);gr1=(el[20]-el[0])/20;ce=prev[4]+np.cumsum(prev[2]+(gr1-prev[2])*w)
            X.append(c);E.append(ce);src.append(prev[0]+(ia-prev[0])*w);seg.append(np.full(m,-n));dx=c[-1]+[np.cos(h1),np.sin(h1)]-q[0];dy=ce[-1]+gr1-el[0];say(f'join to {g}: turns {np.degrees(dh):.0f} degrees over {m} m')
        X.append(q+dx);E.append(el+dy);src.append(np.arange(ia,ib+1.));seg.append(np.full(ib-ia+1,n+1));off.append([g,*dx,dy,ia,ib]);prev=(ib,L,(el[-1]-el[-21])/20,(q+dx)[-1],(el+dy)[-1])
    X,E,src,seg=np.vstack(X),np.concatenate(E),np.concatenate(src),np.concatenate(seg);d=np.r_[0,np.cumsum(np.hypot(*np.diff(X,axis=0).T))];s=np.arange(int(d[-1]/4)*2+(2 if OPT('BRANCH') else 1) if OPT('BRANCH') else int(d[-1]/2)+1)*2.;f=lambda a:np.interp(s,d,a)
    x,z,y=g1(f(X[:,0]),1.5,mode='nearest'),g1(f(X[:,1]),1.5,mode='nearest'),g1(f(E),5,mode='nearest')
    mv=[-(a.min()+a.max())/2 for a in (x,z,y)]             # the middle of the world is the middle of the road: numbers are stored in small whole steps
    for o in off: o[1]+=mv[0];o[2]+=mv[1];o[3]+=mv[2]
    return s,x+mv[0],z+mv[1],y+mv[2],f(src),f(seg),off
s,x,z,y,src,seg,off=lay();N1=N=len(s);HW,SH=TR.HW,TR.SH;START=60.
fz=lambda r:float(np.interp(r,src[:N1],s[:N1]));FORK=None
def side_road():                                  # a second route: leaves the main road, turns one corner, and comes back. Its rows follow the main road's
    global s,x,z,y,src,seg,N,FORK
    B=TR.BRANCH;o=np.array(off[0][1:3]);a,c,b=[np.array(B[k])+o for k in ('start','corner','end')];ia,ib=[int(np.hypot(x-q[0],z-q[1]).argmin()) for q in (a,b)];a,b=np.array([x[ia],z[ia]]),np.array([x[ib],z[ib]])
    u1,u2=(c-a)/np.hypot(*(c-a)),(b-c)/np.hypot(*(b-c));n1,n2=[np.array([-q[1],q[0]]) for q in (u1,u2)];sg=np.sign(u1[0]*u2[1]-u1[1]*u2[0]);R=B['r'];p1,p2=c-u1*R,c+u2*R;ce=p1+n1*sg*R;t=np.linspace(0,np.pi/2,40);arc=ce+R*(np.cos(t)[:,None]*(-n1*sg)+np.sin(t)[:,None]*u1)
    if 'sway' in B:                               # or it cuts straight across to the far end, swaying a little on the way: (metres each way, half waves)
        A_,k_=B['sway'];L_=np.hypot(*(b-a));u_=np.linspace(0,1,1500);d_=(b-a)/L_;arc=a+np.outer(u_*L_,d_)+np.outer(A_*np.sin(k_*np.pi*u_)*ss((np.minimum(u_,1-u_)*L_-40)/600),[-d_[1],d_[0]])
    q,_=resample(np.vstack([a,arc,b]),2.);q=q[:len(q)];e=smooth(median_filter(elev(q[:,0]-o[0],q[:,1]-o[1])+off[0][3],9),7);w=np.arange(len(q))*2.
    for i,k in ((ia,w),(ib,w[::-1])): m=ss(k/70);e=y[i]*(1-m)+e*m
    FORK=[float(s[ia]),float(s[ib])];n=len(q);s=np.r_[s,s[-1]+2+np.arange(n)*2.];x=np.r_[x,g1(q[:,0],1.5,mode='nearest')];z=np.r_[z,g1(q[:,1],1.5,mode='nearest')];y=np.r_[y,e];src=np.r_[src,np.full(n,-1000.)];seg=np.r_[seg,np.ones(n)];N=len(s);say('second route',2*n,'m long')
if OPT('BRANCH'): side_road()
N2=N
def natural(X,Z,extra=False):
    X=np.asarray(X,float).ravel();Z=np.asarray(Z,float).ravel()
    if len(off)==1: g,dx,dz,dy,_,_=off[0];R=elev(X-dx,Z-dz);H=R+dy
    else:
        D=np.array([t.query(np.c_[X,Z])[0] for t in segtrees]);W=(1/(D+20))**6;W/=W.sum(0);W[W<.004]=0;W/=W.sum(0);H=np.zeros(len(X));R=np.zeros(len(X))
        for n,(g,dx,dz,dy,_,_) in enumerate(off):
            m=W[n]>0
            if m.any(): e=elev(X[m]-dx,Z[m]-dz);H[m]+=W[n][m]*(e+dy);R[m]+=W[n][m]*e
    return (H,R) if extra else H
def field_road():                                 # a third route: an old grass road that leaves and rejoins at a slant, on the lie of the land
    global s,x,z,y,src,seg,N,FIELD,segtrees
    B=TR.FIELD;segtrees=[cKDTree(S[a:b+1]+np.array([dx,dz])) for g,dx,dz,dy,a,b in off];ia,ib=[int(round(B[k]/2)) for k in 'ab'];t=lambda i,o:np.array([x[i+2]-x[i-2],z[i+2]-z[i-2]])/np.hypot(x[i+2]-x[i-2],z[i+2]-z[i-2])@np.array([[np.cos(o),np.sin(o)],[-np.sin(o),np.cos(o)]])
    p0,p1=np.array([x[ia],z[ia]]),np.array([x[ib],z[ib]]);t0,t1=t(ia,np.radians(B['out'])),t(ib,-np.radians(B['back']));L_=np.hypot(*(p1-p0))*B['pull'];u_=np.linspace(0,1,1500)[:,None];q=(2*u_**3-3*u_**2+1)*p0+(u_**3-2*u_**2+u_)*t0*L_+(3*u_**2-2*u_**3)*p1+(u_**3-u_**2)*t1*L_
    q,_=resample(q,2.);e=smooth(median_filter(natural(*q.T),9),9);w,mi=cKDTree(np.c_[x[:N1],z[:N1]]).query(q);m=ss((w-7)/26);e=y[mi]*(1-m)+e*m;n=len(q)
    hh=np.unwrap(np.arctan2(*np.gradient(q,axis=0).T[::-1]));print('third route',2*n,'m instead of',B['b']-B['a'],'tightest',round(2/np.abs(np.gradient(hh)).max()),'m')
    FIELD=[float(B['a']),float(B['b'])];s=np.r_[s,s[-1]+2+np.arange(n)*2.];x=np.r_[x,q[:,0]];z=np.r_[z,q[:,1]];y=np.r_[y,e];src=np.r_[src,np.full(n,-1000.)];seg=np.r_[seg,np.ones(n)];N=len(s)
FIELD=None
if OPT('FIELD'): field_road()
HILL=np.zeros(N)                                  # rolling hills on a flat road: (metres along, height, half length). The land beside the road rises with them
ENDS=[0,N1*2.,N2*2.,1e9]
for l_,s0_,s9_ in ((OPT('HILLS',[]),0.,N1*2.),(OPT('HILLS2',[]),N1*2.,N2*2.),(OPT('HILLS3',[]),N2*2.,1e9)):
    for c_,h_,w_ in l_: q_=np.clip((s-s0_-c_)/w_,-1,1);HILL+=np.where((s>=s0_)&(s<s9_),h_*(.5+.5*np.cos(np.pi*q_)),0)
if FIELD: w_,mi_=cKDTree(np.c_[x[:N1],z[:N1]]).query(np.c_[x[N2:],z[N2:]]);HILL[N2:]+=HILL[mi_]*(1-ss((w_-60)/240))
y=y+HILL
def per(f,*a):                                    # run something along each route on its own, so nothing smooths across the gap between them
    return np.concatenate([f(*[q[i:j] for q in a]) for i,j in ((0,N1),(N1,N2),(N2,N)) if j>i])
tx,tz=per(lambda q:np.gradient(q,2),x),per(lambda q:np.gradient(q,2),z);L=np.hypot(tx,tz);tx/=L;tz/=L;nx,nz=-tz,tx                                  # n points right of travel
h=per(np.unwrap,np.arctan2(tz,tx));k=per(lambda q:g1(np.gradient(q)/2,2),h);sh=np.full(N,SH);bank=np.clip(per(lambda q:g1(q,4),k)*-1.6,-.06,.06)
fin=fz(TR.FINISH);tree=cKDTree(np.c_[x,z]);segtrees=[cKDTree(S[a:b+1]+np.array([dx,dz])) for g,dx,dz,dy,a,b in off]
if N2>N1: segtrees[0]=cKDTree(np.vstack([segtrees[0].data,np.c_[x[N1:N2],z[N1:N2]]]))
say('road',s[-1],'m, race',round((fin-START)/1609.34,2),'mi, climbs',round(float(y[int(fin/2)]-y[30])),'m, x',x.min().round(),x.max().round(),'z',z.min().round(),z.max().round(),'y',y.min().round(),y.max().round())
m=[(round(float(np.hypot(x[i]-x[j],z[i]-z[j])),1),int(s[i]),int(s[j]),round(float(y[j]-y[i]),1)) for i in range(0,N,3) for j in tree.query_ball_point([x[i],z[i]],32) if j-i>45 and j<N1];say('closest passes (apart, road m, road m, height)',[q for q in sorted(m) if q[0]<24 or abs(q[3])>20][:6])
gr_=per(lambda q:np.gradient(q,2),y);ks=per(lambda q:g1(np.gradient(q)/2,1.5),h);v=np.minimum(np.sqrt(1.5*9.81/np.maximum(abs(ks),1e-5)),70.);v[30]=.1
for i in range(30,N-1): v[i+1]=min(v[i+1],np.sqrt(max(.01,v[i]**2+4*(min(8.3,500/max(v[i],8))-500/71.6**3*v[i]**2-7.85*gr_[i]))))
for i in range(N-2,30,-1): v[i]=min(v[i],np.sqrt(v[i+1]**2+44))
say('good run, about',round(float((2/np.maximum(v[31:int(fin/2)],.5)).sum())),'s (the first road gives 147 by the same sum)')
def local(X,Z): d,i=tree.query(np.c_[X,Z]);sd=(X-x[i])*nx[i]+(Z-z[i])*nz[i];return d,i,np.where(sd<0,-d,d)
_rg=np.random.default_rng(91).random((4,64,64));_c=np.c_[x,z,per(lambda q:g1(q,60),y)][::60]
def _vn(X,Z,sc,q): return mc(_rg[q],[(Z/sc)%63,(X/sc)%63],order=1,mode='wrap')
def ridges(X,Z): return sum(w*(1-np.abs(2*_vn(X+31*q,Z-17*q,sc,q)-1)) for q,(sc,w) in enumerate(((230,.5),(104,.27),(47,.15),(23,.08))))-.62
def taller(X,Z,H,a):                              # far peaks stand a little taller and rougher than life, so they show over the near hills
    m=np.flatnonzero(a>150)
    for p in range(0,len(m),200000):
        q=m[p:p+200000];w=1/((X[q,None]-_c[:,0])**2+(Z[q,None]-_c[:,1])**2+4e4)**2;b=(w*_c[:,2]).sum(1)/w.sum(1);r_=H[q]-b;w=ss((a[q]-180)/620);H[q]=b+r_*(1+TR.TALL*w*(r_>0))+ridges(X[q],Z[q])*TR.RIDGE*ss((a[q]-260)/420)*np.clip((r_-40)/260,0,1)
    return H
def ground(X,Z,extra=False):
    X=np.asarray(X,float).ravel();Z=np.asarray(Z,float).ravel();H,R=natural(X,Z,True);d,i,sd=local(X,Z);E=HW+sh[i];a=np.abs(sd);yr=y[i]+bank[i]*np.clip(sd,-E,E)
    if HILL.any(): H=H+HILL[i]*(1-ss((a-60)/240))
    far=np.where(a<60,ss((a-E)/np.where(H>yr,2.4,1.6)),1);out=taller(X,Z,yr*(1-far)+H*far,a);return (out,R,d,i,sd) if extra else out
# ---- edges: rock wall or drop, on each side, every 2 m
edge={};prof=np.zeros((N,33))
for j,o in enumerate(np.arange(-16,17,1.)): prof[:,j]=ground(x+nx*o,z+nz*o)-y
mild=np.zeros(N,bool)
for a,b in TR.NOCLIFF: mild|=(src>a)&(src<b)
for name,sg in (('L',-1),('R',1)):
    wall=np.full(N,99.);drop=np.full(N,99.)
    for o in np.arange(0,17,.5)[::-1]:
        if o<HW+.6: continue
        X,Z=x+sg*nx*o,z+sg*nz*o;dh=ground(X,Z)-(y+bank*sg*min(o,HW+SH));dd,ii=tree.query(np.c_[X,Z]);own=np.abs(ii-np.arange(N))*2<=o*3+6;wall[own&(dh>1.1)]=o;drop[own&(dh<-1.4)]=o
    far_=np.minimum(drop,16)+7;deep=(ground(x+sg*nx*far_,z+sg*nz*far_)-y<-4.2)&~mild;drop=np.where(deep,drop,99.);first=np.minimum(wall,drop);dist=np.where(first>16,16,first)
    if OPT('OPEN'): first=np.full(N,99.);dist=TR.OPEN(src)
    kind=median_filter(np.where(first>16,0,np.where(drop<wall,2,1)).astype(float),9).astype(int);dist=np.maximum(per(lambda q:g1(minimum_filter1d(median_filter(q,5),3),1.5),dist),HW+.7);edge[name]=(dist,kind);say(name,'open/wall/drop share',[round(float((kind==q).mean()),2) for q in (0,1,2)])
TUN=[(fz(a),fz(b),w,hh) for a,b,w,hh in TR.TUNNELS]
for a,b,w,_ in TUN:                                # the rock closes in over the last 14 m
    m=(s>=a-14)&(s<=b+14);t=ss(1-np.maximum(a-s,s-b)/14)[m]
    for n in 'LR': edge[n][0][m]=np.minimum(edge[n][0][m],16)*(1-t)*0+(HW+1.6)*(1-t)+w*t;edge[n][1][m]=1
GW=[]                                             # low stone guard walls along part of the drop
if TR.WALLS:
    r=np.random.default_rng(4).random(400);nn=np.interp(s/46,np.arange(400),r);want=nn<np.quantile(nn,TR.WALLS['share'])
    for a,b in TR.WALLS['always']: want|=(src>=a)&(src<=b)
    for n,sg in (('L',-1),('R',1)):
        m=want&(edge[n][1]==2);m=median_filter(m.astype(int),7)>0
        for a,b in TR.WALLS['always']: m|=(src>=a)&(src<=b)&(minimum_filter1d(-(edge[n][1]==2).astype(int),31)<0)
        i=0
        while i<N:
            if not m[i]: i+=1;continue
            j=i
            while j+1<N and m[j+1]: j+=1
            if j-i>7: GW.append([int(s[i]),int(s[j]),sg]);edge[n][0][i:j+1]=HW+.62;edge[n][1][i:j+1]=1
            i=j+1
    say('guard walls',len(GW),'pieces,',sum(b-a for a,b,_ in GW),'m; open drop left',round(float(((edge['L'][1]==2)|(edge['R'][1]==2)).mean()),2))
say('tunnels',[[round(v,1) for v in t] for t in TUN])
# ---- terrain points: rows beside the road, then fewer with distance
rng=np.random.default_rng(7);pts=[];cell={}
def add(Q,r):
    for p in Q:
        c=(int(p[0]//8),int(p[1]//8));ok=True
        for a in (-1,0,1):
            for b in (-1,0,1):
                for q in cell.get((c[0]+a,c[1]+b),()):
                    if (q[0]-p[0])**2+(q[1]-p[1])**2<min(r,q[2])**2: ok=False;break
                if not ok: break
            if not ok: break
        if ok: cell.setdefault(c,[]).append((p[0],p[1],r));pts.append(p)
add(np.c_[x[::2],z[::2]],1.)
for o,step in [(-.7,4),(0,4),(.9,4),(2.4,4),(4.5,6),(8,6),(12,8),(18,10),(26,14),(37,18),(52,26)]:
    ii=np.arange(0,N,step//2)
    for sg in (-1,1):
        w=HW+sh[ii]+o;X=x[ii]+sg*nx[ii]*w;Z=z[ii]+sg*nz[ii]*w
        if o>4: j=rng.normal(0,o*.05,(2,len(ii)));X=X+j[0];Z=Z+j[1]
        d,_=tree.query(np.c_[X,Z]);m=d>w*.93-.05;add(np.c_[X,Z][m],step*.42 if o>1 else 1.1)
say('beside the road',len(pts))
def way(w,n): return np.array([[(nodes[q]['lon']-LON0)*KX,-(nodes[q]['lat']-LAT0)*KY] for q in w['nodes'] if q in nodes])+np.array(off[n][1:3])
def above(rm,sg,up):                              # the mapped stream that meets the road here, from the road up the hill
    i=int(round(fz(rm)/2));best=None
    for w in ways.values():
        if 'waterway' not in w.get('tags',{}): continue
        for n in range(len(off)):
            p=way(w,n)
            if len(p)<2: continue
            p=resample(p,2.5)[0];d=np.hypot(p[:,0]-x[i],p[:,1]-z[i])
            if d.min()>22: continue
            j=d.argmin();run=[]
            for q in (p[j:],p[j::-1]):
                q=q[:int(up/2.5)];rd,_,sd=local(*q.T);q=q[(sd*sg>0)&(rd>HW+SH+1.2)]
                if len(q)>len(run): run=q
            if len(run)>8 and (best is None or len(run)>len(best)): best=run
    return best[::-1] if best is not None else None
PF=[(above(r_,sg,up),wd,s[int(round(fz(r_)/2))]) for r_,sg,up,wd in TR.FALLS];say('falls on mapped streams',[None if p is None else len(p) for p,_,_ in PF]);PF=[q for q in PF if q[0] is not None]
RIV=[]                                            # (kind, half width, points x z, water height)
def river(w,n,kind,hw_,keep=9,reach=300,step=5.):
    p=way(w,n)
    if len(p)<2 or np.hypot(*np.diff(p,axis=0).T).sum()<30: return
    p,_=resample(p,step);d=np.array([t.query(p)[0] for t in segtrees]);ok=(d.argmin(0)==n)&(d[n]<reach)&(tree.query(p)[0]>keep)
    for f_,wd,_ in PF: ok&=cKDTree(f_).query(p)[0]>11
    rd,ri_=tree.query(p);ok&=~((rd<30)&(natural(*p.T)>y[ri_]+1.5))      # above the road a small creek stops behind the top of the cut
    if ok.sum()<6: return
    H=g1(natural(p[:,0],p[:,1]),1.5)
    if H[0]<H[-1]: p,H,ok=p[::-1],H[::-1],ok[::-1]
    H=np.minimum.accumulate(H);q=0
    while q<len(ok):
        if not ok[q]: q+=1;continue
        e=q
        while e<len(ok) and ok[e]: e+=1
        if e-q>5: RIV.append((kind,hw_,p[q:e],H[q:e]))
        q=e
if TR.RIVERS=='near':
    for w in ways.values():
        if w.get('tags',{}).get('waterway') in('stream','river'):
            for n in range(len(off)): river(w,n,0 if w['tags']['waterway']=='river' else 2,4.5 if w['tags']['waterway']=='river' else 1.5)
CEN=[];BED=[]
for kind,w_,p,H in RIV:
    t_=np.gradient(p,axis=0);t_/=np.hypot(*t_.T)[:,None]+1e-9;n_=np.c_[-t_[:,1],t_[:,0]];n0=len(pts);add(p[::2],1.5);CEN+=list(range(n0,len(pts)))
    for sg in (-1,1): add((p+n_*sg*w_)[::2],1.3);add((p+n_*sg*(w_+1.9))[::2],1.5)
LK=[]
for typ,i_,n in TR.LAKES:
    w=dict(nodes=chain(ways,[m['ref'] for m in rels[i_]['members'] if m['role']=='outer'],False)) if typ=='relation' else ways[i_];p=way(w,n);pa=Path(p);g_=np.meshgrid(np.arange(p[:,0].min(),p[:,0].max(),9),np.arange(p[:,1].min(),p[:,1].max(),9));q_=np.c_[g_[0].ravel(),g_[1].ravel()]
    rim=resample(np.vstack([p,p[:1]]),5.)[0];n0=len(pts);add(q_[pa.contains_points(q_)&(cKDTree(rim).query(q_)[0]>4)],4.);BED.append((list(range(n0,len(pts))),float(np.median(natural(*p.T)))));add(rim,1.5);LK.append((p,BED[-1][1]-.12));say('lake',len(p),'points,',round(float(tree.query(p)[0].min())),'m from the road')
CUT=[(p,H,w_) for _,w_,p,H in RIV]                 # beds pressed into the land, so the water lies in them
FALL=[]                                           # falling water: points from the top down
def fall(p,wd,road): n0=len(pts);t_=np.gradient(p,axis=0);t_/=np.hypot(*t_.T)[:,None]+1e-9;n_=np.c_[-t_[:,1],t_[:,0]];H=np.minimum.accumulate(natural(*p.T));add(p,1.);[add(p+n_*q,1.) for q in (wd,-wd,wd+2.6,-wd-2.6)];FALL.append((p,wd,road));CUT.append((p,H,wd))
for p,wd,road in PF: fall(np.c_[smooth(p[:,0],1.5),smooth(p[:,1],1.5)],wd,road)
for (la,lo),r,wd in TR.FARFALLS:
    n=len(off)-1;c=np.array([(lo-LON0)*KX,-(la-LAT0)*KY])+np.array(off[n][1:3]);best=None
    for w in ways.values():
        if 'waterway' in w.get('tags',{}):
            p=way(w,n)
            if len(p)>1 and np.hypot(*(resample(p,5.)[0]-c).T).min()<(best or (45,))[0]: p=resample(p,5.)[0];best=(np.hypot(*(p-c).T).min(),p)
    p=best[1];p=p[np.hypot(*(p-c).T)<r];H=natural(*p.T);p=p if H[0]>H[-1] else p[::-1];g_=np.gradient(smooth(np.sort(H)[::-1],2));q=np.argmin(g_);say('far falls: drop',round(float(H.max()-H.min())),'m, steepest',round(float(-g_.min()/5),2),'away',round(float(tree.query(p)[0].min())));fall(p[max(0,q-24):q+24],wd,None)
say('water pieces',len(RIV),'falls',len(FALL),'points',len(pts))
SP=TR.SPAN;B=(x.min()-SP,x.max()+SP,z.min()-SP,z.max()+SP)
def grid_(st,lo,hi):
    b=[max(B[0],x.min()-hi),min(B[1],x.max()+hi),max(B[2],z.min()-hi),min(B[3],z.max()+hi)];a,c=np.meshgrid(np.arange(b[0],b[1],st),np.arange(b[2],b[3],st));p=np.c_[a.ravel(),c.ravel()]+rng.uniform(-.3,.3,(a.size,2))*st;d=tree.query(p)[0];return p[(d>lo)&(d<hi)]
pts=np.vstack([np.array(pts),grid_(38,75,200),grid_(80,200,600),grid_(170,600,1500),grid_(330,1500,9000),[[B[0],B[2]],[B[0],B[3]],[B[1],B[2]],[B[1],B[3]]]]);say('start points',len(pts))
cand=np.vstack([grid_(5,9,60),grid_(9,60,140),grid_(16,140,400),grid_(28,400,1200),grid_(50,1200,2600),grid_(110,2600,9000)]);cz=ground(*cand.T);cd=tree.query(cand)[0];pz=ground(*pts.T);say('candidates',len(cand))
CAP=TR.__dict__.get('POINTS',58000)
for r in range(9):                                # add points where the shape is most wrong as seen from the road
    tri=Delaunay(pts);sx=tri.find_simplex(cand);f=LinearNDInterpolator(tri,pz)(cand);e=np.abs(np.nan_to_num(f-cz,nan=0))/(cd+25);e[sx<0]=0;o=np.lexsort((-e,sx));first=np.r_[True,sx[o][1:]!=sx[o][:-1]];pick=o[first];pick=pick[e[pick]>.010];pick=pick[np.argsort(-e[pick])][:min(5000,max(0,CAP-len(pts)))]
    if len(pick)<200: break
    pts=np.vstack([pts,cand[pick]]);pz=np.r_[pz,cz[pick]];keep=np.ones(len(cand),bool);keep[pick]=False;cand,cz,cd=cand[keep],cz[keep],cd[keep];say('round',r,'total',len(pts),'worst',round(float(e.max()),3))
Y,realh,D,I,SD=ground(*pts.T,extra=True);Y=Y.copy();Y[(np.abs(SD)<HW+sh[I]-.3)&(I<N2)]-=.45
if FIELD: Y[(I>=N2)&(cKDTree(np.c_[x[:N2],z[:N2]]).query(pts)[0]<HW+SH-.3)]-=.45
for p,H,w_ in CUT:
    t_=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))];q=np.arange(0,t_[-1],.7);d_,j_=cKDTree(np.c_[np.interp(q,t_,p[:,0]),np.interp(q,t_,p[:,1])]).query(pts);m=(d_<w_+.5)&(D>HW+SH+1.);Y[m]=np.interp(q,t_,H)[j_[m]]-.45
for b,lv in BED: Y[np.array(b,int)]=lv-1.6
tri=Delaunay(pts).simplices;p=pts[tri];ar=(p[:,1,0]-p[:,0,0])*(p[:,2,1]-p[:,0,1])-(p[:,1,1]-p[:,0,1])*(p[:,2,0]-p[:,0,0]);tri[ar>0]=tri[ar>0][:,[0,2,1]]
rim=(pts[:,0]<B[0]+130)|(pts[:,0]>B[1]-130)|(pts[:,1]<B[2]+130)|(pts[:,1]>B[3]-130);tri=tri[~rim[tri].all(1)];say('triangles',len(tri))
# ---- light
az,el_=np.radians(TR.SUN_AZ),np.radians(TR.SUN_EL);sun=np.array([np.sin(az)*np.cos(el_),np.sin(el_),-np.cos(az)*np.cos(el_)])
def raster(x0,x1,z0,z1,st):
    a,b=np.meshgrid(np.arange(x0,x1,st),np.arange(z0,z1,st));o=np.zeros(a.size);X,Z=a.ravel(),b.ravel()
    for q in range(0,a.size,400000): o[q:q+400000]=ground(X[q:q+400000],Z[q:q+400000])
    return o.reshape(a.shape)
F0=(x.min()-300,x.max()+300,z.min()-300,z.max()+300,4.);RF=raster(*F0);C0=(B[0]-1500,B[1]+1500,B[2]-1500,B[3]+1500,28.);RC=raster(*C0);say('rasters',RF.shape,RC.shape)
def hq(X,Z):
    c=mc(RC,[(Z-C0[2])/C0[4],(X-C0[0])/C0[4]],order=1,mode='nearest');m=(X>F0[0]+8)&(X<F0[1]-12)&(Z>F0[2]+8)&(Z<F0[3]-12)
    if m.any(): c[m]=mc(RF,[(Z[m]-F0[2])/F0[4],(X[m]-F0[0])/F0[4]],order=1)
    return c
def light(X,Y_,Z,lift=1.2):
    vis=np.ones(len(X));t=6.
    while t<3800: g=Y_+lift+sun[1]*t-hq(X+sun[0]*t,Z+sun[2]*t);vis=np.minimum(vis,np.clip(g/(t*.035+.6)+.5,0,1));t=t*1.13+2
    sky=np.zeros(len(X))
    for a in np.arange(8)*np.pi/4:
        hor=np.zeros(len(X))
        for r in (8,16,32,70,150,330,700): hor=np.maximum(hor,(hq(X+np.cos(a)*r,Z+np.sin(a)*r)-Y_-lift)/r)
        sky+=1-hor/np.sqrt(1+hor**2)
    return vis,sky/8
V=np.c_[pts[:,0],Y,pts[:,1]];fn=np.cross(V[tri[:,1]]-V[tri[:,0]],V[tri[:,2]]-V[tri[:,0]]);nm=np.zeros_like(V)
for q in range(3): np.add.at(nm,tri[:,q],fn)
nm/=np.maximum(np.linalg.norm(nm,axis=1),1e-9)[:,None];nm*=np.sign(nm[:,1:2]+1e-9);vis,sky=light(V[:,0],np.where(np.abs(SD)<8,y[I],V[:,1]),V[:,2]);ndl=np.clip(nm@sun,0,1);sI=s[I];say('light',vis.mean().round(2),sky.mean().round(2))
for a,b,w,_ in TUN: m_=(sI>a-1)&(sI<b+1)&(np.abs(SD)<w+2.6);vis[m_]=0;sky[m_]*=.35
# ---- buildings from the map
def rect(p):
    c=p.mean(0);e=np.diff(np.vstack([p,p[:1]]),axis=0);k_=np.argmax(np.hypot(*e.T));a=np.arctan2(e[k_,1],e[k_,0]);R=np.array([[np.cos(a),np.sin(a)],[-np.sin(a),np.cos(a)]]);q=(p-c)@R.T;lo,hi=q.min(0),q.max(0);return c+((lo+hi)/2)@R,hi-lo,a
BLD=[];reach,what=TR.BUILD
for w in ways.values():
    if 'building' not in w.get('tags',{}): continue
    p=way(w,0)
    if len(p)<4: continue
    c,sz,a=rect(p)
    for n in range(len(off)):
        c2=c+np.array(off[n][1:3])-np.array(off[0][1:3]);ds=np.array([t.query(c2)[0] for t in segtrees])
        if ds[n]>reach or ds.argmin()!=n or tree.query(c2)[0]<max(sz)/2+6 or not 0<tree.query(c2)[1]<N-1: continue
        BLD.append((c2[0],float(ground(c2[:1],c2[1:])[0]),c2[1],max(sz[0],4),max(sz[1],4),3.2 if max(sz)<14 else 4.6 if max(sz)<30 else 7,a,what(w,w['tags'],c2,max(sz))))
BLD=[q for q in BLD if q[7]>=0];BLD=np.array(BLD).reshape(-1,8);BT=cKDTree(BLD[:,[0,2]] if len(BLD) else [[1e6,1e6]]);say('buildings',len(BLD))
def noise(X,Z,sc,sd): return mc(np.random.default_rng(sd).random((97,97)),[(Z/sc)%96,(X/sc)%96],order=1,mode='wrap')
def fbm(X,Z,sc,sd): return noise(X,Z,sc,sd)*.5+noise(X,Z,sc/2.1,sd+1)*.3+noise(X,Z,sc/4.7,sd+2)*.2
RKp=[(Path(way(w,n)),n) for w in TR.rock_ways(ways) for n in range(len(off)) if len(w['nodes'])>3 and segtrees[n].query(way(w,n).mean(0))[0]<1500]
def rock(X,Z):
    o=np.zeros(len(X),bool);q=np.c_[X,Z]
    for p,_ in RKp:
        lo,hi=p.vertices.min(0),p.vertices.max(0);m=(q>=lo).all(1)&(q<=hi).all(1)
        if m.any(): i=np.flatnonzero(m);o[i[p.contains_points(q[i])]]=True
    return o.astype(float)
say('bare rock areas on the map',len(RKp));forest=lambda X,Z,rh,sl,D,i:TR.forest(fbm(X,Z,170,3),fbm(X,Z,240,11),rh,sl,D,s[i],rock(X,Z))
def mix(a,b,t): t=np.clip(t,0,1);return a*(1-t[:,None])+np.asarray(b,float)*t[:,None]
slope=np.degrees(np.arccos(np.clip(nm[:,1],0,1)));den,asp=forest(V[:,0],V[:,2],realh,slope,D,I);den=den*np.clip((BT.query(V[:,[0,2]])[0]-9)/26,0,1)
col=np.clip(TR.colour(types.SimpleNamespace(mix=mix,n1=fbm(V[:,0],V[:,2],60,21),n2=fbm(V[:,0],V[:,2],14,31),realh=realh,slope=slope,D=D,den=den,nm=nm,bd=BT.query(V[:,[0,2]])[0],X=V[:,0]-off[0][1],Z=V[:,2]-off[0][2],rock=rock(V[:,0],V[:,2]),gravel=np.clip(1-(D-(HW+sh[I]))/2.2,0,1)*(I<N2))),0,1);lum=ndl*vis
ri=np.arange(0,N,2);rl=np.zeros((len(ri),5))
for j,o in enumerate((-4.6,-2.3,0,2.3,4.6)): rl[:,j]=light(x[ri]+nx[ri]*o,y[ri],z[ri]+nz[ri]*o,1.0)[0]
# ---- the needles: a stone finger on every real rock point the survey shows, taller where the real ones are famous
SPI=np.zeros((0,8))
if TR.SPIRES:
    C=[]
    for lim,st,sg,win,mn in ((190,1.,9,7,1.7),(1500,4.,30,9,5.)):
        a,b=np.meshgrid(np.arange(x.min()-lim,x.max()+lim,st),np.arange(z.min()-lim,z.max()+lim,st));X,Z=a.ravel(),b.ravel();d=tree.query(np.c_[X,Z],distance_upper_bound=lim+40)[0];m=np.isfinite(d);H=np.full(a.size,np.nan);q=np.flatnonzero(m)
        for i in range(0,len(q),400000): H[q[i:i+400000]]=natural(X[q[i:i+400000]],Z[q[i:i+400000]])
        H=H.reshape(a.shape);H0=np.where(np.isnan(H),np.nanmean(H),H);ok=(~np.isnan(H)).astype(float);G=gaussian_filter(H0*ok,sg/st)/np.maximum(gaussian_filter(ok,sg/st),1e-3);pr=np.where(ok>0,H0-G,0);pk=(pr==maximum_filter(pr,win))&(pr>mn);i=np.flatnonzero(pk.ravel());d=d[i]
        g=d<lim if st<2 else (d>=190)&(d<lim);i=i[g];C.append(np.c_[X[i],Z[i],pr.ravel()[i],d[g],np.full(len(i),st)]);say('rock points',len(i))
    r=np.random.default_rng(5);out=[]
    for c,cap in zip(C,(TR.SPIRES['near'],TR.SPIRES['far'])):
        rd,ii=tree.query(c[:,:2]);q=src[ii];bo=np.ones(len(c))
        for a,b,f in TR.SPIRES['tall']: bo=np.where((q>a)&(q<b)&(rd<240),np.maximum(bo,f),bo)
        near=c[:,4]<2;o=np.argsort(-c[:,2]*bo*(1.6 if near[0] else 1)/(1+rd/(130 if near[0] else 900)))[:cap]
        for j in o:
            if near[j]: rad=np.clip(.75+c[j,2]*.17,.8,2.6)*r.uniform(.8,1.25);hh=min(26,(c[j,2]*.7+r.uniform(1.2,4.6))*bo[j])
            else: rad=np.clip(c[j,2]*.30,2.5,9)*r.uniform(.8,1.2);hh=min(r.uniform(26,40),c[j,2]*r.uniform(.5,1.1)+r.uniform(4,12))
            if rd[j]<HW+SH+2.2+rad*1.25: continue
            out.append((c[j,0],c[j,1],rad,hh,ii[j]*2.,r.random(),rd[j]))
            if near[j] and bo[j]>1.2:
                for _ in range(r.integers(1,4)):      # they stand in rows
                    a=.6+r.normal(0,.35);w=rad*r.uniform(1.4,2.4);X,Z=c[j,0]+np.cos(a)*w*r.choice([-1,1]),c[j,1]+np.sin(a)*w*r.choice([-1,1]);d2,i2=tree.query([X,Z])
                    if d2>HW+SH+2.4+rad: out.append((X,Z,rad*r.uniform(.6,.95),hh*r.uniform(.5,.95),i2*2.,r.random(),d2))
    q=np.array(out);gy=ground(q[:,0],q[:,1]);v_=light(q[:,0],gy+q[:,3]*.6,q[:,1],1.)[0];SPI=np.c_[q[:,0],gy,q[:,1],q[:,2:6],v_][np.argsort(q[:,4])];say('needles',len(SPI),'tallest',round(float(q[:,3].max())),'m')
ST=cKDTree(SPI[:,[0,2]]) if len(SPI) else None
# ---- trees
tr=[]
def trees(st,lo,hi,sd,keep):
    r=np.random.default_rng(sd);a,b=np.meshgrid(np.arange(x.min()-hi,x.max()+hi,st),np.arange(z.min()-hi,z.max()+hi,st));X=(a+r.uniform(-.48,.48,a.shape)*st).ravel();Z=(b+r.uniform(-.48,.48,a.shape)*st).ravel();d=tree.query(np.c_[X,Z])[0];m=(d>lo)&(d<hi);X,Z=X[m],Z[m];H,rh,d,i,sd_=ground(X,Z,True)
    e=1.5;sl=np.degrees(np.arctan(np.hypot(ground(X+e,Z)-ground(X-e,Z),ground(X,Z+e)-ground(X,Z-e))/(2*e)));q,a_=forest(X,Z,rh,sl,d,i);ok=(r.random(len(X))<q*keep)&(sl<50)&(d>HW+sh[i]+2.6)&(BT.query(np.c_[X,Z])[0]>9)
    if ST is not None: dd,jj=ST.query(np.c_[X,Z]);ok&=dd>SPI[jj,3]*1.1+.6
    for p,_ in LK: ok&=~Path(p).contains_points(np.c_[X,Z],radius=2)
    for a0,b0,w in TR.CLEAR: ok&=~((src[i]>a0)&(src[i]<b0)&(d<w))
    for p,wd,road in FALL: ok&=cKDTree(p).query(np.c_[X,Z])[0]>wd+3
    for q_ in np.flatnonzero(ok): k_=r.random()<a_[q_];tr.append((X[q_],H[q_]-.25,Z[q_],1 if k_ else 0,r.uniform(.72,1.25)*(1 if k_ else 1.12)*(1-.45*TR.__dict__.get('STUNT',lambda h:0)(rh[q_])),i[q_]*2.,r.random()))
trees(6.0,HW+3,45,5,.8);n0=len(tr);trees(10,45,120,6,.8);n1_=len(tr);trees(17,120,300,8,.75);tr=np.array(tr);tv,_=light(tr[:,0],tr[:,1],tr[:,2],5.);say('trees',n0,n1_-n0,len(tr)-n1_,'second kind',tr[:,3].mean().round(2))
# ---- small stuff: 0 grass, 1 rock, 2 bush
rs=np.random.default_rng(33);SM=[]
def scatter(n,lo,hi,kind,test,size):
    q=rs.uniform(20,s[-1]-20,int(n*s[-1]/1000));i_=(q/2).astype(int);sg=np.where(rs.random(len(q))<.5,-1,1);d=(HW+sh[i_]+lo+(hi-lo)*rs.random(len(q))**1.6)*sg;X=x[i_]+nx[i_]*d;Z=z[i_]+nz[i_]*d;H,rh,dd,ii,sd=ground(X,Z,True);e=.8;sl=np.degrees(np.arctan(np.hypot(ground(X+e,Z)-ground(X-e,Z),ground(X,Z+e)-ground(X,Z-e))/(2*e)));ok=(dd>HW+sh[ii]+lo*.9)&test(sl,X,Z)
    for a,b,*_ in TUN: ok&=~((s[ii]>a-5)&(s[ii]<b+5)&(dd<15))
    SM.append(np.c_[X[ok],H[ok],Z[ok],rs.uniform(*size,ok.sum()),rs.random(ok.sum()),light(X[ok],H[ok],Z[ok],.5)[0],np.full(ok.sum(),kind),s[ii[ok]]])
scatter(TR.SMALL['grass']*1.45,.3,13,0,lambda sl,X,Z:(sl<38)&(fbm(X,Z,16,51)>.40),(.55,1.25));scatter(TR.SMALL['rock'],.5,15,1,lambda sl,X,Z:(sl>14)&(fbm(X,Z,26,61)>.46)|(rs.random(len(sl))<.07),(.18,1.05));scatter(TR.SMALL['bush']*1.9,1.6,15,2,lambda sl,X,Z:(sl<35)&(fbm(X,Z,32,71)>.52),(.6,1.35))
if FIELD:                                         # long grass down the middle and between the ruts and the field
    q=rs.uniform(N2*2+34,s[-1]-34,int(1.5*(N-N2)*2));i_=(q/2).astype(int);d=np.where(rs.random(len(q))<.45,rs.uniform(-.55,.55,len(q)),rs.uniform(1.75,5.4,len(q))*np.where(rs.random(len(q))<.5,-1,1));X=x[i_]+nx[i_]*d;Z=z[i_]+nz[i_]*d;ok=cKDTree(np.c_[x[:N1],z[:N1]]).query(np.c_[X,Z])[0]>HW+SH+1.5;X,Z=X[ok],Z[ok];H=ground(X,Z);SM.append(np.c_[X,H,Z,rs.uniform(.45,1.05,len(X)),rs.random(len(X)),light(X,H,Z,.5)[0],np.zeros(len(X)),q[ok]])
SM=np.vstack(SM);SM=SM[np.argsort(SM[:,7])];say('small things',np.bincount(SM[:,6].astype(int)))
# ---- pack
buf=bytearray();man={}
def put(name,a,dt):
    a=np.asarray(a)
    if dt!='f4':
        a=np.round(a);lo,hi=(np.iinfo(dt).min,np.iinfo(dt).max);assert a.size==0 or (a.min()>=lo and a.max()<=hi) or name=='tsky',(name,a.min(),a.max())
    a=a.astype('i8').astype(dt) if dt!='f4' else a.astype(dt)
    while len(buf)%4: buf.append(0)
    man[name]=[len(buf),a.size,dt];buf.extend(a.tobytes())
u8=lambda a:np.clip(a,0,1)*255
CH=np.where(D[tri].min(1)<130,0,1);cc=V[tri].mean(1);key=np.where(CH==0,(np.floor(cc[:,0]/420)+50)*1000+np.floor(cc[:,2]/420)+50,(np.floor(cc[:,0]/1700)+100)*1e6+(np.floor(cc[:,2]/1700)+100)*1000);uk,ki=np.unique(key,return_inverse=True);vo,io,blocks=[],[],[];vb=ib=0
for q in range(len(uk)): uv,inv=np.unique(tri[ki==q],return_inverse=True);assert len(uv)<65536;vo.append(uv);io.append(inv.ravel());blocks.append([vb,len(uv),ib,inv.size]);vb+=len(uv);ib+=inv.size
vo=np.concatenate(vo);io=np.concatenate(io);say('blocks',len(blocks),'verts',vb,'tris',ib//3)
put('tpos',np.c_[V[vo,0]*4,V[vo,1]*8,V[vo,2]*4].ravel(),'i2');put('tcol',u8(np.c_[col[vo],lum[vo]]).ravel(),'u1');cano=den*np.clip((D-105)/120,0,1)*np.clip((slope-4)/9,.25,1);put('tsky',np.round(np.clip(sky,0,1)*255)[vo]+256*np.round(np.clip(cano,0,1)*15)[vo]+4096*np.round(np.clip(asp*TR.__dict__.get('GOLD',.6),0,1)*7)[vo],'i2');put('tidx',io,'u2')
put('road',np.c_[x,y,z,bank,sh].ravel(),'f4');alt=np.full(N,np.nan);m=np.abs(seg-np.round(seg))<.01;m&=seg>0
al=smooth(np.array(y-HILL),1);
for n,(g,dx,dz,dy,_,_) in enumerate(off): q=m&(np.round(seg)==n+1);alt[q]=al[q]-dy
ok=~np.isnan(alt);alt=np.interp(s,s[ok],alt[ok]);say('real altitude ft, start and finish',alt[30]*3.28084,alt[int(fin/2)]*3.28084);put('alt',alt*3.28084,'u2')
put('edge',np.c_[edge['L'][0]*10,edge['L'][1],edge['R'][0]*10,edge['R'][1]].ravel(),'u1');put('prof',np.clip(prof[::2]*100,-32000,32000).ravel(),'i2');put('rlight',u8(rl).ravel(),'u1')
o=np.argsort(tr[:,5]);tr,tv=tr[o],tv[o];put('trees',np.c_[tr[:,0]*8,tr[:,1]*16,tr[:,2]*8].ravel(),'f4');put('tinfo',np.c_[tr[:,3],tr[:,4]*100,tr[:,6]*255,tv*255].ravel(),'u1');put('ts',tr[:,5]/2,'u2')
bv=light(BLD[:,0],BLD[:,1],BLD[:,2],3.)[0] if len(BLD) else np.zeros(0);put('bld',np.c_[BLD[:,0]*4,BLD[:,1]*8,BLD[:,2]*4,BLD[:,3]*10,BLD[:,4]*10,BLD[:,5]*10,((BLD[:,6]+np.pi)%(2*np.pi)-np.pi)*1000,BLD[:,7]*256+np.round(bv*255)].ravel(),'i2')
put('small',np.c_[SM[:,0]*4,SM[:,1]*8,SM[:,2]*4,SM[:,3]*100,SM[:,4]*255+256*np.round(SM[:,5]*100),SM[:,6],SM[:,7]].ravel(),'i2')
RV=[];rp=[]
T3=LinearNDInterpolator(Delaunay(pts),Y)
for kind,w_,p,H in RIV: H=np.minimum.accumulate(T3(p)+.25);RV.append([kind,w_,len(rp),len(p)]);rp+=list(np.c_[p[:,0]*4,H*8,p[:,1]*4,light(p[:,0],H,p[:,1],1.5)[0]*255])
put('river',np.array(rp).ravel(),'i2')
FV=[];fp=[]
for p,wd,road in FALL: H=T3(p)+.35;H=np.minimum.accumulate(H);FV.append([len(fp),len(p),wd,round(float(road),1) if road is not None else -1]);fp+=list(np.c_[p[:,0]*4,H*8,p[:,1]*4]);say('falls drop',round(float(H[0]-H[-1])),'m')
put('fall',np.array(fp).ravel(),'i2')
lp=[];lk=[]
for p,lv in LK: lk.append([len(lp),len(p),round(lv,2)]);lp+=list(p*4)
put('lake',np.array(lp).ravel(),'i2');put('spire',np.c_[SPI[:,0]*4,SPI[:,1]*8,SPI[:,2]*4,SPI[:,3]*100,SPI[:,4]*50,SPI[:,5],SPI[:,6]*255+256*np.round(SPI[:,7]*100)].ravel(),'i2')
ST_=[];sp_=[];skip={q for o_,_ in (OPT('LINES') or []) for q in o_}|set((OPT('BRANCH') or {}).get('ways',[]))
if OPT('STREETS'):                                # side streets, laid on the land in short steps: x, height, z of both edges
    reach_,widths=TR.STREETS;own_=lambda p:tree.query(p)[0]
    for i_,w in ways.items():
        k_=w.get('tags',{}).get('highway')
        if k_ not in widths or i_ in skip: continue
        p=way(w,0)
        if len(p)<2: continue
        p,_=resample(p,5.);ok=own_(p)<reach_;wd_=widths[k_]/2;q=0
        while q<len(p):
            if not ok[q]: q+=1;continue
            e=q
            while e<len(p) and ok[e]: e+=1
            if e-q>2:
                c=p[q:e];t_=np.gradient(c,axis=0);t_/=np.hypot(*t_.T)[:,None]+1e-9;n_=np.c_[-t_[:,1],t_[:,0]];rows=[]
                for sg in (-1,1): P_=c+n_*sg*wd_;d_,j_,sd_=local(*P_.T);yr=y[j_]+bank[j_]*np.clip(sd_,-HW-SH,HW+SH);H_=T3(P_);H_=np.where(d_<HW+SH+.6,yr-.04,H_+.07);rows.append(np.c_[P_[:,0]*4,H_*50,P_[:,1]*4])
                ST_.append([len(sp_)//6,len(c),0 if w['tags'].get('surface') in('asphalt','paved','concrete') or k_ in('primary','secondary','tertiary') else 1]);sp_+=list(np.c_[rows[0],rows[1]].ravel())
            q=e
    put('street',np.array(sp_),'i2');say('side streets',len(ST_))
meta=dict(n=N,step=2,hw=HW,start=START,finish=round(fin,1),tunnels=[[round(v,1) for v in t] for t in TUN],walls=GW,rivers=RV,falls=FV,lakes=lk,sun=[round(float(v),4) for v in sun],blocks=blocks,man=man)
if FORK: meta.update(n1=N1,fork=FORK)
if FIELD: meta['routes']=[[N1,N2,*FORK],[N2,N,*FIELD]]
if ST_: meta['streets']=ST_
if OPT('MARK'): meta['mark']={k_:[round(float(v),2) for v in (a_+off[0][1],ground([a_+off[0][1]],[b_+off[0][2]])[0],b_+off[0][2])] for k_,(a_,b_) in TR.MARK.items()}
open(OUT,'w').write('// Made by tools/roads/ from OpenStreetMap (road line) and USGS 3DEP (elevation). Do not edit by hand.\nexport const META='+json.dumps(meta,separators=(',',':'))+';\nexport const DATA="'+base64.b64encode(bytes(buf)).decode()+'";\n');say(OUT,os.path.getsize(OUT)//1024,'KB, sent as',len(gzip.compress(open(OUT,'rb').read()))//1024,'KB')
np.savez(WORK+'/built.npz',s=s,x=x,z=z,y=y,src=src,k=k,alt=alt,eL=np.array(edge['L']),eR=np.array(edge['R']))
import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
shd=np.clip(col*(.35*sky[:,None]*np.array([.8,.95,1.25])+.95*lum[:,None]*np.array([1.05,1,.88])),0,1);fig,ax=plt.subplots(1,2,figsize=(20,11))
for a,pad in zip(ax,(2500,250)):
    a.tripcolor(V[:,0],-V[:,2],tri,facecolors=np.zeros(len(tri)));a.collections[0].set_array(None);a.collections[0].set_facecolor(shd[tri].mean(1));a.plot(x,-z,'k-',lw=1.2);a.set_aspect('equal');a.set_xlim(x.min()-pad,x.max()+pad);a.set_ylim(-z.max()-pad,-z.min()+pad)
    for q in range(0,int(s[-1]),500): a.annotate(str(q),(x[q//2],-z[q//2]),fontsize=7,color='r')
plt.tight_layout();plt.savefig(WORK+'/over.png',dpi=55)
