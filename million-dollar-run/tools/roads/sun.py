# Going-to-the-Sun Road, Glacier National Park: West Tunnel and the Loop, then Bird Woman overlook to Logan Pass without a cut.
import numpy as np
LAT0,LON0=48.725,-113.75
BOX,BOXN=(-113.86,48.66,-113.62,48.80),(4,3)
ORDER,REV=[45589985,45590055,83396750,83396752,83396739,726200840,726200838,181202547,181202540,45590815,45591873,1195018817,1195134619,707104595],False
MID,WIDE=(-113.825,48.670,-113.690,48.775),(-113.93,48.61,-113.58,48.84)
SEG=[('A',4240,6330,120),('C',9960,18150,0)]
FINISH=17850
HW,SH=3.6,.8
FLAT=[(10286,10322),(14826,14872)]
TUNNELS=[(4348,4408,4.3,5.2)]                     # West Tunnel
NOCLIFF=[(17560,18200)]
SUN_AZ,SUN_EL=248,37
TALL,RIDGE=.10,40
SPAN=3300
RIVERS='near'                                     # every mapped stream close to the road
LAKES=[]
BUILD=(420,lambda w,t,c,big:3)
FALLS=[(10306,-1,95,2.6),(13262,-1,120,2.2),(17168,1,0,0)][:2] # real road spot, side, how far up the hill, half width
FARFALLS=[((48.7080383,-113.7479889),330,6.5)]    # Bird Woman Falls, across the valley
CLEAR=[(4330,4425,13)]
def rock_ways(ways): return [w for w in ways.values() if w.get('tags',{}).get('natural') in('bare_rock','cliff') and w['nodes'][0]==w['nodes'][-1]]
def forest(f,g,realh,slope,D,q,rock):
    line=np.clip((2080-realh)/420,0,1)             # thick below, scattered clumps in the high meadows
    den=np.clip((60-slope)/18,0,1)*np.clip((f-.62+.42*line)*4.2,0,1)*np.clip((2230-realh)/60,0,1)*(1-.8*rock)
    return den,.62*np.clip((1480-realh)/90,0,1)*np.clip((g-.40)*6,0,1)      # grey snags where the 2003 and 2018 fires burned near the Loop
def colour(k):
    mix=k.mix;n1,n2=k.n1,k.n2;tile=lambda c:np.tile(c,(len(n1),1)).astype(float)
    grass=mix(tile([.36,.43,.19]),[.48,.50,.25],n1);grass=mix(grass,[.62,.55,.22],np.clip(n2-.55,0,1)*1.5)                 # beargrass and lily meadows
    band=.5+.5*np.sin(k.realh*.21+2.2*n1);rock=mix(tile([.50,.47,.43]),[.62,.57,.50],n1);rock=mix(rock,[.50,.33,.29],np.clip(band-.72,0,1)*1.7);rock=mix(rock,[.40,.45,.41],np.clip(.24-band,0,1)*2.2)   # red and green mudstone in layers
    c=mix(grass,rock,np.clip(np.maximum(np.clip((k.slope-38)/11,0,1),np.clip((k.realh-2230)/160,0,1)),0,1))
    tone=mix(tile([.11,.18,.12]),[.17,.25,.14],n2);c=mix(c,tone,k.den*np.clip((k.D-26)/60,0,1)*.62)
    north=np.clip(-k.nm[:,2]*-1.2+.2,0,1)
    snow=np.clip((k.realh-2130)/260,0,1)*np.clip((56-k.slope)/16,0,1)*np.clip((n1-.40)*4,0,1)*(1-.5*north);c=mix(c,[.93,.95,.98],snow*.9)
    return mix(c,[.55,.51,.45],k.gravel*.8)
SMALL=dict(grass=1700,rock=800,bush=420)
SPIRES=None
GOLD=0                                            # the second kind of tree is a grey snag, not a gold aspen
WALLS=dict(share=.42,always=[(5300,5440),(10270,10345),(13225,13300),(14780,14905),(17130,17260)])   # low stone guard walls. The rest is open edge
