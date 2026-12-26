# Step 6: colour, sunlight, trees, and the final road.js
from bake import *
from scipy.ndimage import map_coordinates as mc, zoom
SUN_AZ,SUN_EL=np.radians(238),np.radians(36)      # afternoon sun from the west-southwest
sun=np.array([np.sin(SUN_AZ)*np.cos(SUN_EL),np.sin(SUN_EL),-np.cos(SUN_AZ)*np.cos(SUN_EL)])   # +x east, +y up, +z south
# height rasters for shadows: fine near the road, coarse far out
def raster(x0,x1,z0,z1,st):
    a,b=np.meshgrid(np.arange(x0,x1,st),np.arange(z0,z1,st));out=np.zeros(a.size);X,Z=a.ravel(),b.ravel()
    for q in range(0,a.size,400000): out[q:q+400000]=ground(X[q:q+400000],Z[q:q+400000])
    return out.reshape(a.shape)
F0=(-1500,900,-600,4500,4.);RF=raster(*F0);C0=(-5200,4600,-4200,8200,28.);RC=raster(*C0);say('rasters',RF.shape,RC.shape)
def hq(X,Z):
    c=mc(RC,[(Z-C0[2])/C0[4],(X-C0[0])/C0[4]],order=1,mode='nearest')
    m=(X>F0[0]+8)&(X<F0[1]-12)&(Z>F0[2]+8)&(Z<F0[3]-12)
    if m.any(): c[m]=mc(RF,[(Z[m]-F0[2])/F0[4],(X[m]-F0[0])/F0[4]],order=1)
    return c
def light(X,Y_,Z,lift=1.2):
    vis=np.ones(len(X));t=6.
    while t<3800:
        g=Y_+lift+sun[1]*t-hq(X+sun[0]*t,Z+sun[2]*t);vis=np.minimum(vis,np.clip(g/(t*.035+.6)+.5,0,1));t*=1.13
        t+=2
    sky=np.zeros(len(X))
    for a in np.arange(8)*np.pi/4:
        hor=np.zeros(len(X))
        for r in (8,16,32,70,150,330,700): hor=np.maximum(hor,(hq(X+np.cos(a)*r,Z+np.sin(a)*r)-Y_-lift)/r)
        sky+=1-hor/np.sqrt(1+hor**2)
    return vis,sky/8
# vertex normals from the mesh
V=np.c_[pts[:,0],Y,pts[:,1]];fn=np.cross(V[tri[:,1]]-V[tri[:,0]],V[tri[:,2]]-V[tri[:,0]]);nm=np.zeros_like(V)
for q in range(3): np.add.at(nm,tri[:,q],fn)
nm/=np.maximum(np.linalg.norm(nm,axis=1),1e-9)[:,None];nm*=np.sign(nm[:,1:2]+1e-9)
vis,sky=light(V[:,0],np.where(np.abs(SD)<8,y[I],V[:,1]),V[:,2]);say('light',vis.mean(),sky.mean())
ndl=np.clip(nm@sun,0,1)
sI=s[I]
for (q0,q1),w_,vv,kk in ((TUN,7.5,0.,.35),(SHED,6.8,.12,.55)):       # ground under the tunnel and the snowshed is in shade
    m_=(sI>q0-1)&(sI<q1+1)&(np.abs(SD)<w_);vis[m_]*=vv;sky[m_]*=kk
# ---- everything that stands on the land: buildings, creeks, lake, rocks, grass
gy=lambda X,Z:ground(np.atleast_1d(X),np.atleast_1d(Z))
bl=[w for w in ways.values() if 'building' in w.get('tags',{})]
def rect(p):
    c=p.mean(0);e=np.diff(np.vstack([p,p[:1]]),axis=0);L_=np.hypot(*e.T);k_=np.argmax(L_);a=np.arctan2(e[k_,1],e[k_,0]);R=np.array([[np.cos(a),np.sin(a)],[-np.sin(a),np.cos(a)]]);q=(p-c)@R.T;lo,hi=q.min(0),q.max(0);return c+((lo+hi)/2)@R,hi-lo,a
