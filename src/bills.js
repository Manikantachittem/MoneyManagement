// A card's monthly bill: when the last one came out, and whether its balance and minimum due have been entered.
// Shared by the app and the daily reminder job (reminders/).
import {daysTo,isCredit,ymd} from "./dues.js";
const validDay=v=>{const d=parseInt(v);return d>=1&&d<=31?d:0};
// The latest billing date up to today. Days 29 to 31 fall on the last day of a shorter month.
export function lastBill(i,t){const day=isCredit(i)&&validDay(i.billDay);if(!day)return null;
 const mk=(y,mo)=>new Date(y,mo,Math.min(day,new Date(y,mo+1,0).getDate()));
 const d=mk(t.getFullYear(),t.getMonth());return d>t?mk(t.getFullYear(),t.getMonth()-1):d}
export const hasFigure=v=>v!==''&&v!=null;
// `billFor` is the billing date the current figures were entered for. The figures alone can't tell, because last month's
// stay on the card and recording a payment changes them too.
export const billMissing=(i,t)=>{const d=lastBill(i,t);return !!d&&!(String(i.billFor||'')>=ymd(d))};
export const enterBill=(i,balance,minDue,t)=>{const d=lastBill(i,t),o={...i,balance,minDue};if(d)o.billFor=ymd(d);o.zeroOn=minDue===0&&balance>0?ymd(t):'';return o};
// Waiting for its latest bill, or a credit card that has never had a balance entered.
export const needsBill=(i,t)=>isCredit(i)&&(billMissing(i,t)||!hasFigure(i.balance));
// After the card form is saved. A billing date added to a card that already has a balance is about the next bill, unless one
// has only just come out.
export function afterEdit(old,o,t){const d=lastBill(o,t);
 return d&&!validDay(old.billDay)&&hasFigure(o.balance)&&daysTo(t,d)>=BILL_DAYS?{...o,billFor:ymd(d)}:o}
// Emails go out on the billing date and the two days after it.
export const BILL_DAYS=3;
export const billsToEnter=(items,t)=>items.filter(i=>!i.sample&&billMissing(i,t)).map(i=>({i,d:lastBill(i,t)}))
 .filter(x=>daysTo(t,x.d)<BILL_DAYS).sort((a,b)=>a.d-b.d);
