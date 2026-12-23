// Works out which payments are coming up. Shared by the app and the daily reminder job (reminders/),
// so what you see on the Overview is what you get reminded about.
export const n=v=>{const x=parseFloat(v);return isFinite(x)?x:0};
export const ym=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
export const ymd=d=>ym(d)+'-'+String(d.getDate()).padStart(2,'0');
export const pdate=s=>{const [y,mo,d]=String(s).split('-').map(Number);return y&&mo&&d?new Date(y,mo-1,d):null};
export const isCredit=i=>i.kind==='card'&&i.type!=='Debit';
export const daysTo=(d,t)=>Math.round((d-t)/864e5);
export function nextDue(day,t){const mk=(y,mo)=>new Date(y,mo,Math.min(day,new Date(y,mo+1,0).getDate()));let d=mk(t.getFullYear(),t.getMonth());if(d<t)d=mk(t.getFullYear(),t.getMonth()+1);return d}
// Paid so far towards a loan's payment for one month, when it was less than the full payment.
export const partPaid=(i,month)=>i.part&&i.part.ym===month?n(i.part.paid):0;
// A card with nothing owed has no payment, and nor has a loan once a recorded payment clears it.
const owes=i=>isCredit(i)?n(i.balance)>0:!(i.lastPay&&i.balance===0);
// Someone typed 0 as the minimum on a bill, so nothing is due on it. That holds only for the first due date after they did
// (`zeroOn`). A 0 left by recording a payment doesn't count: without a new bill, the next minimum isn't known.
const noMinimum=(i,day,d)=>{const on=isCredit(i)&&i.minDue===0&&i.zeroOn?pdate(i.zeroOn):null;return !!on&&ymd(nextDue(day,on))===ymd(d)};
// t is the start of today. `none` means nothing is due, and `full` that the minimum isn't known, so the amount is the whole balance.
export function dues(items,t){const out=[];
 for(const i of items){const day=parseInt(i.dueDay);
  if(day>=1&&day<=31&&(isCredit(i)||(i.kind==='account'&&i.type==='Loan'))){const d=nextDue(day,t),mo=ym(d),paid=i.paidFor===mo,none=!paid&&noMinimum(i,day,d),full=!paid&&!none&&isCredit(i)&&!n(i.minDue);
   if(paid||owes(i))out.push({i,d,paid,none,full,amt:none?0:paid&&i.lastPay&&i.lastPay.ym===mo?n(i.lastPay.paid):isCredit(i)?(n(i.minDue)||n(i.balance)):Math.max(0,n(i.minDue)-partPaid(i,mo)),what:isCredit(i)?'Card payment':'Loan payment'})}
  if(i.kind==='account'&&i.type==='Fixed deposit'){const d=pdate(i.matures);if(d&&d>=t&&(d-t)/864e5<=90)out.push({i,d,info:1,amt:n(i.balance),what:'Deposit matures'})}}
 return out.sort((a,b)=>(a.paid?1:0)-(b.paid?1:0)||a.d-b.d)}
// Reminders go out every day from this many days before the due date, up to and including the due date.
export const REMIND_DAYS=5;
export const toRemind=(items,t)=>dues(items,t).filter(x=>!x.info&&!x.paid&&!x.none&&!x.i.sample&&daysTo(x.d,t)<=REMIND_DAYS);
