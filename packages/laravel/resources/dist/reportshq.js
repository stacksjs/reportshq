var pe=globalThis.HTMLElement||class{},he=(t)=>String(t??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;"),K=(t,e)=>{let r=e.trim().split(".");if(r[0]==="this")r.shift();if(!r.length)return t;let n=r.shift(),c=t._values&&Object.prototype.hasOwnProperty.call(t._values,n)?t._values[n]:t[n];for(let d of r)c=c?.[d];return typeof c==="function"?c.call(t):c},fe=(t,e,r)=>{if(t===null)return e==="boolean"?!1:r;if(e==="boolean")return t!=="false"&&t!=="0";if(e==="number")return Number(t);if(e==="object"||e==="array")try{return JSON.parse(t)}catch{return r}return t},ke=(t,e)=>{if(t==null||t===!1)return null;if(e==="boolean")return"";if(e==="object"||e==="array")return JSON.stringify(t);return String(t)},Me=(t,e)=>{if(t==null||e!=="object"&&e!=="array")return t;if(typeof structuredClone==="function")return structuredClone(t);return JSON.parse(JSON.stringify(t))},le=(t)=>Me(t.default??{string:"",number:0,boolean:!1,object:{},array:[]}[t.type],t.type);class F extends pe{static definition={};static get observedAttributes(){return this.definition.observedAttributes||[]}constructor(){super();this._values=Object.create(null),this._reflecting=!1,this._connected=!1,this._hasConnected=!1,this._initializing=!1,this._updatePending=!1,this._listeners=new Map,this._scopeStates=[],this._scopeDerived=[],this._scopeEffects=[],this._scopeSubscriptions=[],this._scopeMounts=[],this._scopeDestroys=[],this._scopeConnectionDestroys=[],this._scopeMountCleanups=[];let t=this.constructor.definition;for(let[e,r]of Object.entries(t.properties||{}))this._values[e]=le(r);if(t.shadowMode&&this.attachShadow&&!this.shadowRoot)this._closedRoot=this.attachShadow({mode:t.shadowMode})}get updateComplete(){return this._updateComplete||Promise.resolve()}get renderRoot(){return this._closedRoot||this.shadowRoot||this}connectedCallback(){if(this._connected)return;this._connected=!0,this._initializing=!0;let t=this.constructor.definition;for(let[c,d]of Object.entries(t.properties||{})){let i=d.attribute===!1?null:d.attribute||c.replace(/[A-Z]/g,(l)=>"-"+l.toLowerCase());if(i&&this.hasAttribute?.(i))this._values[c]=fe(this.getAttribute(i),d.type,le(d))}for(let c of Object.keys(t.properties||{}))this._upgradeProperty(c);this._initializing=!1;let r=[...this.renderRoot.childNodes||[]].some((c)=>c.nodeType!==3||c.textContent.trim()),n=!this._hasConnected;if(!(n&&t.progressive&&r))this._render();else{if(typeof this.render==="function")this.render(oe);this._upgradeDeclarativeEvents()}if(this._bindEvents(),n)this._hasConnected=!0,this.setAttribute?.("hydrated",""),this.dispatchEvent?.(new CustomEvent("stx:hydrated",{bubbles:!0,composed:!0}));this._runScopeMounts();try{this.onConnect?.()}catch(c){console.error("[stx] onConnect failed",c)}}disconnectedCallback(){this._connected=!1;try{this.onDisconnect?.()}catch(t){console.error("[stx] onDisconnect failed",t)}finally{this._disposeScopeEffects();for(let t of this._scopeSubscriptions.splice(0))try{t?.()}catch(e){console.error("[stx] scope subscription cleanup failed",e)}for(let t of[...this._scopeDestroys.splice(0),...this._scopeConnectionDestroys.splice(0),...this._scopeMountCleanups.splice(0)])try{t()}catch(e){console.error("[stx] scope cleanup failed",e)}for(let[t,e]of this._listeners)if(typeof e==="function")this.renderRoot.removeEventListener(t,e);else this.renderRoot.removeEventListener(t,e.listener,e.capture);this._listeners.clear()}}attributeChangedCallback(t,e,r){if(e===r||this._reflecting)return;let n=this.constructor.definition,c=n.attributeToProperty?.[t];if(!c)return;let d=n.properties[c],i=fe(r,d.type,le(d));if(!Object.is(this._values[c],i))this._values[c]=i,this.requestUpdate()}_props(){return this._values}requestUpdate(){if(!this._connected||this._initializing||this._updatePending)return this.updateComplete;return this._updatePending=!0,this._updateComplete=new Promise((t)=>{queueMicrotask(()=>{if(this._updatePending=!1,this._connected)this._render();t()})}),this._updateComplete}emit(t,e,r={}){return this.dispatchEvent(new CustomEvent(t,{detail:e,bubbles:!0,composed:!0,...r}))}_disposeScopeEffects(){for(let t of this._scopeEffects.splice(0))try{t()}catch(e){console.error("[stx] effect cleanup failed",e)}}_runScopeMounts(){for(let t of this._scopeMounts)try{let e=t();if(typeof e==="function")this._scopeMountCleanups.push(e)}catch(e){console.error("[stx] onMount failed",e)}}_emitScope(t,...e){return this.emit(t,e.length===1?e[0]:e,{cancelable:!0})}_callScopeMethod(t,e){if(!this._scopeRenderDepth&&(!this._scopeMethods||this._updatePending))this.render(oe);return this._scopeMethods[t].apply(this,e)}_upgradeProperty(t){if(!Object.prototype.hasOwnProperty.call(this,t))return;let e=this[t];delete this[t],this[t]=e}_upgradeDeclarativeEvents(){for(let t of this.renderRoot.querySelectorAll?.("*")||[]){let e=t.getAttributeNames?.()||[...t.attributes||[]].filter(Boolean).map((r)=>r.name);for(let r of e){if(!r?.startsWith("@"))continue;let[n,...c]=r.slice(1).split(".");if(t.setAttribute("data-stx-on-"+n,t.getAttribute(r)),c.length)t.setAttribute("data-stx-mod-"+n,c.join(" "));t.removeAttribute(r)}}}_bindEvents(){let t=new Set(["focus","blur","mouseenter","mouseleave","scroll","load","error"]);for(let e of this.constructor.definition.eventTypes||[]){if(this._listeners.has(e))continue;let r=t.has(e),n=(c)=>{let d="[data-stx-on-"+e+"]",i=c.target?.closest?.(d);if(!i||!this.renderRoot.contains(i))return;let l=(i.getAttribute("data-stx-mod-"+e)||"").split(" ");if(l.includes("self")&&i!==c.target)return;if(l.includes("prevent"))c.preventDefault();if(l.includes("stop"))c.stopPropagation();let u=i.getAttribute("data-stx-on-"+e);if(this._handlers?.[u])this._handlers[u](c);else if(typeof this[u]==="function")this[u](c)};this.renderRoot.addEventListener(e,n,r),this._listeners.set(e,{listener:n,capture:r})}}_render(){let t=this.constructor.definition,e=this.renderRoot,r=e.activeElement||(e.contains?.(globalThis.document?.activeElement)?globalThis.document.activeElement:null),n=r?.getAttribute?.("data-key")?"data-key":r?.id?"id":"name",c=r?.getAttribute?.(n),d=n==="name"&&r?.type==="radio"?r.value:null,i=r?.selectionStart,l=r?.selectionEnd,u=Number.isInteger(i)&&Number.isInteger(l)?[i,l,r.selectionDirection]:null,h=typeof this.render==="function"?this.render(oe):t.template.replace(new RegExp("\\{!!\\s*([\\w$.]+)\\s*!!\\}","g"),(m,f)=>String(K(this,f)??"")).replace(new RegExp("\\{\\{\\s*([\\w$.]+)\\s*\\}\\}","g"),(m,f)=>he(K(this,f)));if(t.shadowMode&&t.styles)h="<style>"+t.styles+"</style>"+h;if(e.innerHTML=h,this._applyBindings(),this._bindEvents(),c){let m=globalThis.CSS?.escape?globalThis.CSS.escape(c):c.replace(/["\\]/g,"$&"),f="["+n+'="'+m+'"]',g=d===null?e.querySelector(f):[...e.querySelectorAll(f)].find((A)=>A.type==="radio"&&A.value===d);if(g?.focus?.(),u&&Number.isInteger(g?.selectionStart)&&Number.isInteger(g?.selectionEnd)&&typeof g?.setSelectionRange==="function")g.setSelectionRange(u[0],u[1],u[2]||"none")}this.dispatchEvent?.(new CustomEvent("stx:updated",{bubbles:!1}))}_applyBindingValue(t,e,r){if(e==="class")t.className=r||"";else if(e==="style"&&r!==null&&typeof r==="object")Object.assign(t.style,r);else if(typeof r==="boolean"){if(t.toggleAttribute(e,r),e in t)t[e]=r}else if(r==null||r===!1)t.removeAttribute(e);else t.setAttribute(e,String(r))}_applyBindings(){if(Array.isArray(this._bindings)){for(let t=0;t<this._bindings.length;t++){let[e,r,n]=this._bindings[t],c=this.renderRoot.querySelector("[data-stx-bind-"+e+'="'+t+'"]');if(!c)continue;this._applyBindingValue(c,r,n)}return}for(let t of this.constructor.definition.bindings||[]){let e=this.renderRoot.querySelector("[data-stx-bind-"+t.id+"]");if(!e)continue;this._applyBindingValue(e,t.name,K(this,t.expression))}}}var oe={escape:he,raw:(t)=>String(t??""),values:(t)=>t==null?[]:t[Symbol.iterator]?t:Object.values(t),entries:(t)=>t==null?[]:Array.isArray(t)?t.entries():Object.entries(t),valueAt:K};function R(t,e){let r=e.properties||{},n={},c=[];for(let[i,l]of Object.entries(r)){let u=l.attribute===!1?null:l.attribute||i.replace(/[A-Z]/g,(h)=>"-"+h.toLowerCase());if(u)n[u]=i,c.push(u);if(i in pe.prototype){if(!u)throw TypeError('STX prop "'+i+'" overlaps the native DOM API and needs an attribute binding');continue}Object.defineProperty(t.prototype,i,{configurable:!0,enumerable:!0,get(){return this._values[i]},set(h){let m=this._values[i];if(Object.is(m,h))return;if(this._values[i]=h,l.reflect&&u&&!this._reflecting){let f=ke(h,l.type);if(this._reflecting=!0,f===null)this.removeAttribute(u);else this.setAttribute(u,f);this._reflecting=!1}this.requestUpdate(),this.dispatchEvent?.(new CustomEvent(i+"-changed",{detail:{value:h,oldValue:m},bubbles:!0,composed:!0}))}})}t.definition={...e,attributeToProperty:n,observedAttributes:c};let d=globalThis.customElements||globalThis.window?.customElements;if(d&&!d.get(e.tag))d.define(e.tag,t);return t}var ce=5,Z={width:720,height:260,top:12,right:24,bottom:26,left:56},Ae=["#6860f2","#128c7e","#d97706","#b8336a","#0284c7"],Se=new Intl.NumberFormat("en-US",{maximumFractionDigits:0});function xe(t,e,r,n){let c=e-t;if(c===0)return()=>(r+n)/2;let d=(n-r)/c;return(i)=>r+(i-t)*d}function L(t,e){if(e==="Other")return"var(--series-other, #8a8f9c)";let r=(t%ce+ce)%ce;return`var(--series-${r+1}, ${Ae[r]})`}function q(t){if(!Number.isFinite(t))return"0";let e=Math.abs(t);if(e>=1e9)return`${(t/1e9).toFixed(1)}B`;if(e>=1e6)return`${(t/1e6).toFixed(1)}M`;if(e>=1e4)return`${(t/1000).toFixed(1)}k`;if(e>=1000)return Se.format(Math.round(t));if(Number.isInteger(t))return String(t);return t.toFixed(2)}function W(t,e="USD"){let r=Number.isFinite(t)?t:0,n=typeof e==="string"&&/^[A-Z]{3}$/i.test(e.trim())?e.trim().toUpperCase():"USD";try{return new Intl.NumberFormat("en-US",{style:"currency",currency:n,maximumFractionDigits:Math.abs(r)>=1000?0:2}).format(r)}catch{return`${q(r)} ${n}`}}function Ne(t,e="USD"){let r=Number.isFinite(t)?t:0,n=typeof e==="string"&&/^[A-Z]{3}$/i.test(e.trim())?e.trim().toUpperCase():"USD";if(Math.abs(r)<1e4)return W(r,n);try{return new Intl.NumberFormat("en-US",{style:"currency",currency:n,notation:"compact",maximumFractionDigits:1}).format(r)}catch{return`${q(r)} ${n}`}}function T(t,e="number",r="USD"){return e==="currency"?W(t,r):q(t)}function G(t,e="number",r="USD"){return e==="currency"?Ne(t,r):q(t)}function me(t){if(t===null||!Number.isFinite(t))return"-";let e=t*100,r=Math.abs(e)>=100?Math.round(e):Math.round(e*10)/10;if(Object.is(r,-0)||r===0)return"0%";return`${r>0?"+":""}${r}%`}function P(t){let e=Array.isArray(t?.series)?t.series:[];if(e.length<=1)return t;if(e.every((u)=>Array.isArray(u?.points)&&u.points.length<=1))return t;let n=new Set,c=!1,d=null;for(let u of e){let m=(Array.isArray(u?.points)?u.points:[]).map((f)=>String(f?.t??""));if(d===null)d=m;else if(m.length!==d.length||m.some((f,g)=>f!==d[g]))c=!0;for(let f of m)if(f!=="")n.add(f)}if(!c||n.size===0)return t;let i=[...n].sort(),l=e.map((u)=>{let h=new Map;for(let m of Array.isArray(u?.points)?u.points:[]){let f=String(m?.t??"");if(f!=="")h.set(f,m.value)}return{...u,points:i.map((m)=>({t:m,value:h.has(m)?h.get(m):Number.NaN}))}});return{...t,series:l}}function ue(t){if(!Number.isFinite(t)||t<=0)return 1;let e=10**Math.floor(Math.log10(t)),r=t/e;return(r<=1?1:r<=2?2:r<=5?5:10)*e}function X(t,e=Z,r=4){let n=e.width-e.left-e.right,c=e.height-e.top-e.bottom,d=Array.isArray(t?.series)?t.series:[],i=d.reduce((_,S)=>Math.max(_,Array.isArray(S?.points)?S.points.length:0),0),l=0,u=0;for(let _ of d){if(!Array.isArray(_?.points))continue;for(let S of _.points){let y=Number(S?.value);if(!Number.isFinite(y))continue;if(y>u)u=y;if(y<l)l=y}}let h,m,f;if(l<0&&u>0){let _=u-l;f=ue(_/Math.max(1,r)),h=-Math.ceil(Math.abs(l)/f)*f,m=Math.ceil(u/f)*f}else h=l<0?-ue(Math.abs(l)):0,m=u>0?ue(u):h<0?0:1,f=(m-h)/Math.max(1,r);let g=xe(0,Math.max(1,i-1),e.left,e.left+n),A=i===1?()=>e.left+n/2:(_)=>g(_),M=xe(h,m,e.top+c,e.top);return{x:A,y:M,yMin:h,yMax:m,yStep:f,innerWidth:n,innerHeight:c,box:e}}function Y(t,e,r=4,n=q){if(e.yMin<0&&e.yMax>0&&e.yStep>0){let d=[],i=Math.round((e.yMax-e.yMin)/e.yStep);for(let l=0;l<=i;l++){let u=e.yMin+e.yStep*l,h=Math.abs(u)<e.yStep*0.000000001?0:Number(u.toPrecision(10));d.push({value:h,y:e.y(h),label:n(h)})}return d}let c=(e.yMax-e.yMin)/r;return Array.from({length:r+1},(d,i)=>{let l=e.yMin+c*i,u=Math.abs(l)<c*0.000000001?0:l;return{value:u,y:e.y(u),label:n(u)}})}function J(t,e,r,n=!1){let c=Array.isArray(t?.series)?t.series:[],d=[];for(let f of c)if(Array.isArray(f?.points)&&f.points.length>d.length)d=f.points;if(d.length===0)return[];let i=64,l=Math.max(2,Math.floor(e.innerWidth/i)),u=Math.max(1,Math.ceil(d.length/l)),h=e.innerWidth/Math.max(1,d.length),m=[];for(let f=0;f<d.length;f+=u){let g=n?e.box.left+(f+0.5)*h:e.x(f);m.push({x:g,label:r(d[f].t)})}return m}function I(t,e){if(typeof t!=="string"||!t)return"";let r=new Date(t);if(Number.isNaN(r.getTime()))return t;if(e==="month")return new Intl.DateTimeFormat("en-GB",{month:"short",year:"2-digit",timeZone:"UTC"}).format(r);if(e==="hour")return new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"UTC"}).format(r);return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",timeZone:"UTC"}).format(r)}function O(t,e){if(typeof t!=="string"||!t)return"";let r=new Date(t);if(Number.isNaN(r.getTime()))return t;if(e==="hour")return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"UTC"}).format(r);return new Intl.DateTimeFormat("en-GB",{weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(r)}function ye(t){let e=t.length;if(e===0)return"";let r=(l)=>Number(l.toFixed(2));if(e===1)return`M${r(t[0][0])},${r(t[0][1])}`;if(e===2)return`M${r(t[0][0])},${r(t[0][1])}L${r(t[1][0])},${r(t[1][1])}`;let n=[],c=[];for(let l=0;l<e-1;l++){let u=t[l+1][0]-t[l][0];n.push(u),c.push(u===0?0:(t[l+1][1]-t[l][1])/u)}let d=Array(e).fill(0);d[0]=c[0],d[e-1]=c[e-2];for(let l=1;l<e-1;l++){let u=c[l-1],h=c[l];if(u*h<=0)d[l]=0;else{let m=n[l-1],f=n[l],g=2*f+m,A=f+2*m;d[l]=(g+A)/(g/u+A/h)}}let i=[`M${r(t[0][0])},${r(t[0][1])}`];for(let l=0;l<e-1;l++){let[u,h]=t[l],[m,f]=t[l+1],g=(m-u)/3;i.push(`C${r(u+g)},${r(h+g*d[l])},${r(m-g)},${r(f-g*d[l+1])},${r(m)},${r(f)}`)}return i.join("")}function ge(t,e){let r=[],n=[];for(let c=0;c<t.length;c++){let d=t[c];if(d!==null&&d!==void 0&&typeof d.value==="number"&&Number.isFinite(d.value))n.push([e.x(c),e.y(d.value)]);else if(n.length>0)r.push(n),n=[]}if(n.length>0)r.push(n);return r}function be(t,e){let r=Array.isArray(t?.points)?t.points:[];return ge(r,e).map(ye).join("")}function ve(t,e){let r=Array.isArray(t?.points)?t.points:[],n=ge(r,e).filter((d)=>d.length>=2);if(n.length===0)return"";let c=Number(e.y(0).toFixed(2));return n.map((d)=>{let i=ye(d),l=Number(d[0][0].toFixed(2)),u=Number(d[d.length-1][0].toFixed(2));return`${i}L${u},${c}L${l},${c}Z`}).join("")}function je(t,e,r=0){let c=(Array.isArray(t?.series)?t.series:[])[r];if(!c||!Array.isArray(c.points))return[];let d=c.points.length,i=e.innerWidth/Math.max(1,d),l=i>4?2:0,u=Math.max(0.5,i-l),h=e.y(0);return c.points.map((m,f)=>{let g=Number.isFinite(m.value)?m.value:0,A=e.y(g),M=Math.min(A,h),_=Math.abs(h-A);return{x:e.box.left+f*i+l/2,y:M,width:u,height:g===0?0:Math.max(1,_),value:g,label:m.t||c.key}})}function De(t,e){let r=String(t??"");if(r.length<=e)return r;return`${r.slice(0,Math.max(1,e-1))}…`}function we(t,e){let r=P(t),n=Array.isArray(r?.series)?r.series:[];if(n.length===0)return{rects:[],xLabels:[],categorical:!1};let c=e.y(0);if(n.length>1&&n.every((M)=>Array.isArray(M.points)&&M.points.length<=1)){let M=e.innerWidth/Math.max(1,n.length),_=M>6?4:M>2?1:0,S=Math.max(0.5,M-_),y=n.map((k,D)=>{let C=k.points[0]?.value??k.total??0,B=Number.isFinite(C)?C:0,p=e.y(B),o=Math.min(p,c),b=Math.abs(c-p);return{x:e.box.left+D*M+_/2,y:o,width:S,height:B===0?0:Math.max(1,b),value:B,label:k.key,seriesKey:k.key,color:L(D,k.key)}}),w=Math.max(1,Math.ceil(n.length/Math.max(2,Math.floor(e.innerWidth/64)))),x=Math.max(4,Math.floor(M*w/7)),v=[];for(let k=0;k<n.length;k+=w)v.push({x:e.box.left+(k+0.5)*M,label:De(n[k].key,x)});return{rects:y,xLabels:v,categorical:!0}}if(n.length===1){let M=L(0,n[0].key);return{rects:je(r,e,0).map((S)=>({...S,seriesKey:n[0].key,color:M})),xLabels:[],categorical:!1}}let i=Math.max(1,...n.map((M)=>Array.isArray(M.points)?M.points.length:0)),l=e.innerWidth/i,u=Math.min(6,l*0.12),m=Math.max(0.5,l-u)/n.length,f=m>4?2:0,g=Math.max(0.5,m-f),A=[];for(let M=0;M<n.length;M++){let _=n[M],S=L(M,_.key),y=Array.isArray(_.points)?_.points:[];for(let w=0;w<y.length;w++){let x=y[w],v=Number.isFinite(x.value)?x.value:0,k=e.y(v),D=Math.min(k,c),C=Math.abs(c-k);A.push({x:e.box.left+w*l+u/2+M*m+f/2,y:D,width:g,height:v===0?0:Math.max(1,C),value:v,label:x.t,seriesKey:_.key,color:S})}}return{rects:A,xLabels:[],categorical:!1}}function _e(t,e=90,r=28){let n=(Array.isArray(t?.series)?t.series:[]).filter((u)=>Number.isFinite(u?.total)&&u.total>0),c=n.reduce((u,h)=>u+h.total,0);if(c<=0)return[];let d=n.slice().sort((u,h)=>h.total-u.total),i=d.length>1?0.02:0,l=-Math.PI/2;return d.map((u,h)=>{let m=u.total/c,f=m*Math.PI*2,g=d.length===1?Math.PI*1.9999:f,A=l+g,M=Math.min(i,g*0.25),_=l+M/2,S=Math.max(_+0.0005,A-M/2),w={path:Ce(_,S,e,e-r),value:u.total,key:u.key,color:L(h,u.key),percent:m};return l=A,w})}function Ce(t,e,r,n){let c=e-t>Math.PI?1:0,d=(M,_)=>[M*Math.cos(_),M*Math.sin(_)],[i,l]=d(r,t),[u,h]=d(r,e),[m,f]=d(n,e),[g,A]=d(n,t);return[`M${i.toFixed(2)},${l.toFixed(2)}`,`A${r},${r} 0 ${c} 1 ${u.toFixed(2)},${h.toFixed(2)}`,`L${m.toFixed(2)},${f.toFixed(2)}`,`A${n},${n} 0 ${c} 0 ${g.toFixed(2)},${A.toFixed(2)}`,"Z"].join(" ")}class Q extends F{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:n,entries:c,valueAt:d}=t,{result:i,title:l,height:u=260,unit:h="number",currency:m="USD"}=this._props(),f=typeof i?.error==="string"&&i.error.trim()?i.error.trim():null,g=P({series:Array.isArray(i?.series)?i.series:[],grain:i?.grain}),A=Number(u)>0?Number(u):260,M=h==="currency"?"currency":"number",_=m||"USD",S=(a)=>T(a,M,_),y=(a)=>G(a,M,_),w={...Z,height:A},x=X(g,w),v=Y(g,x,4,y),k=x.yMin<0&&x.yMax>0,D=x.y(0),C=we(g,x),B=C.categorical?C.xLabels:J(g,x,(a)=>I(a,g.grain),!0),p=!1,o=C.rects.map((a)=>{let N=a.height>0&&!p;if(N)p=!0;return{...a,rx:Math.min(4,a.width/2,a.height/2),tabIndex:a.height>0?N?0:-1:null,display:S(a.value),when:C.categorical?a.label:O(a.label,g.grain)}}),b=!C.categorical&&g.series.length>1?g.series.map((a,N)=>({key:a.key,color:L(N,a.key),value:S(Number(a.total??0))})):[],j=o.length===0||o.every((a)=>a.value===0),E="No data in this range",s="";if(s+=`<figure class="flex flex-col m-0 h-full">
            `,l)s+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,s+=e(l),s+=`</figcaption>
            `;if(f)s+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,s+=e(f),s+=`</p>
              </div>
            `;else if(j)s+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 16h14M5 16v-5M10 16V8M15 16V5" />
                </svg>
                <p class="text-muted text-sm">`,s+=e(E),s+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{s+=`<div class="flex-1 min-h-0">
            <svg viewBox="0 0 `,s+=e(w.width),s+=" ",s+=e(w.height),s+='" class="h-full w-full" role="graphics-document" aria-label="',s+=e(l??"Bar chart"),s+=`">
              `;for(let a of n(v))s+=`
                <line x1="`,s+=e(w.left),s+='" x2="',s+=e(w.width-w.right),s+='" y1="',s+=e(a.y),s+='" y2="',s+=e(a.y),s+=`" stroke="var(--grid, rgba(20, 22, 28, .08))" stroke-width="1" />
                <text x="`,s+=e(w.left-8),s+='" y="',s+=e(a.y+4),s+='" text-anchor="end" class="chart-tick">',s+=e(a.label),s+=`</text>
              `;if(k)s+=`
                <line x1="`,s+=e(w.left),s+='" x2="',s+=e(w.width-w.right),s+='" y1="',s+=e(D),s+='" y2="',s+=e(D),s+=`" class="chart-zero-line" />
              `;for(let a of n(B))s+=`
                <text x="`,s+=e(a.x),s+='" y="',s+=e(w.height-8),s+='" text-anchor="middle" class="chart-tick">',s+=e(a.label),s+=`</text>
              `;for(let a of n(o))if(s+=`
                `,a.height>0)s+=`
                  <rect
                    x="`,s+=e(a.x),s+='" y="',s+=e(a.y),s+=`"
                    width="`,s+=e(a.width),s+='" height="',s+=e(a.height),s+=`"
                    rx="`,s+=e(a.rx),s+=`"
                    fill="`,s+=e(a.color),s+=`"
                    tabindex="`,s+=e(a.tabIndex),s+=`"
                    role="img"
                    aria-label="`,s+=e(a.seriesKey),s+=" ",s+=e(a.when),s+=": ",s+=e(a.display),s+=`"
                    data-series="`,s+=e(a.seriesKey),s+=`"
                    data-label="`,s+=e(a.when),s+=`"
                    data-value="`,s+=e(a.display),s+=`"
                    class="chart-bar"
                  >
                    <title>`,s+=e(a.seriesKey),s+=" (",s+=e(a.when),s+="): ",s+=e(a.display),s+=`</title>
                  </rect>
                `;if(s+=`</svg>
              </div>

              `,b.length>1){s+=`
                <ul class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-3 pt-3 list-none border-line border-t">
                  `;for(let a of n(b)){if(s+=`
                    <li class="flex gap-2 items-center text-muted text-xs">
                      <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: `,s+=e(a.color),s+=`"></span>
                      <span>`,s+=e(a.key),s+=`</span>
                      `,a.value)s+=`
                        <span class="text-subtle num">`,s+=e(a.value),s+=`</span>
                      `;s+=`</li>
                  `}s+=`</ul>
              `}}return s+="</figure>",s}finally{this._scopeRenderDepth--}}}R(Q,{tag:"stacks-bar-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
}`,shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},height:{type:"number",default:260,reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var Fe=Q;class ee extends F{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:n,entries:c,valueAt:d}=t,{result:i,title:l,unit:u="number",currency:h="USD",invert:m=!1}=this._props(),f=typeof i?.error==="string"&&i.error.trim()?i.error.trim():null,g=i?.total!==null&&i?.total!==void 0&&Number.isFinite(Number(i.total)),A=g?Number(i.total):0,M=g?u==="currency"?W(A,h):q(A):"-",_=typeof i?.comparison?.change==="number"&&Number.isFinite(i.comparison.change)?i.comparison.change:null,S=_!==null&&_>0,y=_!==null&&_<0,w=_===null||_===0?null:m?!S:S,x=w===null?"text-subtle":w?"text-pos":"text-neg",v=(!g||A===0)&&!i?.comparison,k="";if(k+=`<div class="flex flex-col justify-center h-full">
            `,l)k+=`
              <p class="text-muted text-sm">`,k+=e(l),k+=`</p>
            `;if(f)k+=`
              <p class="mt-2 text-sm text-subtle" role="status">`,k+=e(f),k+=`</p>
            `;else if(k+='<p class="mt-1 font-semibold text-2xl text-ink tracking-tight sm:text-3xl num rhq-big-value">',k+=e(M),k+=`</p>

              `,_!==null){if(k+=`
                <p class="flex gap-1.5 items-center mt-2 text-sm `,k+=e(x),k+=`">
                  `,S)k+=`
                    <svg class="rhq-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" />
                    </svg>
                  `;else if(y)k+=`
                    <svg class="rhq-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M4.5 4.5L11.5 11.5M11.5 6v5.5H6" />
                    </svg>
                  `;k+='<span class="num">',k+=e(me(_)),k+=`</span>
                  <span class="text-subtle">vs previous period</span>
                </p>
              `}else if(i?.comparison)k+=`
        
                <p class="mt-2 text-sm text-subtle">No activity in the previous period</p>
              `;else if(v)k+=`
                <p class="mt-2 text-sm text-subtle">No records in this range</p>
              `;return k+="</div>",k}finally{this._scopeRenderDepth--}}}R(ee,{tag:"stacks-big-number",template:`<div class="flex flex-col justify-center h-full">
    @if (title)
      <p class="text-muted text-sm">{{ title }}</p>
    @endif

    @if (error)
      <p class="mt-2 text-sm text-subtle" role="status">{{ error }}</p>
    @else
      {{-- Smaller on a phone. A headline number is the one piece of text that
           must never be clipped, and at 30px a formatted currency total is wider
           than a narrow block on a 375px screen. Shrinking beats truncating,
           because half a number is worse than no number. --}}
      <p class="mt-1 font-semibold text-2xl text-ink tracking-tight sm:text-3xl num rhq-big-value">{{ value }}</p>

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
          <span class="text-subtle">vs previous period</span>
        </p>
      @elseif (result?.comparison)
        {{-- Up from nothing is not a percentage, and rendering one is how a
             dashboard claims a 4000% rise because yesterday was zero. --}}
        <p class="mt-2 text-sm text-subtle">No activity in the previous period</p>
      @elseif (empty)
        <p class="mt-2 text-sm text-subtle">No records in this range</p>
      @endif
    @endif
  </div>`,styles:"",shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0},invert:{type:"boolean",default:!1,reflect:!0}},eventTypes:[],bindings:[]});var Re=ee;class te extends F{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:n,entries:c,valueAt:d}=t,{result:i,title:l,size:u=220,unit:h="number",currency:m="USD"}=this._props(),f=Number(u)>0?Number(u):220,g=(b)=>T(b,h==="currency"?"currency":"number",m||"USD"),A=typeof i?.error==="string"&&i.error.trim()?i.error.trim():null,M={series:Array.isArray(i?.series)?i.series:[]},_=f/2-6,S=Math.max(18,_*0.32),y=_e(M,_,S).map((b,j)=>{let E=b.percent*100,s=E>0&&E<0.5?"<1%":`${Math.round(E)}%`;return{...b,tabIndex:j===0?0:-1,display:g(b.value),percentLabel:s}}),w=M.series.reduce((b,j)=>b+(Number.isFinite(j?.total)&&j.total>0?j.total:0),0),x=y.length===0&&M.series.some((b)=>Number.isFinite(b?.total)&&b.total<0),v=g(w),k=Math.max(40,(_-S)*1.75),D=Math.max(12,Math.min(20,Math.floor(k/Math.max(4,v.length*0.62)))),C=y.map((b)=>({key:b.key,color:b.color,value:b.percentLabel})),B=y.length===0,p=x?"Donut charts require positive values":"No data in this range",o="";if(o+=`<figure class="flex flex-col m-0 h-full">
            `,l)o+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,o+=e(l),o+=`</figcaption>
            `;if(A)o+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,o+=e(A),o+=`</p>
              </div>
            `;else if(B)o+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="10" cy="10" r="7" />
                  <circle cx="10" cy="10" r="3" />
                </svg>
                <p class="text-muted text-sm">`,o+=e(p),o+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{o+=`<div class="flex-1 min-h-0">
            <div class="flex items-center justify-center h-full">
              <svg viewBox="-`,o+=e(f/2),o+=" -",o+=e(f/2),o+=" ",o+=e(f),o+=" ",o+=e(f),o+='" class="max-h-full" width="',o+=e(f),o+='" height="',o+=e(f),o+='" style="max-width: ',o+=e(f),o+='px" role="graphics-document" aria-label="',o+=e(l??"Share of total"),o+=`">
                `;for(let b of n(y))o+=`
                  <path d="`,o+=e(b.path),o+='" fill="',o+=e(b.color),o+='" tabindex="',o+=e(b.tabIndex),o+='" role="img" aria-label="',o+=e(b.key),o+=": ",o+=e(b.display),o+=" (",o+=e(b.percentLabel),o+=')" data-series="',o+=e(b.key),o+='" data-label="',o+=e(b.percentLabel),o+='" data-value="',o+=e(b.display),o+=`" class="chart-slice">
                    <title>`,o+=e(b.key),o+=": ",o+=e(b.display),o+=" (",o+=e(b.percentLabel),o+=`)</title>
                  </path>
                `;if(o+='<text x="0" y="-2" text-anchor="middle" class="donut-total" style="font-size: ',o+=e(D),o+='px">',o+=e(v),o+=`</text>
                <text x="0" y="16" text-anchor="middle" class="donut-caption">total</text>
              </svg>
            </div>
              </div>

              `,C.length>0){o+=`
                <ul class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-3 pt-3 list-none border-line border-t">
                  `;for(let b of n(C)){if(o+=`
                    <li class="flex gap-2 items-center text-muted text-xs">
                      <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: `,o+=e(b.color),o+=`"></span>
                      <span>`,o+=e(b.key),o+=`</span>
                      `,b.value)o+=`
                        <span class="text-subtle num">`,o+=e(b.value),o+=`</span>
                      `;o+=`</li>
                  `}o+=`</ul>
              `}}return o+="</figure>",o}finally{this._scopeRenderDepth--}}}R(te,{tag:"stacks-donut-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
}`,shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},size:{type:"number",default:220,reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var Ee=te;class se extends F{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:n,entries:c,valueAt:d}=t,{result:i,title:l,unit:u="number",currency:h="USD"}=this._props(),m=(w)=>T(w,u==="currency"?"currency":"number",h||"USD"),f=typeof i?.error==="string"&&i.error.trim()?i.error.trim():null,g=(Array.isArray(i?.series)?i.series:[]).map((w)=>{let x=Number(w?.total??0);return{name:w.key,value:Number.isFinite(x)?Math.max(0,x):0}});g.sort((w,x)=>x.value-w.value);let A=g[0]?.value??0,M=g.map((w,x)=>{let v=x===0?w.value:g[x-1].value;return{name:w.name,count:m(w.value),width:A<=0?2:Math.min(100,Math.max(2,w.value/A*100)),ofFirst:A<=0?"-":`${Math.round(w.value/A*100)}%`,ofPrevious:v<=0?"-":`${Math.round(w.value/v*100)}%`,dropped:x===0?null:m(Math.max(0,v-w.value)),color:L(x,w.name)}}),_=M.length===0||A<=0,S="No data in this range",y="";if(y+=`<figure class="flex flex-col m-0 h-full">
            `,l)y+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,y+=e(l),y+=`</figcaption>
            `;if(f)y+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,y+=e(f),y+=`</p>
              </div>
            `;else if(_)y+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 4h14l-5 6v5l-4 1v-6L3 4z" />
                </svg>
                <p class="text-muted text-sm">`,y+=e(S),y+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{y+=`<div class="flex-1 min-h-0">
            <ol class="flex flex-col gap-3 justify-center py-1 h-full list-none">
              `;for(let w of n(M)){if(y+=`
                <li>
                  <div class="flex gap-3 items-baseline justify-between mb-1">
                    <span class="text-ink text-sm">`,y+=e(w.name),y+=`</span>
                    <span class="flex gap-3 items-baseline text-xs">
                      <span class="text-ink num">`,y+=e(w.count),y+=`</span>
                      <span class="text-subtle num">`,y+=e(w.ofFirst),y+=`</span>
                    </span>
                  </div>
                  <div class="overflow-hidden h-2.5 bg-canvas rounded-full">
                    <div class="h-full rounded-full" style="width: `,y+=e(w.width),y+="%; background: ",y+=e(w.color),y+=`"></div>
                  </div>
                  `,w.dropped)y+=`
                    <p class="mt-1 text-subtle text-xs">
                      <span class="num">`,y+=e(w.ofPrevious),y+=`</span> of the previous step,
                      <span class="num">`,y+=e(w.dropped),y+=`</span> dropped
                    </p>
                  `;y+=`</li>
              `}y+=`</ol>
              </div>
            `}return y+="</figure>",y}finally{this._scopeRenderDepth--}}}R(se,{tag:"stacks-funnel-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
  </figure>`,styles:"",shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var Le=se;class re extends F{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:n,entries:c,valueAt:d}=t,{result:i,title:l,rowLabels:u=[],unit:h="number",currency:m="USD"}=this._props(),f=(o)=>T(o,h==="currency"?"currency":"number",m||"USD"),g=typeof i?.error==="string"&&i.error.trim()?i.error.trim():null,A=P({series:Array.isArray(i?.series)?i.series:[],grain:i?.grain}),M=Array.isArray(A?.series)?A.series:[],_=0,S=!1;for(let o of M)for(let b of Array.isArray(o?.points)?o.points:[]){let j=Number(b?.value);if(b?.value!==null&&b?.value!==void 0&&Number.isFinite(j)){if(j<0)S=!0;let E=Math.abs(j);if(E>_)_=E}}let y=_>0?_:1,w=!1,x=M.map((o,b)=>({label:u?.[b]??(o.key==="total"?"All rows":o.key),cells:(Array.isArray(o?.points)?o.points:[]).map((j,E)=>{let s=j?.value===null||j?.value===void 0||typeof j.value!=="number"||!Number.isFinite(j.value),a=s?0:Number(j.value),N=Math.abs(a),H=!w;if(H)w=!0;let z=s||N===0?0:Math.min(100,Math.round((0.15+N/y*0.85)*100)),V=a<0?"var(--neg, #be123c)":"var(--series-1, #6860f2)";return{bg:z===0?"transparent":`color-mix(in srgb, ${V} ${z}%, transparent)`,value:s?"No data":f(a),when:O(j.t,i?.grain),rowIndex:b,colIndex:E,tabIndex:H?0:-1}})})),v=[];for(let o of M)if(Array.isArray(o?.points)&&o.points.length>v.length)v=o.points;let k=v.length>0?I(v[0]?.t??"",i?.grain):"",D=v.length>1?I(v[v.length-1]?.t??"",i?.grain):"",C=x.length===0||_===0,B="No data in this range",p="";if(p+=`<figure class="flex flex-col m-0 h-full">
            `,l)p+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,p+=e(l),p+=`</figcaption>
            `;if(g)p+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,p+=e(g),p+=`</p>
              </div>
            `;else if(C)p+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="5" height="5" rx="1" />
                  <rect x="12" y="3" width="5" height="5" rx="1" />
                  <rect x="3" y="12" width="5" height="5" rx="1" />
                  <rect x="12" y="12" width="5" height="5" rx="1" />
                </svg>
                <p class="text-muted text-sm">`,p+=e(B),p+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{p+=`<div class="flex-1 min-h-0 overflow-x-auto">
            <div class="flex flex-col gap-2 justify-center h-full" role="grid" aria-label="`,p+=e(l??"Heatmap"),p+=`">
              `;for(let o of n(x)){p+=`
                <div class="flex gap-3 items-center" role="row">
                  <span class="shrink-0 w-24 text-muted text-xs truncate" role="rowheader">`,p+=e(o.label),p+=`</span>
                  <div class="flex flex-1 gap-0.5">
                    `;for(let b of n(o.cells))p+=`
                      <div
                        class="flex-1 h-6 min-w-3 border border-line rounded-sm heat-cell"
                        role="gridcell"
                        tabindex="`,p+=e(b.tabIndex),p+=`"
                        data-row="`,p+=e(b.rowIndex),p+=`"
                        data-col="`,p+=e(b.colIndex),p+=`"
                        data-series="`,p+=e(o.label),p+=`"
                        data-label="`,p+=e(b.when),p+=`"
                        data-value="`,p+=e(b.value),p+=`"
                        aria-label="`,p+=e(o.label),p+=" ",p+=e(b.when),p+=": ",p+=e(b.value),p+=`"
                        style="background: `,p+=e(b.bg),p+=`"
                        title="`,p+=e(b.when),p+=": ",p+=e(b.value),p+=`"
                      ></div>
                    `;p+=`</div>
                </div>
              `}if(k){if(p+=`
                <div class="flex gap-3 items-center text-subtle text-xs">
                  <span class="shrink-0 w-24"></span>
                  <div class="flex flex-1 justify-between">
                    <span>`,p+=e(k),p+=`</span>
                    `,D)p+=`
                      <span>`,p+=e(D),p+=`</span>
                    `;p+=`</div>
                </div>
              `}if(p+=`<div class="flex gap-2 items-center justify-end mt-1 text-subtle text-xs">
                `,S)p+=`
                  <span class="num">`,p+=e(f(-y)),p+=`</span>
                  <div class="flex gap-0.5">
                    <div class="h-2.5 w-4 rounded-sm" style="background: var(--neg, #be123c)"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--neg, #be123c) 40%, transparent)"></div>
                    <div class="h-2.5 w-4 border border-line rounded-sm" style="background: transparent"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 40%, transparent)"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: var(--series-1, #6860f2)"></div>
                  </div>
                  <span class="num">`,p+=e(f(y)),p+=`</span>
                `;else p+="<span>",p+=e(f(0)),p+=`</span>
                  <div class="flex gap-0.5">
                    <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 15%, transparent)"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 40%, transparent)"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: color-mix(in srgb, var(--series-1, #6860f2) 70%, transparent)"></div>
                    <div class="h-2.5 w-4 rounded-sm" style="background: var(--series-1, #6860f2)"></div>
                  </div>
                  <span class="num">`,p+=e(f(y)),p+=`</span>
                `;p+=`</div>
            </div>
              </div>
            `}return p+="</figure>",p}finally{this._scopeRenderDepth--}}}R(re,{tag:"stacks-heatmap-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="5" height="5" rx="1" />
          <rect x="12" y="3" width="5" height="5" rx="1" />
          <rect x="3" y="12" width="5" height="5" rx="1" />
          <rect x="12" y="12" width="5" height="5" rx="1" />
        </svg>
        <p class="text-muted text-sm">{{ emptyMessage }}</p>
        <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
      </div>
    @else
      <div class="flex-1 min-h-0 overflow-x-auto">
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
}`,shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},rowLabels:{type:"object",default:[],reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var Te=re;class ie extends F{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:n,entries:c,valueAt:d}=t,{result:i,title:l,variant:u="line",height:h=260,unit:m="number",currency:f="USD"}=this._props(),g=typeof i?.error==="string"&&i.error.trim()?i.error.trim():null,A=P({series:Array.isArray(i?.series)?i.series:[],grain:i?.grain}),M=Number(h)>0?Number(h):260,_=m==="currency"?"currency":"number",S=f||"USD",y=(a)=>T(a,_,S),w=(a)=>G(a,_,S),x={...Z,height:M},v=X(A,x),k=Y(A,v,4,w),D=v.yMin<0&&v.yMax>0,C=v.y(0),B=J(A,v,(a)=>I(a,A.grain)),p=A.series.length===0||A.series.every((a)=>!Array.isArray(a?.points)||a.points.every((N)=>typeof N?.value!=="number"||!Number.isFinite(N.value)||N.value===0)),o=!1,b=A.series.map((a,N)=>{let H=Array.isArray(a?.points)?a.points:[],z=[];for(let V=0;V<H.length;V++){let U=H[V];if(U===null||U===void 0||typeof U.value!=="number"||!Number.isFinite(U.value))continue;let de=!o;if(de)o=!0;z.push({cx:v.x(V),cy:v.y(U.value),value:y(U.value),label:O(U.t,A.grain),first:de})}return{key:a.key,color:L(N,a.key),line:be(a,v),fill:u==="area"&&A.series.length===1?ve(a,v):"",total:y(Number(a.total??0)),singlePoint:z.length===1,points:z}}),j=b.map((a)=>({key:a.key,color:a.color,value:a.total})),E="No data in this range",s="";if(s+=`<figure class="flex flex-col m-0 h-full">
            `,l)s+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,s+=e(l),s+=`</figcaption>
            `;if(g)s+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,s+=e(g),s+=`</p>
              </div>
            `;else if(p)s+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 16h14M4 13l4-4 3 2.5L16 6" />
                </svg>
                <p class="text-muted text-sm">`,s+=e(E),s+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{s+=`<div class="flex-1 min-h-0">
            <svg
              viewBox="0 0 `,s+=e(x.width),s+=" ",s+=e(x.height),s+=`"
              class="h-full w-full chart"
              role="graphics-document"
              aria-label="`,s+=e(l??"Time series"),s+=`"
            >
      
              `;for(let a of n(k))s+=`
                <line
                  x1="`,s+=e(x.left),s+='" x2="',s+=e(x.width-x.right),s+=`"
                  y1="`,s+=e(a.y),s+='" y2="',s+=e(a.y),s+=`"
                  stroke="var(--grid, rgba(20, 22, 28, .08))" stroke-width="1"
                />
                <text
                  x="`,s+=e(x.left-8),s+='" y="',s+=e(a.y+4),s+=`"
                  text-anchor="end"
                  class="chart-tick"
                >`,s+=e(a.label),s+=`</text>
              `;if(D)s+=`
                <line x1="`,s+=e(x.left),s+='" x2="',s+=e(x.width-x.right),s+='" y1="',s+=e(C),s+='" y2="',s+=e(C),s+=`" class="chart-zero-line" />
              `;s+='<line x1="0" x2="0" y1="',s+=e(x.top),s+='" y2="',s+=e(x.height-x.bottom),s+=`" class="chart-crosshair" hidden />

              `;for(let a of n(B))s+=`
                <text x="`,s+=e(a.x),s+='" y="',s+=e(x.height-8),s+='" text-anchor="middle" class="chart-tick">',s+=e(a.label),s+=`</text>
              `;for(let a of n(b)){if(s+=`
                `,a.fill)s+=`
                  <path d="`,s+=e(a.fill),s+='" fill="',s+=e(a.color),s+=`" opacity="0.12" />
                `;if(a.line)s+=`
                  <path
                    d="`,s+=e(a.line),s+=`"
                    fill="none"
                    stroke="`,s+=e(a.color),s+=`"
                    stroke-width="2"
                    stroke-linejoin="round"
                    stroke-linecap="round"
                  />
                `}for(let a of n(b)){s+=`
                `;for(let N of n(a.points))s+=`
                  <circle
                    cx="`,s+=e(N.cx),s+='" cy="',s+=e(N.cy),s+=`" r="9"
                    fill="transparent"
                    tabindex="`,s+=e(N.first?0:-1),s+=`"
                    role="img"
                    aria-label="`,s+=e(a.key),s+=" ",s+=e(N.label),s+=": ",s+=e(N.value),s+=`"
                    class="chart-hit"
                    data-label="`,s+=e(N.label),s+=`"
                    data-series="`,s+=e(a.key),s+=`"
                    data-value="`,s+=e(N.value),s+=`"
                  >
                    <title>`,s+=e(a.key),s+=" (",s+=e(N.label),s+="): ",s+=e(N.value),s+=`</title>
                  </circle>
                  <circle
                    cx="`,s+=e(N.cx),s+='" cy="',s+=e(N.cy),s+=`" r="4"
                    fill="`,s+=e(a.color),s+=`"
                    stroke="var(--panel, #ffffff)"
                    stroke-width="2"
                    class="chart-dot `,s+=e(a.singlePoint?"chart-dot-visible":""),s+=`"
                  />
                `}if(s+=`</svg>
              </div>

              `,j.length>1){s+=`
        
                <ul class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-3 pt-3 list-none border-line border-t">
                  `;for(let a of n(j)){if(s+=`
                    <li class="flex gap-2 items-center text-muted text-xs">
                      <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: `,s+=e(a.color),s+=`"></span>
                      <span>`,s+=e(a.key),s+=`</span>
                      `,a.value)s+=`
                        <span class="text-subtle num">`,s+=e(a.value),s+=`</span>
                      `;s+=`</li>
                  `}s+=`</ul>
              `}}return s+="</figure>",s}finally{this._scopeRenderDepth--}}}R(ie,{tag:"stacks-line-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
}`,shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},variant:{type:"string",default:"line",reflect:!0},height:{type:"number",default:260,reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var $e=ie;class ne extends F{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:n,entries:c,valueAt:d}=t,{result:i,title:l,label:u="Series",unit:h="number",currency:m="USD"}=this._props(),f=(v)=>T(v,h==="currency"?"currency":"number",m||"USD"),g=typeof i?.error==="string"&&i.error.trim()?i.error.trim():null,A=Array.isArray(i?.series)?i.series:[],M=A.reduce((v,k)=>v+(Number.isFinite(k?.total)?Number(k.total):0),0),_=A.every((v)=>!Number.isFinite(v?.total)||Number(v.total)>=0),S=A.slice().sort((v,k)=>(Number.isFinite(k?.total)?Number(k.total):0)-(Number.isFinite(v?.total)?Number(v.total):0)).map((v,k)=>{let D=Number.isFinite(v?.total)?Number(v.total):0;return{key:v.key==="total"?l||"Total":v.key,color:L(k,v.key),rawValue:D,value:f(D),share:_&&M>0?`${Math.round(D/M*100)}%`:"-"}}),y=S.length===0||S.every((v)=>v.rawValue===0),w="No data in this range",x="";if(x+=`<figure class="flex flex-col m-0 h-full">
            `,l)x+=`
              <figcaption class="mb-3 font-medium text-ink text-sm">`,x+=e(l),x+=`</figcaption>
            `;if(g)x+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
                <p class="text-muted text-sm">`,x+=e(g),x+=`</p>
              </div>
            `;else if(y)x+=`
              <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
                <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="14" height="12" rx="1.5" />
                  <path d="M3 8.5h14M8.5 8.5V16" />
                </svg>
                <p class="text-muted text-sm">`,x+=e("No data in this range"),x+=`</p>
                <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
              </div>
            `;else{x+=`<div class="flex-1 min-h-0">
            <div class="overflow-auto h-full">
              <table class="w-full text-sm border-collapse">
                <thead class="sticky top-0 bg-panel">
                  <tr class="text-left border-b border-line">
                    <th scope="col" class="pr-3 py-2 font-medium text-subtle text-xs">`,x+=e(u),x+=`</th>
                    <th scope="col" class="px-3 py-2 font-medium text-right text-subtle text-xs">Value</th>
                    <th scope="col" class="pl-3 py-2 font-medium text-right text-subtle text-xs">Share</th>
                  </tr>
                </thead>
                <tbody>
                  `;for(let v of n(S))x+=`
                    <tr class="border-b border-line last:border-0">
                      <td class="pr-3 py-2">
                        <span class="flex gap-2 items-center text-ink">
                          <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: `,x+=e(v.color),x+=`"></span>
                          `,x+=e(v.key),x+=`
                        </span>
                      </td>
                      <td class="px-3 py-2 text-ink text-right num">`,x+=e(v.value),x+=`</td>
                      <td class="pl-3 py-2 text-muted text-right num">`,x+=e(v.share),x+=`</td>
                    </tr>
                  `;x+=`</tbody>
              </table>
            </div>
              </div>
            `}return x+="</figure>",x}finally{this._scopeRenderDepth--}}}R(ne,{tag:"stacks-table-chart",template:`<figure class="flex flex-col m-0 h-full">
    @if (title)
      <figcaption class="mb-3 font-medium text-ink text-sm">{{ title }}</figcaption>
    @endif

    @if (error)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center" role="status">
        <p class="text-muted text-sm">{{ error }}</p>
      </div>
    @elseif (empty)
      <div class="flex flex-1 flex-col gap-1 items-center justify-center py-8 text-center">
        <svg class="rhq-icon-lg text-subtle" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="14" height="12" rx="1.5" />
          <path d="M3 8.5h14M8.5 8.5V16" />
        </svg>
        <p class="text-muted text-sm">{{ emptyMessage }}</p>
        <p class="text-subtle text-xs">Rows matching this query will appear here.</p>
      </div>
    @else
      <div class="flex-1 min-h-0">
    <div class="overflow-auto h-full">
      <table class="w-full text-sm border-collapse">
        <thead class="sticky top-0 bg-panel">
          <tr class="text-left border-b border-line">
            <th scope="col" class="pr-3 py-2 font-medium text-subtle text-xs">{{ label }}</th>
            <th scope="col" class="px-3 py-2 font-medium text-right text-subtle text-xs">Value</th>
            <th scope="col" class="pl-3 py-2 font-medium text-right text-subtle text-xs">Share</th>
          </tr>
        </thead>
        <tbody>
          @foreach (rows as row)
            <tr class="border-b border-line last:border-0">
              <td class="pr-3 py-2">
                <span class="flex gap-2 items-center text-ink">
                  <span class="shrink-0 h-2.5 w-2.5 rounded-sm" style="background: {{ row.color }}"></span>
                  {{ row.key }}
                </span>
              </td>
              <td class="px-3 py-2 text-ink text-right num">{{ row.value }}</td>
              <td class="pl-3 py-2 text-muted text-right num">{{ row.share }}</td>
            </tr>
          @endforeach
        </tbody>
      </table>
    </div>
      </div>
    @endif
  </figure>`,styles:"",shadowMode:!1,progressive:!0,properties:{result:{type:"object",reflect:!0},title:{type:"string",reflect:!0},label:{type:"string",default:"Series",reflect:!0},unit:{type:"string",default:"number",reflect:!0},currency:{type:"string",default:"USD",reflect:!0}},eventTypes:[],bindings:[]});var Be=ne;class ae extends F{render(t){this._scopeRenderDepth=(this._scopeRenderDepth||0)+1;try{let{escape:e,raw:r,values:n,entries:c,valueAt:d}=t,{body:i,title:l}=this._props(),u=typeof i==="string"?i.trim():"",h="";if(h+=`<div class="flex flex-col justify-center h-full">
            `,l)h+=`
              <p class="mb-1 font-medium text-ink text-sm">`,h+=e(l),h+=`</p>
            `;if(u)h+=`
              <p class="max-w-[65ch] leading-relaxed text-muted text-sm whitespace-pre-line">`,h+=e(i),h+=`</p>
            `;else h+=`<p class="text-subtle text-sm">Empty note</p>
            `;return h+="</div>",h}finally{this._scopeRenderDepth--}}}R(ae,{tag:"stacks-text-block",template:`<div class="flex flex-col justify-center h-full">
    @if (title)
      <p class="mb-1 font-medium text-ink text-sm">{{ title }}</p>
    @endif
    @if (text)
      <p class="max-w-[65ch] leading-relaxed text-muted text-sm whitespace-pre-line">{{ body }}</p>
    @else
      <p class="text-subtle text-sm">Empty note</p>
    @endif
  </div>`,styles:"",shadowMode:!1,progressive:!0,properties:{body:{type:"string",reflect:!0},title:{type:"string",reflect:!0}},eventTypes:[],bindings:[]});var Ue=ae;export{Q as BarChart,Fe as BarChartElement,ee as BigNumber,Re as BigNumberElement,te as DonutChart,Ee as DonutChartElement,se as FunnelChart,Le as FunnelChartElement,re as HeatmapChart,Te as HeatmapChartElement,ie as LineChart,$e as LineChartElement,ne as TableChart,Be as TableChartElement,ae as TextBlock,Ue as TextBlockElement};

