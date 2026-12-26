# Step 2 (used by the others): join the pieces of US 550 and read the terrain grid
import json,glob,math,numpy as np,tifffile
nodes={};ways={}
for f in sorted(glob.glob('osm_[0-9].json')):
    for e in json.load(open(f))['elements']:
        if e['type']=='node': nodes[e['id']]=e
        elif e['type']=='way': ways[e['id']]=e
order=[1299535156,172241464,172241463,194377401,194377400,194351191,194351192,1073455801,1159411616,17114801,1159247326,1159247327,1159411615]
ids=[]
for w in order:
    ns=ways[w]['nodes'][::-1]   # ways run north, we go south
    if ids and ids[-1]!=ns[0]:
        ns=ns[::-1]
    assert not ids or ids[-1]==ns[0],(w)
    ids+=ns if not ids else ns[1:]
LAT0,LON0=37.96,-107.68
KX=111320*math.cos(math.radians(LAT0))*1.0; KY=110990
xy=np.array([[(nodes[i]['lon']-LON0)*KX,-(nodes[i]['lat']-LAT0)*KY] for i in ids]) # +x east, +z south
t=tifffile.TiffFile('dem.tif').pages[0];D=t.asarray();s=t.tags[33550].value;tp=t.tags[33922].value
def dem(x,z):
    lon=np.asarray(x)/KX+LON0;lat=-np.asarray(z)/KY+LAT0
    c=(lon-tp[3])/s[0]-.5;r=(tp[4]-lat)/s[1]-.5
    c0=np.floor(c).astype(int);r0=np.floor(r).astype(int);fc=c-c0;fr=r-r0
    return (D[r0,c0]*(1-fc)+D[r0,c0+1]*fc)*(1-fr)+(D[r0+1,c0]*(1-fc)+D[r0+1,c0+1]*fc)*fr
def resample(P,step):
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))];n=int(d[-1]/step)+1;u=np.linspace(0,d[-1],n)
    return np.c_[np.interp(u,d,P[:,0]),np.interp(u,d,P[:,1])],u
