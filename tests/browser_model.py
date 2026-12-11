"""Exercise the real single-thread browser engine. Optional argument replays a pinned GGUF from disk."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import sys
import threading

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[1]
model_file = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else None


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == '/harness':
            data = b'<!DOCTYPE html><meta charset=utf-8><title>Local model smoke test</title><input type=file>'
            self.send_response(200)
            self.send_header('Content-Type', 'text/html')
            self.end_headers()
            self.wfile.write(data)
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
            if model_file:
                page.locator('input').set_input_files(model_file)
            result = page.evaluate("""async () => {
              const {SITES,planDay} = await import('/astro.mjs');
              const {planWithTrace,generateBrief} = await import('/runtime/night-window.mjs');
              const run=await planWithTrace({date:'2026-12-11',siteA:SITES[0],siteB:SITES[1],threshold:-18},{planDay});
              let refused=false;
              try {await generateBrief(run, {approved:false});} catch {refused=true;}
              const expensive=()=>performance.getEntriesByType('resource').filter(r=>/gguf|wllama/.test(r.name)).map(r=>new URL(r.name).pathname);
              const before=expensive();
              const modelFile=document.querySelector('input').files[0];
              const brief=await generateBrief(run,{approved:true,modelFile});
              return {refused,before,after:expensive(),model:brief.model,text:brief.text,
                      computedMinutes:run.plan.totalMinutes,agentCalls:run.trace.length};
            }""")
            assert result['refused'] and not result['before'] and result['text']
            if model_file:
                assert not any('.gguf' in path for path in result['after'])
            print(json.dumps(result, ensure_ascii=True))
            browser.close()
    finally:
        server.shutdown()
