import "../config.js";
import "./style.css";
import {n,ym,ymd,pdate,isCredit,nextDue,daysTo,dues as duesOf} from "./dues.js";
import {afterEdit,billMissing,needsBill,hasFigure,enterBill,lastBill} from "./bills.js";
import {leastAmount,recordPayment,undoPayment} from "./pay.js";
import {BANK_NAMES,DAYS,readAll,suggest,applyMail,newItem,cardName,missing} from "./statements.js";
import {gmailClient,loadGoogle,askGmail,fetchMails} from "./gmail.js";

const firebase = window.firebase;

// Lets the installed app open without a connection. Left out of "npm run dev" so edits always show up.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(x => console.error(x));

{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CURS=['USD','EUR','GBP','INR','CAD','AUD','SGD','AED','JPY','CHF','NZD','ZAR','HKD','SEK'];
const REG={US:'USD',GB:'GBP',IN:'INR',CA:'CAD',AU:'AUD',SG:'SGD',AE:'AED',JP:'JPY',CH:'CHF',NZ:'NZD',ZA:'ZAR',HK:'HKD',SE:'SEK',DE:'EUR',FR:'EUR',ES:'EUR',IT:'EUR',NL:'EUR',IE:'EUR',BE:'EUR',AT:'EUR',PT:'EUR',FI:'EUR'};
const guessCur=()=>REG[((navigator.language||'').split('-')[1]||'').toUpperCase()]||'USD';
const PAL0=['#1d2bd8','#0e9f8a','#d97706','#7c5cff','#e0457b','#0ea5e9','#65a30d','#a16207','#64748b','#c2410c'];
const LK='my-money-v1';
const inApp=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const INSTALL=!inApp&&/iPhone|iPad/.test(navigator.userAgent)?'<p class="note install"><b>Get the app:</b> in Safari, tap Share, then Add to Home Screen.</p>':'';
let state={currency:guessCur(),items:[]},ref=null,mode='loading',banner='',loadMsg='',ver=0,savedVer=0,saving=false,tmr=null,undoFn=null,toastT=null,onSave=null;
const uid=()=>Math.random().toString(36).slice(2,9)+Date.now().toString(36);
const money=(v,d)=>{d=d??(Math.abs(v-Math.round(v))<.005?0:2);try{return new Intl.NumberFormat(undefined,{style:'currency',currency:state.currency,minimumFractionDigits:d,maximumFractionDigits:d}).format(v)}catch(e){return v.toFixed(d)}};
const m=(v,d)=>esc(money(v,d));
const pct=x=>(isFinite(x)?Math.round(x*1000)/10:0)+'%';
const today=()=>{const d=new Date();d.setHours(0,0,0,0);return d};
const fdate=d=>d.toLocaleDateString(undefined,{day:'numeric',month:'short',year:d.getFullYear()===new Date().getFullYear()?undefined:'numeric'});
const items=k=>state.items.filter(i=>i.kind===k);
const TYPES={card:['Credit','Debit'],account:['Savings','Checking / current','Fixed deposit','Wallet','Loan'],invest:['Stocks','Mutual funds','ETFs','Bonds','Retirement','Crypto','Gold','Real estate','Other']};
const NETWORKS=['Visa','Mastercard','RuPay','Amex','Discover'];
const F={
 card:[{k:'name',l:'Card name',req:1,w:1,ph:'e.g. Travel rewards'},{k:'issuer',l:'Bank or issuer'},{k:'type',l:'Type',opt:TYPES.card},{k:'network',l:'Network',opt:[...NETWORKS,'Other']},{k:'last4',l:'Last 4 digits only',t:'last4'},{k:'limit',l:'Credit limit',t:'money',if:'type=Credit'},{k:'billDay',l:'Billing date, day of the month (1 to 31)',t:'day',if:'type=Credit'},{k:'dueDay',l:'Payment due day (1 to 31)',t:'day',if:'type=Credit'},{k:'note',l:'Note',w:1}],
 account:[{k:'name',l:'Account name',req:1,w:1,ph:'e.g. Main savings'},{k:'bank',l:'Bank'},{k:'type',l:'Type',opt:TYPES.account},{k:'last4',l:'Account last 4 digits',t:'last4'},{k:'balance',l:'Balance (amount owed for a loan)',t:'money'},{k:'rate',l:'Interest rate %',t:'num'},{k:'matures',l:'Matures on',t:'date',if:'type=Fixed deposit'},{k:'minDue',l:'Monthly payment',t:'money',if:'type=Loan'},{k:'dueDay',l:'Payment due day (1 to 31)',t:'day',if:'type=Loan'},{k:'note',l:'Note',w:1}],
 invest:[{k:'name',l:'Holding',req:1,w:1,ph:'e.g. Global index fund'},{k:'type',l:'Type',opt:TYPES.invest},{k:'platform',l:'Platform or broker'},{k:'invested',l:'Amount invested',t:'money'},{k:'value',l:'Current value',t:'money'},{k:'units',l:'Units or quantity',t:'num'},{k:'note',l:'Note',w:1}]};
const NAME={card:'card',account:'account',invest:'investment'};

function totals(){let cash=0,inv=0,cost=0,cc=0,loan=0;const al={};const add=(k,v)=>{if(v>0)al[k]=(al[k]||0)+v};
 for(const i of state.items){
  if(isCredit(i))cc+=n(i.balance);
  if(i.kind==='account'){if(i.type==='Loan')loan+=n(i.balance);else{cash+=n(i.balance);add(i.type==='Fixed deposit'?'Fixed deposits':'Cash',n(i.balance))}}
  if(i.kind==='invest'){inv+=n(i.value);cost+=n(i.invested);add(i.type||'Other',n(i.value))}}
 return{cash,inv,cost,cc,loan,debt:cc+loan,net:cash+inv-cc-loan,al}}
const dues=()=>duesOf(state.items,today());
const tail=i=>i.last4?' ··'+esc(i.last4):'';

const PAL=['#6366f1','#22d3ee','#34d399','#f59e0b','#f472b6','#facc15','#a78bfa','#fb923c','#94a3b8','#2dd4bf'];
const mk=v=>{try{return new Intl.NumberFormat(undefined,{style:'currency',currency:state.currency,notation:'compact',maximumFractionDigits:1}).format(v)}catch(e){return money(v,0)}};
const ico=(id,c)=>`<span class="ic ${c}"><svg><use href="#i-${id}"/></svg></span>`;
const hello=()=>{const h=new Date().getHours();return h<12?'Good morning':h<17?'Good afternoon':'Good evening'};
function who(){try{if(!sbUser)return '';return (sbUser.displayName||'').trim().split(/\s+/)[0]||''}catch(e){return ''}}
function initial(){try{if(!sbUser)return 'M';return ((sbUser.displayName||sbUser.email||'M').trim()[0]||'M').toUpperCase()}catch(e){return 'M'}}
const GRAD={Visa:'linear-gradient(135deg,#0ea5e9,#6366f1)',Mastercard:'linear-gradient(135deg,#1e293b,#475569)',Amex:'linear-gradient(135deg,#0f766e,#22d3ee)',RuPay:'linear-gradient(135deg,#ea580c,#7c3aed)',Discover:'linear-gradient(135deg,#b45309,#f59e0b)'};

function dueRow(x){const dl=daysTo(x.d,today());const when=x.paid?'Paid':dl===0?'due today':dl===1?'due tomorrow':'in '+dl+' days';
 return `<div class="bill ${x.paid?'paid':''}"><div class="dd ${!x.paid&&!x.info&&!x.none&&dl<=5?'hot':''}">${x.d.getDate()}<small>${esc(x.d.toLocaleDateString(undefined,{month:'short'}))}</small></div><div class="grow"><b>${esc(x.i.name)}</b><span class="sub">${esc(x.what)}${x.i.last4?' ··'+esc(x.i.last4):''} · ${when}</span></div><div class="amt">${x.none?'<span class="sub">No minimum due</span>':x.amt?m(x.amt)+(x.full?'<span class="sub">full balance</span>':''):''}${x.info?'':`${x.full||x.none?'':'<br>'}<button class="pill" data-paid="${esc(x.i.id)}" data-ym="${ym(x.d)}">${x.paid?'Undo':'Mark paid'}</button>`}</div></div>`}

// Cards whose new bill hasn't been entered yet, and new cards with no figures at all.
const billRows=()=>items('card').filter(i=>needsBill(i,today())).map(i=>{const d=lastBill(i,today());return `<div class="bill">${d?`<div class="dd">${d.getDate()}<small>${esc(d.toLocaleDateString(undefined,{month:'short'}))}</small></div>`:ico('card','p')}<div class="grow"><b>${esc(i.name)}</b><span class="sub">${d?'New bill':'No bill yet'}${tail(i)} · add its balance and minimum due</span></div><div class="amt"><button class="pill" data-bill="${esc(i.id)}">Enter bill</button></div></div>`}).join('');
function hero(title,big,extra){return `<section class="hero">${big}${extra||''}</section>`}

function vOverview(){const T=totals(),D=dues(),bills=billRows(),nm=who();
 const greet=esc(hello()+(nm?', '+nm:''));
 if(!state.items.length)return hero(greet,`<p class="lbl">Net worth</p><p class="big">${m(0,0)}</p>`)+`<div class="sheet"><div class="w empty wide"><h2>Let's add your money</h2><p style="margin:0">Add your cards, bank accounts and investments to see your net worth, what's due and where your money sits.</p><div class="acts"><button class="btn pri" data-add="card">Add a card</button><button class="btn" data-add="account">Add an account</button><button class="btn" data-add="invest">Add an investment</button></div><p class="note">Want to look around first? <button class="link" data-act="sample">Load sample data</button></p></div></div>`;
 const A=Object.entries(T.al).sort((a,b)=>b[1]-a[1]),tot=A.reduce((s,e)=>s+e[1],0),gain=T.inv-T.cost;
 let acc=0;const ring=A.map(([k,v],x)=>{const a=acc;acc+=v/tot*100;return `${PAL[x%PAL.length]} ${a}% ${acc}%`}).join(',');
 const cards=items('card').filter(isCredit),cc=cards.filter(c=>n(c.limit)>0),lim=cc.reduce((s,c)=>s+n(c.limit),0),bal=cc.reduce((s,c)=>s+n(c.balance),0);
 const hold=state.items.filter(i=>(i.kind==='invest')||(i.kind==='account'&&i.type!=='Loan')).map(i=>({i,v:n(i.kind==='invest'?i.value:i.balance)})).filter(h=>h.v>0).sort((a,b)=>b.v-a.v).slice(0,5);
 const meter=(b,l)=>`<div class="mt"><i class="${b/l>.3?'hot':''}" style="width:${Math.min(100,b/l*100)}%"></i></div>`;
 return hero(greet,`<p class="lbl">Net worth</p><p class="big">${m(T.net,0)}</p>`,(T.cost?`<span class="chip">${gain>=0?'▲':'▼'} ${m(Math.abs(gain),0)} on investments (${pct(gain/T.cost)})</span>`:'')+`<div class="trio"><div><span>Cash and deposits</span><b>${m(T.cash,0)}</b></div><div><span>Investments</span><b>${m(T.inv,0)}</b></div><div><span>You owe</span><b>${m(T.debt,0)}</b></div></div>`)+`<div class="sheet">
 <div class="w"><h2>Coming up</h2>${bills}${bills?mailLink('Fill these in from Gmail'):''}${D.length?D.slice(0,6).map(dueRow).join(''):bills?'':'<p class="note" style="margin:0">Add a payment due day to a credit card or loan and it shows up here.</p>'}${remindPrompt(D)}</div>
 ${tot?`<div class="w"><h2>Where it sits <span class="sub">${esc(mk(tot))} in assets</span></h2><div class="donut"><div class="ring" role="img" aria-label="${esc(A.map(([k,v])=>k+' '+pct(v/tot)).join(', '))}" style="background:conic-gradient(${ring})"><i><b>${esc(mk(tot))}</b>assets</i></div><ul class="lg">${A.map(([k,v],x)=>`<li><s style="background:${PAL[x%PAL.length]}"></s>${esc(k)}<em>${pct(v/tot)}</em></li>`).join('')}</ul></div></div>`:''}
 ${cards.length?`<div class="w"><h2>Credit card use <a href="#cards">See cards</a></h2>${cc.length?`<div class="row"><div class="t"><b>${cc.length<cards.length?'Cards with a limit':'All cards'}</b><span>${pct(bal/lim)} · ${m(bal,0)} of ${m(lim,0)}</span></div>${meter(bal,lim)}</div>`:''}${cards.map(c=>n(c.limit)>0?`<div class="row"><div class="t"><span>${esc(c.name)}${tail(c)}</span><span>${pct(n(c.balance)/n(c.limit))}</span></div>${meter(n(c.balance),n(c.limit))}</div>`:`<div class="row"><div class="t nl"><span>${esc(c.name)}${tail(c)}<span class="sub">${hasFigure(c.balance)?m(n(c.balance))+' owed':'No bill entered yet'}</span></span><button class="pill" data-limit="${esc(c.id)}">Add limit</button></div></div>`).join('')}<p class="note">${cc.length<cards.length?'Add a card\'s credit limit to see how much of it you use. ':''}${cc.length?'Bars turn red above 30% of the limit, a level many lenders watch.':''}</p></div>`:''}
 ${hold.length?`<div class="w"><h2>Top holdings <a href="#investments">See all</a></h2>${hold.map(h=>`<div class="item">${ico(h.i.kind==='invest'?'chart':'bank',h.i.kind==='invest'?'p':'g')}<div class="grow"><b>${esc(h.i.name)}</b><span class="sub">${esc(h.i.type||'')}</span></div><div class="amt">${m(h.v,0)}</div></div>`).join('')}</div>`:''}
 </div>`}

function vList(kind){const L=items(kind),T=totals(),t=today();
 const cfg={card:['Your cards','Owed on credit cards',T.cc],account:['Your accounts','Cash and deposits',T.cash],invest:['Your investments','Current value',T.inv]}[kind];
 const extra=kind==='account'&&T.loan?`<span class="chip">Loans owed ${m(T.loan,0)}</span>`:kind==='invest'&&T.cost?`<span class="chip">${T.inv>=T.cost?'▲':'▼'} ${m(Math.abs(T.inv-T.cost),0)} on ${m(T.cost,0)} invested</span>`:'';
 const head=hero(cfg[0],`<p class="lbl">${cfg[1]}</p><p class="big">${m(cfg[2],0)}</p>`,extra);
 if(!L.length)return head+`<div class="sheet"><div class="w empty wide"><p style="margin:0">No ${NAME[kind]}s yet.</p><div class="acts"><button class="btn pri" data-add="${kind}">Add your first ${NAME[kind]}</button></div>${kind==='invest'?'':mailLink('Or fill them in from Gmail')}</div></div>`;
 const act=i=>`<div class="acts">${isCredit(i)?`<button class="mini" data-bill="${esc(i.id)}">${needsBill(i,t)?'Enter bill':'Update bill'}</button>`:''}<button class="mini" data-edit="${esc(i.id)}">Edit</button><button class="mini del" data-del="${esc(i.id)}">Delete</button></div>`;
 const nt=i=>i.note?`<span class="sub">${esc(i.note)}</span>`:'';
 if(kind==='card')return head+`<div class="sheet"><div class="w wide"><h2>${L.length} card${L.length>1?'s':''}<button class="pill" data-add="card">+ Add card</button></h2>${mailLink('Fill in balances from Gmail')}<div class="cards">${L.map(i=>{const c=isCredit(i),day=parseInt(i.dueDay),lim=n(i.limit),b=n(i.balance);
  return `<div class="cardwrap"><div class="cc" style="background:${GRAD[i.network]||'linear-gradient(135deg,#4f46e5,#7c3aed)'}"><div class="top"><span>${esc(i.issuer||i.name)}</span><span>${esc((i.network||'').toUpperCase())}</span></div><div class="chp"></div><div class="num">•••• ${esc(i.last4||'····')}</div><div class="bt"><div><span>${esc(i.name)}</span>${c?`<b>${hasFigure(i.balance)?m(b)+' owed':'No bill entered yet'}</b>`:'<b>Debit card</b>'}</div>${c&&day?`<div style="text-align:right"><span>Due</span><b>${esc(fdate(nextDue(day,t)))}</b></div>`:''}</div>${c&&lim?`<div><div class="ut"><i style="width:${Math.min(100,b/lim*100)}%"></i></div><span style="font-size:12px;opacity:.85">${pct(b/lim)} of ${m(lim,0)} limit used</span></div>`:''}</div>${nt(i)}${act(i)}</div>`}).join('')}</div></div></div>`;
 if(kind==='account')return head+`<div class="sheet"><div class="w wide"><h2>${L.length} account${L.length>1?'s':''}<button class="pill" data-add="account">+ Add account</button></h2>${mailLink('Fill in balances from Gmail')}${L.map(i=>{const ln=i.type==='Loan',md=pdate(i.matures);
  return `<div class="item" style="flex-wrap:wrap">${ico(ln?'loan':'bank',ln?'r':'g')}<div class="grow"><b>${esc(i.name)}</b><span class="sub">${esc([i.type||'Savings',i.bank].filter(Boolean).join(' · '))}${tail(i)}${i.rate!==''&&i.rate!=null?' · '+esc(n(i.rate))+'%':''}${md?' · matures '+esc(fdate(md)):''}${ln&&n(i.minDue)?' · '+m(n(i.minDue))+'/month':''}</span>${nt(i)}</div><div class="amt" style="color:${ln?'var(--neg)':'inherit'}">${ln?'−':''}${m(n(i.balance))}</div><div style="flex-basis:100%">${act(i)}</div></div>`}).join('')}</div></div>`;
 return head+`<div class="sheet"><div class="w wide"><h2>${L.length} holding${L.length>1?'s':''}<button class="pill" data-add="invest">+ Add investment</button></h2>${L.map(i=>{const g=n(i.value)-n(i.invested),inv=n(i.invested);
  return `<div class="item" style="flex-wrap:wrap">${ico('chart','p')}<div class="grow"><b>${esc(i.name)}</b><span class="sub">${esc([i.type||'Other',i.platform].filter(Boolean).join(' · '))}${i.units?' · '+esc(n(i.units))+' units':''} · ${m(inv)} invested</span>${nt(i)}</div><div class="amt">${m(n(i.value))}${inv?`<br><span class="gain ${g<0?'dn':'up'}">${g>=0?'+':''}${pct(g/inv)}</span>`:''}</div><div style="flex-basis:100%">${act(i)}</div></div>`}).join('')}
  <div class="item" style="font-weight:700"><div class="grow">Total</div><div class="amt">${m(T.inv)}<br><span class="gain ${T.inv<T.cost?'dn':'up'}">${T.inv>=T.cost?'+':''}${m(T.inv-T.cost)}</span></div></div></div></div>`}

const VIEWS={overview:vOverview,cards:()=>vList('card'),accounts:()=>vList('account'),investments:()=>vList('invest')};
function render(){const v=VIEWS[location.hash.slice(1)]?location.hash.slice(1):'overview';
 for(const a of document.querySelectorAll('#nav a'))if(a.getAttribute('href')==='#'+v)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 const bare=mode==='auth'||mode==='verify'||mode==='loading';
 $('#nav').hidden=bare;$('#shell').classList.toggle('bare',bare);
 $('#me').hidden=bare;$('#plus').hidden=bare;$('#me').textContent=initial();
 {const nm=who(),T={overview:[hello()+(nm?', '+nm:''),new Date().toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})],cards:['Cards','Credit and debit cards'],accounts:['Accounts','Bank accounts, deposits and loans'],investments:['Investments','What you hold and how it is doing']}[v];$('#ttl').textContent=mode==='loading'?'My money':T[0];$('#sub').textContent=mode==='loading'?'':T[1]}
 showOffline();
 $('#topbar').hidden=mode==='auth'||mode==='verify';
 if(mode==='auth'){$('#app').innerHTML=vAuth();return}
 if(mode==='verify'){$('#app').innerHTML=vVerify();return}
 if(mode==='loading'){$('#app').innerHTML=`<p class="loading">Loading your money…</p>${loadMsg?`<p class="banner">${esc(loadMsg)}</p>`:''}`;return}
 const sample=state.items.some(i=>i.sample);
 let html=VIEWS[v]();
 const notes=(banner?`<p class="banner">${esc(banner)}</p>`:'')+(sample?`<p class="banner">You're looking at sample data. <button class="link" data-act="unsample">Remove it</button></p>`:'');
 if(notes)html=html.replace('<div class="sheet">','<div class="sheet">'+notes);
 $('#app').innerHTML=html}

