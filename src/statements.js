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
const FROM=`{${BANKS.flatMap(b=>b.slice(1)).map(d=>'from:'+d).join(' ')}} -category:promotions `;
// Two searches, so a busy month of alerts can't push the statements out: first the emails that carry amounts and limits, then all the rest.
export const QUERIES=[FROM+`{(newer_than:${DAYS}d {subject:statement subject:(available balance) subject:autopay subject:payment}) (newer_than:365d subject:(credit limit increased))}`,
 FROM+`newer_than:${DAYS}d`];
// Service emails that only go to someone who has the card.
const LIMIT=/credit limit has been increased|we.?ve increased your credit limit/i;
const OWNED=/^your auto ?pay reminder$|^auto ?pay suspension$|^your credit card payment is scheduled$|^your .{0,60}\bpayment is due on |^your scheduled payment$|^we.?ve received your payment$|^your payment has been received$/i;
// Marketing addresses. They do name real cards at times, but also cards the person doesn't have.
const OFFERS=/@(?:member|email)\.americanexpress\.com>?\s*$/i;
// Words that make an email an offer, a closed card or a refused application. Those never add a card.
const NOT_OWNED=/\boffers?\b|\bearn\b|\binvit|pre-?(?:approved|qualified|selected)|\bapply\b|apply now|guaranteed|limited time|\bbonus\b|\bclosed\b|closure|cancell?ed|declined|denied|unable to approve|didn.?t approve/i;
const PROMO=/\bpromotional e-?mail|this (?:e-?mail )?is an advertisement/i;
// Around the digits: words for a credit card, and words for some other account or number.
const CREDIT=/credit card|mastercard|\bvisa\b|card ?member/i;
const OTHER=/\bdebit\b|\bchecking\b|\bchk\b|\bsavings?\b|\bdeposits?\b|\bzelle\b|\batm\b|bank account|\bloan\b|\bmortgage\b|\bmember id\b|\bphone\b|\bmobile number\b|\bcode\b|\bgift card\b|\bexternal account\b/i;
const CARD_ONLY=['American Express','Apple Card','Discover'];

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
const CLOSED=String.raw`statement (?:closing )?date|statement ending on|transactions from ${DATE.replace('(','(?:')} to`;
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function day(s){const a=/^(\d+)\/(\d+)\/(\d+)$/.exec(s),b=/^([a-z]{3})[a-z]*\.? (\d+), (\d+)$/i.exec(s),mo=a?a[1]-1:b?MONTHS.indexOf(b[1].toLowerCase()):-1;
 const [d,y]=a?[+a[2],+a[3]]:b?[+b[2],+b[3]]:[0,0],out=new Date(y,mo,d);return mo>=0&&out.getMonth()===mo&&out.getDate()===d?ymd(out):''}
// Every place a figure is given has to agree. If two differ there is no telling which one is right, so neither is used.
function one(text,label,value,read){const all=[...text.matchAll(new RegExp(String.raw`\b(?:${label})${SEP}${value}`,'gi'))].map(x=>read(x[1]));return new Set(all).size===1?all[0]:null}