BLD=[];rb=np.random.default_rng(12)      # x y z length depth height angle kind(0 town, 1 mine, 2 old cabin)
for w in bl:
    p=way(w['id'],0)
    if len(p)<4: continue
    c,sz,a=rect(p)
    for n in range(len(off)):
        c2=c+np.array(off[n][1:3])-np.array(off[0][1:3]);ds=np.array([t.query(c2)[0] for t in segtrees])
        if ds[n]>(900 if n==0 else 330) or ds.argmin()!=n: continue
        rd,ii=tree.query(c2)
        if rd<max(sz)/2+7.5: continue
        kind=0 if n==0 else (1 if s[ii]>4600 else 2);hgt=(5.5 if min(sz)<11 else 7.5)*rb.uniform(.85,1.25) if kind==0 else (4.2 if max(sz)<18 else 25. if max(sz)>40 else 11.) if kind==1 else 3.6
        BLD.append((c2[0],float(gy(*c2)[0]),c2[1],max(sz[0],4),max(sz[1],4),hgt,a,kind))
def spot(q,d):                              # game place: metres along the road, metres to the side
    i_=q/2;f_=lambda a:np.interp(i_,np.arange(N),a);nl=np.hypot(f_(nx),f_(nz));X=f_(x)+f_(nx)/nl*d;Z=f_(z)+f_(nz)/nl*d;return X,float(gy(X,Z)[0]),Z,float(np.interp(i_,np.arange(N),h))
for q,d,l,w,hh,da in ((3230,-46,9,6.5,6.4,.1),(3290,-62,7.5,5.5,3.2,.5),(3345,-40,6.5,5,3.0,-.3),(3400,-70,10,7,5.8,.05),(3452,-48,6,5,2.8,.7),(3500,-86,8,6,3.3,-.2),(3330,58,8,6,3.4,.25),(3430,74,7,5.5,3.0,-.5)):     # Ironton ghost town
    X,Y_,Z,hd=spot(q,d);BLD.append((X,Y_,Z,l,w,hh,hd+da,2))
BLD=np.array(BLD);BT=cKDTree(BLD[:,[0,2]]);say('buildings',len(BLD),np.bincount(BLD[:,7].astype(int)))
clear=lambda X,Z:np.clip((BT.query(np.c_[X,Z])[0]-9)/26,0,1)
# noise
def noise(X,Z,sc,seed):
    r=np.random.default_rng(seed);g=r.random((97,97));return mc(g,[(Z/sc)%96,(X/sc)%96],order=1,mode='wrap')
def fbm(X,Z,sc,seed): return (noise(X,Z,sc,seed)*.5+noise(X,Z,sc/2.1,seed+1)*.3+noise(X,Z,sc/4.7,seed+2)*.2)
def forest(X,Z,realh,slope,D,SDi):
    f=fbm(X,Z,170,3);g=fbm(X,Z,240,11)
    line=np.clip((3500-realh)/140,0,1)
    flat=np.interp(s[SDi],[2300,2400,3700,3850],[0,1,1,0])*np.clip((150-D)/60,0,1)     # the Ironton meadow stays open
    den=line*np.clip((62-slope)/22,0,1)*np.clip((f-.30)*3.2,0,1)*(1-.93*flat)
    asp=np.clip((g-.47)*7,0,1)*np.clip((3420-realh)/120,0,1)                             # aspen groves
    return den,asp
slope=np.degrees(np.arccos(np.clip(nm[:,1],0,1)));den,asp=forest(V[:,0],V[:,2],realh,slope,D,I);den=den*clear(V[:,0],V[:,2])
def mix(a,b,t): return a*(1-t[:,None])+np.asarray(b,float)*t[:,None]
def colour(X,Z,realh,slope,lon,lat,D,I,den,asp):
    n1,n2=fbm(X,Z,60,21),fbm(X,Z,14,31)
    grass=mix(np.tile([.60,.49,.27],(len(X),1)),[.47,.42,.22],n1);grass=mix(grass,[.70,.56,.30],np.clip(n2-.45,0,1)*1.4)
    alpine=mix(np.tile([.55,.47,.34],(len(X),1)),[.60,.56,.50],n1);c=mix(grass,alpine,np.clip((realh-3380)/200,0,1))
    rock=mix(np.tile([.47,.41,.36],(len(X),1)),[.60,.50,.41],n1);rock=mix(rock,[.55,.35,.24],np.clip(n2-.52,0,1)*2.2)   # gorge rock with rust streaks
    # the Red Mountains: iron red and orange on the real peaks
    red=np.zeros(len(X))
    for pla,plo in ((37.90149,-107.68915),(37.91277,-107.68256),(37.91027,-107.66228),(37.8975,-107.6975)):
        dd=np.hypot((lon-plo)*KX,(lat-pla)*KY);red=np.maximum(red,np.clip((2250-dd)/850,0,1))
    red*=np.clip((realh-3180)/170,0,1);rr=mix(np.tile([.78,.31,.14],(len(X),1)),[.90,.52,.24],n1);rr=mix(rr,[.62,.19,.10],np.clip(n2-.5,0,1)*2.2)
    st=np.clip((slope-33)/12,0,1);c=mix(c,rock,st);c=mix(c,rr,red*np.clip(.72+st,0,1)*np.where(D<14,.35,1))
    scree=np.clip((realh-3480)/200,0,1)*(1-red);c=mix(c,[.62,.58,.55],scree*.8)
    ftone=mix(np.tile([.13,.20,.13],(len(X),1)),[.20,.27,.15],n2);gold=mix(np.tile([.83,.58,.14],(len(X),1)),[.90,.68,.22],n2);ftone=mix(ftone,gold,asp)
    c=mix(c,ftone,den*np.clip((D-26)/60,0,1)*.62)
    snow=np.clip((realh-3790)/170,0,1)*np.clip((58-slope)/16,0,1)*np.clip((n1-.32)*3.4,0,1)*(1-.75*red);c=mix(c,[.93,.94,.97],snow*.85)
    gravel=np.clip(1-(D-(HW+sh[I]))/2.2,0,1);c=mix(c,[.56,.49,.40],gravel*.8)
    return c
