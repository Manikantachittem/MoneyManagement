import { esc } from '../lib/dom.js';
import { num, pct, today, yearMonth } from '../lib/format.js';
import { PALETTE } from '../data/constants.js';
import { totals, dues, isCredit } from '../data/finance.js';
import { S, m, compact, itemsOf, allItems } from '../store.js';
import { icon } from '../ui/icons.js';
import { hero, lastFour } from './common.js';

function dueRow(x) {
  const days = Math.round((x.d - today()) / 864e5);
  const when = x.paid ? 'Paid' : days === 0 ? 'due today' : days === 1 ? 'due tomorrow' : `in ${days} days`;
  const hot = !x.paid && !x.info && days <= 5;
  const button = x.info ? '' : `<br><button class="pill" data-paid="${esc(x.i.id)}" data-ym="${yearMonth(x.d)}">${x.paid ? 'Undo' : 'Mark paid'}</button>`;
  return `<div class="bill ${x.paid ? 'paid' : ''}">
    <div class="dd ${hot ? 'hot' : ''}">${x.d.getDate()}<small>${esc(x.d.toLocaleDateString(undefined, { month: 'short' }))}</small></div>
    <div class="grow"><b>${esc(x.i.name)}</b><span class="sub">${esc(x.what)}${lastFour(x.i)} · ${when}</span></div>
    <div class="amt">${x.amt ? m(x.amt) : ''}${button}</div>
  </div>`;
}

const meter = (owed, limit) => `<div class="mt"><i class="${owed / limit > 0.3 ? 'hot' : ''}" style="width:${Math.min(100, (owed / limit) * 100)}%"></i></div>`;

function emptyOverview() {
  return (
    hero(`<p class="lbl">Net worth</p><p class="big">${m(0, 0)}</p>`) +
    `<div class="sheet"><div class="w empty wide">
      <h2>Let's add your money</h2>
      <p style="margin:0">Add your cards, bank accounts and investments to see your net worth, what's due and where your money sits.</p>
      <div class="acts"><button class="btn pri" data-act="link-bank">Link a bank or card</button><button class="btn" data-act="link-invest">Link investments</button></div>
      <p class="note" style="margin:0">Or add them yourself: <button class="link" data-add="card">card</button> · <button class="link" data-add="account">account</button> · <button class="link" data-add="invest">investment</button></p>
      <p class="note">Want to look around first? <button class="link" data-act="sample">Load sample data</button></p>
    </div></div>`
  );
}

export function overviewView() {
  const items = allItems();
  if (!items.length) return emptyOverview();
  const T = totals(items);
  const D = dues(items, today());
  const gain = T.inv - T.cost;

  const alloc = Object.entries(T.al).sort((a, b) => b[1] - a[1]);
  const assets = alloc.reduce((s, [, v]) => s + v, 0);
  let acc = 0;
  const ring = alloc
    .map(([, v], x) => {
      const start = acc;
      acc += (v / assets) * 100;
      return `${PALETTE[x % PALETTE.length]} ${start}% ${acc}%`;
    })
    .join(',');

  const cards = itemsOf('card').filter((c) => isCredit(c) && num(c.limit) > 0);
  const limit = cards.reduce((s, c) => s + num(c.limit), 0);
  const owed = cards.reduce((s, c) => s + num(c.balance), 0);

  const holdings = items
    .filter((i) => i.kind === 'invest' || (i.kind === 'account' && i.type !== 'Loan'))
    .map((i) => ({ i, v: num(i.kind === 'invest' ? i.value : i.balance) }))
    .filter((h) => h.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, 5);

  const top = hero(
    `<p class="lbl">Net worth</p><p class="big">${m(T.net, 0)}</p>` +
      (T.cost ? `<span class="chip">${gain >= 0 ? '▲' : '▼'} ${m(Math.abs(gain), 0)} on investments (${pct(gain / T.cost)})</span>` : '') +
      `<div class="trio"><div><span>Cash and deposits</span><b>${m(T.cash, 0)}</b></div><div><span>Investments</span><b>${m(T.inv, 0)}</b></div><div><span>You owe</span><b>${m(T.debt, 0)}</b></div></div>`,
  );

  const comingUp = `<div class="w"><h2>Coming up</h2>${
    D.length ? D.slice(0, 6).map(dueRow).join('') : '<p class="note" style="margin:0">Add a payment due day to a credit card or loan and it shows up here.</p>'
  }</div>`;

  const whereItSits = assets
    ? `<div class="w"><h2>Where it sits <span class="sub">${esc(compact(assets))} in assets</span></h2>
        <div class="donut">
          <div class="ring" role="img" aria-label="${esc(alloc.map(([k, v]) => k + ' ' + pct(v / assets)).join(', '))}" style="background:conic-gradient(${ring})"><i><b>${esc(compact(assets))}</b>assets</i></div>
          <ul class="lg">${alloc.map(([k, v], x) => `<li><s style="background:${PALETTE[x % PALETTE.length]}"></s>${esc(k)}<em>${pct(v / assets)}</em></li>`).join('')}</ul>
        </div></div>`
    : '';

  const creditUse = cards.length
    ? `<div class="w"><h2>Credit card use <a href="#cards">See cards</a></h2>
        <div class="row"><div class="t"><b>All cards</b><span>${pct(owed / limit)} · ${m(owed, 0)} of ${m(limit, 0)}</span></div>${meter(owed, limit)}</div>
        ${cards.map((c) => `<div class="row"><div class="t"><span>${esc(c.name)}${lastFour(c)}</span><span>${pct(num(c.balance) / num(c.limit))}</span></div>${meter(num(c.balance), num(c.limit))}</div>`).join('')}
        <p class="note">Bars turn red above 30% of the limit, a level many lenders watch.</p></div>`
    : '';

  const topHoldings = holdings.length
    ? `<div class="w"><h2>Top holdings <a href="#investments">See all</a></h2>${holdings
        .map((h) => `<div class="item">${icon(h.i.kind === 'invest' ? 'chart' : 'bank', h.i.kind === 'invest' ? 'p' : 'g')}<div class="grow"><b>${esc(h.i.name)}</b><span class="sub">${esc(h.i.type || '')}</span></div><div class="amt">${m(h.v, 0)}</div></div>`)
        .join('')}</div>`
    : '';

  return `${top}<div class="sheet">${comingUp}${whereItSits}${creditUse}${topHoldings}</div>`;
}
