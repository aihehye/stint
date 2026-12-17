"""Local-only receiver for deterministic 720p demo frames."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
frames=Path('exports/frames/cut2')
frames.mkdir(exist_ok=True,parents=True)
class Handler(BaseHTTPRequestHandler):
    protocol_version="HTTP/1.1"
    def do_POST(self):
        if self.headers.get('origin')!='http://localhost:5175' or not self.path[1:].isdigit():
            return self.send_error(403)
        n=int(self.path[1:])
        if not 0<=n<1400:return self.send_error(400)
        data=self.rfile.read(min(int(self.headers['Content-Length']),2000000))
        meta,im=data.split(b'\n',1)
        if not im.startswith(b'\xff\xd8'):return self.send_error(400)
        (frames/f'{n:04d}.json').write_text(json.dumps(json.loads(meta)))
        (frames/f'{n:04d}.jpg').write_bytes(im)
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin','http://localhost:5175')
        self.send_header("Content-Length","0")
        self.end_headers()
    def log_message(self,*args):pass
ThreadingHTTPServer(('127.0.0.1',5179),Handler).serve_forever()

