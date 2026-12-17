"""Check the exact animated poses from shots.js before encoding."""
from math import sin,cos,hypot
from pathlib import Path
folder=Path('exports/frames/cut2')
timeline=range(960)
intersections=[]
sc_gap=999

import json
pairs=0
bad=[]
lateral=0
service=0
prev={}
last=-100
for i in timeline:
    t,n,mode,pos,d=json.loads((folder/f'{i:04}.json').read_text())
    if not 0<t-last<.05:last=-100;prev={}
    last=t
    cars=d['pack']
    if d.get('pit') and 0<d['pit']['progress']<1:
        service+=1
        assert d['speedKph']==0
    for j,a in enumerate(cars):
        if not a[5]:
            assert abs(a[4])<=6.201
            if a[0] in prev:lateral=max(lateral,abs(a[4]-prev[a[0]]))
        if d.get('sc'):
            sc_gap=min(sc_gap,hypot(d['sc'][0]-a[1],d['sc'][2]-a[2]))
        for b in cars[:j]:
            pairs+=1
            dx,dz=a[1]-b[1],a[2]-b[2]
            if hypot(dx,dz)>8:continue
            sep=max(max(abs(dx*sin(r)+dz*cos(r))/6.3,abs(dx*cos(r)-dz*sin(r))/2.6) for r in [a[3],b[3]])
            # Separating-axis test for two oriented 5.70 x 2.15 metre footprints.
            theta=a[3]-b[3]
            c,s=abs(cos(theta)),abs(sin(theta))
            length=2.85*(1+c)+1.075*s
            width=1.075*(1+c)+2.85*s
            if all(abs(dx*sin(r)+dz*cos(r))<length and abs(dx*cos(r)-dz*sin(r))<width for r in (a[3],b[3])):
                intersections.append((i,a[0],b[0]))
            if sep<1:bad.append((i,round(t,2),a[0],b[0],round(sep,2)))
    prev={a[0]:a[4] for a in cars if not a[5]}
print(len(timeline),'frames',pairs,'car pairs',len(bad),'clearance failures',bad[:5])
print(service,'stationary service frames. Maximum continuous lateral change',round(lateral,3),'m per frame')
print('Footprint intersections',len(intersections),intersections[:5],'Minimum SC gap',round(sc_gap,3))
assert not intersections and 6.3<sc_gap<999
assert not bad and service>50 and lateral<.23
