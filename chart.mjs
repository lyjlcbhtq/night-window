import {solarAltitude} from './astro.mjs';

const PAPER='#101c29', AMBER='#f0b875', AQUA='#83d2c9', INK='#eef3df';
const traces=new WeakMap();
const bound=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const font=(size,weight=400)=>`${weight} ${size}px DM,"Segoe UI",sans-serif`;
const signed=value=>value<0?'−'+Math.abs(value):value>0?'+'+value:'0';

function margins(width,height) {
  const slim=width<440;
  const left=slim?31:42, right=width-(slim?9:13);
  return {left,right,top:slim?24:27,base:height-(slim?27:30),slim};
}

/** Map a client-coordinate pointer to [0,1] across the UTC plot, excluding axis margins. */
export function chartFraction(canvas,clientX) {
  const r=canvas.getBoundingClientRect(), {left,right}=margins(r.width,r.height);
  return right>left && Number.isFinite(clientX)?bound((clientX-r.left-left)/(right-left),0,1):0;
}

function getTraces(plan) {
  if(traces.has(plan)) return traces.get(plan);
  const samples=288; // five minutes at each station; boundaries below use the solved intervals.
  const a=new Float32Array(samples+1), b=new Float32Array(samples+1);
  let limit=0;
  for(let i=0;i<=samples;i++) {
    const t=plan.start+(plan.end-plan.start)*i/samples;
    a[i]=solarAltitude(t,plan.a); b[i]=solarAltitude(t,plan.b);
    limit=Math.max(limit,Math.abs(a[i]),Math.abs(b[i]));
  }
  const trace={a,b,limit:limit<=57?60:90};
  traces.set(plan,trace); return trace;
}

function line(g,x1,y1,x2,y2,stroke,width=1,dash=[]) {
  g.beginPath();g.strokeStyle=stroke;g.lineWidth=width;g.setLineDash(dash);
  g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();g.setLineDash([]);
}

