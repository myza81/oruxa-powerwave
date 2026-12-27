"""Browser-test/owner-UAT harness only; not a deployment launcher.

Loopback-only IC-01 runtime with explicit test flags and worktree-local state.
"""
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
import uuid

ROOT = Path(__file__).resolve().parents[2]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['start', 'serve', 'stop'])
    parser.add_argument('--backend-port', type=int, default=31542)
    parser.add_argument('--frontend-port', type=int, default=31543)
    parser.add_argument('--nf-enabled', action='store_true', help='Explicit isolated local NF test configuration; default is OFF.')
    parser.add_argument('--ben5k-enabled', action='store_true', help='Explicit synthetic BEN clock-test support, matching the existing browser harness; default is OFF.')
    args = parser.parse_args()
    if args.backend_port == args.frontend_port or any(not 1 <= p <= 65535 for p in (args.backend_port, args.frontend_port)):
        parser.error('Backend/frontend need distinct valid ports.')
    local = ROOT / '.local-data'
    state = local / f'ic01-runtime-{args.backend_port}-{args.frontend_port}.json'
    if args.action == 'stop':
        data = json.loads(state.read_text())
        request = urllib.request.Request(f"http://127.0.0.1:{data['frontend']}/__ic01_stop", data=b'', headers={'X-Task-Token': data['token']})
        urllib.request.urlopen(request, timeout=5).close()
        for _ in range(100):
            with socket.socket() as backend, socket.socket() as frontend:
                backend.settimeout(.2)
                frontend.settimeout(.2)
                if backend.connect_ex(('127.0.0.1', data['backend'])) and frontend.connect_ex(('127.0.0.1', data['frontend'])):
                    print('Stopped only this IC-01 runtime. Its workspace state was ephemeral.')
                    return
            time.sleep(.1)
        raise SystemExit('Shutdown requested; ports have not both closed. No other process was stopped.')
    if args.action == 'start':
        for port in (args.backend_port, args.frontend_port):
            with socket.socket() as probe:
                probe.bind(('127.0.0.1', port))
        local.mkdir(exist_ok=True)
        log = open(local / f'ic01-runtime-{args.backend_port}-{args.frontend_port}.log', 'a', encoding='utf-8')
        command = [sys.executable, str(Path(__file__).resolve()), 'serve', '--backend-port', str(args.backend_port), '--frontend-port', str(args.frontend_port)]
        if args.nf_enabled:
            command.append('--nf-enabled')
        if args.ben5k_enabled:
            command.append('--ben5k-enabled')
        subprocess.Popen(command, cwd=ROOT, stdout=log, stderr=log, stdin=subprocess.DEVNULL,
                         creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        for _ in range(120):
            try:
                urllib.request.urlopen(f'http://127.0.0.1:{args.backend_port}/health', timeout=1).close()
                with urllib.request.urlopen(f'http://127.0.0.1:{args.frontend_port}/config.js', timeout=1) as response:
                    config = json.loads(response.read().decode().split('=', 1)[1].rstrip(';'))
                if config['featureFlags']['nominalFrequencyOverride'] != args.nf_enabled or config['featureFlags']['rmsDisplay'] is not True:
                    raise SystemExit('Runtime flag mismatch; inspect the task log.')
                print(f'Frontend: http://127.0.0.1:{args.frontend_port}/index.html\nBackend: http://127.0.0.1:{args.backend_port}/health\nIsolated local NF flag: {args.nf_enabled}')
                return
            except OSError:
                time.sleep(.5)
        raise SystemExit('Startup did not become healthy. Inspect the IC-01 task log.')

    import uvicorn
    sys.path.insert(0, str(ROOT / 'backend'))
    local.mkdir(exist_ok=True)
    token = secrets.token_urlsafe(32)
    os.environ['STORAGE_PATH'] = str(local / ('ic01-storage-' + uuid.uuid4().hex))
    os.environ['CORS_ORIGINS'] = f'http://127.0.0.1:{args.frontend_port}'
    os.environ['ENVIRONMENT'] = 'development'
    os.environ['APP_VERSION'] = 'local'
    # Only this explicit local launcher sets the isolated test flag. Application
    # settings still read it centrally in config.py; deployment defaults are untouched.
    os.environ['NOMINAL_FREQUENCY_MANUAL_OVERRIDE_ENABLED'] = '1' if args.nf_enabled else '0'
    os.environ['BEN5K_EXPERIMENTAL_ENABLED'] = '1' if args.ben5k_enabled else '0'
    server = uvicorn.Server(uvicorn.Config('app.main:create_app', factory=True, host='127.0.0.1', port=args.backend_port, timeout_graceful_shutdown=5))

    class Handler(http.server.SimpleHTTPRequestHandler):
        def do_GET(self):
            if self.path.split('?')[0] == '/__ic01_pinned_main.html':
                # Test reference through real loopback HTTP (route.fulfill can
                # trigger Chromium's local-network permission guard).
                body = subprocess.check_output(['git', 'show', 'f120f9bc40c7a2a84b4b21f30df27d97cf61f285:frontend/index.html'], cwd=ROOT)
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            elif self.path.split('?')[0] == '/config.js':
                body = ('window.POWERWAVE_CONFIG=' + json.dumps({
                    'apiBaseUrl': f'http://127.0.0.1:{args.backend_port}', 'environment': 'development', 'buildVersion': 'ic01-local',
                    # RMS display is released in development by the existing
                    # backend/config.js authority. This launcher is local DEV only.
                    'featureFlags': {'nominalFrequencyOverride': args.nf_enabled, 'rmsDisplay': True},
                }) + ';').encode()
                self.send_response(200)
                self.send_header('Content-Type', 'application/javascript')
                self.send_header('Content-Length', str(len(body)))
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                self.wfile.write(body)
            else:
                super().do_GET()

        def do_POST(self):
            if self.path != '/__ic01_stop' or self.headers.get('X-Task-Token') != token:
                self.send_error(403)
                return
            self.send_response(204)
            self.end_headers()
            server.should_exit = True

    frontend = http.server.ThreadingHTTPServer(('127.0.0.1', args.frontend_port), functools.partial(Handler, directory=str(ROOT / 'frontend')))
    state.write_text(json.dumps({'pid': os.getpid(), 'token': token, 'backend': args.backend_port, 'frontend': args.frontend_port, 'nf_enabled': args.nf_enabled, 'ben5k_enabled': args.ben5k_enabled}))
    threading.Thread(target=frontend.serve_forever, daemon=True).start()
    try:
        server.run()
    finally:
        frontend.shutdown()
        frontend.server_close()
        if state.exists() and json.loads(state.read_text()).get('token') == token:
            state.unlink()


if __name__ == '__main__':
    main()
