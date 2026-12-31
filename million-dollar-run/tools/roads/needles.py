# Needles Highway, SD 87: from the switchbacks below Sylvan Lake to just past the Needles scenic view. All one piece, nothing cut.
import numpy as np
LAT0,LON0=43.843,-103.553
BOX,BOXN=(-103.61,43.80,-103.47,43.89),(3,3)
ORDER,REV=[1174486917,1174463954,360390096,360390095,101460081,1151384368,1223133177,41042627,224161382,1146138950,1146138951,224161379,509458315,41042629],True
MID,WIDE=(-103.600,43.812,-103.505,43.878),(-103.68,43.76,-103.43,43.93)
SEG=[('A',3690,12800,0)]                          # name, from, to (metres along the real road), length of the made-up join to the next piece
FINISH=12520
HW,SH=3.6,.9                                      # half the pavement, gravel shoulder
FLAT=[]                                           # bridges and culverts: straight deck between these spots
TUNNELS=[(4632,4658,3.3,4.7),(8966,8996,3.0,4.6)] # Hood Tunnel, Needles Eye: from, to, half width, height. The real ones are 8 to 9 ft wide
NOCLIFF=[]                                        # stretches where a drop never counts
SUN_AZ,SUN_EL=222,39
TALL,RIDGE=.22,34
SPAN=2600                                         # land drawn past the road, metres
RIVERS=[]
LAKES=[('relation',158872,0)]                     # Sylvan Lake
BUILD=(330,lambda w,t,c,big:3 if big>26 else 2)   # how far from the road, and what kind: 2 cabin, 3 lodge
FALLS=[];FARFALLS=[]
CLEAR=[(8930,9030,14),(4615,4675,11)]             # no trees this close here
def rock_ways(ways): return [w for w in ways.values() if w.get('tags',{}).get('natural')=='bare_rock']
def forest(f,g,realh,slope,D,q,rock):
    den=np.clip((66-slope)/20,0,1)*np.clip((f-.24)*3.4,0,1)*(1-.85*rock)
    return den,np.clip((g-.62)*8,0,1)*np.clip((D-9)/10,0,1)        # a few birches among the pines
def colour(k):
    mix=k.mix;n1,n2=k.n1,k.n2;tile=lambda c:np.tile(c,(len(n1),1)).astype(float)
    grass=mix(tile([.47,.47,.25]),[.58,.52,.29],n1);grass=mix(grass,[.43,.35,.24],np.clip(n2-.45,0,1)*1.8)               # dry grass and pine needles
    rock=mix(tile([.60,.56,.52]),[.74,.68,.62],n1);rock=mix(rock,[.40,.39,.36],np.clip(n2-.50,0,1)*2.0)                   # pale granite with dark lichen
    c=mix(grass,rock,np.clip(np.maximum(np.clip((k.slope-34)/11,0,1),k.rock*np.clip((k.slope-12)/14,.25,1)),0,1))
    tone=mix(tile([.12,.19,.12]),[.19,.26,.15],n2);c=mix(c,tone,k.den*np.clip((k.D-26)/60,0,1)*.62)
    return mix(c,[.60,.53,.46],k.gravel*.8)
SMALL=dict(grass=1500,rock=1000,bush=260)          # per kilometre
SPIRES=dict(near=900,far=420,tall=[(8800,9140,2.3),(9900,10640,1.6),(4560,4760,1.4)])
WALLS=None