col=colour(V[:,0],V[:,2],realh,slope,lon,lat,D,I,den,asp)
lum=ndl*vis                                                        # direct sun, kept apart from colour
# ---- road light strip: 5 points across, every 4 m
ri=np.arange(0,N,2);rl=np.zeros((len(ri),5))
for j,o in enumerate((-4.6,-2.3,0,2.3,4.6)):
    v_,sk=light(x[ri]+nx[ri]*o,y[ri],z[ri]+nz[ri]*o,1.0);rl[:,j]=v_
# ---- trees near the road
tr=[]
def trees(st,lo,hi,seed,keep):
    r=np.random.default_rng(seed);a,b=np.meshgrid(np.arange(-1500,900,st),np.arange(-500,4500,st));X=(a+r.uniform(-.48,.48,a.shape)*st).ravel();Z=(b+r.uniform(-.48,.48,a.shape)*st).ravel()
    d=tree.query(np.c_[X,Z])[0];m=(d>lo)&(d<hi);X,Z=X[m],Z[m];H,rh,lo_,la_,d,i,sd=ground(X,Z,True)
    e=1.5;sl=np.degrees(np.arctan(np.hypot(ground(X+e,Z)-ground(X-e,Z),ground(X,Z+e)-ground(X,Z-e))/(2*e)))
    q,a_=forest(X,Z,rh,sl,d,i);q=q*(BT.query(np.c_[X,Z])[0]>11);q=q*np.where((s[i]>150)&(s[i]<440)&(sd<0)&(sd>-190),.10,1);     # keep the view over Ouray open
    ok=(r.random(len(X))<q*keep)&(sl<50)&(d>HW+sh[i]+2.6)
    ok&=~((s[i]>TUN[0]-8)&(s[i]<TUN[1]+8)&(d<16));ok&=~((s[i]>SHED[0]-4)&(s[i]<SHED[1]+4)&(d<13))
    asp_=r.random(len(X))<a_
    for q_ in np.flatnonzero(ok): tr.append((X[q_],H[q_]-.25,Z[q_],1 if asp_[q_] else 0,r.uniform(.72,1.25)*(1 if asp_[q_] else 1.12),i[q_]*2.,r.random()))
trees(6.0,7,45,5,.8);n0=len(tr);trees(10,45,120,6,.8);n1_=len(tr);trees(17,120,300,8,.75)
tr=np.array(tr);tv,_=light(tr[:,0],tr[:,1],tr[:,2],5.);say('trees',n0,n1_-n0,len(tr)-n1_,'aspen share',tr[:,3].mean())
# ---- small stuff beside the road: 0 grass, 1 rock, 2 bush
rs=np.random.default_rng(33);SM=[]
def scatter(n,lo,hi,kind,test,size):
    q=rs.uniform(20,s[-1]-20,n);i_=(q/2).astype(int);sg=np.where(rs.random(n)<.5,-1,1);d=(HW+sh[i_]+lo+(hi-lo)*rs.random(n)**1.6)*sg;X=x[i_]+nx[i_]*d;Z=z[i_]+nz[i_]*d;H,rh,_,_,dd,ii,sd=ground(X,Z,True)
    e=.8;sl=np.degrees(np.arctan(np.hypot(ground(X+e,Z)-ground(X-e,Z),ground(X,Z+e)-ground(X,Z-e))/(2*e)));ok=(dd>HW+sh[ii]+lo*.9)&test(sl,q,rh,X,Z)
    for a,b in (TUN,SHED,BRIDGE): ok&=~((s[ii]>a-5)&(s[ii]<b+5)&(dd<15))
    v_,_=light(X[ok],H[ok],Z[ok],.5);SM.append(np.c_[X[ok],H[ok],Z[ok],rs.uniform(*size,ok.sum()),rs.random(ok.sum()),v_,np.full(ok.sum(),kind),s[ii[ok]]])
