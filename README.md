# Night Window

When can two astronomy clubs on different continents see a dark sky at the same time? Night Window computes the intersection of their twilight intervals, shows it in each club’s civil time and exports the longest interval to a UTC calendar event. [Open the planner](https://lyjlcbhtq.github.io/night-window/)

Try Xiangtan and London on 11 December 2026 with astronomical twilight selected. The evening window is about 3 hours 51 minutes. In London it starts at 17:55 on 11 December. In Xiangtan the same interval starts at 01:55 on 12 December. Drag the time cursor to compare both solar elevations. [Open this example](https://lyjlcbhtq.github.io/night-window/?a=xiangtan&b=london&date=2026-12-11&depth=-18)

## How the network works

The site publishes a portable data-only agent network, a public manifest and a JavaScript runtime. The coordinator calls the solar calculation and reads its overlap through local capabilities. Exact times come from the astronomical calculation. The schedule and calendar work before any model download. [Agent manifest](agent-manifest.json) · [Network](night_window.network.json) · [Runtime](runtime/night-window.mjs)

Visitors can allow a second origin to supply a named twilight field guide. The runtime validates public JSON and executes it locally. The peer receives a request for its public files. Station choices and computed windows stay in the visitor’s browser. The execution trace identifies the agents and their tools. [Peer manifest](peer/agent-manifest.json) · [Reference specification](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md)

The optional observing brief uses a pinned SmolLM2-135M-Instruct quantization with a single-thread WebAssembly runtime. Its first request transfers about 101 MiB of model weights. The browser checks their SHA-256 before inference. A generated brief is commentary. Use the displayed times and calendar event for scheduling. [Model release](https://huggingface.co/unsloth/SmolLM2-135M-Instruct-GGUF)

## Reproduce the calculation

Serve this directory over HTTP with any static server. Python and Node provide two short commands for local development.

```sh
python -m http.server 8048 --bind 127.0.0.1
node --test tests/*.test.mjs
```

Open `http://127.0.0.1:8048`. Every observation date spans midnight to midnight UTC. City coordinates are representative city centres and output times use IANA time zones. Solar elevation is geometric. Cloud cover, moonlight and terrain affect real observing conditions. [USNO solar coordinates](https://aa.usno.navy.mil/faq/sun_approx) · [NOAA solar equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF) · [USNO twilight definitions](https://aa.usno.navy.mil/faq/RST_defs)

## Credits

Created with OpenAI Codex for the Open Agentic Web Challenge. The project’s original code is MIT-licensed. Included font and runtime components retain their respective licenses in the `assets` and `runtime/vendor` directories. [Project license](LICENSE)