/** Draw the 24-hour local-geometric solar elevation of both sites on a UTC abscissa. */
export function drawChart(canvas,plan,cursorMs) {
  const g=canvas.getContext('2d'), rect=canvas.getBoundingClientRect();
  const w=rect.width, h=rect.height;
  if(!g || !plan || w<80 || h<60) return;
  const dpr=globalThis.devicePixelRatio||1;
  const pixelW=Math.round(w*dpr),pixelH=Math.round(h*dpr);
  if(canvas.width!==pixelW) canvas.width=pixelW;
  if(canvas.height!==pixelH) canvas.height=pixelH;
  g.save();
  try {
    g.setTransform(pixelW/w,0,0,pixelH/h,0,0);
    g.globalAlpha=1;g.setLineDash([]);g.fillStyle=PAPER;g.fillRect(0,0,w,h);
    const {left,right,top,base,slim}=margins(w,h);
    const {a,b,limit}=getTraces(plan);
    const dx=right-left,dy=base-top, duration=plan.end-plan.start;
    const timeX=t=>left+dx*(t-plan.start)/duration, altY=z=>base-dy*(z+limit)/(2*limit);
    const area=g.createLinearGradient(0,top,0,base);
    area.addColorStop(0,'#192c39');area.addColorStop(.5,'#172836');area.addColorStop(1,'#11212e');
    g.fillStyle=area;g.fillRect(left,top,dx,dy);
    const thresholds=[...new Set([plan.thresholdA,plan.thresholdB])];
    const limitText=thresholds.map(v=>signed(v)+'°').join(' / ');
    g.font=font(slim?10:11,600);g.textBaseline='middle';g.textAlign='left';g.fillStyle='#b7c9cd';
    g.fillText('ALTITUDE  °',left,10);
    g.textAlign='right';g.fillText('TWILIGHT  '+limitText,right,10);

    for(const night of plan.shared){
      const x1=bound(timeX(night.start),left,right),x2=bound(timeX(night.end),left,right);
      if(x2<=x1)continue;
      const tint=g.createLinearGradient(0,top,0,base);
      tint.addColorStop(0,'#25494b');tint.addColorStop(.6,'#1e3c42');tint.addColorStop(1,'#19323b');
      g.fillStyle=tint;g.fillRect(x1,top,x2-x1,dy);
      line(g,x1,top,x1,base,'#547b79',.8);
      line(g,x2,top,x2,base,'#547b79',.8);
      g.fillStyle='#78b2a6';g.fillRect(x1,top,x2-x1,2);
    }
    const ticks=w<220?[0,12,24]:[0,6,12,18,24];
    for(const hour of ticks) {
      const x=left+hour/24*dx;
      line(g,x,top+2,x,base,'rgba(170,198,205,.18)',.8,[2,4]);
      line(g,x,base,x,base+3,'#788b92');
      g.textAlign=hour===24?'right':'center';g.fillStyle='#b8c9cb';g.font=font(slim?10:11,500);
      g.fillText(String(hour).padStart(2,'0')+(hour===24?' UTC':''),x,base+14);
    }
    const altTicks=limit===60?[-60,-30,0,30,60]:[-90,-45,0,45,90];
    for(const altitude of altTicks) {
      const y=altY(altitude);
      line(g,left,y,right,y,altitude===0?'rgba(202,217,215,.52)':'rgba(161,189,199,.18)',altitude===0?1.05:.8);
      g.textAlign='right';g.font=font(slim?10:11,500);g.fillStyle=altitude===0?'#e0ebe4':'#a5bac0';
      g.fillText(signed(altitude)+'°',left-5,y);
    }
    thresholds.forEach((threshold,i)=>{
      const y=altY(threshold);
      const color=thresholds.length===1?'#c4c5b2':i===0?AMBER:AQUA;
      line(g,left,y,right,y,color,.95,[2,5]);
      line(g,left,y,left+5,y,color,2);
    });

    g.save();g.beginPath();g.rect(left,top,dx,dy);g.clip();
    for(const [series,color,dash] of [[a,AMBER,[]],[b,AQUA,[6,4]]]) {
      g.beginPath();
      for(let i=0;i<series.length;i++) {
        const x=left+dx*i/(series.length-1),y=altY(series[i]);
        if(i===0)g.moveTo(x,y);else g.lineTo(x,y);
      }
      g.lineJoin='round';g.lineCap='round';g.lineWidth=slim?2:2.4;g.strokeStyle=color;g.setLineDash(dash);g.stroke();
    }
    g.setLineDash([]);g.restore();

    if(Number.isFinite(cursorMs)){
      const t=bound(cursorMs,plan.start,plan.end), x=timeX(t);
      const yA=altY(solarAltitude(t,plan.a)),yB=altY(solarAltitude(t,plan.b));
      line(g,x,top+2,x,base,INK,1);
      g.fillStyle=INK;g.beginPath();g.moveTo(x-3.7,top);g.lineTo(x+3.7,top);g.lineTo(x,top+5);g.closePath();g.fill();
      g.lineWidth=1.6;g.strokeStyle=PAPER;g.fillStyle=AMBER;
      g.beginPath();g.arc(x,yA,4.5,0,2*Math.PI);g.fill();g.stroke();
      // Keep both marks visible when the two heights coincide.
      const r=Math.abs(yA-yB)<5?2.7:4.7;
      g.fillStyle=AQUA;g.beginPath();g.moveTo(x,yB-r);g.lineTo(x+r,yB);g.lineTo(x,yB+r);g.lineTo(x-r,yB);g.closePath();g.fill();g.stroke();
    }
    for(const night of plan.shared){
      const x1=timeX(night.start),x2=timeX(night.end),cx=(x1+x2)/2;
      g.font=font(10,600);
      const label='SHARED NIGHT',tw=g.measureText(label).width;
      if(x2-x1>tw+18){
        g.fillStyle='#244649';g.fillRect(cx-tw/2-3,top+5,tw+6,12);
        g.textAlign='center';g.fillStyle='#d6eae0';g.fillText(label,cx,top+11);
      }
    }
  } finally {g.restore();}
}