function openSettings(){const local=mode!=='sb';
 modal('Settings',`<div class="set w2"><label>Currency shown<select name="cur" id="cur2">${CURS.map(c=>`<option${c===state.currency?' selected':''}>${c}</option>`).join('')}</select></label>
 <div><b>Backup</b><p class="note" style="margin:2px 0 8px">Copy everything as text to keep somewhere safe, or paste a backup back in.</p><div class="acts"><button type="button" class="btn" data-act="copy">Copy backup</button><button type="button" class="btn" data-act="restore">Restore</button><button type="button" class="btn" data-act="wipe" style="color:var(--neg)">Delete all</button></div></div>
 ${local?'':`<div id="rem">${vReminders()}</div>`}
 <div class="item" style="padding:0">${ico('lock','p')}<p class="note" style="margin:0">${local?'Saved in this browser only.':'Saved in your own Google Cloud Firestore database; each login sees only its own data.'} Store only the last 4 digits of cards and accounts, never full numbers, CVVs, PINs or passwords.</p></div>
 ${local?'':`<button type="button" class="btn full" data-act="signout" style="color:var(--neg)">Sign out${sbUser&&sbUser.email?' ('+esc(sbUser.email)+')':''}</button>`}${INSTALL}</div>`,'Done',()=>{});
 $('#ff').classList.add('one')}