scatter(13500,.3,13,0,lambda sl,q,rh,X,Z:(sl<36)&(fbm(X,Z,16,51)>.42),(.55,1.25))
scatter(5200,.5,15,1,lambda sl,q,rh,X,Z:(sl>14)&(fbm(X,Z,26,61)>.46)|(rs.random(len(sl))<.05),(.18,1.0))
scatter(3000,1.6,15,2,lambda sl,q,rh,X,Z:(sl<33)&(fbm(X,Z,32,71)>.52),(.6,1.35))
SM=np.vstack(SM);SM=SM[np.argsort(SM[:,7])];say('small things',np.bincount(SM[:,6].astype(int)))
# ---- the falls: over the lip under the bridge and down into the gorge
iF=int(np.argmin(np.hypot(*(np.c_[x,z]-way(46073903,3)[np.argmin(tree.query(way(46073903,3))[0])]).T)));fd=np.arange(4.2,64,1.6);fx_,fz_=x[iF]+nx[iF]*fd,z[iF]+nz[iF]*fd;fg=ground(fx_,fz_);drop=y[iF]-1.7-.155*np.maximum(fd-5,0)**2*2.2;FALL=np.c_[fx_,np.where(fd<6.6,drop,np.maximum(fg+.7,drop)),fz_];FALL[:,1]=np.minimum.accumulate(FALL[:,1]);say('falls at',s[iF],'drops',round(float(FALL[0,1]-FALL[:,1].min())),'m')
LK=way(45885013,5);lkd=tree.query(LK)[0].min();lky=LKY-.12;ld,li,lsd=local(*LK.T);say('lake side',round(float(lsd.min())),round(float(lsd.max())),'from',s[li].min(),'to',s[li].max());say('lake',len(LK),'nearest to road',round(float(lkd)),'level',round(lky,1),'road',round(float(y[tree.query(LK)[1][0]]),1))
IDA=np.array([(-107.7008943-LON0)*KX,-(37.9138839-LAT0)*KY])+np.array(off[7][1:3]);say('Idarado on the map: road m',s[tree.query(IDA)[1]],'away',round(float(tree.query(IDA)[0])))
# ---- pack
ORX,ORZ=0.,0.
buf=bytearray();man={}
def put(name,a,dt):
    a=np.asarray(a);
    if dt!='f4': a=np.round(a)
    a=a.astype(dt)
    while len(buf)%4: buf.append(0)
    man[name]=[len(buf),a.size,dt];buf.extend(a.tobytes())
u8=lambda a:np.clip(a,0,1)*255
# mesh in square blocks so the phone only draws what is in view
CH=np.where(D[tri].min(1)<130,0,1);cc=V[tri].mean(1);cx_=np.floor(cc[:,0]/420);cz_=np.floor(cc[:,2]/420);fx,fzz=np.floor(cc[:,0]/1700)+100,np.floor(cc[:,2]/1700)+100
key=np.where(CH==0,cx_*1000+cz_,fx*1e6+fzz*1000);uk,ki=np.unique(key,return_inverse=True)
vo,io,blocks=[],[],[];vb=0;ib=0
for q in range(len(uk)):
    t_=tri[ki==q];uv,inv=np.unique(t_,return_inverse=True);assert len(uv)<65536
    vo.append(uv);io.append(inv.ravel());blocks.append([vb,len(uv),ib,inv.size]);vb+=len(uv);ib+=inv.size
