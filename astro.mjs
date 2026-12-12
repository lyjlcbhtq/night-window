// Approximate city-centre locations. Latitude is north-positive, longitude east-positive.
// The IANA zone is used only when presenting the result. All geometry runs in UTC.
export const SITES = Object.freeze([
  ['xiangtan','Xiangtan',27.83,112.94,'Asia/Shanghai'],
  ['tokyo','Tokyo',35.68,139.69,'Asia/Tokyo'],
  ['london','London',51.51,-0.13,'Europe/London'],
  ['sydney','Sydney',-33.87,151.21,'Australia/Sydney'],
  ['los-angeles','Los Angeles',34.05,-118.24,'America/Los_Angeles'],
  ['santiago','Santiago',-33.45,-70.67,'America/Santiago'],
  ['cape-town','Cape Town',-33.93,18.42,'Africa/Johannesburg'],
  ['new-york','New York',40.71,-74.01,'America/New_York'],
  ['tromso','Tromsø',69.65,18.96,'Europe/Oslo'],
  ['longyearbyen','Longyearbyen',78.22,15.65,'Arctic/Longyearbyen']
].map(([id,name,lat,lon,zone])=>Object.freeze({id,name,lat,lon,zone})));

const MINUTE=60000, DAY=1440*MINUTE, RAD=Math.PI/180;
const J2000=Date.UTC(2000,0,1,12);
const zones=new Map();
const mod=(x,m)=>((x%m)+m)%m;
const clip=x=>Math.max(-1,Math.min(1,x));
const interval=(start,end)=>({start,end,minutes:(end-start)/MINUTE});
const isoDay=t=>new Date(t).toISOString().slice(0,10);

function getSite(value) {
  const p=typeof value==='string'?SITES.find(site=>site.id===value):value;
  if (!p || !Number.isFinite(p.lat) || Math.abs(p.lat)>90 ||
      !Number.isFinite(p.lon) || Math.abs(p.lon)>180) throw new RangeError('Unknown site or invalid coordinates.');
  return p;
}
function dateStart(date) {
  if (typeof date!=='string' || !/^\d{4}-\d\d-\d\d$/.test(date)) throw new RangeError('Use a UTC date in YYYY-MM-DD form.');
  const start=Date.parse(date+'T00:00:00Z');
  if (!Number.isFinite(start) || isoDay(start)!==date) throw new RangeError('This calendar date does not exist.');
  return start;
}
function checkThreshold(t) {
  if (![-6,-12,-18].includes(t)) throw new RangeError('Twilight threshold must be −6°, −12° or −18°.');
}

// USNO, Computing Approximate Solar Coordinates (Earth-Sun position and equation of time):
// https://aa.usno.navy.mil/faq/sun_approx
// NOAA, General Solar Position Calculations (UTC solar time and elevation):
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF
// USNO, Rise, Set, and Twilight Definitions (geometric centre, no refraction correction):
// https://aa.usno.navy.mil/faq/RST_defs
function elevation(t,sinLat,cosLat,lon) {
  const d=(t-J2000)/DAY;
  const g=mod(357.529+0.98560028*d,360)*RAD;
  const q=mod(280.459+0.98564736*d,360);
  const l=(q+1.915*Math.sin(g)+0.020*Math.sin(2*g))*RAD;
  const e=(23.439-0.00000036*d)*RAD;
  const rightAscension=Math.atan2(Math.cos(e)*Math.sin(l),Math.cos(l))/RAD;
  const equationDegrees=mod(q-rightAscension+180,360)-180;
  const sinDec=Math.sin(e)*Math.sin(l);
  const hourAngle=(mod(t,DAY)/DAY*360 - 180 + lon + equationDegrees)*RAD;
  return Math.asin(clip(sinLat*sinDec+cosLat*Math.sqrt(1-sinDec*sinDec)*Math.cos(hourAngle)))/RAD;
}

export function solarAltitude(ms,site) {
  const {lat,lon}=getSite(site);
  if (!Number.isFinite(ms)) throw new RangeError('Expected a UTC epoch in milliseconds.');
  return elevation(ms,Math.sin(lat*RAD),Math.cos(lat*RAD),lon);
}