$('#me').onclick=openSettings;
$('#ff').addEventListener('change',e=>{if(e.target.id==='cur2'){state.currency=e.target.value;change()}});
$('#plus').onclick=()=>{modal('Add new',`<div class="pick w2"><button type="button" data-add="card">${ico('card','r')}<span><b>Card</b><span class="sub">Credit or debit card</span></span></button><button type="button" data-add="account">${ico('bank','g')}<span><b>Account</b><span class="sub">Savings, current, deposit, wallet or loan</span></span></button><button type="button" data-add="invest">${ico('chart','p')}<span><b>Investment</b><span class="sub">Stocks, funds, gold, crypto and more</span></span></button>${hasMail()?`<button type="button" data-act="gmail">${ico('mail','p')}<span><b>From Gmail</b><span class="sub">Read balances from your bank's emails</span></span></button>`:''}</div>`,'',null);$('#ff').classList.add('one')};

const st=t=>{$('#st').textContent=t};
function showOffline(){const o=$('#offline');o.hidden=navigator.onLine;document.body.classList.toggle('off',!navigator.onLine);
 o.textContent=mode==='sb'?"You're offline. Keep the app open and your changes save when you reconnect.":mode==='local'||mode==='mem'?"You're offline.":"You're offline. Connect to the internet to sign in and see your money."}

function change(){ver++;render();clearTimeout(tmr);tmr=setTimeout(flush,400);st('Saving…')}
async function flush(){if(saving){tmr=setTimeout(flush,300);return}
 saving=true;const v=ver,body=JSON.parse(JSON.stringify(state));
 try{if(mode==='sb')await sbSave(body);else if(mode==='local')localStorage.setItem(LK,JSON.stringify(body));savedVer=v;st(mode==='sb'?'Saved':mode==='local'?'Saved in this browser':'Not saved')}
 catch(e){st('Save failed, retrying');console.error(e);setTimeout(()=>{if(savedVer!==ver)flush()},5000)}
 saving=false;if(ver!==v)flush()}
function normalize(d){return{currency:CURS.includes(d&&d.currency)?d.currency:guessCur(),items:Array.isArray(d&&d.items)?d.items.filter(x=>x&&typeof x==='object'&&['card','account','invest'].includes(x.kind)).map(x=>({...x,id:String(x.id||uid())})):[]}}

function toast(msg,undo){$('#tm').textContent=msg;undoFn=undo||null;$('#tu').hidden=!undo;$('#toast').classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>$('#toast').classList.remove('on'),6000)}
$('#tu').onclick=()=>{if(undoFn){undoFn();undoFn=null;change()}$('#toast').classList.remove('on')};

function modal(title,inner,label,fn,danger){$('#dt').textContent=title;$('#ff').innerHTML=inner;$('#fnote').textContent='';$('#sv').textContent=label;$('#sv').hidden=!label;$('#cx').hidden=label==='Done';$('#ff').className='f';$('#sv').className=danger?'btn dng':'btn pri';onSave=fn;$('#ov').classList.add('on');applyIf();setTimeout(()=>($('#ff').querySelector('input,select,textarea')||$('#sv')).focus(),30)}
const closeM=()=>{$('#ov').classList.remove('on');onSave=null};
function applyIf(){for(const l of $('#ff').querySelectorAll('[data-if]')){const [k,v]=l.dataset.if.split('=');const s=$('#ff').querySelector(`[name="${k}"]`);l.hidden=!!s&&s.value!==v}}
$('#ff').addEventListener('change',applyIf);
$('#cx').onclick=closeM;
$('#ov').addEventListener('click',e=>{if(e.target.id==='ov')closeM()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#ov').classList.contains('on'))closeM()});
$('#fm').addEventListener('submit',e=>{e.preventDefault();const err=onSave&&onSave(new FormData($('#fm')));if(err)$('#fnote').textContent=err;else closeM()});

function field(f,it){const v=it[f.k]??'',id='f_'+f.k,nm=`id="${id}" name="${f.k}"`;let inp;
 if(f.opt)inp=`<select ${nm}>${f.opt.map(o=>`<option${o===v?' selected':''}>${esc(o)}</option>`).join('')}</select>`;
 else if(f.t==='last4')inp=`<input ${nm} value="${esc(v)}" inputmode="numeric" maxlength="4" placeholder="1234" autocomplete="off">`;
 else if(f.t==='money'||f.t==='num')inp=`<input ${nm} type="number" step="any" inputmode="decimal" value="${esc(v)}">`;
 else if(f.t==='day')inp=`<input ${nm} type="number" min="1" max="31" step="1" inputmode="numeric" value="${esc(v)}">`;
 else if(f.t==='date')inp=`<input ${nm} type="date" value="${esc(v)}">`;
 else inp=`<input ${nm} value="${esc(v)}" autocomplete="off"${f.ph?` placeholder="${esc(f.ph)}"`:''}>`;
 return `<label class="${f.w?'w2':''}"${f.if?` data-if="${esc(f.if)}"`:''}>${esc(f.l)}${inp}</label>`}
function edit(kind,id){const it=id?state.items.find(i=>i.id===id):{kind};if(!it)return;
 modal((id?'Edit ':'Add ')+NAME[kind],F[kind].map(f=>field(f,it)).join(''),'Save',fd=>{
  const o={...(id?it:{}),kind,id:id||uid()};
  for(const f of F[kind]){let v=String(fd.get(f.k)??'').trim();const l=$('#ff').querySelector(`[name="${f.k}"]`).closest('label');if(l.hidden)v='';if(['money','num','day'].includes(f.t))v=v===''?'':n(v);o[f.k]=v}
  if(!o.name)return 'Give it a name.';
  if(o.last4&&!/^\d{4}$/.test(o.last4))return 'Last 4 digits should be exactly 4 numbers.';
  for(const [k,l] of [['dueDay','Due day'],['billDay','Billing date']]){const v=o[k]??'';if(v!==''&&(v<1||v>31||v%1))return l+' should be a whole number from 1 to 31.'}
  for(const f of F[kind])if(typeof o[f.k]==='string'&&/(\d[ -]?){9,}/.test(o[f.k]))return 'That looks like a full card or account number. Keep only the last 4 digits.';
  delete o.sample;
  const saved=kind==='card'?afterEdit(it,o,today()):o;
  if(id)swap(saved);else state.items.push(saved);
  change();toast(id?'Saved':'Added '+o.name+(needsBill(saved,today())?'. Tap Enter bill to add its balance':''))})}

// The only place to enter or correct a card's balance and minimum due. For a new bill the fields start empty, so last month's
// figures can't be saved by mistake. Otherwise they show what is saved now.
function billForm(it){const d=lastBill(it,today()),c=hasFigure,fresh=needsBill(it,today()),was=fresh?{}:it;
 const last=[c(it.balance)?m(n(it.balance))+' owed':'',c(it.minDue)?m(n(it.minDue))+' minimum':''].filter(Boolean).join(' · ');
 modal((fresh?'New bill for ':'Update bill for ')+it.name,`<p class="note">${d?'Bill of '+esc(fdate(d))+'. ':''}${fresh&&last?'Saved now: '+last+'.':''}</p>${field({k:'balance',l:fresh?'Balance on the bill':'Balance owed now',t:'money'},was)}${field({k:'minDue',l:'Minimum due',t:'money'},was)}`,'Save bill',fd=>{
  const b=String(fd.get('balance')??'').trim(),q=String(fd.get('minDue')??'').trim();
  if(b===''||n(b)<0)return 'Enter the balance on the bill. Use 0 if you owe nothing.';
  if(n(b)>0&&(q===''||n(q)<0))return 'Enter the minimum due. Use 0 if the bill has none.';
  if(n(q)>n(b))return 'The minimum due is more than the balance. Check both amounts.';
  swap(enterBill(it,n(b),n(q),today()));change();toast('Bill saved for '+it.name+(n(b)>0&&n(q)===0?'. No minimum due, so no payment reminders for it':''),()=>swap(it))})}

function limitForm(it){modal('Credit limit for '+it.name,field({k:'limit',l:'Credit limit',t:'money'},it),'Save limit',fd=>{const v=n(fd.get('limit'));if(!(v>0))return 'Enter the credit limit. It is on your statement or in your bank\'s app.';
 const cur=state.items.find(i=>i.id===it.id);if(!cur)return;swap({...cur,limit:v});change();toast('Limit saved for '+cur.name,()=>swap(cur))});$('#ff').classList.add('one')}

// Filling in balances from Gmail. Offered only where a Google client ID is set up (src/gmail.js) and someone is signed in.
const hasMail=()=>mode==='sb'&&!!gmailClient(CFG);
const mailLink=t=>hasMail()?`<p class="note" style="margin:0 0 10px"><button type="button" class="link" data-act="gmail">${t}</button></p>`:'';
function gmailForm(){
 modal('Fill in balances from Gmail',`<div class="set w2" id="gm"><p>Google will ask if this app may read your Gmail. That permission covers all your email, but the app:</p><ul class="gl"><li>opens only emails from the banks it supports, from the last ${DAYS} days, plus credit limit increases from the past year</li><li>reads them here in your browser. The emails are never stored or sent to us</li><li>shows you the amounts it found, and saves only what you confirm</li></ul>
 <p class="note">It checks emails from ${esc(BANK_NAMES.join(', '))}. Many banks leave the amounts out of their emails, so some cards may still need to be entered by hand.</p>
 <button type="button" class="btn pri full" data-act="gmailgo" disabled>Connect Gmail</button><p class="note" id="gmst" role="status"></p>
 <p class="note">You can remove the app's access at any time in <a class="link" href="https://myaccount.google.com/connections" target="_blank" rel="noopener">your Google Account</a>.</p></div>`,'',null);
 $('#ff').classList.add('one');
 const go=$('#ff [data-act=gmailgo]');loadGoogle().then(()=>{go.disabled=false},x=>{if(go.isConnected)$('#gmst').textContent=x.message})}
async function readGmail(go){const box=$('#gm'),uid=sbUser&&sbUser.uid,here=()=>box.isConnected&&$('#ov').classList.contains('on')&&sbUser&&sbUser.uid===uid,say=t=>{if(here())$('#gmst').textContent=t};
 go.disabled=true;say('Waiting for Google…');
 try{const token=await askGmail(gmailClient(CFG));say('Reading your bank emails…');const got=readAll(await fetchMails(token),today());if(here())gmailResults(got)}
 catch(x){if(!x.shown)console.error(x);say(x.shown?x.message:'Something went wrong while reading your emails. Nothing was saved.');go.disabled=false}}
const WHY={have:'This card is already in the app.',done:'Already entered.',paid:"You've marked this payment paid, so your balance may be newer.",older:'Your saved balance may be newer than this email.',choose:'Choose which one this belongs to.'};
const UNREAD={link:'the email has no amounts',attachment:'the amounts are in an attachment',bill:'none of the emails have the bill amounts',unproven:"couldn't confirm the bank sent it"};
function gmailResults({found,cards,unread}){const t=today(),usd=state.currency==='USD',d=s=>esc(fdate(pdate(s)));
 const all=[...found,...cards].map(x=>({x,...suggest(state.items,x,t)})),idle=r=>r.why==='have'&&!r.only,rows=all.filter(r=>!idle(r));
 unread=[...all.filter(idle).map(r=>({...r.x,unread:r.x.unread||'bill'})),...unread];
 const row=({x,targets,to,why,only},k)=>{const c=x.kind==='card',now=targets.length===1&&to!=='new'?targets[0]:null,usds=v=>esc(new Intl.NumberFormat(undefined,{style:'currency',currency:'USD'}).format(v));
  return `<div class="gr"><div class="t"><b>${esc(x.product?cardName(x):x.bank)}${x.last4?' ··'+esc(x.last4):''}</b>${x.bare?'':`<b>${usds(x.balance)}</b>`}</div><span class="sub">${x.bare?`No bill amounts in the emails.${only?'':' After saving, tap Enter bill to add the balance and minimum.'}`:c?`${usds(x.minDue)} minimum${x.due?' · due '+d(x.due):''} · ${x.closed?'statement of '+d(x.closed):'emailed '+d(x.date)}`:`Available balance on ${d(x.date)}`}</span>${now&&hasFigure(now.balance)?`<span class="sub">Saved now: ${m(n(now.balance))}</span>`:''}${why?`<span class="sub">${WHY[why]}</span>`:''}${x.limit&&(to==='new'||!now||!(n(now.limit)>0))?`<span class="sub">Credit limit: ${usds(x.limit)}, emailed ${d(x.limitDate)}</span>`:''}${now&&missing(now,x).network?`<span class="sub">Network: ${esc(x.network)}</span>`:''}${only?`<span class="sub">Saves only the ${Object.keys(missing(now,x)).map(k=>k==='limit'?'credit limit':k).join(' and ')}.</span>`:''}
  <label>Save to<select name="to${k}"><option value="">Don't save</option>${targets.map(i=>`<option value="${esc(i.id)}"${i.id===to?' selected':''}>${esc(i.name)}${tail(i)}</option>`).join('')}${why==='choose'||to==='new'||!targets.some(i=>i.last4===x.last4)?`<option value="new"${to==='new'?' selected':''}>Add as a new ${c?'card':'account'}</option>`:''}</select></label>${c?`<label data-if="to${k}=new">Network<select name="net${k}"><option value="">Not sure</option>${NETWORKS.map(v=>`<option${v===x.network?' selected':''}>${v}</option>`).join('')}</select></label><label data-if="to${k}=new">Credit limit (optional)<input name="limit${k}" value="${esc(x.limit??'')}" type="number" min="0" step="any" inputmode="decimal"></label>`:''}</div>`};
 const none=unread.length?`<div><b>Not read, enter these by hand</b><ul class="gl">${unread.map(x=>`<li>${esc(x.bank)}${x.last4?' ··'+esc(x.last4):''}, ${d(x.date)}: ${UNREAD[x.unread]}</li>`).join('')}</ul></div>`:'';
 modal(rows.length?'Check before saving':'Nothing new to save',`<div class="set">${rows.length?usd?`<p class="note">These are the amounts on the day of each email. Payments and purchases since then aren't included.</p>`:`<p>These amounts are in US dollars, but your app shows ${esc(state.currency)}. Change the currency in Settings to USD to save them.</p>`:`<p>${unread.length?'Nothing in your bank emails can be filled in right now.':`Emails from the supported banks in the last ${DAYS} days of this Gmail account show no cards or balances.`}</p>`}${rows.map(row).join('')}${none}</div>`,rows.length&&usd?'Save':'Done',!rows.length||!usd?()=>{}:fd=>{
  const old=state.items,picked=rows.map(({x,targets,only},k)=>({x,only,to:String(fd.get('to'+k)||''),limit:n(fd.get('limit'+k)),network:String(fd.get('net'+k)||''),targets})).filter(p=>p.to==='new'||p.targets.some(i=>i.id===p.to));
  const used=picked.map(p=>p.to).filter(v=>v!=='new');
  if(!picked.length)return 'Nothing is chosen to save.';
  if(new Set(used).size<used.length)return 'Two emails are set to save to the same place. Change one of them.';
  let count=0;for(const {x,to,limit,network,only} of picked){const it=to==='new'?{...newItem({...x,network},uid()),...(limit>0?{limit}:{})}:state.items.find(i=>i.id===to);if(!it)continue;
   const o=applyMail(it,to==='new'?{...x,limit:undefined,network}:x,t,only);if(to==='new')state.items=[...state.items,o];else swap(o);count++}
  change();toast('Saved '+count+(count===1?' item':' items')+' from Gmail',()=>{state.items=old})});
 $('#ff').classList.add('one')}

const swap=o=>{state.items=state.items.map(i=>i.id===o.id?o:i)};
// Asks what was paid: the minimum due (or a loan's monthly payment), or another amount. The new balance and minimum are worked out from it.
function payForm(it,month){const c=isCredit(it),least=leastAmount(it,month),q=s=>$('#ff').querySelector(s);
 const facts=[it.balance!==''&&it.balance!=null?m(n(it.balance))+' owed':'',least?m(least)+(c?' minimum due':' due this month'):''].filter(Boolean).join(' · ');
 $('#toast').classList.remove('on'); // an Undo pressed now would clash with this payment
 modal('Mark '+it.name+' paid',`${facts?`<p class="note">${facts}</p>`:''}${least?`<fieldset class="yn w2"><legend>How much did you pay?</legend><label><input type="radio" name="pick" value="least">${c?'Minimum due':'Monthly payment'}, ${m(least)}</label><label><input type="radio" name="pick" value="other">Other amount</label></fieldset>`:''}
 <div class="w2" id="pother"${least?' hidden':''}>${field({k:'paid',l:'Amount you paid',t:'money'},{})}</div>`,'Save payment',fd=>{
  const pick=least?fd.get('pick'):'other';
  if(!pick)return 'Choose how much you paid.';
  const paid=pick==='least'?least:n(fd.get('paid'));
  if(!(paid>0))return 'Enter the amount you paid.';
  const o=recordPayment(it,month,paid);swap(o);change();
  toast(o.paidFor===month?'Marked '+it.name+' paid'+(o.balance===''?'':'. '+money(n(o.balance))+' still owed'):'Saved. Still due: '+money(least-paid)+(c?' short of the minimum':' left this month'),()=>swap(it))});
 for(const el of $('#ff').querySelectorAll('[name=pick]'))el.onchange=()=>{q('#pother').hidden=el.value==='least';$('#fnote').textContent=''};
 q('[name=paid]').oninput=()=>{$('#fnote').textContent=''}}

function sampleData(){const t=today(),dd=k=>(t.getDate()+k-1)%28+1,fd=new Date(t);fd.setDate(fd.getDate()+45);
 return [{kind:'card',name:'Everyday cashback',issuer:'Sample Bank',type:'Credit',network:'Visa',last4:'4821',limit:5000,balance:1240,minDue:60,dueDay:dd(4)},
 {kind:'card',name:'Travel rewards',issuer:'Example Card Co.',type:'Credit',network:'Mastercard',last4:'7730',limit:8000,balance:3150,minDue:120,dueDay:dd(17)},
 {kind:'card',name:'Debit card',issuer:'Sample Bank',type:'Debit',network:'Visa',last4:'1094'},
 {kind:'account',name:'Main savings',bank:'Sample Bank',type:'Savings',last4:'5512',balance:8400,rate:3.5},
 {kind:'account',name:'Bills account',bank:'Sample Bank',type:'Checking / current',last4:'2087',balance:2150},
 {kind:'account',name:'1-year deposit',bank:'Sample Bank',type:'Fixed deposit',balance:5000,rate:6.8,matures:ymd(fd)},
 {kind:'account',name:'Car loan',bank:'Example Finance',type:'Loan',balance:6200,rate:9.2,minDue:310,dueDay:dd(10)},
 {kind:'invest',name:'Global index fund',type:'ETFs',platform:'Sample Broker',invested:9000,value:11250,units:42},
 {kind:'invest',name:'Retirement fund',type:'Retirement',platform:'Employer plan',invested:18000,value:21400},
 {kind:'invest',name:'Tech shares',type:'Stocks',platform:'Sample Broker',invested:4000,value:3620,units:15},
 {kind:'invest',name:'Gold savings',type:'Gold',platform:'Sample Broker',invested:1500,value:1760},
 {kind:'invest',name:'Bitcoin',type:'Crypto',platform:'Example Exchange',invested:800,value:950,units:.012}].map(x=>({...x,id:uid(),sample:true}))}

document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.add)edit(d.add);
 else if(d.edit){const it=state.items.find(i=>i.id===d.edit);if(it)edit(it.kind,it.id)}
 else if(d.limit){const it=state.items.find(i=>i.id===d.limit);if(it)limitForm(it)}
 else if(d.bill){const it=state.items.find(i=>i.id===d.bill);if(it)billForm(it)}
 else if(d.del){const ix=state.items.findIndex(i=>i.id===d.del);if(ix<0)return;const [it]=state.items.splice(ix,1);change();toast('Deleted '+it.name,()=>state.items.splice(ix,0,it))}
 else if(d.paid){const it=state.items.find(i=>i.id===d.paid);if(!it)return;if(it.paidFor===d.ym){swap(undoPayment(it,d.ym));change();toast('Marked unpaid',()=>swap(it))}else payForm(it,d.ym)}
 else if(d.act==='gmail')gmailForm();
 else if(d.act==='gmailgo')readGmail(b);
 else if(d.act==='sample'){state.items.push(...sampleData());change()}
 else if(d.act==='unsample'){const old=state.items;state.items=old.filter(i=>!i.sample);change();toast('Sample data removed',()=>{state.items=old})}
 else if(d.act==='copy'){const txt=JSON.stringify(state);const show=()=>modal('Your backup','<p>Select all of this text and copy it somewhere safe.</p><label class="w2">Backup<textarea readonly>'+esc(txt)+'</textarea></label>','Done',()=>{});
  try{navigator.clipboard.writeText(txt).then(()=>toast('Backup copied'),show)}catch(err){show()}}
 else if(d.act==='restore')modal('Restore from backup','<p>Paste a backup you copied earlier. It replaces everything here now.</p><label class="w2">Backup text<textarea name="b"></textarea></label>','Restore',fd=>{let o;try{o=JSON.parse(String(fd.get('b')))}catch(err){return 'That text is not a valid backup.'}if(!o||!Array.isArray(o.items))return 'That text is not a valid backup.';const old=state;state=normalize(o);change();toast('Backup restored',()=>{state=old})});
 else if(d.act==='wipe')modal('Delete all data?','<p>This removes every card, account and investment. You can undo for a few seconds afterwards.</p>','Delete everything',()=>{const old=state.items;state.items=[];change();toast('All data deleted',()=>{state.items=old})},true)});
