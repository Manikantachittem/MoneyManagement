// A card's monthly bill: when the last one came out, and whether its balance and minimum due have been entered.
// Shared by the app and the daily reminder job (reminders/).
import {daysTo,isCredit,ymd} from "./dues.js";
const validDay=v=>{const d=parseInt(v);return d>=1&&d<=31?d:0};
// The latest billing date up to today. Days 29 to 31 fall on the last day of a shorter month.
export function lastBill(i,t){const day=isCredit(i)&&validDay(i.billDay);if(!day)return null;
 const mk=(y,mo)=>new Date(y,mo,Math.min(day,new Date(y,mo+1,0).getDate()));
 const d=mk(t.getFullYear(),t.getMonth());return d>t?mk(t.getFullYear(),t.getMonth()-1):d}
const filled=v=>v!==''&&v!=null;
// `billFor` is the billing date the current figures were entered for. The figures alone can't tell, because last month's
// stay on the card and recording a payment changes them too.
export const billMissing=(i,t)=>{const d=lastBill(i,t);return !!d&&!(String(i.billFor||'')>=ymd(d))};
export const enterBill=(i,balance,minDue,t)=>{const d=lastBill(i,t),o={...i,balance,minDue};if(d)o.billFor=ymd(d);return o};
// After the full card form is saved: typing in new figures counts as entering the bill, changing only the name or limit doesn't.
export function afterEdit(old,o,t){const d=lastBill(o,t),b=filled(o.balance)&&(filled(o.minDue)||Number(o.balance)===0);
 if(!d||!b)return o;
 const changed=!old||old.balance!==o.balance||old.minDue!==o.minDue;
 // A billing date added to an older card is about the next bill, unless one has only just come out.
 const settled=!!old&&!validDay(old.billDay)&&daysTo(t,d)>=BILL_DAYS;
 return changed||settled?{...o,billFor:ymd(d)}:o}
// Emails go out on the billing date and the two days after it.
export const BILL_DAYS=3;
export const billsToEnter=(items,t)=>items.filter(i=>!i.sample&&billMissing(i,t)).map(i=>({i,d:lastBill(i,t)}))
 .filter(x=>daysTo(t,x.d)<BILL_DAYS).sort((a,b)=>a.d-b.d);
