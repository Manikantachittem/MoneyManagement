// What happens when someone marks a card or loan payment as paid. Kept apart from the screens so it can be tested.
import {n,isCredit,partPaid} from "./dues.js";
const r2=v=>Math.round(v*100)/100;
// The least that counts as paid for month `ym` (like 2026-12), so reminders can stop: a card's minimum due, or what is left
// of this month's payment on a loan. Never more than is owed. 0 means no such amount is known, so any payment counts.
export function leastAmount(i,ym){const least=isCredit(i)?n(i.minDue):r2(Math.max(0,n(i.minDue)-partPaid(i,ym)));return n(i.balance)>0?Math.min(least,n(i.balance)):least}
// The new figures to suggest: the payment comes off the balance once. A loan's monthly payment stays the same.
export function suggest(i,paid){const has=i.balance!==''&&i.balance!=null,left=has?Math.max(0,r2(n(i.balance)-n(paid))):'';
 return{balance:left,minDue:isCredit(i)?(left===0?0:Math.min(left,Math.max(0,r2(n(i.minDue)-n(paid))))):i.minDue??''}}
// Returns the item with the payment recorded. `balance` and `minDue` are the final figures, so nothing is subtracted here.
export function recordPayment(i,ym,{paid,balance,minDue}){
 const before={balance:i.balance??'',minDue:i.minDue??''},done=paid>0&&paid>=leastAmount(i,ym),part=partPaid(i,ym);
 const o={...i,balance,minDue};
 if(done){o.paidFor=ym;o.lastPay={ym,paid:r2(n(paid)+(isCredit(i)?0:part)),before,after:{balance,minDue}}}
 else if(!isCredit(i))o.part={ym,paid:r2(part+n(paid))};
 return o}
// Marks it unpaid again and puts the old figures back, unless they were edited after the payment.
export function undoPayment(i,ym){const o={...i,paidFor:''},p=i.lastPay;delete o.lastPay;
 if(p&&p.ym===ym&&p.after.balance===i.balance&&p.after.minDue===i.minDue)Object.assign(o,p.before);
 return o}