window.addEventListener('hashchange',()=>{render();openFromEmail()});
// Reminder emails link to #reminders, to turn them off, and to #bill=<card>, to enter its new bill. They open once the person is signed in.
function openFromEmail(){const bill=/^#bill=(.+)$/.exec(location.hash);if(mode!=='sb'||!(bill||location.hash==='#reminders'))return;
 history.replaceState(null,'','#overview');
 if(bill){const it=items('card').find(i=>encodeURIComponent(i.id)===bill[1]);if(it)billForm(it);return}
 openSettings();setTimeout(()=>$('#rem')?.scrollIntoView({block:'center'}),50)}
window.addEventListener('offline',showOffline);
window.addEventListener('online',()=>{showOffline();if(mode==='loading'&&sbUser)openVault()});

function fallback(msg){try{const s=localStorage.getItem(LK);state=normalize(s?JSON.parse(s):null);mode='local'}catch(e){mode='mem';msg='Your browser blocks saving here, so changes will be lost when you close the page.'}banner=msg;st(mode==='local'?'Saved in this browser':'Not saved');render()}
render();
const CFG=window.MONEY_CONFIG||{};let auth=null,fs=null,sbUser=null;
const vaultRef=()=>fs.collection('vaults').doc(sbUser.uid);
async function sbLoad(){const snap=await vaultRef().get();state=normalize(snap.exists?snap.data():null);savedVer=ver;mode='sb';banner='';st('Saved');render();openFromEmail();loadReminders()}
async function sbSave(body){await vaultRef().set({...body,updatedAt:new Date().toISOString()})}
function openVault(){loadMsg='';sbLoad().catch(x=>{console.error(x);loadMsg="Couldn't load your data: "+(x.message||'unknown error');render()})}

