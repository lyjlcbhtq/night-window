"""Exercise the real single-thread browser engine. Optional argument replays a pinned GGUF from disk."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import shutil
import sys
import threading

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[1]
model_file = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else None
remote = 'https://huggingface.co/unsloth/SmolLM2-135M-Instruct-GGUF/resolve/9e6855bc4be717fca1ef21360a1db4b29d5c559a/SmolLM2-135M-Instruct-Q4_K_M.gguf'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == '/harness':
            data = b'<!DOCTYPE html><meta charset=utf-8><title>Local model smoke test</title>'
            self.send_response(200)
            self.send_header('Content-Type', 'text/html')
            self.end_headers()
            self.wfile.write(data)
        elif model_file and self.path == '/runtime/night-window.mjs':
            source = (root / 'runtime/night-window.mjs').read_text('utf-8')
            assert source.count(remote) == 1
            data = source.replace(remote, '/fixture.gguf').encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.end_headers()
            self.wfile.write(data)
        elif model_file and self.path == '/fixture.gguf':
            self.send_response(200)
            self.send_header('Content-Length', str(model_file.stat().st_size))
            self.end_headers()
            with model_file.open('rb') as source:
                shutil.copyfileobj(source, self.wfile, 128 * 1024)
        else:
            super().do_GET()


with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=root)) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            chrome = Path(os.environ['ProgramFiles']) / 'Google/Chrome/Application/chrome.exe'
            launch = {'executable_path': str(chrome)} if chrome.exists() else {'channel': 'msedge'}
            browser = pw.chromium.launch(headless=True, args=['--renderer-process-limit=2'], **launch)
            page = browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/harness')
            result = page.evaluate("""async () => {
              const {SITES,planDay} = await import('/astro.mjs');
              const {planWithTrace,generateBrief} = await import('/runtime/night-window.mjs');
              const run=await planWithTrace({date:'2026-12-11',siteA:SITES[0],siteB:SITES[1],threshold:-18},{planDay});
              let refused=false;
              try {await generateBrief(run, {approved:false});} catch {refused=true;}
              const expensive=()=>performance.getEntriesByType('resource').filter(r=>/gguf|wllama/.test(r.name)).map(r=>new URL(r.name).pathname);
              const before=expensive();
              const brief=await generateBrief(run,{approved:true});
              return {refused,before,after:expensive(),model:brief.model,text:brief.text,
                      computedMinutes:run.plan.totalMinutes,agentCalls:run.trace.length};
            }""")
            assert result['refused'] and not result['before'] and result['text']
            print(json.dumps(result, ensure_ascii=True))
            browser.close()
    finally:
        server.shutdown()
