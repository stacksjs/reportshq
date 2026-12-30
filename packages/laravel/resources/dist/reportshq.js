var je=globalThis.HTMLElement||class{},De=(t)=>String(t??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;"),ce=(t,e)=>{let r=e.trim().split(".");if(r[0]==="this")r.shift();if(!r.length)return t;let a=r.shift(),c=t._values&&Object.prototype.hasOwnProperty.call(t._values,a)?t._values[a]:t[a];for(let b of r)c=c?.[b];return typeof c==="function"?c.call(t):c},Ne=(t,e,r)=>{if(t===null)return e==="boolean"?!1:r;if(e==="boolean")return t!=="false"&&t!=="0";if(e==="number")return Number(t);if(e==="object"||e==="array")try{return JSON.parse(t)}catch{return r}return t},Ie=(t,e)=>{if(t==null||t===!1)return null;if(e==="boolean")return"";if(e==="object"||e==="array")return JSON.stringify(t);return String(t)},ze=(t,e)=>{if(t==null||e!=="object"&&e!=="array")return t;if(typeof structuredClone==="function")return structuredClone(t);return JSON.parse(JSON.stringify(t))},ve=(t)=>ze(t.default??{string:"",number:0,boolean:!1,object:{},array:[]}[t.type],t.type);class B extends je{static definition={};static get observedAttributes(){return this.definition.observedAttributes||[]}constructor(){super();this._values=Object.create(null),this._reflecting=!1,this._connected=!1,this._hasConnected=!1,this._initializing=!1,this._updatePending=!1,this._listeners=new Map,this._scopeStates=[],this._scopeDerived=[],this._scopeEffects=[],this._scopeSubscriptions=[],this._scopeMounts=[],this._scopeDestroys=[],this._scopeConnectionDestroys=[],this._scopeMountCleanups=[];let t=this.constructor.definition;for(let[e,r]of Object.entries(t.properties||{}))this._values[e]=ve(r);if(t.shadowMode&&this.attachShadow&&!this.shadowRoot)this._closedRoot=this.attachShadow({mode:t.shadowMode})}get updateComplete(){return this._updateComplete||Promise.resolve()}get renderRoot(){return this._closedRoot||this.shadowRoot||this}connectedCallback(){if(this._connected)return;this._connected=!0,this._initializing=!0;let t=this.constructor.definition;for(let[c,b]of Object.entries(t.properties||{})){let l=b.attribute===!1?null:b.attribute||c.replace(/[A-Z]/g,(o)=>"-"+o.toLowerCase());if(l&&this.hasAttribute?.(l))this._values[c]=Ne(this.getAttribute(l),b.type,ve(b))}for(let c of Object.keys(t.properties||{}))this._upgradeProperty(c);this._initializing=!1;let r=[...this.renderRoot.childNodes||[]].some((c)=>c.nodeType!==3||c.textContent.trim()),a=!this._hasConnected;if(!(a&&t.progressive&&r))this._render();else{if(typeof this.render==="function")this.render(we);this._upgradeDeclarativeEvents()}if(this._bindEvents(),a)this._hasConnected=!0,this.setAttribute?.("hydrated",""),this.dispatchEvent?.(new CustomEvent("stx:hydrated",{bubbles:!0,composed:!0}));this._runScopeMounts();try{this.onConnect?.()}catch(c){console.error("[stx] onConnect failed",c)}}disconnectedCallback(){this._connected=!1;try{this.onDisconnect?.()}catch(t){console.error("[stx] onDisconnect failed",t)}finally{this._disposeScopeEffects();for(let t of this._scopeSubscriptions.splice(0))try{t?.()}catch(e){console.error("[stx] scope subscription cleanup failed",e)}for(let t of[...this._scopeDestroys.splice(0),...this._scopeConnectionDestroys.splice(0),...this._scopeMountCleanups.splice(0)])try{t()}catch(e){console.error("[stx] scope cleanup failed",e)}for(let[t,e]of this._listeners)if(typeof e==="function")this.renderRoot.removeEventListener(t,e);else this.renderRoot.removeEventListener(t,e.listener,e.capture);this._listeners.clear()}}attributeChangedCallback(t,e,r){if(e===r||this._reflecting)return;let a=this.constructor.definition,c=a.attributeToProperty?.[t];if(!c)return;let b=a.properties[c],l=Ne(r,b.type,ve(b));if(!Object.is(this._values[c],l))this._values[c]=l,this.requestUpdate()}_props(){return this._values}requestUpdate(){if(!this._connected||this._initializing||this._updatePending)return this.updateComplete;return this._updatePending=!0,this._updateComplete=new Promise((t)=>{queueMicrotask(()=>{if(this._updatePending=!1,this._connected)this._render();t()})}),this._updateComplete}emit(t,e,r={}){return this.dispatchEvent(new CustomEvent(t,{detail:e,bubbles:!0,composed:!0,...r}))}_disposeScopeEffects(){for(let t of this._scopeEffects.splice(0))try{t()}catch(e){console.error("[stx] effect cleanup failed",e)}}_runScopeMounts(){for(let t of this._scopeMounts)try{let e=t();if(typeof e==="function")this._scopeMountCleanups.push(e)}catch(e){console.error("[stx] onMount failed",e)}}_emitScope(t,...e){return this.emit(t,e.length===1?e[0]:e,{cancelable:!0})}_callScopeMethod(t,e){if(!this._scopeRenderDepth&&(!this._scopeMethods||this._updatePending))this.render(we);return this._scopeMethods[t].apply(this,e)}_upgradeProperty(t){if(!Object.prototype.hasOwnProperty.call(this,t))return;let e=this[t];delete this[t],this[t]=e}_upgradeDeclarativeEvents(){for(let t of this.renderRoot.querySelectorAll?.("*")||[]){let e=t.getAttributeNames?.()||[...t.attributes||[]].filter(Boolean).map((r)=>r.name);for(let r of e){if(!r?.startsWith("@"))continue;let[a,...c]=r.slice(1).split(".");if(t.setAttribute("data-stx-on-"+a,t.getAttribute(r)),c.length)t.setAttribute("data-stx-mod-"+a,c.join(" "));t.removeAttribute(r)}}}_bindEvents(){let t=new Set(["focus","blur","mouseenter","mouseleave","scroll","load","error"]);for(let e of this.constructor.definition.eventTypes||[]){if(this._listeners.has(e))continue;let r=t.has(e),a=(c)=>{let b="[data-stx-on-"+e+"]",l=c.target?.closest?.(b);if(!l||!this.renderRoot.contains(l))return;let o=(l.getAttribute("data-stx-mod-"+e)||"").split(" ");if(o.includes("self")&&l!==c.target)return;if(o.includes("prevent"))c.preventDefault();if(o.includes("stop"))c.stopPropagation();let u=l.getAttribute("data-stx-on-"+e);if(this._handlers?.[u])this._handlers[u](c);else if(typeof this[u]==="function")this[u](c)};this.renderRoot.addEventListener(e,a,r),this._listeners.set(e,{listener:a,capture:r})}}_render(){let t=this.constructor.definition,e=this.renderRoot,r=e.activeElement||(e.contains?.(globalThis.document?.activeElement)?globalThis.document.activeElement:null),a=r?.getAttribute?.("data-key")?"data-key":r?.id?"id":"name",c=r?.getAttribute?.(a),b=a==="name"&&r?.type==="radio"?r.value:null,l=r?.selectionStart,o=r?.selectionEnd,u=Number.isInteger(l)&&Number.isInteger(o)?[l,o,r.selectionDirection]:null,x=typeof this.render==="function"?this.render(we):t.template.replace(new RegExp("\\{!!\\s*([\\w$.]+)\\s*!!\\}","g"),(m,h)=>String(ce(this,h)??"")).replace(new RegExp("\\{\\{\\s*([\\w$.]+)\\s*\\}\\}","g"),(m,h)=>De(ce(this,h)));if(t.shadowMode&&t.styles)x="<style>"+t.styles+"</style>"+x;if(e.innerHTML=x,this._applyBindings(),this._bindEvents(),c){let m=globalThis.CSS?.escape?globalThis.CSS.escape(c):c.replace(/["\\]/g,"$&"),h="["+a+'="'+m+'"]',k=b===null?e.querySelector(h):[...e.querySelectorAll(h)].find((f)=>f.type==="radio"&&f.value===b);if(k?.focus?.(),u&&Number.isInteger(k?.selectionStart)&&Number.isInteger(k?.selectionEnd)&&typeof k?.setSelectionRange==="function")k.setSelectionRange(u[0],u[1],u[2]||"none")}this.dispatchEvent?.(new CustomEvent("stx:updated",{bubbles:!1}))}_applyBindingValue(t,e,r){if(e==="class")t.className=r||"";else if(e==="style"&&r!==null&&typeof r==="object")Object.assign(t.style,r);else if(typeof r==="boolean"){if(t.toggleAttribute(e,r),e in t)t[e]=r}else if(r==null||r===!1)t.removeAttribute(e);else t.setAttribute(e,String(r))}_applyBindings(){if(Array.isArray(this._bindings)){for(let t=0;t<this._bindings.length;t++){let[e,r,a]=this._bindings[t],c=this.renderRoot.querySelector("[data-stx-bind-"+e+'="'+t+'"]');if(!c)continue;this._applyBindingValue(c,r,a)}return}for(let t of this.constructor.definition.bindings||[]){let e=this.renderRoot.querySelector("[data-stx-bind-"+t.id+"]");if(!e)continue;this._applyBindingValue(e,t.name,ce(this,t.expression))}}}var we={escape:De,raw:(t)=>String(t??""),values:(t)=>t==null?[]:t[Symbol.iterator]?t:Object.values(t),entries:(t)=>t==null?[]:Array.isArray(t)?t.entries():Object.entries(t),valueAt:ce};function U(t,e){let r=e.properties||{},a={},c=[];for(let[l,o]of Object.entries(r)){let u=o.attribute===!1?null:o.attribute||l.replace(/[A-Z]/g,(x)=>"-"+x.toLowerCase());if(u)a[u]=l,c.push(u);if(l in je.prototype){if(!u)throw TypeError('STX prop "'+l+'" overlaps the native DOM API and needs an attribute binding');continue}Object.defineProperty(t.prototype,l,{configurable:!0,enumerable:!0,get(){return this._values[l]},set(x){let m=this._values[l];if(Object.is(m,x))return;if(this._values[l]=x,o.reflect&&u&&!this._reflecting){let h=Ie(x,o.type);if(this._reflecting=!0,h===null)this.removeAttribute(u);else this.setAttribute(u,h);this._reflecting=!1}this.requestUpdate(),this.dispatchEvent?.(new CustomEvent(l+"-changed",{detail:{value:x,oldValue:m},bubbles:!0,composed:!0}))}})}t.definition={...e,attributeToProperty:a,observedAttributes:c};let b=globalThis.customElements||globalThis.window?.customElements;if(b&&!b.get(e.tag))b.define(e.tag,t);return t}var ke=5,G={width:720,height:260,top:12,right:24,bottom:26,left:56},Oe=["#6860f2","#128c7e","#d97706","#b8336a","#0284c7"],We=new Intl.NumberFormat("en-US",{maximumFractionDigits:0});function Fe(t,e,r,a){let c=e-t;if(c===0)return()=>(r+a)/2;let b=(a-r)/c;return(l)=>r+(l-t)*b}function V(t,e){if(e==="Other")return"var(--series-other, #8a8f9c)";let r=(t%ke+ke)%ke;return`var(--series-${r+1}, ${Oe[r]})`}function ie(t){if(!Number.isFinite(t))return"0";let e=Math.abs(t);if(e>=1e9)return`${(t/1e9).toFixed(1)}B`;if(e>=1e6)return`${(t/1e6).toFixed(1)}M`;if(e>=1e4)return`${(t/1000).toFixed(1)}k`;if(e>=1000)return We.format(Math.round(t));if(Number.isInteger(t))return String(t);return t.toFixed(2)}function Ce(t,e="USD"){let r=Number.isFinite(t)?t:0,a=typeof e==="string"&&/^[A-Z]{3}$/i.test(e.trim())?e.trim().toUpperCase():"USD";try{return new Intl.NumberFormat("en-US",{style:"currency",currency:a,maximumFractionDigits:Math.abs(r)>=1000?0:2}).format(r)}catch{return`${ie(r)} ${a}`}}function He(t,e="USD"){let r=Number.isFinite(t)?t:0,a=typeof e==="string"&&/^[A-Z]{3}$/i.test(e.trim())?e.trim().toUpperCase():"USD";if(Math.abs(r)<1e4)return Ce(r,a);try{return new Intl.NumberFormat("en-US",{style:"currency",currency:a,notation:"compact",maximumFractionDigits:1}).format(r)}catch{return`${ie(r)} ${a}`}}function ne(t){let r=(Number.isFinite(t)?t:0)*100,a=Math.abs(r)>=100||Number.isInteger(r)?0:1;return`${r.toFixed(a)}%`}function P(t,e="number",r="USD"){if(e==="currency")return Ce(t,r);if(e==="percent")return ne(t);return ie(t)}function J(t,e="number",r="USD"){if(e==="currency")return He(t,r);if(e==="percent")return ne(t);return ie(t)}function Le(t){if(t===null||!Number.isFinite(t))return"-";let e=t*100,r=Math.abs(e)>=100?Math.round(e):Math.round(e*10)/10;if(Object.is(r,-0)||r===0)return"0%";return`${r>0?"+":""}${r}%`}function Q(t){let e=Array.isArray(t?.series)?t.series:[];if(e.length<=1)return t;if(e.every((u)=>Array.isArray(u?.points)&&u.points.length<=1))return t;let a=new Set,c=!1,b=null;for(let u of e){let m=(Array.isArray(u?.points)?u.points:[]).map((h)=>String(h?.t??""));if(b===null)b=m;else if(m.length!==b.length||m.some((h,k)=>h!==b[k]))c=!0;for(let h of m)if(h!=="")a.add(h)}if(!c||a.size===0)return t;let l=[...a].sort(),o=e.map((u)=>{let x=new Map;for(let m of Array.isArray(u?.points)?u.points:[]){let h=String(m?.t??"");if(h!=="")x.set(h,m.value)}return{...u,points:l.map((m)=>({t:m,value:x.has(m)?x.get(m):Number.NaN}))}});return{...t,series:o}}function _e(t){if(!Number.isFinite(t)||t<=0)return 1;let e=10**Math.floor(Math.log10(t)),r=t/e;return(r<=1?1:r<=2?2:r<=5?5:10)*e}function H(t,e=G,r=4){let a=e.width-e.left-e.right,c=e.height-e.top-e.bottom,b=Array.isArray(t?.series)?t.series:[],l=b.reduce((S,C)=>Math.max(S,Array.isArray(C?.points)?C.points.length:0),0),o=0,u=0;for(let S of b){if(!Array.isArray(S?.points))continue;for(let C of S.points){let y=Number(C?.value);if(!Number.isFinite(y))continue;if(y>u)u=y;if(y<o)o=y}}let x,m,h;if(o<0&&u>0){let S=u-o;h=_e(S/Math.max(1,r)),x=-Math.ceil(Math.abs(o)/h)*h,m=Math.ceil(u/h)*h}else x=o<0?-_e(Math.abs(o)):0,m=u>0?_e(u):x<0?0:1,h=(m-x)/Math.max(1,r);let k=Fe(0,Math.max(1,l-1),e.left,e.left+a),f=l===1?()=>e.left+a/2:(S)=>k(S),v=Fe(x,m,e.top+c,e.top);return{x:f,y:v,yMin:x,yMax:m,yStep:h,innerWidth:a,innerHeight:c,box:e}}function ee(t,e,r=4,a=ie){if(e.yMin<0&&e.yMax>0&&e.yStep>0){let b=[],l=Math.round((e.yMax-e.yMin)/e.yStep);for(let o=0;o<=l;o++){let u=e.yMin+e.yStep*o,x=Math.abs(u)<e.yStep*0.000000001?0:Number(u.toPrecision(10));b.push({value:x,y:e.y(x),label:a(x)})}return b}let c=(e.yMax-e.yMin)/r;return Array.from({length:r+1},(b,l)=>{let o=e.yMin+c*l,u=Math.abs(o)<c*0.000000001?0:o;return{value:u,y:e.y(u),label:a(u)}})}function re(t,e,r,a=!1){let c=Array.isArray(t?.series)?t.series:[],b=[];for(let h of c)if(Array.isArray(h?.points)&&h.points.length>b.length)b=h.points;if(b.length===0)return[];let l=64,o=Math.max(2,Math.floor(e.innerWidth/l)),u=Math.max(1,Math.ceil(b.length/o)),x=e.innerWidth/Math.max(1,b.length),m=[];for(let h=0;h<b.length;h+=u){let k=a?e.box.left+(h+0.5)*x:e.x(h);m.push({x:k,label:r(b[h].t)})}return m}function Y(t,e){if(typeof t!=="string"||!t)return"";let r=new Date(t);if(Number.isNaN(r.getTime()))return t;if(e==="month")return new Intl.DateTimeFormat("en-GB",{month:"short",year:"2-digit",timeZone:"UTC"}).format(r);if(e==="hour")return new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"UTC"}).format(r);return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",timeZone:"UTC"}).format(r)}function le(t,e){if(typeof t!=="string"||!t)return"";let r=new Date(t);if(Number.isNaN(r.getTime()))return t;if(e==="hour")return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"UTC"}).format(r);return new Intl.DateTimeFormat("en-GB",{weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(r)}function qe(t){let e=t.length;if(e===0)return"";let r=(o)=>Number(o.toFixed(2));if(e===1)return`M${r(t[0][0])},${r(t[0][1])}`;if(e===2)return`M${r(t[0][0])},${r(t[0][1])}L${r(t[1][0])},${r(t[1][1])}`;let a=[],c=[];for(let o=0;o<e-1;o++){let u=t[o+1][0]-t[o][0];a.push(u),c.push(u===0?0:(t[o+1][1]-t[o][1])/u)}let b=Array(e).fill(0);b[0]=c[0],b[e-1]=c[e-2];for(let o=1;o<e-1;o++){let u=c[o-1],x=c[o];if(u*x<=0)b[o]=0;else{let m=a[o-1],h=a[o],k=2*h+m,f=h+2*m;b[o]=(k+f)/(k/u+f/x)}}let l=[`M${r(t[0][0])},${r(t[0][1])}`];for(let o=0;o<e-1;o++){let[u,x]=t[o],[m,h]=t[o+1],k=(m-u)/3;l.push(`C${r(u+k)},${r(x+k*b[o])},${r(m-k)},${r(h-k*b[o+1])},${r(m)},${r(h)}`)}return l.join("")}function Te(t,e){let r=[],a=[];for(let c=0;c<t.length;c++){let b=t[c];if(b!==null&&b!==void 0&&typeof b.value==="number"&&Number.isFinite(b.value))a.push([e.x(c),e.y(b.value)]);else if(a.length>0)r.push(a),a=[]}if(a.length>0)r.push(a);return r}function oe(t,e){let r=Array.isArray(t?.points)?t.points:[];return Te(r,e).map(qe).join("")}function Re(t,e){let r=Array.isArray(t?.points)?t.points:[],a=Te(r,e).filter((b)=>b.length>=2);if(a.length===0)return"";let c=Number(e.y(0).toFixed(2));return a.map((b)=>{let l=qe(b),o=Number(b[0][0].toFixed(2)),u=Number(b[b.length-1][0].toFixed(2));return`${l}L${u},${c}L${o},${c}Z`}).join("")}function Ze(t,e,r=0){let c=(Array.isArray(t?.series)?t.series:[])[r];if(!c||!Array.isArray(c.points))return[];let b=c.points.length,l=e.innerWidth/Math.max(1,b),o=l>4?2:0,u=Math.max(0.5,l-o),x=e.y(0);return c.points.map((m,h)=>{let k=Number.isFinite(m.value)?m.value:0,f=e.y(k),v=Math.min(f,x),S=Math.abs(x-f);return{x:e.box.left+h*l+o/2,y:v,width:u,height:k===0?0:Math.max(1,S),value:k,label:m.t||c.key}})}function Ge(t,e){let r=String(t??"");if(r.length<=e)return r;return`${r.slice(0,Math.max(1,e-1))}…`}function $e(t,e){let r=Q(t),a=Array.isArray(r?.series)?r.series:[];if(a.length===0)return{rects:[],xLabels:[],categorical:!1};let c=e.y(0);if(a.length>1&&a.every((v)=>Array.isArray(v.points)&&v.points.length<=1)){let v=e.innerWidth/Math.max(1,a.length),S=v>6?4:v>2?1:0,C=Math.max(0.5,v-S),y=a.map((M,q)=>{let T=M.points[0]?.value??M.total??0,E=Number.isFinite(T)?T:0,w=e.y(E),p=Math.min(w,c),n=Math.abs(c-w);return{x:e.box.left+q*v+S/2,y:p,width:C,height:E===0?0:Math.max(1,n),value:E,label:M.key,seriesKey:M.key,color:V(q,M.key)}}),A=Math.max(1,Math.ceil(a.length/Math.max(2,Math.floor(e.innerWidth/64)))),N=Math.max(4,Math.floor(v*A/7)),g=[];for(let M=0;M<a.length;M+=A)g.push({x:e.box.left+(M+0.5)*v,label:Ge(a[M].key,N)});return{rects:y,xLabels:g,categorical:!0}}if(a.length===1){let v=V(0,a[0].key);return{rects:Ze(r,e,0).map((C)=>({...C,seriesKey:a[0].key,color:v})),xLabels:[],categorical:!1}}let l=Math.max(1,...a.map((v)=>Array.isArray(v.points)?v.points.length:0)),o=e.innerWidth/l,u=Math.min(6,o*0.12),m=Math.max(0.5,o-u)/a.length,h=m>4?2:0,k=Math.max(0.5,m-h),f=[];for(let v=0;v<a.length;v++){let S=a[v],C=V(v,S.key),y=Array.isArray(S.points)?S.points:[];for(let A=0;A<y.length;A++){let N=y[A],g=Number.isFinite(N.value)?N.value:0,M=e.y(g),q=Math.min(M,c),T=Math.abs(c-M);f.push({x:e.box.left+A*o+u/2+v*m+h/2,y:q,width:k,height:g===0?0:Math.max(1,T),value:g,label:N.t,seriesKey:S.key,color:C})}}return{rects:f,xLabels:[],categorical:!1}}function Pe(t,e=90,r=28){let a=(Array.isArray(t?.series)?t.series:[]).filter((u)=>Number.isFinite(u?.total)&&u.total>0),c=a.reduce((u,x)=>u+x.total,0);if(c<=0)return[];let b=a.slice().sort((u,x)=>x.total-u.total),l=b.length>1?0.02:0,o=-Math.PI/2;return b.map((u,x)=>{let m=u.total/c,h=m*Math.PI*2,k=b.length===1?Math.PI*1.9999:h,f=o+k,v=Math.min(l,k*0.25),S=o+v/2,C=Math.max(S+0.0005,f-v/2),A={path:Ye(S,C,e,e-r),value:u.total,key:u.key,color:V(x,u.key),percent:m};return o=f,A})}function Ye(t,e,r,a){let c=e-t>Math.PI?1:0,b=(v,S)=>[v*Math.cos(S),v*Math.sin(S)],[l,o]=b(r,t),[u,x]=b(r,e),[m,h]=b(a,e),[k,f]=b(a,t);return[`M${l.toFixed(2)},${o.toFixed(2)}`,`A${r},${r} 0 ${c} 1 ${u.toFixed(2)},${x.toFixed(2)}`,`L${m.toFixed(2)},${h.toFixed(2)}`,`A${a},${a} 0 ${c} 0 ${k.toFixed(2)},${f.toFixed(2)}`,"Z"].join(" ")}function Ee(t,e=G,r=!1){let a=Array.isArray(t?.series)?t.series:[],c=a.reduce((k,f)=>Math.max(k,Array.isArray(f?.points)?f.points.length:0),0);if(c===0||a.length===0)return{plot:H(t,e),rects:[]};let b=Array.from({length:c},()=>0);for(let k=0;k<c;k++){let f=0;for(let v of a){let S=v.points?.[k]?.value;if(typeof S==="number"&&Number.isFinite(S)&&S>0)f+=S}b[k]=f}let l=r?1:Math.max(1,...b),o={series:[{key:"_stack",total:l,points:Array.from({length:c},(k,f)=>({t:a[0]?.points?.[f]?.t??String(f),value:f===0?l:0}))}],grain:t.grain},u=H(o,e),x=u.innerWidth/Math.max(1,c),m=Math.max(8,Math.min(48,x*0.64)),h=[];for(let k=0;k<c;k++){let f=0,v=b[k]||0,C=(c===1?e.left+u.innerWidth/2:e.left+x*(k+0.5))-m/2;for(let y=0;y<a.length;y++){let A=a[y],N=A.points?.[k],g=typeof N?.value==="number"&&Number.isFinite(N.value)&&N.value>0?N.value:0,M=r?v>0?g/v:0:g;if(M<=0)continue;let q=u.y(f),T=u.y(f+M);f+=M,h.push({x:C,y:Math.min(T,q),width:m,height:Math.max(0,Math.abs(q-T)),value:M,rawValue:g,label:N?.t??String(k),seriesKey:A.key,color:V(y,A.key)})}}return{plot:u,rects:h}}function Be(t,e=G){let r=Array.isArray(t?.series)?t.series:[],a=r.reduce((x,m)=>Math.max(x,Array.isArray(m?.points)?m.points.length:0),0);if(a===0||r.length===0)return{plot:H(t,e),bands:[]};let c=[],b=0;for(let x=0;x<r.length;x++){let m=[];for(let h=0;h<a;h++){let k=x===0?0:c[x-1][h],f=r[x].points?.[h]?.value,v=typeof f==="number"&&Number.isFinite(f)&&f>0?f:0,S=k+v;if(S>b)b=S;m.push(S)}c.push(m)}let l={series:[{key:"_stack",total:b,points:Array.from({length:a},(x,m)=>({t:r[0]?.points?.[m]?.t??String(m),value:m===0?b:0}))}],grain:t.grain},o=H(l,e),u=r.map((x,m)=>{let h=c[m],k=m===0?Array.from({length:a},()=>0):c[m-1],f=h.map((y,A)=>`${o.x(A).toFixed(1)},${o.y(y).toFixed(1)}`),v=k.map((y,A)=>`${o.x(A).toFixed(1)},${o.y(y).toFixed(1)}`).reverse(),S=f.length>0?`M${f.join(" L")}`:"",C=f.length>1?`M${f.join(" L")} L${v.join(" L")} Z`:"";return{key:x.key,color:V(m,x.key),fill:C,line:S,total:Number(x.total??0)}});return{plot:o,bands:u}}function Ue(t,e=128,r=28){let a=(t?.points??[]).filter((m)=>typeof m?.value==="number"&&Number.isFinite(m.value));if(a.length<2)return"";let c=a[0].value,b=a[0].value;for(let m of a){if(m.value<c)c=m.value;if(m.value>b)b=m.value}let l=b-c||1,o=2,u=Math.max(1,e-o*2),x=Math.max(1,r-o*2);return a.map((m,h)=>{let k=o+h/(a.length-1)*u,f=o+x-(m.value-c)/l*x;return`${h===0?"M":"L"}${k.toFixed(1)},${f.toFixed(1)}`}).join(" ")}function ae(t,e){if(typeof t!=="number"||!Number.isFinite(t))return null;let r=e.y(t);if(!Number.isFinite(r))return null;let a=e.box.top,c=e.box.height-e.box.bottom;return Math.max(a,Math.min(c,r))}class ue extends B{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:a,entries:c,valueAt:b}=t,{result:l,title:o,variant:u="grouped",height:x=260,unit:m="number",currency:h="USD"}=this._props(),k=typeof l?.error==="string"&&l.error.trim()?l.error.trim():null,f=Q({series:Array.isArray(l?.series)?l.series:[],grain:l?.grain}),v=Number(x)>0?Number(x):260,S=m==="currency"?"currency":m==="percent"?"percent":"number",C=h||"USD",y=u==="stacked_100",A=(u==="stacked"||y)&&f.series.length>1,N=(d)=>P(d,S,C),g=(d)=>y?ne(d):J(d,S,C),M={...G,height:v},q=A?Ee(f,M,y):null,T=q?q.plot:H(f,M),E=ee(f,T,4,g),w=!A&&T.yMin<0&&T.yMax>0,p=T.y(0),n=A?null:$e(f,T),_=n&&n.categorical?n.xLabels:re(f,T,(d)=>Y(d,f.grain),!0),L=!y&&l?.goal&&typeof l.goal.value==="number"?l.goal.value:void 0,F=ae(L,T),D=L!==void 0?l.goal.label||`Goal: ${N(L)}`:"",I=!1,O=(q?q.rects:n?.rects??[]).map((d)=>{let R=d.height>0&&!I;if(R)I=!0;let se=y?`${ne(d.value)} (${N(d.rawValue)})`:N(d.value);return{...d,rx:A?0:Math.min(4,d.width/2,d.height/2),tabIndex:d.height>0?R?0:-1:null,display:se,bucket:String(d.label??""),when:n&&n.categorical?d.label:le(d.label,f.grain)}}),W=(A||n&&!n.categorical)&&f.series.length>1?f.series.map((d,R)=>({key:d.key,color:V(R,d.key),value:N(Number(d.total??0))})):[],te=O.length===0||O.every((d)=>d.value===0),X="No data in this range",s="";if(s+=`<figure class="flex flex-col m-0 h-full">
            `,o)s+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,s+=e(o),s+=`</figcaption>
            `;if(k)s+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,s+=e(k),s+=`</p>
              </div>
            `;else if(te)s+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 16h14M5 16v-5M10 16V8M15 16V5" />
                </svg>
                <p class="text-muted text-sm">`,s+=e(X),s+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{s+=`<div class="flex-1 min-h-0">
            <svg viewBox="0 0 `,s+=e(M.width),s+=" ",s+=e(M.height),s+='" class="h-full w-full" role="graphics-document" aria-label="',s+=e(o??"Bar chart"),s+=`">
              `;for(let d of a(E))s+=`
                <line x1="`,s+=e(M.left),s+='" x2="',s+=e(M.width-M.right),s+='" y1="',s+=e(d.y),s+='" y2="',s+=e(d.y),s+=`" stroke="var(--grid, rgba(20, 22, 28, .08))" stroke-width="1" />
                <text x="`,s+=e(M.left-8),s+='" y="',s+=e(d.y+4),s+='" text-anchor="end" class="chart-tick">',s+=e(d.label),s+=`</text>
              `;if(w)s+=`
                <line x1="`,s+=e(M.left),s+='" x2="',s+=e(M.width-M.right),s+='" y1="',s+=e(p),s+='" y2="',s+=e(p),s+=`" class="chart-zero-line" />
              `;if(F!==null)s+=`
                <line x1="`,s+=e(M.left),s+='" x2="',s+=e(M.width-M.right),s+='" y1="',s+=e(F),s+='" y2="',s+=e(F),s+=`" class="chart-goal-line" />
                <text x="`,s+=e(M.width-M.right-4),s+='" y="',s+=e(F-5),s+='" text-anchor="end" class="chart-goal-label">',s+=e(D),s+=`</text>
              `;for(let d of a(_))s+=`
                <text x="`,s+=e(d.x),s+='" y="',s+=e(M.height-8),s+='" text-anchor="middle" class="chart-tick">',s+=e(d.label),s+=`</text>
              `;for(let d of a(O))if(s+=`
                `,d.height>0)s+=`
                  <rect
                    x="`,s+=e(d.x),s+='" y="',s+=e(d.y),s+=`"
                    width="`,s+=e(d.width),s+='" height="',s+=e(d.height),s+=`"
                    rx="`,s+=e(d.rx),s+=`"
                    fill="`,s+=e(d.color),s+=`"
                    tabindex="`,s+=e(d.tabIndex),s+=`"
                    role="img"
                    aria-label="`,s+=e(d.seriesKey),s+=" ",s+=e(d.when),s+=": ",s+=e(d.display),s+=`"
                    data-series="`,s+=e(d.seriesKey),s+=`"
                    data-label="`,s+=e(d.when),s+=`"
                    data-bucket="`,s+=e(d.bucket),s+=`"
                    data-value="`,s+=e(d.display),s+=`"
                    class="chart-bar"
                  >
                    <title>`,s+=e(d.seriesKey),s+=" (",s+=e(d.when),s+="): ",s+=e(d.display),s+=`</title>
                  </rect>
                `;if(s+=`</svg>
              </div>

              `,W.length>1){s+=`
                <ul class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-3 pt-3 list-none border-line border-t">
                  `;for(let d of a(W)){if(s+=`
                    <li class="flex gap-2 items-center text-muted text-xs">
                      <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: `,s+=e(d.color),s+=`"></span>
                      <span>`,s+=e(d.key),s+=`</span>
                      `,d.value)s+=`
                        <span class="text-subtle num">`,s+=e(d.value),s+=`</span>
                      `;s+=`</li>
                  `}s+=`</ul>
              `}}return s+="</figure>",s}finally{this._scopeRenderDepth--}}}U(ue,{tag:"stacks-bar-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 16h14M5 16v-5M10 16V8M15 16V5" />
        </svg>
        <p class="text-muted text-sm">{{ emptyMessage }}</p>
        <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
      </div>
    @else
      <div class="flex-1 min-h-0">
    <svg viewBox="0 0 {{ box.width }} {{ box.height }}" class="h-full w-full" role="graphics-document" aria-label="{{ title ?? 'Bar chart' }}">
      @foreach (gridlines as tick)
        <line x1="{{ box.left }}" x2="{{ box.width - box.right }}" y1="{{ tick.y }}" y2="{{ tick.y }}" stroke="var(--grid, rgba(20, 22, 28, .08))" stroke-width="1" />
        <text x="{{ box.left - 8 }}" y="{{ tick.y + 4 }}" text-anchor="end" class="chart-tick">{{ tick.label }}</text>
      @endforeach

      @if (showZeroLine)
        <line x1="{{ box.left }}" x2="{{ box.width - box.right }}" y1="{{ zeroY }}" y2="{{ zeroY }}" class="chart-zero-line" />
      @endif

      @if (goalPos !== null)
        <line x1="{{ box.left }}" x2="{{ box.width - box.right }}" y1="{{ goalPos }}" y2="{{ goalPos }}" class="chart-goal-line" />
        <text x="{{ box.width - box.right - 4 }}" y="{{ goalPos - 5 }}" text-anchor="end" class="chart-goal-label">{{ goalText }}</text>
      @endif

      @foreach (xLabels as label)
        <text x="{{ label.x }}" y="{{ box.height - 8 }}" text-anchor="middle" class="chart-tick">{{ label.label }}</text>
      @endforeach

      @foreach (rects as rect)
        @if (rect.height > 0)
          <rect
            x="{{ rect.x }}" y="{{ rect.y }}"
            width="{{ rect.width }}" height="{{ rect.height }}"
            rx="{{ rect.rx }}"
            fill="{{ rect.color }}"
            tabindex="{{ rect.tabIndex }}"
            role="img"
            aria-label="{{ rect.seriesKey }} {{ rect.when }}: {{ rect.display }}"
            data-series="{{ rect.seriesKey }}"
            data-label="{{ rect.when }}"
            data-bucket="{{ rect.bucket }}"
            data-value="{{ rect.display }}"
            class="chart-bar"
          >
            <title>{{ rect.seriesKey }} ({{ rect.when }}): {{ rect.display }}</title>
          </rect>
        @endif
      @endforeach
    </svg>
      </div>

      @if (legend.length > 1)
        <ul class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-3 pt-3 list-none border-line border-t">
          @foreach (legend as entry)
            <li class="flex gap-2 items-center text-muted text-xs">
              <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: {{ entry.color }}"></span>
              <span>{{ entry.key }}</span>
              @if (entry.value)
                <span class="text-subtle num">{{ entry.value }}</span>
              @endif
            </li>
          @endforeach
        </ul>
      @endif
    @endif
  </figure>`,styles:`.chart-bar {
  transition: opacity 0.12s ease;
}

.chart-bar:hover {
  opacity: 0.82;
}

@media (prefers-reduced-motion: reduce) {
  .chart-bar { transition: none; }
}`,shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},variant:{type:"string",default:"grouped",reflect:!0},height:{type:"number",default:260,reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var Ke=ue;class de extends B{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:a,entries:c,valueAt:b}=t,{result:l,title:o,unit:u="number",currency:x="USD",invert:m=!1}=this._props(),h=u==="currency"?"currency":u==="percent"?"percent":"number",k=(I)=>P(I,h,x||"USD"),f=typeof l?.error==="string"&&l.error.trim()?l.error.trim():null,v=l?.total!==null&&l?.total!==void 0&&Number.isFinite(Number(l.total)),S=v?Number(l.total):0,C=v?k(S):"-",y=typeof l?.comparison?.change==="number"&&Number.isFinite(l.comparison.change)?l.comparison.change:null,A=l?.comparison?.mode==="yoy"?"vs previous year":l?.comparison?.mode==="mom"?"vs previous month":"vs previous period",N=y!==null&&y>0,g=y!==null&&y<0,M=y===null||y===0?null:m?!N:N,q=M===null?"text-subtle":M?"text-pos":"text-neg",T=(!v||S===0)&&!l?.comparison,E=Array.isArray(l?.series)?l.series[0]:void 0,w=Ue(E,140,28),p=l?.goal&&typeof l.goal.value==="number"&&Number.isFinite(l.goal.value)&&l.goal.value>0,n=p?Number(l.goal.value):0,_=p?Math.max(0,Math.min(100,Math.round(S/n*100))):0,L=p?`${l.goal.label||"Goal"}: ${k(n)} (${_}%)`:"",F=Math.round(_/100*120),D="";if(D+=`<div class="flex flex-col justify-center h-full">
            `,o)D+=`
              <p class="text-muted text-sm">`,D+=e(o),D+=`</p>
            `;if(f)D+=`
              <p class="mt-2 text-sm text-subtle" role="status">`,D+=e(f),D+=`</p>
            `;else{if(D+='<p class="mt-1 font-semibold text-2xl text-ink tracking-tight sm:text-3xl num rhq-big-value">',D+=e(C),D+=`</p>

              `,w)D+=`
                <svg viewBox="0 0 140 28" class="mt-2 rhq-sparkline" aria-hidden="true">
                  <path d="`,D+=e(w),D+=`" fill="none" stroke="var(--series-1, #6860f2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              `;if(p)D+=`
                <div class="mt-2 rhq-goal-meter" aria-label="`,D+=e(L),D+=`">
                  <svg viewBox="0 0 120 6" class="w-full rhq-goal-track" aria-hidden="true">
                    <rect x="0" y="0" width="120" height="6" rx="3" fill="var(--grid, rgba(20, 22, 28, .12))" />
                    <rect x="0" y="0" width="`,D+=e(F),D+=`" height="6" rx="3" fill="var(--series-1, #6860f2)" />
                  </svg>
                  <p class="mt-1 text-subtle text-xs num">`,D+=e(L),D+=`</p>
                </div>
              `;if(y!==null){if(D+=`
                <p class="flex gap-1.5 items-center mt-2 text-sm `,D+=e(q),D+=`">
                  `,N)D+=`
                    <svg class="rhq-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" />
                    </svg>
                  `;else if(g)D+=`
                    <svg class="rhq-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M4.5 4.5L11.5 11.5M11.5 6v5.5H6" />
                    </svg>
                  `;D+='<span class="num">',D+=e(Le(y)),D+=`</span>
                  <span class="text-subtle">`,D+=e(A),D+=`</span>
                </p>
              `}else if(l?.comparison)D+=`
                <p class="mt-2 text-sm text-subtle">No activity in the previous period</p>
              `;else if(T)D+=`
                <p class="mt-2 text-sm text-subtle">No records in this range</p>
              `}return D+="</div>",D}finally{this._scopeRenderDepth--}}}U(de,{tag:"stacks-big-number",template:`<div class="flex flex-col justify-center h-full">
    @if (title)
      <p class="text-muted text-sm">{{ title }}</p>
    @endif

    @if (error)
      <p class="mt-2 text-sm text-subtle" role="status">{{ error }}</p>
    @else
      <p class="mt-1 font-semibold text-2xl text-ink tracking-tight sm:text-3xl num rhq-big-value">{{ value }}</p>

      @if (spark)
        <svg viewBox="0 0 140 28" class="mt-2 rhq-sparkline" aria-hidden="true">
          <path d="{{ spark }}" fill="none" stroke="var(--series-1, #6860f2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      @endif

      @if (hasGoal)
        <div class="mt-2 rhq-goal-meter" aria-label="{{ goalLabel }}">
          <svg viewBox="0 0 120 6" class="w-full rhq-goal-track" aria-hidden="true">
            <rect x="0" y="0" width="120" height="6" rx="3" fill="var(--grid, rgba(20, 22, 28, .12))" />
            <rect x="0" y="0" width="{{ goalBarW }}" height="6" rx="3" fill="var(--series-1, #6860f2)" />
          </svg>
          <p class="mt-1 text-subtle text-xs num">{{ goalLabel }}</p>
        </div>
      @endif

      @if (change !== null)
        <p class="flex gap-1.5 items-center mt-2 text-sm {{ tone }}">
          @if (rose)
            <svg class="rhq-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" />
            </svg>
          @elseif (fell)
            <svg class="rhq-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4.5 4.5L11.5 11.5M11.5 6v5.5H6" />
            </svg>
          @endif
          <span class="num">{{ delta(change) }}</span>
          <span class="text-subtle">{{ compareLabel }}</span>
        </p>
      @elseif (result?.comparison)
        <p class="mt-2 text-sm text-subtle">No activity in the previous period</p>
      @elseif (empty)
        <p class="mt-2 text-sm text-subtle">No records in this range</p>
      @endif
    @endif
  </div>`,styles:"",shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0},invert:{type:"boolean",default:!1,reflect:!0}},eventTypes:[],bindings:[]});var Xe=de;class fe extends B{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:a,entries:c,valueAt:b}=t,{result:l,title:o,height:u=260,unit:x="number",currency:m="USD"}=this._props(),h=typeof l?.error==="string"&&l.error.trim()?l.error.trim():null,k=Array.isArray(l?.series)?l.series:[],f=k[0],v=k[1],S=Array.isArray(l?.columns)?l.columns:[],C=S[0]?.unit||x||"number",y=S[1]?.unit||"number",A=m||"USD",N=Number(u)>0?Number(u):260,g={...G,right:56,height:N},M={series:f?[f]:[],grain:l?.grain},q={series:v?[v]:[],grain:l?.grain},T=H(M,g),E=H(q,g),w=ee(M,T,4,(j)=>J(j,C,A)),p=v?ee(q,E,4,(j)=>J(j,y,A)):[],n=re(M,T,(j)=>Y(j,l?.grain),!0),_=Array.isArray(f?.points)?f.points:[],L=T.innerWidth/Math.max(1,_.length),F=Math.max(8,Math.min(40,L*0.56)),D=T.y(0),I=V(0,f?.key),Z=V(1,v?.key),O=_.map((j,z)=>{let K=Number.isFinite(Number(j?.value))?Number(j.value):0,Me=_.length===1?g.left+T.innerWidth/2:g.left+L*(z+0.5),Ae=T.y(K),Ve=Math.min(Ae,D),Se=Math.max(0,Math.abs(D-Ae));return{x:Me-F/2,y:Ve,width:F,height:Se,rx:Math.min(4,F/2,Se/2),label:String(j?.t??""),display:P(K,C,A),tabIndex:z===0?0:-1}}),W=v?oe(v,E):"",te=(Array.isArray(v?.points)?v.points:[]).map((j,z)=>{let K=Number.isFinite(Number(j?.value))?Number(j.value):0;return{cx:_.length===1?g.left+E.innerWidth/2:g.left+L*(z+0.5),cy:E.y(K),label:String(j?.t??""),display:P(K,y,A)}}),X=l?.goal&&typeof l.goal.value==="number"?l.goal.value:void 0,s=ae(X,T),d=X!==void 0?l.goal.label||`Goal: ${P(X,C,A)}`:"",R=[...f?[{key:S[0]?.label||f.key,color:I,value:P(Number(f.total??0),C,A)}]:[],...v?[{key:S[1]?.label||v.key,color:Z,value:P(Number(v.total??0),y,A)}]:[]],se=O.length===0,i="";if(i+=`<figure class="flex flex-col m-0 h-full">
            `,o)i+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,i+=e(o),i+=`</figcaption>
            `;if(h)i+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,i+=e(h),i+=`</p>
              </div>
            `;else if(se)i+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <p class="text-muted text-sm">No data in this range</p>
                <p class="text-subtle text-xs">Choose two measures to compare volume and rate together.</p>
              </div>
            `;else{i+=`<div class="flex-1 min-h-0">
                <svg viewBox="0 0 `,i+=e(g.width),i+=" ",i+=e(g.height),i+='" class="h-full w-full" role="graphics-document" aria-label="',i+=e(o??"Combo chart"),i+=`">
                  `;for(let j of a(w))i+=`
                    <line x1="`,i+=e(g.left),i+='" x2="',i+=e(g.width-g.right),i+='" y1="',i+=e(j.y),i+='" y2="',i+=e(j.y),i+=`" stroke="var(--grid, rgba(20, 22, 28, .08))" stroke-width="1" />
                    <text x="`,i+=e(g.left-8),i+='" y="',i+=e(j.y+4),i+='" text-anchor="end" class="chart-tick">',i+=e(j.label),i+=`</text>
                  `;for(let j of a(p))i+=`
                    <text x="`,i+=e(g.width-g.right+8),i+='" y="',i+=e(j.y+4),i+='" text-anchor="start" class="chart-tick">',i+=e(j.label),i+=`</text>
                  `;for(let j of a(n))i+=`
                    <text x="`,i+=e(j.x),i+='" y="',i+=e(g.height-8),i+='" text-anchor="middle" class="chart-tick">',i+=e(j.label),i+=`</text>
                  `;if(s!==null)i+=`
                    <line x1="`,i+=e(g.left),i+='" x2="',i+=e(g.width-g.right),i+='" y1="',i+=e(s),i+='" y2="',i+=e(s),i+=`" class="chart-goal-line" />
                    <text x="`,i+=e(g.width-g.right-4),i+='" y="',i+=e(s-5),i+='" text-anchor="end" class="chart-goal-label">',i+=e(d),i+=`</text>
                  `;for(let j of a(O))if(i+=`
                    `,j.height>0)i+=`
                      <rect
                        x="`,i+=e(j.x),i+='" y="',i+=e(j.y),i+=`"
                        width="`,i+=e(j.width),i+='" height="',i+=e(j.height),i+=`"
                        rx="`,i+=e(j.rx),i+=`"
                        fill="`,i+=e(I),i+=`"
                        tabindex="`,i+=e(j.tabIndex),i+=`"
                        role="img"
                        aria-label="`,i+=e(f?.key),i+=" ",i+=e(j.label),i+=": ",i+=e(j.display),i+=`"
                        data-series="`,i+=e(f?.key),i+=`"
                        data-label="`,i+=e(j.label),i+=`"
                        data-bucket="`,i+=e(j.label),i+=`"
                        data-value="`,i+=e(j.display),i+=`"
                        class="chart-bar"
                      >
                        <title>`,i+=e(f?.key),i+=" (",i+=e(j.label),i+="): ",i+=e(j.display),i+=`</title>
                      </rect>
                    `;if(W){i+=`
                    <path d="`,i+=e(W),i+='" fill="none" stroke="',i+=e(Z),i+=`" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round" />
                    `;for(let j of a(te))i+=`
                      <circle cx="`,i+=e(j.cx),i+='" cy="',i+=e(j.cy),i+='" r="3.5" fill="',i+=e(Z),i+=`" stroke="var(--panel, #ffffff)" stroke-width="1.5" />
                      <circle
                        cx="`,i+=e(j.cx),i+='" cy="',i+=e(j.cy),i+=`" r="10"
                        fill="transparent"
                        class="chart-hit"
                        tabindex="-1"
                        role="img"
                        aria-label="`,i+=e(v?.key),i+=" ",i+=e(j.label),i+=": ",i+=e(j.display),i+=`"
                        data-series="`,i+=e(v?.key),i+=`"
                        data-label="`,i+=e(j.label),i+=`"
                        data-bucket="`,i+=e(j.label),i+=`"
                        data-value="`,i+=e(j.display),i+=`"
                      >
                        <title>`,i+=e(v?.key),i+=" (",i+=e(j.label),i+="): ",i+=e(j.display),i+=`</title>
                      </circle>
                    `}if(i+=`</svg>
              </div>

              `,R.length>0){i+=`
                <div class="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs">
                  `;for(let j of a(R))i+=`
                    <span class="flex gap-2 items-center text-muted">
                      <svg class="rhq-swatch" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="`,i+=e(j.color),i+=`" /></svg>
                      <span>`,i+=e(j.key),i+=`</span>
                      <span class="text-ink num">`,i+=e(j.value),i+=`</span>
                    </span>
                  `;i+=`</div>
              `}}return i+="</figure>",i}finally{this._scopeRenderDepth--}}}U(fe,{tag:"stacks-combo-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <p class="text-muted text-sm">No data in this range</p>
        <p class="text-subtle text-xs">Choose two measures to compare volume and rate together.</p>
      </div>
    @else
      <div class="flex-1 min-h-0">
        <svg viewBox="0 0 {{ box.width }} {{ box.height }}" class="h-full w-full" role="graphics-document" aria-label="{{ title ?? 'Combo chart' }}">
          @foreach (leftTicks as tick)
            <line x1="{{ box.left }}" x2="{{ box.width - box.right }}" y1="{{ tick.y }}" y2="{{ tick.y }}" stroke="var(--grid, rgba(20, 22, 28, .08))" stroke-width="1" />
            <text x="{{ box.left - 8 }}" y="{{ tick.y + 4 }}" text-anchor="end" class="chart-tick">{{ tick.label }}</text>
          @endforeach

          @foreach (rightTicks as tick)
            <text x="{{ box.width - box.right + 8 }}" y="{{ tick.y + 4 }}" text-anchor="start" class="chart-tick">{{ tick.label }}</text>
          @endforeach

          @foreach (xLabels as xLabel)
            <text x="{{ xLabel.x }}" y="{{ box.height - 8 }}" text-anchor="middle" class="chart-tick">{{ xLabel.label }}</text>
          @endforeach

          @if (goalPos !== null)
            <line x1="{{ box.left }}" x2="{{ box.width - box.right }}" y1="{{ goalPos }}" y2="{{ goalPos }}" class="chart-goal-line" />
            <text x="{{ box.width - box.right - 4 }}" y="{{ goalPos - 5 }}" text-anchor="end" class="chart-goal-label">{{ goalText }}</text>
          @endif

          @foreach (bars as bar)
            @if (bar.height > 0)
              <rect
                x="{{ bar.x }}" y="{{ bar.y }}"
                width="{{ bar.width }}" height="{{ bar.height }}"
                rx="{{ bar.rx }}"
                fill="{{ barColor }}"
                tabindex="{{ bar.tabIndex }}"
                role="img"
                aria-label="{{ barSeries?.key }} {{ bar.label }}: {{ bar.display }}"
                data-series="{{ barSeries?.key }}"
                data-label="{{ bar.label }}"
                data-bucket="{{ bar.label }}"
                data-value="{{ bar.display }}"
                class="chart-bar"
              >
                <title>{{ barSeries?.key }} ({{ bar.label }}): {{ bar.display }}</title>
              </rect>
            @endif
          @endforeach

          @if (overlayLine)
            <path d="{{ overlayLine }}" fill="none" stroke="{{ lineColor }}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round" />
            @foreach (linePts as pt)
              <circle cx="{{ pt.cx }}" cy="{{ pt.cy }}" r="3.5" fill="{{ lineColor }}" stroke="var(--panel, #ffffff)" stroke-width="1.5" />
              <circle
                cx="{{ pt.cx }}" cy="{{ pt.cy }}" r="10"
                fill="transparent"
                class="chart-hit"
                tabindex="-1"
                role="img"
                aria-label="{{ lineSeries?.key }} {{ pt.label }}: {{ pt.display }}"
                data-series="{{ lineSeries?.key }}"
                data-label="{{ pt.label }}"
                data-bucket="{{ pt.label }}"
                data-value="{{ pt.display }}"
              >
                <title>{{ lineSeries?.key }} ({{ pt.label }}): {{ pt.display }}</title>
              </circle>
            @endforeach
          @endif
        </svg>
      </div>

      @if (legend.length > 0)
        <div class="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs">
          @foreach (legend as item)
            <span class="flex gap-2 items-center text-muted">
              <svg class="rhq-swatch" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="2" fill="{{ item.color }}" /></svg>
              <span>{{ item.key }}</span>
              <span class="text-ink num">{{ item.value }}</span>
            </span>
          @endforeach
        </div>
      @endif
    @endif
  </figure>`,styles:"",shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},height:{type:"number",default:260,reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var Je=fe;class pe extends B{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:a,entries:c,valueAt:b}=t,{result:l,title:o,size:u=220,unit:x="number",currency:m="USD"}=this._props(),h=Number(u)>0?Number(u):220,k=(n)=>P(n,x==="currency"?"currency":"number",m||"USD"),f=typeof l?.error==="string"&&l.error.trim()?l.error.trim():null,v={series:Array.isArray(l?.series)?l.series:[]},S=h/2-6,C=Math.max(18,S*0.32),y=Pe(v,S,C).map((n,_)=>{let L=n.percent*100,F=L>0&&L<0.5?"<1%":`${Math.round(L)}%`;return{...n,tabIndex:_===0?0:-1,display:k(n.value),percentLabel:F}}),A=v.series.reduce((n,_)=>n+(Number.isFinite(_?.total)&&_.total>0?_.total:0),0),N=y.length===0&&v.series.some((n)=>Number.isFinite(n?.total)&&n.total<0),g=k(A),M=Math.max(40,(S-C)*1.75),q=Math.max(12,Math.min(20,Math.floor(M/Math.max(4,g.length*0.62)))),T=y.map((n)=>({key:n.key,color:n.color,value:n.percentLabel})),E=y.length===0,w=N?"Donut charts require positive values":"No data in this range",p="";if(p+=`<figure class="flex flex-col m-0 h-full">
            `,o)p+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,p+=e(o),p+=`</figcaption>
            `;if(f)p+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,p+=e(f),p+=`</p>
              </div>
            `;else if(E)p+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="10" cy="10" r="7" />
                  <circle cx="10" cy="10" r="3" />
                </svg>
                <p class="text-muted text-sm">`,p+=e(w),p+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{p+=`<div class="flex-1 min-h-0">
            <div class="flex items-center justify-center h-full">
              <svg viewBox="-`,p+=e(h/2),p+=" -",p+=e(h/2),p+=" ",p+=e(h),p+=" ",p+=e(h),p+='" class="max-h-full" width="',p+=e(h),p+='" height="',p+=e(h),p+='" style="max-width: ',p+=e(h),p+='px" role="graphics-document" aria-label="',p+=e(o??"Share of total"),p+=`">
                `;for(let n of a(y))p+=`
                  <path d="`,p+=e(n.path),p+='" fill="',p+=e(n.color),p+='" tabindex="',p+=e(n.tabIndex),p+='" role="img" aria-label="',p+=e(n.key),p+=": ",p+=e(n.display),p+=" (",p+=e(n.percentLabel),p+=')" data-series="',p+=e(n.key),p+='" data-label="',p+=e(n.percentLabel),p+='" data-value="',p+=e(n.display),p+=`" class="chart-slice">
                    <title>`,p+=e(n.key),p+=": ",p+=e(n.display),p+=" (",p+=e(n.percentLabel),p+=`)</title>
                  </path>
                `;if(p+='<text x="0" y="-2" text-anchor="middle" class="donut-total" style="font-size: ',p+=e(q),p+='px">',p+=e(g),p+=`</text>
                <text x="0" y="16" text-anchor="middle" class="donut-caption">total</text>
              </svg>
            </div>
              </div>

              `,T.length>0){p+=`
                <ul class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-3 pt-3 list-none border-line border-t">
                  `;for(let n of a(T)){if(p+=`
                    <li class="flex gap-2 items-center text-muted text-xs">
                      <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: `,p+=e(n.color),p+=`"></span>
                      <span>`,p+=e(n.key),p+=`</span>
                      `,n.value)p+=`
                        <span class="text-subtle num">`,p+=e(n.value),p+=`</span>
                      `;p+=`</li>
                  `}p+=`</ul>
              `}}return p+="</figure>",p}finally{this._scopeRenderDepth--}}}U(pe,{tag:"stacks-donut-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="10" cy="10" r="7" />
          <circle cx="10" cy="10" r="3" />
        </svg>
        <p class="text-muted text-sm">{{ emptyMessage }}</p>
        <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
      </div>
    @else
      <div class="flex-1 min-h-0">
    <div class="flex items-center justify-center h-full">
      <svg viewBox="-{{ side / 2 }} -{{ side / 2 }} {{ side }} {{ side }}" class="max-h-full" width="{{ side }}" height="{{ side }}" style="max-width: {{ side }}px" role="graphics-document" aria-label="{{ title ?? 'Share of total' }}">
        @foreach (slices as slice)
          <path d="{{ slice.path }}" fill="{{ slice.color }}" tabindex="{{ slice.tabIndex }}" role="img" aria-label="{{ slice.key }}: {{ slice.display }} ({{ slice.percentLabel }})" data-series="{{ slice.key }}" data-label="{{ slice.percentLabel }}" data-value="{{ slice.display }}" class="chart-slice">
            <title>{{ slice.key }}: {{ slice.display }} ({{ slice.percentLabel }})</title>
          </path>
        @endforeach

        {{-- The total lives in the hole, which is the reason to leave one. --}}
        <text x="0" y="-2" text-anchor="middle" class="donut-total" style="font-size: {{ totalFontSize }}px">{{ total }}</text>
        <text x="0" y="16" text-anchor="middle" class="donut-caption">total</text>
      </svg>
    </div>
      </div>

      @if (legend.length > 0)
        <ul class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-3 pt-3 list-none border-line border-t">
          @foreach (legend as entry)
            <li class="flex gap-2 items-center text-muted text-xs">
              <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: {{ entry.color }}"></span>
              <span>{{ entry.key }}</span>
              @if (entry.value)
                <span class="text-subtle num">{{ entry.value }}</span>
              @endif
            </li>
          @endforeach
        </ul>
      @endif
    @endif
  </figure>`,styles:`.donut-total {
  font-family: var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 20px;
  font-weight: 600;
  fill: var(--text, #14161c);
}

.donut-caption {
  font-size: 11px;
  fill: var(--text-3, #6b7180);
}

.chart-slice {
  transition: opacity 0.12s ease;
}

.chart-slice:hover {
  opacity: 0.82;
}

@media (prefers-reduced-motion: reduce) {
  .chart-slice { transition: none; }
}`,shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},size:{type:"number",default:220,reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var Qe=pe;class he extends B{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:a,entries:c,valueAt:b}=t,{result:l,title:o,unit:u="number",currency:x="USD"}=this._props(),m=(A)=>P(A,u==="currency"?"currency":"number",x||"USD"),h=typeof l?.error==="string"&&l.error.trim()?l.error.trim():null,k=(Array.isArray(l?.series)?l.series:[]).map((A)=>{let N=Number(A?.total??0);return{name:A.key,value:Number.isFinite(N)?Math.max(0,N):0}});k.sort((A,N)=>N.value-A.value);let f=k[0]?.value??0,v=k.map((A,N)=>{let g=N===0?A.value:k[N-1].value;return{name:A.name,count:m(A.value),width:f<=0?2:Math.min(100,Math.max(2,A.value/f*100)),ofFirst:f<=0?"-":`${Math.round(A.value/f*100)}%`,ofPrevious:g<=0?"-":`${Math.round(A.value/g*100)}%`,dropped:N===0?null:m(Math.max(0,g-A.value)),color:V(N,A.name)}}),S=v.length===0||f<=0,C="No data in this range",y="";if(y+=`<figure class="flex flex-col m-0 h-full">
            `,o)y+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,y+=e(o),y+=`</figcaption>
            `;if(h)y+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,y+=e(h),y+=`</p>
              </div>
            `;else if(S)y+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 4h14l-5 6v5l-4 1v-6L3 4z" />
                </svg>
                <p class="text-muted text-sm">`,y+=e(C),y+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{y+=`<div class="flex-1 min-h-0">
            <ol class="flex flex-col gap-3 justify-center py-1 h-full list-none">
              `;for(let A of a(v)){if(y+=`
                <li>
                  <div class="flex gap-3 items-baseline justify-between mb-1">
                    <span class="text-ink text-sm">`,y+=e(A.name),y+=`</span>
                    <span class="flex gap-3 items-baseline text-xs">
                      <span class="text-ink num">`,y+=e(A.count),y+=`</span>
                      <span class="text-subtle num">`,y+=e(A.ofFirst),y+=`</span>
                    </span>
                  </div>
                  <div class="overflow-hidden h-2.5 bg-canvas rounded-full">
                    <div class="h-full rounded-full" style="width: `,y+=e(A.width),y+="%; background: ",y+=e(A.color),y+=`"></div>
                  </div>
                  `,A.dropped)y+=`
                    <p class="mt-1 text-subtle text-xs">
                      <span class="num">`,y+=e(A.ofPrevious),y+=`</span> of the previous step,
                      <span class="num">`,y+=e(A.dropped),y+=`</span> dropped
                    </p>
                  `;y+=`</li>
              `}y+=`</ol>
              </div>
            `}return y+="</figure>",y}finally{this._scopeRenderDepth--}}}U(he,{tag:"stacks-funnel-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 4h14l-5 6v5l-4 1v-6L3 4z" />
        </svg>
        <p class="text-muted text-sm">{{ emptyMessage }}</p>
        <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
      </div>
    @else
      <div class="flex-1 min-h-0">
    <ol class="flex flex-col gap-3 justify-center py-1 h-full list-none">
      @foreach (steps as step)
        <li>
          <div class="flex gap-3 items-baseline justify-between mb-1">
            <span class="text-ink text-sm">{{ step.name }}</span>
            <span class="flex gap-3 items-baseline text-xs">
              <span class="text-ink num">{{ step.count }}</span>
              <span class="text-subtle num">{{ step.ofFirst }}</span>
            </span>
          </div>
          <div class="overflow-hidden h-2.5 bg-canvas rounded-full">
            <div class="h-full rounded-full" style="width: {{ step.width }}%; background: {{ step.color }}"></div>
          </div>
          @if (step.dropped)
            <p class="mt-1 text-subtle text-xs">
              <span class="num">{{ step.ofPrevious }}</span> of the previous step,
              <span class="num">{{ step.dropped }}</span> dropped
            </p>
          @endif
        </li>
      @endforeach
    </ol>
      </div>
    @endif
  </figure>`,styles:"",shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var et=he;class xe extends B{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:a,entries:c,valueAt:b}=t,{result:l,title:o,rowLabels:u=[],unit:x="number",currency:m="USD"}=this._props(),h=(p)=>P(p,x==="currency"?"currency":"number",m||"USD"),k=typeof l?.error==="string"&&l.error.trim()?l.error.trim():null,f=Q({series:Array.isArray(l?.series)?l.series:[],grain:l?.grain}),v=Array.isArray(f?.series)?f.series:[],S=0,C=!1;for(let p of v)for(let n of Array.isArray(p?.points)?p.points:[]){let _=Number(n?.value);if(n?.value!==null&&n?.value!==void 0&&Number.isFinite(_)){if(_<0)C=!0;let L=Math.abs(_);if(L>S)S=L}}let y=S>0?S:1,A=!1,N=v.map((p,n)=>({label:u?.[n]??(p.key==="total"?"All rows":p.key),cells:(Array.isArray(p?.points)?p.points:[]).map((_,L)=>{let F=_?.value===null||_?.value===void 0||typeof _.value!=="number"||!Number.isFinite(_.value),D=F?0:Number(_.value),I=Math.abs(D),Z=!A;if(Z)A=!0;let O=F||I===0?0:Math.min(100,Math.round((0.15+I/y*0.85)*100)),W=D<0?"var(--neg, #be123c)":"var(--series-1, #6860f2)";return{bg:O===0?"transparent":`color-mix(in srgb, ${W} ${O}%, transparent)`,value:F?"No data":h(D),when:le(_.t,l?.grain),rowIndex:n,colIndex:L,tabIndex:Z?0:-1}})})),g=[];for(let p of v)if(Array.isArray(p?.points)&&p.points.length>g.length)g=p.points;let M=g.length>0?Y(g[0]?.t??"",l?.grain):"",q=g.length>1?Y(g[g.length-1]?.t??"",l?.grain):"",T=N.length===0||S===0,E="No data in this range",w="";if(w+=`<figure class="flex flex-col m-0 h-full">
            `,o)w+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,w+=e(o),w+=`</figcaption>
            `;if(k)w+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,w+=e(k),w+=`</p>
              </div>
            `;else if(T)w+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="5" height="5" rx="1" />
                  <rect x="12" y="3" width="5" height="5" rx="1" />
                  <rect x="3" y="12" width="5" height="5" rx="1" />
                  <rect x="12" y="12" width="5" height="5" rx="1" />
                </svg>
                <p class="text-muted text-sm">`,w+=e(E),w+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{w+=`<div class="overflow-x-auto flex-1 min-h-0">
            <div class="flex flex-col gap-2 justify-center h-full" role="grid" aria-label="`,w+=e(o??"Heatmap"),w+=`">
              `;for(let p of a(N)){w+=`
                <div class="flex gap-3 items-center" role="row">
                  <span class="shrink-0 w-24 text-muted text-xs truncate" role="rowheader">`,w+=e(p.label),w+=`</span>
                  <div class="flex flex-1 gap-0.5">
                    `;for(let n of a(p.cells))w+=`
                      <div
                        class="flex-1 h-6 min-w-3 border border-line rounded-sm heat-cell"
                        role="gridcell"
                        tabindex="`,w+=e(n.tabIndex),w+=`"
                        data-row="`,w+=e(n.rowIndex),w+=`"
                        data-col="`,w+=e(n.colIndex),w+=`"
                        data-series="`,w+=e(p.label),w+=`"
                        data-label="`,w+=e(n.when),w+=`"
                        data-value="`,w+=e(n.value),w+=`"
                        aria-label="`,w+=e(p.label),w+=" ",w+=e(n.when),w+=": ",w+=e(n.value),w+=`"
                        style="background: `,w+=e(n.bg),w+=`"
                        title="`,w+=e(n.when),w+=": ",w+=e(n.value),w+=`"
                      ></div>
                    `;w+=`</div>
                </div>
              `}if(M){if(w+=`
                <div class="flex gap-3 items-center text-subtle text-xs">
                  <span class="shrink-0 w-24"></span>
                  <div class="flex flex-1 justify-between">
                    <span>`,w+=e(M),w+=`</span>
                    `,q)w+=`
                      <span>`,w+=e(q),w+=`</span>
                    `;w+=`</div>
                </div>
              `}if(w+=`<div class="flex gap-2 items-center justify-end mt-1 text-subtle text-xs">
                `,C)w+=`
                  <span class="num">`,w+=e(h(-y)),w+=`</span>
                  <div class="flex gap-0.5">
                    <div class="h-2.5 w-4 rounded-sm" style="background: var(--neg, #be123c)"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--neg, #be123c) 40%, transparent)"></div>
                    <div class="h-2.5 w-4 border border-line rounded-sm" style="background: transparent"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 40%, transparent)"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: var(--series-1, #6860f2)"></div>
                  </div>
                  <span class="num">`,w+=e(h(y)),w+=`</span>
                `;else w+="<span>",w+=e(h(0)),w+=`</span>
                  <div class="flex gap-0.5">
                    <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 15%, transparent)"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 40%, transparent)"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 70%, transparent)"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: var(--series-1, #6860f2)"></div>
                  </div>
                  <span class="num">`,w+=e(h(y)),w+=`</span>
                `;w+=`</div>
            </div>
              </div>
            `}return w+="</figure>",w}finally{this._scopeRenderDepth--}}}U(xe,{tag:"stacks-heatmap-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="5" height="5" rx="1" />
          <rect x="12" y="3" width="5" height="5" rx="1" />
          <rect x="3" y="12" width="5" height="5" rx="1" />
          <rect x="12" y="12" width="5" height="5" rx="1" />
        </svg>
        <p class="text-muted text-sm">{{ emptyMessage }}</p>
        <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
      </div>
    @else
      <div class="overflow-x-auto flex-1 min-h-0">
    <div class="flex flex-col gap-2 justify-center h-full" role="grid" aria-label="{{ title ?? 'Heatmap' }}">
      @foreach (rows as row)
        <div class="flex gap-3 items-center" role="row">
          <span class="shrink-0 w-24 text-muted text-xs truncate" role="rowheader">{{ row.label }}</span>
          <div class="flex flex-1 gap-0.5">
            @foreach (row.cells as cell)
              <div
                class="flex-1 h-6 min-w-3 border border-line rounded-sm heat-cell"
                role="gridcell"
                tabindex="{{ cell.tabIndex }}"
                data-row="{{ cell.rowIndex }}"
                data-col="{{ cell.colIndex }}"
                data-series="{{ row.label }}"
                data-label="{{ cell.when }}"
                data-value="{{ cell.value }}"
                aria-label="{{ row.label }} {{ cell.when }}: {{ cell.value }}"
                style="background: {{ cell.bg }}"
                title="{{ cell.when }}: {{ cell.value }}"
              ></div>
            @endforeach
          </div>
        </div>
      @endforeach

      @if (startLabel)
        <div class="flex gap-3 items-center text-subtle text-xs">
          <span class="shrink-0 w-24"></span>
          <div class="flex flex-1 justify-between">
            <span>{{ startLabel }}</span>
            @if (endLabel)
              <span>{{ endLabel }}</span>
            @endif
          </div>
        </div>
      @endif

      <div class="flex gap-2 items-center justify-end mt-1 text-subtle text-xs">
        @if (hasNegative)
          <span class="num">{{ fmt(-scaleMax) }}</span>
          <div class="flex gap-0.5">
            <div class="h-2.5 w-4 rounded-sm" style="background: var(--neg, #be123c)"></div>
            <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--neg, #be123c) 40%, transparent)"></div>
            <div class="h-2.5 w-4 border border-line rounded-sm" style="background: transparent"></div>
            <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 40%, transparent)"></div>
            <div class="h-2.5 w-4 rounded-sm" style="background: var(--series-1, #6860f2)"></div>
          </div>
          <span class="num">{{ fmt(scaleMax) }}</span>
        @else
          <span>{{ fmt(0) }}</span>
          <div class="flex gap-0.5">
            <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 15%, transparent)"></div>
            <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 40%, transparent)"></div>
            <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 70%, transparent)"></div>
            <div class="h-2.5 w-4 rounded-sm" style="background: var(--series-1, #6860f2)"></div>
          </div>
          <span class="num">{{ fmt(scaleMax) }}</span>
        @endif
      </div>
    </div>
      </div>
    @endif
  </figure>`,styles:`.heat-cell {
  transition: outline-color 0.12s ease;
  outline: 2px solid transparent;
}

