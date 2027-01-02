import json, math, subprocess, sys
from collections import defaultdict
import numpy as np
from shapely.geometry import shape, Point, Polygon, MultiPolygon, LineString, box, mapping
from shapely.ops import unary_union, polygonize, transform
from shapely import make_valid
from pyproj import Transformer
W='/home/claude/mapwork/'
d=json.load(open(W+'ne_10m_admin_1_states_provinces.geojson'))
def L(s): return [x.strip() for x in s.split(',')]
R={}   # (country,name)->province ; country '*' default
def put(prov,c,names):
    for n in L(names): R[(c,n)]=prov
D={}   # country default
# France
put('bre','FRA',"Morbihan,Finistère,Côtes-d'Armor,Ille-et-Vilaine,Manche,Calvados,Orne,Mayenne,Sarthe,Loire-Atlantique,Maine-et-Loire")
put('pic','FRA','Nord,Aisne,Somme,Pas-de-Calais,Oise,Seine-Maritime,Eure')
put('par','FRA',"Paris,Hauts-de-Seine,Seine-Saint-Denis,Val-d'Oise,Yvelines,Essonne,Seien-et-Marne,Val-de-Marne,Indre-et-Loire,Indre,Loir-et-Cher,Loiret,Cher,Eure-et-Loir")
put('bur','FRA',"Ardennes,Meuse,Meurthe-et-Moselle,Haute-Marne,Marne,Vosges,Aube,Territoire de Belfort,Doubs,Jura,Nièvre,Côte-d'Or,Haute-Saône,Saône-et-Loire,Yonne,Ain,Rhône,Loire,Puy-de-Dôme,Allier")
put('mun','FRA','Bas-Rhin,Haute-Rhin'); put('ruh','FRA','Moselle')
put('mar','FRA',"Alpes-Maritimes,Alpes-de-Haute-Provence,Hautes-Alpes,Var,Bouches-du-Rhône,Vaucluse,Savoie,Haute-Savoie,Isère,Drôme,Ardèche,Haute-Loire,Lozère,Gard,Hérault,Aude,Pyrénées-Orientales")
put('gas','FRA',"Pyrénées-Atlantiques,Landes,Gironde,Charente-Maritime,Haute-Vienne,Corrèze,Creuse,Dordogne,Charente,Lot-et-Garonne,Deux-Sèvres,Vienne,Haute-Garonne,Hautes-Pyrénées,Ariège,Gers,Tarn-et-Garonne,Tarn,Aveyron,Lot,Vendée,Cantal")
put('isl','FRA','Haute-Corse,Corse-du-Sud')
# Germany, Poland
put('kie','DEU','Schleswig-Holstein,Hamburg,Bremen,Niedersachsen')
put('ber','DEU','Mecklenburg-Vorpommern,Brandenburg,Berlin,Sachsen-Anhalt'); put('ber','POL','West Pomeranian')
put('mun','DEU','Bayern,Baden-Württemberg,Thüringen,Sachsen,Hessen'); put('ruh','DEU','Nordrhein-Westfalen,Rheinland-Pfalz,Saarland')
put('sil','POL','Lubusz,Lower Silesian,Opole,Silesian,Greater Poland')
put('pru','POL','Pomeranian,Warmian-Masurian,Kuyavian-Pomeranian'); put('pru','RUS','Kaliningrad'); put('pru','LTU','Klaipedos')
put('war','POL','Łódź,Masovian,Świętokrzyskie,Lublin,Podlachian'); put('gal','POL','Lesser Poland,Subcarpathian')
# Austria-Hungary
put('boh','CZE','Ústecký,Liberecký,Karlovarský,Plzeňský,Jihočeský,Královéhradecký,Olomoucký,Pardubický,Moravskoslezský,Vysočina,Středočeský,Prague')
put('vie','CZE','Jihomoravský,Zlínský'); put('vie','AUT','Niederösterreich,Burgenland,Wien,Steiermark'); put('vie','SVK','Žilinský,Trenciansky,Trnavský,Bratislavský')
put('bud','SVK','Prešov,Košický,Banskobystrický,Nitriansky'); D['HUN']='bud'
put('tyr','AUT','Tirol,Vorarlberg,Salzburg,Oberösterreich'); put('tyr','ITA','Bozen,Trento'); put('tri','AUT','Kärnten')
D['SVN']='tri'; D['HRV']='tri'; D['BIH']='tri'; put('tri','ITA','Trieste,Gorizia')
put('bud','HRV','Osjecko-Baranjska,Vukovarsko-Srijemska')
put('gal','UKR',"L'viv,Ternopil',Ivano-Frankivs'k,Chernivtsi"); put('bud','UKR','Transcarpathia')
put('bud','ROU','Satu Mare,Arad,Bihor,Timis,Caras-Severin,Maramures,Cluj,Bistrita-Nasaud,Salaj,Hunedoara,Covasna,Brasov,Sibiu,Mures,Harghita,Alba'); D['ROU']='rum'
put('bud','SRB','Severno-Backi,Zapadno-Backi,Severno-Banatski,Sremski,Južno-Backi,Srednje-Banatski,Južno-Banatski'); D['SRB']='ser'; D['KOS']='ser'; D['MKD']='ser'
D['ALB']='alb'; D['MNE']='alb'; D['BGR']='bul'; D['GRC']='gre'
put('bul','GRC','Anatoliki Makedonia kai Thraki'); put('isl','GRC','Kriti,Notio Aigaio,Voreio Aigaio,Ionioi Nisoi')
# Italy
put('pie','ITA','Aoste,Verbano-Cusio-Ossola,Varese,Como,Sondrio,Imperia,Cuneo,Turin,Genova,Savona,La Spezia,Asti,Bergamo,Brescia,Milano,Lecco,Monza e Brianza,Lodi,Vercelli,Pavia,Novara,Alessandria,Biella')
put('ven','ITA','Rimini,Pesaro e Urbino,Belluno,Udine,Venezia,Padova,Rovigo,Ferrara,Ravenna,Forlì-Cesena,Ancona,Macerata,Fermo,Ascoli Piceno,Cremona,Mantova,Vicenza,Verona,Treviso,Piacenza,Parma,Reggio Emilia,Modena,Bologna,Pordenone')
put('tus','ITA','Grosseto,Livorno,Pisa,Lucca,Massa-Carrara,Siena,Arezzo,Firenze,Pistoia,Prato')
put('rom','ITA',"Latina,Roma,Viterbo,Rieti,Terni,Perugia,Frosinone,L'Aquila")
put('apu','ITA','Teramo,Pescara,Chieti,Campobasso,Isernia,Foggia,Barletta-Andria Trani,Bari,Brindisi,Lecce,Taranto,Matera')
put('nap','ITA','Cosenza,Crotene,Catanzaro,Reggio Calabria,Vibo Valentia,Potenza,Salerno,Napoli,Caserta,Benevento,Avellino'); D['ITA']='isl'
# Russia
D['FIN']='fin'; D['LVA']='lvn'; D['EST']='lvn'; D['LTU']='lvn'; put('lvn','BLR','Grodno'); D['BLR']='mos'
put('stp','RUS',"Pskov,Murmansk,Karelia,Leningrad,Nenets,City of St. Petersburg,Arkhangel'sk,Vologda,Novgorod,Komi,Yamal-Nenets")
put('stp','RUS','Krasnoyarsk,Khanty-Mansiy,Sakha (Yakutia)'); D['CHN']='sev'; D['KGZ']='sev'; D['MNG']='sev'; D['TJK']='sev'; D['AFG']='arm'; D['PAK']='arm'
put('sev','RUS',"Krasnodar,Karachay-Cherkess,Kabardin-Balkar,North Ossetia,Ingush,Chechnya,Dagestan,Rostov,Saratov,Astrakhan',Volgograd,Crimea,Sevastopol,Kalmyk,Stavropol',Adygey,Orenburg,Samara")
D['RUS']='mos'; D['KAZ']='sev'; D['TKM']='sev'; D['UZB']='sev'; D['GEO']='sev'; D['ARM']='sev'; D['AZE']='sev'
put('sev','UKR',"Odessa,Mykolayiv,Kherson,Zaporizhzhya,Dnipropetrovs'k,Donets'k,Luhans'k"); D['UKR']='ukr'; D['MDA']='ukr'
# Turkey and the east
put('con','TUR','Kirklareli,Edirne,Istanbul,Tekirdag,Çanakkale,Sakarya,Kocaeli,Yalova,Bursa,Balikesir,Bilecik,Kütahya')
put('ank','TUR','Giresun,Ordu,Samsun,Sinop,Kastamonu,Bartın,Zinguldak,Düzce,Bolu,Ankara,Eskisehir,Çankiri,Karabük,Tokat,Sivas,Çorum,Amasya,Yozgat,Kirsehir,Kinkkale')
put('smy','TUR','Izmir,Aydin,Mugla,Antalya,Mersin,Adana,Konya,Karaman,Nigde,Kayseri,Isparta,Manisa,Denizli,Burdur,Aksaray,Nevsehir,Usak,Afyonkarahisar,K. Maras,Malatya,Osmaniye')
put('syr','TUR','Hatay,Kilis,Gaziantep,Sanliurfa,Mardin,Adiyaman'); D['TUR']='arm'; D['IRN']='arm'
for c in ('SYR','IRQ','LBN','ISR','PSX','JOR','SAU','KWT'): D[c]='syr'
D['EGY']='syr'; D['LBY']='none'
# West and north
D['ESP']='spa'; put('isl','ESP','Baleares'); put('lvp','GBR','Staffordshire,Stoke-on-Trent,Shropshire,Telford and Wrekin,Wolverhampton,Walsall'); D['PRT']='por'; D['GIB']='spa'; D['AND']='spa'; D['MCO']='mar'; D['SMR']='ven'; D['VAT']='rom'; D['LIE']='tyr'
put('naf','ESP','Ceuta,Melilla')
D['MAR']='naf'; D['DZA']='naf'; D['TUN']='tun'; D['SAH']='naf'; D['MRT']='naf'; D['MLI']='naf'
D['BEL']='bel'; D['LUX']='bel'; D['NLD']='hol'; D['DNK']='den'; D['SWE']='swe'; D['NOR']='nwy'; D['CHE']='swi'
D['ISL']='isl'; D['IRL']='isl'; D['CYP']='isl'; D['CYN']='isl'; D['FRO']='isl'; D['IMN']='isl'; D['JEY']='isl'; D['GGY']='isl'; D['MLT']='isl'; D['ALD']='isl'
GB={'Northern Ireland':'isl','West Wales and the Valleys':'wal','East Wales':'wal','North West':'lvp','West Midlands':'wal','South West':'wal','Eastern':'edi','North Eastern':'edi','North East':'yor',
'South Western':'cly','Yorkshire and the Humber':'yor','East Midlands':'yor','East':'lon','South East':'lon','Greater London':'lon','Highlands and Islands':'cly'}
put('edi','GBR','Moray'); put('isl','GBR','Orkney,Shetland Islands,Eilean Siar')
parts=defaultdict(list); skipped=defaultdict(int)
VIEW=box(-45,18,130,83)
for f in d['features']:
    p=f['properties']; a=p['adm0_a3']; n=p['name'] or p['name_en'] or ''
    prov=R.get((a,n)) or (GB.get(p.get('region')) if a=='GBR' else None) or D.get(a)
    g=f['geometry']
    if g is None: continue
    g=shape(g)
    if not g.intersects(VIEW): continue
    if not prov: skipped[a+':'+n]+=1; continue
    g=make_valid(g)
    def add(pr,gg):
        if not gg.is_empty: parts[pr].append(gg)
    if a=='GBR' and n=='Highland':
        cut=Polygon([(-4.2,60),(-4.35,58.0),(-4.9,57.4),(-4.9,56),(0,56),(0,60)]); add('edi',g.intersection(cut)); add('cly',g.difference(cut)); continue
    if a=='GBR' and n=='Northumberland':
        cut=box(-4,54,-2.25,55.6); add('lvp',g.intersection(cut)); add('yor',g.difference(cut)); continue
    if a=='POL' and n=='Silesian':
        cut=box(18.3,49,20.2,49.93); add('gal',g.intersection(cut)); add('sil',g.difference(cut)); continue
    if a=='MDA':
        cut=box(20,44,32,46.75); add('sev',g.intersection(cut)); add('ukr',g.difference(cut)); continue
    if a=='PRT' or (a=='ESP' and prov=='spa'): g=g.intersection(box(-12,35.9,8,46))
    if a=='EGY': g=g.intersection(box(32.6,27,36,33))
    if a=='GRL' or a=='SJM': continue
    add(prov,g)
