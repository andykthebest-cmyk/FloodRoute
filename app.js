const $=id=>document.getElementById(id);
const key=(a,b)=>a<b?a+"-"+b:b+"-"+a;
const RD=Math.PI/180;
const hav=(a,b)=>{const h=Math.sin((b.lat-a.lat)*RD/2)**2+Math.cos(a.lat*RD)*Math.cos(b.lat*RD)*Math.sin((b.lon-a.lon)*RD/2)**2;return 12742000*Math.asin(Math.sqrt(h));};

// Optional: use the C++ engine through the local Python server (server/server.py).
// On GitHub Pages there is no server, so the browser's own JavaScript routing is used.
let serverOK=false;
const slug=n=>n.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
function setEngine(){
  $("engine").textContent="Routing engine: "+(serverOK?"C++ (local server)":"JavaScript (in your browser)")+".";
}
async function remotePlan(){
  const q=new URLSearchParams({city:slug(G.name),start:start,rain:rain(),blocked:[...blocked].join(",")});
  const res=await fetch("/api/route?"+q);
  if(!res.ok)throw new Error("engine error");
  const data=await res.json();
  return data.ok?data.routes:[];
}
function detectServer(done){
  fetch("/api/ping").then(r=>{serverOK=r.ok;}).catch(()=>{serverOK=false;}).finally(()=>{setEngine();done();});
}

// Build each city: place positions, then roads by linking nearest neighbours and joining any gaps
const regions=DATA.map(([name,country,s])=>{
  const P=s.split(";").map(t=>{const f=t.split(",");return{name:f[0],lat:+f[1],lon:+f[2],exp:+f[3],shelter:f[4]==="S"};});
  const lat=P.reduce((a,p)=>a+p.lat,0)/P.length,lon=P.reduce((a,p)=>a+p.lon,0)/P.length,k=Math.cos(lat*RD);
  const X=P.map(p=>p.lon*k),Y=P.map(p=>-p.lat),x0=Math.min(...X),y0=Math.min(...Y);
  const w=Math.max(...X)-x0,h=Math.max(...Y)-y0,sp=Math.max(w,h);
  P.forEach((p,i)=>{p.x=(X[i]-x0)/sp*100+(100-w/sp*100)/2;p.y=(Y[i]-y0)/sp*100+(100-h/sp*100)/2;});
  const E=new Map();
  const add=(i,j)=>{if(i!==j&&!E.has(key(i,j)))E.set(key(i,j),{a:i,b:j,len:Math.round(hav(P[i],P[j])*1.35),risk:Math.round((P[i].exp+P[j].exp)/2)});};
  P.forEach((p,i)=>P.map((q,j)=>[hav(p,q),j]).sort((u,v)=>u[0]-v[0]).slice(1,3).forEach(([,j])=>add(i,j)));
  for(;;){
    const c=P.map((_,i)=>i),f=i=>c[i]===i?i:(c[i]=f(c[i]));
    E.forEach(e=>{c[f(e.a)]=f(e.b);});
    let best=null;
    for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++)if(f(i)!==f(j)){const d=hav(P[i],P[j]);if(!best||d<best[0])best=[d,i,j];}
    if(!best)break;
    add(best[1],best[2]);
  }
  return{name,country,P,roads:[...E.values()],lat,lon};
});

const calm=matchMedia("(prefers-reduced-motion: reduce)").matches;
let G=null,view=0,mode="start",start=null,chosen=0,routes=[],blocked=new Set(),size=600,H=600,pal={};
const canvas=$("map"),ctx=canvas.getContext("2d");
const rain=()=>+$("rain").value,travel=()=>$("travel").value;
const km=m=>(m/1000).toFixed(1);
const mins=(m,t)=>Math.max(1,Math.round(m/1000/(t==="drive"?25:5)*60));
const flooded=(r,rn)=>r.risk*rn>=12;
const road=(a,b)=>G.roads.find(r=>key(r.a,r.b)===key(a,b));

