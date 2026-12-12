import test from 'node:test';
import assert from 'node:assert/strict';
import {SITES,solarAltitude,planDay,nextOpportunity,formatLocal,windowLabels,searchDays} from '../astro.mjs';

const minute=60_000, day=1440*minute;
const time=iso=>Date.parse(iso);
const point=(lat,lon)=>({lat,lon,zone:'UTC'});
function near(a,b,delta) { assert.ok(Math.abs(a-b)<=delta,`${a} differs from ${b} by more than ${delta}`); }

test('reference position in the independently published NREL solar-position example',()=>{
  // Reda & Andreas, Appendix A.5, Table A5.1, https://docs.nlr.gov/docs/fy08osti/34302.pdf
  // The table gives topocentric H' and delta'. Compute geometric elevation before air refraction.
  const lat=39.742476*Math.PI/180, dec=-9.316179*Math.PI/180, h=11.10629*Math.PI/180;
  const ref=Math.asin(Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(h))*180/Math.PI;
  near(solarAltitude(time('2003-10-17T19:30:30Z'),point(39.742476,-105.1786)),ref,.03);
});

test('selected dark window agrees with an independent one-minute survey using the NOAA Fourier method',()=>{
  // NOAA GML, General Solar Position Calculations, https://gml.noaa.gov/grad/solcalc/solareqns.PDF
  // Implemented independently here. Production instead derives position from Julian day at J2000.
  function noaa(t,p) {
    const d=new Date(t), y=d.getUTCFullYear(), start=Date.UTC(y,0,1);
    const daysInYear=(Date.UTC(y+1,0,1)-start)/day, g=2*Math.PI*((t-start)/day-.5)/daysInYear;
    const {cos,sin,asin,PI}=Math, rad=PI/180;
    const eq=229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g));
    const dec=.006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)-.002697*cos(3*g)+.00148*sin(3*g);
    const ha=((d.getUTCHours()*60+d.getUTCMinutes()+eq+4*p.lon)/4-180)*rad;
    return asin(sin(p.lat*rad)*sin(dec)+cos(p.lat*rad)*cos(dec)*cos(ha))/rad;
  }
  const p=planDay('2026-12-11','xiangtan','london');
  const hits=[];
  for (let t=p.start;t<p.end;t+=minute) if(noaa(t,p.a)<-18 && noaa(t,p.b)<-18) hits.push(t);
  assert.equal(p.shared.length,1); assert.ok(hits.length>220 && hits.length<245);
  near(p.longest.start,hits[0],3*minute); near(p.longest.end,hits.at(-1)+minute,3*minute);
  const mid=(p.longest.start+p.longest.end)/2;
  assert.match(formatLocal(mid,p.a),/^2026-12-12 /); assert.match(formatLocal(mid,p.b),/^2026-12-11 /);
});

test('summer midnight sun and winter polar darkness at the North Pole',()=>{
  const pole=point(90,0);
  const summer=planDay('2026-06-21',pole,pole), winter=planDay('2026-12-21',pole,pole);
  assert.deepEqual(summer.shared,[]); assert.equal(summer.longest,null);
  assert.deepEqual(winter.shared,[{start:winter.start,end:winter.end,minutes:1440}]);
  assert.equal(winter.totalMinutes,1440);
  // A polar night need not reach astronomical darkness at noon in a real town.
  assert.ok(planDay('2026-12-21','longyearbyen','longyearbyen').totalMinutes<1440);
});

test('two distinct intervals are clipped at UTC midnight, with continuity into the following date',()=>{
  const p=planDay('2026-12-11','london','cape-town'), next=planDay('2026-12-12','london','cape-town');
  assert.equal(p.shared.length,2); assert.equal(p.shared[0].start,p.start);
  assert.equal(p.shared.at(-1).end,next.shared[0].start);
  assert.ok(p.shared[0].end < p.shared[1].start);
  near(p.totalMinutes,p.shared[0].minutes+p.shared[1].minutes,1e-8);
  assert.ok(p.longest.minutes < p.totalMinutes);
});

test('antipodal equatorial sites never share geometric darkness',()=>{
  for(const threshold of [-6,-12,-18]){
    const a=point(0,0),b=point(0,180),p=planDay('2026-03-20',a,b,threshold);
    assert.ok(p.darkA.length>0 && p.darkB.length>0);
    assert.equal(p.totalMinutes,0); assert.equal(p.longest,null);
    assert.equal(nextOpportunity(p.date,a,b,threshold,7),null);
  }
});