.heat-cell:hover,
.heat-cell:focus-visible {
  outline-color: var(--accent, #3a4fd0);
}

@media (prefers-reduced-motion: reduce) {
  .heat-cell { transition: none; }
}`,shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},rowLabels:{type:"object",default:[],reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var tt=xe;class me extends B{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:a,entries:c,valueAt:b}=t,{result:l,title:o,variant:u="line",height:x=260,unit:m="number",currency:h="USD"}=this._props(),k=typeof l?.error==="string"&&l.error.trim()?l.error.trim():null,f=Q({series:Array.isArray(l?.series)?l.series:[],grain:l?.grain}),v=Number(x)>0?Number(x):260,S=m==="currency"?"currency":m==="percent"?"percent":"number",C=h||"USD",y=(d)=>P(d,S,C),A=(d)=>J(d,S,C),N={...G,height:v},g=u==="area_stacked"&&f.series.length>1,M=g?Be(f,N):null,q=M?M.plot:H(f,N),T=ee(f,q,4,A),E=!g&&q.yMin<0&&q.yMax>0,w=q.y(0),p=re(f,q,(d)=>Y(d,f.grain)),n=f.series.length===0||f.series.every((d)=>!Array.isArray(d?.points)||d.points.every((R)=>typeof R?.value!=="number"||!Number.isFinite(R.value)||R.value===0)),_=Array.isArray(l?.comparison?.series)?l.comparison.series[0]:null,L=!g&&_?oe(_,q):"",F=_?.key||"Previous period",D=l?.goal&&typeof l.goal.value==="number"?l.goal.value:void 0,I=ae(D,q),Z=D!==void 0?l.goal.label||`Goal: ${y(D)}`:"",O=!1,W=g&&M?M.bands.map((d)=>({key:d.key,color:d.color,line:d.line,fill:d.fill,total:y(d.total),singlePoint:!1,points:[]})):f.series.map((d,R)=>{let se=Array.isArray(d?.points)?d.points:[],i=[];for(let j=0;j<se.length;j++){let z=se[j];if(z===null||z===void 0||typeof z.value!=="number"||!Number.isFinite(z.value))continue;let K=!O;if(K)O=!0;i.push({cx:q.x(j),cy:q.y(z.value),value:y(z.value),label:le(z.t,f.grain),bucket:String(z.t??""),first:K})}return{key:d.key,color:V(R,d.key),line:oe(d,q),fill:u==="area"&&f.series.length===1?Re(d,q):"",total:y(Number(d.total??0)),singlePoint:i.length===1,points:i}}),te=W.map((d)=>({key:d.key,color:d.color,value:d.total})),X="No data in this range",s="";if(s+=`<figure class="flex flex-col m-0 h-full">
            `,o)s+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,s+=e(o),s+=`</figcaption>
            `;if(k)s+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,s+=e(k),s+=`</p>
              </div>
            `;else if(n)s+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 16h14M4 13l4-4 3 2.5L16 6" />
                </svg>
                <p class="text-muted text-sm">`,s+=e(X),s+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{s+=`<div class="flex-1 min-h-0">
            <svg
              viewBox="0 0 `,s+=e(N.width),s+=" ",s+=e(N.height),s+=`"
              class="h-full w-full chart"
              role="graphics-document"
              aria-label="`,s+=e(o??"Time series"),s+=`"
            >
      
              `;for(let d of a(T))s+=`
                <line
                  x1="`,s+=e(N.left),s+='" x2="',s+=e(N.width-N.right),s+=`"
                  y1="`,s+=e(d.y),s+='" y2="',s+=e(d.y),s+=`"
                  stroke="var(--grid, rgba(20, 22, 28, .08))" stroke-width="1"
                />
                <text
                  x="`,s+=e(N.left-8),s+='" y="',s+=e(d.y+4),s+=`"
                  text-anchor="end"
                  class="chart-tick"
                >`,s+=e(d.label),s+=`</text>
              `;if(E)s+=`
                <line x1="`,s+=e(N.left),s+='" x2="',s+=e(N.width-N.right),s+='" y1="',s+=e(w),s+='" y2="',s+=e(w),s+=`" class="chart-zero-line" />
              `;if(I!==null)s+=`
                <line x1="`,s+=e(N.left),s+='" x2="',s+=e(N.width-N.right),s+='" y1="',s+=e(I),s+='" y2="',s+=e(I),s+=`" class="chart-goal-line" />
                <text x="`,s+=e(N.width-N.right-4),s+='" y="',s+=e(I-5),s+='" text-anchor="end" class="chart-goal-label">',s+=e(Z),s+=`</text>
              `;if(L)s+=`
                <path d="`,s+=e(L),s+='" fill="none" class="chart-comparison-line" aria-label="',s+=e(F),s+=`" />
              `;s+='<line x1="0" x2="0" y1="',s+=e(N.top),s+='" y2="',s+=e(N.height-N.bottom),s+=`" class="chart-crosshair" hidden />

              `;for(let d of a(p))s+=`
                <text x="`,s+=e(d.x),s+='" y="',s+=e(N.height-8),s+='" text-anchor="middle" class="chart-tick">',s+=e(d.label),s+=`</text>
              `;for(let d of a(W)){if(s+=`
                `,d.fill)s+=`
                  <path d="`,s+=e(d.fill),s+='" fill="',s+=e(d.color),s+=`" opacity="0.12" />
                `;if(d.line)s+=`
                  <path
                    d="`,s+=e(d.line),s+=`"
                    fill="none"
                    stroke="`,s+=e(d.color),s+=`"
                    stroke-width="2"
                    stroke-linejoin="round"
                    stroke-linecap="round"
                  />
                `}for(let d of a(W)){s+=`
                `;for(let R of a(d.points))s+=`
                  <circle
                    cx="`,s+=e(R.cx),s+='" cy="',s+=e(R.cy),s+=`" r="9"
                    fill="transparent"
                    tabindex="`,s+=e(R.first?0:-1),s+=`"
                    role="img"
                    aria-label="`,s+=e(d.key),s+=" ",s+=e(R.label),s+=": ",s+=e(R.value),s+=`"
                    class="chart-hit"
                    data-label="`,s+=e(R.label),s+=`"
                    data-bucket="`,s+=e(R.bucket),s+=`"
                    data-series="`,s+=e(d.key),s+=`"
                    data-value="`,s+=e(R.value),s+=`"
                  >
                    <title>`,s+=e(d.key),s+=" (",s+=e(R.label),s+="): ",s+=e(R.value),s+=`</title>
                  </circle>
                  <circle
                    cx="`,s+=e(R.cx),s+='" cy="',s+=e(R.cy),s+=`" r="4"
                    fill="`,s+=e(d.color),s+=`"
                    stroke="var(--panel, #ffffff)"
                    stroke-width="2"
                    class="chart-dot `,s+=e(d.singlePoint?"chart-dot-visible":""),s+=`"
                  />
                `}if(s+=`</svg>
              </div>

              `,te.length>1){s+=`
        
                <ul class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-3 pt-3 list-none border-line border-t">
                  `;for(let d of a(te)){if(s+=`
                    <li class="flex gap-2 items-center text-muted text-xs">
                      <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: `,s+=e(d.color),s+=`"></span>
                      <span>`,s+=e(d.key),s+=`</span>
                      `,d.value)s+=`
                        <span class="text-subtle num">`,s+=e(d.value),s+=`</span>
                      `;s+=`</li>
                  `}s+=`</ul>
              `}}return s+="</figure>",s}finally{this._scopeRenderDepth--}}}U(me,{tag:"stacks-line-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 16h14M4 13l4-4 3 2.5L16 6" />
        </svg>
        <p class="text-muted text-sm">{{ emptyMessage }}</p>
        <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
      </div>
    @else
      <div class="flex-1 min-h-0">
    <svg
      viewBox="0 0 {{ box.width }} {{ box.height }}"
      class="h-full w-full chart"
      role="graphics-document"
      aria-label="{{ title ?? 'Time series' }}"
    >
      {{-- Gridlines sit under the data and never compete with it. --}}
      @foreach (gridlines as tick)
        <line
          x1="{{ box.left }}" x2="{{ box.width - box.right }}"
          y1="{{ tick.y }}" y2="{{ tick.y }}"
          stroke="var(--grid, rgba(20, 22, 28, .08))" stroke-width="1"
        />
        <text
          x="{{ box.left - 8 }}" y="{{ tick.y + 4 }}"
          text-anchor="end"
          class="chart-tick"
        >{{ tick.label }}</text>
      @endforeach

      @if (showZeroLine)
        <line x1="{{ box.left }}" x2="{{ box.width - box.right }}" y1="{{ zeroY }}" y2="{{ zeroY }}" class="chart-zero-line" />
      @endif

      @if (goalPos !== null)
        <line x1="{{ box.left }}" x2="{{ box.width - box.right }}" y1="{{ goalPos }}" y2="{{ goalPos }}" class="chart-goal-line" />
        <text x="{{ box.width - box.right - 4 }}" y="{{ goalPos - 5 }}" text-anchor="end" class="chart-goal-label">{{ goalText }}</text>
      @endif

      @if (comparisonLine)
        <path d="{{ comparisonLine }}" fill="none" class="chart-comparison-line" aria-label="{{ comparisonLabel }}" />
      @endif

      <line x1="0" x2="0" y1="{{ box.top }}" y2="{{ box.height - box.bottom }}" class="chart-crosshair" hidden />

      @foreach (xLabels as label)
        <text x="{{ label.x }}" y="{{ box.height - 8 }}" text-anchor="middle" class="chart-tick">{{ label.label }}</text>
      @endforeach

      @foreach (series as entry)
        @if (entry.fill)
          <path d="{{ entry.fill }}" fill="{{ entry.color }}" opacity="0.12" />
        @endif
        {{-- 2px, round joins: thin enough to read as data, thick enough to
             follow across a gridline. --}}
        @if (entry.line)
          <path
            d="{{ entry.line }}"
            fill="none"
            stroke="{{ entry.color }}"
            stroke-width="2"
            stroke-linejoin="round"
            stroke-linecap="round"
          />
        @endif
      @endforeach

      {{-- Hover targets, one per finite point per series. --}}
      @foreach (series as entry)
        @foreach (entry.points as point)
          <circle
            cx="{{ point.cx }}" cy="{{ point.cy }}" r="9"
            fill="transparent"
            tabindex="{{ point.first ? 0 : -1 }}"
            role="img"
            aria-label="{{ entry.key }} {{ point.label }}: {{ point.value }}"
            class="chart-hit"
            data-label="{{ point.label }}"
            data-bucket="{{ point.bucket }}"
            data-series="{{ entry.key }}"
            data-value="{{ point.value }}"
          >
            <title>{{ entry.key }} ({{ point.label }}): {{ point.value }}</title>
          </circle>
          <circle
            cx="{{ point.cx }}" cy="{{ point.cy }}" r="4"
            fill="{{ entry.color }}"
            stroke="var(--panel, #ffffff)"
            stroke-width="2"
            class="chart-dot {{ entry.singlePoint ? 'chart-dot-visible' : '' }}"
          />
        @endforeach
      @endforeach
    </svg>
      </div>

      @if (legend.length > 1)
        {{-- Always present for two or more series: identity must never rest on
             colour alone, and one adjacent pair in this palette sits in the
             band where a legend is the condition of the palette being usable.
             Text wears text tokens; the swatch carries the identity. --}}
        <ul class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-3 pt-3 list-none border-line border-t">
          @foreach (legend as entry)
            <li class="flex gap-2 items-center text-muted text-xs">
              <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: {{ entry.color }}"></span>
              <span>{{ entry.key }}</span>
              @if (entry.value)
                <span class="text-subtle num">{{ entry.value }}</span>
              @endif
            </li>
          @endforeach
        </ul>
      @endif
    @endif
  </figure>`,styles:`/* Dots appear on hover only: a dot per point per series is noise at 30 points,
 * and the line is the shape being read. */
.chart-dot {
  opacity: 0;
  transition: opacity 0.12s ease;
  pointer-events: none;
}

.chart-dot-visible,
.chart-hit:hover + .chart-dot,
.chart-hit:focus + .chart-dot,
.chart-hit:focus-visible + .chart-dot {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .chart-dot { transition: none; }
}`,shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},variant:{type:"string",default:"line",reflect:!0},height:{type:"number",default:260,reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var st=me;class be extends B{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:a,entries:c,valueAt:b}=t,{result:l,title:o,unit:u="number",currency:x="USD"}=this._props(),m=u==="currency"?"currency":u==="percent"?"percent":"number",h=(M)=>P(M,m,x||"USD"),k=typeof l?.error==="string"&&l.error.trim()?l.error.trim():null,f=l?.pivot,v=Array.isArray(f?.columns)?f.columns:[],C=(Array.isArray(f?.rows)?f.rows:[]).map((M)=>({key:M,cells:v.map((q)=>{let T=Number(f?.cells?.[M]?.[q]??0);return{col:q,raw:T,text:h(Number.isFinite(T)?T:0)}}),total:h(Number(f?.rowTotals?.[M]??0))})),y=v.map((M)=>({col:M,text:h(Number(f?.colTotals?.[M]??0))})),A=h(Number(f?.grandTotal??0)),N=C.length===0||v.length===0,g="";if(g+=`<figure class="flex flex-col m-0 h-full">
            `,o)g+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,g+=e(o),g+=`</figcaption>
            `;if(k)g+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,g+=e(k),g+=`</p>
              </div>
            `;else if(N)g+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <p class="text-muted text-sm">No pivot data in this range</p>
                <p class="text-subtle text-xs">Choose a row dimension and a column dimension to build a matrix.</p>
              </div>
            `;else{g+=`<div class="flex-1 min-h-0">
                <div class="overflow-auto h-full rhq-table-scroll" tabindex="0" role="region" aria-label="`,g+=e(o||"Pivot"),g+=`, scrollable table">
                  <table class="w-full text-sm border-collapse rhq-pivot-table">
                    <thead class="sticky top-0 bg-panel">
                      <tr class="text-left border-b border-line">
                        <th scope="col" class="pr-3 py-2 font-medium text-subtle text-xs">Group</th>
                        `;for(let M of a(v))g+=`
                          <th scope="col" class="px-3 py-2 font-medium text-right text-subtle text-xs">`,g+=e(M),g+=`</th>
                        `;g+=`<th scope="col" class="pl-3 py-2 font-semibold text-ink text-right text-xs">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      `;for(let M of a(C)){g+=`
                        <tr class="border-b border-line rhq-table-row" data-label="`,g+=e(M.key),g+=`">
                          <th scope="row" class="pr-3 py-2 font-medium text-ink text-left">`,g+=e(M.key),g+=`</th>
                          `;for(let q of a(M.cells))g+=`
                            <td class="px-3 py-2 text-ink text-right num">`,g+=e(q.text),g+=`</td>
                          `;g+='<td class="pl-3 py-2 font-semibold text-ink text-right num">',g+=e(M.total),g+=`</td>
                        </tr>
                      `}g+=`</tbody>
                    <tfoot>
                      <tr class="bg-panel border-line border-t">
                        <th scope="row" class="pr-3 py-2 font-semibold text-ink text-left text-xs">Total</th>
                        `;for(let M of a(y))g+=`
                          <td class="px-3 py-2 font-semibold text-ink text-right num">`,g+=e(M.text),g+=`</td>
                        `;g+='<td class="pl-3 py-2 font-semibold text-ink text-right num">',g+=e(A),g+=`</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            `}return g+="</figure>",g}finally{this._scopeRenderDepth--}}}U(be,{tag:"stacks-pivot-table",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <p class="text-muted text-sm">No pivot data in this range</p>
        <p class="text-subtle text-xs">Choose a row dimension and a column dimension to build a matrix.</p>
      </div>
    @else
      <div class="flex-1 min-h-0">
        <div class="overflow-auto h-full rhq-table-scroll" tabindex="0" role="region" aria-label="{{ title || 'Pivot' }}, scrollable table">
          <table class="w-full text-sm border-collapse rhq-pivot-table">
            <thead class="sticky top-0 bg-panel">
              <tr class="text-left border-b border-line">
                <th scope="col" class="pr-3 py-2 font-medium text-subtle text-xs">Group</th>
                @foreach (columns as col)
                  <th scope="col" class="px-3 py-2 font-medium text-right text-subtle text-xs">{{ col }}</th>
                @endforeach
                <th scope="col" class="pl-3 py-2 font-semibold text-ink text-right text-xs">Total</th>
              </tr>
            </thead>
            <tbody>
              @foreach (matrixRows as row)
                <tr class="border-b border-line rhq-table-row" data-label="{{ row.key }}">
                  <th scope="row" class="pr-3 py-2 font-medium text-ink text-left">{{ row.key }}</th>
                  @foreach (row.cells as cell)
                    <td class="px-3 py-2 text-ink text-right num">{{ cell.text }}</td>
                  @endforeach
                  <td class="pl-3 py-2 font-semibold text-ink text-right num">{{ row.total }}</td>
                </tr>
              @endforeach
            </tbody>
            <tfoot>
              <tr class="bg-panel border-line border-t">
                <th scope="row" class="pr-3 py-2 font-semibold text-ink text-left text-xs">Total</th>
                @foreach (colTotals as colTotal)
                  <td class="px-3 py-2 font-semibold text-ink text-right num">{{ colTotal.text }}</td>
                @endforeach
                <td class="pl-3 py-2 font-semibold text-ink text-right num">{{ grandTotal }}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    @endif
  </figure>`,styles:"",shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var rt=be;class ye extends B{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:a,entries:c,valueAt:b}=t,{result:l,title:o,label:u="Series",unit:x="number",currency:m="USD"}=this._props(),h=x==="currency"?"currency":x==="percent"?"percent":"number",k=m||"USD",f=(_,L)=>P(_,L==="currency"?"currency":L==="percent"?"percent":h,k),v=Array.isArray(l?.thresholds)?l.thresholds:[],S=(_,L)=>{for(let F of v){if(F.column&&L&&F.column!==L)continue;if(F.op===">"&&_>F.value||F.op===">="&&_>=F.value||F.op==="<"&&_<F.value||F.op==="<="&&_<=F.value||F.op==="="&&_===F.value)return`rhq-tone-${F.tone}`}return""},C=typeof l?.error==="string"&&l.error.trim()?l.error.trim():null,y=Array.isArray(l?.columns)&&l.columns.length>0&&Array.isArray(l?.tableRows),A=y?l.columns:[],N=y?l.tableRows.map((_)=>({label:String(_.label??""),cells:A.map((L)=>{let F=Number(_[L.key]??0);return{raw:Number.isFinite(F)?F:0,text:f(Number.isFinite(F)?F:0,L.unit),tone:S(Number.isFinite(F)?F:0,L.key)}})})):[],g=Array.isArray(l?.series)?l.series:[],M=g.reduce((_,L)=>_+(Number.isFinite(L?.total)?Number(L.total):0),0),q=g.every((_)=>!Number.isFinite(_?.total)||Number(_.total)>=0),T=y?[]:g.slice().sort((_,L)=>(Number.isFinite(L?.total)?Number(L.total):0)-(Number.isFinite(_?.total)?Number(_.total):0)).map((_,L)=>{let F=Number.isFinite(_?.total)?Number(_.total):0;return{key:_.key==="total"?o||"Total":_.key,color:V(L,_.key),rawValue:F,value:f(F),tone:S(F),share:q&&M>0?`${Math.round(F/M*100)}%`:"-"}}),E=y?N.length===0:T.length===0||T.every((_)=>_.rawValue===0),w=y?N.length>8:T.length>8,p="No data in this range",n="";if(n+=`<figure class="flex flex-col m-0 h-full">
            <div class="flex gap-2 items-center justify-between mb-3">
              `,o)n+=`
                <figcaption class="font-medium text-ink text-sm">`,n+=e(o),n+=`</figcaption>
              `;if(!C&&!E&&w)n+=`
                <input
                  type="search"
                  class="rhq-table-search"
                  placeholder="Filter rows..."
                  aria-label="Filter table rows"
                />
              `;if(n+=`</div>

            `,C)n+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,n+=e(C),n+=`</p>
              </div>
            `;else if(E)n+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="14" height="12" rx="1.5" />
                  <path d="M3 8.5h14M8.5 8.5V16" />
                </svg>
                <p class="text-muted text-sm">`,n+=e("No data in this range"),n+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else if(y){n+=`
              <div class="flex-1 min-h-0">
                <div class="overflow-auto h-full rhq-table-scroll" tabindex="0" role="region" aria-label="`,n+=e(o||u),n+=`, scrollable table">
                  <table class="w-full text-sm border-collapse rhq-sortable-table">
                    <thead class="sticky top-0 bg-panel">
                      <tr class="text-left border-b border-line">
                        <th scope="col" data-sort-col="0" data-sort-type="text" class="pr-3 py-2 font-medium text-subtle text-xs rhq-th-sort"><button type="button" class="rhq-sort-btn">`,n+=e(u),n+=`</button></th>
                        `;for(let _ of a(A))n+=`
                          <th scope="col" data-sort-col="`,n+=e(loop.index+1),n+='" data-sort-type="num" class="px-3 py-2 font-medium text-right text-subtle text-xs rhq-th-sort"><button type="button" class="rhq-sort-btn">',n+=e(_.label),n+=`</button></th>
                        `;n+=`</tr>
                    </thead>
                    <tbody>
                      `;for(let _ of a(N)){n+=`
                        <tr class="border-b border-line last:border-0 rhq-table-row" data-label="`,n+=e(_.label),n+=`">
                          <td class="pr-3 py-2 text-ink" data-sort-val="`,n+=e(_.label),n+='">',n+=e(_.label),n+=`</td>
                          `;for(let L of a(_.cells))n+=`
                            <td class="px-3 py-2 text-ink text-right num `,n+=e(L.tone),n+='" data-sort-val="',n+=e(L.raw),n+='">',n+=e(L.text),n+=`</td>
                          `;n+=`</tr>
                      `}n+=`</tbody>
                  </table>
                </div>
              </div>
            `}else{n+=`<div class="flex-1 min-h-0">
                <div class="overflow-auto h-full rhq-table-scroll" tabindex="0" role="region" aria-label="`,n+=e(o||u),n+=`, scrollable table">
                  <table class="w-full text-sm border-collapse rhq-sortable-table">
                    <thead class="sticky top-0 bg-panel">
                      <tr class="text-left border-b border-line">
                        <th scope="col" data-sort-col="0" data-sort-type="text" class="pr-3 py-2 font-medium text-subtle text-xs rhq-th-sort"><button type="button" class="rhq-sort-btn">`,n+=e(u),n+=`</button></th>
                        <th scope="col" data-sort-col="1" data-sort-type="num" class="px-3 py-2 font-medium text-right text-subtle text-xs rhq-th-sort"><button type="button" class="rhq-sort-btn">Value</button></th>
                        <th scope="col" data-sort-col="2" data-sort-type="num" class="pl-3 py-2 font-medium text-right text-subtle text-xs rhq-th-sort"><button type="button" class="rhq-sort-btn">Share</button></th>
                      </tr>
                    </thead>
                    <tbody>
                      `;for(let _ of a(T))n+=`
                        <tr class="border-b border-line last:border-0 rhq-table-row" data-series="`,n+=e(_.key),n+='" data-label="',n+=e(_.key),n+='" data-value="',n+=e(_.value),n+=`">
                          <td class="pr-3 py-2" data-sort-val="`,n+=e(_.key),n+=`">
                            <span class="flex gap-2 items-center text-ink">
                              <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: `,n+=e(_.color),n+=`"></span>
                              `,n+=e(_.key),n+=`
                            </span>
                          </td>
                          <td class="px-3 py-2 text-ink text-right num `,n+=e(_.tone),n+='" data-sort-val="',n+=e(_.rawValue),n+='">',n+=e(_.value),n+=`</td>
                          <td class="pl-3 py-2 text-muted text-right num" data-sort-val="`,n+=e(_.rawValue),n+='">',n+=e(_.share),n+=`</td>
                        </tr>
                      `;n+=`</tbody>
                  </table>
                </div>
              </div>
            `}return n+="</figure>",n}finally{this._scopeRenderDepth--}}}U(ye,{tag:"stacks-table-chart",template:`<figure class="flex flex-col m-0 h-full">
    <div class="flex gap-2 items-center justify-between mb-3">
      @if (title)
        <figcaption class="font-medium text-ink text-sm">{{ title }}</figcaption>
      @endif
      @if (!error && !empty && showSearch)
        <input
          type="search"
          class="rhq-table-search"
          placeholder="Filter rows..."
          aria-label="Filter table rows"
        />
      @endif
    </div>

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="text-subtle rhq-icon-lg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="14" height="12" rx="1.5" />
          <path d="M3 8.5h14M8.5 8.5V16" />
        </svg>
        <p class="text-muted text-sm">{{ emptyMessage }}</p>
        <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
      </div>
    @elseif (hasMultiCols)
      <div class="flex-1 min-h-0">
        <div class="overflow-auto h-full rhq-table-scroll" tabindex="0" role="region" aria-label="{{ title || label }}, scrollable table">
          <table class="w-full text-sm border-collapse rhq-sortable-table">
            <thead class="sticky top-0 bg-panel">
              <tr class="text-left border-b border-line">
                <th scope="col" data-sort-col="0" data-sort-type="text" class="pr-3 py-2 font-medium text-subtle text-xs rhq-th-sort"><button type="button" class="rhq-sort-btn">{{ label }}</button></th>
                @foreach (multiColumns as col)
                  <th scope="col" data-sort-col="{{ loop.index + 1 }}" data-sort-type="num" class="px-3 py-2 font-medium text-right text-subtle text-xs rhq-th-sort"><button type="button" class="rhq-sort-btn">{{ col.label }}</button></th>
                @endforeach
              </tr>
            </thead>
            <tbody>
              @foreach (multiRows as row)
                <tr class="border-b border-line last:border-0 rhq-table-row" data-label="{{ row.label }}">
                  <td class="pr-3 py-2 text-ink" data-sort-val="{{ row.label }}">{{ row.label }}</td>
                  @foreach (row.cells as cell)
                    <td class="px-3 py-2 text-ink text-right num {{ cell.tone }}" data-sort-val="{{ cell.raw }}">{{ cell.text }}</td>
                  @endforeach
                </tr>
              @endforeach
            </tbody>
          </table>
        </div>
      </div>
    @else
      <div class="flex-1 min-h-0">
        <div class="overflow-auto h-full rhq-table-scroll" tabindex="0" role="region" aria-label="{{ title || label }}, scrollable table">
          <table class="w-full text-sm border-collapse rhq-sortable-table">
            <thead class="sticky top-0 bg-panel">
              <tr class="text-left border-b border-line">
                <th scope="col" data-sort-col="0" data-sort-type="text" class="pr-3 py-2 font-medium text-subtle text-xs rhq-th-sort"><button type="button" class="rhq-sort-btn">{{ label }}</button></th>
                <th scope="col" data-sort-col="1" data-sort-type="num" class="px-3 py-2 font-medium text-right text-subtle text-xs rhq-th-sort"><button type="button" class="rhq-sort-btn">Value</button></th>
                <th scope="col" data-sort-col="2" data-sort-type="num" class="pl-3 py-2 font-medium text-right text-subtle text-xs rhq-th-sort"><button type="button" class="rhq-sort-btn">Share</button></th>
              </tr>
            </thead>
            <tbody>
              @foreach (rows as row)
                <tr class="border-b border-line last:border-0 rhq-table-row" data-series="{{ row.key }}" data-label="{{ row.key }}" data-value="{{ row.value }}">
                  <td class="pr-3 py-2" data-sort-val="{{ row.key }}">
                    <span class="flex gap-2 items-center text-ink">
                      <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: {{ row.color }}"></span>
                      {{ row.key }}
                    </span>
                  </td>
                  <td class="px-3 py-2 text-ink text-right num {{ row.tone }}" data-sort-val="{{ row.rawValue }}">{{ row.value }}</td>
                  <td class="pl-3 py-2 text-muted text-right num" data-sort-val="{{ row.rawValue }}">{{ row.share }}</td>
                </tr>
              @endforeach
            </tbody>
          </table>
        </div>
      </div>
    @endif
  </figure>`,styles:"",shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},label:{type:"string",default:"Series",reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var lt=ye;class ge extends B{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:a,entries:c,valueAt:b}=t,{body:l,title:o}=this._props(),u=typeof l==="string"?l.trim():"",x="";if(x+=`<div class="flex flex-col justify-center h-full">
            `,o)x+=`
              <p class="mb-1 font-medium text-ink text-sm">`,x+=e(o),x+=`</p>
            `;if(u)x+=`
              <p class="max-w-[65ch] leading-relaxed text-muted text-sm whitespace-pre-line">`,x+=e(l),x+=`</p>
            `;else x+=`<p class="text-sm text-subtle">Empty note</p>
            `;return x+="</div>",x}finally{this._scopeRenderDepth--}}}U(ge,{tag:"stacks-text-block",template:`<div class="flex flex-col justify-center h-full">
    @if (title)
      <p class="mb-1 font-medium text-ink text-sm">{{ title }}</p>
    @endif
    @if (text)
      <p class="max-w-[65ch] leading-relaxed text-muted text-sm whitespace-pre-line">{{ body }}</p>
    @else
      <p class="text-sm text-subtle">Empty note</p>
    @endif
  </div>`,styles:"",shadowMode:!1,progressive:!0,properties:{body:{type:"string",reflect:!0},title:{type:"string",reflect:!0}},eventTypes:[],bindings:[]});var at=ge;export{ue as BarChart,Ke as BarChartElement,de as BigNumber,Xe as BigNumberElement,fe as ComboChart,Je as ComboChartElement,pe as DonutChart,Qe as DonutChartElement,he as FunnelChart,et as FunnelChartElement,xe as HeatmapChart,tt as HeatmapChartElement,me as LineChart,st as LineChartElement,be as PivotTable,rt as PivotTableElement,ye as TableChart,lt as TableChartElement,ge as TextBlock,at as TextBlockElement};