// Payment reminders. This part only saves where to send them; the daily job in reminders/ does the sending.
// They are kept in reminders/{uid}, apart from the money data, so saving a card never overwrites them.
const PUSH='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const RK='my-money-reminders'; // remembers who turned notifications on here, so they can be renewed
let rem=null,remErr='',pushKey='',device='',remBusy=false;
const remRef=()=>fs.collection('reminders').doc(sbUser.uid);
const pushOn=()=>!!(device&&rem&&rem.devices&&rem.devices[device]);
const remembered=v=>{try{if(v===undefined)return localStorage.getItem(RK);if(v)localStorage.setItem(RK,v);else localStorage.removeItem(RK)}catch(x){return null}};
const subscription=async()=>{const r=PUSH&&await navigator.serviceWorker.getRegistration();return r?r.pushManager.getSubscription():null};
const deviceId=async sub=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(sub.endpoint)))].slice(0,12).map(b=>b.toString(16).padStart(2,'0')).join('');
const b64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function saveDevice(){const reg=await navigator.serviceWorker.getRegistration();if(!reg)throw new Error('Reload the app once, then try again.');
 let sub=await reg.pushManager.getSubscription();
 if(sub&&b64(sub.options.applicationServerKey)!==pushKey){await sub.unsubscribe();sub=null}
 if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(pushKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))});
 const id=await deviceId(sub),{endpoint,keys}=sub.toJSON();
 if(!(rem.devices&&rem.devices[id])){const d={endpoint,keys};await remRef().set({email:sbUser.email,devices:{[id]:d}},{merge:true});rem.devices={...rem.devices,[id]:d}}
 device=id;remembered(sbUser.uid)}
