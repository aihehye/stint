"""Mix only recordings. Inputs are Mixkit effects in the local source cache."""
from pathlib import Path
from functools import lru_cache
import json, subprocess
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt
from scipy.ndimage import gaussian_filter1d

root=Path('exports/frames')
folder=root/'cut2'
rate=48000
audio=np.zeros((32*rate,2))
cues=[]
names={1553:'ATV engine motor hum',1538:'Fast car drive by',1484:'Speeding swoosh',
       2725:'Motorcycle engine shifting gears',2723:'Racing motorbike speeding up',2732:'Motorcycle passing by',
       2724:'Racing motorcycle accelerating',817:'Garage pneumatic screwer',2722:'Race bike engine',2730:'Road bike changing gears'}
@lru_cache(None)
def get(key):
    file=next((root/'source').glob(str(key)+'*'))
    a,sr=sf.read(file,always_2d=True)
    return a.mean(axis=1),sr,file.name

def take(key,offset,duration,speed,high,low,rpm=None):
    a,sr,name=get(key)
    t=np.arange(round(duration*rate))/rate
    if rpm is None:
        read=t*speed
    else:
        rpm=gaussian_filter1d(np.array(rpm,float),1.15)
        curve=.70+.30*np.clip(rpm/11000,.19,1.24)
        read=np.cumsum(speed*np.interp(t*30,np.arange(len(curve)),curve))/rate
    x=np.interp(sr*(offset+read),np.arange(len(a)),a,right=0)
    x=sosfilt(butter(3,[low,high],btype='bandpass',fs=rate,output='sos'),x)
    return x/(np.std(x)+1e-8)