// The last 4 digits an email names, or '' if it names none or more than one account. Amex writes 5 or 6 digits, so the last 4 of those count.
const ENDING=/(?:(?:account|card)\s+ending|ending\s+(?:in|with)|last\s+(?:4|four)(?:\s+digits)?)[\s:#(.…*•x]*(\d{4,6})(?!\d)|\((?:\.{3}|…)\s?(\d{4})\)/gi;
function digits(t){const all=new Set([...t.matchAll(ENDING)].map(x=>(x[1]||x[2]).slice(-4)));return all.size===1?[...all][0]:''}
// Whether an email that isn't on the list of known subjects still shows a credit card the person has. A bank writes about all kinds
// of accounts, so the words right around the digits have to say credit card, and none of them may point to something else.
// PayPal is left out because its receipts name cards of other banks.
function shows(bank,subject,t){if(bank==='PayPal'||NOT_OWNED.test(subject)||PROMO.test(t))return false;
 const near=[subject,...[...t.matchAll(ENDING)].map(x=>t.slice(Math.max(0,x.index-120),x.index+x[0].length+120))].join(' ');
 return!OTHER.test(near)&&(CARD_ONLY.includes(bank)||CREDIT.test(near))}
// A card that an email shows the person has, without a bill. A payment amount in it is not the minimum due, so it isn't used.
function readCard(mail,base,subject){const known=LIMIT.test(subject)||OWNED.test(subject);
 for(const t of texts(mail.payload)){const all=subject+' '+t,last4=digits(all);
  if(!last4&&!(base.bank==='Apple Card'&&known)||!(known?isCard(base.bank,all):shows(base.bank,subject,t)))continue; // Apple never names digits
  const limit=LIMIT.test(subject)?one(all,String.raw`new credit limit|credit limit(?: has increased)?(?: from \$[\d,]+(?:\.\d\d)?)? to`,AMOUNT,money):null;
  return{...base,kind:'card',bare:true,last4,...cardType(mail,base.bank),...(limit>0?{limit}:{})}}
 return null}
const isCard=(bank,t)=>CARD_ONLY.includes(bank)||/credit card|mastercard|\bvisa\b|card ending|cardmember/i.test(t)&&!/deposit statement/i.test(t);

// Card names, so that other words next to the digits are never taken for one. A card that isn't here is named after its bank.
const PRODUCTS={
 Chase:['Freedom Unlimited','Freedom Flex','Freedom Rise','Freedom Student','Freedom','Slate Edge','Slate','Sapphire Preferred','Sapphire Reserve','Ink Business Cash','Ink Business Unlimited','Ink Business Preferred','Prime Visa','Amazon Visa'],
 Discover:['Discover it Miles','Discover it Chrome','Discover it Secured','Discover it Student','Discover it'],
 Citi:['Double Cash','Custom Cash','Strata Premier','Strata Elite','Strata','Simplicity','Diamond Preferred','Rewards+','Costco Anywhere'],
 'Capital One':['Venture X','VentureOne','Venture','Quicksilver','QuicksilverOne','SavorOne','Savor','Platinum'],
 'American Express':['Blue Cash Everyday','Blue Cash Preferred','Blue Business Cash','Blue Business Plus','Cash Magnet','Gold','Platinum','Green','Delta SkyMiles Gold','Delta SkyMiles Blue','Delta SkyMiles Platinum','Delta SkyMiles Reserve','Hilton Honors','Marriott Bonvoy Brilliant','Marriott Bonvoy Bevy'],
 'Bank of America':['Customized Cash Rewards','Unlimited Cash Rewards','Travel Rewards','Premium Rewards','BankAmericard'],
 'Wells Fargo':['Active Cash','Autograph Journey','Autograph','Reflect','Attune'],
 'U.S. Bank':['Altitude Go','Altitude Connect','Altitude Reserve','Cash+','Shopper Cash Rewards'],
 Chime:['Credit Builder']};
const NETWORK={visa:'Visa',mastercard:'Mastercard',rupay:'RuPay'};
const ownNetwork=bank=>({'Apple Card':'Mastercard',Discover:'Discover','American Express':'Amex'})[bank]||''; // these banks' own cards have only one
const agree=list=>{const all=[...new Set(list)].sort((a,b)=>b.length-a.length);return all.every(v=>all[0]?.startsWith(v))?all[0]||'':''}; // "Freedom" and "Freedom Unlimited" agree
// The name and network an email gives its card, each '' if it gives none or two different ones. Ads and footers name other cards, so only
// three places count: right before the last digits, right after "your", and a sender name that ends in "card".
function cardType(mail,bank){
 const clean=v=>v.replace(/[®™℠]/g,' ').replace(/\s+/g,' ').trim(),esc=v=>v.replace(/[.+]/g,'\\$&'),names=(PRODUCTS[bank]||[]).slice().sort((a,b)=>b.length-a.length);
 const card=String.raw`(?:${esc(bank)} )?(${names.map(esc).join('|')||'(?!)'})?(?![a-z])((?: ?(?:[Cc]redit|[Cc]ard|CREDIT|CARD|Visa|VISA|Mastercard|MasterCard|MASTERCARD|RuPay|Signature|World|Elite|Infinite|[Aa]ccount)(?![a-z]))*)`;
 const product=[],network=[],add=x=>{if(x?.[1])product.push(x[1]);const w=/visa|mastercard|rupay/i.exec((x?.[1]||'')+(x?.[2]||''));if(w)network.push(NETWORK[w[0].toLowerCase()])};
 const from=clean(header(mail,'from').replace(/\s*<[^>]*>\s*$/,'').replace(/"/g,'')),whole=new RegExp('^'+card+'$');
 if(/card$/i.test(from))add(whole.exec(from));
 for(const raw of [plain(header(mail,'subject')),...texts(mail.payload)]){const t=clean(raw);
  for(const x of t.matchAll(ENDING)){const before=t.slice(Math.max(0,x.index-80),x.index).trimEnd();
   // The longest piece of the words before the digits that is nothing but a card's name.
   for(let i=0;i<before.length;i++)if(!i||before[i-1]===' '){const hit=whole.exec(before.slice(i));if(hit){add(hit);break}}}
  for(const x of t.matchAll(new RegExp(String.raw`\b[Yy]our (?:new )?`+card,'g')))add(x)}
 return{product:agree(product),network:ownNetwork(bank)||(new Set(network).size===1?network[0]:'')}}

// What one email says, or null if it shows no statement, balance or card. `date` is when it arrived.
export function readMail(mail){
 const bank=sender(mail),subject=plain(header(mail,'subject')),sent=new Date(+mail.internalDate),base={id:mail.id,bank,date:ymd(sent)};
 const about=/statement/i.test(subject)?'statement':/available balance/i.test(subject)?'balance':'card';
 if(OFFERS.test(header(mail,'from')))return null;
 if(about==='card')return bank?readCard(mail,base,subject):null;
 if(!bank)return{...base,unread:'unproven',bank:bankOf((/@([a-z0-9.-]+)>?\s*$/i.exec(header(mail,'from'))||['',''])[1].toLowerCase())||'Unknown sender'};
 let got=null,last4='',card=false,closed='';
 for(const t of texts(mail.payload)){
  const four=digits(subject+' '+t);last4=last4||four;card=card||isCard(bank,subject+' '+t);
  if(about==='balance'){const v=one(t,'available balance',AMOUNT,money);if(four&&v!=null){got={kind:'account',last4:four,balance:v};break}continue}
  closed=closed||one(t,CLOSED,DATE,day)||'';
  const balance=one(t,'(?:new )?statement balance|new balance|total (?:amount )?due',AMOUNT,money),min=one(t,'minimum (?:payment|amount|due|payment due|amount due)',AMOUNT,money);
  if(!four||balance==null||(min==null&&balance>0))continue;
  const minDue=Math.max(0,min??0),b=Math.max(0,balance); // a bill in credit has nothing owed
  if(minDue>b)continue;
  got={kind:'card',last4:four,balance:b,minDue,due:one(t,'due date|due on|due by',DATE,day)||'',closed};
  break}
 if(got)got={...base,...got};
 else if(about==='balance')return null;
 // A statement without amounts still shows that the person has the card.
 else{const unread=attached(mail.payload)?'attachment':'link';if(!card||!last4&&bank!=='Apple Card')return{...base,last4,unread};got={...base,kind:'card',bare:true,statement:true,last4,closed,unread}}
 // Dates that make no sense for this email are left out.
 const away=s=>Math.abs(pdate(s)-sent)/864e5;if(got.due&&away(got.due)>45)got.due='';if(got.closed&&away(got.closed)>15)got.closed='';
 return got.kind==='card'?{...got,...cardType(mail,bank)}:got}

// What the emails say together: `found` has the newest bill or balance for each card and account, `cards` the cards that have no
// readable bill, and `unread` the other statements that couldn't be read. t is the start of today.
export function readAll(mails,t){const found=new Map(),cards=new Map(),unread=new Map(),limits=new Map(),types=new Map(),put=(map,k,x)=>{if(!map.has(k))map.set(k,x)};
 for(const x of [...mails].sort((a,b)=>b.internalDate-a.internalDate).map(readMail)){if(!x)continue;
  const key=x.bank+x.last4;
  if(x.kind==='card')types.set(key,[...types.get(key)||[],x]);
  if(x.limit)put(limits,key,{limit:x.limit,limitDate:x.date});
  if(!x.bare)put(x.unread?unread:found,key+(x.kind||''),x);
  // An older email can still tell the limit, but not that the person still has the card.
  else if((t-pdate(x.date))/864e5<=DAYS){if(x.statement||!cards.get(key)?.statement)cards.set(key,cards.get(key)?.statement?cards.get(key):x)}}
 // An older bill isn't offered when a newer statement for the same card couldn't be read.
 for(const [k,x] of found)if(x.kind==='card'&&[...unread.values(),...cards.values()].some(u=>(u.statement||u.unread==='link'||u.unread==='attachment')&&u.bank===x.bank&&u.last4===x.last4&&u.date>x.date))found.delete(k);
 for(const x of found.values())if(x.kind==='card')cards.delete(x.bank+x.last4);
 // A statement that couldn't be read isn't listed apart from its card.
 for(const [k,u] of unread)if(u.unread!=='unproven'&&cards.has(k)){cards.set(k,{...cards.get(k),unread:u.unread});unread.delete(k)}
 // The name and network can come from any of the card's emails. Where those differ, neither is used.
 const full=x=>{if(x.kind!=='card')return x;const key=x.bank+x.last4,all=types.get(key),nets=new Set(all.map(y=>y.network).filter(Boolean));
  return{...x,limit:undefined,...limits.get(key),product:agree(all.map(y=>y.product).filter(Boolean)),network:nets.size===1?[...nets][0]:''}};
 return{found:[...found.values()].map(full),cards:[...cards.values()].map(full),unread:[...unread.values()]}}

// The day the bill counts from. An email can come a few days before or after the billing date saved on the card.
const billDate=(x,t)=>{const d=pdate(x.closed&&x.closed>x.date?x.closed:x.date);d.setDate(d.getDate()+3);return d>t?t:d};
const sameKind=(i,x)=>x.kind==='card'?isCredit(i):i.kind==='account'&&i.type!=='Loan'&&i.type!=='Fixed deposit';
const ofBank=(i,x)=>[i.issuer,i.bank,i.name].some(v=>String(v||'').toLowerCase().includes(x.bank.toLowerCase()));

// The credit limit and network that the email gives and the card doesn't have.
export const missing=(i,x)=>x.kind==='card'?{...(x.limit>0&&!(n(i.limit)>0)?{limit:x.limit}:{}),...(x.network&&(!i.network||i.network==='Other')&&x.network!==i.network?{network:x.network}:{})}:{};

// Where an email's figures could go: `targets` are the possible items, `to` is the suggested one ('new', '' for none, or an id),
// `why` says why nothing is suggested, and `only` that nothing but a missing credit limit or network is new. t is the start of today.
export function suggest(items,x,t){
 const all=items.filter(i=>!i.sample&&sameKind(i,x)),same=all.filter(i=>x.last4?i.last4===x.last4:ofBank(i,x)),blank=x.last4?all.filter(i=>!i.last4):[];
 const mine=same.length>1?same.filter(i=>ofBank(i,x)):same,hit=mine.length===1?mine[0]:null;
 if(!hit){const near=blank.filter(i=>ofBank(i,x));return{targets:same.length?same:blank,to:same.length||near.length>1?'':near.length?near[0].id:'new',why:same.length||near.length>1?'choose':''}}
 const adds=Object.keys(missing(hit,x)).length>0,out=why=>({targets:[hit],to:why&&!adds?'':hit.id,why,only:!!why&&adds});
 if(x.bare)return out('have');
 if(x.kind==='account')return out(hit.mailFor>=x.date?'done':hasFigure(hit.balance)&&!hit.mailFor&&(t-pdate(x.date))/864e5>3?'older':'');
 const on=billDate(x,t);
 // With a billing date the card knows which bill was entered. Without one, only what came from an email before is known.
 const entered=lastBill(hit,on)?!billMissing(hit,on)&&hasFigure(hit.balance):hit.mailFor>=x.date;
 return out(entered?'done':x.due&&hit.paidFor===ym(pdate(x.due))?'paid':'')}

// Details the email gives, such as the credit limit, that the card doesn't have yet. The bank's payment day replaces the one on the card.
const fill=(i,x)=>({last4:i.last4||x.last4,...(x.kind==='card'?{limit:i.limit??'',...missing(i,x),billDay:hasFigure(i.billDay)?i.billDay:x.closed?pdate(x.closed).getDate():'',dueDay:x.due?pdate(x.due).getDate():i.dueDay??''}:{})});
// The item with the email's figures saved. A card goes through enterBill, like the bill form, so reminders treat it as entered.
// With `only`, or for a card without a bill, the balance and minimum stay as they are.
export function applyMail(item,x,t,only){
 if(only)return{...item,...missing(item,x)};
 if(x.bare)return{...item,...fill(item,x)};
 const o={...item,...fill(item,x),mailFor:x.date};
 return x.kind==='card'?enterBill(o,x.balance,x.minDue,billDate(x,t)):{...o,balance:x.balance}}
// "Chase Freedom Unlimited", or "Chase card" when the emails don't name the card.
export const cardName=x=>x.product?(x.product.startsWith(x.bank)?'':x.bank+' ')+x.product:x.bank+(/card/i.test(x.bank)?'':' card');
export const newItem=(x,id)=>x.kind==='card'?{id,kind:'card',name:cardName(x),issuer:x.bank,type:'Credit',network:x.network||'Other',last4:x.last4}
 :{id,kind:'account',name:x.bank+' account',bank:x.bank,type:'Checking / current',last4:x.last4};