test('a grazing sub-minute night between regular samples is retained',()=>{
  // A synthetic site, used only to stress the solver at the seasonal boundary.
  const p=planDay('2026-06-21',point(48.5658,10),point(48.5658,10));
  assert.equal(p.shared.length,1);
  assert.ok(p.totalMinutes>0 && p.totalMinutes<1);
  const mid=(p.longest.start+p.longest.end)/2;
  assert.ok(solarAltitude(mid,p.a)<-18);
  assert.ok(solarAltitude(p.longest.start-minute,p.a)>-18);
  assert.ok(solarAltitude(p.longest.end+minute,p.a)>-18);
});

test('independent site limits intersect symmetrically and increasing darkness shortens the overlap',()=>{
  const mixed=planDay('2026-12-11','xiangtan','london',-6,-18);
  const reverse=planDay(mixed.date,'london','xiangtan',-18,-6);
  assert.deepEqual(mixed.shared,reverse.shared);
  const civil=planDay(mixed.date,'xiangtan','london',-6), astro=planDay(mixed.date,'xiangtan','london',-18);
  assert.ok(civil.totalMinutes>=mixed.totalMinutes && mixed.totalMinutes>astro.totalMinutes);
  const nautical=planDay(mixed.date,'xiangtan','london',-12);
  assert.ok(nautical.totalMinutes>astro.totalMinutes && nautical.totalMinutes<civil.totalMinutes);
});

test('a seasonal search finds the first sufficiently long continuous window after the selected date',()=>{
  const start='2026-08-20';
  assert.equal(nextOpportunity(start,'tromso','london',-18,2),null);
  const p=nextOpportunity(start,'tromso','london',-18,60,-18,60);
  assert.ok(p && p.longest.minutes>=60);
  for(let t=time(start+'T00:00Z')+day;t<p.start;t+=day) {
    const early=planDay(new Date(t).toISOString().slice(0,10),'tromso','london');
    assert.ok(!early.longest || early.longest.minutes<60);
  }
  assert.equal(nextOpportunity(p.date,'tromso','london',-18,1).start,p.start+day);
});

test('IANA local time permits different dates and honours northern/southern DST',()=>{
  const winter=time('2026-12-11T19:00:00Z'), summer=time('2026-07-01T19:00:00Z');
  assert.equal(formatLocal(winter,'xiangtan'),'2026-12-12 03:00');
  assert.equal(formatLocal(winter,'tokyo'),'2026-12-12 04:00');
  assert.equal(formatLocal(winter,'london'),'2026-12-11 19:00');
  assert.equal(formatLocal(summer,'london'),'2026-07-01 20:00');
  assert.equal(formatLocal(winter,'sydney'),'2026-12-12 06:00');
  assert.equal(formatLocal(summer,'sydney'),'2026-07-02 05:00');
  assert.equal(formatLocal(winter,'los-angeles'),'2026-12-11 11:00');
  assert.equal(formatLocal(summer,'los-angeles'),'2026-07-01 12:00');
  for(const site of SITES) assert.match(formatLocal(winter,site),/^2026-12-1[12] \d{2}:\d{2}$/);
});

test('short shared windows keep distinct clock readings and the correct midnight date',()=>{
  const p=planDay('2026-02-13','new-york','sydney');
  const labels=windowLabels(p.longest);
  assert.equal(labels.utc,'10:20:17 – 10:20:22 UTC');
  assert.equal(labels.local(p.a),'02-13 05:20:17 → 05:20:22');
  assert.equal(labels.amount,5);
  assert.equal(labels.seconds,true);
  const last=planDay('2026-02-12','london','new-york').shared.at(-1);
  assert.equal(windowLabels(last).utc,'23:59:35 – 00:00:00 UTC (+1 day)');
  const normal=windowLabels(planDay('2026-12-11','xiangtan','london').longest);
  assert.equal(normal.utc,'17:55 – 21:46 UTC');
  assert.equal(normal.local('xiangtan'),'12-12 01:55 → 05:46');
  assert.equal(windowLabels({start:0,end:200,minutes:200/minute}).exportable,false);
});

test('the next window search cannot navigate past the last supported date',()=>{
  const max='2099-12-30';
  assert.equal(searchDays('2026-12-11',max),30);
  assert.equal(searchDays('2099-12-29',max),1);
  assert.equal(nextOpportunity(max,'xiangtan','london',-18,searchDays(max,max)),null);
});

test('bad dates, coordinates and thresholds are not silently normalised',()=>{
  assert.throws(()=>planDay('2026-02-29','london','sydney'),RangeError);
  assert.equal(planDay('2028-02-29','london','sydney').end,time('2028-03-01T00:00:00Z'));
  assert.throws(()=>planDay('2026-12-11',point(93,0),'tokyo'),RangeError);
  assert.throws(()=>planDay('2026-12-11','missing','tokyo'),RangeError);
  assert.throws(()=>planDay('2026-12-11','xiangtan','tokyo',18),RangeError);
});
