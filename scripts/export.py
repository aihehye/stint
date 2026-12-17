"""Compose captured 1280x720 race frames and broadcast graphics for X."""
from pathlib import Path
import json,subprocess

from PIL import Image,ImageDraw,ImageFont
from functools import lru_cache
folder=Path('exports/frames/cut2')
count=960
fps=30
@lru_cache(None)
def font(n,italic=False):
    return ImageFont.truetype('C:/Windows/Fonts/arialb'+('i' if italic else 'd')+'.ttf',n)
def frame(i):
    im=Image.open(folder/f'{i:04}.jpg').convert('RGB')
    t,no,cam,pos,d=json.loads((folder/f'{i:04}.json').read_text())
    g=ImageDraw.Draw(im,'RGBA')
    white='#ffffff'
    def txt(x,y,val,size,clr=white,ital=False,anchor='lm'):
        g.text((x,y),str(val),font=font(size,ital),fill=clr,anchor=anchor)
    def box(x,y,w,h,clr=(7,10,18,229)):
        g.rectangle((x,y,x+w,y+h),fill=clr)
    names={63:'RUSSELL',1:'VERSTAPPEN',4:'NORRIS',11:'PÉREZ',24:'ZHOU'}
    codes={4:'NOR',1:'VER',16:'LEC',24:'ZHO',11:'PER'}
    colors={'SOFT':'#ff454c','MEDIUM':'#ffdb27','HARD':white}
    team={63:'#00dfbe',1:'#53a2ff',4:'#ff8519',11:'#53a2ff',24:'#50dc2a'}[no]
    shot=d['shot']
    tyre=d['compound']
    ink=colors.get(tyre,white)
    place='SILVERSTONE' if i<516 else 'MIAMI' if i<768 else 'MONZA'
    x=36
    box(x,32,281,40)
    box(x,32,5,40,'#ff2139')
    txt(x+17,52,'PITWALL',21,white,True)
    txt(x+130,53,place+'   /   24',14)
    if place=='MIAMI':
        box(x,74,281,30,'#ffd738')
        txt(x+16,89,'SAFETY CAR',15,'#0c1017',True)
        txt(x+148,89,'RECONSTRUCTION',12,'#0c1017')
    elif place=='SILVERSTONE' and cam!='TYRES':
        tag={'launch':'LIGHTS OUT','heli':'HELICOPTER','cockpit':'ONBOARD','pass':'TRACKSIDE','chase':'CHASE'}[shot]
        box(x,74,148,28)
        txt(x+16,88,tag,14,'#52ffbc' if i<90 else white,True)
    if cam=='TYRES' or shot=='service':
        pack={r[0]:r for r in d['pack']}
        box(914,32,330,32)
        for u,label in zip([932,1009,1104,1185],['DRIVER','TYRE','LAPS','PITS']):txt(u,48,label,13,'#dce2f2')
        for j,n in enumerate([24,4,11] if cam=='TYRES' else [4,1,16]):
            comp,age,stops=pack[n][6:9]
            y=66+j*35
            box(914,y,330,33,(35,42,56,241) if n==no else (7,10,18,216))
            if n==no:box(914,y,5,33,colors[comp])
            for u,val,size,clr in zip([932,1009,1120,1198],[codes[n],comp,age,stops],[18,15,16,16],[white,colors[comp],white,white]):
                txt(u,y+17,val,size,clr)
    if shot=='rubber':
        box(x,586,286,98)
        box(x,586,6,98,ink)
        txt(x+20,617,tyre,39,ink,True)
        txt(x+20,662,f'{no:02}   '+names[no],19)
        txt(x+175,662,str(d['speedKph'])+' KM/H',14)
    elif shot in ('service','entry','exit'):
        pit=d.get('pit')
        box(x,583,317,102)
        box(x,583,6,102,team)
        txt(x+19,606,'04   NORRIS    /    PIT '+dict(entry='ENTRY',service=('STOP' if d['speedKph']==0 else 'ENTRY' if not pit['progress'] else 'EXIT'),exit='EXIT')[shot],18,white,True)
        txt(x+19,651,d['speedKph'],36,white,True)
        txt(x+77,659,'KM/H',13)
        if shot=='service' and pit:
            txt(x+140,646,'%.2f s'%(pit['progress']*pit['service']),24)
            txt(x+140,671,'EST. STOP',11,'#c6c7d5')
        txt(x+250,654,tyre[0],19,ink,True,'mm')
        g.ellipse((x+230,632,x+270,672),outline=ink,width=4)
    elif shot not in ['wide','safety']:
        box(x,587,330,97)
        box(x,587,5,97,team)
        txt(x+17,610,f'{no:02}   '+names[no],19,white,True)
        txt(x+262,610,'P'+str(pos),19,team,True)
        txt(x+16,647,d['speedKph'],32,white,True)
        txt(x+84,651,'KM/H',13)
        txt(x+151,648,'G'+str(d['gear']),19)
        txt(x+206,648,'DRS',15,'#55ffa0' if d['drsOpen'] else '#a8acb4')
        txt(x+260,648,tyre[0]+str(d['age'])+'L',14,ink)
        box(x+15,673,296,3,(83,85,94,247))
        box(x+15,673,max(1,296*min(d['rpm']/13000,1)),3,team)
    if 740<=i<828:
        # Compact session change graphic over the actual imported Monza replay.
        slide=max(0,(754-i)/14,(i-813)/14)
        u=899+int(410*slide**3)
        box(u,32,345,123)
        txt(u+16,53,'OPENF1    /    SESSION',14)
        txt(u+255,53,'REPLAY',13,'#b7bbca')
        for j,venue in enumerate(['Miami Grand Prix','Italian Grand Prix']):
            active=(i>=768)==bool(j)
            y=72+j*40
            if active:
                box(u,y,345,38,(46,53,68,244))
                box(u,y,4,38,'#ff253d')
            txt(u+17,y+19,'2024',14,'#bac4d4')
            txt(u+76,y+19,venue,17,white if active else '#a0a8ba')
            txt(u+270,y+19,'Race',14)
    if i>=854:
        y=32-int(150*max(0,(870-i)/16)**3)
        box(887,y,357,89)
        box(887,y,6,89,'#ff2139')
        txt(906,y+32,'MONZA',36,white,True)
        txt(907,y+67,'ITALIAN GRAND PRIX    /    RACE REPLAY',14)
    return im

def encode():
    proc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1280x720','-r','30','-i','-','-i','exports/f1-pitwall-mix.wav','-c:v','libx264','-threads','6','-preset','fast','-crf','16','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart',str(folder/'new.mp4')],stdin=subprocess.PIPE)
    for i in range(count):
        proc.stdin.write(frame(i).tobytes())
    proc.stdin.close()
    if proc.wait():raise RuntimeError('ffmpeg failed')

if __name__=='__main__':encode()
