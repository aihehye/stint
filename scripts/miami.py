"""Cache a neutralisation and pit sequence, including a clean lap for the venue."""
from archive import get
import datetime as dt, json
from pathlib import Path
def sec(t):
    return dt.datetime.fromisoformat(t).timestamp()-dt.datetime.fromisoformat('2024-05-05T20:00:00+00:00').timestamp() if t else 0
out={}
for key in ['drivers','laps','stints','position','intervals','race_control','team_radio','pit']:
    rows=get(key+'?session_key=9507')
    if key=='laps':rows=[r for r in rows if 26<=r['lap_number']<=31]
    elif key in ['position','intervals','race_control','team_radio','pit']:
        start={}
        for r in rows:
            if sec(r['date'])<2730:start[r.get('driver_number')]=r
        rows=list(start.values())+[r for r in rows if 2730<=sec(r['date'])<3080]
    out[key]=rows
for key in ['location','car_data']:
    out[key]=[]
    for a,b in [('45:29','48:30'),('48:30','51:22')]:
        rows=get(key+'?session_key=9507&date>=2024-05-05T20:'+a+'&date<2024-05-05T20:'+b)
        out[key].extend([[round(sec(r['date']),3),r['driver_number']]+[r[k] for k in (['x','y'] if key=='location' else ['speed','rpm','n_gear','throttle','brake','drs'])] for r in rows])
Path('public/miami.json').write_text(json.dumps(out,separators=(',',':')))