function plan(){
  const rn=rain(),adj=G.P.map(()=>[]);
  for(const r of G.roads){
    if(blocked.has(key(r.a,r.b))||flooded(r,rn))continue;
    const c=r.len*(1+.4*r.risk*rn);
    adj[r.a].push([r.b,c]);adj[r.b].push([r.a,c]);
  }
  const cost=new Map([[start,0]]),prev=new Map(),done=new Set();
  for(;;){
    let u=-1,b=Infinity;
    for(const [i,c] of cost)if(!done.has(i)&&c<b){b=c;u=i;}
    if(u<0)break;
    done.add(u);
    for(const [v,c] of adj[u]){const nc=b+c;if(nc<(cost.get(v)??Infinity)){cost.set(v,nc);prev.set(v,u);}}
  }
  const out=[];
  G.P.forEach((p,i)=>{
    if(!p.shelter||!done.has(i))return;
    const path=[i];
    while(path[0]!==start)path.unshift(prev.get(path[0]));
    let m=0,mr=0;
    for(let k=0;k<path.length-1;k++){const r=road(path[k],path[k+1]);m+=r.len;mr=Math.max(mr,r.risk);}
    out.push({shelter:i,path,meters:m,cost:cost.get(i),maxRisk:mr});
  });
  return out.sort((a,b)=>a.cost-b.cost);
}

function palette(){
  const c=getComputedStyle(document.documentElement),g=n=>c.getPropertyValue(n).trim();
  pal={card:g("--card"),ink:g("--ink"),muted:g("--muted"),line:g("--line"),water:g("--water"),safe:g("--safe"),stop:g("--stop"),accent:g("--accent"),land:g("--land"),sea:g("--sea"),paper:g("--paper"),dark:parseInt(g("--bg").slice(1,3),16)<128};
}
function layout(){
  const v=VIEWS[view];
  canvas.style.aspectRatio=G?"1":String((v[2]-v[1])/(v[4]-v[3]));
  resize();
}
function resize(){
  const d=window.devicePixelRatio||1,r=canvas.getBoundingClientRect();
  size=r.width||600;H=r.height||600;
  canvas.width=Math.round(size*d);canvas.height=Math.round(H*d);
  ctx.setTransform(d,0,0,d,0,0);
}
const px=p=>{const m=size*0.1;return[m+p.x/100*(size-2*m),m+p.y/100*(H-2*m)];};
const proj=(lo,la)=>{const v=VIEWS[view];return[(lo-v[1])/(v[2]-v[1])*size,(v[4]-la)/(v[4]-v[3])*H];};
function seg(x,y,ax,ay,bx,by){
  const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));
  return Math.hypot(x-(ax+t*dx),y-(ay+t*dy));
}

function reportText(){
  if(start===null)return "Choose your location to build a report.";
  const rn=rain(),P=G.P;
  const closed=G.roads.filter(r=>blocked.has(key(r.a,r.b))||flooded(r,rn)).map(r=>`${P[r.a].name} to ${P[r.b].name} (${blocked.has(key(r.a,r.b))?"closed":"flooded"})`);
  const L=["FLOODROUTE EVACUATION REPORT","City: "+G.name+", "+G.country,"Starting point: "+P[start].name,"Rain level: "+$("rain").selectedOptions[0].text,"Closed roads: "+(closed.length?closed.join(", "):"none")];
  if(!routes.length){L.push("","NO SAFE ROUTE. Stay where you are and call your local emergency number.");return L.join("\n");}
  routes.forEach((r,i)=>L.push("",(i?"OPTION "+(i+1):"RECOMMENDED")+": "+P[r.shelter].name,
    `  ${km(r.meters)} km, ${mins(r.meters,"walk")} min on foot, ${mins(r.meters,"drive")} min by vehicle`+(r.maxRisk>=6?" (high-risk road)":""),
    "  Path: "+r.path.map(i=>P[i].name).join(" -> ")));
  L.push("","This is a demo. Follow official guidance from local authorities.");
  return L.join("\n");
}

