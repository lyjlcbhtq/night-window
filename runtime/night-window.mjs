import { validate_network } from './vendor/nsdeploy/validation.gen.mjs';
import { find_front_man } from './vendor/nsdeploy/graph.gen.mjs';
import { registerActions } from './site-actions.mjs';

const BASE = new URL('../', import.meta.url);
const ORIGIN = 'https://raw.githubusercontent.com';
const PEER_BASE = ORIGIN + '/lyjlcbhtq/night-window/main/peer/';
export const PEER = Object.freeze({ origin: ORIGIN, base: PEER_BASE, name: 'twilight_field_guide' });
export const MODEL = Object.freeze({
  name: 'SmolLM2-135M-Instruct Q4_K_M',
  bytes: 105454144,
  sha256: 'ed5fa30c487b282ec156c29062f1222e5c20875a944ac98289dbd242e947f747',
  url: 'https://huggingface.co/unsloth/SmolLM2-135M-Instruct-GGUF/resolve/9e6855bc4be717fca1ef21360a1db4b29d5c559a/SmolLM2-135M-Instruct-Q4_K_M.gguf',
});

async function jsonArtifact(url, signal) {
  const response = await fetch(url, { credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', signal });
  if (!response.ok) throw Error('Network artifact unavailable (HTTP ' + response.status + ').');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '', bytes = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    bytes += part.value.length;
    if (bytes > 32768) { await reader.cancel(); throw Error('Network artifact exceeds 32 KiB.'); }
    text += decoder.decode(part.value, { stream:true });
  }
  return JSON.parse(text + decoder.decode());
}

function checkedGraph(graph, name, front, allowRemote) {
  if (graph?.metadata?.name !== name || !Array.isArray(graph.tools) || !graph.tools.length ||
      graph.tools.length > 8 || !Number.isInteger(graph.max_steps) || graph.max_steps < 1 || graph.max_steps > 12)
    throw Error('Invalid agent network or execution budget.');
  const nodes = new Map();
  for (const node of graph.tools) {
    if (!node || !/^[a-z][a-z0-9_]*$/.test(node.name) || nodes.has(node.name) || node.class || node.toolbox ||
        typeof node.instructions !== 'string' || !node.function?.description ||
        node.function?.parameters?.type !== 'object' || !Array.isArray(node.tools) ||
        node.tools.some(ref => typeof ref !== 'string'))
      throw Error('Unsupported network node or capability.');
    nodes.set(node.name, node);
  }
  const problems = validate_network(graph);
  if (problems.length || find_front_man(graph) !== front) throw Error('Invalid graph: ' + (problems[0] || 'front agent mismatch'));
  let visits = 0;
  function visit(id, path) {
    if (path.includes(id)) throw Error('Agent composition cycle refused.');
    if (++visits > graph.max_steps) throw Error('Network exceeded its step budget.');
    const node = nodes.get(id);
    if (!node) {
      if (allowRemote && id === PEER_BASE + PEER.name) return;
      throw Error('Unapproved external reference.');
    }
    for (const ref of node.tools) visit(ref, [...path, id]);
  }
  visit(front, []);
  return {front, nodes, limit:graph.max_steps};
}

let localPromise;
function localNetwork() {
  localPromise ??= jsonArtifact(new URL('night_window.network.json', BASE), AbortSignal.timeout(12000))
    .then(graph => checkedGraph(graph,'night_window','coordinator',true))
    .catch(error => {localPromise = undefined; throw error;});
  return localPromise;
}

const linkedGraphs = new WeakMap();
export async function loadPeer({approvedOrigin, signal} = {}) {
  // The caller must show the exact network and publisher before supplying consent.
  if (approvedOrigin !== PEER.origin) throw Error('Partner network access was not approved.');
  const timeout = AbortSignal.timeout(12000);
  const deadline = signal ? AbortSignal.any([signal,timeout]) : timeout;
  const manifest = await jsonArtifact(new URL('agent-manifest.json',PEER_BASE), deadline);
  const entry = manifest.networks?.find(item => item.name === PEER.name);
  if (!entry || entry.front_man !== 'field_editor' || entry.hocon !== './twilight_field_guide.network.json')
    throw Error('Peer does not publish the requested named network.');
  const graph = checkedGraph(await jsonArtifact(new URL(entry.hocon, PEER_BASE), deadline), PEER.name, entry.front_man, false);
  const handle = Object.freeze({name:PEER.name, origin:PEER.origin});
  linkedGraphs.set(handle, graph);
  return handle;
}

function noteForDuration(bands, minutes) {
  if (!Array.isArray(bands) || !bands.length || bands.length > 12 || bands[0]?.minimum !== 0 ||
      bands.some((b,i) => !Number.isFinite(b?.minimum) || b.minimum < 0 ||
        (i && bands[i-1].minimum >= b.minimum) || typeof b.label !== 'string' || b.label.length > 80 ||
        typeof b.advice !== 'string' || b.advice.length > 250)) throw Error('Invalid field guide bands.');
  const best = bands.filter(b => minutes >= b.minimum).at(-1);
  return {label:best.label, advice:best.advice};
}

export async function planWithTrace({date,siteA,siteB,threshold}, {planDay}, {peer} = {}) {
  if (peer && !linkedGraphs.has(peer)) throw Error('Unapproved partner network handle.');
  const network = await localNetwork();
  const trace = [];
  let plan, peerNote = null;
  const add = (agent,tool,detail,origin=BASE.origin) => trace.push({agent,tool,detail,origin});
  const actions = new Map();
  registerActions({register:action=>actions.set(action.name,action)}, (...args)=>plan??=planDay(...args));
  function runLocal(name) {
    const node = network.nodes.get(name);
    add(name,'agent',node.function.description);
    if (node.site_action) {
      const action = actions.get(node.site_action);
      if (!action) throw Error('Unknown local site action.');
      const values=action.execute({date,siteA,siteB,threshold});
      const detail=values.shared ? values.shared.length+' shared intervals.' :
        values.darkA.length+' + '+values.darkB.length+' local intervals.';
      add(name,action.name,detail);
    }
    for (const ref of node.tools) {
      if (ref !== PEER_BASE + PEER.name) {runLocal(ref); continue;}
      if (!peer) {add(name,'peer skipped','Partner was not enabled.');continue;}
      const linked = linkedGraphs.get(peer);
      // Only a scalar crosses the logical network boundary. No input is POSTed to the peer.
      const duration = plan.longest?.minutes ?? 0;
      function visitPeer(id) {
        const remoteNode = linked.nodes.get(id);
        add(id,'peer agent',remoteNode.function.description,PEER.origin);
        if (remoteNode.duration_bands) {
          peerNote = noteForDuration(remoteNode.duration_bands, duration);
          add(id,'duration band',peerNote.label,PEER.origin);
        }
        for (const child of remoteNode.tools) visitPeer(child);
      }
      visitPeer(linked.front);
      if (!peerNote) throw Error('Peer returned no duration note.');
    }
  }
  runLocal(network.front);
  if (!plan) throw Error('Network produced no computed plan.');
  return {plan,trace,peerNote};
}

let inferring = false;
export async function generateBrief({plan}, {approved, modelFile, onProgress, signal} = {}) {
  if (approved !== true) throw Error('Model download and inference require approval.');
  if (inferring) throw Error('Another local briefing is running.');
  if (!plan || !Number.isFinite(plan.totalMinutes)) throw Error('Calculate an observing plan first.');
  if (modelFile != null && (!(modelFile instanceof Blob) || modelFile.size !== MODEL.bytes))
    throw Error('Choose the pinned 105,454,144-byte SmolLM2 GGUF. This file has a different size.');
  const timeout = AbortSignal.timeout(180000);
  signal = signal ? AbortSignal.any([signal,timeout]) : timeout;
  inferring = true;
  let engine;
  try {
    const network = await localNetwork();
    signal?.throwIfAborted();
    const { Wllama } = await import('./vendor/wllama/index.mjs');
    let source;
    if(modelFile) {
      source=modelFile.stream();
    } else {
      const response = await fetch(MODEL.url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal});
      if (!response.ok) throw Error('Local model download failed (HTTP ' + response.status + ').');
      if (response.headers.has('content-length') && Number(response.headers.get('content-length')) !== MODEL.bytes)
        throw Error('Model length did not match the pinned release.');
      source=response.body;
    }
    const bytes = new Uint8Array(MODEL.bytes);
    let offset = 0, reported = -1; const reader = source.getReader();
    while (true) {
      if(signal.aborted){await reader.cancel();signal.throwIfAborted();}
      const chunk = await reader.read();
      if (chunk.done) break;
      if (offset + chunk.value.length > bytes.length) {await reader.cancel();throw Error('Unexpected model length.');}
      bytes.set(chunk.value,offset); offset += chunk.value.length;
      const percent = Math.floor(100 * offset / MODEL.bytes);
      if(percent !== reported) {reported=percent;onProgress?.(percent/100);}
    }
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), n=>n.toString(16).padStart(2,'0')).join('');
    if (offset !== bytes.length || digest !== MODEL.sha256) throw Error('Model integrity check failed.');
    signal?.throwIfAborted();
    engine = new Wllama({'single-thread/wllama.wasm':new URL('./vendor/wllama/wllama.wasm',import.meta.url).href},{suppressNativeLog:true});
    await engine.loadModel([new Blob([bytes])],{n_ctx:384,n_threads:1,n_batch:64});
    // A 135M model can invent times or weather when asked for free-form prose.
    // Let it choose among vetted, applicable observing notes; it cannot change the calculation.
    const select = async (agent, question, options) => {
      const prompt = await engine.formatChat([
        {role:'system',content:agent.instructions+' Choose the most useful option. Output only A or B.'},
        {role:'user',content:question+'\nA. '+options[0]+'\nB. '+options[1]},
      ],true);
      const tokens = await engine.tokenize(prompt,true);
      if(tokens.length >= 384) throw Error('Model prompt exceeds the local context budget.');
      await engine.kvClear();
      await engine.decode(tokens,{abortSignal:signal});
      // Compare the actual next-token probabilities for the two legal responses.
      // Both the plain letter and the single token with a leading space count.
      const predictions = await engine.getLogits(-1);
      const scores = [];
      for(const label of ['A','B']) {
        const ids = new Set();
        for(const spelling of [label,' '+label]) {
          const idsForSpelling = await engine.tokenize(spelling,false);
          if(idsForSpelling.length === 1) ids.add(idsForSpelling[0]);
        }
        scores.push(predictions.reduce((sum,prediction)=>sum+(ids.has(prediction.token)?prediction.p:0),0));
      }
      if(!(scores[0]+scores[1]>0)) throw Error('The local model produced no usable option scores.');
      return scores[0]>=scores[1]?0:1;
    };
    const minutes = Math.round(plan.totalMinutes);
    const facts = 'Solar calculation: '+minutes+' shared minutes across '+plan.shared.length+' intervals.';
    const shared = plan.shared.length > 0;
    const themes = shared ? ['Preparation','Comparison'] : ['Handoff','Rescheduling'];
    const notes = shared ? [
      ['Agree on a target and exposure settings before the shared window opens.','Prepare a short target list and allow time to set up both instruments.'],
      ['Record times in UTC so the two observing logs can be compared.','Compare one target with the same filters at both sites.'],
    ] : [
      ['Pass the observing log to the second club after the first club finishes.','Use separate local nights and compare the observations afterward.'],
      ['Try another UTC date or a different station pairing.','Review both darkness curves before choosing a replacement date.'],
    ];
    signal?.throwIfAborted();
    const theme = await select(network.nodes.get('overlap_reader'),facts+' Choose a planning priority.',themes);
    signal?.throwIfAborted();
    const choice = await select(network.nodes.get(network.front),facts+' Priority: '+themes[theme]+'. Choose a field note.',notes[theme]);
    signal?.throwIfAborted();
    return {text:notes[theme][choice],model:MODEL.name,selection:[theme,choice]};
  } finally {
    try {if(engine) await engine.exit();} finally {inferring=false;}
  }
}