/*
 * Shared interactive runtime for ReportsHQ chart web components:
 *  - Roving-tabindex keyboard navigation (ArrowLeft/Right/Home/End on bars,
 *    line points, donut slices; 2D Arrow keys on heatmap grids)
 *  - Accessible hover/focus/touch tooltip (WCAG 1.4.13 compliant: Escape
 *    dismisses, viewport-clamped) and LineChart vertical crosshair.
 */
;(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined' || window.__rhqChartsInteract)
    return
  window.__rhqChartsInteract = true

  var MARK_SELECTOR = '.chart-hit, .chart-bar, .chart-slice, .heat-cell'
  var tooltipEl = null
  var activeTarget = null
  var activeCrosshair = null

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
    var series = target.getAttribute('data-series') || ''
    var label = target.getAttribute('data-label') || ''
    var value = target.getAttribute('data-value') || ''
    var fallback = target.getAttribute('aria-label') || ''
    if (!value && !fallback)
      return

    var tip = ensureTooltip()
    tip.textContent = ''
    if (value) {
      if (series && series !== 'total') {
        var sEl = document.createElement('div')
        sEl.className = 'rhq-tip-series'
        sEl.textContent = series
        tip.appendChild(sEl)
      }
      var row = document.createElement('div')
      row.className = 'rhq-tip-row'
      if (label) {
        var lEl = document.createElement('span')
        lEl.className = 'rhq-tip-label'
        lEl.textContent = label
        row.appendChild(lEl)
      }
      var vEl = document.createElement('strong')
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

    var rect = target.getBoundingClientRect()
    var anchorX = pointerEvent && typeof pointerEvent.clientX === 'number' ? pointerEvent.clientX : (rect.left + rect.width / 2)
    var anchorY = pointerEvent && typeof pointerEvent.clientY === 'number' ? pointerEvent.clientY : rect.top
    var tipRect = tip.getBoundingClientRect()
    var margin = 10
    var left = Math.min(window.innerWidth - tipRect.width - margin, Math.max(margin, anchorX - tipRect.width / 2))
    var top = anchorY - tipRect.height - 12
    if (top < margin)
      top = Math.min(window.innerHeight - tipRect.height - margin, anchorY + 14)

    tip.style.left = Math.round(left) + 'px'
    tip.style.top = Math.round(top) + 'px'

    // Move vertical crosshair on LineChart hit points.
    if (target.classList.contains('chart-hit')) {
      var svg = target.closest('svg')
      var cx = target.getAttribute('cx')
      var line = svg ? svg.querySelector('.chart-crosshair') : null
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
    var idx = Math.max(0, Math.min(list.length - 1, nextIndex))
    var target = list[idx]
    if (!target || target === current)
      return
    current.setAttribute('tabindex', '-1')
    target.setAttribute('tabindex', '0')
    target.focus()
    showTooltipFor(target, null)
  }

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      if (activeTarget)
        hideTooltip()
      return
    }

    var target = event.target
    if (!target || !target.matches || !target.matches(MARK_SELECTOR))
      return

    var key = event.key
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'Home' && key !== 'End')
      return

    // 2D grid navigation for HeatmapChart
    if (target.classList.contains('heat-cell')) {
      var grid = target.closest('[role="grid"]')
      if (!grid)
        return
      var row = Number(target.getAttribute('data-row') || '0')
      var col = Number(target.getAttribute('data-col') || '0')
      var rows = Array.prototype.slice.call(grid.querySelectorAll('[role="row"]'))
      var currentRowCells = rows[row] ? Array.prototype.slice.call(rows[row].querySelectorAll('.heat-cell')) : []
      var nextRow = row
      var nextCol = col
      if (key === 'ArrowLeft') nextCol = Math.max(0, col - 1)
      else if (key === 'ArrowRight') nextCol = Math.min(currentRowCells.length - 1, col + 1)
      else if (key === 'ArrowUp') nextRow = Math.max(0, row - 1)
      else if (key === 'ArrowDown') nextRow = Math.min(rows.length - 1, row + 1)
      else if (key === 'Home') nextCol = 0
      else if (key === 'End') nextCol = Math.max(0, currentRowCells.length - 1)

      var targetRowCells = rows[nextRow] ? Array.prototype.slice.call(rows[nextRow].querySelectorAll('.heat-cell')) : []
      var dest = targetRowCells[Math.min(nextCol, Math.max(0, targetRowCells.length - 1))]
      if (dest && dest !== target) {
        event.preventDefault()
        target.setAttribute('tabindex', '-1')
        dest.setAttribute('tabindex', '0')
        dest.focus()
        showTooltipFor(dest, null)
      }
      return
    }

    // 1D roving-tabindex navigation for BarChart, LineChart, DonutChart
    var host = target.closest('stacks-bar-chart, stacks-line-chart, stacks-donut-chart, svg')
    if (!host)
      return
    var selector = target.classList.contains('chart-bar')
      ? '.chart-bar[tabindex]'
      : target.classList.contains('chart-hit')
        ? '.chart-hit[tabindex]'
        : '.chart-slice[tabindex]'
    var marks = Array.prototype.slice.call(host.querySelectorAll(selector))
    var curIdx = marks.indexOf(target)
    if (curIdx === -1)
      return

    var nextIdx = curIdx
    if (key === 'ArrowLeft' || key === 'ArrowUp') nextIdx = Math.max(0, curIdx - 1)
    else if (key === 'ArrowRight' || key === 'ArrowDown') nextIdx = Math.min(marks.length - 1, curIdx + 1)
    else if (key === 'Home') nextIdx = 0
    else if (key === 'End') nextIdx = marks.length - 1

    if (nextIdx !== curIdx) {
      event.preventDefault()
      moveFocus(marks, target, nextIdx)
    }
  })

  document.addEventListener('pointerover', function (event) {
    var target = event.target && event.target.closest ? event.target.closest(MARK_SELECTOR) : null
    if (target)
      showTooltipFor(target, event)
  })

  document.addEventListener('pointermove', function (event) {
    if (activeTarget && event.target && event.target.closest && event.target.closest(MARK_SELECTOR) === activeTarget)
      showTooltipFor(activeTarget, event)
  })

  document.addEventListener('pointerout', function (event) {
    if (!activeTarget)
      return
    var related = event.relatedTarget
    if (related && (related === tooltipEl || (tooltipEl && tooltipEl.contains(related))))
      return
    var leaving = event.target && event.target.closest ? event.target.closest(MARK_SELECTOR) : null
    if (leaving === activeTarget)
      hideTooltip()
  })

  document.addEventListener('focusin', function (event) {
    var target = event.target && event.target.closest ? event.target.closest(MARK_SELECTOR) : null
    if (target)
      showTooltipFor(target, null)
  })

  document.addEventListener('focusout', function (event) {
    if (activeTarget && event.target === activeTarget)
      hideTooltip()
  })

  window.addEventListener('scroll', hideTooltip, { passive: true, capture: true })
})()
