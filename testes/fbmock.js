/* Firebase compat simulado para testes: dados no localStorage (compartilhado entre abas), login por aba */
(function(){
const VAZIO='{"docs":{},"users":{}}';
const ler=()=>JSON.parse(localStorage.__fbmock||VAZIO);
const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
const ouvintes=new Set();
function avisa(){for(const f of [...ouvintes])try{f()}catch(e){console.error(e)}}
function grava(s){localStorage.__fbmock=JSON.stringify(s);setTimeout(avisa,0)}
window.addEventListener("storage",e=>{if(e.key==="__fbmock")avisa()});
const fv=(t,x)=>({__fv:t,...x});
function aplica(alvo,k,v){
 if(v&&v.__fv){if(v.__fv==="ts")alvo[k]=Date.now();else if(v.__fv==="inc")alvo[k]=(+alvo[k]||0)+v.n;else if(v.__fv==="del")delete alvo[k];
  else if(v.__fv==="union"){const a=Array.isArray(alvo[k])?alvo[k]:[];for(const x of v.v)if(!a.some(y=>JSON.stringify(y)===JSON.stringify(x)))a.push(clone(x));alvo[k]=a}
  else if(v.__fv==="remove")alvo[k]=(alvo[k]||[]).filter(y=>!v.v.some(x=>JSON.stringify(x)===JSON.stringify(y)));return}
 alvo[k]=clone(v)}
function mescla(alvo,obj){for(const[k,v]of Object.entries(obj)){if(v&&typeof v==="object"&&!Array.isArray(v)&&!v.__fv&&alvo[k]&&typeof alvo[k]==="object"&&!Array.isArray(alvo[k]))mescla(alvo[k],v);else aplica(alvo,k,v)}return alvo}
function limpa(obj){const o={};for(const[k,v]of Object.entries(obj)){if(v&&v.__fv){aplica(o,k,v)}else if(v&&typeof v==="object"&&!Array.isArray(v))o[k]=limpa(v);else if(v!==undefined)o[k]=clone(v)}return o}
function atualiza(alvo,obj){for(const[k,v]of Object.entries(obj)){if(k.includes(".")){const ps=k.split(".");let o=alvo;for(let i=0;i<ps.length-1;i++){if(!o[ps[i]]||typeof o[ps[i]]!=="object")o[ps[i]]={};o=o[ps[i]]}aplica(o,ps[ps.length-1],v)}else aplica(alvo,k,v)}return alvo}
const novoId=()=>Math.random().toString(36).slice(2,12)+Math.random().toString(36).slice(2,8);
class DocSnap{constructor(ref,d){this.ref=ref;this.id=ref.id;this.exists=d!==undefined;this._d=d}data(){return clone(this._d)}get(k){return(this._d||{})[k]}}
class DocumentReference{
 constructor(path){this.path=path;this.id=path.split("/").pop()}
 collection(n){return new CollectionReference(this.path+"/"+n)}
 get parent(){return new CollectionReference(this.path.split("/").slice(0,-1).join("/"))}
 _ler(){return ler().docs[this.path]}
 get(){return Promise.resolve(new DocSnap(this,this._ler()))}
 set(obj,op){const s=ler();s.docs[this.path]=op&&op.merge&&s.docs[this.path]?mescla(s.docs[this.path],obj):limpa(obj);grava(s);return Promise.resolve()}
 update(obj){const s=ler();if(!s.docs[this.path])return Promise.reject(Object.assign(new Error("No document to update"),{code:"not-found"}));atualiza(s.docs[this.path],obj);grava(s);return Promise.resolve()}
 delete(){const s=ler();delete s.docs[this.path];grava(s);return Promise.resolve()}
 onSnapshot(cb,err){let ult=null;const f=()=>{const d=this._ler(),j=JSON.stringify(d===undefined?"__x":d);if(j===ult)return;ult=j;cb(new DocSnap(this,d))};ouvintes.add(f);setTimeout(f,0);return()=>ouvintes.delete(f)}
}
function campo(d,f){return String(f).split(".").reduce((o,k)=>o==null?undefined:o[k],d)}
class Query{
 constructor(col,f,o,l){this.col=col;this.f=f||[];this.o=o||[];this.l=l}
 where(c,op,v){return new Query(this.col,this.f.concat([[c,op,v]]),this.o,this.l)}
 orderBy(c,dir){return new Query(this.col,this.f,this.o.concat([[c,dir||"asc"]]),this.l)}
 limit(n){return new Query(this.col,this.f,this.o,n)}
 _docs(){const s=ler(),pre=this.col+"/";let L=Object.entries(s.docs).filter(([p])=>p.startsWith(pre)&&!p.slice(pre.length).includes("/"));
  L=L.filter(([,d])=>this.f.every(([c,op,v])=>{const x=campo(d,c);switch(op){case"==":return x===v;case"!=":return x!==v;case"in":return v.includes(x);case"not-in":return!v.includes(x);case">=":return x>=v;case"<=":return x<=v;case">":return x>v;case"<":return x<v;case"array-contains":return Array.isArray(x)&&x.includes(v);case"array-contains-any":return Array.isArray(x)&&x.some(y=>v.includes(y));default:return true}}));
  for(const[c,dir]of this.o.slice().reverse())L.sort((a,b)=>{const x=campo(a[1],c),y=campo(b[1],c);return(x>y?1:x<y?-1:0)*(dir==="desc"?-1:1)});
  if(this.l)L=L.slice(0,this.l);return L.map(([p,d])=>new DocSnap(new DocumentReference(p),d))}
 _snap(){const docs=this._docs();return{docs,empty:!docs.length,size:docs.length,forEach:f=>docs.forEach(f),docChanges:()=>docs.map(d=>({type:"added",doc:d}))}}
 get(){return Promise.resolve(this._snap())}
 onSnapshot(cb,err){let ult=null;const f=()=>{const sn=this._snap(),j=JSON.stringify(sn.docs.map(d=>[d.id,d._d]));if(j===ult)return;ult=j;cb(sn)};ouvintes.add(f);setTimeout(f,0);return()=>ouvintes.delete(f)}
}
class CollectionReference extends Query{
 constructor(path){super(path);this.path=path;this.id=path.split("/").pop()}
 doc(id){return new DocumentReference(this.path+"/"+(id||novoId()))}
 add(obj){const r=this.doc();return r.set(obj).then(()=>r)}
}
const db={collection:n=>new CollectionReference(n),doc:p=>new DocumentReference(p),
 batch(){const ops=[];return{set:(r,o,op)=>ops.push(()=>r.set(o,op)),update:(r,o)=>ops.push(()=>r.update(o)),delete:r=>ops.push(()=>r.delete()),commit:async()=>{for(const f of ops)await f()}}},
 runTransaction:async fn=>fn({get:r=>r.get(),set:(r,o,op)=>r.set(o,op),update:(r,o)=>r.update(o),delete:r=>r.delete()}),
 enablePersistence:()=>Promise.resolve(),settings(){},waitForPendingWrites:()=>Promise.resolve(),clearPersistence:()=>Promise.resolve()};
const fsFn=function(){return db};
Object.assign(fsFn,{DocumentReference,CollectionReference,Query,FieldValue:{serverTimestamp:()=>fv("ts"),increment:n=>fv("inc",{n}),arrayUnion:(...v)=>fv("union",{v}),arrayRemove:(...v)=>fv("remove",{v}),delete:()=>fv("del")},Timestamp:{now:()=>({toMillis:()=>Date.now()}),fromMillis:ms=>ms}});
/* auth */
const aOuv=new Set();let atual=null;
function mkUser(u){return u?{uid:u.uid,email:u.email,getIdToken:()=>Promise.resolve("tok-"+u.uid),reload:()=>Promise.resolve()}:null}
try{const x=JSON.parse(sessionStorage.__fbuser||"null");atual=mkUser(x)}catch(_){}
function troca(u){atual=mkUser(u);sessionStorage.__fbuser=JSON.stringify(u);setTimeout(()=>aOuv.forEach(f=>f(atual)),0)}
const erro=c=>Promise.reject(Object.assign(new Error(c),{code:c}));
const auth={get currentUser(){return atual},
 onAuthStateChanged(f){aOuv.add(f);setTimeout(()=>f(atual),0);return()=>aOuv.delete(f)},
 async createUserWithEmailAndPassword(e,p){const s=ler();if(s.users[e])return erro("auth/email-already-in-use");if(String(p).length<6)return erro("auth/weak-password");const u={uid:"u"+novoId().slice(0,10),email:e};s.users[e]={...u,p};grava(s);troca(u);return{user:mkUser(u)}},
 async signInWithEmailAndPassword(e,p){const s=ler(),u=s.users[e];if(!u||u.p!==p)return erro("auth/invalid-credential");troca({uid:u.uid,email:e});return{user:mkUser(u)}},
 async signOut(){troca(null)},async sendPasswordResetEmail(){},setPersistence:()=>Promise.resolve()};
const authFn=()=>auth;authFn.Auth={Persistence:{LOCAL:"local",SESSION:"session"}};
window.firebase={apps:[],initializeApp(c){this.apps.push(c);return{}},firestore:fsFn,auth:authFn};
})();