// Zoom in on the daily maximum/minimum as well as searching for crossings. A
// grazing polar night can begin and finish entirely between two regular samples.
function extremum(fn,lo,hi,minimum) {
  while (hi-lo>200) {
    const third=(hi-lo)/3, a=lo+third, b=hi-third;
    if ((fn(a)<fn(b))===minimum) hi=b; else lo=a;
  }
  return Math.round((lo+hi)/2);
}
function crossing(fn,lo,hi,darkAtLo) {
  while (hi-lo>200) {
    const mid=(lo+hi)/2;
    if ((fn(mid)<0)===darkAtLo) lo=mid; else hi=mid;
  }
  return Math.round((lo+hi)/2);
}
function darkIntervals(start,end,site,threshold) {
  const sinLat=Math.sin(site.lat*RAD), cosLat=Math.cos(site.lat*RAD);
  const f=t=>elevation(t,sinLat,cosLat,site.lon)-threshold;
  const step=30*MINUTE, mesh=[];
  for (let t=start-step;t<=end+step;t+=step) mesh.push([t,f(t)]);
  const points=mesh.slice(1,-1).map(([t])=>t);
  for (let i=1;i<mesh.length-1;i++) {
    const prev=mesh[i-1][1], now=mesh[i][1], next=mesh[i+1][1];
    const minimum=now<=prev && now<next, maximum=now>=prev && now>next;
    if (minimum || maximum) {
      const t=extremum(f,mesh[i-1][0],mesh[i+1][0],minimum);
      if (t>start && t<end) points.push(t);
    }
  }
  points.sort((a,b)=>a-b);
  let prior=start, dark=f(start)<0, opened=dark?start:null;
  const windows=[];
  for (const t of points.slice(1)) {
    const after=f(t)<0;
    if (dark!==after) {
      const edge=crossing(f,prior,t,dark);
      if (after) opened=edge;
      else if (edge>opened) windows.push(interval(opened,edge));
      dark=after;
    }
    prior=t;
  }
  if (dark && end>opened) windows.push(interval(opened,end));
  return windows;
}

export function planDay(date,siteA,siteB,threshold=-18,thresholdB=threshold) {
  const start=dateStart(date), end=start+DAY;
  checkThreshold(threshold); checkThreshold(thresholdB);
  const a=getSite(siteA), b=getSite(siteB);
  const darkA=darkIntervals(start,end,a,threshold), darkB=darkIntervals(start,end,b,thresholdB);
  const shared=[];
  for (const x of darkA) for (const y of darkB) {
    const s=Math.max(x.start,y.start), e=Math.min(x.end,y.end);
    if (e>s) shared.push(interval(s,e));
  }
  return {date,start,end,a,b,thresholdA:threshold,thresholdB,darkA,darkB,shared,
    totalMinutes:shared.reduce((sum,w)=>sum+w.minutes,0),
    longest:shared.reduce((best,w)=>best===null||w.minutes>best.minutes?w:best,null)};
}

// The day selected by the user is excluded. Only one continuous interval can
// meet the requested duration. Do not add two separate nights across noon.
export function nextOpportunity(date,a,b,threshold=-18,days=30,thresholdB=threshold,minMinutes=1) {
  const start=dateStart(date);
  checkThreshold(threshold); checkThreshold(thresholdB);
  if (!Number.isInteger(days)||days<0||days>3660||!Number.isFinite(minMinutes)||minMinutes<0)
    throw new RangeError('Invalid search horizon or minimum duration.');
  for (let n=1;n<=days;n++) {
    const plan=planDay(isoDay(start+n*DAY),a,b,threshold,thresholdB);
    if (plan.longest && plan.longest.minutes>=minMinutes) return plan;
  }
  return null;
}

export function formatLocal(ms,site,seconds=false) {
  const {zone}=getSite(site);
  if (typeof zone!=='string' || !zone || !Number.isFinite(ms)) throw new RangeError('Expected a site time zone and UTC epoch.');
  if (!zones.has(zone)) zones.set(zone,new Intl.DateTimeFormat('en-GB',{
    timeZone:zone, calendar:'gregory', numberingSystem:'latn',year:'numeric',
    month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
  }));
  const p=Object.fromEntries(zones.get(zone).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day+' '+p.hour+':'+p.minute+(seconds?':'+p.second:'');
}

// Use seconds for brief intersections, including windows clipped near UTC midnight.
export function windowLabels(window) {
  const seconds = window.minutes < 1;
  const unit = seconds ? 1000 : MINUTE;
  const round = ms => Math.round(ms/unit)*unit;
  const start = round(window.start), end = round(window.end);
  const clock = ms => new Date(ms).toISOString().slice(11,seconds?19:16);
  const nextDay = isoDay(end) !== isoDay(start);
  const utc = (start === end ? 'Near '+clock(start) : clock(start)+' – '+clock(end)) +
    ' UTC' + (nextDay ? ' (+1 day)' : '');
  const local = site => {
    const a = formatLocal(start,site,seconds).slice(5), b = formatLocal(end,site,seconds).slice(5);
    if (start === end) return 'Near '+a;
    return a+' → '+(a.slice(0,5) === b.slice(0,5) ? b.slice(6) : b);
  };
  const amount = seconds ? Math.round(window.minutes*60) || '<1' : Math.round(window.minutes);
  return {utc, local, amount, seconds, exportable: start !== end};
}

export function searchDays(date, maxDate) {
  return Math.max(0,Math.min(30,(dateStart(maxDate)-dateStart(date))/DAY));
}