def cue(role,key,start,end,db,offset=0,speed=1,high=1200,pan=0,fade=.18,low=48,drive=False):
    pos=round(start*rate)
    rpm=[r['rpm'] for r in rows[round(start*30):round(end*30)]] if drive else None
    x=take(key,offset,end-start,speed,high,low,rpm)
    t=np.arange(len(x))/rate
    env=np.sin(np.clip(np.minimum(t,end-start-t)/fade,0,1)*np.pi/2)**2
    p=np.linspace(*pan,len(x)) if isinstance(pan,tuple) else np.full(len(x),pan)
    audio[pos:pos+len(x)]+=np.sqrt(np.array([1-p,1+p]).T)*(x*env*10**(db/20))[:,None]
    kind='whoosh' if key in (1538,1484,'mixkit-air','short','transition','fast-small','flying','cinematic','vacuum') else 'mechanical' if key in (817,'mixkit-gear') else 'vehicle'
    peak=start+np.argmax(np.sum((x*env)[:len(x)//960*960].reshape(-1,960)**2,axis=1))*.02+.01
    cues.append(dict(start=start,end=end,file=names.get(key,get(key)[2]),source=get(key)[2],label=role,role=kind,
                     t=round(peak,3) if start else 0,anchor='peak' if start else 'start',
                     bed=role in ('rolling tyres','pit ambience','rotor distance','intake','straight'),
                     same_source=role in ('release','tighten'),level=db,cutoff=high,rpm=drive,_layer=role in ('opposite axle','lock','acceleration')))

def loops():
    # Crossfade the boundaries of the in-app motor and airflow loops.
    out=Path('public/audio')
    out.mkdir(exist_ok=True)
    for name,x in [
        ('power',take(1553,10,4,.93,430,55)+.52*take(2724,.45,4,.76,860,100)),
        ('air',take(1538,1,2.5,.62,2600,310)+take('transition',.6,2.5,.69,1900,280)[::-1]),
        ('tools',take(817,0,.48,.94,2550,120)+.45*take('mixkit-gear',.18,.48,.83,2700,90))]:
        n=round(.22*rate)
        if name!='tools':
            alpha=np.linspace(0,1,n)
            x[:n]=alpha*x[:n]+(1-alpha)*x[-n:]
            x=x[:-n]
        else:
            x[:240]*=np.linspace(0,1,240)
            x[-480:]*=np.linspace(1,0,480)
        sf.write(out/(name+'.wav'),x*.92/np.max(abs(x)),rate)

def mix():
    global rows
    rows=[json.loads((folder/f'{i:04}.json').read_text())[-1] for i in range(960)]
    cue('launch torque',1553,0,3.4,-19,7,.95,520,-.12,.035,drive=True)
    cue('acceleration',2725,0,3.14,-20,5,.91,1210,.18,.065,drive=True)
    cue('pack',1538,1.34,4.78,-23,0,.84,1750,(-.55,.75))
    cue('rotor distance',2724,2.86,5.25,-30,2,.56,375)
    cue('wind', 'transition',3.22,5.59,-29,.35,.82,1700)
    cue('cockpit',2723,4.87,7.23,-20,5.1,.77,730,0,.14,drive=True)
    cue('intake',1553,4.94,7.14,-22,18.4,.91,425)
    cue('airflow','mixkit-air',5.45,7.54,-26,0,.72,2200,(-.35,.28))
    cue('trackside pass',2732,6.69,10.2,-22,.92,.98,1650,(-.96,.98))
    cue('slipstream',1484,7.53,9.47,-23,.04,1.06,2900,(-.66,.72))
    cue('chase',2725,9.04,11.43,-20,8.5,.85,1080,.09,drive=True)
    cue('DRS','cinematic',9.17,11.14,-26,.0,.68,1650,(-.5,.51))
    cue('rolling tyres',1553,11.04,17.52,-30,22,.7,340)
    cue('soft','short',11.12,12.9,-32,0,.61,1250,(-.25,.21))
    cue('medium','flying',12.99,15.22,-32,0,.74,1490,(.57,-.36))
    cue('hard','fast-small',15.32,16.72,-33,0,.54,1700,(-.35,.5))
    cue('V8 pace car',1553,16.98,20,-24,4,.81,520,.14)
    
    cue('pit limiter',2730,19.52,21.63,-26,.55,.77,635,-.23,drive=True)
    cue('pit ambience',1553,20.58,25.77,-32,.15,.79,380)
    at=next(i for i,r in enumerate(rows) if (r.get('pit') or {}).get('progress',0)>0 and i>=630)/30
    for k,p in enumerate([.13,.69]):
        t=at+p*2.2
        cue('release' if not k else 'tighten',817,t,t+.56,-23,.0,.97+.12*k,2250,-.44,.018,115)
        cue('opposite axle',817,t+.094,t+.72,-27,.04,.77+.10*k,1900,.61,.025,170)
        cue('lock','mixkit-gear',t+.21,t+.75,-31,.10,.81,2600,.13,.04,130)
    cue('release car',2724,23.75,25.78,-23,.22,.79,930,0,.28,drive=True)
    cue('pit exit',1484,24.36,26.59,-25,.01,.91,2400,(.6,-.5))
    cue('Monza',2722,25.42,28.58,-20,3,.92,960,0,.19,drive=True)
    cue('straight',1553,25.59,29.27,-24,16,.91,490)
    cue('pass',1538,26.9,30.81,-22,.08,.93,2380,(-.76,.78))
    cue('pull back',2723,28.1,32,-29,1.7,.76,490,0,.86)
    cue('wind out','vacuum',28.38,32,-32,0,.6,1050,(.31,-.31),.66)
    # Soft compression only on transient peaks, then constant gain with true peak headroom.
    x=np.tanh(audio*1.38)
    sf.write(folder/'premix.wav',x,rate,'PCM_24')
    report={'duration':32,'library':'Mixkit', 'unique':len({c['file'] for c in cues}), 'cues':cues}
    Path('exports/cues.json').write_text(json.dumps(report,indent=2))
    print(len(cues),'events',report['unique'],'sources','service',at)
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',str(folder/'premix.wav'),'-af','loudnorm=I=-15:TP=-2:LRA=12','-ar','48000','-c:a','pcm_s24le','exports/f1-pitwall-mix.wav'],check=True)

if __name__=='__main__':
    loops()
    mix()