async function loadReminders(){const uid=sbUser.uid,tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';
 try{const snap=await remRef().get(),d=snap.exists?snap.data():{emailOn:true};
  if(!snap.exists||d.email!==sbUser.email||d.tz!==tz){d.email=sbUser.email;d.tz=tz;await remRef().set({email:d.email,tz,emailOn:d.emailOn!==false},{merge:true})}
  const key=await fs.doc('config/push').get();
  if(!sbUser||sbUser.uid!==uid)return;
  rem=d;remErr='';pushKey=key.exists?key.data().publicKey:'';
  const sub=await subscription();device=sub?await deviceId(sub):'';
  if(PUSH&&pushKey&&remembered()===uid&&Notification.permission==='granted')await saveDevice()}
 catch(x){console.error(x);if(!rem)remErr=x&&x.code==='permission-denied'?'Reminders need the new database rules. Deploy firestore.rules, then reload.':"Couldn't load your reminder settings. Reload to try again."}
 showReminders()}
function vReminders(){
 const row=(t,s,b)=>`<div class="item"><div class="grow"><b>${t}</b><span class="sub">${s}</span></div>${b}</div>`,
  sw=(act,on)=>`<button type="button" class="pill" data-act="${act}"${remBusy?' disabled':''}>${on?'Turn off':'Turn on'}</button>`;
 let out='<b>Payment reminders</b><p class="note" style="margin:2px 0 4px">Every morning from 5 days before a card or loan payment is due, through the due date. Mark it paid to stop them sooner. You also get an email when a card\'s new bill comes out, on its billing date and the next two days, until you enter the bill.</p>';
 if(!rem)return out+`<p class="note" style="margin:0">${esc(remErr||'Loading…')}</p>`;
 out+=row('Email',rem.emailOn===false?'Off':(pushKey?'On, to ':'Starts once the reminder job is set up, to ')+esc(sbUser.email),sw('remmail',rem.emailOn!==false));
 if(!PUSH)out+=INSTALL?'<p class="note">For notifications on this iPhone, add the app to your Home Screen first: in Safari, tap Share, then Add to Home Screen.</p>':row('Notifications here','This browser does not support them','');
 else if(!pushKey)out+=row('Notifications on this device','Not ready yet: the reminder job has not run','');
 else if(Notification.permission==='denied'&&!pushOn())out+=row('Notifications on this device','Blocked. Allow My money in your device\'s notification settings.','');
 else out+=row('Notifications on this device',pushOn()?'On, even when you are signed out':'Off',sw('rempush',pushOn()));
 return out+(remErr?`<p class="err" role="alert">${esc(remErr)}</p>`:'')}
