"""Isolated Slice 1A runtime. Start/stop affects only this launcher's loopback server."""
import argparse
import functools
import http.server
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import threading
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
STATE = ROOT / '.local-data' / 'cc-slice1a-runtime.json'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['start', 'serve', 'stop'])
    parser.add_argument('--backend-port', type=int, default=31540)
    parser.add_argument('--frontend-port', type=int, default=31541)
    args = parser.parse_args()
    if args.backend_port == args.frontend_port or any(not 1 <= port <= 65535 for port in (args.backend_port, args.frontend_port)):
        parser.error('Backend and frontend need distinct valid ports.')
    if args.action == 'stop':
        data = json.loads(STATE.read_text())
        request = urllib.request.Request(f"http://127.0.0.1:{data['frontend']}/__slice1a_stop", data=b'', headers={'X-Task-Token': data['token']})
        urllib.request.urlopen(request, timeout=5).close()
        for _ in range(100):
            with socket.socket() as backend, socket.socket() as frontend:
                backend.settimeout(0.2)
                frontend.settimeout(0.2)
                if backend.connect_ex(('127.0.0.1', data['backend'])) and frontend.connect_ex(('127.0.0.1', data['frontend'])):
                    print('Stopped this worktree runtime; workspace data is ephemeral.')
                    return
            time.sleep(0.1)
        raise SystemExit('Shutdown requested; ports have not both closed yet. No other process was stopped.')
    if args.action == 'start':
        for port in (args.backend_port, args.frontend_port):
            with socket.socket() as probe:
                probe.bind(('127.0.0.1', port))
        STATE.parent.mkdir(exist_ok=True)
        log = open(STATE.parent / 'cc-slice1a-runtime.log', 'a', encoding='utf-8')
        command = [sys.executable, str(Path(__file__).resolve()), 'serve', '--backend-port', str(args.backend_port), '--frontend-port', str(args.frontend_port)]
        subprocess.Popen(command, cwd=ROOT, stdout=log, stderr=log, stdin=subprocess.DEVNULL,
                         creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        for _ in range(120):
            try:
                urllib.request.urlopen(f'http://127.0.0.1:{args.backend_port}/health', timeout=1).close()
                print(f'Frontend: http://127.0.0.1:{args.frontend_port}/index.html\nBackend: http://127.0.0.1:{args.backend_port}/health')
                return
            except OSError:
                time.sleep(0.5)
        raise SystemExit('Startup did not become healthy. Inspect .local-data/cc-slice1a-runtime.log')
    import uvicorn
    import uuid
    sys.path.insert(0, str(ROOT / 'backend'))
    token = secrets.token_urlsafe(32)
    os.environ['STORAGE_PATH'] = str(STATE.parent / ('cc-storage-' + uuid.uuid4().hex))
    os.environ['CORS_ORIGINS'] = f'http://127.0.0.1:{args.frontend_port}'
    os.environ['ENVIRONMENT'] = 'development'
    os.environ['APP_VERSION'] = 'local'
    # Bound shutdown of this local process after browser tests have closed.
    server = uvicorn.Server(uvicorn.Config('app.main:create_app', factory=True, host='127.0.0.1', port=args.backend_port, timeout_graceful_shutdown=5))

    class Handler(http.server.SimpleHTTPRequestHandler):
        def do_GET(self):
            if self.path.split('?')[0] == '/config.js':
                body = ('window.POWERWAVE_CONFIG=' + json.dumps({'apiBaseUrl': f'http://127.0.0.1:{args.backend_port}', 'environment': 'development', 'buildVersion': 'local'}) + ';').encode()
                self.send_response(200)
                self.send_header('Content-Type', 'application/javascript')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                super().do_GET()

        def do_POST(self):
            if self.path != '/__slice1a_stop' or self.headers.get('X-Task-Token') != token:
                self.send_error(403)
                return
            self.send_response(204)
            self.end_headers()
            server.should_exit = True

    frontend = http.server.ThreadingHTTPServer(('127.0.0.1', args.frontend_port), functools.partial(Handler, directory=str(ROOT / 'frontend')))
    STATE.write_text(json.dumps({'pid': os.getpid(), 'token': token, 'backend': args.backend_port, 'frontend': args.frontend_port}))
    threading.Thread(target=frontend.serve_forever, daemon=True).start()
    try:
        server.run()
    finally:
        frontend.shutdown()
        frontend.server_close()
        if STATE.exists() and json.loads(STATE.read_text()).get('token') == token:
            STATE.unlink()


if __name__ == '__main__':
    main()
