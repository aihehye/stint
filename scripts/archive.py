"""Cache the British GP opening laps in the same format used for replay windows."""
import requests, time, json, datetime as dt
from pathlib import Path
base='https://api.openf1.org/v1/'
def get(path):
    for attempt in range(4):
        time.sleep(1.2+attempt*2)
        r=requests.get(base+path,timeout=60)
        print(path,r.status_code,len(r.content),flush=True)
        if r.ok:return r.json()
    r.raise_for_status()
def seconds(t):
    return dt.datetime.fromisoformat(t).timestamp()-1720360800 if t else 0
if __name__=='__main__':
    out={}
    for key in ['drivers','laps','stints','position','intervals','race_control','team_radio']:
        rows=get(key+'?session_key=9558')
        out[key]=[r for r in rows if seconds(r.get('date') or r.get('date_start'))<485 and r.get('lap_number',1)<=3]
    for key in ['location','car_data']:
        rows=get(key+'?session_key=9558&date>=2024-07-07T14:03:00&date<2024-07-07T14:08:05')
        out[key]=[[round(seconds(r['date']),3),r['driver_number']]+[r[k] for k in (['x','y'] if key=='location' else ['speed','rpm','n_gear','throttle','brake','drs'])] for r in rows]
    Path('public/silverstone.json').write_text(json.dumps(out,separators=(',',':')))