vo=np.concatenate(vo);io=np.concatenate(io);say('blocks',len(blocks),'verts',vb,'tris',ib//3)
put('tpos',np.c_[V[vo,0]*4,V[vo,1]*8,V[vo,2]*4].ravel(),'i2');put('tcol',u8(np.c_[col[vo],lum[vo]]).ravel(),'u1');cano=den*np.clip((D-105)/120,0,1)*np.clip((slope-4)/9,.25,1);put('tsky',np.round(np.clip(sky,0,1)*255)[vo]+256*np.round(cano*15)[vo]+4096*np.round(asp*7)[vo],'i2');put('tidx',io,'u2')
put('road',np.c_[x,y,z,bank,sh].ravel(),'f4')
alt=np.where(np.abs(T['seg']-np.round(T['seg']))<.01,np.interp(src,np.arange(len(P)),smooth(samp(GM,P[:,0],P[:,1]),14)),np.nan);ok=~np.isnan(alt);alt=np.interp(s,s[ok],alt[ok]);say('real altitude ft, start/finish',alt[30]*3.28084,alt[int(fin/2)]*3.28084)
put('alt',alt*3.28084,'u2');put('src',src,'u2')
put('edge',np.c_[edge['L'][0]*10,edge['L'][1],edge['R'][0]*10,edge['R'][1]].ravel(),'u1');put('prof',np.clip(prof[::2]*100,-32000,32000).ravel(),'i2')
put('rlight',u8(rl).ravel(),'u1')
o=np.argsort(tr[:,5]);tr,tv=tr[o],tv[o];put('trees',np.c_[tr[:,0]*8,tr[:,1]*16,tr[:,2]*4*2].ravel(),'f4');put('tinfo',np.c_[tr[:,3],tr[:,4]*100,tr[:,6]*255,tv*255].ravel(),'u1');put('ts',tr[:,5]/2,'u2')
bv,_=light(BLD[:,0],BLD[:,1],BLD[:,2],3.);put('bld',np.c_[BLD[:,0]*4,BLD[:,1]*8,BLD[:,2]*4,BLD[:,3]*10,BLD[:,4]*10,BLD[:,5]*10,((BLD[:,6]+np.pi)%(2*np.pi)-np.pi)*1000,BLD[:,7]*256+np.round(bv*255)].ravel(),'i2')
put('small',np.c_[SM[:,0]*4,SM[:,1]*8,SM[:,2]*4,SM[:,3]*100,SM[:,4]*255+256*np.round(SM[:,5]*100),SM[:,6],SM[:,7]].ravel(),'i2')
RV=[];rp=[]
for kind,w_,p,H in RIV:
    if len(p)<6: continue
    v_,_=light(p[:,0],H,p[:,1],1.5);RV.append([kind,w_,len(rp),len(p)]);rp+=list(np.c_[p[:,0]*4,H*8,p[:,1]*4,v_*255])
put('river',np.array(rp).ravel(),'i2');put('fall',np.c_[FALL[:,0]*4,FALL[:,1]*8,FALL[:,2]*4].ravel(),'i2');put('lake',np.c_[LK[:,0]*4,LK[:,1]*4].ravel(),'i2')
meta=dict(rivers=RV,fall=round(float(s[iF]),1),lakeY=round(lky,2),idarado=[round(float(v),1) for v in (*IDA,ground(IDA[:1],IDA[1:])[0])],n=N,step=2,hw=HW,start=START,finish=round(fin,1),tunnel=[round(v,1) for v in TUN],shed=[round(v,1) for v in SHED],bridge=[round(v,1) for v in BRIDGE],sun=[round(float(v),4) for v in sun],blocks=blocks,man=man,mine=[round(fz(18399)),round(fz(18880))])
import sys;out=sys.argv[1]
open(out,'w').write('// Made by tools/ from OpenStreetMap (road line) and USGS 3DEP (elevation). Do not edit by hand.\nexport const META='+json.dumps(meta,separators=(',',':'))+';\nexport const DATA="'+base64.b64encode(bytes(buf)).decode()+'";\n')
import os,gzip;say('road.js KB',os.path.getsize(out)//1024,'gz',len(gzip.compress(open(out,'rb').read()))//1024)
# overview picture
import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
sh_=np.clip(col*(.35*sky[:,None]*np.array([.8,.95,1.25])+.95*lum[:,None]*np.array([1.05,1,.88])),0,1)
fig,ax=plt.subplots(1,2,figsize=(18,12))
for a,l in zip(ax,((-3000,2600,-6000,2500),(-1000,700,-3900,300))):
    a.tripcolor(V[:,0],-V[:,2],tri,facecolors=np.zeros(len(tri)));a.collections[0].set_array(None);a.collections[0].set_facecolor(sh_[tri].mean(1));a.plot(x,-z,'k-',lw=1);a.set_aspect('equal');a.set_xlim(l[0],l[1]);a.set_ylim(l[2],l[3])
plt.tight_layout();plt.savefig('over.png',dpi=60)