const remindPrompt=D=>rem&&PUSH&&pushKey&&!pushOn()&&Notification.permission==='default'&&D.some(x=>!x.info)?'<p class="note">Want a nudge before these are due? <button class="link" data-act="rempush">Turn on notifications</button></p>':'';
function showReminders(){const el=$('#rem');if(el)el.innerHTML=vReminders();if(mode==='sb')render()}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-act=remmail],[data-act=rempush]');if(!b||!rem||remBusy)return;
 // iPhone only shows its permission question if it is asked for straight from the tap, so this comes before anything else.
 const ask=b.dataset.act==='rempush'&&!pushOn()?Notification.requestPermission():null;
 remBusy=true;remErr='';
 try{if(b.dataset.act==='remmail'){const on=rem.emailOn===false;await remRef().set({email:sbUser.email,emailOn:on},{merge:true});rem.emailOn=on;toast(on?'Email reminders on':'Email reminders off')}
  else if(ask){if(await ask==='granted'){await saveDevice();toast('Notifications on for this device')}else toast('Notifications were not allowed')}
  else{const id=device,sub=await subscription();remembered('');await remRef().update({['devices.'+id]:firebase.firestore.FieldValue.delete()});delete rem.devices[id];device='';if(sub)await sub.unsubscribe();toast('Notifications off for this device')}}
 catch(x){console.error(x);remErr="That didn't work: "+(x&&x.message||'unknown error');toast(remErr)}
 remBusy=false;showReminders()});
const isVerified=u=>u.emailVerified||u.providerData.some(p=>p&&p.providerId!=='password');
let sentAt=0;
const DISPOSABLE=['mailinator.com','guerrillamail.com','10minutemail.com','tempmail.com','temp-mail.org','yopmail.com','trashmail.com','sharklasers.com','getnada.com','dispostable.com','maildrop.cc','throwawaymail.com','fakeinbox.com','mintemail.com','mohmal.com','emailondeck.com','tempail.com','discard.email'];
const TYPO={'gmial.com':'gmail.com','gmai.com':'gmail.com','gmail.co':'gmail.com','gmail.con':'gmail.com','gamil.com':'gmail.com','gnail.com':'gmail.com','yahoo.con':'yahoo.com','yaho.com':'yahoo.com','hotmial.com':'hotmail.com','hotmail.con':'hotmail.com','outlook.con':'outlook.com','outlok.com':'outlook.com','iclod.com':'icloud.com'};
const RESERVED=/(^|\.)(example\.(com|org|net)|test|invalid|localhost|local)$/;
function emailProblem(e){const m=/^[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})$/.exec(e);
 if(!m||e.includes('..')||/^\.|\.@/.test(e)||e.length>254)return "That doesn't look like a real email address. Check it and try again.";
 const d=m[1].toLowerCase();if(d.split('.').some(x=>x.startsWith('-')||x.endsWith('-')))return "That email's domain doesn't look right.";
 if(TYPO[d])return 'Did you mean '+e.split('@')[0]+'@'+TYPO[d]+'?';
 if(RESERVED.test(d))return 'Use your real email address. Test addresses are not accepted.';
 if(DISPOSABLE.includes(d))return 'Disposable email addresses are not accepted. Use your own email.';
 return ''}
function authShell(h,p,inner){return `<div class="auth"><section class="art"><div class="brand"><span class="logo">M</span>My money</div><div class="stack" aria-hidden="true"><div class="cc" style="background:linear-gradient(135deg,#1e293b,#475569);left:80px;top:0;transform:rotate(-8deg)"><div class="top"><span>Travel rewards</span><span>MASTERCARD</span></div><div class="chp"></div><div class="num">•••• 7730</div><div class="bt"><span>Credit</span></div></div><div class="cc" style="background:linear-gradient(135deg,#0ea5e9,#6366f1);left:0;top:50px;transform:rotate(4deg)"><div class="top"><span>Everyday cashback</span><span>VISA</span></div><div class="chp"></div><div class="num">•••• 4821</div><div class="bt"><span>Credit</span></div></div></div><div><h1>${h}</h1><p>${p}</p></div></section><div class="authsheet">${inner}</div></div>`}
function vVerify(){const em=sbUser&&sbUser.email||'your email';return authShell('One quick check.','Confirming your email keeps your money data tied to you.',`<h2>Confirm your email</h2><p style="margin:0">We sent a link to <b>${esc(em)}</b>. Open it to prove the address is yours, then come back here.</p><p class="note" style="margin:0">Can't find it? Check your spam or promotions folder.</p><p id="aerr" class="err" role="alert"></p><button class="btn pri full" data-act="verified">I've confirmed it</button><button class="btn full" data-act="resend">Send the link again</button><button class="btn ghost" data-act="signout">Use a different email</button>`)}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-act=verified],[data-act=resend],[data-act=signout]');if(!b||!auth)return;const a=b.dataset.act,out=$('#aerr'),u=auth.currentUser;
 if(a==='signout'){closeM();return auth.signOut()}if(!u)return;
 if(a==='resend'){if(Date.now()-sentAt<60000){out.textContent='A link was sent less than a minute ago. Please wait a moment.';return}try{await u.sendEmailVerification();sentAt=Date.now();out.style.color='var(--pos)';out.textContent='Sent. Check your inbox.'}catch(x){out.style.color='';out.textContent=AUTHMSG[x&&x.code]||(x&&x.message)||'Could not send the email.'}return}
 out.style.color='';out.textContent='Checking…';
 try{await u.reload();const v=auth.currentUser;if(!isVerified(v)){out.textContent="Not confirmed yet. Click the link in the email first.";return}await v.getIdToken(true);sbUser=v;mode='loading';render();await sbLoad()}catch(x){out.textContent=(x&&x.message)||'Could not check right now.'}});
