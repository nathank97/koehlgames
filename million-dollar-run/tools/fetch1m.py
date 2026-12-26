# Step 3: 1 m terrain around each stretch we keep, plus a wide coarse one for the skyline
from chain import *
import subprocess
S,u=resample(xy,4.)
SEG=[('A',1640,2800),('B',4060,5080),('C',8440,8980),('D',10500,11830),('E',15380,16270),('F',17900,18970),('G',20900,21187)]
def get(name,w,s,e,n,px,py):
    url=f'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox={w},{s},{e},{n}&bboxSR=4326&imageSR=4326&size={px},{py}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=json'
    for k in range(4):
        o=subprocess.run(['curl','-sS','-m','150',url],capture_output=True,text=True).stdout
        try: h=json.loads(o)['href'];break
        except Exception: print('retry',o[:200])
    subprocess.run(['curl','-sS','-m','300','-o',name,h]);T=tifffile.TiffFile(name).pages[0];print(name,T.shape,T.tags[33550].value[:2],T.tags[33922].value[3:5],float(T.asarray().min()),float(T.asarray().max()),flush=True)
for n,a,b in SEG:
    m=(u>=a)&(u<=b);P=S[m];x0,x1,z0,z1=P[:,0].min()-160,P[:,0].max()+160,P[:,1].min()-160,P[:,1].max()+160
    if n=='G': z1+=460;x0-=250
    get(f'dem1_{n}.tif',x0/KX+LON0,-z1/KY+LAT0,x1/KX+LON0,-z0/KY+LAT0,int((x1-x0)/1.1),int((z1-z0)/1.1))
get('dem_wide.tif',-107.81,37.80,-107.53,38.12,1300,1880)
