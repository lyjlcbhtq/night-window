import { SITES, planDay, windowLabels, searchDays, solarAltitude, nextOpportunity } from './astro.mjs';
import { drawChart, chartFraction } from './chart.mjs';

const $ = id => document.getElementById(id);
const form = $('controls'), chart = $('chart'), cursor = $('cursor');
const MINUTE = 60000;
const utc = (ms) => new Date(Math.round(ms/1000)*1000).toISOString().slice(11,cursor.step==='1'?16:19);
let plan, peer=null, trace=[], revision=0, briefRequest=null, network;

for (const id of ['station-a','station-b']) {
  for (const s of SITES) $(id).add(new Option(s.name,s.id));
}
const q = new URLSearchParams(location.search);
function setSite(id,value,fallback) { $(id).value=SITES.some(s=>s.id===value)?value:fallback; }
setSite('station-a',q.get('a'),'xiangtan');
setSite('station-b',q.get('b'),'london');
const today = new Date().toISOString().slice(0,10);
$('date').value=q.get('date')??today;
if (['-6','-12','-18'].includes(q.get('depth'))) $('threshold').value=q.get('depth');

function options(){return {date:$('date').value,siteA:$('station-a').value,siteB:$('station-b').value,threshold:Number($('threshold').value)};}
function element(tag,txt,cls){const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;}
function controlsValid(){return form.checkValidity() && $('date').value!=='';}
function displayPlot(){
  if(!plan)return;
  const time=plan.start+Number(cursor.value)*MINUTE;
  drawChart(chart,plan,time);
  const label=site=>site.name+' '+solarAltitude(time,site).toFixed(1)+'°';
  const reading=utc(time)+' UTC · '+label(plan.a)+' / '+label(plan.b);
  $('reading').textContent=reading;cursor.setAttribute('aria-valuetext',reading);
}
function showPlan(){
  const w=plan.longest;
  $('legend-a').textContent=plan.a.name;$('legend-b').textContent=plan.b.name;
  $('daystamp').textContent=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(plan.start);
  $('local-times').replaceChildren();$('duration').replaceChildren();
  const labels=w && windowLabels(w);
  cursor.step=labels?.seconds ? String(1/60) : '1';
  cursor.max=String(1440-Number(cursor.step));
  if(w){
    if(labels.seconds)$('duration').append(String(labels.amount),element('small','s'));
    else {
      const hours=Math.floor(labels.amount/60);
      if(hours)$('duration').append(String(hours),element('small','h '));
      $('duration').append(String(labels.amount%60),element('small','m'));
    }
    $('utcspan').textContent=labels.utc;
    for(const s of [plan.a,plan.b]){
      const row=element('div',undefined,'station-time');
      const t=element('time',labels.local(s));
      t.title=s.zone;row.append(element('b',s.name),t);$('local-times').append(row);
    }
    const mid=((w.start+w.end)/2-plan.start)/MINUTE;
    cursor.value=String(labels.seconds?mid:Math.min(1439,Math.floor(mid)));
  }else{
    $('duration').append('0',element('small','m'));
    $('utcspan').textContent='The two stations have no shared darkness at this threshold on this UTC date.';
  }
  $('export').hidden=!labels?.exportable;$('all-windows').hidden=plan.shared.length<2;
  $('window-list').replaceChildren(...plan.shared.map(v=>{
    const label=windowLabels(v);
    return element('li',label.utc+' · '+label.amount+(label.seconds?' s':' min'));
  }));
  displayPlot();
}
function showTrace(entries){
  $('trace').replaceChildren(...entries.map(item=>{
    const step=element('div',undefined,'trace-step');step.append(element('b',item.agent||item.tool),element('small',item.detail||item.tool||''));return step;
  }));
}
function moduleForNetwork(){return network??=import('./runtime/night-window.mjs').catch(e=>{network=null;throw e});}
function resetBrief() {briefRequest?.abort();briefRequest=null;$('brief').disabled=false;$('cancel').hidden=true;$('brief-text').hidden=true;}
function invalidate(message) {
  plan=null;trace=[];showTrace([]);
  $('daystamp').textContent='—';
  $('plan-results').hidden=$('all-windows').hidden=$('export').hidden=true;
  $('brief').disabled=true;
  $('error').textContent=message;$('error').hidden=false;
}
async function refresh(){
  const now=++revision;resetBrief();$('network-status').textContent='';$('calendar-status').textContent='';$('error').hidden=true;
  if(!controlsValid())return invalidate('Choose a valid UTC date from '+$('date').min+' through '+$('date').max+'.');
  const v=options();
  const qs=new URLSearchParams({a:v.siteA,b:v.siteB,date:v.date,depth:String(v.threshold)});history.replaceState(null,'','?'+qs+location.hash);
  try {plan=planDay(v.date,v.siteA,v.siteB,v.threshold);$('plan-results').hidden=false;showPlan();}
  catch(e){return invalidate(e.message);}
  trace=[];showTrace([]);
  try {
    const api=await moduleForNetwork();
    const result=await api.planWithTrace(v,{planDay},{peer});
    if(now!==revision)return;
    trace=result.trace;showTrace(trace);
    if(result.peerNote)$('network-status').textContent=[result.peerNote.label,result.peerNote.advice].filter(Boolean).join(' · ');
  }catch(e){if(now===revision)$('network-status').textContent='Network unavailable. Local solar calculations are shown. '+e.message;}
}
form.addEventListener('input',()=>{if(!controlsValid())refresh();});
form.addEventListener('change',refresh);form.addEventListener('submit',e=>{e.preventDefault();refresh()});
cursor.oninput=displayPlot;
chart.addEventListener('pointerdown',e=>{cursor.value=String(Number(cursor.max)*chartFraction(chart,e.clientX));displayPlot()});
new ResizeObserver(displayPlot).observe(chart);
$('next').onclick=()=>{
  if(!controlsValid())return;
  const v=options(), days=searchDays(v.date,$('date').max);
  const next=nextOpportunity(v.date,v.siteA,v.siteB,v.threshold,days);
  if(next){$('date').value=next.date;refresh()}
  else {
    $('error').textContent=days?'No shared window of at least one minute through the next '+days+' UTC date(s).':'This is the last supported UTC date.';
    $('error').hidden=false;
  }
};
$('export').onclick=()=>{
  const w=plan?.longest;if(!w||!windowLabels(w).exportable||!controlsValid())return;
  const iso=ms=>new Date(Math.round(ms/1000)*1000).toISOString().replace(/[-:]/g,'').replace('.000','');
  const title='Night Window · '+plan.a.name+' and '+plan.b.name;
  const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Night Window//Observing Planner//EN','BEGIN:VEVENT',
    'UID:'+plan.date+'-'+plan.a.id+'-'+plan.b.id+'-'+plan.thresholdA+'@night-window','DTSTAMP:'+iso(Date.now()),
    'DTSTART:'+iso(w.start),'DTEND:'+iso(w.end),'SUMMARY:'+title,'DESCRIPTION:Shared solar darkness. Check local weather and moonlight.',
    'END:VEVENT','END:VCALENDAR',''].join('\r\n');
  const url=URL.createObjectURL(new Blob([ics],{type:'text/calendar;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='night-window-'+plan.date+'.ics';a.click();$('calendar-status').textContent='Calendar file ready · '+a.download;setTimeout(()=>URL.revokeObjectURL(url),2000);
};
$('peer-settings').ontoggle=async()=>{
  if(!$('peer-settings').open)return;
  try{const {PEER}=await moduleForNetwork();$('peer-help').textContent='Load the Twilight Field Guide from '+PEER.base+'? The browser fetches public network files. Your observing plan stays on this device.';}catch(e){$('network-status').textContent=e.message}
};
$('peer').onclick=async()=>{
  const btn=$('peer');btn.disabled=true;
  try{const api=await moduleForNetwork();peer=await api.loadPeer({approvedOrigin:api.PEER.origin});btn.textContent='Peer connected';await refresh();}
  catch(e){btn.disabled=false;$('network-status').textContent='Peer unavailable. '+e.message;}
};
$('brief').onclick=async()=>{
  if(!plan||!controlsValid())return;
  const request=new AbortController();briefRequest=request;$('cancel').hidden=false;$('brief').disabled=true;
  $('network-status').textContent='Preparing local inference…';
  try{
    const api=await moduleForNetwork();const result=await api.generateBrief({plan,trace},{approved:true,modelFile:$('model-file').files[0],signal:request.signal,onProgress:f=>{if(briefRequest===request)$('network-status').textContent=f===1?'Checking weights and selecting a field note…':'Loading the local model · '+Math.round(100*f)+'%';}});
    if(briefRequest!==request)return;
    $('brief-text').textContent=result.text;$('brief-text').hidden=false;$('network-status').textContent='Field note selected on this device · '+result.model;
  }catch(e){if(briefRequest===request)$('network-status').textContent=request.signal.aborted?'Selection cancelled.':'Field note unavailable. '+e.message;}
  finally{if(briefRequest===request){briefRequest=null;$('brief').disabled=false;$('cancel').hidden=true;}}
};
$('cancel').onclick=()=>{resetBrief();$('network-status').textContent='Selection cancelled.';};
refresh();