const AUTHMSG={'auth/network-request-failed':"Couldn't reach the internet. Check your connection and try again.",'auth/invalid-credential':'Wrong email or password.','auth/wrong-password':'Wrong email or password.','auth/user-not-found':'No account with that email. Use Create account.','auth/email-already-in-use':'That email already has an account. Use Sign in.','auth/invalid-email':'That email address looks wrong.','auth/weak-password':'Choose a longer password.','auth/too-many-requests':'Too many tries. Wait a few minutes and try again.','auth/configuration-not-found':'Sign-in is not set up in Firebase yet (Authentication > Get started).','auth/account-exists-with-different-credential':'That email already signs in another way. Sign in with email and password instead.','auth/unauthorized-domain':'This web address is not allowed for Google sign-in yet (Authentication > Settings > Authorized domains).','auth/operation-not-allowed':'Email sign-in is not turned on in Firebase yet (Authentication > Sign-in method).'};
const EYE='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/></svg>';
const GLOGO='<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
const pwField=(id,label,ac)=>`<label>${label}<span class="pw"><input name="${id}" id="${id}" type="password" autocomplete="${ac}" minlength="8" required><button type="button" class="eye" data-for="${id}" aria-label="Show password" aria-pressed="false" aria-controls="${id}">${EYE}</button></span></label>`;
const gBtn=t=>`<button type="button" class="gbtn" data-act="google">${GLOGO}<span>${t}</span></button><div class="or"><span>or</span></div>`;
function vAuth(){
 if(location.hash==='#signup')return authShell('Start tracking in a minute.','Add your cards, accounts and investments and see your net worth and every due date in one place.',`<h2>Sign up</h2>${gBtn('Sign up with Google')}<form id="auth" data-mode="up" class="f one" novalidate><label>Email address<input name="email" type="email" autocomplete="email" placeholder="Enter your email address" required></label>${pwField('pw','Password (8 or more characters)','new-password')}${pwField('pw2','Confirm password','new-password')}<p id="aerr" class="err" role="alert"></p><button class="btn pri full" type="submit">Create account</button></form><p class="note" style="text-align:center">Already have an account? <a class="link" href="#overview">Sign in</a></p>`);
 return authShell('All your money, one calm place.','Cards, accounts and investments together, with every due date in view.',`<h2>Welcome back</h2>${gBtn('Continue with Google')}<form id="auth" data-mode="in" class="f one" novalidate><label>Email address<input name="email" type="email" autocomplete="email" placeholder="Enter your email address" required></label>${pwField('pw','Password','current-password')}<p id="aerr" class="err" role="alert"></p><button class="btn pri full" type="submit">Sign in</button><button class="btn ghost" type="button" data-act="reset">Forgot password?</button></form><p class="note" style="text-align:center">New here? <a class="link" href="#signup">Create an account</a></p>${INSTALL}`)}
document.addEventListener('submit',async e=>{if(e.target.id!=='auth')return;e.preventDefault();const up=e.target.dataset.mode==='up',fd=new FormData(e.target),email=String(fd.get('email')||'').trim(),password=String(fd.get('pw')||''),out=$('#aerr');
 if(!email||password.length<8){out.textContent='Enter your email and a password of at least 8 characters.';return}
 if(up){const bad=emailProblem(email);if(bad){out.textContent=bad;return}}
 if(up&&password!==String(fd.get('pw2')||'')){out.textContent="The two passwords don't match.";return}
 out.textContent='Working…';
 try{if(up){const c=await auth.createUserWithEmailAndPassword(email,password);try{await c.user.sendEmailVerification();sentAt=Date.now()}catch(x){console.error(x)}}else await auth.signInWithEmailAndPassword(email,password)}catch(x){out.textContent=AUTHMSG[x&&x.code]||(x&&x.message)||'Sign-in failed.'}});
document.addEventListener('click',async e=>{if(!e.target.closest('[data-act=google]'))return;const out=$('#aerr'),prov=new firebase.auth.GoogleAuthProvider();prov.setCustomParameters({prompt:'select_account'});
 try{await auth.signInWithPopup(prov)}catch(x){const c=x&&x.code;if(c==='auth/popup-blocked'||c==='auth/operation-not-supported-in-this-environment'){try{await auth.signInWithRedirect(prov)}catch(y){out.textContent=AUTHMSG[y&&y.code]||y.message}}else if(c!=='auth/popup-closed-by-user'&&c!=='auth/cancelled-popup-request')out.textContent=AUTHMSG[c]||(x&&x.message)||'Google sign-in failed.'}});
document.addEventListener('click',async e=>{if(!e.target.closest('[data-act=reset]'))return;const em=String(($('#auth [name=email]')||{}).value||'').trim(),out=$('#aerr');if(!em){out.textContent='Type your email above first.';return}
 try{await auth.sendPasswordResetEmail(em);out.textContent='If that email has an account, a reset link is on its way.'}catch(x){out.textContent=AUTHMSG[x&&x.code]||'Could not send the reset email.'}});
document.addEventListener('click',e=>{const b=e.target.closest('.eye');if(!b)return;const i=document.getElementById(b.dataset.for),show=i.type==='password';i.type=show?'text':'password';b.setAttribute('aria-pressed',String(show));b.setAttribute('aria-label',show?'Hide password':'Show password');i.focus()});
if(CFG.apiKey&&CFG.projectId&&window.firebase){
 firebase.initializeApp(CFG);auth=firebase.auth();fs=firebase.firestore();
 // The login lasts for this tab only: a refresh keeps it, but opening the site again asks for sign-in.
 const tabLogin=(()=>{try{return !!sessionStorage.getItem('firebase:authUser:'+CFG.apiKey+':'+auth.app.name)}catch(x){return false}})();
 const startAuth=async()=>{
  try{await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION)}catch(x){console.error(x);await auth.setPersistence(firebase.auth.Auth.Persistence.NONE)}
  let back=null;try{back=(await auth.getRedirectResult()).user}catch(x){console.error(x)}
  // Drop a login that an earlier version remembered in this browser. Someone coming back from Google's redirect has only just signed in.
  if(auth.currentUser&&!tabLogin&&!back)await auth.signOut()};
 startAuth().then(()=>auth.onAuthStateChanged(u=>{
  if(u){if(location.hash==='#signup')location.hash='overview';if(!isVerified(u)){sbUser=u;mode='verify';st('Email not verified');render();return}if(!sbUser||sbUser.uid!==u.uid||mode==='verify'){sbUser=u;mode='loading';render();openVault()}}
  else{sbUser=null;rem=null;state=normalize(null);mode='auth';st('Signed out');render()}})).catch(x=>{console.error(x);loadMsg="Couldn't open the sign-in page. Reload to try again.";render()});
}else fallback(CFG.apiKey?"Couldn't load the database library, so data is saved in this browser for now.":'No database is set up yet (see config.js), so data is saved in this browser only.');
}
