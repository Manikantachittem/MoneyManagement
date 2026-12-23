// Asks Google for permission to read the person's Gmail, and fetches their bank emails into this browser.
// The pass Google gives lasts about an hour. It is used once and never saved, and no email is sent anywhere.
import {QUERIES} from "./statements.js";
const SCOPE='https://www.googleapis.com/auth/gmail.readonly',API='https://gmail.googleapis.com/gmail/v1/users/me/messages';
// One client ID for each Firebase project. These are public by design. A site without one doesn't offer Gmail at all.
// Setup: README.md > Filling in balances from Gmail
const CLIENTS={
 'affable-tangent-466122-f1':'574008897923-0jbjqu21p2fsa57863oqhok3mcauegqe.apps.googleusercontent.com', // dev
 'bubbly-sentinel-467818-e6':'785067724944-kp55dvkoei0md53hmjad4n44tfos7pjs.apps.googleusercontent.com', // qa
 'moneymanagement-233c1':'327779918178-iflf7f2b2k7rscja34fkepchib8arjdd.apps.googleusercontent.com' // production
};
export const gmailClient=cfg=>cfg.gmailClientId||CLIENTS[cfg.projectId]||'';
const fail=message=>Object.assign(new Error(message),{shown:true});

let library=null;
// Google's sign-in window only opens straight from a tap, so its library has to be ready before the button is pressed.
export function loadGoogle(){return library||=new Promise((done,no)=>{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';
 s.onload=done;s.onerror=()=>{library=null;s.remove();no(fail("Couldn't reach Google. Check your connection, turn off any blocker for this site, and try again."))};document.head.append(s)})}
export const askGmail=client=>new Promise((done,no)=>{const g=window.google.accounts.oauth2;
 g.initTokenClient({client_id:client,scope:SCOPE,include_granted_scopes:false,
  callback:r=>r.error?no(fail(r.error==='access_denied'?'Google did not give access to Gmail, so nothing was read.':'Google refused: '+(r.error_description||r.error))):
   g.hasGrantedAllScopes(r,SCOPE)?done(r.access_token):no(fail('Gmail access was left unticked on Google\'s page, so nothing was read. Try again and tick it.')),
  error_callback:x=>no(fail(x.type==='popup_failed_to_open'?'Your browser blocked Google\'s window. Allow pop-ups for this site and try again.':'Google\'s window was closed before access was given.'))}).requestAccessToken()});

async function get(token,url){let r;
 try{r=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store'})}catch(x){throw fail("Couldn't reach Gmail. Check your connection and try again.")}
 if(r.ok)return r.json();
 const e=(await r.json().catch(()=>({}))).error||{};console.error('Gmail',r.status,e.message);
 throw fail(/has not been used|disabled/i.test(e.message||'')?'The Gmail API is not turned on for this site yet.':r.status===429||e.errors?.[0]?.reason==='rateLimitExceeded'?'Gmail is busy. Wait a minute and try again.':"Couldn't read Gmail ("+r.status+'). Try again.')}
export async function fetchMails(token){
 const pages=await Promise.all(QUERIES.map(q=>get(token,API+'?maxResults=100&q='+encodeURIComponent(q)))),out=[];
 const list=[...new Map(pages.flatMap(p=>p.messages||[]).map(x=>[x.id,x])).values()]; // the searches overlap
 for(let i=0;i<list.length;i+=6)out.push(...await Promise.all(list.slice(i,i+6).map(x=>get(token,API+'/'+encodeURIComponent(x.id)+'?format=full'))));
 return out}