function render(){
  const h=$("headline"),s=$("sub"),box=$("answer");
  box.classList.remove("bad");
  if(!G){
    h.textContent="Choose a city";
    s.textContent="Tap a pin on the map or pick a place from the list. Each city has sample roads and shelters.";
    return;
  }
  const P=G.P,r=routes[chosen],rn=rain();
  const nf=G.roads.filter(x=>flooded(x,rn)).length;
  const fl=nf?` ${nf} ${nf===1?"road is":"roads are"} flooded at this rain level.`:"";
  if(start===null){
    h.textContent=mode==="start"?"Tap where you are in "+G.name:"Tap a road to close it";
    s.textContent=mode==="start"?"Pick your place on the map or from the list to see the safest route to a shelter.":"Closed roads are skipped when the route is planned.";
  }else if(!r){
    box.classList.add("bad");
    h.textContent="No safe route";
    s.textContent="Every road to every shelter is closed or flooded. Stay where you are and call your local emergency number."+fl;
  }else if(r.path.length===1){
    h.textContent="You’re at a shelter";
    s.textContent="No travel needed."+fl;
  }else{
    h.textContent="Go to "+P[r.shelter].name;
    s.textContent=`${km(r.meters)} km, about ${mins(r.meters,travel())} min ${travel()==="walk"?"on foot":"by vehicle"}.`+(r.maxRisk>=6?" This route uses a high-risk road.":"")+fl;
  }
  $("results").hidden=!routes.length;
  const opts=$("options");opts.replaceChildren();
  routes.forEach((o,i)=>{
    const li=document.createElement("li"),b=document.createElement("button");
    b.className="opt";b.setAttribute("aria-pressed",i===chosen);
    const n=document.createElement("b");n.textContent=P[o.shelter].name;
    const d=document.createElement("span");
    d.textContent=`${km(o.meters)} km, ${mins(o.meters,travel())} min`+(o.maxRisk>=6?", high risk":"");
    b.append(n,d);b.onclick=()=>{chosen=i;render();};
    li.append(b);opts.append(li);
  });
  const st=$("steps");st.replaceChildren();
  if(r)for(let i=1;i<r.path.length;i++){
    const a=P[r.path[i-1]],b=P[r.path[i]],rd=road(r.path[i-1],r.path[i]);
    const li=document.createElement("li");
    li.textContent=`${a.name} to ${b.name}: ${km(rd.len)} km`+(rd.risk>=6?" (high risk)":"");
    st.append(li);
  }
  $("report").textContent=reportText();
}

// Works out the routes with the C++ engine when the local server is running, otherwise in the browser
let tick=0;
async function update(){
  const my=++tick;
  let r=[];
  if(G&&start!==null){
    if(serverOK){
      try{r=await remotePlan();}
      catch{serverOK=false;setEngine();r=plan();}
    }else r=plan();
  }
  if(my!==tick)return;
  routes=r;chosen=0;
  if(G)$("where").value=start===null?"":String(start);
  render();
}

function setRegion(i){
  G=i<0?null:regions[i];start=null;blocked.clear();mode="start";
  $("mStart").setAttribute("aria-pressed",true);$("mBlock").setAttribute("aria-pressed",false);
  $("region").value=String(i);
  $("city").hidden=!G;$("viewbar").hidden=!!G;$("back").hidden=!G;
  if(G){
    const w=$("where");w.replaceChildren(new Option("Choose a place",""));
    G.P.forEach((p,k)=>{if(!p.shelter)w.add(new Option(p.name,k));});
  }
  layout();update();
}

