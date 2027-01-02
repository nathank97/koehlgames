# US 212 through Newell, South Dakota, then the last mile to the Wyoming line. Real road in three pieces, plus the real gravel road around town.
import numpy as np
LAT0,LON0=44.716,-103.42
BOXES=[((-103.505,44.660,-103.345,44.765),(4,3)),((-104.075,44.770,-104.025,44.815),(1,1))]
LINES=[([1207576600,737398000,9845349,9845156,9845589,668182586,668182587,9845342,9845104,258726412],True),([9845347],False)]
EXT=220                                           # the map line stops at the state line, so carry on straight for a run-out
MID,WIDE=[(-103.475,44.665,-103.365,44.745),(-104.085,44.775,-104.02,44.83)],(-104.20,44.55,-103.22,44.95)
SEG=[('Newell',6130,11080,120),('Highway 79 curve',13640,14420,180),('State line',68180,69250,0)]
FINISH=69045
BRANCH=dict(ways=[9845010,9844697,9845529],start=(1163.,-421.),corner=(1161.,1195.),end=(-438.,1192.),r=26.,sway=(140,3))   # the gravel road. The real one goes south from the old highway and then west (corner). Ours cuts across the fields, so it is a real shortcut
HW,SH=4.0,1.2
FLAT=[];TUNNELS=[];NOCLIFF=[(0,1e6)]
SUN_AZ,SUN_EL=238,15                              # low evening sun, ahead and to the left on the run south
TALL,RIDGE=0,0
SPAN=3300;POINTS=30000
RIVERS=None;LAKES=[];FALLS=[];FARFALLS=[];CLEAR=[(-2000,1e6,17)]                             # no trees between the fences
BUILD=(330,lambda w,t,c,big:-1 if 'man_made' in t else 1 if big>27 else 0)
ROUND=[(9154,12)]                                 # Dartmouth Avenue corner
TOWN=(8450,10330)
def OPEN(src):                                    # open ground on both sides as far as the fence, and less between the houses
    t=np.clip((src-TOWN[0])/40,0,1)*np.clip((TOWN[1]-src)/40,0,1);return 15.4-3.9*t
# Ours, not the survey's: this stretch is nearly flat. Sharp enough on top that a car leaves the ground at about 115 mph
HILLS=[(400,3.9,76),(590,3.7,70),(900,4.3,76),(1120,3.9,74),(1640,4.2,76),(1880,4.7,78),(2110,4.2,76),(3390,3.0,64),(4010,4.4,76),(4280,4.5,76),(6130,3.2,72),(6580,4.8,76),(6862,5.0,78)]
HILLS2=[(700,3.9,68),(905,4.0,68),(1510,4.1,68),(1715,3.9,68)]      # where its curves change sides, so nobody lands in a bend
# The secret one. Andrew asked for it and does not want to be told where it is, so do not tell him, mark it or put it in the notes
FIELD=dict(a=4700,b=6158,out=16,back=16,pull=1.08)
HILLS3=[(560,2.7,50)]
STREETS=(420,dict(primary=8.5,secondary=8,tertiary=7.5,residential=7.5,unclassified=6.5,service=4.5))
MARK=dict(tower=(-606,72),grain=(-350,648))       # the real water tower and grain bins
def rock_ways(ways): return []
def forest(f,g,realh,slope,D,q,rock):             # a few cottonwoods: thick in town, rare rows out on the prairie
    town=np.exp(-((q-3080)/900.)**2)*(D<330);den=np.clip((g-.42)*2.6,0,1)*town*.42+np.clip((f-.70)*6,0,1)*.10*(D>30)
    return den,np.zeros(len(f))
def colour(k):
    mix=k.mix;n1,n2=k.n1,k.n2;tile=lambda c:np.tile(c,(len(n1),1)).astype(float)
    grass=mix(tile([.56,.48,.26]),[.68,.57,.31],n1);grass=mix(grass,[.44,.46,.24],np.clip(n2-.52,0,1)*1.6)
    fx,fz=np.floor(k.X/402+.31),np.floor(k.Z/402+.12);h=lambda a:(np.sin(fx*127.1+fz*311.7+a)*43758.5453)%1       # quarter-mile fields: hay, stubble, summer fallow
    f=h(1.7);field=np.where((f<.34)[:,None],[.30,.42,.17],np.where((f<.66)[:,None],[.78,.63,.32],np.where((f<.80)[:,None],[.42,.33,.23],[.60,.51,.28])))
    on=np.clip((k.D-24)/10,0,1)*(h(9.2)<.74)*np.clip((k.bd-40)/30,0,1);c=mix(grass,field*(.92+.16*n1[:,None]),on);c=mix(c,[.42,.46,.25],np.clip(1-np.abs(k.D-13)/4,0,1)*.45)   # greener in the ditch
    c=mix(c,[.36,.44,.20],np.clip(1-(k.bd-16)/26,0,1)*.75)                                                           # town yards
    return mix(c,[.60,.53,.43],k.gravel*.75)
SMALL=dict(grass=2300,rock=25,bush=170)
SPIRES=None;GOLD=0;WALLS=None
