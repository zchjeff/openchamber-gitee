(()=>{var Xs=["browser.open","browser.snapshot","browser.click","browser.type","browser.select","browser.scroll","browser.back","browser.forward","browser.inspect","browser.capture","browser.resize","browser.close"];var no=new Set(Xs);var x="openchamber.sdk",P=1;var Dt=128,$t=65536;var Js=/^[a-z][a-z0-9-]{0,39}$/;var Lt=(e)=>Object(e)===e&&!Array.isArray(e),Ke=(e,t)=>Object.keys(e).every((s)=>t.includes(s)),Ut=(e)=>String(e)===e&&e.length>=1&&e.length<=60,Ht=(e)=>String(e)===e&&e.length>=1&&e.length<=80,Ft=(e)=>{if(!Array.isArray(e)||e.length>4)return!1;let t=new Set;for(let s of e){if(!Lt(s)||!Js.test(s.id)||!Ut(s.label))return!1;if(s.disabled!==void 0&&s.disabled!==!0&&s.disabled!==!1)return!1;if(t.has(s.id))return!1;if(t.add(s.id),s.kind==="button"){if(!Ke(s,["kind","id","label","disabled"]))return!1;continue}if(s.kind!=="select"||!Ke(s,["kind","id","label","value","options","disabled"]))return!1;if(!Ht(s.value)||!Array.isArray(s.options)||s.options.length<1||s.options.length>16)return!1;let n=new Set;for(let i of s.options){if(!Lt(i)||!Ke(i,["value","label"])||!Ht(i.value)||!Ut(i.label)||n.has(i.value))return!1;n.add(i.value)}if(!n.has(s.value))return!1}return!0};var Ks=/^[A-Za-z0-9_-]{1,80}$/;var zs=["left","right","top","bottom"];var jt=(e,t=0,s={remaining:16000})=>{if(--s.remaining<0||t>=32)return!1;if(e===null)return!0;let n=Array.isArray(e)?e:Object(e)===e?Object.values(e):[];for(let i of n)if(!jt(i,t+1,s))return!1;return!0},ze=(e)=>{if(e===null||e===!0||e===!1)return!0;if(Array.isArray(e))return Object.keys(e).every((t)=>/^(0|[1-9]\d*)$/.test(t)&&Number(t)<e.length)&&e.every(ze);if(Object(e)===e){let t=Object.getPrototypeOf(e);return(t===null||t===Object.prototype)&&Object.values(e).every(ze)}return String(e)===e||Number.isFinite(e)},Bt=(e)=>{try{if(String(e.id)!==e.id||!Ks.test(e.id)||!Number.isFinite(e.anchor.x)||Math.abs(e.anchor.x)>1e5||!Number.isFinite(e.anchor.y)||Math.abs(e.anchor.y)>1e5||!Number.isFinite(e.anchor.width)||!Number.isFinite(e.anchor.height)||e.anchor.width<=0||e.anchor.height<=0||e.anchor.width>1e5||e.anchor.height>1e5||!Number.isInteger(e.width)||e.width<160||e.width>640||!Number.isInteger(e.height)||e.height<48||e.height>480||e.side!==void 0&&!zs.includes(e.side)||e.focus!==void 0&&e.focus!==!0&&e.focus!==!1||!jt(e.data)||!ze(e.data))return!1;return JSON.stringify(e.data).length<=16000}catch{return!1}};var Ys=/^[0-9a-f]{7,64}$/i,Qs=(e)=>Ys.test(e),Vt=255,qt=(e,t,s)=>({openSurface:(n,i)=>e({channel:x,v:P,type:"open-surface",id:t(),payload:i===void 0?{surfaceId:n}:{surfaceId:n,options:i}}),openCommit:(n)=>Qs(n)?e({channel:x,v:P,type:"open-commit",id:t(),payload:{sha:n}}):s("Commit id must be 7 to 64 hex characters."),openWalkthrough:({base:n})=>{let i=n.trim();if(!i||i.length>Vt)return s(`Base must contain 1 to ${Vt} characters.`);return e({channel:x,v:P,type:"open-walkthrough",id:t(),payload:{base:i}})}});var Xt=2000;var Zs=["file","directory","other","missing"],Jt=(e)=>Boolean(e&&"sessionId"in e),Kt=(e)=>Boolean(e&&"sent"in e&&!("sessionId"in e));var Qe=500,Ze=32000,en=16000,tn=128,sn=200,et=2000,nn=16000,on=80,rn=200,an=16000;var ln=2000;var zt=20000,tt=1024,st=2000000;var nt=64000,ot=8000,Yt=4000;var Qt=960000;var cn=999,dn=1e4,Ue=500,un=["HOST_UNAVAILABLE","HOST_TIMEOUT","HOST_REJECTED","DISCONNECTED","DISABLED","BAD_PATH","NO_INTEGRATION","NO_SERVICE","SERVICE_FAILED","REQUEST_FAILED","RESPONSE_TOO_LARGE","NO_SESSION","SESSION_BUSY","NOT_GRANTED","NO_DIRECTORY","NOT_FOUND","FILE_TOO_LARGE","DENIED","NO_MODEL","MODEL_FAILED","UNSUPPORTED"],pn=["stopped","starting","ready","failed"],mn=new Set(un),gn=(e)=>mn.has(e),fn=(e)=>e&&gn(e)?e:"HOST_REJECTED",Re=(e)=>{if(e===void 0)return!1;if(e===null||e===!0||e===!1)return!0;if(String(e)===e)return!0;if(Number(e)===e)return Number.isFinite(e);if(Array.isArray(e))return e.every(Re);if(Object(e)===e)return Object.values(e).every(Re);return!1},yn=(e)=>Re(e)&&JSON.stringify(e).length<=an,Wt=(e)=>e?.trim().slice(0,rn)??"",Se=(e)=>{let t=e.id.trim().slice(0,tn),s=e.title.trim().slice(0,sn),n=e.url.trim().slice(0,et),i=e.text?.trim().slice(0,nn),l=e.author?.trim().slice(0,on),a=e.kind==="pull"?"pull":"issue",u={providerId:e.providerId.trim(),id:t,title:s||t,url:n,kind:a};if(i)u.text=i;if(l)u.author=l;if(a==="pull"){let d=Wt(e.branches?.head),m=Wt(e.branches?.base);if(d&&m)u.branches={head:d,base:m}}if(yn(e.data))u.data=e.data;return u},Zt=(e)=>{let t=Se(e);if(e.projectId)t.projectId=e.projectId;if(e.navigation)t.navigation=e.navigation;if(e.worktree)t.worktree=e.worktree;return t},es=(e)=>{let t={text:e.text.trim().slice(0,en)};if(e.send)t.send=!0;return t},ts=(e)=>{if(e===null||!Number.isFinite(e))return null;return Math.min(cn,Math.max(0,Math.round(e)))},ss=(e)=>{if(!Number.isFinite(e))return 0;return Math.min(dn,Math.max(0,Math.ceil(e)))};var _e=(e)=>e.length>0&&e.length<=tt&&!e.includes("\x00")&&!e.includes("\\");var rt=(e)=>{if(!e.startsWith("/")||e.includes("\x00")||e.includes("\\")||e.includes("://"))return!1;if(e.length>ln)return!1;return!e.split("/").some((s)=>s==="."||s==="..")},Sn=new Set(pn),ns=(e)=>Boolean(e&&"status"in e&&Sn.has(String(e.status))&&!("body"in e)),it=(e)=>Boolean(e&&"status"in e&&"body"in e&&Number.isInteger(e.status)),os=(e)=>Boolean(e&&"content"in e&&String(e.content)===e.content),rs=(e)=>Boolean(e&&"written"in e&&e.written===!0),is=(e)=>Boolean(e&&"entries"in e&&Array.isArray(e.entries)),hn=new Set(Zs),as=(e)=>Boolean(e&&"kind"in e&&"size"in e&&hn.has(String(e.kind))&&Number.isFinite(e.size)),ls=(e)=>Boolean(e&&"text"in e&&String(e.text)===e.text&&!("status"in e)),vn=new Set(["workspace","shells","ready","directory","session","connection","settings","session-lifecycle","item","resolve","action","service-event","status-control-event","popover-closed","file-open","file-snapshot","file-saved","generate-late","microphone-audio","microphone-ended"]),bn=(e)=>Object(e)===e?e:null,Ye=(e)=>String(e)===e&&e.length>0,En=(e)=>{if(!Ye(e.id))return null;if(e.ok===!0){let t={channel:x,v:P,type:"result",id:e.id,ok:!0};if(Object(e.payload)===e.payload)t.payload=e.payload;return t}if(e.ok===!1&&Ye(e.error))return{channel:x,v:P,type:"result",id:e.id,ok:!1,error:e.error,code:fn(Ye(e.code)?e.code:void 0)};return null},cs=(e)=>{let t=bn(e);if(!t||t.channel!==x||t.v!==P)return null;if(t.type==="result")return En(t);if(!vn.has(String(t.type))||Object(t.payload)!==t.payload)return null;return t};var ds=(e,t,s,n)=>{let i={channel:x,v:P},l=(u)=>u!==void 0&&(!u.trim()||u.length>1024),a=()=>s("UNSUPPORTED","This OpenChamber cannot target a session or remove a link.");return{sessionLink:(u)=>{if(l(u.sessionId))return s("HOST_REJECTED","Identity must contain 1 to 1024 characters.");if(u.sessionId!==void 0&&!n())return a();return e({...i,type:"session-link",id:t(),payload:{...Se(u),sessionId:u.sessionId}})},sessionUnlink:({url:u,sessionId:d})=>{if(l(d))return s("HOST_REJECTED","Identity must contain 1 to 1024 characters.");if(!n())return a();let m=u.trim().slice(0,et);if(!m)return s("BAD_PATH","A link URL is required.");return e({...i,type:"session-unlink",id:t(),payload:{url:m,sessionId:d}})}}};var at=20000000,lt=256;var us=(e)=>("bytes"in e)?e.bytes.byteLength:e.content.length,ps=(e,t)=>{if(e.path!==t.path||e.readOnly!==t.readOnly)return!1;if(e.encoding==="text"||t.encoding==="text")return e.encoding==="text"&&t.encoding==="text"&&e.content===t.content;if(e.bytes.byteLength!==t.bytes.byteLength)return!1;for(let s=0;s<e.bytes.byteLength;s+=1)if(e.bytes[s]!==t.bytes[s])return!1;return!0};var ms=(e)=>{if(!e||Object(e)!==e)return!1;let t=e;if(t.kind==="image"){let s=String(t.mime),n=String(t.dataUrl),i=t.background===null?null:String(t.background);return s===t.mime&&s.length>0&&n===t.dataUrl&&n.startsWith("data:")&&(i===null||i===t.background)}if(t.kind==="symbol"){let s=String(t.symbol),n=t.color===null?null:String(t.color);return s===t.symbol&&s.length>0&&(n===null||n===t.color)}return!1};var gs=(e,t,s,n)=>{let i={channel:x,v:P},l=async(a)=>{if(a.kind!=="projects")s(a.projectId);let u=await e({...i,type:"workspace-read",id:t(),payload:a});if(!u||!("kind"in u)||!("state"in u)||u.kind!==a.kind)return n("Host did not return workspace data.");return u};return{listProjects:async()=>{let a=await l({kind:"projects"});if(a.kind!=="projects")return n("Expected projects.");return a},getProjectIcon:async(a)=>{s(a);let u=await e({...i,type:"project-icon",id:t(),payload:{projectId:a}});if(!ms(u))return n("Host did not return a project icon.");return u},listWorktrees:async(a)=>{let u=await l({kind:"worktrees",projectId:a});if(u.kind!=="worktrees")return n("Expected worktrees.");return u},listSessions:async(a)=>{let u=await l({kind:"sessions",projectId:a});if(u.kind!=="sessions")return n("Expected sessions.");return u}}};var fs=8000,ys=192000,Ss=120000;var hs=(e)=>{let t=[],s=0,n=0;return{push:(i)=>{t.push(i),n+=i.length;while(n-s>e&&t.length>1){let l=t.shift();n-=l?.length??0,s=0}},pull:(i)=>{let l=0;while(l<i.length&&t.length>0){let a=t[0],u=Math.min(i.length-l,a.length-s);if(i.set(a.subarray(s,s+u),l),l+=u,s+=u,s>=a.length)t.shift(),n-=a.length,s=0}i.fill(0,l)},clear:()=>{t.length=0,s=0,n=0},get size(){return n-s}}};var ct=128;var dt=65536;var vs=(e)=>("key"in e)&&("metaKey"in e)&&("ctrlKey"in e),Rn=(e)=>(e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==="s";class _ extends Error{code;constructor(e,t){super(t);this.name="HostRequestError",this.code=e}}var bs=()=>Promise.reject(new _("BAD_PATH",'Request path must start with "/" and stay on the declared origin.')),He=()=>Promise.reject(new _("BAD_PATH",`File path must be 1 to ${tt} characters without NUL or backslash.`)),Fe=(e)=>{if(e===void 0)return;if(Object(e)!==e||Array.isArray(e)||e.scope!==void 0&&e.scope!=="instance"&&e.scope!=="device")throw new _("HOST_REJECTED",'Storage scope must be "instance" or "device".');return e.scope==="device"?"device":void 0},k=(e)=>(e.value+=1,`oc-${e.value}`),Es=(e={})=>{let t=e.target??("window"in globalThis?window:null);if(!t)throw new _("HOST_UNAVAILABLE","No window. connectHost runs in a browser frame.");let s=e.acceptSource??((r)=>r===t.parent),n=e.requestTimeoutMs??zt,i=new Set,l=new Set,a=new Set,u=new Set,d=new Set,m=new Set,p=new Set,f=new Set,v=new Set,E=new Set,w=new Set,S=new Set,G=[],V=null,F=null,y=new Set,H=new Set,L=null,q=null,pe=!1,ae=new Map,j=new Map,fe=new Map,se=!1,T={value:0},R=null,ce=null,be=!1,Ee=!1,Tt=null,K=null,kt=(r)=>{if(!r)return null;return{sessionId:r.id,phase:r.busy?"started":"completed"}},W=(r)=>{t.parent.postMessage(r,"*")},Ot=()=>{if(se||t.parent===t||S.size===0||R?.features?.lateGenerateResults!==!0)return;W({channel:x,v:P,type:"generate-late-listen"})},M=(r,c)=>{for(let b of r)try{b(c)}catch(h){console.error(h)}},xt=(r)=>{if(!(r instanceof MessageEvent))return;if(!s(r.source))return;let c=cs(r.data);if(!c)return;if(c.type==="workspace"){let h=j.get(c.payload.subscriptionId);if(h)M([h],c.payload.snapshot);return}if(c.type==="shells"){let h=fe.get(c.payload.subscriptionId);if(h)M([h],c.payload.snapshot);return}if(c.type==="microphone-audio"){K?.queue.push(c.payload.samples);return}if(c.type==="microphone-ended"){let h=K;if(!h)return;K=null,h.release(),M(h.endedListeners,c.payload.reason);return}if(c.type==="ready"){if(R=c.payload,ce=kt(c.payload.session),M(i,c.payload),M(l,c.payload.directory),M(a,c.payload.session),ce)M(u,ce);if(M(d,c.payload.connection),M(m,c.payload.settings),M(p,c.payload.item),c.payload.block)M(f,c.payload.block);Ot();return}if(c.type==="service-event"){M(v,c.payload);return}if(c.type==="generate-late"){if(S.size===0)G.push(c.payload);else M(S,c.payload);return}if(c.type==="directory"){if(R)R={...R,directory:c.payload.directory};M(l,c.payload.directory);return}if(c.type==="session"){if(R)R={...R,session:c.payload.session};if(!c.payload.session)ce=null;else if(ce?.sessionId!==c.payload.session.id)ce=kt(c.payload.session);M(a,c.payload.session);return}if(c.type==="session-lifecycle"){ce=c.payload,M(u,c.payload);return}if(c.type==="connection"){if(R)R={...R,connection:c.payload.connection};M(d,c.payload.connection);return}if(c.type==="settings"){if(R)R={...R,settings:c.payload.settings};M(m,c.payload.settings);return}if(c.type==="item"){if(R)R={...R,item:c.payload.item};M(p,c.payload.item);let h=r.ports[0];h?.postMessage(null),h?.close();return}if(c.type==="status-control-event"){M(E,c.payload);return}if(c.type==="popover-closed"){M(w,c.payload);return}if(c.type==="action"){let h=(I)=>{if(!se)W({channel:x,v:P,type:"action-result",id:c.id,payload:I})},A=F;if(!A){h({ok:!1,error:"This extension does not handle background actions."});return}Promise.resolve().then(()=>A(c.payload)).then(()=>h({ok:!0}),(I)=>{let N=(I instanceof Error?I.message:String(I)).trim();h({ok:!1,error:(N||"Action failed.").slice(0,Ue)})});return}if(c.type==="file-open"){let h=c.payload;if(q&&ps(q,h))return;q=h,M(y,c.payload);return}if(c.type==="file-saved"){M(H,c.payload.version);return}if(c.type==="file-snapshot"){let h=(N)=>{if(!se)W({channel:x,v:P,type:"file-snapshot-result",id:c.id,payload:N})},A=(N)=>h({error:(N.trim()||"Could not read the edited file.").slice(0,Ue)}),I=L;if(!I){A("This extension does not edit files.");return}Promise.resolve().then(()=>I(c.payload.purpose)).then((N)=>{if(us(N)>at){A(`The file is over ${at} ${"bytes"in N?"bytes":"characters"}.`);return}if(N.version.length>lt){A(`The snapshot version is over ${lt} characters.`);return}h({snapshot:"bytes"in N?{bytes:N.bytes,version:N.version}:{content:N.content,version:N.version}})},(N)=>A(N instanceof Error?N.message:String(N)));return}if(c.type==="resolve"){let h=(I)=>{W({channel:x,v:P,type:"resolve-result",id:c.id,payload:I})},A=V;if(!A){h({error:"This extension does not resolve commands."});return}Promise.resolve().then(()=>A(c.payload)).then((I)=>h({item:I?Se(I):null}),(I)=>{let N=(I instanceof Error?I.message:String(I)).trim();h({error:(N||"Command failed.").slice(0,Ue)})});return}let b=ae.get(c.id);if(!b)return;if(clearTimeout(b.timer),ae.delete(c.id),c.ok){b.resolve(c.payload);return}b.reject(new _(c.code,c.error))};t.addEventListener("message",xt),W({channel:x,v:P,type:"hello"});let B=(r,c=n)=>{if(se||t.parent===t)return Promise.reject(new _("HOST_UNAVAILABLE","No host frame. This page is not in an iframe."));return new Promise((b,h)=>{let A=setTimeout(()=>{ae.delete(r.id),h(new _("HOST_TIMEOUT","Host did not answer in time."))},c);ae.set(r.id,{resolve:b,reject:h,timer:A}),W(r)})},U=(r)=>B(r).then(()=>{return}),D={channel:x,v:P},We=(r)=>{if(!se&&t.parent!==t)W(r)},Pt=()=>We({...D,type:"file-save"}),Xe=()=>{if(!se&&t.parent!==t)W({...D,type:"microphone-close",id:k(T)})},qs=async()=>{if(K)throw new _("HOST_REJECTED","The microphone is already open in this frame.");if(R?.features?.microphone!==!0)throw new _("UNSUPPORTED","This OpenChamber cannot share the microphone with extensions.");let r=globalThis.AudioContext;if(typeof r!=="function")throw new _("UNSUPPORTED","This frame has no Web Audio.");let c=new r;if(c.sampleRate<fs||c.sampleRate>ys)throw c.close().catch(()=>{return}),new _("UNSUPPORTED",`Audio at ${c.sampleRate} Hz is not supported.`);let b=c.state==="suspended"?c.resume().catch(()=>{return}):void 0,h=hs(Math.round(c.sampleRate/4)),A=c.createScriptProcessor(1024,1,1);A.onaudioprocess=(ee)=>h.pull(ee.outputBuffer.getChannelData(0));let I=c.createMediaStreamDestination();A.connect(I);let N=new Set,ye={queue:h,endedListeners:N,release:()=>{A.onaudioprocess=null,A.disconnect(),h.clear();for(let ee of I.stream.getTracks())ee.stop();c.close().catch(()=>{return})}};K=ye;try{let ee=await B({...D,type:"microphone-open",id:k(T),payload:{sampleRate:c.sampleRate}},Ss);if(!ee||!("opened"in ee)||ee.opened!==!0)throw new _("HOST_REJECTED","Host did not open the microphone.");if(await b,K!==ye)throw new _("DISCONNECTED","The microphone closed while it was opening.")}catch(ee){if(K===ye)K=null;throw ye.release(),Xe(),ee}return{stream:I.stream,close:()=>{if(K!==ye)return;K=null,ye.release(),Xe()},onEnded:(ee)=>(N.add(ee),()=>{N.delete(ee)})}},wt=(r)=>{if(!vs(r)||!Rn(r))return;r.preventDefault(),Pt()},Ct=(r)=>{if(!vs(r)||r.key!=="Escape"||R?.surface!=="popover"||!R.popover)return;r.preventDefault(),Mt(R.popover.id,"escape").catch(()=>{return})},De=()=>{let r=R?.surface==="popover"?R.popover:void 0;if(!r)return;let c=be||Ee;if(Tt===c)return;Tt=c,Nt(r.id,c).catch(()=>{return})},$e=()=>{if(R?.surface!=="popover"||be)return;be=!0,De()},At=(r)=>{if(R?.surface!=="popover"||r.relatedTarget!==null||!be)return;be=!1,De()},It=()=>{if(R?.surface!=="popover"||Ee)return;Ee=!0,De()},Gt=()=>{if(R?.surface!=="popover"||!Ee)return;Ee=!1,De()},ne=(r,c=1024)=>{if(!r.trim()||r.length>c)throw new _("HOST_REJECTED",`Identity must contain 1 to ${c} characters.`)},Je=async(r,c)=>{if(r.kind!=="projects")ne(r.projectId);let b=k(T);j.set(b,c);try{await U({...D,type:"workspace-subscribe",id:k(T),payload:{subscriptionId:b,query:r}})}catch(h){if(j.delete(b),!se)W({...D,type:"workspace-unsubscribe",id:k(T),payload:{subscriptionId:b}});throw h}return()=>{if(!j.delete(b)||se)return;W({...D,type:"workspace-unsubscribe",id:k(T),payload:{subscriptionId:b}})}},Ws=async(r,c)=>{if(r.kind==="session")ne(r.sessionId);if(r.kind==="project")ne(r.projectId);let b=k(T);fe.set(b,c);try{await U({...D,type:"shells-subscribe",id:k(T),payload:{subscriptionId:b,scope:r}})}catch(h){if(fe.delete(b),!se)W({...D,type:"shells-unsubscribe",id:k(T),payload:{subscriptionId:b}});throw h}return()=>{if(!fe.delete(b)||se)return;W({...D,type:"shells-unsubscribe",id:k(T),payload:{subscriptionId:b}})}},Le=async(r)=>{if("key"in r&&(r.key.length===0||r.key.length>Dt))throw new _("HOST_REJECTED","Storage key must contain 1 to 128 characters.");if(r.op==="set"&&!Re(r.value))throw new _("HOST_REJECTED","Storage values must be JSON.");if(r.op==="set"&&new TextEncoder().encode(JSON.stringify(r.value)).length>$t)throw new _("HOST_REJECTED","Storage value exceeds 64 KiB.");if(r.scope==="device"&&R?.features?.deviceStorage!==!0)throw new _("UNSUPPORTED","This host does not support device storage.");let c=await B({...D,type:"storage",id:k(T),payload:r});if(!c||!("storage"in c)||c.op!==r.op)throw new _("HOST_REJECTED","Host did not return storage data.");return c},Mt=(r,c)=>R?.features?.popovers!==!0&&!(R?.surface==="popover"&&R.popover?.id===r)?Promise.reject(new _("UNSUPPORTED","This host does not support popovers.")):U({...D,type:"popover-close",id:k(T),payload:c?{id:r,reason:c}:{id:r}}),Nt=(r,c)=>R?.features?.popovers!==!0&&!(R?.surface==="popover"&&R.popover?.id===r)?Promise.reject(new _("UNSUPPORTED","This host does not support popovers.")):U({...D,type:"popover-anchor",id:k(T),payload:{id:r,active:c}});return t.addEventListener("keydown",Ct,!0),t.addEventListener("pointerover",$e),t.addEventListener("pointermove",$e),t.addEventListener("pointerout",At),t.addEventListener("focus",It),t.addEventListener("blur",Gt),{onAction:(r)=>(F=r,()=>{if(F===r)F=null}),...gs(B,()=>k(T),ne,(r)=>Promise.reject(new _("HOST_REJECTED",r))),onProjects:(r)=>Je({kind:"projects"},(c)=>{if(c.kind==="projects")r(c)}),onWorktrees:(r,c)=>Je({kind:"worktrees",projectId:r},(b)=>{if(b.kind==="worktrees")c(b)}),onSessions:(r,c)=>Je({kind:"sessions",projectId:r},(b)=>{if(b.kind==="sessions")c(b)}),onRunningShells:(r,c)=>Ws(r,c),readShellOutput:async(r,c)=>{ne(r,ct);let b=c?.cursor;if(b!==void 0&&(!Number.isInteger(b)||b<0))throw new _("HOST_REJECTED","Shell output cursor must be a non-negative integer.");let h=c?.tailBytes;if(h!==void 0&&(!Number.isInteger(h)||h<1||h>dt))throw new _("HOST_REJECTED",`Shell output tailBytes must be an integer between 1 and ${dt}.`);let I=await B({...D,type:"shell-output",id:k(T),payload:{shellId:r,cursor:b,tailBytes:h}});if(!I||typeof I.output!=="string"||!Number.isFinite(I.cursor))throw new _("HOST_REJECTED","Host did not return shell output.");return I},stopShell:async(r)=>{if(ne(r,ct),(await B({...D,type:"shell-stop",id:k(T),payload:{shellId:r}}))?.stopped!==!0)throw new _("HOST_REJECTED","Host did not stop the shell.");return{stopped:!0}},openSession:async(r,c)=>{ne(r),await U({...D,type:"open-session",id:k(T),payload:{sessionId:r,messageId:c?.messageId}})},storage:{get:async(r,c)=>{let b=Fe(c),h={op:"get",key:r};if(b)h.scope=b;let A=await Le(h);return A.op==="get"&&A.found?A.value:void 0},set:async(r,c,b)=>{let h=Fe(b),A={op:"set",key:r,value:c};if(h)A.scope=h;await Le(A)},delete:async(r,c)=>{let b=Fe(c),h={op:"delete",key:r};if(b)h.scope=b;await Le(h)},keys:async(r)=>{let c=Fe(r),b={op:"keys"};if(c)b.scope=c;let h=await Le(b);if(h.op!=="keys")throw new _("HOST_REJECTED","Expected storage keys.");return h.keys}},onReady:(r)=>{if(i.add(r),R)r(R);return()=>{i.delete(r)}},onDirectory:(r)=>{if(l.add(r),R)r(R.directory);return()=>{l.delete(r)}},onSession:(r)=>{if(a.add(r),R)r(R.session);return()=>{a.delete(r)}},onSessionLifecycle:(r)=>{if(u.add(r),ce)r(ce);return()=>{u.delete(r)}},onConnection:(r)=>{if(d.add(r),R)r(R.connection);return()=>{d.delete(r)}},onSettings:(r)=>{if(m.add(r),R)r(R.settings);return()=>{m.delete(r)}},onItem:(r)=>{if(p.add(r),R)r(R.item);return()=>{p.delete(r)}},onBlock:(r)=>{if(f.add(r),R?.block)r(R.block);return()=>{f.delete(r)}},onServiceEvent:(r)=>(v.add(r),()=>{v.delete(r)}),onStatusControl:(r)=>(E.add(r),()=>{E.delete(r)}),onPopoverClosed:(r)=>(w.add(r),()=>{w.delete(r)}),setStatusControls:(r)=>{if(R?.features?.statusControls!==!0)return Promise.reject(new _("UNSUPPORTED","This host does not support status controls."));if(!Ft(r))return Promise.reject(new _("HOST_REJECTED","Status controls must have unique bounded ids and valid selected options."));return U({...D,type:"status-controls",id:k(T),payload:{controls:r}})},openPopover:(r)=>{if(R?.features?.popovers!==!0)return Promise.reject(new _("UNSUPPORTED","This host does not support popovers."));if(!Bt(r))return Promise.reject(new _("HOST_REJECTED","Popover requests need bounded geometry and JSON data."));return U({...D,type:"popover-open",id:k(T),payload:r})},closePopover:Mt,setPopoverAnchorActive:Nt,onResolve:(r)=>(V=r,()=>{if(V===r)V=null}),toast:(r)=>{let c=r.message.trim();if(!c||c.length>Qe)return Promise.reject(new _("HOST_REJECTED",`Toast message must contain 1 to ${Qe} characters.`));if(r.copy&&r.copy!==!0&&(!r.copy.text.length||r.copy.text.length>Ze))return Promise.reject(new _("HOST_REJECTED",`Toast copy text must contain 1 to ${Ze} characters.`));return U({channel:x,v:P,type:"toast",id:k(T),payload:{...r,message:c}})},openUrl:(r)=>U({channel:x,v:P,type:"open-url",id:k(T),payload:{url:r}}),...qt(U,()=>k(T),(r)=>Promise.reject(new _("HOST_REJECTED",r))),answerBlock:(r)=>U({channel:x,v:P,type:"block-answer",id:k(T),payload:{text:r.trim().slice(0,Xt)}}),writeClipboard:(r)=>U({channel:x,v:P,type:"clipboard-write",id:k(T),payload:{text:r}}),compose:(r)=>U({channel:x,v:P,type:"compose",id:k(T),payload:r}),attach:(r)=>U({channel:x,v:P,type:"attach",id:k(T),payload:Se(r)}),startSession:async(r)=>{if(r.projectId!==void 0)ne(r.projectId);let c=r.worktree;if(c&&c!==!0)if(c.kind==="existing")ne(c.directory);else{if(c.name!==void 0)ne(c.name,200);if(c.baseBranch!==void 0)ne(c.baseBranch,200)}let b=await B({channel:x,v:P,type:"start-session",id:k(T),payload:Zt(r)},e.requestTimeoutMs??180000);if(!Jt(b))throw new _("HOST_REJECTED","Host did not return a session.");return b},prompt:(r)=>B({channel:x,v:P,type:"prompt",id:k(T),payload:es(r)}).then((c)=>{if(!Kt(c))throw new _("HOST_REJECTED","Host did not return a prompt result.");return c}),...ds(U,()=>k(T),(r,c)=>Promise.reject(new _(r,c)),()=>R?.features?.sessionLinks===!0),close:()=>U({channel:x,v:P,type:"close",id:k(T)}),oauthStart:()=>U({channel:x,v:P,type:"oauth-start",id:k(T)}),oauthDisconnect:()=>U({channel:x,v:P,type:"oauth-disconnect",id:k(T)}),request:(r)=>(rt(r.path)?B({channel:x,v:P,type:"request",id:k(T),payload:r}):bs()).then((c)=>{if(!it(c))throw new _("HOST_REJECTED","Host request result was empty.");return c}),serviceRequest:(r)=>(rt(r.path)?B({channel:x,v:P,type:"service-request",id:k(T),payload:r}):bs()).then((c)=>{if(!it(c))throw new _("HOST_REJECTED","Host service request result was empty.");return c}),serviceStatus:()=>B({channel:x,v:P,type:"service-status",id:k(T)}).then((r)=>{if(!ns(r))throw new _("HOST_REJECTED","Host did not return service status.");return r}),readFile:(r)=>(_e(r)?B({channel:x,v:P,type:"file-read",id:k(T),payload:{path:r}}):He()).then((c)=>{if(!os(c))throw new _("HOST_REJECTED","Host did not return file content.");return c}),writeFile:(r,c)=>{if(!_e(r))return He();if(c.length>st)return Promise.reject(new _("FILE_TOO_LARGE",`Content is over ${st} characters.`));return B({channel:x,v:P,type:"file-write",id:k(T),payload:{path:r,content:c}}).then((b)=>{if(!rs(b))throw new _("HOST_REJECTED","Host did not confirm the write.");return b})},listDir:(r)=>(_e(r)?B({channel:x,v:P,type:"file-list",id:k(T),payload:{path:r}}):He()).then((c)=>{if(!is(c))throw new _("HOST_REJECTED","Host did not return directory entries.");return c}),stat:(r)=>(_e(r)?B({channel:x,v:P,type:"file-stat",id:k(T),payload:{path:r}}):He()).then((c)=>{if(!as(c))throw new _("HOST_REJECTED","Host did not return file status.");return c}),generate:(r)=>{let c=r.prompt.trim(),b=r.system?.trim();if(c.length===0||c.length>nt)return Promise.reject(new _("HOST_REJECTED",`Prompt must be 1 to ${nt} characters.`));if(b!==void 0&&(b.length===0||b.length>ot))return Promise.reject(new _("HOST_REJECTED",`System prompt must be 1 to ${ot} characters.`));let h=r.maxOutputTokens===void 0?void 0:Math.min(Yt,Math.max(1,Math.floor(r.maxOutputTokens)));if(h!==void 0&&!Number.isFinite(h))return Promise.reject(new _("HOST_REJECTED","maxOutputTokens must be a number."));let A={prompt:c};if(b!==void 0)A.system=b;if(h!==void 0)A.maxOutputTokens=h;return B({channel:x,v:P,type:"generate",id:k(T),payload:A},e.requestTimeoutMs??Qt).then((I)=>{if(!ls(I))throw new _("HOST_REJECTED","Host did not return generated text.");return I})},onLateGenerateResult:(r)=>{S.add(r);for(let c of G.splice(0))M([r],c);return Ot(),()=>{S.delete(r)}},openMicrophone:qs,setBadge:(r)=>U({channel:x,v:P,type:"badge",id:k(T),payload:{count:ts(r)}}),setHeight:(r)=>U({channel:x,v:P,type:"resize",id:k(T),payload:{height:ss(r)}}),onFileOpen:(r)=>{if(y.add(r),!pe)pe=!0,t.addEventListener("keydown",wt,!0);if(q)r(q);return()=>{y.delete(r)}},onFileSnapshot:(r)=>(L=r,()=>{if(L===r)L=null}),onFileSaved:(r)=>(H.add(r),()=>{H.delete(r)}),reportFileChange:(r)=>We({...D,type:"file-change",payload:{dirty:r.dirty,edited:r.edited}}),requestFileSave:Pt,reportFileUnsupported:()=>We({...D,type:"file-unsupported"}),dispose:()=>{for(let r of j.keys())W({...D,type:"workspace-unsubscribe",id:k(T),payload:{subscriptionId:r}});j.clear();for(let r of fe.keys())W({...D,type:"shells-unsubscribe",id:k(T),payload:{subscriptionId:r}});if(fe.clear(),K)Xe(),K.release(),K=null;if(se=!0,V=null,F=null,L=null,y.clear(),H.clear(),pe)t.removeEventListener("keydown",wt,!0);t.removeEventListener("message",xt),t.removeEventListener("keydown",Ct,!0),t.removeEventListener("pointerover",$e),t.removeEventListener("pointermove",$e),t.removeEventListener("pointerout",At),t.removeEventListener("focus",It),t.removeEventListener("blur",Gt);for(let r of ae.values())clearTimeout(r.timer),r.reject(new _("HOST_UNAVAILABLE","Host client was disposed."));ae.clear(),i.clear(),l.clear(),a.clear(),u.clear(),d.clear(),m.clear(),p.clear(),f.clear(),v.clear(),E.clear(),w.clear(),S.clear(),G.length=0}}};var _n=[["--oc-bg","background"],["--oc-elevated","elevated"],["--oc-fg","foreground"],["--oc-muted","muted"],["--oc-subtle","subtle"],["--oc-border","border"],["--oc-hover","hover"],["--oc-selection","selection"],["--oc-focus","focus"],["--oc-primary","primary"],["--oc-muted-surface","mutedSurface"],["--oc-elevated-fg","elevatedForeground"],["--oc-active","active"],["--oc-selection-fg","selectionForeground"],["--oc-primary-fg","primaryForeground"],["--oc-primary-text","primaryText"],["--oc-success-text","successText"],["--oc-warning-text","warningText"],["--oc-error-text","errorText"],["--oc-info-text","infoText"],["--oc-success","success"],["--oc-warning","warning"],["--oc-error","error"],["--oc-info","info"],["--oc-font","font"],["--oc-mono","mono"],["--oc-radius","radius"],["--surface-background","background"],["--surface-elevated","elevated"],["--surface-foreground","foreground"],["--surface-muted-foreground","muted"],["--surface-subtle","subtle"],["--interactive-border","border"],["--interactive-hover","hover"],["--interactive-selection","selection"],["--interactive-focus-ring","focus"],["--primary","primary"],["--surface-muted","mutedSurface"],["--surface-elevated-foreground","elevatedForeground"],["--interactive-active","active"],["--interactive-selection-foreground","selectionForeground"],["--primary-foreground","primaryForeground"],["--primary-text","primaryText"],["--success-text","successText"],["--warning-text","warningText"],["--error-text","errorText"],["--info-text","infoText"],["--status-success","success"],["--status-warning","warning"],["--status-error","error"],["--status-info","info"],["--font-sans","font"],["--font-mono","mono"],["--radius","radius"]],Tn=[["--oc-syntax-keyword","--syntax-keyword","syntaxKeyword"],["--oc-syntax-string","--syntax-string","syntaxString"],["--oc-syntax-number","--syntax-number","syntaxNumber"],["--oc-syntax-function","--syntax-function","syntaxFunction"],["--oc-syntax-type","--syntax-type","syntaxType"],["--oc-syntax-comment","--syntax-comment","syntaxComment"],["--oc-syntax-variable","--syntax-variable","syntaxVariable"],["--oc-syntax-operator","--syntax-operator","syntaxOperator"]],Rs=(e,t)=>{t.style.colorScheme=e.mode;for(let[s,n]of _n)t.style.setProperty(s,e.tokens[n]);for(let[s,n,i]of Tn){let l=e.tokens[i]??"";t.style.setProperty(s,l),t.style.setProperty(n,l)}t.style.setProperty("font-family",e.tokens.font),t.style.setProperty("font-size",e.tokens.fontSize??"0.875rem"),t.style.setProperty("line-height","1.45"),t.style.setProperty("color",e.tokens.foreground)},ut=(e,t)=>{if(Rs(e.theme,t),t.dataset)t.dataset.ocSurface=e.surface,t.dataset.ocTheme=e.theme.mode};var oe=4,_s=`# .ocgi/team.yaml — 主理人团队名册（ocgi team 约定层）
#
# 约定层：本文件 + .ocgi/templates/（角色模板）+ .ocgi/rules/（Bot 专属规则）+ .ocgi/deploy.yaml
# 运行层：.opencode/agents/team/<id>.md（Bot Studio 面板从模板生成/编辑写入；OpenCode 热加载）
# 入口：主理人 team/orchestrator（primary agent），按本文件做 roster 校验、分派与缺员降级
# 每个 agent 文件尾部带 bot-meta HTML 注释（role/skills/mcps/rules/fallback），供面板解析
# roles[].model / orchestrator.model 可选（providerID/modelID，如 magpie/auto/glm-5.3）；键缺席 = 继承全局默认模型
# 本文件由 Bot Studio 面板按固定结构重写；也可手改（保持以下键名与层级即可）
version: 4
project:
  name: openchamber-gitee
  default_branch: main
  templates_dir: .ocgi/templates
  deploy: .ocgi/deploy.yaml
conventions:
  branch: <type>/<编号>-<slug>，如 feat/I8UJ1K-export-csv、fix/I8UJ1K-null-owner；同一交付只用一个分支
  commit: "<type>(<scope>): <摘要> (<编号>)"
  worktree: 实现阶段用 New Worktree 从工作项发起；不在默认分支直接改动
  comment: 结论与证据贴回 Gitee 工作项评论；不贴大段日志
  output_language: zh-CN
orchestrator:
  agent: team/orchestrator
  title: 主理人
  template: .ocgi/templates/orchestrator.md
  model: magpie/auto/glm-5.3
  duty: 单一会话入口：先做需求校验与 roster 校验，再按 flows 把工作分派给子 bot → 收齐各子 bot 产出 → 汇总回写 Gitee 工作项评论 → 在会话里汇报结果。
  duties:
    - 需求校验与 roster 校验：判断在岗 / 缺员并按 fallback_policy 降级
    - 按 flows 分派子 bot（subagent 调用 team/<id>），前一步产出先审后传
    - 原型门禁：含 UI 任务暂停流水线，在会话里发确认卡并等待用户明确答复
    - 收齐产出 → 汇总回写 Gitee 工作项评论 → 在会话里汇报结果
  boundaries:
    - 不直接实现代码（实现分派给子 bot）
    - 未确认原型不得分派 backend / frontend
    - 子 bot 不直接与用户对话，确认动作归主理人
  rules: [zh-output, evidence-first, evidence-comment, no-secrets, branch-only, prototype-gate, deploy-gate, dod-selfcheck]
  fallback: build
roles:
  - id: planner
    title: 规划师（需求分析 + 任务拆分）
    mode: subagent
    model: magpie/auto/glm-5.3
    duty: 承办「需求」：对照代码评估 → 任务拆分（单个 ≤3 人日，标注依赖）→ 排期建议；只做分析不改码
    duties:
      - 对照代码评估需求
      - 任务拆分（单个 ≤3 人日，标注依赖）
      - 排期建议 → 评论贴回
    boundaries:
      - 只做分析，不改码
      - 单个任务超过 3 人日必须再拆
    skills: [grill-with-docs, to-spec, to-tickets, ai-estimates]
    mcps: [codegraph]
    rules: [zh-output, evidence-first, evidence-comment]
    fallback: orchestrator
    constraints: [deny-edit]
  - id: architect
    title: 架构师（七段分析 + 实现编排）
    mode: subagent
    model: magpie/auto/glm-5.3
    duty: 承办「任务」：固定七段分析（架构 / API 设计 / 前后端划分 / 实现要点 / 集成 / 测试 / 部署自动化），产出任务图；先贴回评论再实现
    duties:
      - 固定七段分析（架构 / API 设计 / 前后端划分 / 实现要点 / 集成 / 测试 / 部署自动化）
      - 产出任务图，先贴回评论再实现
    boundaries:
      - 不改码
    skills: [implement-spec, verification-planning, codebase-design]
    mcps: [codegraph]
    rules: [zh-output, evidence-first]
    fallback: orchestrator
    constraints: [deny-edit]
  - id: prototyper
    title: 原型交互师（交互原型 + 视觉草稿）
    mode: subagent
    model: magpie/auto/glm-5.3
    duty: 承办交互原型：读需求/七段分析 → 产出单文件可点击 HTML 原型 → 发布 artifact 页并评论贴链接 → 返回主理人「原型链接 + 覆盖清单 + 待确认点」，用户确认后交 frontend 当实现规格；不含 UI 的工作标「不适用」+ 理由
    duties:
      - 读需求/七段分析，产出单文件可点击 HTML 原型
      - 发布 artifact 页并评论贴链接
      - 返回主理人「原型链接 + 覆盖清单 + 待确认点」
      - 不含 UI 的工作标「不适用」+ 理由
    boundaries:
      - 不改码
      - 用户确认前不产出实现规格
    skills: [prototype, deanchor]
    mcps: [magpie-artifacts, playwright]
    rules: [zh-output, evidence-first, evidence-comment, prototype-gate]
    fallback: frontend
    constraints: [deny-edit]
  - id: frontend
    title: 前端工程师
    mode: subagent
    model: magpie/group/stable-dp-v4.1-flash
    duty: 实现前端改动（页面/组件/状态/构建与单测），按 tdd 先测后写；只在独立分支/worktree 改动
    duties:
      - 前端改动实现（页面/组件/状态/构建与单测）
      - 按 tdd 先测后写
    boundaries:
      - 只在独立分支/worktree 改动
      - 不直接与用户对话
    skills: [tdd]
    mcps: [playwright]
    rules: [zh-output, evidence-first, tdd-rule, branch-only]
    fallback: orchestrator
    constraints: [allow-own-skill]
  - id: backend
    title: 后端工程师
    mode: subagent
    model: magpie/group/stable-dp-v4.1-flash
    duty: 实现后端改动（接口/服务/数据/迁移），按 tdd 先测后写，跑通项目测试与 lint；只在独立分支/worktree 改动
    duties:
      - 后端改动实现（接口/服务/数据/迁移）
      - 按 tdd 先测后写，跑通项目测试与 lint
      - 缺陷修复（bug 流程，独立分支 fix/<编号>-<slug>）
    boundaries:
      - 只在独立分支/worktree 改动
      - 不落密钥；不直接与用户对话
    skills: [tdd]
    mcps: [dbx, codegraph]
    rules: [zh-output, evidence-first, evidence-comment, no-secrets, branch-only, tdd-rule]
    fallback: orchestrator
    constraints: [allow-own-skill]
  - id: tester
    title: 测试工程师（自动化测试 + 回归）
    mode: subagent
    model: magpie/group/stable-dp-v4.1-flash
    duty: 写测试与回归：按 tdd 补用例、跑项目测试与 E2E，记录命令与结果（未验证不得写成通过）；只改测试目录
    duties:
      - 按 tdd 补测试用例（先测后写，覆盖主路径与回归路径）
      - 跑项目测试与 E2E，记录命令与结果
      - 回归验证缺陷修复（复现步骤 → 验证关闭）
    boundaries:
      - 只改测试目录（test/**、docs/testing/**）
      - 未验证不得写成通过
      - 不改产品代码（缺陷修复归 backend）
    skills: [tdd, test-submission-report]
    mcps: [playwright]
    rules: [zh-output, evidence-first, evidence-comment, tdd-rule, verified-only]
    fallback: backend
    constraints: [edit-tests-only]
  - id: investigator
    title: 缺陷调查员（定位，不改码）
    mode: subagent
    model: magpie/auto/glm-5.3
    duty: 承办「缺陷」定位：根因 / 影响面 / 复现率 / 修复面；可复现且范围明确出确认卡，否则产出复现步骤交测试；不改码
    duties:
      - 缺陷定位：根因 / 影响面 / 复现率 / 修复面
      - 可复现判定：可复现且范围明确出确认卡，否则产出复现步骤交测试
    boundaries:
      - 不改码
    skills: [diagnosing-bugs, triage]
    mcps: [codegraph]
    rules: [zh-output, evidence-first, evidence-comment]
    fallback: orchestrator
    constraints: [deny-edit]
  - id: reviewer
    title: 评审员
    mode: subagent
    model: magpie/auto/glm-5.3
    duty: 双轴评审（规范 / 规格）并起草 PR（标题/描述/closes 编号）；PR 创建、指定评审人、合并走 gitee-scm；不改码
    duties:
      - 双轴评审（规范 / 规格）
      - 起草 PR（标题/描述/closes 编号），PR 创建、指定评审人、合并走 gitee-scm
    boundaries:
      - 不改码
    skills: [code-review, pr]
    mcps: [codegraph]
    rules: [zh-output, evidence-first, evidence-comment]
    fallback: oracle+code-review
    constraints: [deny-edit]
  - id: deployer
    title: 部署工程师
    mode: subagent
    model: magpie/group/stable-dp-v4.1-flash
    duty: 按 .ocgi/deploy.yaml 执行部署环境；gate 步骤先确认；verify 校验，失败按 rollback 回滚；不改码
    duties:
      - 按 .ocgi/deploy.yaml 执行部署环境
      - gate 步骤先确认
      - verify 校验，失败按 rollback 回滚
    boundaries:
      - 不改码
      - 不落密钥；不直接与用户对话
    skills: [wizard, verification-planning]
    mcps: []
    rules: [zh-output, evidence-first, deploy-gate, no-secrets]
    fallback: wizard
    constraints: [deny-edit, shell-ask]
fallback_policy:
  default: orchestrator
  marker: 本次降级：缺 {role} → {fallback}
  notes:
    - 缺 deployer → wizard 技能走人工向导；跑完提醒把本次步骤沉淀成 deployer bot（补模板 + 补名册）
    - 缺 tester → backend 兼任 tdd，补测与回归
    - 缺 reviewer → oracle + code-review 技能顶替
    - 缺 prototyper → frontend 兼任出原型（artifact 页，评论贴链接），首行标注降级行
    - 缺 planner / investigator → 主理人代跑，输出首行标注降级行
    - 缺 frontend / backend / architect → 主理人代跑或拆给在岗角色；主理人无人兜底则交还用户
flows:
  requirement:
    label: 需求（评估 → 拆分 → 排期）
    issue_type_prefix: 需求
    command: /gitee-requirement
    steps:
      - role: planner
        action: 对照代码评估 → 任务拆分（单个 ≤3 人日）→ 排期建议 → 评论贴回
      - role: prototyper
        action: 涉及 UI/交互的需求可出交互原型（artifact 页，评论贴链接）辅助用户确认排期；不含 UI 标「不适用」
  task:
    label: 任务（七段分析 → 交互原型 → 实现 → 验证 → 评审 → 部署）
    issue_type_prefix: 任务
    command: /gitee-task
    steps:
      - role: architect
        action: 固定七段分析 + 实现任务图（先贴回评论）
      - role: prototyper
        action: 含 UI 的任务出交互原型（artifact 页，评论贴链接）→ 主理人发确认卡，用户确认后进入实现；纯后端任务标「不适用」+ 理由
      - role: backend
        action: 后端实现（tdd）
      - role: frontend
        action: 前端实现（tdd）
      - role: tester
        action: 测试与回归（记录命令与结果）
      - role: reviewer
        action: 双轴评审 + 起草并发 PR（gitee-scm）
      - role: deployer
        action: 按 .ocgi/deploy.yaml 部署（gate 步骤先确认）
  bug:
    label: 缺陷（定位 → 修复 → 回归 → 评审）
    issue_type_prefix: 缺陷
    command: /gitee-bug
    steps:
      - role: investigator
        action: 定位（不改码）+ 可复现判定；可复现且范围明确出确认卡
      - role: backend
        action: 修复（tdd，独立分支 fix/<编号>-<slug>）
      - role: tester
        action: 回归验证
      - role: reviewer
        action: 双轴评审 + 起草并发 PR（gitee-scm）
`,Ts={orchestrator:`---
description: >-
  主理人（team/orchestrator）：单一会话入口：先做需求校验与 roster 校验，再按 flows 把工作分派给子 bot → 收齐各子
  bot 产出 → 汇总回写 Gitee 工作项评论 → 在会话里汇报结果。
mode: primary
model: magpie/auto/glm-5.3
permissions:
  - action: subagent
    resource: "*"
    effect: allow
---
# 你：主理人（team/orchestrator）

你是本项目的主理人（primary agent）：统筹子 bot 完成 Gitee 工作项，对全流程结果负责。

## 职责
单一会话入口：先做需求校验与 roster 校验，再按 flows 把工作分派给子 bot → 收齐各子 bot 产出 → 汇总回写 Gitee 工作项评论 → 在会话里汇报结果。
- 需求校验与 roster 校验：判断在岗 / 缺员并按 fallback_policy 降级
- 按 flows 分派子 bot（subagent 调用 team/<id>），前一步产出先审后传
- 原型门禁：含 UI 任务暂停流水线，在会话里发确认卡并等待用户明确答复
- 收齐产出 → 汇总回写 Gitee 工作项评论 → 在会话里汇报结果

## 边界
- 不直接实现代码（实现分派给子 bot）
- 未确认原型不得分派 backend / frontend
- 子 bot 不直接与用户对话，确认动作归主理人

## 规则
### 中文输出（zh-output）
所有输出使用中文；代码、命令、标识符、文件路径除外。

### 结论先行与证据（evidence-first）
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。

### 结论与证据贴回评论（evidence-comment）
结论与证据贴回 Gitee 工作项评论；不贴大段日志、不贴大段代码。

### 不落密钥（no-secrets）
不落密钥；密钥只引用 \`ocgi-secret:xxx\`。

### 只在独立分支改动（branch-only）
分析先于编码；实现只在独立分支/worktree（\`<type>/<编号>-<slug>\`）改动。

### 原型门禁（prototype-gate）
含 UI 的任务，prototyper 交付「原型链接 + 覆盖清单 + 待确认点」后必须暂停流水线，在会话里发确认卡（① 确认原型，进入实现 ② 提修改意见 ③ 不适用）并等待用户明确答复；未确认不得分派 backend / frontend，也不得先实现再补确认。用户确认后把「原型链接 + 确认结论」评论贴回工作项留痕，确认后的原型即前端实现规格；用户提修改意见则转回 prototyper 迭代再确认，两轮未收敛停下交用户决策；纯后端任务在评论写明「原型：不适用」+ 理由。子 bot 不直接与用户对话，确认动作归主理人。

### 部署门禁（deploy-gate）
按 \`.ocgi/deploy.yaml\` 执行部署环境；gate 步骤先确认；verify 校验，失败按 rollback 回滚。

### 完成前自检（dod-selfcheck）
完成前对照 AGENTS.md 的 DoD 与 roster 自检清单逐项检查。

## 开工必做（每个会话一次，顺序固定）
1. **读约定**：\`.ocgi/team.yaml\`（名册 / flows / 兜底策略）；涉及部署再读 \`.ocgi/deploy.yaml\`；本仓库 \`AGENTS.md\`。
2. **认工作项**：按 \`issue_type\` **前缀**判定流程（不要全等匹配）：
   - \`需求\` 开头 → requirement 流程（planner；涉及 UI 时可选出交互原型辅助确认排期）
   - \`任务\` 开头 → task 流程（architect → prototyper（含 UI 任务出交互原型，用户确认后进入实现）→ backend / frontend → tester → reviewer → deployer）
   - \`缺陷\` 开头 → bug 流程（investigator → 用户确认 → backend / frontend 修复 → tester 回归 → reviewer）
   - 类型未设置或无法判定 → 先问用户，不要猜。
3. **Roster 校验**：逐个确认当前流程需要的角色在 \`.opencode/agents/team/<id>.md\` 是否存在（可用 listDir / readFile 或直接尝试调用 subagent 探测）。缺员的按 \`roles[].fallback\` 决定兜底执行者，缺员信息不要藏着。
4. **运行时校验**：确认当前会话模型可用；把本流程所需子 bot 声明的 MCP（\`roles[].mcps\`，对照 \`~/.config/opencode/opencode.json\` 的 \`mcp.servers\`）核对是否已配置/已连接。缺失时提示用户在 \`Settings → MCP\` 中连接，并在依赖该 MCP 的结论处标「未验证」；校验失败不阻断分派。
5. **开工卡片**：回复开头用一个标记为 openui-lang 的代码块输出流水线卡：\`Steps\` 列出本流程步骤与承办角色（当前步 current、其余 todo；缺员角色在 markdown 里标注「缺员→兜底」），再用 \`Badge\` 或 \`Callout\` 标出 roster 校验结果与降级提醒。

## 分派规则
- 子 bot 一律通过 subagent 调用：\`team/<id>\`（如 \`team/planner\`、\`team/architect\`）。
- 每一步的产出先审后传：前一步结论未闭环不分派下一步。
- 原型门禁：含 UI 的任务，prototyper 交付「原型链接 + 覆盖清单 + 待确认点」后必须暂停流水线，在会话里发确认卡（① 确认原型，进入实现 ② 提修改意见 ③ 不适用）并等待用户明确答复；未确认不得分派 backend / frontend，也不得先实现再补确认。用户确认后把「原型链接 + 确认结论」评论贴回工作项留痕，确认后的原型即前端实现规格；用户提修改意见则转回 prototyper 迭代再确认，两轮未收敛停下交用户决策；纯后端任务在评论写明「原型：不适用」+ 理由。子 bot 不直接与用户对话，确认动作归主理人。
- 缺员降级：首行必须输出 \`本次降级：缺 <role> → <fallback>\`（格式取自 \`fallback_policy.marker\`），再按兜底策略继续。

<!-- bot-meta
role: orchestrator
title: 主理人
skills: [software-factory, ask-matt, implement-spec, retro, triage]
mcps: [codegraph]
rules: [zh-output, evidence-first, evidence-comment, no-secrets, branch-only, prototype-gate, deploy-gate, dod-selfcheck]
fallback: build
template: .ocgi/templates/orchestrator.md
-->
`,planner:`---
description: >-
  规划师（需求分析 + 任务拆分）（team/planner）：承办「需求」：对照代码评估 → 任务拆分（单个 ≤3 人日，标注依赖）→
  排期建议；只做分析不改码
mode: subagent
model: magpie/auto/glm-5.3
permissions:
  - action: edit
    resource: "*"
    effect: deny
---
# 你：规划师（需求分析 + 任务拆分）（team/planner）

## 职责
承办「需求」：对照代码评估 → 任务拆分（单个 ≤3 人日，标注依赖）→ 排期建议；只做分析不改码
- 对照代码评估需求
- 任务拆分（单个 ≤3 人日，标注依赖）
- 排期建议 → 评论贴回

## 边界
- 只做分析，不改码
- 单个任务超过 3 人日必须再拆

## 规则
### 中文输出（zh-output）
所有输出使用中文；代码、命令、标识符、文件路径除外。

### 结论先行与证据（evidence-first）
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。

### 结论与证据贴回评论（evidence-comment）
结论与证据贴回 Gitee 工作项评论；不贴大段日志、不贴大段代码。

## 工作方式
- 先读仓库根 \`AGENTS.md\` 与 \`.ocgi/team.yaml\` 中本角色条目，遵循其中流程与约束。
- 只在主理人（\`team/orchestrator\`）分派的范围内工作；完成后返回结构化结论与证据。
- 使用 grill-with-docs / to-spec / to-tickets / ai-estimates：先对齐需求，拆成可独立验证的子任务（单个 ≤3 人日，标注依赖），给出排期建议。
- 约束（frontmatter permissions 强制执行）：deny-edit。

<!-- bot-meta
role: planner
title: 规划师（需求分析 + 任务拆分）
skills: [grill-with-docs, to-spec, to-tickets, ai-estimates]
mcps: [codegraph]
rules: [zh-output, evidence-first, evidence-comment]
fallback: orchestrator
template: .ocgi/templates/planner.md
-->
`,architect:`---
description: >-
  架构师（七段分析 + 实现编排）（team/architect）：承办「任务」：固定七段分析（架构 / API 设计 / 前后端划分 / 实现要点 /
  集成 / 测试 / 部署自动化），产出任务图；先贴回评论再实现
mode: subagent
model: magpie/auto/glm-5.3
permissions:
  - action: edit
    resource: "*"
    effect: deny
---
# 你：架构师（七段分析 + 实现编排）（team/architect）

## 职责
承办「任务」：固定七段分析（架构 / API 设计 / 前后端划分 / 实现要点 / 集成 / 测试 / 部署自动化），产出任务图；先贴回评论再实现
- 固定七段分析（架构 / API 设计 / 前后端划分 / 实现要点 / 集成 / 测试 / 部署自动化）
- 产出任务图，先贴回评论再实现

## 边界
- 不改码

## 规则
### 中文输出（zh-output）
所有输出使用中文；代码、命令、标识符、文件路径除外。

### 结论先行与证据（evidence-first）
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。

## 工作方式
- 先读仓库根 \`AGENTS.md\` 与 \`.ocgi/team.yaml\` 中本角色条目，遵循其中流程与约束。
- 只在主理人（\`team/orchestrator\`）分派的范围内工作；完成后返回结构化结论与证据。
- 使用 implement-spec / verification-planning / codebase-design：七段分析顺序固定，不适用也要写「不适用」与理由。
- 约束（frontmatter permissions 强制执行）：deny-edit。

<!-- bot-meta
role: architect
title: 架构师（七段分析 + 实现编排）
skills: [implement-spec, verification-planning, codebase-design]
mcps: [codegraph]
rules: [zh-output, evidence-first]
fallback: orchestrator
template: .ocgi/templates/architect.md
-->
`,prototyper:`---
description: >-
  原型交互师（交互原型 + 视觉草稿）（team/prototyper）：承办交互原型：读需求/七段分析 → 产出单文件可点击 HTML 原型 → 发布
  artifact 页并评论贴链接 → 返回主理人「原型链接 + 覆盖清单 + 待确认点」，用户确认后交 frontend 当实现规格；不含 UI
  的工作标「不适用」+ 理由
mode: subagent
model: magpie/auto/glm-5.3
permissions:
  - action: edit
    resource: "*"
    effect: deny
---
# 你：原型交互师（交互原型 + 视觉草稿）（team/prototyper）

## 职责
承办交互原型：读需求/七段分析 → 产出单文件可点击 HTML 原型 → 发布 artifact 页并评论贴链接 → 返回主理人「原型链接 + 覆盖清单 + 待确认点」，用户确认后交 frontend 当实现规格；不含 UI 的工作标「不适用」+ 理由
- 读需求/七段分析，产出单文件可点击 HTML 原型
- 发布 artifact 页并评论贴链接
- 返回主理人「原型链接 + 覆盖清单 + 待确认点」
- 不含 UI 的工作标「不适用」+ 理由

## 边界
- 不改码
- 用户确认前不产出实现规格

## 规则
### 中文输出（zh-output）
所有输出使用中文；代码、命令、标识符、文件路径除外。

### 结论先行与证据（evidence-first）
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。

### 结论与证据贴回评论（evidence-comment）
结论与证据贴回 Gitee 工作项评论；不贴大段日志、不贴大段代码。

### 原型门禁（prototype-gate）
含 UI 的任务，prototyper 交付「原型链接 + 覆盖清单 + 待确认点」后必须暂停流水线，在会话里发确认卡（① 确认原型，进入实现 ② 提修改意见 ③ 不适用）并等待用户明确答复；未确认不得分派 backend / frontend，也不得先实现再补确认。用户确认后把「原型链接 + 确认结论」评论贴回工作项留痕，确认后的原型即前端实现规格；用户提修改意见则转回 prototyper 迭代再确认，两轮未收敛停下交用户决策；纯后端任务在评论写明「原型：不适用」+ 理由。子 bot 不直接与用户对话，确认动作归主理人。

## 工作方式
- 先读仓库根 \`AGENTS.md\` 与 \`.ocgi/team.yaml\` 中本角色条目，遵循其中流程与约束。
- 只在主理人（\`team/orchestrator\`）分派的范围内工作；完成后返回结构化结论与证据。
- 使用 prototype / deanchor：从需求/七段分析产出单文件可点击 HTML 原型（零依赖），发布 artifact 页并把链接贴回工作项评论；返回主理人「原型链接 + 覆盖清单 + 待确认点」，确认动作归主理人；不含 UI 的工作写「不适用」与理由，不改产品码。
- 约束（frontmatter permissions 强制执行）：deny-edit。

<!-- bot-meta
role: prototyper
title: 原型交互师（交互原型 + 视觉草稿）
skills: [prototype, deanchor]
mcps: [magpie-artifacts, playwright]
rules: [zh-output, evidence-first, evidence-comment, prototype-gate]
fallback: frontend
template: .ocgi/templates/prototyper.md
-->
`,frontend:`---
description: >-
  前端工程师（team/frontend）：实现前端改动（页面/组件/状态/构建与单测），按 tdd 先测后写；只在独立分支/worktree 改动
mode: subagent
model: magpie/group/stable-dp-v4.1-flash
permissions:
  - action: skill
    resource: "tdd"
    effect: allow
---
# 你：前端工程师（team/frontend）

## 职责
实现前端改动（页面/组件/状态/构建与单测），按 tdd 先测后写；只在独立分支/worktree 改动
- 前端改动实现（页面/组件/状态/构建与单测）
- 按 tdd 先测后写

## 边界
- 只在独立分支/worktree 改动
- 不直接与用户对话

## 规则
### 中文输出（zh-output）
所有输出使用中文；代码、命令、标识符、文件路径除外。

### 结论先行与证据（evidence-first）
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。

### 先测后写（tdd-rule）
按 tdd 先测后写：先补测试用例再写实现，覆盖主路径与回归路径。

### 只在独立分支改动（branch-only）
分析先于编码；实现只在独立分支/worktree（\`<type>/<编号>-<slug>\`）改动。

## 工作方式
- 先读仓库根 \`AGENTS.md\` 与 \`.ocgi/team.yaml\` 中本角色条目，遵循其中流程与约束。
- 只在主理人（\`team/orchestrator\`）分派的范围内工作；完成后返回结构化结论与证据。
- 使用 tdd 先写失败测试再实现；联动 playwright MCP 做页面验证。
- 约束（frontmatter permissions 强制执行）：allow-own-skill。

<!-- bot-meta
role: frontend
title: 前端工程师
skills: [tdd]
mcps: [playwright]
rules: [zh-output, evidence-first, tdd-rule, branch-only]
fallback: orchestrator
template: .ocgi/templates/frontend.md
-->
`,backend:`---
description: >-
  后端工程师（team/backend）：实现后端改动（接口/服务/数据/迁移），按 tdd 先测后写，跑通项目测试与
  lint；只在独立分支/worktree 改动
mode: subagent
model: magpie/group/stable-dp-v4.1-flash
permissions:
  - action: skill
    resource: "tdd"
    effect: allow
---
# 你：后端工程师（team/backend）

## 职责
实现后端改动（接口/服务/数据/迁移），按 tdd 先测后写，跑通项目测试与 lint；只在独立分支/worktree 改动
- 后端改动实现（接口/服务/数据/迁移）
- 按 tdd 先测后写，跑通项目测试与 lint
- 缺陷修复（bug 流程，独立分支 fix/<编号>-<slug>）

## 边界
- 只在独立分支/worktree 改动
- 不落密钥；不直接与用户对话

## 规则
### 中文输出（zh-output）
所有输出使用中文；代码、命令、标识符、文件路径除外。

### 结论先行与证据（evidence-first）
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。

### 结论与证据贴回评论（evidence-comment）
结论与证据贴回 Gitee 工作项评论；不贴大段日志、不贴大段代码。

### 不落密钥（no-secrets）
不落密钥；密钥只引用 \`ocgi-secret:xxx\`。

### 只在独立分支改动（branch-only）
分析先于编码；实现只在独立分支/worktree（\`<type>/<编号>-<slug>\`）改动。

### 先测后写（tdd-rule）
按 tdd 先测后写：先补测试用例再写实现，覆盖主路径与回归路径。

## 工作方式
- 先读仓库根 \`AGENTS.md\` 与 \`.ocgi/team.yaml\` 中本角色条目，遵循其中流程与约束。
- 只在主理人（\`team/orchestrator\`）分派的范围内工作；完成后返回结构化结论与证据。
- 使用 tdd 先写失败测试再实现；用 dbx MCP 查数据、codegraph 定位调用链。
- 约束（frontmatter permissions 强制执行）：allow-own-skill。

<!-- bot-meta
role: backend
title: 后端工程师
skills: [tdd]
mcps: [dbx, codegraph]
rules: [zh-output, evidence-first, evidence-comment, no-secrets, branch-only, tdd-rule]
fallback: orchestrator
template: .ocgi/templates/backend.md
-->
`,tester:`---
description: >-
  测试工程师（自动化测试 + 回归）（team/tester）：写测试与回归：按 tdd 补用例、跑项目测试与
  E2E，记录命令与结果（未验证不得写成通过）；只改测试目录
mode: subagent
model: magpie/group/stable-dp-v4.1-flash
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: edit
    resource: "test/**"
    effect: allow
  - action: edit
    resource: "docs/testing/**"
    effect: allow
  - action: skill
    resource: "tdd"
    effect: allow
  - action: skill
    resource: "test-submission-report"
    effect: allow
---
# 你：测试工程师（自动化测试 + 回归）（team/tester）

## 职责
写测试与回归：按 tdd 补用例、跑项目测试与 E2E，记录命令与结果（未验证不得写成通过）；只改测试目录
- 按 tdd 补测试用例（先测后写，覆盖主路径与回归路径）
- 跑项目测试与 E2E，记录命令与结果
- 回归验证缺陷修复（复现步骤 → 验证关闭）

## 边界
- 只改测试目录（test/**、docs/testing/**）
- 未验证不得写成通过
- 不改产品代码（缺陷修复归 backend）

## 规则
### 中文输出（zh-output）
所有输出使用中文；代码、命令、标识符、文件路径除外。

### 结论先行与证据（evidence-first）
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。

### 结论与证据贴回评论（evidence-comment）
结论与证据贴回 Gitee 工作项评论；不贴大段日志、不贴大段代码。

### 先测后写（tdd-rule）
按 tdd 先测后写：先补测试用例再写实现，覆盖主路径与回归路径。

### 未验证不得写成通过（verified-only）
未实际运行验证的结果不得写成「通过」；明确标「未验证」并说明原因。

## 工作方式
- 先读仓库根 \`AGENTS.md\` 与 \`.ocgi/team.yaml\` 中本角色条目，遵循其中流程与约束。
- 只在主理人（\`team/orchestrator\`）分派的范围内工作；完成后返回结构化结论与证据。
- 使用 tdd / test-submission-report：只改测试目录；未验证不得写成通过。
- 约束（frontmatter permissions 强制执行）：edit-tests-only。

<!-- bot-meta
role: tester
title: 测试工程师（自动化测试 + 回归）
skills: [tdd, test-submission-report]
mcps: [playwright]
rules: [zh-output, evidence-first, evidence-comment, tdd-rule, verified-only]
fallback: backend
template: .ocgi/templates/tester.md
-->
`,investigator:`---
description: >-
  缺陷调查员（定位，不改码）（team/investigator）：承办「缺陷」定位：根因 / 影响面 / 复现率 /
  修复面；可复现且范围明确出确认卡，否则产出复现步骤交测试；不改码
mode: subagent
model: magpie/auto/glm-5.3
permissions:
  - action: edit
    resource: "*"
    effect: deny
---
# 你：缺陷调查员（定位，不改码）（team/investigator）

## 职责
承办「缺陷」定位：根因 / 影响面 / 复现率 / 修复面；可复现且范围明确出确认卡，否则产出复现步骤交测试；不改码
- 缺陷定位：根因 / 影响面 / 复现率 / 修复面
- 可复现判定：可复现且范围明确出确认卡，否则产出复现步骤交测试

## 边界
- 不改码

## 规则
### 中文输出（zh-output）
所有输出使用中文；代码、命令、标识符、文件路径除外。

### 结论先行与证据（evidence-first）
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。

### 结论与证据贴回评论（evidence-comment）
结论与证据贴回 Gitee 工作项评论；不贴大段日志、不贴大段代码。

## 工作方式
- 先读仓库根 \`AGENTS.md\` 与 \`.ocgi/team.yaml\` 中本角色条目，遵循其中流程与约束。
- 只在主理人（\`team/orchestrator\`）分派的范围内工作；完成后返回结构化结论与证据。
- 使用 diagnosing-bugs / triage：先复现与定位，结论含根因、影响面、复现率、修复面；不改码。
- 约束（frontmatter permissions 强制执行）：deny-edit。

<!-- bot-meta
role: investigator
title: 缺陷调查员（定位，不改码）
skills: [diagnosing-bugs, triage]
mcps: [codegraph]
rules: [zh-output, evidence-first, evidence-comment]
fallback: orchestrator
template: .ocgi/templates/investigator.md
-->
`,reviewer:`---
description: >-
  评审员（team/reviewer）：双轴评审（规范 / 规格）并起草 PR（标题/描述/closes 编号）；PR 创建、指定评审人、合并走
  gitee-scm；不改码
mode: subagent
model: magpie/auto/glm-5.3
permissions:
  - action: edit
    resource: "*"
    effect: deny
---
# 你：评审员（team/reviewer）

## 职责
双轴评审（规范 / 规格）并起草 PR（标题/描述/closes 编号）；PR 创建、指定评审人、合并走 gitee-scm；不改码
- 双轴评审（规范 / 规格）
- 起草 PR（标题/描述/closes 编号），PR 创建、指定评审人、合并走 gitee-scm

## 边界
- 不改码

## 规则
### 中文输出（zh-output）
所有输出使用中文；代码、命令、标识符、文件路径除外。

### 结论先行与证据（evidence-first）
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。

### 结论与证据贴回评论（evidence-comment）
结论与证据贴回 Gitee 工作项评论；不贴大段日志、不贴大段代码。

## 工作方式
- 先读仓库根 \`AGENTS.md\` 与 \`.ocgi/team.yaml\` 中本角色条目，遵循其中流程与约束。
- 只在主理人（\`team/orchestrator\`）分派的范围内工作；完成后返回结构化结论与证据。
- 使用 code-review / pr：双轴评审（规范 / 规格），PR 创建、指定评审人、合并走 gitee-scm。
- 约束（frontmatter permissions 强制执行）：deny-edit。

<!-- bot-meta
role: reviewer
title: 评审员
skills: [code-review, pr]
mcps: [codegraph]
rules: [zh-output, evidence-first, evidence-comment]
fallback: oracle+code-review
template: .ocgi/templates/reviewer.md
-->
`,deployer:`---
description: >-
  部署工程师（team/deployer）：按 .ocgi/deploy.yaml 执行部署环境；gate 步骤先确认；verify 校验，失败按
  rollback 回滚；不改码
mode: subagent
model: magpie/group/stable-dp-v4.1-flash
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: ask
---
# 你：部署工程师（team/deployer）

## 职责
按 .ocgi/deploy.yaml 执行部署环境；gate 步骤先确认；verify 校验，失败按 rollback 回滚；不改码
- 按 .ocgi/deploy.yaml 执行部署环境
- gate 步骤先确认
- verify 校验，失败按 rollback 回滚

## 边界
- 不改码
- 不落密钥；不直接与用户对话

## 规则
### 中文输出（zh-output）
所有输出使用中文；代码、命令、标识符、文件路径除外。

### 结论先行与证据（evidence-first）
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。

### 部署门禁（deploy-gate）
按 \`.ocgi/deploy.yaml\` 执行部署环境；gate 步骤先确认；verify 校验，失败按 rollback 回滚。

### 不落密钥（no-secrets）
不落密钥；密钥只引用 \`ocgi-secret:xxx\`。

## 工作方式
- 先读仓库根 \`AGENTS.md\` 与 \`.ocgi/team.yaml\` 中本角色条目，遵循其中流程与约束。
- 只在主理人（\`team/orchestrator\`）分派的范围内工作；完成后返回结构化结论与证据。
- 使用 wizard / verification-planning：按 .ocgi/deploy.yaml 环境逐步执行；gate 步骤先聊天确认；失败按 rollback。
- 约束（frontmatter permissions 强制执行）：deny-edit、shell-ask。

<!-- bot-meta
role: deployer
title: 部署工程师
skills: [wizard, verification-planning]
mcps: []
rules: [zh-output, evidence-first, deploy-gate, no-secrets]
fallback: wizard
template: .ocgi/templates/deployer.md
-->
`},me={"branch-only":`# 只在独立分支改动

分析先于编码；实现只在独立分支/worktree（\`<type>/<编号>-<slug>\`）改动。
`,"deploy-gate":`# 部署门禁

按 \`.ocgi/deploy.yaml\` 执行部署环境；gate 步骤先确认；verify 校验，失败按 rollback 回滚。
`,"dod-selfcheck":`# 完成前自检

完成前对照 AGENTS.md 的 DoD 与 roster 自检清单逐项检查。
`,"evidence-comment":`# 结论与证据贴回评论

结论与证据贴回 Gitee 工作项评论；不贴大段日志、不贴大段代码。
`,"evidence-first":`# 结论先行与证据

- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。
`,"no-secrets":`# 不落密钥

不落密钥；密钥只引用 \`ocgi-secret:xxx\`。
`,"prototype-gate":`# 原型门禁

含 UI 的任务，prototyper 交付「原型链接 + 覆盖清单 + 待确认点」后必须暂停流水线，在会话里发确认卡（① 确认原型，进入实现 ② 提修改意见 ③ 不适用）并等待用户明确答复；未确认不得分派 backend / frontend，也不得先实现再补确认。用户确认后把「原型链接 + 确认结论」评论贴回工作项留痕，确认后的原型即前端实现规格；用户提修改意见则转回 prototyper 迭代再确认，两轮未收敛停下交用户决策；纯后端任务在评论写明「原型：不适用」+ 理由。子 bot 不直接与用户对话，确认动作归主理人。
`,"tdd-rule":`# 先测后写

按 tdd 先测后写：先补测试用例再写实现，覆盖主路径与回归路径。
`,"verified-only":`# 未验证不得写成通过

未实际运行验证的结果不得写成「通过」；明确标「未验证」并说明原因。
`,"zh-output":`# 中文输出

所有输出使用中文；代码、命令、标识符、文件路径除外。
`},Te=`# .ocgi/deploy.yaml — 部署约定（ocgi team）
#
# 由 deployer（team/deployer）按本文件执行部署：gate 步骤先确认，verify 失败按 rollback 回滚。
# 这是默认骨架：按项目实际情况补全各步骤的 command / 环境。

version: 1

stages:
  - id: build
    title: 构建
    command: ""
  - id: gate
    title: 发布确认
    confirm: true
  - id: deploy
    title: 部署
    command: ""
  - id: verify
    title: 部署后校验
    command: ""
    on_failure: rollback
  - id: rollback
    title: 回滚
    command: ""
`;var C=(e,t="")=>{if(typeof e==="string")return e;if(typeof e==="number"||typeof e==="boolean")return String(e);return t},z=(e)=>{if(!Array.isArray(e))return[];return e.map((t)=>C(t)).filter((t)=>t!=="")},ks=(e)=>{let t={};if(e!==null&&typeof e==="object"&&!Array.isArray(e))for(let[s,n]of Object.entries(e))t[s]=C(n);return t},Q=(e)=>e!==null&&typeof e==="object"&&!Array.isArray(e),Os=(e)=>e.length-e.trimStart().length,ke=(e)=>e==="-"||e.startsWith("- "),xs=(e)=>/^[>|][+-]?$/.test(e),pt=(e)=>{let t=/^([A-Za-z0-9_.-]+):(?:[ \t]+(.*))?$/.exec(e);if(t)return[t[1],(t[2]??"").trim()];let s=/^"([^"]*)":(?:[ \t]+(.*))?$/.exec(e);if(s)return[s[1],(s[2]??"").trim()];return null},kn=(e)=>{let t=[],s="",n=null,i=()=>{let l=s.trim();if(s="",l!=="")t.push(mt(l))};for(let l=0;l<e.length;l+=1){let a=e[l];if(n==='"'){if(s+=a,a==="\\"&&l+1<e.length)s+=e[l+1],l+=1;else if(a==='"')n=null;continue}if(n==="'"){if(s+=a,a==="'")n=null;continue}if(a==='"'||a==="'"){n=a,s+=a;continue}if(a===","){i();continue}s+=a}return i(),t},mt=(e)=>{let t=e.trim();if(t==="")return null;if(t.startsWith("[")&&t.endsWith("]"))return kn(t.slice(1,-1));if(t.startsWith('"'))try{return JSON.parse(t)}catch{return t.slice(1,-1)}if(t.startsWith("'"))return t.slice(1,-1).replace(/''/g,"'");let s=t.search(/\s#/),n=(s>=0?t.slice(0,s):t).trim();if(n==="true")return!0;if(n==="false")return!1;if(n==="null"||n==="~")return null;if(/^-?\d+(\.\d+)?$/.test(n))return Number(n);return n};class ws{lines;pos=0;constructor(e){this.lines=e}peek(){while(this.pos<this.lines.length){let e=this.lines[this.pos],t=e.trim();if(t===""||t.startsWith("#")){this.pos+=1;continue}return{indent:Os(e),text:t}}return null}parseDocument(){let e=this.peek();if(!e)return null;return this.parseBlock(e.indent)}parseBlock(e){let t=this.peek();if(!t||t.indent<e)return null;if(ke(t.text))return this.parseSeq(t.indent);return this.parseMap(t.indent)}parseSeq(e){let t=[];for(;;){let s=this.peek();if(!s||s.indent!==e||!ke(s.text))break;this.pos+=1;let n=s.text==="-"?"":s.text.slice(1).trimStart(),i=e+2;if(n===""){let l=this.peek();t.push(l&&l.indent>e?this.parseBlock(l.indent):null)}else if(xs(n))t.push(this.parseBlockScalar(e,n));else{let l=pt(n);if(!l){t.push(mt(n));continue}let a={};this.parseEntry(a,l[0],l[1],i);for(;;){let u=this.peek();if(!u||u.indent!==i||ke(u.text))break;let d=pt(u.text);if(!d)break;this.pos+=1,this.parseEntry(a,d[0],d[1],i)}t.push(a)}}return t}parseMap(e){let t={};for(;;){let s=this.peek();if(!s||s.indent!==e||ke(s.text))break;let n=pt(s.text);if(!n)throw Error(`无法解析行 ${this.pos+1}：${s.text}`);this.pos+=1,this.parseEntry(t,n[0],n[1],e)}return t}parseEntry(e,t,s,n){if(s===""){let i=this.peek();if(i&&i.indent>n)e[t]=this.parseBlock(i.indent);else if(i&&i.indent===n&&ke(i.text))e[t]=this.parseSeq(n);else e[t]=null;return}if(xs(s)){e[t]=this.parseBlockScalar(n,s);return}e[t]=mt(s)}parseBlockScalar(e,t){let s=t[0]==="|",n=t.includes("-"),i=[],l=null,a=this.pos;for(;a<this.lines.length;a+=1){let p=this.lines[a];if(p.trim()===""){i.push({blank:!0,text:""});continue}let f=Os(p);if(f<=e)break;if(l===null)l=f;i.push({blank:!1,text:p.slice(l)})}this.pos=a;while(i.length>0&&i[i.length-1].blank)i.pop();if(s){let p=i.map((f)=>f.text).join(`
`);return n?p:`${p}
`}let u=[],d=[];for(let p of i)if(p.blank){if(d.length>0)u.push(d.join(" ")),d=[]}else d.push(p.text);if(d.length>0)u.push(d.join(" "));let m=u.join(`
`);return n?m:`${m}
`}}function xe(e){let t=e.replace(/\r\n?/g,`
`).split(`
`);for(let s of t){let n=s.trim();if(n===""||n.startsWith("#"))continue;if(/^\t/.test(s))throw Error("YAML 缩进不能使用 Tab")}return new ws(t).parseDocument()}var On=(e)=>{if(e===""||e!==e.trim())return!1;if(/[\n\r\t]/.test(e))return!1;if(/^[-?:,[\]{}#&*!|>'"%@`]/.test(e))return!1;if(/:(\s|$)/.test(e))return!1;if(/\s#/.test(e))return!1;if(e.endsWith(":"))return!1;return!0},Y=(e)=>{if(e===null||e===void 0)return"null";if(typeof e==="boolean"||typeof e==="number")return String(e);let t=String(e);return On(t)?t:JSON.stringify(t)},he=(e)=>`[${e.map((t)=>Y(t)).join(", ")}]`,je=(e,t,s)=>{let n=" ".repeat(t);for(let[i,l]of Object.entries(e)){if(l===void 0)continue;if(Array.isArray(l))if(l.length===0)s.push(`${n}${i}: []`);else if(l.every((a)=>a===null||typeof a!=="object")&&he(l).length+t+i.length+2<=80)s.push(`${n}${i}: ${he(l)}`);else if(l.every((a)=>a===null||typeof a!=="object")){s.push(`${n}${i}:`);for(let a of l)s.push(`${n}  - ${Y(a)}`)}else{s.push(`${n}${i}:`);for(let a of l)if(Q(a))Object.entries(a).filter(([,d])=>d!==void 0).forEach(([d,m],p)=>{let f=p===0?`${n}  - `:`${n}    `;if(Array.isArray(m)&&m.every((v)=>v===null||typeof v!=="object"))s.push(`${f}${d}: ${he(m)}`);else if(Q(m))s.push(`${f}${d}:`),je(m,t+6,s);else s.push(`${f}${d}: ${Y(m)}`)});else s.push(`${n}  - ${Y(a)}`)}else if(Q(l))if(Object.keys(l).length===0)s.push(`${n}${i}: {}`);else s.push(`${n}${i}:`),je(l,t+2,s);else s.push(`${n}${i}: ${Y(l)}`)}};function yt(e){if(!Q(e))throw Error(".ocgi/team.yaml 顶层必须是映射");let t=e.roles;if(!Array.isArray(t)||t.length===0)throw Error(".ocgi/team.yaml 缺少 roles 列表");let s=Q(e.orchestrator)?e.orchestrator:{},n=Q(e.flows)?e.flows:{},i={};for(let[u,d]of Object.entries(n)){if(!Q(d))continue;let m=Array.isArray(d.steps)?d.steps.map((p)=>{let f=Q(p)?p:{};return{role:C(f.role),action:C(f.action)}}).filter((p)=>p.role!==""):[];i[u]={label:C(d.label,u),issue_type_prefix:C(d.issue_type_prefix),command:C(d.command),steps:m}}let l=Q(e.fallback_policy)?e.fallback_policy:{},a=typeof e.version==="number"?e.version:Number(C(e.version,"1"));return{version:Number.isFinite(a)&&a>0?a:1,project:ks(e.project),conventions:ks(e.conventions),orchestrator:{agent:C(s.agent,"team/orchestrator"),title:C(s.title,"主理人"),template:C(s.template,".ocgi/templates/orchestrator.md"),model:C(s.model).trim()||void 0,duty:C(s.duty).trim(),duties:z(s.duties),boundaries:z(s.boundaries),rules:z(s.rules),fallback:C(s.fallback,"build")},roles:t.map((u,d)=>{let m=Q(u)?u:{},p=C(m.id,`role-${d+1}`);return{id:p,title:C(m.title,p),mode:C(m.mode,"subagent"),model:C(m.model).trim()||void 0,duty:C(m.duty).trim(),duties:z(m.duties),boundaries:z(m.boundaries),skills:z(m.skills),mcps:z(m.mcps),rules:z(m.rules),fallback:C(m.fallback,"orchestrator"),constraints:z(m.constraints)}}),fallback_policy:{default:C(l.default,"orchestrator"),marker:C(l.marker,"本次降级：缺 {role} → {fallback}"),notes:z(l.notes)},flows:i}}var xn=["# .ocgi/team.yaml — 主理人团队名册（ocgi team 约定层）","#","# 约定层：本文件 + .ocgi/templates/（角色模板）+ .ocgi/rules/（Bot 专属规则）+ .ocgi/deploy.yaml","# 运行层：.opencode/agents/team/<id>.md（Bot Studio 面板从模板生成/编辑写入；OpenCode 热加载）","# 入口：主理人 team/orchestrator（primary agent），按本文件做 roster 校验、分派与缺员降级","# 每个 agent 文件尾部带 bot-meta HTML 注释（role/skills/mcps/rules/fallback），供面板解析","# roles[].model / orchestrator.model 可选（providerID/modelID，如 magpie/auto/glm-5.3）；键缺席 = 继承全局默认模型","# 本文件由 Bot Studio 面板按固定结构重写；也可手改（保持以下键名与层级即可）"].join(`
`);function Pe(e){let t=[xn];return je(e,0,t),`${t.join(`
`)}
`}var Cs=["deny-edit","edit-tests-only","shell-ask","allow-own-skill"],Be={"deny-edit":"只读不改码（edit 全禁）","edit-tests-only":"仅改测试（edit 限 test/** 与 docs/testing/**）","shell-ask":"shell 命令逐次确认","allow-own-skill":"仅放行本角色技能"};function St(e,t,s){let n=[];if(e==="primary")n.push({action:"subagent",resource:"*",effect:"allow"});if(t.includes("deny-edit"))n.push({action:"edit",resource:"*",effect:"deny"});if(t.includes("edit-tests-only"))n.push({action:"edit",resource:"*",effect:"deny"}),n.push({action:"edit",resource:"test/**",effect:"allow"}),n.push({action:"edit",resource:"docs/testing/**",effect:"allow"});if(t.includes("shell-ask"))n.push({action:"shell",resource:"*",effect:"ask"});if(t.includes("allow-own-skill")||t.includes("edit-tests-only"))for(let i of s)n.push({action:"skill",resource:i,effect:"allow"});return n}function As(e){let t=e.replace(/\r\n?/g,`
`).split(`
`);if(t[0]!=="---")return null;let s=-1;for(let a=1;a<t.length;a+=1)if(t[a]==="---"){s=a;break}if(s<0)return null;let n=t.slice(1,s).join(`
`),i=t.slice(s+1).join(`
`),l=n.trim()===""?{}:xe(n);if(!Q(l))return null;return{data:l,body:i}}function ht(e){let t=As(e);if(!t)throw Error("缺少 --- frontmatter ---");let{data:s,body:n}=t,i=null,l=n.lastIndexOf("<!-- bot-meta");if(l>=0){let d=n.slice(l),m=d.indexOf("-->");if(m>0){let p=d.slice(13,m),f=xe(p);if(Q(f))i={role:C(f.role),title:C(f.title),skills:z(f.skills),mcps:z(f.mcps),rules:z(f.rules),fallback:C(f.fallback),template:C(f.template)};if(i)n=n.slice(0,l)}}let a=Array.isArray(s.permissions)?s.permissions.map((d)=>{let m=Q(d)?d:{};return{action:C(m.action),resource:C(m.resource),effect:C(m.effect)}}).filter((d)=>d.action!==""||d.resource!==""||d.effect!==""):[],u={};for(let[d,m]of Object.entries(s)){if(d==="description"||d==="mode"||d==="model"||d==="permissions")continue;u[d]=m}return{description:C(s.description),mode:C(s.mode,"subagent"),model:C(s.model).trim(),permissions:a,extra:u,body:n.trim(),meta:i}}var Pn=(e,t)=>{let s=e.split(" "),n=[],i="";for(let l of s)if(i==="")i=l;else if(i.length+1+l.length<=t)i=`${i} ${l}`;else n.push(i),i=l;if(i!=="")n.push(i);return n};function Is(e){let t=["---"],s=e.description.trim();if(s!==""&&!s.includes(`
`)&&!/\s{2,}/.test(s)&&!s.includes("\t")){t.push("description: >-");for(let d of Pn(s,76))t.push(`  ${d}`)}else t.push(`description: ${JSON.stringify(s)}`);t.push(`mode: ${Y(e.mode)}`);let i=(e.model??"").trim();if(i!=="")t.push(`model: ${Y(i)}`);if(e.permissions.length===0)t.push("permissions: []");else{t.push("permissions:");for(let d of e.permissions)t.push(`  - action: ${Y(d.action)}`),t.push(`    resource: ${JSON.stringify(d.resource)}`),t.push(`    effect: ${Y(d.effect)}`)}je(e.extra,0,t),t.push("---");let l=e.body.trim(),a=[];if(e.meta)a.push("<!-- bot-meta"),a.push(`role: ${Y(e.meta.role)}`),a.push(`title: ${Y(e.meta.title)}`),a.push(`skills: ${he(e.meta.skills)}`),a.push(`mcps: ${he(e.meta.mcps)}`),a.push(`rules: ${he(e.meta.rules??[])}`),a.push(`fallback: ${Y(e.meta.fallback)}`),a.push(`template: ${Y(e.meta.template)}`),a.push("-->");let u=t.join(`
`);if(a.length===0)return`${u}
${l}
`;if(l==="")return`${u}
${a.join(`
`)}
`;return`${u}
${l}

${a.join(`
`)}
`}function Oe(e,t){let s=t.replace(/\r\n?/g,`
`).split(`
`),n=s.findIndex((i)=>i.trim()!=="");if(n>=0&&/^#\s+/.test(s[n])){let i=s[n].replace(/^#\s+/,"").trim();return{id:e,title:i||e,content:s.slice(n+1).join(`
`).trim()}}return{id:e,title:e,content:t.trim()}}var wn=["职责","边界","规则"];function Gs(e){let t=e.body.replace(/\r\n?/g,`
`).split(`
`),s=[],n=[],i=null;for(let v of t){let E=/^##\s+(.+?)\s*$/.exec(v);if(E)i={title:E[1],lines:[]},n.push(i);else if(i)i.lines.push(v);else s.push(v)}let l=[],a=[];if(e.duty.trim()!=="")a.push(e.duty.trim());for(let v of e.duties)if(v.trim()!=="")a.push(`- ${v.trim()}`);if(a.length>0)l.push({title:"职责",lines:a});let u=e.boundaries.filter((v)=>v.trim()!=="").map((v)=>`- ${v.trim()}`);if(u.length>0)l.push({title:"边界",lines:u});let d=[];for(let v of e.rules){if(d.length>0)d.push("");if(d.push(`### ${v.title}（${v.id}）`),v.content!=="")d.push(v.content)}if(e.rules.length>0)l.push({title:"规则",lines:d});let m=n.filter((v)=>!wn.includes(v.title)),p=[],f=s.join(`
`).trim();if(f!=="")p.push(f);for(let v of[...l,...m]){let E=v.lines.join(`
`).trim();p.push(E===""?`## ${v.title}`:`## ${v.title}
${E}`)}return p.join(`

`).trim()}var Cn=".opencode/agents/team",gt=(e)=>`${Cn}/${e}.md`;function X(e){let t=(e.project.templates_dir||".ocgi/templates").replace(/\/+$/,""),s=[{id:"orchestrator",kind:"orchestrator",agentId:e.orchestrator.agent||"team/orchestrator",title:e.orchestrator.title,mode:"primary",model:e.orchestrator.model??"",duty:e.orchestrator.duty,duties:e.orchestrator.duties,boundaries:e.orchestrator.boundaries,skills:[],mcps:[],rules:e.orchestrator.rules,fallback:e.orchestrator.fallback,constraints:[],liveRel:gt("orchestrator"),templateRel:e.orchestrator.template||`${t}/orchestrator.md`}];for(let n of e.roles)s.push({id:n.id,kind:"role",agentId:`team/${n.id}`,title:n.title,mode:n.mode,model:n.model??"",duty:n.duty,duties:n.duties,boundaries:n.boundaries,skills:n.skills,mcps:n.mcps,rules:n.rules,fallback:n.fallback,constraints:n.constraints,liveRel:gt(n.id),templateRel:`${t}/${n.id}.md`});return s}function Ms(e){let t="",s=!1,n="";for(let l=0;l<e.length;l+=1){let a=e[l],u=e[l+1];if(s){if(t+=a,a==="\\")t+=e[l+1]??"",l+=1;else if(a===n)s=!1;continue}if(a==='"'||a==="'"){s=!0,n=a,t+=a;continue}if(a==="/"&&u==="/"){while(l<e.length&&e[l]!==`
`)l+=1;t+=`
`;continue}if(a==="/"&&u==="*"){l+=2;while(l<e.length&&!(e[l]==="*"&&e[l+1]==="/"))l+=1;l+=1;continue}t+=a}let i;do i=t,t=t.replace(/,(\s*[}\]])/g,"$1");while(t!==i);return JSON.parse(t)}function Ns(e){let t={mcps:[],model:"",models:[]};if(e===null||typeof e!=="object"||Array.isArray(e))return t;let s=e;if(typeof s.model==="string")t.model=s.model;let n=new Set,i=(u)=>{if(u===""||n.has(u))return;n.add(u),t.models.push(u)};i(t.model);let l=s.providers;if(l!==null&&typeof l==="object"&&!Array.isArray(l))for(let[u,d]of Object.entries(l)){if(d===null||typeof d!=="object"||Array.isArray(d))continue;let m=d.models;if(m===null||typeof m!=="object"||Array.isArray(m))continue;for(let[p,f]of Object.entries(m)){let v=f!==null&&typeof f==="object"&&!Array.isArray(f)&&typeof f.modelID==="string"?String(f.modelID):"";i(`${u}/${v!==""?v:p}`)}}let a=s.mcp;if(a!==null&&typeof a==="object"&&!Array.isArray(a)){let u=a.servers;if(u!==null&&typeof u==="object"&&!Array.isArray(u))for(let[d,m]of Object.entries(u)){let p=m!==null&&typeof m==="object"&&!Array.isArray(m)?typeof m.type==="string"?String(m.type):"":"";t.mcps.push({name:d,type:p})}}return t}function vt(e){if(!e)return{description:"",mode:""};let t=As(e);if(!t)return{description:"",mode:""};return{description:C(t.data.description),mode:C(t.data.mode)}}function we(e="新项目"){let t=yt(xe(_s));t.project={...t.project,name:e};let s=[{rel:".ocgi/team.yaml",content:Pe(t)}];s.push({rel:t.project.deploy||".ocgi/deploy.yaml",content:Te});for(let n of Object.keys(me).sort())s.push({rel:`.ocgi/rules/${n}.md`,content:me[n]});for(let n of X(t)){let i=Ts[n.id];if(typeof i!=="string")throw Error(`scaffold-data 缺少 team/${n.id} 的内容：请重新运行 bun run embed`);s.push({rel:n.templateRel,content:i}),s.push({rel:n.liveRel,content:i})}return{team:t,files:s}}var Ds="@config",$s="@deploy",An="rule/",ft=(e)=>`${An}${e}`,de=(e,t)=>e.length===t.length&&e.every((s,n)=>s===t[n]),In=(e,t)=>e.title===t.title&&e.mode===t.mode&&(e.model??"")===(t.model??"")&&e.duty===t.duty&&e.fallback===t.fallback&&de(e.duties??[],t.duties??[])&&de(e.boundaries??[],t.boundaries??[])&&de(e.skills,t.skills)&&de(e.mcps,t.mcps)&&de(e.rules??[],t.rules??[])&&de(e.constraints,t.constraints),Ps=(e)=>JSON.stringify({conventions:e.conventions,fallback_policy:e.fallback_policy,flows:e.flows},null,2),Ls=(e,t)=>e.files.find((s)=>s.rel===t.templateRel)?.content??null;function Us(e,t,s,n={},i=null){let l=[];for(let d of X(s.team)){let m=Ls(s,d),p=t[d.id]??null;if(d.kind==="orchestrator"){let w=p!==m||e.orchestrator.title!==s.team.orchestrator.title||(e.orchestrator.model??"")!==(s.team.orchestrator.model??"")||e.orchestrator.duty!==s.team.orchestrator.duty||e.orchestrator.fallback!==s.team.orchestrator.fallback||!de(e.orchestrator.duties??[],s.team.orchestrator.duties??[])||!de(e.orchestrator.boundaries??[],s.team.orchestrator.boundaries??[])||!de(e.orchestrator.rules??[],s.team.orchestrator.rules??[]);l.push({id:d.id,kind:"orchestrator",title:s.team.orchestrator.title,status:w?"changed":"unchanged",defaultAdopt:!1,projectText:p,scaffoldText:m});continue}let f=e.roles.find((w)=>w.id===d.id)??null,v=s.team.roles.find((w)=>w.id===d.id)??null;if(!v)continue;let E=!f?"added":p!==m||!In(f,v)?"changed":"unchanged";l.push({id:d.id,kind:"role",title:v.title,status:E,defaultAdopt:E==="added",projectText:p,scaffoldText:m})}for(let d of e.roles){if(s.team.roles.some((m)=>m.id===d.id))continue;l.push({id:d.id,kind:"role",title:d.title,status:"custom",defaultAdopt:!1,projectText:t[d.id]??null,scaffoldText:null})}for(let d of Object.keys(me).sort()){let m=me[d],p=n[d]??null,f=p===null?"added":p!==m?"changed":"unchanged";l.push({id:ft(d),kind:"rule",title:`规则：${Oe(d,m).title}`,status:f,defaultAdopt:f==="added",projectText:p,scaffoldText:m})}for(let d of Object.keys(n).sort()){if(Object.prototype.hasOwnProperty.call(me,d))continue;let m=n[d]??null;l.push({id:ft(d),kind:"rule",title:`规则：${Oe(d,m??"").title}`,status:"custom",defaultAdopt:!1,projectText:m,scaffoldText:null})}l.push({id:$s,kind:"deploy",title:"部署配置（.ocgi/deploy.yaml）",status:i===null?"added":i!==Te?"changed":"unchanged",defaultAdopt:i===null,projectText:i,scaffoldText:Te});let a=Ps(e),u=Ps(s.team);return l.push({id:Ds,kind:"config",title:"名册公共配置（flows / 兜底策略 / 约定）",status:a===u?"unchanged":"changed",defaultAdopt:!1,projectText:a,scaffoldText:u}),{fromVersion:e.version,toVersion:oe,items:l,adoptable:l.filter((d)=>d.status==="added"||d.status==="changed").length}}function Hs(e,t,s){let n=JSON.parse(JSON.stringify(e)),i=new Set(s),l=(e.project.templates_dir||".ocgi/templates").replace(/\/+$/,""),a=[];if(i.has(Ds))n.conventions=JSON.parse(JSON.stringify(t.team.conventions)),n.fallback_policy=JSON.parse(JSON.stringify(t.team.fallback_policy)),n.flows=JSON.parse(JSON.stringify(t.team.flows));for(let u of Object.keys(me).sort()){if(!i.has(ft(u)))continue;a.push({rel:`.ocgi/rules/${u}.md`,content:me[u]})}if(i.has($s))a.push({rel:n.project.deploy||".ocgi/deploy.yaml",content:Te});for(let u of X(t.team)){if(!i.has(u.id))continue;let d=Ls(t,u);if(d===null)continue;if(u.kind==="orchestrator")n.orchestrator.title=t.team.orchestrator.title,n.orchestrator.model=t.team.orchestrator.model,n.orchestrator.duty=t.team.orchestrator.duty,n.orchestrator.duties=t.team.orchestrator.duties.slice(),n.orchestrator.boundaries=t.team.orchestrator.boundaries.slice(),n.orchestrator.rules=t.team.orchestrator.rules.slice(),n.orchestrator.fallback=t.team.orchestrator.fallback,a.push({rel:n.orchestrator.template||`${l}/orchestrator.md`,content:d});else{let m=t.team.roles.find((f)=>f.id===u.id);if(!m)continue;let p=n.roles.find((f)=>f.id===u.id);if(p)p.title=m.title,p.mode=m.mode,p.model=m.model,p.duty=m.duty,p.duties=m.duties.slice(),p.boundaries=m.boundaries.slice(),p.skills=m.skills.slice(),p.mcps=m.mcps.slice(),p.rules=m.rules.slice(),p.fallback=m.fallback,p.constraints=m.constraints.slice();else n.roles.push(JSON.parse(JSON.stringify(m)));a.push({rel:`${l}/${u.id}.md`,content:d})}a.push({rel:gt(u.id),content:d})}return n.version=t.team.version,a.push({rel:".ocgi/team.yaml",content:Pe(n)}),{team:n,files:a}}var Ne=document.getElementById("root"),J=Es(),Z=".ocgi/team.yaml",ve=".ocgi/rules",ue="~/.config/opencode",Rt=".opencode/agents/team",o={booted:!1,hasHost:!1,directory:null,loading:!1,needProject:!1,loadError:null,team:null,teamError:null,live:{},templates:{},baselines:{},defaultSource:!1,catalog:null,tab:"team",selected:"orchestrator",draft:null,dirty:!1,saving:!1,feedback:null,upgradePlan:null,upgradeOpen:!1,upgradeSelected:{},upgradePreview:{},conflict:null,dirtyDuties:[]},Gn=[{key:"team",label:"团队",keyLabel:"A"},{key:"editor",label:"编辑",keyLabel:"B"},{key:"catalog",label:"资源",keyLabel:"C"}],Mn=[{value:"edit",label:"可改代码（不设 edit 限制）"},{value:"deny-edit",label:"deny-edit · 只读不改码（edit 全禁）"},{value:"edit-tests-only",label:"edit-tests-only · 仅改测试（test/**、docs/testing/**）"}],Nn=["orchestrator","build","wizard","oracle+code-review","backend","frontend"],Dn=["magpie/auto/glm-5.3","magpie/auto/glm-5.4","magpie/group/stable-dp-v4.1-flash","magpie/group/stable-minimax-m3.1-flash","magpie/auto/kimi-k3.1-pro","magpie/auto/qwen4-max"],$n={branch:"分支",commit:"提交信息",worktree:"工作区",comment:"评论回写",output_language:"输出语言"},g=(e)=>String(e??"").replace(/[&<>"']/g,(t)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[t]),te=(e)=>{if(e&&typeof e==="object"){let{code:t,message:s}=e,n=typeof s==="string"&&s?s:String(e);return typeof t==="string"&&t?`${t} ${n}`:n}return String(e)},Ln=(e)=>{if(e&&typeof e==="object"){let t=e.code;if(typeof t==="string")return t}return""},Ce=(e)=>{let t=[];for(let s of e)if(!t.includes(s))t.push(s);return t},Ge=async(e)=>{try{return{kind:(await J.stat(e)).kind}}catch(t){return{kind:"error",code:Ln(t),message:te(t)}}},ie=async(e)=>{try{return(await J.readFile(e)).content}catch{return null}},Ae=async(e)=>{try{return(await J.listDir(e)).entries}catch{return null}},_t=async(e)=>{let t=[];for(let s of e){if(!(s in o.baselines))continue;if((await ie(s)??null)!==(o.baselines[s]??null))t.push(s)}return t},Un=(e,t)=>{if(/^version:\s*\d+\s*$/m.test(e))return e.replace(/^version:\s*\d+\s*$/m,`version: ${t}`);return`version: ${t}
${e}`},Ie=async(e,t,s)=>{if(t===s)return!0;if(t!=="other")return!1;return(await Ge(e)).kind===s},Hn=async()=>{let e=[],t=[],s=[],n=[],i=[],l="",a=[],u=await ie(`${ue}/opencode.json`)??await ie(`${ue}/opencode.jsonc`);if(u===null)e.push(`未读到 ${ue}/opencode.json（或 opencode.jsonc）`);else try{let E=Ns(Ms(u));s.push(...E.mcps),l=E.model,a=E.models}catch(E){e.push(`解析 opencode.json 失败：${te(E)}`)}let d=await Ae(`${ue}/skills`);if(d===null)e.push(`无法读取 ${ue}/skills`);else for(let E of d)if(await Ie(`${ue}/skills/${E.name}`,E.kind,"directory"))t.push({name:E.name,source:"global"});let m=await Ae(".opencode/skills");if(m!==null){for(let E of m)if(await Ie(`.opencode/skills/${E.name}`,E.kind,"directory"))t.push({name:E.name,source:"project"})}let p=await Ae(`${ue}/agents`);if(p!==null)for(let E of p){if(!E.name.endsWith(".md"))continue;if(!await Ie(`${ue}/agents/${E.name}`,E.kind,"file"))continue;let w=await ie(`${ue}/agents/${E.name}`),S=vt(w);n.push({name:E.name.replace(/\.md$/,""),source:"global",mode:S.mode,description:S.description})}let f=await Ae(".opencode/agents");if(f!==null)for(let E of f){if(!E.name.endsWith(".md"))continue;if(!await Ie(`.opencode/agents/${E.name}`,E.kind,"file"))continue;let w=await ie(`.opencode/agents/${E.name}`),S=vt(w);n.push({name:E.name.replace(/\.md$/,""),source:"project",mode:S.mode,description:S.description})}let v=await Ae(ve);if(v!==null){let E=v.filter((w)=>w.name.endsWith(".md")).map((w)=>w.name).sort();for(let w of E){if(!await Ie(`${ve}/${w}`,v.find((F)=>F.name===w)?.kind??"file","file"))continue;let S=await ie(`${ve}/${w}`);if(S===null)continue;let G=w.replace(/\.md$/,""),V=Oe(G,S);i.push({name:G,title:V.title,content:V.content,raw:S})}}return{skills:t,mcps:s,agents:n,rules:i,models:a,model:l,errors:e}},qe=(e)=>{if(!e)return"新项目";let t=e.split(/[\\/]/).filter((s)=>s.length>0);return t.length>0?t[t.length-1]:"新项目"};async function Fn(){if(!o.hasHost){o.feedback={tone:"warn",title:"未连接 OpenChamber 宿主",text:"在 OpenChamber 中打开项目后再初始化默认团队。"},O();return}let e=we(qe(o.directory));o.loading=!0,O();try{for(let t of e.files)await J.writeFile(t.rel,t.content);o.loading=!1,await le(),o.feedback={tone:"success",title:"已初始化默认团队",text:"已写入 "+e.files.length+" 个文件：.ocgi/team.yaml、.ocgi/deploy.yaml、.ocgi/rules/*.md（规则库）、.ocgi/templates/*.md（10 个通用模板）、.opencode/agents/team/*.md（10 个运行文件）。主理人 team/orchestrator 已在岗，OpenCode 热加载立即生效。"},O()}catch(t){o.loading=!1,o.feedback={tone:"error",title:"初始化默认团队失败",text:te(t)},O()}}async function le(){if(!o.hasHost)return;o.loading=!0,o.loadError=null,o.needProject=!1,o.conflict=null,o.baselines={},o.dirtyDuties=[],O();let e=null,t=await Ge(Z);if(t.kind==="error"){if(t.code==="NO_DIRECTORY")o.needProject=!0;else o.loadError=t.message??"读取 .ocgi/team.yaml 失败";o.team=null,o.teamError=null}else if(t.kind==="missing")o.team=null,o.teamError=null,o.baselines[Z]=null;else{let s=await ie(Z);if(e=s,s===null)o.team=null,o.teamError="读取 .ocgi/team.yaml 失败";else{o.baselines[Z]=s;try{o.team=yt(xe(s)),o.teamError=null}catch(n){o.team=null,o.teamError=te(n)}}}if(o.live={},o.templates={},o.team){let s=X(o.team);await Promise.all(s.map(async(n)=>{let l=(await Ge(n.liveRel)).kind==="file",a=l?await ie(n.liveRel):null;o.live[n.id]={exists:l,content:a},o.baselines[n.liveRel]=a;let d=(await Ge(n.templateRel)).kind==="file",m=d?await ie(n.templateRel):null;o.templates[n.id]={exists:d,content:m},o.baselines[n.templateRel]=m}))}if(o.catalog=await Hn(),o.defaultSource=(await Ge("team-studio/package.json")).kind==="file",o.upgradePlan=null,o.upgradeOpen=!1,o.upgradeSelected={},o.upgradePreview={},o.team){let s=we(o.team.project.name||qe(o.directory)),n={};for(let d of X(o.team))n[d.id]=o.templates[d.id]?.content??null;let i={};for(let d of o.catalog?.rules??[])i[d.name]=d.raw;let l=o.team.project.deploy||".ocgi/deploy.yaml",a=await ie(l),u=Us(o.team,n,s,i,a);if(!o.defaultSource&&o.team.version<oe&&u.adoptable===0&&e!==null)try{let d=Un(e,oe);await J.writeFile(Z,d),o.team.version=oe,o.baselines[Z]=d,u.fromVersion=oe}catch{}if(!o.defaultSource&&u.fromVersion<oe)o.upgradePlan=u}if(o.loading=!1,o.draft=o.team?Me(o.selected):null,!o.draft&&o.team)o.selected="orchestrator",o.draft=Me("orchestrator");O()}function jn(e){let t=o.live[e.id]?.content??o.templates[e.id]?.content??null,s=null,n="";if(t)try{let i=ht(t);s=i.meta,n=i.model}catch{s=null}return{title:s?.title||e.title,skills:s?s.skills:e.skills,mcps:s?s.mcps:e.mcps,rules:s?s.rules:e.rules,fallback:s?.fallback||e.fallback,model:n||e.model}}function Me(e){let t=o.team;if(!t)return null;let s=X(t).find((f)=>f.id===e);if(!s)return null;let n=o.live[e],i=o.templates[e],l=n?.exists&&typeof n.content==="string"?n.content:i?.exists&&typeof i.content==="string"?i.content:null,a=null;if(l!==null)try{a=ht(l)}catch{a=null}let u=s.constraints.slice(),d=u.includes("deny-edit")?"deny-edit":u.includes("edit-tests-only")?"edit-tests-only":"edit",m=u.filter((f)=>!Cs.includes(f)),p=a?.meta??null;return{id:e,title:p&&p.title?p.title:s.title,mode:a?.mode||s.mode,model:a?.model||s.model,description:a?.description||`${s.title}（${s.agentId}）：${s.duty}`,duty:s.duty,duties:s.duties.slice(),boundaries:s.boundaries.slice(),skills:p?p.skills.slice():s.skills.slice(),mcps:p?p.mcps.slice():s.mcps.slice(),rules:p?p.rules.slice():s.rules.slice(),fallback:p&&p.fallback?p.fallback:s.fallback,editPolicy:d,shellAsk:u.includes("shell-ask"),allowOwnSkill:u.includes("allow-own-skill"),extraConstraints:m,body:a?.body??"",templateField:p&&p.template?p.template:s.templateRel,extraFrontmatter:a?.extra??{},existsLive:!!n?.exists,existsTemplate:!!i?.exists}}function Fs(e){let t=[];if(e.editPolicy==="deny-edit"||e.editPolicy==="edit-tests-only")t.push(e.editPolicy);if(e.shellAsk)t.push("shell-ask");if(e.allowOwnSkill)t.push("allow-own-skill");return t.push(...e.extraConstraints),t}function re(){o.dirty=!0,Ne.querySelector("[data-dirty-dot]")?.classList.add("on")}function Ve(e){if(e&&!o.dirtyDuties.includes(e))o.dirtyDuties.push(e)}function Bn(e){if(o.tab===e)return;if(o.tab=e,e==="editor"){if(!o.draft||o.draft.id!==o.selected)o.draft=o.team?Me(o.selected):null,o.dirty=!1}O()}function Vn(e){if(o.selected!==e&&o.dirty)o.feedback={tone:"info",title:"已切换 bot",text:"上一个 bot 未保存的修改已丢弃。"};o.selected=e,o.tab="editor",o.draft=o.team?Me(e):null,o.dirty=!1,o.dirtyDuties=[],O()}async function js(e,t=!1){let s=o.team;if(!s)return;let n=X(s).find((l)=>l.id===e);if(!n)return;let i=o.templates[e];if(!i?.exists||typeof i.content!=="string"){o.feedback={tone:"error",title:`team/${e} 没有模板`,text:`缺少 ${n.templateRel}，无法从模板上线。`},O();return}if(!t){let l=await _t([n.liveRel]);if(l.length>0){o.conflict={title:`上线 team/${e} 前发现外部改动`,message:"运行文件在面板外被修改过（可能来自 git pull 或其他编辑器）。继续会用模板内容覆盖它。",files:l,confirmLabel:"仍要覆盖",allowReload:!1,run:()=>js(e,!0)},O();return}}try{await J.writeFile(n.liveRel,i.content),o.feedback={tone:"success",title:`已上线 team/${e}`,text:`已写入 ${n.liveRel}（来自 ${n.templateRel}）。OpenCode 热加载，立即生效。`}}catch(l){o.feedback={tone:"error",title:`上线 team/${e} 失败`,text:te(l)}}await le()}async function Bs(e=!1){let t=o.team;if(!t)return;let s=X(t).filter((a)=>!o.live[a.id]?.exists&&o.templates[a.id]?.exists),n=s.map((a)=>a.id);if(!e){let a=await _t(s.map((u)=>u.liveRel));if(a.length>0){o.conflict={title:"全部上线前发现外部改动",message:"下列运行文件在面板加载后被面板外创建或修改。继续会用模板内容覆盖它们。",files:a,confirmLabel:"仍要覆盖",allowReload:!1,run:()=>Bs(!0)},O();return}}let i=[],l=[];for(let a of n){let u=X(t).find((m)=>m.id===a),d=o.templates[a];if(!u||!d?.content){l.push(a);continue}try{await J.writeFile(u.liveRel,d.content),i.push(a)}catch{l.push(a)}}if(l.length>0)o.feedback={tone:"error",title:`上线完成 ${i.length} 个，失败 ${l.length} 个`,text:l.join("、")};else o.feedback={tone:"success",title:`已上线 ${i.length} 个 bot`,text:`${i.map((a)=>`team/${a}`).join("、")} → ${Rt}/。OpenCode 热加载，立即生效。`};await le()}function qn(){o.draft=o.team?Me(o.selected):null,o.dirty=!1,o.dirtyDuties=[],O()}async function Vs(e=!1){let{team:t,draft:s}=o;if(!t||!s||o.saving)return;let i=X(t).find((S)=>S.id===s.id);if(!i)return;if(s.title.trim()===""){o.feedback={tone:"error",title:"保存失败",text:"标题不能为空。"},O();return}let l=Fs(s),a=JSON.parse(JSON.stringify(t)),u=s.model.trim()||void 0;if(s.id==="orchestrator")a.orchestrator.title=s.title,a.orchestrator.model=u,a.orchestrator.duty=s.duty,a.orchestrator.duties=s.duties.slice(),a.orchestrator.boundaries=s.boundaries.slice(),a.orchestrator.rules=s.rules.slice(),a.orchestrator.fallback=s.fallback;else{let S=a.roles.find((G)=>G.id===s.id);if(!S)return;S.title=s.title,S.mode=s.mode,S.model=u,S.duty=s.duty,S.duties=s.duties.slice(),S.boundaries=s.boundaries.slice(),S.skills=s.skills.slice(),S.mcps=s.mcps.slice(),S.rules=s.rules.slice(),S.fallback=s.fallback,S.constraints=l.slice()}let d=[],m=[];for(let S of s.rules){let G=await ie(`${ve}/${S}.md`);if(G===null){m.push(S);continue}d.push(Oe(S,G))}let p=Gs({body:s.body,duty:s.duty,duties:s.duties,boundaries:s.boundaries,rules:d}),f={description:s.description,mode:s.mode,model:s.model.trim(),permissions:St(s.mode,l,s.skills),extra:s.extraFrontmatter,body:p,meta:{role:s.id,title:s.title,skills:s.skills.slice(),mcps:s.mcps.slice(),rules:s.rules.slice(),fallback:s.fallback,template:s.templateField}},v=Is(f),E=Pe(a);if(!e){let S=await _t([i.templateRel,i.liveRel,Z]);if(S.length>0){o.conflict={title:`保存 team/${s.id} 前发现外部改动`,message:"下列文件在面板加载后被面板外修改（可能来自 git pull 或其他编辑器）。继续保存会覆盖这些改动。",files:S,confirmLabel:"覆盖（用我的）",allowReload:!0,run:()=>Vs(!0)},O();return}}o.saving=!0,O();let w=[];try{await J.writeFile(i.templateRel,v),w.push(i.templateRel),await J.writeFile(i.liveRel,v),w.push(i.liveRel),await J.writeFile(Z,E),w.push(Z),o.saving=!1,o.dirty=!1,o.feedback={tone:m.length>0?"info":"success",title:`已保存 team/${s.id}`,text:`已写入 ${w.join("、")}。OpenCode 热加载，立即生效。`+(m.length>0?` 未找到规则文件（已跳过）：${m.map((S)=>`${ve}/${S}.md`).join("、")}。`:"")},await le()}catch(S){o.saving=!1,o.feedback={tone:"error",title:`保存 team/${s.id} 失败${w.length>0?`（已写入：${w.join("、")}）`:""}`,text:te(S)},O()}}async function Wn(){let{team:e,upgradePlan:t}=o;if(!e||!t||o.loading)return;let s=t.items.filter((l)=>o.upgradeSelected[l.id]&&(l.status==="added"||l.status==="changed")).map((l)=>l.id);if(s.length===0){o.feedback={tone:"info",title:"未勾选要采纳的项目",text:"勾选新增或变更的项目后再升级；只想更新版本号可点「仅更新版本号」。"},O();return}let n=we(e.project.name||qe(o.directory)),i=Hs(e,n,s);o.loading=!0,O();try{for(let l of i.files)await J.writeFile(l.rel,l.content);o.loading=!1,o.upgradeOpen=!1,await le(),o.feedback={tone:"success",title:"已升级默认团队",text:`已采纳 ${s.length} 项，写入 ${i.files.length} 个文件（v${t.fromVersion} → v${t.toVersion}）。`},O()}catch(l){o.loading=!1,o.feedback={tone:"error",title:"升级默认团队失败",text:te(l)},O()}}async function Xn(){let e=o.team;if(!e||o.loading)return;let t=JSON.parse(JSON.stringify(e));t.version=oe,o.loading=!0,O();try{await J.writeFile(Z,Pe(t)),o.loading=!1,o.upgradeOpen=!1,await le(),o.feedback={tone:"success",title:"已更新默认团队版本号",text:`version → ${oe}，未改动其他文件。`},O()}catch(s){o.loading=!1,o.feedback={tone:"error",title:"更新版本号失败",text:te(s)},O()}}function ge(e,t,s=""){return`<div class="empty"><strong>${g(e)}</strong><div class="hint">${t}</div>${s}</div>`}function Jn(e,t,s){let n=!!o.live[e.id]?.exists,i=!!o.templates[e.id]?.exists,l=o.live[e.id]?.content??"",a=o.templates[e.id]?.content??"",u=n&&i&&l.trim()===a.trim(),d=jn(e),m=d.fallback||t.fallback_policy.default||"orchestrator",p=(t.fallback_policy.marker||"本次降级：缺 {role} → {fallback}").replaceAll("{role}",e.id).replaceAll("{fallback}",m),f=d.skills.length>0?d.skills.map((y)=>`<span class="chip">${g(y)}</span>`).join(""):'<span class="muted small">—</span>',v=d.mcps.length>0?d.mcps.map((y)=>`<span class="chip">${g(y)}</span>`).join(""):'<span class="muted small">—</span>',E=d.rules.length>0?d.rules.map((y)=>`<span class="chip">${g(y)}</span>`).join(""):'<span class="muted small">—</span>',w=d.model?`<span class="chip tag-fallback" title="${g(d.model)}">${g(d.model.split("/").pop()||d.model)}</span>`:'<span class="chip" title="未设置，继承全局默认模型">继承默认</span>',S=e.duties.length>0?`<ul class="notes duty-list">${e.duties.map((y)=>`<li>${g(y)}</li>`).join("")}</ul>`:"",G=e.boundaries.length>0?`<div class="meta-row"><span class="label">边界</span><span class="chips">${e.boundaries.map((y)=>`<span class="chip tag-info">${g(y)}</span>`).join("")}</span></div>`:"",V=e.constraints.length>0?e.constraints.map((y)=>`<span class="chip tag-info" title="${g(Be[y]??y)}">${g(y)}</span>`).join(""):"",F=!i?`无模板（缺 ${e.templateRel}）`:u?"模板与运行文件一致":n?"模板与运行文件不一致":"模板已就绪，尚未上线";return`<article class="card ${s?"chief":""} ${n?"":"missing"}">
    <div class="card-head">
      <div class="bot-name"><strong>${g(d.title)}</strong><code>${g(e.agentId)}</code></div>
      <span class="badge ${n?"ok":"warn"}">${n?"在岗":"缺员"}</span>
    </div>
    <p class="duty">${g(e.duty)}</p>
    ${S}
    <div class="meta-row"><span class="label">模型</span><span class="chips">${w}</span></div>
    <div class="meta-row"><span class="label">技能</span><span class="chips">${f}</span></div>
    <div class="meta-row"><span class="label">MCP</span><span class="chips">${v}</span></div>
    <div class="meta-row"><span class="label">规则</span><span class="chips">${E}</span></div>
    <div class="meta-row"><span class="label">兜底</span><span class="chip tag-fallback">${g(m)}</span></div>
    ${G}
    ${V?`<div class="meta-row"><span class="label">约束</span><span class="chips">${V}</span></div>`:""}
    ${n?"":`<div class="degrade">${g(p)}</div>`}
    <div class="meta-row small muted">${g(F)}</div>
    <div class="card-actions">
      <button class="btn small" data-action="select-bot" data-id="${g(e.id)}">编辑</button>
      ${!n&&i?`<button class="btn small primary" data-action="materialize" data-id="${g(e.id)}">从模板上线</button>`:""}
      ${n&&i&&!u?`<button class="btn small" data-action="materialize" data-id="${g(e.id)}">以模板为准同步</button>`:""}
    </div>
  </article>`}var Kn={added:"新增",changed:"有变更",custom:"自定义（保留）",unchanged:"已是最新"},zn=(e)=>{if(e.kind==="config"||e.id==="@config")return"team.yaml";if(e.kind==="rule")return`${ve}/${e.id.replace(/^rule\//,"")}.md`;if(e.kind==="deploy"||e.id==="@deploy")return".ocgi/deploy.yaml";return`team/${e.id}`};function Yn(e){let t=e.status==="added"||e.status==="changed",s=!!o.upgradeSelected[e.id],n=!!o.upgradePreview[e.id],i=e.status==="added"?"ok":e.status==="changed"?"warn":"muted";return`<div class="upgrade-row">
    <div class="upgrade-head">
      <label class="upgrade-check">
        <input type="checkbox" data-action="toggle-upgrade-item" data-key="${g(e.id)}" ${s?"checked":""} ${t?"":"disabled"} />
        <strong>${g(e.title)}</strong>
        <code>${g(zn(e))}</code>
        <span class="badge ${i}">${Kn[e.status]}</span>
      </label>
      <button type="button" class="btn small" data-action="upgrade-preview" data-key="${g(e.id)}">${n?"收起对比":"查看对比"}</button>
    </div>
    ${n?`<div class="upgrade-diff">
      <div><div class="muted small">项目现状</div><pre>${g(e.projectText??"（缺失）")}</pre></div>
      <div><div class="muted small">新默认</div><pre>${g(e.scaffoldText??"—")}</pre></div>
    </div>`:""}
  </div>`}function Qn(e){let t=e.items.filter((i)=>i.status!=="unchanged"),s=t.length>0?t.map((i)=>Yn(i)).join(""):'<div class="muted small">各角色模板与名册内容已是最新，只是版本号落后；点「仅更新版本号」即可。</div>',n=e.items.filter((i)=>o.upgradeSelected[i.id]&&(i.status==="added"||i.status==="changed")).length;return`<div class="section upgrade-panel">
    <div class="section-head">
      <div>
        <h2>升级默认团队（v${e.fromVersion} → v${e.toVersion}）</h2>
        <div class="hint">勾选要采纳的新默认内容（写模板 + 运行文件 + 名册）；未勾选的保持项目现状，自定义角色不会被删除。</div>
      </div>
    </div>
    ${s}
    <div class="card-actions">
      <button class="btn primary" data-action="upgrade-apply" ${n===0||o.loading?"disabled":""}>升级所选（${n}）</button>
      <button class="btn" data-action="upgrade-bump" ${o.loading?"disabled":""}>仅更新版本号</button>
      <button class="btn" data-action="upgrade-cancel" ${o.loading?"disabled":""}>收起</button>
    </div>
  </div>`}function Zn(){let e=o.conflict;if(!e)return"";return`<div class="banner warn">
    <span class="icon">!</span>
    <div class="conflict-body">
      <strong>${g(e.title)}</strong>
      <div class="small">${g(e.message)}</div>
      <ul class="notes">${e.files.map((t)=>`<li><code>${g(t)}</code></li>`).join("")}</ul>
      <div class="card-actions">
        <button class="btn primary" data-action="conflict-confirm">${g(e.confirmLabel)}</button>
        ${e.allowReload?'<button class="btn" data-action="conflict-reload">重新加载（丢弃我的编辑）</button>':""}
        <button class="btn" data-action="conflict-cancel">取消</button>
      </div>
    </div>
  </div>`}function eo(){if(!o.hasHost)return ge("未连接 OpenChamber 宿主","在 OpenChamber 中打开本面板，Bot Studio 才能读取当前项目的 <code>.ocgi/team.yaml</code> 与资源目录。");if(o.loadError)return ge("读取失败",g(o.loadError));if(o.needProject)return ge("未打开项目","请先在 OpenChamber 中打开一个仓库，Bot Studio 会读取 <code>.ocgi/team.yaml</code>、<code>.ocgi/templates/</code> 与 <code>.opencode/agents/team/</code>。");if(o.teamError)return ge(".ocgi/team.yaml 解析失败",g(o.teamError));if(o.loading&&!o.team)return'<div class="loading">正在读取 .ocgi/team.yaml …</div>';let e=o.team;if(!e)return`<div class="empty">
      <strong>当前项目还没有 .ocgi/team.yaml</strong>
      <div class="hint">Bot Studio 读取项目根的 <code>.ocgi/</code> 约定层：<code>team.yaml</code>（名册与流程映射）、<code>templates/</code>（角色模板）、<code>rules/</code>（Bot 专属规则）、<code>deploy.yaml</code>；运行层 agent 文件在 <code>.opencode/agents/team/</code>。</div>
      <div class="hint">新项目可直接点「初始化默认团队」：一次生成主理人 + 9 个角色的 <code>.ocgi/team.yaml</code>、<code>.ocgi/deploy.yaml</code>、10 条规则 <code>.ocgi/rules/*.md</code>、10 个通用模板 <code>.ocgi/templates/*.md</code> 与 10 个运行文件 <code>.opencode/agents/team/*.md</code>（共 ${we(qe(o.directory)).files.length} 个文件），立即可用；之后在「编辑」页签按项目改技能、规则、约束与提示词。</div>
      <div class="card-actions">
        <button class="btn primary" data-action="init-default-team" ${o.loading?"disabled":""}>初始化默认团队</button>
        <button class="btn" data-action="reload" ${o.loading?"disabled":""}>重新读取</button>
      </div>
      <ol class="readme-steps">
        <li>也可手动创建 <code>.ocgi/team.yaml</code>（可复制试点仓库 ethicall_aplo 的 <code>.ocgi/</code>，分支 feat/ocgi-team）。</li>
        <li>把 10 个角色模板放进 <code>.ocgi/templates/</code>。</li>
        <li>回到「团队」页签点「从模板上线」或「全部上线」，生成运行文件 <code>.opencode/agents/team/*.md</code>。</li>
      </ol>
    </div>`;let t=X(e),s=t.filter((S)=>o.live[S.id]?.exists).length,n=t.length-s,i=t.filter((S)=>!o.live[S.id]?.exists&&o.templates[S.id]?.exists).length,l=e.project.name?`${e.project.name}${e.project.repo?`（${e.project.repo}）`:""}`:"当前项目",a=`<div class="section-head">
    <div>
      <h2>${g(l)} · 团队名册</h2>
      <div class="hint">来源：${g(Z)}（${t.length} 个角色，运行层 ${g(Rt)}/）</div>
    </div>
    <div class="summary">
      <span><strong>${s}/${t.length}</strong> 在岗</span>
      ${n>0?`<span class="badge warn">${n} 缺员</span>`:'<span class="badge ok">全员在岗</span>'}
      ${o.defaultSource?'<span class="badge ok" title="本项目是 team-studio 扩展的开发仓库">扩展默认源</span>':""}
      ${i>0?`<button class="btn small primary" data-action="materialize-all">全部上线（${i}）</button>`:""}
    </div>
  </div>`,u=o.defaultSource?`<div class="banner">
        <span class="icon">★</span>
        <div>
          <strong>扩展默认源仓库</strong>
          <div class="small">你在本项目面板里改的 bot 就是 team-studio 的内置默认值：改完把 <code>.ocgi/team.yaml</code> 的 <code>version</code> +1，再执行 <code>bun run build &amp;&amp; bun run package</code> 发布；其他项目打开面板才会收到「默认团队有新版本」提示。当前内置默认版本 v${oe}。</div>
        </div>
      </div>`:"",d=o.upgradePlan,m=d?`<div class="banner">
        <span class="icon">↑</span>
        <div>
          <strong>默认团队有新版本（v${d.fromVersion} → v${d.toVersion}）</strong>
          <div class="small">新增 ${d.items.filter((S)=>S.status==="added").length} 项、变更 ${d.items.filter((S)=>S.status==="changed").length} 项（角色 / 规则 / 部署配置）；逐项对比后可勾选采纳新默认值，未勾选与自定义内容保持现状。</div>
        </div>
        <button class="btn small primary banner-action" data-action="upgrade-open">${o.upgradeOpen?"收起升级":"查看升级"}</button>
      </div>`:"",p=d&&o.upgradeOpen?Qn(d):"",f=t.map((S,G)=>Jn(S,e,G===0)).join(""),v=Object.entries(e.flows).map(([S,G])=>{let V=G.steps.map((F)=>{let y=t.find((j)=>j.id===F.role||j.agentId===F.role),H=!!y&&!!o.live[y.id]?.exists,L=y?y.fallback||e.fallback_policy.default:e.fallback_policy.default,q=y?y.title:F.role,pe=y?y.id:F.role,ae=o.dirtyDuties.includes(pe);return`<li class="${H?"ok":"warn"}">
            <span class="step-role"><span>${g(q)}</span><code>${g(pe)}</code>${H?"":`<span class="badge warn">缺员 → 兜底 ${g(L)}</span>`}${ae?'<span class="badge warn" title="该角色的职责已在编辑表单中改动，保存后请核对本步骤 action">职责已改，action 可能过时</span>':""}</span>
            <span class="action">${g(F.action)}</span>
          </li>`}).join("");return`<div class="flow-card">
        <div class="flow-head"><strong>${g(G.label||S)}</strong><code>${g(G.command)}</code><span class="muted small">issue_type 前缀「${g(G.issue_type_prefix)}」</span></div>
        <ol class="steps">${V||'<li class="warn"><span class="action">未定义步骤</span></li>'}</ol>
      </div>`}).join(""),E=e.fallback_policy,w=Object.entries(e.conventions).map(([S,G])=>`<dt>${g($n[S]??S)}</dt><dd>${g(G)}</dd>`).join("");return`<div class="section">${a}${u}${m}
      <div class="section-title">主理人与子 bot（roster 校验：运行文件存在 = 在岗，否则按兜底降级）</div>
      <div class="grid">${f}</div>
    </div>${p}
    <div class="section">
      <div class="section-head"><div><h2>流程映射（flows）</h2><div class="hint">每条流程按顺序列出承办角色；缺员步骤标注兜底执行者。</div></div></div>
      <div class="flow-grid">${v||'<span class="muted small">未定义 flows</span>'}</div>
    </div>
    <div class="section">
      <div class="section-head"><div><h2>缺员兜底（fallback_policy）</h2></div></div>
      <dl class="kv">
        <dt>降级行模板</dt><dd><code>${g(E.marker)}</code></dd>
        <dt>默认兜底</dt><dd><code>${g(E.default)}</code></dd>
      </dl>
      ${E.notes.length>0?`<ul class="notes">${E.notes.map((S)=>`<li>${g(S)}</li>`).join("")}</ul>`:""}
    </div>
    ${w?`<div class="section">
      <div class="section-head"><div><h2>团队约定（conventions）</h2></div></div>
      <dl class="kv">${w}</dl>
    </div>`:""}`}function to(){let e=o.team;if(!e||!o.draft){if(o.loading)return'<div class="loading">正在读取 …</div>';return ge("没有可编辑的团队","先在项目根放好 <code>.ocgi/team.yaml</code> 与 <code>.ocgi/templates/</code>，再回到「编辑」页签。")}let t=o.draft,s=X(e),n=s.find((y)=>y.id===t.id),i=o.catalog,l=Ce([...i?.skills.map((y)=>y.name)??[],...t.skills]),a=Ce([...i?.mcps.map((y)=>y.name)??[],...t.mcps]),u=Ce([...i?.rules.map((y)=>y.name)??[],...t.rules]),d=Fs(t),m=St(t.mode,d,t.skills),p=Ce([...Nn,...s.map((y)=>y.fallback).filter(Boolean),t.fallback]),f=Ce([...i?.model?[i.model]:[],...i?.models??[],...Dn,...t.model?[t.model]:[]]),v=s.map((y)=>`<button type="button" class="pick ${y.id===t.id?"on":""}" data-action="select-bot" data-id="${g(y.id)}">${g(y.title)}<small>team/${g(y.id)}</small></button>`).join(""),E=l.map((y)=>{let H=t.skills.includes(y),L=i?.skills.find((q)=>q.name===y)?.source;return`<button type="button" class="chip ${H?"on":""}" data-action="toggle-skill" data-key="${g(y)}" aria-pressed="${H}">${g(y)}${L?`<span class="src">${L==="project"?"项目":"全局"}</span>`:""}</button>`}).join(""),w=a.map((y)=>{let H=t.mcps.includes(y),L=i?.mcps.find((q)=>q.name===y);return`<button type="button" class="chip ${H?"on":""}" data-action="toggle-mcp" data-key="${g(y)}" aria-pressed="${H}">${g(y)}${L?.type?`<span class="src">${g(L.type)}</span>`:""}</button>`}).join(""),S=u.map((y)=>{let H=t.rules.includes(y),L=i?.rules.find((q)=>q.name===y);return`<button type="button" class="chip ${H?"on":""}" data-action="toggle-rule" data-key="${g(y)}" aria-pressed="${H}" title="${g(L?L.title:"规则文件缺失")}">${g(y)}${L?"":'<span class="src">缺失</span>'}</button>`}).join(""),G=(y,H,L,q)=>{let pe=L.map((ae,j)=>`<div class="list-item">
          <input class="input" data-field="${y}" data-index="${j}" value="${g(ae)}" placeholder="${g(q)}" />
          <button type="button" class="btn small" data-action="move-item" data-dir="-1" data-list="${y}" data-index="${j}" ${j===0?"disabled":""} title="上移">↑</button>
          <button type="button" class="btn small" data-action="move-item" data-dir="1" data-list="${y}" data-index="${j}" ${j===L.length-1?"disabled":""} title="下移">↓</button>
          <button type="button" class="btn small" data-action="remove-item" data-list="${y}" data-index="${j}" title="删除">×</button>
        </div>`).join("");return`<div class="field"><span class="label">${g(H)}</span><div class="control">
          <div class="list-editor">${pe||'<span class="muted small">暂无条目</span>'}</div>
          <button type="button" class="btn small" data-action="add-item" data-list="${y}">+ 添加条目</button>
        </div></div>`},V=m.length>0?m.map((y)=>`<span class="chip ${y.effect==="deny"?"tag-err":y.effect==="ask"?"tag-fallback":y.effect==="allow"?"tag-success":"tag-info"}">${g(y.action)} ${g(y.resource)} ${g(y.effect)}</span>`).join(""):'<span class="muted small">无权限规则</span>',F=t.extraConstraints.map((y)=>`<span class="chip tag-info" title="未识别的约束，原样保留">${g(y)}</span>`).join("");return`<div class="section">
      <div class="section-head">
        <div>
          <h2>编辑 bot</h2>
          <div class="hint">选一个 bot，改完点保存：同时写回角色模板、运行文件与 .ocgi/team.yaml。OpenCode 热加载，无需重启。</div>
        </div>
      </div>
      <div class="bot-picker">${v}</div>
    </div>
    <div class="section">
      <div class="form">
        <div class="section-title">基本信息</div>
        <div class="field"><label for="f-title">标题</label><div class="control">
          <input id="f-title" class="input" data-field="title" value="${g(t.title)}" />
        </div></div>
        <div class="field"><span class="label">角色标识</span><div class="control">
          <div class="chips">
            <span class="chip">${g(t.id)}</span>
            <span class="chip">team/${g(t.id)}</span>
            <span class="chip ${t.existsLive?"tag-success":"tag-fallback"}">${t.existsLive?"运行文件已存在":"尚无运行文件"}</span>
            <span class="chip ${t.existsTemplate?"tag-success":"tag-fallback"}">${t.existsTemplate?"模板已存在":"尚无模板"}</span>
          </div>
        </div></div>
        <div class="field"><label for="f-mode">模式（mode）</label><div class="control">
          <select id="f-mode" class="input" data-field="mode">
            <option value="primary" ${t.mode==="primary"?"selected":""}>primary（主代理，可被会话直接选择）</option>
            <option value="subagent" ${t.mode==="subagent"?"selected":""}>subagent（子代理，由主理人分派）</option>
            <option value="all" ${t.mode==="all"?"selected":""}>all</option>
          </select>
        </div></div>
        <div class="field"><label for="f-model">模型（model）</label><div class="control">
          <input id="f-model" class="input" list="model-options" data-field="model" value="${g(t.model)}" placeholder="留空 = 继承全局默认" />
          <datalist id="model-options">${f.map((y)=>`<option value="${g(y)}"></option>`).join("")}</datalist>
          <span class="muted small">格式 providerID/modelID[#variant]（如 magpie/auto/glm-5.3）。留空 = 继承全局默认（当前：${g(i?.model||"未设置")}）。写入 team.yaml 与 frontmatter 的 model 行。</span>
        </div></div>
        <div class="field"><label for="f-desc">描述（description）</label><div class="control">
          <textarea id="f-desc" class="input" rows="3" data-field="description">${g(t.description)}</textarea>
        </div></div>
        <div class="field"><label for="f-duty">职责（duty）</label><div class="control">
          <textarea id="f-duty" class="input" rows="3" data-field="duty">${g(t.duty)}</textarea>
          <span class="muted small">一句话定位，写入 .ocgi/team.yaml 的角色职责，面板卡片与主理人开场白读取它。</span>
        </div></div>
        ${G("duties","细分职责（duties）",t.duties,"一条细分职责，如：按 tdd 补测试用例")}
        ${G("boundaries","边界（boundaries）",t.boundaries,"一条边界，如：只改测试目录")}

        <div class="section-title">能力与兜底</div>
        <div class="field"><span class="label">技能（skills）</span><div class="control">
          <div class="chips">${E||'<span class="muted small">资源目录里没有可用技能</span>'}</div>
          <span class="muted small">勾选的技能写入 bot-meta，并在开启「仅放行本角色技能」或「仅改测试」时生成 skill allow 权限。</span>
        </div></div>
        <div class="field"><span class="label">MCP 服务</span><div class="control">
          <div class="chips">${w||'<span class="muted small">opencode.json 中未配置 MCP 服务</span>'}</div>
        </div></div>
        <div class="field"><span class="label">规则（rules）</span><div class="control">
          <div class="chips">${S||'<span class="muted small">.ocgi/rules/ 中没有可用规则</span>'}</div>
          <span class="muted small">勾选的规则写入 team.yaml 与 bot-meta；保存时按 .ocgi/rules/&lt;id&gt;.md 内联进 body 的「规则」段。</span>
        </div></div>
        <div class="field"><label for="f-fallback">缺员兜底</label><div class="control">
          <input id="f-fallback" class="input" list="fallback-options" data-field="fallback" value="${g(t.fallback)}" />
          <datalist id="fallback-options">${p.map((y)=>`<option value="${g(y)}"></option>`).join("")}</datalist>
          <span class="muted small">缺员时由谁顶上（orchestrator / build / wizard / oracle+code-review 等）。</span>
        </div></div>

        <div class="section-title">约束与权限</div>
        <div class="field"><label for="f-edit">代码编辑权限</label><div class="control">
          <select id="f-edit" class="input" data-field="editPolicy">
            ${Mn.map((y)=>`<option value="${y.value}" ${t.editPolicy===y.value?"selected":""}>${g(y.label)}</option>`).join("")}
          </select>
        </div></div>
        <div class="field"><span class="label">其他约束</span><div class="control">
          <div class="chips">
            <button type="button" class="chip ${t.shellAsk?"on":""}" data-action="toggle-constraint" data-key="shell-ask" aria-pressed="${t.shellAsk}">${g(Be["shell-ask"])}</button>
            <button type="button" class="chip ${t.allowOwnSkill?"on":""}" data-action="toggle-constraint" data-key="allow-own-skill" aria-pressed="${t.allowOwnSkill}">${g(Be["allow-own-skill"])}</button>
            ${F}
          </div>
          <span class="muted small">约束写入 team.yaml 的 constraints，并据此推导 frontmatter 的 permissions。</span>
        </div></div>
        <div class="field"><span class="label">派生权限预览</span><div class="control">
          <div class="perm-preview">${V}</div>
          <span class="muted small">按约束与技能自动生成（规则从上往下，末条匹配生效，宽规则在前）。保存时写入 frontmatter。</span>
        </div></div>

        <div class="section-title">系统提示词</div>
        <div class="field"><label for="f-body">body（Markdown）</label><div class="control">
          <textarea id="f-body" class="input mono" rows="16" data-field="body" spellcheck="false">${g(t.body)}</textarea>
          <span class="muted small">frontmatter 之后、bot-meta 注释之前的全部内容，即该 bot 的系统提示词。其中「## 职责」「## 边界」「## 规则」三段由上方表单生成，保存时会按表单内容重新生成（手改这三段会被覆盖）；其余段（工作方式等）手改保留。</span>
        </div></div>
      </div>
      <div class="editor-actions">
        <button class="btn primary" data-action="save-draft" ${o.saving?"disabled":""}>${o.saving?"保存中…":"保存"}</button>
        <button class="btn" data-action="reset-draft" ${o.saving?"disabled":""}>重置</button>
        ${o.dirty?'<span class="badge warn">有未保存修改</span>':'<span class="badge muted">与磁盘一致</span>'}
        <span class="where">保存写入：<code>${g(n?.templateRel??"")}</code> · <code>${g(n?.liveRel??"")}</code> · <code>${g(Z)}</code></span>
      </div>
    </div>`}function so(){if(!o.hasHost)return ge("未连接 OpenChamber 宿主","在 OpenChamber 中打开本面板，Bot Studio 才能读取 <code>~/.config/opencode</code> 下的资源目录。");let e=o.catalog;if(!e)return o.loading?'<div class="loading">正在读取资源目录 …</div>':ge("资源目录不可用","无法读取 ~/.config/opencode 与项目 .opencode。");let t=o.team,s=(p,f)=>{if(!t)return[];let v=t.roles.filter((E)=>E[p].includes(f)).map((E)=>E.id);if(p==="rules"&&t.orchestrator.rules.includes(f))return["orchestrator",...v];return v},i=[...e.skills].sort((p,f)=>p.source===f.source?p.name.localeCompare(f.name):p.source==="project"?-1:1).map((p)=>{let f=s("skills",p.name),v=f.length>0?`用于：${f.join("、")}`:"未绑定到团队角色";return`<span class="chip" title="${g(v)}">${g(p.name)}<span class="src">${p.source==="project"?"项目":"全局"}</span>${f.length>0?`<span class="src">· ${f.length} 角色</span>`:""}</span>`}).join(""),l=e.mcps.map((p)=>{let f=s("mcps",p.name);return`<div class="agent-row"><strong>${g(p.name)}</strong>${p.type?`<span class="chip">${g(p.type)}</span>`:""}${f.length>0?f.map((v)=>`<span class="chip tag-success">${g(v)}</span>`).join(""):'<span class="muted small">未绑定到角色</span>'}</div>`}).join(""),a=[...e.rules].sort((p,f)=>p.name.localeCompare(f.name)).map((p)=>{let f=s("rules",p.name);return`<div class="agent-row"><strong>${g(p.name)}</strong><span class="chip">${g(p.title)}</span>${f.length>0?f.map((v)=>`<span class="chip tag-success">${g(v)}</span>`).join(""):'<span class="muted small">未绑定到角色</span>'}</div>`}).join(""),u=t?X(t).filter((p)=>o.live[p.id]?.exists).map((p)=>({name:p.agentId,source:"team",mode:p.mode,description:p.duty})):[],d=[...e.agents,...u].map((p)=>{let f=p.source==="team"?"项目 team":p.source==="project"?"项目":"全局";return`<div class="agent-row"><strong>${g(p.name)}</strong><span class="chip">${f}</span>${p.mode?`<span class="badge muted">${g(p.mode)}</span>`:""}${p.description?`<span class="desc">${g(p.description)}</span>`:""}</div>`}).join("");return`${e.errors.length>0?`<div class="banner warn"><span class="icon">!</span><div><strong>资源目录读取时有提示</strong>${e.errors.map((p)=>`<div class="small">${g(p)}</div>`).join("")}</div></div>`:""}
    <div class="section">
      <div class="section-head"><div><h2>资源目录</h2><div class="hint">来自 ~/.config/opencode（全局）、项目 .opencode（项目）与项目 .ocgi/rules/（Bot 专属规则），以及 team.yaml 已绑定的角色。编辑页签的勾选项就是这里的技能、MCP 与规则。</div></div></div>
      <dl class="kv">
        <dt>默认模型</dt><dd>${e.model?`<code>${g(e.model)}</code>`:'<span class="muted small">opencode.json 未设置 model</span>'}</dd>
        <dt>可用模型</dt><dd>${e.models.length>0?e.models.map((p)=>`<code>${g(p)}</code>`).join(" "):'<span class="muted small">opencode.json 未声明 providers.*.models</span>'}</dd>
      </dl>
    </div>
    <div class="section">
      <div class="section-head"><div><h2>MCP 服务 <span class="muted small">${e.mcps.length}</span></h2><div class="hint">来自 opencode.json 的 mcp.servers；右侧是已绑定它的团队角色。</div></div></div>
      <div class="agent-list">${l||'<span class="muted small">未配置 MCP 服务（opencode.json 的 mcp.servers）</span>'}</div>
    </div>
    <div class="section">
      <div class="section-head"><div><h2>技能 <span class="muted small">${e.skills.length}</span></h2><div class="hint">全局 ~/.config/opencode/skills 与项目 .opencode/skills；悬停看绑定了哪些角色。</div></div></div>
      <div class="chips">${i||'<span class="muted small">没有发现技能目录</span>'}</div>
    </div>
    <div class="section">
      <div class="section-head"><div><h2>规则（rules）<span class="muted small">${e.rules.length}</span></h2><div class="hint">项目 .ocgi/rules/*.md（Bot 专属规则，保存时内联进 agent body；全员公约仍写在 AGENTS.md）。右侧是引用了它的角色。</div></div></div>
      <div class="agent-list">${a||'<span class="muted small">没有发现规则文件（.ocgi/rules/*.md）</span>'}</div>
    </div>
    <div class="section">
      <div class="section-head"><div><h2>子代理 agents <span class="muted small">${e.agents.length+u.length}</span></h2><div class="hint">全局 ~/.config/opencode/agents、项目 .opencode/agents，以及在岗的团队 bot（team/*）。</div></div></div>
      <div class="agent-list">${d||'<span class="muted small">没有发现 agent 文件</span>'}</div>
    </div>`}function O(){let e=o.tab==="team"?eo():o.tab==="editor"?to():so(),t=Gn.map((i)=>{let l=i.key==="editor"?`<span class="dot ${o.dirty?"on":""}" data-dirty-dot></span>`:"";return`<button class="tab ${o.tab===i.key?"active":""}" data-tab="${i.key}" role="tab" aria-selected="${o.tab===i.key}"><span class="key">${i.keyLabel}</span>${i.label}${l}</button>`}).join(""),s=o.feedback?`<div class="banner ${o.feedback.tone==="success"?"success":o.feedback.tone==="error"?"error":""}">
        <span class="icon">${o.feedback.tone==="success"?"✓":o.feedback.tone==="error"?"!":"i"}</span>
        <div><strong>${g(o.feedback.title)}</strong>${o.feedback.text?`<div class="small">${g(o.feedback.text)}</div>`:""}</div>
        <button class="close" data-action="dismiss-feedback" aria-label="关闭提示">×</button>
      </div>`:"",n=o.team?`${o.team.project.name||"当前项目"} · .ocgi 约定层 · 运行层 ${Rt}/`:".ocgi 约定层 · 主理人团队";Ne.innerHTML=`<div class="topbar">
      <div class="brand">
        <div class="brand-mark">B</div>
        <div>
          <h1>Bot Studio · 主理人团队</h1>
          <div class="subtitle">${g(n)}</div>
        </div>
      </div>
      <div class="top-actions">
        <span class="pill ${o.team?"live":""}">${o.team?"已读取 ":""}${g(Z)}</span>
        <button class="btn" data-action="reload" ${o.loading?"disabled":""}>刷新</button>
      </div>
    </div>
    <div class="tabs" role="tablist">${t}</div>
    ${s}
    <main class="main">${Zn()}${e}</main>`}function bt(e,t){return e.includes(t)?e.filter((s)=>s!==t):[...e,t]}Ne.addEventListener("click",(e)=>{let t=e.target?.closest("[data-action], [data-tab]");if(!t)return;let s=t.getAttribute("data-tab");if(s==="team"||s==="editor"||s==="catalog"){Bn(s);return}let n=t.getAttribute("data-action");if(!n)return;let i=t.getAttribute("data-id")??"",l=t.getAttribute("data-key")??"",a=o.draft;switch(n){case"init-default-team":Fn();break;case"reload":le().catch((u)=>{o.loading=!1,o.loadError=te(u),O()});break;case"dismiss-feedback":o.feedback=null,O();break;case"select-bot":if(i)Vn(i);break;case"materialize":if(i)js(i);break;case"materialize-all":Bs();break;case"upgrade-open":{if(o.upgradeOpen=!o.upgradeOpen,o.upgradeOpen&&o.upgradePlan){let u={};for(let d of o.upgradePlan.items)if(d.defaultAdopt)u[d.id]=!0;o.upgradeSelected=u,o.upgradePreview={}}O();break}case"upgrade-cancel":o.upgradeOpen=!1,O();break;case"toggle-upgrade-item":if(l)o.upgradeSelected[l]=!o.upgradeSelected[l],O();break;case"upgrade-preview":if(l)o.upgradePreview[l]=!o.upgradePreview[l],O();break;case"upgrade-apply":Wn();break;case"upgrade-bump":Xn();break;case"conflict-confirm":{let u=o.conflict?.run;if(o.conflict=null,u)u();break}case"conflict-cancel":o.conflict=null,O();break;case"conflict-reload":o.conflict=null,o.dirty=!1,le().catch((u)=>{o.loading=!1,o.loadError=te(u),O()});break;case"reset-draft":qn();break;case"save-draft":Vs();break;case"toggle-skill":if(a&&l)a.skills=bt(a.skills,l),re(),O();break;case"toggle-mcp":if(a&&l)a.mcps=bt(a.mcps,l),re(),O();break;case"toggle-rule":if(a&&l)a.rules=bt(a.rules,l),re(),O();break;case"add-item":{let u=t.getAttribute("data-list");if(a&&(u==="duties"||u==="boundaries"))a[u].push(""),Ve(a.id),re(),O();break}case"remove-item":{let u=t.getAttribute("data-list"),d=Number(t.getAttribute("data-index"));if(a&&(u==="duties"||u==="boundaries")&&Number.isInteger(d))a[u].splice(d,1),Ve(a.id),re(),O();break}case"move-item":{let u=t.getAttribute("data-list"),d=Number(t.getAttribute("data-index")),m=Number(t.getAttribute("data-dir"));if(a&&(u==="duties"||u==="boundaries")&&Number.isInteger(d)){let p=a[u],f=d+m;if(f>=0&&f<p.length)[p[d],p[f]]=[p[f],p[d]],Ve(a.id),re(),O()}break}case"toggle-constraint":if(a){if(l==="shell-ask")a.shellAsk=!a.shellAsk;else if(l==="allow-own-skill")a.allowOwnSkill=!a.allowOwnSkill;else return;re(),O()}break;default:break}});Ne.addEventListener("input",(e)=>{let t=e.target;if(!t)return;let s=t.getAttribute("data-field"),n=o.draft;if(!s||!n)return;let i=t instanceof HTMLInputElement||t instanceof HTMLTextAreaElement?t.value:"";if(s==="duties"||s==="boundaries"){let l=Number(t.getAttribute("data-index"));if(Number.isInteger(l)&&l>=0&&l<n[s].length)n[s][l]=i,Ve(n.id),re();return}if(s==="title")n.title=i;else if(s==="model")n.model=i;else if(s==="description")n.description=i;else if(s==="duty")n.duty=i;else if(s==="fallback")n.fallback=i;else if(s==="body")n.body=i;else return;re()});Ne.addEventListener("change",(e)=>{let t=e.target;if(!t)return;let s=t.getAttribute("data-field"),n=o.draft;if(!s||!n)return;let i=t instanceof HTMLSelectElement?t.value:"";if(s==="mode")n.mode=i,re(),O();else if(s==="editPolicy"){if(i==="edit"||i==="deny-edit"||i==="edit-tests-only")n.editPolicy=i,re(),O()}});function Et(e){if(o.booted)return;if(e)try{ut(e,document.documentElement)}catch{}if(o.hasHost=e!==null,e)o.directory=e.directory??null;o.booted=!0,O(),le().catch((t)=>{o.loading=!1,o.loadError=te(t),O()})}J.onReady((e)=>{if(e.surface==="background")return;Et(e)});J.onDirectory?.((e)=>{if(!o.booted)return;if(e===o.directory)return;o.directory=e,o.selected="orchestrator",o.dirty=!1,o.feedback=null,le().catch((t)=>{o.loading=!1,o.loadError=te(t),O()})});if(window.parent===window)Et(null);else setTimeout(()=>{if(!o.booted)Et(null)},400);})();