function drawWorld(){
  ctx.fillStyle=pal.sea;ctx.fillRect(0,0,size,H);
  ctx.strokeStyle=pal.line;ctx.lineWidth=1;ctx.globalAlpha=.6;
  for(let g=-180;g<=180;g+=30){const [x]=proj(g,0);ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
  for(let g=-60;g<=90;g+=30){const [,y]=proj(0,g);ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y);ctx.stroke();}
  ctx.globalAlpha=1;ctx.fillStyle=pal.land;
  for(const poly of LAND){
    ctx.beginPath();
    poly.forEach(([lo,la],i)=>{const [x,y]=proj(lo,la);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});
    ctx.closePath();ctx.fill();ctx.stroke();
  }
  ctx.textBaseline="middle";
  regions.forEach((g,i)=>{
    const [x,y]=proj(g.lon,g.lat);
    if(x<0||x>size||y<0||y>H)return;
    ctx.beginPath();ctx.arc(x,y,view?8:6,0,7);ctx.fillStyle=pal.accent;ctx.fill();
    ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.stroke();
    if(view){
      ctx.font="600 12px 'Bricolage Grotesque',system-ui";
      ctx.textAlign=x>size*.7?"right":"left";
      const tx=x>size*.7?x-12:x+12,ty=y+(i%2?-13:13);
      ctx.lineWidth=4;ctx.strokeStyle=pal.card;ctx.strokeText(g.name,tx,ty);
      ctx.fillStyle=pal.ink;ctx.fillText(g.name,tx,ty);
    }
  });
}

function drawCity(t){
  const P=G.P,rn=rain(),route=routes[chosen];
  ctx.fillStyle=pal.paper;ctx.fillRect(0,0,size,H);
  ctx.lineWidth=1;ctx.strokeStyle=pal.line;ctx.globalAlpha=.7;
  for(let k=1;k<8;k++){
    ctx.beginPath();
    for(let x=0;x<=size;x+=8){const y=H*k/8+Math.sin(x/size*6+k*1.7)*H*0.025;x?ctx.lineTo(x,y):ctx.moveTo(x,y);}
    ctx.stroke();
  }
  ctx.globalAlpha=1;
  ctx.textAlign="center";ctx.textBaseline="middle";
  for(const r of G.roads){
    const level=Math.min(1,r.risk*rn/12);
    if(level<0.3)continue;
    const [ax,ay]=px(P[r.a]),[bx,by]=px(P[r.b]);
    ctx.fillStyle=pal.water;
    for(const k of [1,.66,.36]){
      ctx.globalAlpha=.07*level+.03;
      ctx.beginPath();ctx.arc((ax+bx)/2,(ay+by)/2,size*0.13*k*(.6+level),0,7);ctx.fill();
    }
  }
  ctx.globalAlpha=1;
  for(const r of G.roads){
    const [ax,ay]=px(P[r.a]),[bx,by]=px(P[r.b]);
    const manual=blocked.has(key(r.a,r.b)),closed=manual||flooded(r,rn);
    const level=Math.min(1,r.risk*rn/12);
    ctx.beginPath();ctx.moveTo(ax,ay);ctx.lineTo(bx,by);
    ctx.lineWidth=4;
    if(closed){ctx.strokeStyle=pal.stop;ctx.setLineDash([7,7]);}
    else{ctx.strokeStyle=`hsl(${150-level*150} 62% ${pal.dark?58:38}%)`;ctx.setLineDash([]);}
    ctx.stroke();ctx.setLineDash([]);
    const label=closed?(manual?"closed":"flooded"):"risk "+r.risk;
    ctx.font="600 10px system-ui";
    const w=ctx.measureText(label).width+10,mx=(ax+bx)/2,my=(ay+by)/2;
    ctx.fillStyle=pal.card;ctx.strokeStyle=pal.line;ctx.lineWidth=1;
    ctx.fillRect(mx-w/2,my-8,w,16);ctx.strokeRect(mx-w/2,my-8,w,16);
    ctx.fillStyle=closed?pal.stop:pal.muted;ctx.fillText(label,mx,my+.5);
  }
  if(route&&route.path.length>1){
    ctx.beginPath();
    route.path.forEach((id,i)=>{const [x,y]=px(P[id]);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});
    ctx.lineJoin="round";ctx.lineCap="round";
    ctx.strokeStyle=pal.card;ctx.lineWidth=11;ctx.stroke();
    ctx.strokeStyle=pal.safe;ctx.lineWidth=7;ctx.setLineDash([14,9]);
    ctx.lineDashOffset=calm?0:-t/35;
    ctx.stroke();ctx.setLineDash([]);
  }
  P.forEach((p,i)=>{
    const [x,y]=px(p);
    if(p.shelter){
      ctx.fillStyle=pal.safe;ctx.fillRect(x-11,y-11,22,22);
      ctx.fillStyle=pal.dark?"#07201a":"#fff";ctx.font="800 13px system-ui";ctx.fillText("S",x,y+1);
    }else{
      ctx.beginPath();ctx.arc(x,y,7,0,7);ctx.fillStyle=pal.ink;ctx.fill();
    }
    if(i===start){
      const g=calm?7:(t/60)%16;
      ctx.beginPath();ctx.arc(x,y,12+g,0,7);
      ctx.strokeStyle=pal.water;ctx.globalAlpha=1-g/16;ctx.lineWidth=3;ctx.stroke();ctx.globalAlpha=1;
      ctx.beginPath();ctx.arc(x,y,8,0,7);ctx.fillStyle=pal.water;ctx.fill();
      ctx.strokeStyle=pal.card;ctx.lineWidth=2;ctx.stroke();
    }
    ctx.font="600 11px 'Bricolage Grotesque',system-ui";
    const right=p.x>60;
    ctx.textAlign=right?"right":"left";
    const tx=right?x-14:x+14,ty=y-16;
    ctx.lineWidth=4;ctx.strokeStyle=pal.card;ctx.strokeText(p.name,tx,ty);
    ctx.fillStyle=pal.ink;ctx.fillText(p.name,tx,ty);
    ctx.textAlign="center";
  });
}
function frame(t){ctx.clearRect(0,0,size,H);G?drawCity(t):drawWorld();requestAnimationFrame(frame);}

