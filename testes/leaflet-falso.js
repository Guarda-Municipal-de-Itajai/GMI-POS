/* Leaflet mínimo para telas de teste (sem internet): desenha camadas reais (linhas, círculos, marcadores) sobre fundo ilustrativo */
(function(){
const R=6378137,TS=256;
function proj(lat,lng,z){const s=TS*Math.pow(2,z),x=(lng+180)/360*s,sn=Math.sin(lat*Math.PI/180);const y=(0.5-Math.log((1+sn)/(1-sn))/(4*Math.PI))*s;return{x,y}}
function unproj(x,y,z){const s=TS*Math.pow(2,z);const lng=x/s*360-180;const n=Math.PI-2*Math.PI*y/s;return{lat:180/Math.PI*Math.atan(0.5*(Math.exp(n)-Math.exp(-n))),lng}}
function LL(a,b){if(Array.isArray(a))return{lat:+a[0],lng:+a[1]};if(a&&typeof a==="object")return{lat:+a.lat,lng:+(a.lng??a.lon)};return{lat:+a,lng:+b}}
function Bounds(a,b){this._s=[];if(a&&!(Array.isArray(a)&&!a.length))this.extend(a);if(b)this.extend(b)}
Bounds.prototype={extend(p){if(p instanceof Bounds){p._s.forEach(q=>this._s.push(q));return this}if(Array.isArray(p)&&Array.isArray(p[0])){p.forEach(q=>this.extend(q));return this}this._s.push(LL(p));return this},
 isValid(){return this._s.length>0},getSouth(){return Math.min(...this._s.map(p=>p.lat))},getNorth(){return Math.max(...this._s.map(p=>p.lat))},getWest(){return Math.min(...this._s.map(p=>p.lng))},getEast(){return Math.max(...this._s.map(p=>p.lng))},
 getCenter(){return{lat:(this.getSouth()+this.getNorth())/2,lng:(this.getWest()+this.getEast())/2}},
 pad(r){const s=this.getSouth(),n=this.getNorth(),w=this.getWest(),e=this.getEast(),dl=(n-s)*r,dg=(e-w)*r;return new Bounds([s-dl,w-dg],[n+dl,e+dg])},
 contains(p){p=LL(p);return p.lat>=this.getSouth()&&p.lat<=this.getNorth()&&p.lng>=this.getWest()&&p.lng<=this.getEast()}};
let MAPS=[];function sched(){if(sched.t)return;sched.t=requestAnimationFrame(()=>{sched.t=0;MAPS.forEach(m=>m._draw())})}
function Layer(){this._on={}}
Layer.prototype={addTo(t){t.addLayer(this);return this},remove(){if(this._parent)this._parent.removeLayer(this);return this},
 bindTooltip(t,o){this._tip=typeof t==="function"?t(this):t;this._tipo=o||{};sched();return this},bindPopup(){return this},openTooltip(){return this},closeTooltip(){return this},unbindTooltip(){this._tip=null;return this},
 on(e,f){(this._on[e]=this._on[e]||[]).push(f);return this},off(){return this},fire(e){(this._on[e]||[]).forEach(f=>f({target:this}));return this},
 setStyle(o){Object.assign(this.o,o);sched();return this},bringToFront(){return this},bringToBack(){return this},getElement(){return null},_els(){return[]}};
function Group(){Layer.call(this);this._l=new Set()}
Group.prototype=Object.assign(Object.create(Layer.prototype),{addLayer(l){if(l._parent&&l._parent!==this)l._parent.removeLayer(l);l._parent=this;this._l.add(l);sched();return this},removeLayer(l){if(l&&this._l.delete(l)){l._parent=null;sched()}return this},
 hasLayer(l){return this._l.has(l)},clearLayers(){this._l.forEach(l=>l._parent=null);this._l.clear();sched();return this},eachLayer(f){this._l.forEach(f);return this},getLayers(){return[...this._l]},
 getBounds(){const b=new Bounds();this._l.forEach(l=>{if(l.getBounds){const q=l.getBounds();if(q.isValid())b.extend(q)}else if(l.getLatLng)b.extend(l.getLatLng())});return b},
 _all(out){this._l.forEach(l=>l._all?l._all(out):out.push(l));return out}});
function Poly(ll,o,closed){Layer.call(this);this.o=Object.assign({color:"#3388ff",weight:3,opacity:1},o||{});this._closed=closed;this.setLatLngs(ll)}
Poly.prototype=Object.assign(Object.create(Layer.prototype),{setLatLngs(ll){this._ll=(ll||[]).map(p=>LL(p));sched();return this},getLatLngs(){return this._ll},addLatLng(p){this._ll.push(LL(p));sched();return this},getBounds(){return new Bounds(this._ll.map(p=>[p.lat,p.lng]))}});
function Circ(ll,o,meters){Layer.call(this);this.o=Object.assign({color:"#3388ff",weight:3,radius:10,fillOpacity:.2,opacity:1},o||{});this._m=meters;this.setLatLng(ll)}
Circ.prototype=Object.assign(Object.create(Layer.prototype),{setLatLng(p){this._p=LL(p);sched();return this},getLatLng(){return this._p},setRadius(r){this.o.radius=r;sched();return this},getBounds(){return new Bounds([this._p.lat,this._p.lng])}});
function Mk(ll,o){Layer.call(this);this.o=o||{};this.setLatLng(ll)}
Mk.prototype=Object.assign(Object.create(Layer.prototype),{setLatLng(p){this._p=LL(p);sched();return this},getLatLng(){return this._p},setIcon(i){this.o.icon=i;sched();return this},setZIndexOffset(){return this},setOpacity(){return this}});
function Map_(el,o){Group.call(this);this._el=typeof el==="string"?document.getElementById(el):el;this._z=13;this._c={lat:-26.905,lng:-48.68};MAPS.push(this);
 const e=this._el;e.classList.add("leaflet-container");if(getComputedStyle(e).position==="static")e.style.position="relative";e.style.overflow="hidden";
 this._bg=document.createElement("div");this._bg.style.cssText="position:absolute;inset:0;background:#e9ece4";e.appendChild(this._bg);
 this._svg=document.createElementNS("http://www.w3.org/2000/svg","svg");this._svg.style.cssText="position:absolute;inset:0;width:100%;height:100%;z-index:2";e.appendChild(this._svg);
 this._mk=document.createElement("div");this._mk.style.cssText="position:absolute;inset:0;z-index:3;pointer-events:none";e.appendChild(this._mk);
 const tag=document.createElement("div");tag.textContent="mapa fictício";tag.style.cssText="position:absolute;right:6px;bottom:4px;font:10px sans-serif;color:#8a8f80;z-index:4";e.appendChild(tag);sched()}
const GLAT=0.0011,GLON=0.0012,RUAS_H=["Rua das Palmeiras","Av. Central","Rua do Porto","Rua Sete","Av. das Nações","Rua Bela Vista","Rua dos Pescadores","Av. Litorânea"],RUAS_V=["Rua Aurora","Av. Brasil","Rua Ipê","Rua Marechal","Av. Beira Mar","Rua Coqueiros","Rua Primavera","Rua do Comércio"];
function hh(i,j){let x=(i*73856093)^(j*19349663);x=(x^(x>>>13))*1274126177;return ((x^(x>>>16))>>>0)/4294967296}
Map_.prototype=Object.assign(Object.create(Group.prototype),{
 _fundo(W,H,z,c){let cv=this._cv;if(!cv){cv=this._cv=document.createElement("canvas");cv.style.cssText="position:absolute;inset:0;width:100%;height:100%";this._bg.appendChild(cv)}
  const dpr=window.devicePixelRatio||1;if(cv.width!==W*dpr||cv.height!==H*dpr){cv.width=W*dpr;cv.height=H*dpr}const g=cv.getContext("2d");g.setTransform(dpr,0,0,dpr,0,0);
  const P=(la,lo)=>{const q=proj(la,lo,z);return[q.x-c.x+W/2,q.y-c.y+H/2]};const tl=unproj(c.x-W/2,c.y-H/2,z),br=unproj(c.x+W/2,c.y+H/2,z);
  const mpp=156543.03*Math.cos(this._c.lat*Math.PI/180)/Math.pow(2,z);g.fillStyle="#f2efe9";g.fillRect(0,0,W,H);
  const i0=Math.floor(br.lat/GLAT)-1,i1=Math.ceil(tl.lat/GLAT)+1,j0=Math.floor(tl.lng/GLON)-1,j1=Math.ceil(br.lng/GLON)+1;if((i1-i0)*(j1-j0)>40000)return;
  for(let i=i0;i<i1;i++)for(let j=j0;j<j1;j++){const r=hh(i,j);if(r<.07)g.fillStyle="#cfe5c0";else if(r<.12)g.fillStyle="#e6e1d8";else continue;const[a,b]=P((i+1)*GLAT,j*GLON),[d,e]=P(i*GLAT,(j+1)*GLON);g.fillRect(a,b,d-a,e-b)}
  const wmin=Math.max(1.2,9/mpp),wmaj=Math.max(2.4,16/mpp);
  const linhaH=(i,w,cor)=>{const[a,y]=P(i*GLAT,tl.lng);const[d]=P(i*GLAT,br.lng);g.strokeStyle=cor;g.lineWidth=w;g.beginPath();g.moveTo(a,y);g.lineTo(d,y);g.stroke()};
  const linhaV=(j,w,cor)=>{const[x,b]=P(tl.lat,j*GLON);const[,e]=P(br.lat,j*GLON);g.strokeStyle=cor;g.lineWidth=w;g.beginPath();g.moveTo(x,b);g.lineTo(x,e);g.stroke()};
  for(const pass of [0,1])for(let i=i0;i<i1;i++){const maj=i%5===0;linhaH(i,(maj?wmaj:wmin)+(pass?0:2),pass?(maj?"#fbe6a2":"#ffffff"):"#d6d0c4")}
  for(const pass of [0,1])for(let j=j0;j<j1;j++){const maj=j%5===0;linhaV(j,(maj?wmaj:wmin)+(pass?0:2),pass?(maj?"#fbe6a2":"#ffffff"):"#d6d0c4")}
  // rio e mar (fictícios)
  g.fillStyle="#aad3df";g.beginPath();let first=true;for(let lo=tl.lng-0.01;lo<=br.lng+0.01;lo+=0.0008){const la=-26.8685+0.0012*Math.sin(lo*900);const[x,y]=P(la+0.0022,lo);first?g.moveTo(x,y):g.lineTo(x,y);first=false}
  for(let lo=br.lng+0.01;lo>=tl.lng-0.01;lo-=0.0008){const la=-26.8685+0.0012*Math.sin(lo*900);const[x,y]=P(la-0.0022,lo);g.lineTo(x,y)}g.closePath();g.fill();
  const[xm]=P(0,-48.6475);if(xm<W){g.fillRect(Math.max(0,xm),0,W,H)}
  if(z>=14){g.font=`600 ${z>=16?12:10.5}px sans-serif`;g.fillStyle="#6b6458";g.textBaseline="middle";
   for(let i=i0;i<i1;i++)if(i%5===0){const[,y]=P(i*GLAT,0);g.fillText(RUAS_H[((i/5)%8+8)%8],W*.12+((i*37)%5)*40,y-wmaj/2-6)}
   for(let j=j0;j<j1;j++)if(j%5===0){const[x]=P(0,j*GLON);g.save();g.translate(x-wmaj/2-5,H*.55+((j*29)%5)*30);g.rotate(-Math.PI/2);g.fillText(RUAS_V[((j/5)%8+8)%8],0,0);g.restore()}}
 },
 setView(c,z){this._c=LL(c);if(z!=null)this._z=z;sched();return this},flyTo(c,z){return this.setView(c,z)},panTo(c){return this.setView(c)},setZoom(z){this._z=z;sched();return this},getZoom(){return this._z},getCenter(){return this._c},
 fitBounds(b,o){if(!(b instanceof Bounds))b=new Bounds(b);if(!b.isValid())return this;const W=this._el.clientWidth||600,H=this._el.clientHeight||400,pad=40;
  let z=18;for(;z>3;z--){const a=proj(b.getNorth(),b.getWest(),z),c=proj(b.getSouth(),b.getEast(),z);if(c.x-a.x<W-pad&&c.y-a.y<H-pad)break}this._z=Math.min(z,(o&&o.maxZoom)||17);this._c=b.getCenter();sched();return this},
 invalidateSize(){sched();return this},whenReady(f){f&&f();return this},getBounds(){const W=this._el.clientWidth,H=this._el.clientHeight,c=proj(this._c.lat,this._c.lng,this._z);const a=unproj(c.x-W/2,c.y-H/2,this._z),d=unproj(c.x+W/2,c.y+H/2,this._z);return new Bounds([d.lat,a.lng],[a.lat,d.lng])},
 latLngToLayerPoint(p){p=LL(p);const W=this._el.clientWidth,H=this._el.clientHeight,c=proj(this._c.lat,this._c.lng,this._z),q=proj(p.lat,p.lng,this._z);return{x:q.x-c.x+W/2,y:q.y-c.y+H/2}},
 latLngToContainerPoint(p){return this.latLngToLayerPoint(p)},containerPointToLatLng(pt){const W=this._el.clientWidth,H=this._el.clientHeight,c=proj(this._c.lat,this._c.lng,this._z);return unproj(c.x+pt.x-W/2,c.y+pt.y-H/2,this._z)},
 distance(a,b){a=LL(a);b=LL(b);const x=(b.lng-a.lng)*Math.PI/180*Math.cos((a.lat+b.lat)/2*Math.PI/180),y=(b.lat-a.lat)*Math.PI/180;return Math.hypot(x,y)*R},
 getContainer(){return this._el},getPane(){return this._mk},createPane(){return this._mk},closePopup(){const d=document.getElementById("stubPopup");if(d)d.remove();return this},addControl(c){try{const el=c.onAdd&&c.onAdd(this);if(el){el.style.position="absolute";el.style.top="8px";el.style.right="8px";el.style.zIndex=900;this._el.appendChild(el)}}catch(e){}return this},removeControl(){return this},
 _draw(){const W=this._el.clientWidth,H=this._el.clientHeight;if(!W)return;const z=this._z,c=proj(this._c.lat,this._c.lng,z),P=p=>{const q=proj(p.lat,p.lng,z);return[q.x-c.x+W/2,q.y-c.y+H/2]};
  this._fundo(W,H,z,c);
  let s="",m="";const L=this._all([]);const mpp=156543.03*Math.cos(this._c.lat*Math.PI/180)/Math.pow(2,z);
  for(const l of L){const o=l.o||{};const st=`stroke="${o.color||"#3388ff"}" stroke-width="${o.weight??3}" stroke-opacity="${o.opacity??1}"${o.dashArray?` stroke-dasharray="${o.dashArray}"`:""} stroke-linecap="round" stroke-linejoin="round"`;
   if(l instanceof Poly){if(!l._ll.length)continue;const pts=l._ll.map(P).map(p=>p.join(",")).join(" ");
    s+=l._closed?`<polygon points="${pts}" ${o.stroke===false?'stroke="none"':st} fill="${o.fillColor||o.color||"#3388ff"}" fill-opacity="${o.fillOpacity??.2}"/>`:`<polyline points="${pts}" ${st} fill="none"/>`}
   else if(l instanceof Circ){const [x,y]=P(l._p),r=l._m?Math.max(2,o.radius/mpp):o.radius;s+=`<circle cx="${x}" cy="${y}" r="${r}" ${o.stroke===false?'stroke="none"':st} fill="${o.fillColor||o.color||"#3388ff"}" fill-opacity="${o.fill===false?0:(o.fillOpacity??.2)}"/>`;
    if(l._tip&&l._tipo&&l._tipo.permanent)m+=`<div style="position:absolute;left:${x+r+3}px;top:${y-9}px;font:600 11px sans-serif;background:#fff;border-radius:4px;padding:1px 5px;box-shadow:0 1px 3px rgba(0,0,0,.3);white-space:nowrap">${l._tip}</div>`}
   else if(l instanceof Mk){const [x,y]=P(l._p),ic=o.icon||{},sz=ic.iconSize||[14,14],an=ic.iconAnchor||[sz[0]/2,sz[1]/2];
    m+=`<div class="${ic.className||""}" style="position:absolute;left:${x-an[0]}px;top:${y-an[1]}px;width:${sz[0]}px;height:${sz[1]}px">${ic.html||'<div style="width:14px;height:14px;border-radius:50%;background:#2563eb;border:2px solid #fff"></div>'}</div>`}}
  this._svg.innerHTML=s;this._mk.innerHTML=m}});
function Icon(o){this.o=o;Object.assign(this,o)}
window.L={map:(e,o)=>new Map_(e,o),tileLayer:()=>{const l=new Layer();l._all=out=>out;return l},layerGroup:a=>{const g=new Group();(a||[]).forEach(x=>g.addLayer(x));return g},featureGroup:a=>{const g=new Group();(a||[]).forEach(x=>g.addLayer(x));return g},
 polyline:(ll,o)=>new Poly(ll,o,false),polygon:(ll,o)=>new Poly(ll,o,true),rectangle:(b,o)=>{b=b instanceof Bounds?b:new Bounds(b);return new Poly([[b.getSouth(),b.getWest()],[b.getNorth(),b.getWest()],[b.getNorth(),b.getEast()],[b.getSouth(),b.getEast()]],o,true)},
 circleMarker:(ll,o)=>new Circ(ll,o,false),circle:(ll,o)=>new Circ(ll,o,true),marker:(ll,o)=>new Mk(ll,o),divIcon:o=>new Icon(o),icon:o=>new Icon(o),
 latLng:(a,b)=>LL(a,b),latLngBounds:(a,b)=>new Bounds(a,b),canvas:()=>({}),svg:()=>({}),point:(x,y)=>({x,y}),
 DomEvent:{disableClickPropagation(){},disableScrollPropagation(){},stopPropagation(){},on(){},off(){}},DomUtil:{create:(t)=>document.createElement(t)},control:{zoom:()=>({addTo(){}}),scale:()=>({addTo(){}})},Util:{},
 geoJSON:(gj,o)=>{const g=new Group();for(const f of (gj.features||[])){const st=(o&&o.style)?o.style(f):{};const rs=f.geometry.type==="Polygon"?[f.geometry.coordinates[0]]:f.geometry.coordinates.map(p=>p[0]);rs.forEach(r=>{const p=new Poly(r.map(c=>[c[1],c[0]]),st,true);p.feature=f;g.addLayer(p)})}return g},
 popup:()=>{const p={_c:"",setLatLng(){return p},setContent(c){p._c=c;return p},openOn(m){let d=document.getElementById("stubPopup");if(!d){d=document.createElement("div");d.id="stubPopup";d.style.cssText="position:absolute;left:40%;top:30%;z-index:950;background:#fff;padding:8px;border-radius:8px;max-width:300px";(m._el||document.body).appendChild(d)}d.innerHTML=p._c;return p}};return p},
 Control:{extend:(p)=>{const C=function(){};C.prototype.addTo=function(m){return this};C.prototype.onAdd=p.onAdd;return C}}};
L.Control.extend=L.Control.extend;
window.addEventListener("resize",sched);
})();
