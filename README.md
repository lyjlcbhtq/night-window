# Night Window

When can two astronomy clubs on different continents see a dark sky at the same time? Night Window computes the intersection of their twilight intervals, shows it in each club’s civil time and exports the longest interval to a UTC calendar event. [Open the planner](https://lyjlcbhtq.github.io/night-window/)

Try Xiangtan and London on 11 December 2026 with astronomical twilight selected. The evening window is about 3 hours 51 minutes. In London it starts at 17:55 on 11 December. In Xiangtan the same interval starts at 01:55 on 12 December. Drag the time cursor to compare both solar elevations. [Open this example](https://lyjlcbhtq.github.io/night-window/?a=xiangtan&b=london&date=2026-12-11&depth=-18)

## How the network works

The site publishes a portable data-only agent network, a public manifest and a JavaScript runtime. The coordinator calls the solar calculation and reads its overlap through local capabilities. Exact times come from the astronomical calculation. The schedule and calendar work before any model download. [Agent manifest](agent-manifest.json) · [Network](night_window.network.json) · [Runtime](runtime/night-window.mjs)

Visitors can allow a second origin to supply a named twilight field guide. The runtime validates public JSON and executes it locally. The peer receives a request for its public files. Station choices and computed windows stay in the visitor’s browser. The execution trace identifies the agents and their tools. [Peer manifest](peer/agent-manifest.json) · [Reference specification](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md)

The optional field note uses a single-thread WebAssembly build of llama.cpp. After a visitor opts in, the browser loads 105,454,144 bytes of SmolLM2-135M-Instruct Q4_K_M weights from Hugging Face or from the local GGUF the visitor selected. Both paths verify SHA-256 `ed5fa30c487b282ec156c29062f1222e5c20875a944ac98289dbd242e947f747`. A local file stays on the device. The overlap reader compares the model’s next-token probabilities for two suitable planning priorities. The coordinator uses a second inference pass to select one of two prepared notes for that priority. Numerical times come from the solar calculation. The site releases the model after each run and requests no persistent weight cache. [Exact model file](https://huggingface.co/unsloth/SmolLM2-135M-Instruct-GGUF/blob/9e6855bc4be717fca1ef21360a1db4b29d5c559a/SmolLM2-135M-Instruct-Q4_K_M.gguf) · [Base model](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct)

The browser runtime accepts this application’s read-only capability vocabulary and the published Twilight Field Guide. It uses the reference nsDeploy graph and validation modules, named internal calls and a closed peer policy. The remote GET requests omit credentials and referrers. Once fetched, the peer graph receives only the length of the longest interval in the caller’s memory. The browser-local model is the site’s inference implementation. The release does not provide an MCP server, a BYOK service, or a general interpreter for arbitrary third-party agents. [Local actions](runtime/site-actions.mjs) · [Peer network](peer/twilight_field_guide.network.json)

## Reproduce the calculation

Serve this directory over HTTP with any static server. Python and Node provide two short commands for local development.

```sh
python -m http.server 8048 --bind 127.0.0.1
node --test tests/*.test.mjs
```

Open `http://127.0.0.1:8048`. Every observation date spans midnight to midnight UTC. City coordinates are representative city centres and output times use IANA time zones. Solar elevation is geometric. Cloud cover, moonlight and terrain affect real observing conditions. [USNO solar coordinates](https://aa.usno.navy.mil/faq/sun_approx) · [NOAA solar equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF) · [USNO twilight definitions](https://aa.usno.navy.mil/faq/RST_defs)

The Node tests cover the solar calculation, daylight-saving transitions, polar conditions, graph validation, user consent and peer data boundaries. On Windows with Python Playwright and Chrome or Edge installed, `python tests/browser_model.py` exercises the real WASM model path. An optional argument supplies the same checksum-pinned GGUF from disk for an offline weight replay. The test opens one temporary headless browser and shuts it down after the two agents select their note.

## Credits

Created with OpenAI Codex for the Open Agentic Web Challenge. The original application code uses the MIT license. The vendored graph and validation code comes from Cognizant’s reference example at commit `845c280` under Apache 2.0. The Wllama 2.3.7 package and its embedded llama.cpp runtime carry their respective MIT notices. The model weights retain their Apache 2.0 terms. The fonts use the SIL Open Font License. [Application](LICENSE) · [Cognizant reference source](https://github.com/cognizant-ai-labs/agentic-web/tree/845c2806f84c86d7d653c50ed577fda670ce138f/examples/guesthouse_agentified/runtime/generated) · [Reference license](runtime/vendor/nsdeploy/LICENSE.txt) · [Wllama license](runtime/vendor/wllama/LICENSE.txt) · [llama.cpp license](runtime/vendor/wllama/llama.cpp-LICENSE.txt) · [Cormorant Garamond](assets/cormorantgaramond-OFL.txt) · [DM Sans](assets/dmsans-OFL.txt)