/*
 * Shared interactive runtime for ReportsHQ chart web components:
 *  - Roving-tabindex keyboard navigation (ArrowLeft/Right/Home/End on bars,
 *    line points, donut slices; 2D Arrow keys on heatmap grids)
 *  - Accessible hover/focus/touch tooltip (WCAG 1.4.13 compliant: Escape
 *    dismisses, viewport-clamped) and LineChart vertical crosshair
 *  - Click/Enter selection dispatching `rhq:select` for cross-filtering & drill-through
 *  - Client-side TableChart column sorting and row filtering
 *  - Zero-dependency per-chart SVG/PNG snapshot export (`window.reportshqExportChart`)
 *  - Standalone `<reportshq-report>` full-report embed custom element
 */
;(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined' || window.__rhqChartsInteract)
    return
  window.__rhqChartsInteract = true

  const MARK_SELECTOR = '.chart-hit, .chart-bar, .chart-slice, .heat-cell'
  let tooltipEl = null
  let activeTarget = null
  let activeCrosshair = null

  function ensureTooltip() {
    if (tooltipEl && tooltipEl.isConnected)
      return tooltipEl
    tooltipEl = document.createElement('div')
    tooltipEl.id = 'rhq-chart-tooltip'
    tooltipEl.setAttribute('role', 'tooltip')
    tooltipEl.hidden = true
    document.body.appendChild(tooltipEl)
    return tooltipEl
  }

  function hideCrosshair() {
    if (activeCrosshair) {
      activeCrosshair.setAttribute('hidden', '')
      activeCrosshair = null
    }
  }

  function hideTooltip() {
    if (tooltipEl)
      tooltipEl.hidden = true
    activeTarget = null
    hideCrosshair()
  }

  function showTooltipFor(target, pointerEvent) {
    if (!target || !target.matches || !target.matches(MARK_SELECTOR))
      return
    const series = target.getAttribute('data-series') || ''
    const label = target.getAttribute('data-label') || ''
    const value = target.getAttribute('data-value') || ''
    const fallback = target.getAttribute('aria-label') || ''
    if (!value && !fallback)
      return

    const tip = ensureTooltip()
    tip.textContent = ''
    if (value) {
      if (series && series !== 'total') {
        const sEl = document.createElement('div')
        sEl.className = 'rhq-tip-series'
        sEl.textContent = series
        tip.appendChild(sEl)
      }
      const row = document.createElement('div')
      row.className = 'rhq-tip-row'
      if (label) {
        const lEl = document.createElement('span')
        lEl.className = 'rhq-tip-label'
        lEl.textContent = label
        row.appendChild(lEl)
      }
      const vEl = document.createElement('strong')
      vEl.className = 'rhq-tip-value'
      vEl.textContent = value
      row.appendChild(vEl)
      tip.appendChild(row)
    }
    else {
      tip.textContent = fallback
    }

    tip.hidden = false
    activeTarget = target

    const rect = target.getBoundingClientRect()
    const anchorX = pointerEvent && typeof pointerEvent.clientX === 'number' ? pointerEvent.clientX : (rect.left + rect.width / 2)
    const anchorY = pointerEvent && typeof pointerEvent.clientY === 'number' ? pointerEvent.clientY : rect.top
    const tipRect = tip.getBoundingClientRect()
    const margin = 10
    const left = Math.min(window.innerWidth - tipRect.width - margin, Math.max(margin, anchorX - tipRect.width / 2))
    let top = anchorY - tipRect.height - 12
    if (top < margin)
      top = Math.min(window.innerHeight - tipRect.height - margin, anchorY + 14)

    tip.style.left = `${Math.round(left)}px`
    tip.style.top = `${Math.round(top)}px`

    if (target.classList.contains('chart-hit')) {
      const svg = target.closest('svg')
      const cx = target.getAttribute('cx')
      const line = svg ? svg.querySelector('.chart-crosshair') : null
      if (line && cx !== null) {
        if (activeCrosshair && activeCrosshair !== line)
          activeCrosshair.setAttribute('hidden', '')
        line.setAttribute('x1', cx)
        line.setAttribute('x2', cx)
        line.removeAttribute('hidden')
        activeCrosshair = line
      }
    }
    else {
      hideCrosshair()
    }
  }

  function moveFocus(list, current, nextIndex) {
    if (!list.length)
      return
    const idx = Math.max(0, Math.min(list.length - 1, nextIndex))
    const target = list[idx]
    if (!target || target === current)
      return
    current.setAttribute('tabindex', '-1')
    target.setAttribute('tabindex', '0')
    target.focus()
    showTooltipFor(target, null)
  }

  function emitSelect(target) {
    const host = target.closest('[data-block-id], stacks-bar-chart, stacks-line-chart, stacks-donut-chart, stacks-table-chart, stacks-pivot-table, stacks-combo-chart, stacks-heatmap-chart')
    const blockIdAttr = host ? host.getAttribute('data-block-id') : null
    const detail = {
      blockId: blockIdAttr ? Number(blockIdAttr) : null,
      series: target.getAttribute('data-series') || '',
      label: target.getAttribute('data-label') || '',
      bucket: target.getAttribute('data-bucket') || '',
      value: target.getAttribute('data-value') || '',
    }
    target.dispatchEvent(new CustomEvent('rhq:select', { bubbles: true, composed: true, detail }))
  }

  document.addEventListener('click', (event) => {
    // 1. Sortable TableChart column header click
    const th = event.target && event.target.closest ? event.target.closest('th[data-sort-col]') : null
    if (th) {
      const table = th.closest('table.rhq-sortable-table')
      const tbody = table ? table.querySelector('tbody') : null
      if (table && tbody) {
        const colIdx = Number(th.getAttribute('data-sort-col') || '0')
        const sortType = th.getAttribute('data-sort-type') || 'text'
        const currentDir = th.getAttribute('aria-sort') === 'ascending' ? 'ascending' : th.getAttribute('aria-sort') === 'descending' ? 'descending' : 'none'
        const nextDir = currentDir === 'descending' ? 'ascending' : 'descending'
        for (const header of table.querySelectorAll('th[data-sort-col]'))
          header.removeAttribute('aria-sort')
        th.setAttribute('aria-sort', nextDir)

        const rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'))
        rows.sort((a, b) => {
          const aCell = a.children[colIdx]
          const bCell = b.children[colIdx]
          const aRaw = aCell ? (aCell.getAttribute('data-sort-val') ?? aCell.textContent ?? '') : ''
          const bRaw = bCell ? (bCell.getAttribute('data-sort-val') ?? bCell.textContent ?? '') : ''
          const cmp = sortType === 'num'
            ? (Number(aRaw) || 0) - (Number(bRaw) || 0)
            : String(aRaw).localeCompare(String(bRaw))
          return nextDir === 'ascending' ? cmp : -cmp
        })
        for (const r of rows)
          tbody.appendChild(r)
      }
      return
    }

    // 2. Mark or table row selection for cross-filtering / drill-through
    const mark = event.target && event.target.closest ? event.target.closest(`${MARK_SELECTOR}, .rhq-table-row`) : null
    if (mark)
      emitSelect(mark)
  })

  // Live row filter for TableChart `.rhq-table-search`
  document.addEventListener('input', (event) => {
    const input = event.target && event.target.matches && event.target.matches('.rhq-table-search') ? event.target : null
    if (!input)
      return
    const figure = input.closest('figure')
    if (!figure)
      return
    const needle = String(input.value || '').trim().toLowerCase()
    for (const row of figure.querySelectorAll('tbody tr')) {
      const text = (row.textContent || '').toLowerCase()
      row.hidden = needle.length > 0 && !text.includes(needle)
    }
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (activeTarget)
        hideTooltip()
      return
    }

    const target = event.target
    if (!target || !target.matches || !target.matches(MARK_SELECTOR))
      return

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      emitSelect(target)
      return
    }

    const key = event.key
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'Home' && key !== 'End')
      return

    if (target.classList.contains('heat-cell')) {
      const grid = target.closest('[role="grid"]')
      if (!grid)
        return
      const row = Number(target.getAttribute('data-row') || '0')
      const col = Number(target.getAttribute('data-col') || '0')
      const rows = Array.prototype.slice.call(grid.querySelectorAll('[role="row"]'))
      const currentRowCells = rows[row] ? Array.prototype.slice.call(rows[row].querySelectorAll('.heat-cell')) : []
      let nextRow = row
      let nextCol = col
      if (key === 'ArrowLeft') nextCol = Math.max(0, col - 1)
      else if (key === 'ArrowRight') nextCol = Math.min(currentRowCells.length - 1, col + 1)
      else if (key === 'ArrowUp') nextRow = Math.max(0, row - 1)
      else if (key === 'ArrowDown') nextRow = Math.min(rows.length - 1, row + 1)
      else if (key === 'Home') nextCol = 0
      else if (key === 'End') nextCol = Math.max(0, currentRowCells.length - 1)

      const targetRowCells = rows[nextRow] ? Array.prototype.slice.call(rows[nextRow].querySelectorAll('.heat-cell')) : []
      const dest = targetRowCells[Math.min(nextCol, Math.max(0, targetRowCells.length - 1))]
      if (dest && dest !== target) {
        event.preventDefault()
        target.setAttribute('tabindex', '-1')
        dest.setAttribute('tabindex', '0')
        dest.focus()
        showTooltipFor(dest, null)
      }
      return
    }

    const host = target.closest('stacks-bar-chart, stacks-line-chart, stacks-donut-chart, stacks-combo-chart, svg')
    if (!host)
      return
    const selector = target.classList.contains('chart-bar')
      ? '.chart-bar[tabindex]'
      : target.classList.contains('chart-hit')
        ? '.chart-hit[tabindex]'
        : '.chart-slice[tabindex]'
    const marks = Array.prototype.slice.call(host.querySelectorAll(selector))
    const curIdx = marks.indexOf(target)
    if (curIdx === -1)
      return

    let nextIdx = curIdx
    if (key === 'ArrowLeft' || key === 'ArrowUp') nextIdx = Math.max(0, curIdx - 1)
    else if (key === 'ArrowRight' || key === 'ArrowDown') nextIdx = Math.min(marks.length - 1, curIdx + 1)
    else if (key === 'Home') nextIdx = 0
    else if (key === 'End') nextIdx = marks.length - 1

    if (nextIdx !== curIdx) {
      event.preventDefault()
      moveFocus(marks, target, nextIdx)
    }
  })

  document.addEventListener('pointerover', (event) => {
    const target = event.target && event.target.closest ? event.target.closest(MARK_SELECTOR) : null
    if (target)
      showTooltipFor(target, event)
  })

  document.addEventListener('pointermove', (event) => {
    if (activeTarget && event.target && event.target.closest && event.target.closest(MARK_SELECTOR) === activeTarget)
      showTooltipFor(activeTarget, event)
  })

  document.addEventListener('pointerout', (event) => {
    if (!activeTarget)
      return
    const related = event.relatedTarget
    if (related && (related === tooltipEl || (tooltipEl && tooltipEl.contains(related))))
      return
    const leaving = event.target && event.target.closest ? event.target.closest(MARK_SELECTOR) : null
    if (leaving === activeTarget)
      hideTooltip()
  })

  document.addEventListener('focusin', (event) => {
    const target = event.target && event.target.closest ? event.target.closest(MARK_SELECTOR) : null
    if (target)
      showTooltipFor(target, null)
  })

  document.addEventListener('focusout', (event) => {
    if (activeTarget && event.target === activeTarget)
      hideTooltip()
  })

  window.addEventListener('scroll', hideTooltip, { passive: true, capture: true })

  /**
   * Zero-dependency chart snapshot exporter (SVG or PNG) for any ReportsHQ
   * chart element or container containing an `<svg>`.
   */
  window.reportshqExportChart = function reportshqExportChart(element, format, baseName) {
    const svg = element && element.tagName && element.tagName.toLowerCase() === 'svg'
      ? element
      : element && element.querySelector
        ? element.querySelector('svg')
        : null
    if (!svg)
      return false

    const clone = svg.cloneNode(true)
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    const box = svg.getBoundingClientRect()
    const width = Math.max(320, Math.round(box.width || 720))
    const height = Math.max(180, Math.round(box.height || 260))
    clone.setAttribute('width', String(width))
    clone.setAttribute('height', String(height))

    const serialized = new XMLSerializer().serializeToString(clone)
    const slug = String(baseName || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart'

    const triggerDownload = (href, name) => {
      const a = document.createElement('a')
      a.href = href
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
    }

    if (format === 'svg') {
      const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      triggerDownload(url, `${slug}.svg`)
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return true
    }

    const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)
    const img = new Image()
    img.onload = () => {
      const scale = 2
      const canvas = document.createElement('canvas')
      canvas.width = width * scale
      canvas.height = height * scale
      const ctx = canvas.getContext('2d')
      if (ctx) {
        const bg = getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() || '#ffffff'
        ctx.fillStyle = bg
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.scale(scale, scale)
        ctx.drawImage(img, 0, 0, width, height)
        triggerDownload(canvas.toDataURL('image/png'), `${slug}.png`)
      }
      URL.revokeObjectURL(url)
    }
    img.onerror = () => URL.revokeObjectURL(url)
    img.src = url
    return true
  }

  /**
   * Standalone `<reportshq-report src="/api/reports/sales">` custom element.
   *
   * Renders a full interactive report (preset pills, tabs, refresh, 12-column
   * grid, cross-filtering, drill-through drawer, and CSV/XLSX downloads) with
   * one HTML tag.
   */
  if (typeof customElements !== 'undefined' && !customElements.get('reportshq-report')) {
    const TAG_MAP = {
      big_number: 'stacks-big-number',
      line: 'stacks-line-chart',
      area: 'stacks-line-chart',
      area_stacked: 'stacks-line-chart',
      bar: 'stacks-bar-chart',
      bar_stacked: 'stacks-bar-chart',
      bar_stacked_100: 'stacks-bar-chart',
      donut: 'stacks-donut-chart',
      table: 'stacks-table-chart',
      pivot: 'stacks-pivot-table',
      combo: 'stacks-combo-chart',
      funnel: 'stacks-funnel-chart',
      heatmap: 'stacks-heatmap-chart',
      note: 'stacks-text-block',
    }
    const PRESETS = [
      ['7d', '7d'],
      ['30d', '30d'],
      ['90d', '90d'],
      ['mtd', 'MTD'],
      ['qtd', 'QTD'],
      ['ytd', 'YTD'],
    ]

    class ReportsHQReportElement extends HTMLElement {
      constructor() {
        super()
        this._preset = ''
        this._tab = ''
        this._filters = {}
        this._payload = null
      }

      connectedCallback() {
        const inlineData = this.getAttribute('data')
        if (inlineData) {
          try {
            this._payload = JSON.parse(inlineData)
            this.render()
            return
          }
          catch {
            // Fall through to src fetch
          }
        }
        this.load(false)
      }

      async load(fresh) {
        const src = this.getAttribute('src')
        if (!src)
          return
        const url = new URL(src, window.location.href)
        if (this._preset)
          url.searchParams.set('preset', this._preset)
        if (fresh)
          url.searchParams.set('fresh', '1')
        for (const [k, v] of Object.entries(this._filters)) {
          if (v)
            url.searchParams.set(`filter.${k}`, String(v))
        }
        try {
          const res = await fetch(url.toString(), { credentials: 'same-origin' })
          if (!res.ok)
            throw new Error(`Could not load report (HTTP ${res.status}).`)
          this._payload = await res.json()
          this.render()
        }
        catch (err) {
          this.textContent = ''
          const p = document.createElement('p')
          p.setAttribute('role', 'status')
          p.textContent = err instanceof Error ? err.message : 'Could not load report.'
          this.appendChild(p)
        }
      }

      render() {
        const data = this._payload
        if (!data || !Array.isArray(data.blocks))
          return
        this.textContent = ''

        const bar = document.createElement('div')
        bar.className = 'rhq-embed-bar'

        // Preset pills
        const pills = document.createElement('div')
        pills.className = 'rhq-embed-pills'
        for (const [key, label] of PRESETS) {
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'rhq-embed-pill'
          btn.textContent = label
          btn.setAttribute('aria-pressed', String(this._preset === key))
          btn.addEventListener('click', () => {
            this._preset = this._preset === key ? '' : key
            this.load(false)
          })
          pills.appendChild(btn)
        }

        // Active cross-filter chips
        for (const [k, v] of Object.entries(this._filters)) {
          const chip = document.createElement('button')
          chip.type = 'button'
          chip.className = 'rhq-embed-pill'
          chip.setAttribute('aria-pressed', 'true')
          chip.textContent = `${k}: ${v} x`
          chip.addEventListener('click', () => {
            delete this._filters[k]
            this.load(false)
          })
          pills.appendChild(chip)
        }
        bar.appendChild(pills)

        // Refresh button
        const actions = document.createElement('div')
        actions.className = 'rhq-embed-pills'
        if (this.getAttribute('src')) {
          const refresh = document.createElement('button')
          refresh.type = 'button'
          refresh.className = 'rhq-embed-pill'
          refresh.textContent = 'Refresh'
          refresh.addEventListener('click', () => this.load(true))
          actions.appendChild(refresh)
        }
        bar.appendChild(actions)
        this.appendChild(bar)

        // Tabs if blocks declare `tab`
        const tabs = Array.from(new Set(data.blocks.map(b => b.tab).filter(Boolean)))
        if (tabs.length > 1) {
          if (!this._tab || !tabs.includes(this._tab))
            this._tab = tabs[0]
          const tabBar = document.createElement('div')
          tabBar.className = 'rhq-embed-pills'
          tabBar.setAttribute('role', 'tablist')
          for (const tab of tabs) {
            const btn = document.createElement('button')
            btn.type = 'button'
            btn.className = 'rhq-embed-pill'
            btn.setAttribute('role', 'tab')
            btn.setAttribute('aria-pressed', String(this._tab === tab))
            btn.textContent = tab
            btn.addEventListener('click', () => {
              this._tab = tab
              this.render()
            })
            tabBar.appendChild(btn)
          }
          this.appendChild(tabBar)
        }

        const grid = document.createElement('div')
        grid.className = 'rhq-grid'
        const visibleBlocks = tabs.length > 1 ? data.blocks.filter(b => !b.tab || b.tab === this._tab) : data.blocks

        for (const block of visibleBlocks) {
          const cell = document.createElement('div')
          cell.className = 'rhq-cell'
          cell.style.gridColumn = `${(block.x || 0) + 1} / span ${block.w || 4}`
          cell.style.gridRow = `${(block.y || 0) + 1} / span ${block.h || 4}`

          const tag = TAG_MAP[block.kind] || 'stacks-text-block'
          const el = document.createElement(tag)
          if (block.id !== undefined)
            el.setAttribute('data-block-id', String(block.id))
          if (block.title)
            el.setAttribute('title', block.title)
          if (block.body)
            el.setAttribute('body', block.body)
          if (block.unit)
            el.setAttribute('unit', block.unit)
          if (block.currency)
            el.setAttribute('currency', block.currency)
          if (block.invert)
            el.setAttribute('invert', 'true')
          if (block.kind === 'area')
            el.setAttribute('variant', 'area')
          else if (block.kind === 'area_stacked')
            el.setAttribute('variant', 'area_stacked')
          else if (block.kind === 'bar_stacked')
            el.setAttribute('variant', 'stacked')
          else if (block.kind === 'bar_stacked_100')
            el.setAttribute('variant', 'stacked_100')
          if (block.kind !== 'note')
            el.setAttribute('result', JSON.stringify(block))

          el.addEventListener('rhq:select', (ev) => {
            const detail = ev.detail || {}
            const dimKey = block.queryMeta && block.queryMeta.dimensionKey
            const picked = detail.series || detail.label
            if (dimKey && picked && picked !== 'total' && this.getAttribute('src')) {
              this._filters[dimKey] = picked
              this.load(false)
            }
          })

          cell.appendChild(el)
          grid.appendChild(cell)
        }

        this.appendChild(grid)
      }
    }

    customElements.define('reportshq-report', ReportsHQReportElement)
  }
})()
