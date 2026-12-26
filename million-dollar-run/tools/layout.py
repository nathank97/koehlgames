# Step 4: splice the famous stretches together (moved, never rotated) and check the result
from chain import *
from scipy.ndimage import map_coordinates, gaussian_filter1d as g1
# road continues past the pass a little for stopping room
w=ways[193698190]['nodes'][::-1]
more=np.array([[(nodes[i]['lon']-LON0)*KX,-(nodes[i]['lat']-LAT0)*KY] for i in w if i in nodes])
full=np.vstack([xy,more[1:]])
P,u=resample(full,1.0)
def smooth(a,sg): return g1(a,sg,mode='nearest')
S=np.c_[smooth(P[:,0],7),smooth(P[:,1],7)]
Sf=np.c_[smooth(P[:,0],45),smooth(P[:,1],45)]      # Ironton only: iron out map-tracing kinks at speed
def load(f):
    t=tifffile.TiffFile(f).pages[0];return t.asarray(),t.tags[33550].value,t.tags[33922].value
def samp(G,x,z,order=1):
    A,s,tp=G;lon=np.asarray(x)/KX+LON0;lat=-np.asarray(z)/KY+LAT0
    return map_coordinates(A,[(tp[4]-lat)/s[1]-.5,(lon-tp[3])/s[0]-.5],order=order,mode='nearest')
G1={n:load(f'dem1_{n}.tif') for n in 'ABCDEFG'}; GM=load('dem.tif'); GW=load('dem_wide.tif')
# name, from, to (metres along the real road), connector length to the next piece
SEG=[('A',1700,2790,60),('B',4080,4185,24),('B',4395,4560,24),('B',4745,5055,60),('C',8500,8960,70),('D',10560,11790,150),('E',15420,16235,40),('F',17945,18930,80),('G',20960,21560,0)]
PASS=21188
def ang(i,A=S): 
    t=A[i+2]-A[i-2];return np.arctan2(t[1],t[0])
def build():
    X=[];E=[];src=[];segid=[];off=[];kind=[]
    pos=None;ey=0.
    prev=None
    for n,(g,a,b,L) in enumerate(SEG):
        ia,ib=int(round(a)),int(round(b));A=Sf if g=='D' else S
        q=A[ia:ib+1]; el=samp(G1[g],q[:,0],q[:,1])
        # take the hill out over the tunnel and put the deck back at the bridge and snowshed
        for lo,hi in [(4428,4488),(4908,4934),(8792,8868)]:
            if a<hi and b>lo:
                i0,i1=max(0,lo-ia),min(len(el)-1,hi-ia);el[i0:i1+1]=np.linspace(el[i0],el[i1],i1-i0+1)
        el=smooth(el,14)
        if pos is None: dx=np.zeros(2)-q[0]; dy=-el[0]
        else:
            h0=ang(prev[1],prev[0]);h1=ang(ia,A);dh=(h1-h0+np.pi)%(2*np.pi)-np.pi
            t=(np.arange(prev[2])+.5)/prev[2];w=t*t*(3-2*t);hh=h0+dh*w
            c=pos+np.cumsum(np.c_[np.cos(hh),np.sin(hh)],axis=0)
            gr0,gr1=prev[3],(el[20]-el[0])/20;ce=ey+np.cumsum(gr0+(gr1-gr0)*w)
            X.append(c);E.append(ce);src.append(prev[1]+(ia-prev[1])*w);segid.append(np.full(prev[2],-n));
            dx=c[-1]+(np.array([np.cos(h1),np.sin(h1)]))-q[0];dy=ce[-1]+gr1-el[0]
            print(f'   join {n}: turn {np.degrees(dh):5.0f} deg over {prev[2]} m, grade {100*gr0:.1f}% -> {100*gr1:.1f}%')
        X.append(q+dx);E.append(el+dy);src.append(np.arange(ia,ib+1.));segid.append(np.full(ib-ia+1,n+1));off.append((g,*dx,dy,ia,ib))
        pos=(q+dx)[-1];ey=(el+dy)[-1];prev=(A,ib,L,(el[-1]-el[-21])/20)
        print(f'{g} {a}-{b} -> game {sum(map(len,X))-(ib-ia+1)}..{sum(map(len,X))}, climbs {el[-1]-el[0]:.0f} m')
    X=np.vstack(X);E=np.concatenate(E);src=np.concatenate(src);segid=np.concatenate(segid)
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(X,axis=0).T))]
    n=int(d[-1]/2)+1;s=np.arange(n)*2.
    f=lambda a:np.interp(s,d,a)
    x,z,y=g1(f(X[:,0]),1.5,mode='nearest'),g1(f(X[:,1]),1.5,mode='nearest'),g1(f(E),5,mode='nearest')
    return dict(s=s,x=x,z=z,y=y,src=f(src),seg=np.interp(s,d,segid),off=off)
if __name__=='__main__':
    T=build();s=T['s'];x,z,y=T['x'],T['z'],T['y']
    h=np.unwrap(np.arctan2(np.gradient(z),np.gradient(x)));k=g1(np.gradient(h)/2,1.5)
    fin=np.interp(PASS,T['src'],s);print('total',s[-1],'start..finish',fin-60,'m =',(fin-60)/1609.34,'mi; min radius',1/abs(k).max(),'climb',y[int(fin/2)]-y[30])
    gr=np.gradient(y,2);print('steepest',gr.max(),gr.min())
    # closest approach between different parts of the road
    from scipy.spatial import cKDTree
    t=cKDTree(np.c_[x,z]);m=[]
    for i in range(0,len(x),3):
        for j in t.query_ball_point([x[i],z[i]],30):
            if j-i>45: m.append((round(float(np.hypot(x[i]-x[j],z[i]-z[j])),1),int(s[i]),int(s[j]),round(float(y[j]-y[i]),1)))
    print('closest passes',sorted(m)[:12])
    import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
    fig,ax=plt.subplots(1,3,figsize=(20,13));ax[0].scatter(x,-z,c=T['seg']<=0,s=4,cmap='coolwarm')
    for q in range(0,int(s[-1]),250): i=q//2;ax[0].annotate(str(q),(x[i],-z[i]),fontsize=8)
    ax[0].set_aspect('equal');ax[1].plot(s,y);ax[1].set_title('height');ax[2].plot(s,np.minimum(1/np.maximum(abs(k),1e-4),400));ax[2].set_title('radius');plt.savefig('layout.png',dpi=60)
    # quick lap estimate: speed limited by corner grip, engine, brakes
    for mu in (1.3,1.5,1.7):
        ds=2.;vm=np.sqrt(mu*9.81/np.maximum(abs(k),1e-5));top=72.;v=np.minimum(vm,top)
        i0=30;v[i0]=0.1
        for i in range(i0,len(v)-1):
            a=min(8.5,560/max(v[i],1))*(1-(v[i]/top)**2)**.8-9.81*gr[i];v[i+1]=min(v[i+1],np.sqrt(max(.01,v[i]**2+2*a*ds)))
        for i in range(len(v)-2,i0,-1): v[i]=min(v[i],np.sqrt(v[i+1]**2+2*1.15*9.81*ds))
        n=int(fin/2);t=np.cumsum(ds/np.maximum(v[i0+1:n],.5));fl=(v[i0+1:n]>.93*top)
        print('mu',mu,'lap',round(t[-1],1),'s, top mph',round(v[i0:n].max()*2.237),' secs near top speed',round((ds/v[i0+1:n])[fl].sum(),1))
    np.savez('layout.npz',**{k_:v_ for k_,v_ in T.items() if k_!='off'},k=k,h=h)
