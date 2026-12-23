// Reads card bills and account balances out of bank emails, and works out what saving them would change.
// Nothing here touches the network or the screen, so it can be tested. src/gmail.js fetches the emails.
import {n,ym,ymd,pdate,isCredit} from "./dues.js";
import {billMissing,enterBill,hasFigure,lastBill} from "./bills.js";

// Only emails from these addresses are read. The formats of Chase, Discover and Zolve are known to include the figures;
// for the others the general wording below is tried, and a statement that can't be read is listed as such.
const BANKS=[['Chase','chase.com'],['Discover','discover.com'],['Zolve','zolve.com'],['Citi','citi.com','citibank.com'],['Apple Card','applecard.apple'],
 ['Capital One','capitalone.com'],['American Express','americanexpress.com'],['Bank of America','bankofamerica.com'],['Wells Fargo','wellsfargo.com'],
 ['U.S. Bank','usbank.com'],['Synchrony','synchronybank.com'],['Barclays','barclaysus.com'],['Chime','chime.com'],['PayPal','paypal.com'],['SBI','sbi.bank.in']];
export const BANK_NAMES=BANKS.map(b=>b[0]);
export const DAYS=45; // long enough to always include the latest monthly statement
export const QUERY=`newer_than:${DAYS}d {${BANKS.flatMap(b=>b.slice(1)).map(d=>'from:'+d).join(' ')}} {subject:statement subject:(available balance)} -category:promotions`;

const bankOf=domain=>{const b=BANKS.find(b=>b.slice(1).some(d=>domain===d||domain.endsWith('.'+d)));return b?b[0]:''};
const header=(mail,name)=>(mail.payload.headers||[]).find(h=>h.name.toLowerCase()===name)?.value||'';
// The bank an email really came from, or '' if that isn't certain. Anyone can write a bank's name in From, so this also needs
// Gmail's own check. Gmail puts its result first; any later header of that name could have been written by the sender.
export function sender(mail){
 const from=/@([a-z0-9.-]+)>?\s*$/i.exec(header(mail,'from')),bank=from?bankOf(from[1].toLowerCase()):'',auth=header(mail,'authentication-results');
 const ok=/^\s*mx\.google\.com;/i.test(auth)&&/\bdmarc=pass\b[^;]*\bheader\.from=([a-z0-9.-]+)/i.exec(auth);
 return bank&&ok&&bankOf(ok[1].toLowerCase())===bank?bank:''}

const decode=data=>new TextDecoder().decode(Uint8Array.from(atob(data.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)));
const ENT={nbsp:' ',amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",hellip:'…',dollar:'$'};
// The words of an email on one line. The result is only searched, never put on the page.
export const plain=html=>html.slice(0,4e5).replace(/<!--[\s\S]*?-->|<(style|script|title)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ')
 .replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|([a-z]+));/gi,(all,d,h,name)=>{const c=d?+d:h?parseInt(h,16):0;return c&&c<0x110000?String.fromCodePoint(c):ENT[(name||'').toLowerCase()]??' '})
 .replace(/[\u00ad\u034f\u200b-\u200f\u2060\ufeff]/g,'').replace(/\s+/g,' ').trim();
function texts(part,out=[]){if(/^text\/(html|plain)$/.test(part.mimeType)&&!part.filename&&part.body?.data){const t=decode(part.body.data);out.push(plain(part.mimeType==='text/html'?t:t.replace(/</g,' ')))}
 for(const p of part.parts||[])texts(p,out);return out}
const attached=part=>!!part.filename||(part.parts||[]).some(attached);

const SEP=String.raw`[\s:*|]*(?:(?:of|is)\s+)?`,AMOUNT=String.raw`(-?\s?\$\s?-?\d[\d,]*(?:\.\d\d)?)(?![\d,]*\d)`;
const DATE=String.raw`(\d{1,2}/\d{1,2}/\d{4}|[a-z]{3,9}\.? \d{1,2}, \d{4})`;
const money=s=>(s.includes('-')?-1:1)*parseFloat(s.replace(/[^\d.]/g,''));
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function day(s){const a=/^(\d+)\/(\d+)\/(\d+)$/.exec(s),b=/^([a-z]{3})[a-z]*\.? (\d+), (\d+)$/i.exec(s),mo=a?a[1]-1:b?MONTHS.indexOf(b[1].toLowerCase()):-1;
 const [d,y]=a?[+a[2],+a[3]]:b?[+b[2],+b[3]]:[0,0],out=new Date(y,mo,d);return mo>=0&&out.getMonth()===mo&&out.getDate()===d?ymd(out):''}
// Every place a figure is given has to agree. If two differ there is no telling which one is right, so neither is used.
function one(text,label,value,read){const all=[...text.matchAll(new RegExp(String.raw`\b(?:${label})${SEP}${value}`,'gi'))].map(x=>read(x[1]));return new Set(all).size===1?all[0]:null}