print('skipped',dict(skipped))
# project + magnify the crowded middle of Europe
T=Transformer.from_crs('EPSG:4326','+proj=lcc +lat_1=40 +lat_2=62 +lat_0=50 +lon_0=14 +ellps=WGS84',always_xy=True)
CX,CY=T.transform(11.5,48.6); K=0.75; RR=2.6e6
def warp(x,y):
    X,Y=T.transform(x,y); dx=np.asarray(X)-CX; dy=np.asarray(Y)-CY
    r=np.sqrt(dx*dx+dy*dy)/RR
    m=(1+K)/(1+K*r)
    return dx*m,dy*m*0.925
# frame in warped metres
xl=float(warp(-19.5,45)[0])
xr=float(warp(50.5,43)[0]); yb=float(warp(19,33.9)[1]); yt=float(warp(26,72.3)[1])
S=2000/(xr-xl); H=(yt-yb)*S
print('frame',xl,xr,yb,yt,'height',H)
def toMap(x,y):
    a,b=warp(x,y); return (a-xl)*S,(yt-b)*S
def dens(g): return g.segmentize(0.25)
feats=[]
from shapely.geometry import LineString as LS
br=[LS([toMap(9.62,55.5),toMap(9.95,55.46)]),LS([toMap(10.6,55.35),toMap(11.35,55.42)]),LS([toMap(12.35,55.75),toMap(13.2,55.8)])]
BR=[br[0].buffer(4.5),br[1].buffer(4.5),br[2].buffer(5)]
for pr,gs in parts.items():
    u=unary_union([g.buffer(0.0006) for g in gs]).intersection(box(-40,20,130,83))
    u=transform(toMap,dens(u)); u=make_valid(u).intersection(box(-30,-30,2030,H+30))
    if pr=='den': u=unary_union([u,*BR])
    if pr=='swe': u=u.difference(unary_union(BR))
    if u.is_empty: continue
    if pr=='none': continue
    feats.append({'type':'Feature','properties':{'id':pr},'geometry':mapping(u)})
json.dump({'type':'FeatureCollection','features':feats},open(W+'land_raw.json','w'))
json.dump({'W':2000,'H':H,'xl':xl,'yt':yt,'S':S},open(W+'frame.json','w'))
lk=json.load(open(W+'ne_10m_lakes.geojson')); lf=[]
for f in lk['features']:
    if f['geometry'] is None: continue
    g=make_valid(shape(f['geometry']))
    if g.intersects(box(-12,33,56,71)) and f['properties'].get('name') in ('Lake Ladoga','Vänern','Lake Onega','Lake Saimaa','Lake Peipus','Vättern','Lake Beloye','Lake Sevan','Lake Urmia','Lake Tuz','Lake Van','IJsselmeer','Päijänne','Rybinsk Reservoir','Inarijrvi'):
        lf.append({'type':'Feature','properties':{'id':'lake','n':f['properties'].get('name')},'geometry':mapping(make_valid(transform(toMap,dens(g))))})
json.dump({'type':'FeatureCollection','features':lf},open(W+'lakes_raw.json','w')); print('lakes',[f['properties']['n'] for f in lf])