canvas.addEventListener("click",e=>{
  const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;
  if(!G){
    let best=-1,bd=28;
    regions.forEach((g,i)=>{const [px_,py_]=proj(g.lon,g.lat),d=Math.hypot(px_-x,py_-y);if(d<bd){bd=d;best=i;}});
    if(best>=0)setRegion(best);
  }else if(mode==="start"){
    const i=G.P.findIndex(p=>{const [q,w]=px(p);return !p.shelter&&Math.hypot(q-x,w-y)<24;});
    if(i>=0){start=i;update();}
  }else{
    let best=null,bd=18;
    for(const r of G.roads){
      const [ax,ay]=px(G.P[r.a]),[bx,by]=px(G.P[r.b]),d=seg(x,y,ax,ay,bx,by);
      if(d<bd){bd=d;best=r;}
    }
    if(best){const k=key(best.a,best.b);blocked.has(k)?blocked.delete(k):blocked.add(k);update();}
  }
});

function setMode(m){
  mode=m;
  $("mStart").setAttribute("aria-pressed",m==="start");
  $("mBlock").setAttribute("aria-pressed",m==="block");
  render();
}
$("mStart").onclick=()=>setMode("start");
$("mBlock").onclick=()=>setMode("block");
$("reset").onclick=()=>{start=null;blocked.clear();$("rain").value="1";update();};
$("rain").onchange=update;
$("travel").onchange=render;
$("where").onchange=e=>{start=e.target.value===""?null:+e.target.value;update();};
$("region").onchange=e=>setRegion(+e.target.value);
$("view").onchange=e=>{view=+e.target.value;layout();};
$("back").onclick=()=>setRegion(-1);
$("copy").onclick=async()=>{
  try{await navigator.clipboard.writeText($("report").textContent);$("sub").textContent="Report copied.";}
  catch{$("repBox").open=true;$("sub").textContent="Copying isn’t available here. Select the report text and copy it.";}
};

(function init(){
  $("region").add(new Option("World map","-1"));
  regions.forEach((g,i)=>$("region").add(new Option(g.name+", "+g.country,i)));
  VIEWS.forEach((v,i)=>$("view").add(new Option(v[0],i)));
  $("check").textContent=`Map check: ${regions.length} cities, ${regions.reduce((a,g)=>a+g.P.length,0)} places, ${regions.reduce((a,g)=>a+g.roads.length,0)} roads, `+(regions.every(g=>g.P.some(p=>p.shelter))?"every city has a shelter.":"a city is missing a shelter.");
  palette();setRegion(-1);detectServer(update);
  new ResizeObserver(resize).observe(canvas);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change",palette);
  requestAnimationFrame(frame);
})();