// What one email says, or null if it isn't about a statement or balance. `date` is when it arrived.
export function readMail(mail){
 const bank=sender(mail),subject=plain(header(mail,'subject')),sent=new Date(+mail.internalDate),base={id:mail.id,bank,date:ymd(sent)};
 const about=/statement/i.test(subject)?'statement':/available balance/i.test(subject)?'balance':'';
 if(!about)return null;
 if(!bank)return{...base,unread:'unproven',bank:bankOf((/@([a-z0-9.-]+)>?\s*$/i.exec(header(mail,'from'))||['',''])[1].toLowerCase())||'Unknown sender'};
 let got=null,last4='';
 for(const t of texts(mail.payload)){
  const digits=new Set([...(subject+' '+t).matchAll(/(?:ending\s+(?:in|with)|last\s+(?:4|four)(?:\s+digits)?)[\s:#(.…*•x]*(\d{4})(?!\d)|\((?:\.{3}|…)\s?(\d{4})\)/gi)].map(x=>x[1]||x[2]));
  const four=digits.size===1?[...digits][0]:'';last4=last4||four;
  if(about==='balance'){const v=one(t,'available balance',AMOUNT,money);if(four&&v!=null){got={kind:'account',last4:four,balance:v};break}continue}
  const balance=one(t,'(?:new )?statement balance|new balance|total (?:amount )?due',AMOUNT,money),min=one(t,'minimum (?:payment|amount|due|payment due|amount due)',AMOUNT,money);
  if(!four||balance==null||(min==null&&balance>0))continue;
  const minDue=Math.max(0,min??0),b=Math.max(0,balance); // a bill in credit has nothing owed
  if(minDue>b)continue;
  got={kind:'card',last4:four,balance:b,minDue,due:one(t,'due date|due on|due by',DATE,day)||'',
   closed:one(t,String.raw`statement (?:closing )?date|statement ending on|transactions from ${DATE.replace('(','(?:')} to`,DATE,day)||''};
  // Dates that make no sense for this email are left out.
  const away=s=>Math.abs(pdate(s)-sent)/864e5;if(got.due&&away(got.due)>45)got.due='';if(got.closed&&away(got.closed)>15)got.closed='';
  break}
 return got?{...base,...got}:about==='balance'?null:{...base,last4,unread:attached(mail.payload)?'attachment':'link'}}

// The newest email for each card and account, and the newest one for each statement that couldn't be read.
export function readAll(mails){const found=new Map(),unread=new Map();
 for(const x of [...mails].sort((a,b)=>b.internalDate-a.internalDate).map(readMail)){if(!x)continue;
  const key=x.bank+x.last4+(x.kind||''),into=x.unread?unread:found;if(!into.has(key))into.set(key,x)}
 // An older bill isn't offered when a newer statement for the same card couldn't be read.
 for(const [k,x] of found)if(x.kind==='card'&&[...unread.values()].some(u=>u.unread!=='unproven'&&u.bank===x.bank&&u.last4===x.last4&&u.date>x.date))found.delete(k);
 return{found:[...found.values()],unread:[...unread.values()]}}

// The day the bill counts from. An email can come a few days before or after the billing date saved on the card.
const billDate=(x,t)=>{const d=pdate(x.closed&&x.closed>x.date?x.closed:x.date);d.setDate(d.getDate()+3);return d>t?t:d};
const sameKind=(i,x)=>x.kind==='card'?isCredit(i):i.kind==='account'&&i.type!=='Loan'&&i.type!=='Fixed deposit';
const ofBank=(i,x)=>[i.issuer,i.bank,i.name].some(v=>String(v||'').toLowerCase().includes(x.bank.toLowerCase()));

// Where an email's figures could go: `targets` are the possible items, `to` is the suggested one ('new', '' for none, or an id),
// and `why` says why nothing is suggested. t is the start of today.
export function suggest(items,x,t){
 const all=items.filter(i=>!i.sample&&sameKind(i,x)),same=all.filter(i=>i.last4===x.last4),blank=all.filter(i=>!i.last4);
 const mine=same.length>1?same.filter(i=>ofBank(i,x)):same,hit=mine.length===1?mine[0]:null;
 if(!hit){const near=blank.filter(i=>ofBank(i,x));return{targets:same.length?same:blank,to:same.length||near.length>1?'':near.length?near[0].id:'new',why:same.length||near.length>1?'choose':''}}
 const out=why=>({targets:[hit],to:why?'':hit.id,why});
 if(x.kind==='account')return out(hit.mailFor>=x.date?'done':hasFigure(hit.balance)&&!hit.mailFor&&(t-pdate(x.date))/864e5>3?'older':'');
 const on=billDate(x,t);
 // With a billing date the card knows which bill was entered. Without one, only what came from an email before is known.
 const entered=lastBill(hit,on)?!billMissing(hit,on)&&hasFigure(hit.balance):hit.mailFor>=x.date;
 return out(entered?'done':x.due&&hit.paidFor===ym(pdate(x.due))?'paid':'')}

// Details the email gives that the card doesn't have yet. The bank's payment day replaces the one on the card.
const fill=(i,x)=>({last4:i.last4||x.last4,...(x.kind==='card'?{billDay:hasFigure(i.billDay)?i.billDay:x.closed?pdate(x.closed).getDate():'',dueDay:x.due?pdate(x.due).getDate():i.dueDay??''}:{})});
// The item with the email's figures saved. A card goes through enterBill, like the bill form, so reminders treat it as entered.
export function applyMail(item,x,t){
 const o={...item,...fill(item,x),mailFor:x.date};
 return x.kind==='card'?enterBill(o,x.balance,x.minDue,billDate(x,t)):{...o,balance:x.balance}}
export const newItem=(x,id)=>x.kind==='card'?{id,kind:'card',name:x.bank+(/card/i.test(x.bank)?'':' card'),issuer:x.bank,type:'Credit',network:x.bank==='Discover'?'Discover':x.bank==='American Express'?'Amex':'Other',last4:x.last4}
 :{id,kind:'account',name:x.bank+' account',bank:x.bank,type:'Checking / current',last4:x.last4};
