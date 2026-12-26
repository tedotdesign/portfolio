// Career timeline: content/career.json -> HTML. Used by build.mjs.
// The wrapper is a div, not a <section>: the main page treats every <section> in <main> as a lifecycle stage.
// Paid work sits above the line, own studio and volunteer work below. Stops are placed by their decimal year;
// labels that would collide move to the next row out from the line.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function checkCareer(c, need) {
  need(c && Array.isArray(c.entries) && c.entries.length, 'career.json needs a list of entries');
  need(typeof c.heading === 'string' && c.heading.trim(), 'career.json needs a heading');
  const ids = new Set();
  c.entries.forEach((e, i) => {
    const where = `career.json entry ${i + 1}${e?.employer ? ` (${e.employer})` : ''}`;
    for (const k of ['id', 'years', 'employer', 'role']) need(typeof e[k] === 'string' && e[k].trim(), `${where} needs "${k}"`);
    need(/^[a-z0-9-]+$/.test(e.id), `${where}: id may use only lower-case letters, digits and dashes`);
    need(!ids.has(e.id), `${where}: id "${e.id}" is used twice`); ids.add(e.id);
    need(typeof e.at === 'number' && e.at >= 2000 && e.at <= 2040, `${where}: "at" must be a decimal year such as 2018.5`);
    need(e.lane === 'work' || e.lane === 'side', `${where}: lane must be "work" or "side"`);
  });
  need(!c.selected || ids.has(c.selected), `career.json: "selected" (${c.selected}) is not an entry id`);
}

export function renderCareer(c, { tags = false, idPrefix = 'career' } = {}) {
  const entries = [...c.entries].sort((a, b) => a.at - b.at);
  const first = Math.floor(entries[0].at) - 0.3; // a little room so the first year's label isn't cut off
  const last = Math.max(new Date().getFullYear(), Math.ceil(entries[entries.length - 1].at)) + 0.6;
  const x = at => ((at - first) / (last - first)) * 100;
  // A label's share of the track (in %), from its longest line, on a track about 1000px wide.
  const width = e => (Math.max(String(e.label || e.employer).length, tags ? String(e.feeds || '').length * 0.85 : 0) * 8.8 + 24) / 10;
  // Placed right to left: each label takes the lowest row that is free to its right, and every row below it
  // must start right of its stop, so no stem crosses a label. Near the right edge a label sits left of its stop.
  const place = lane => {
    const starts = []; // leftmost edge used in each row so far
    const placed = entries.filter(e => e.lane === lane).reverse().map(e => {
      const left = x(e.at), w = width(e), end = left + w > 100;
      const from = end ? left - w : left, to = end ? left : left + w;
      const fits = r => (starts[r] ?? Infinity) >= to - 0.01;
      const clear = r => starts.slice(0, r).every(st => st >= left - 0.01);
      let r = 0;
      while (!(fits(r) && clear(r)) && r < starts.length) r++;
      starts[r] = Math.min(starts[r] ?? Infinity, from);
      return { e, left, r, end };
    });
    return placed.reverse();
  };
  const work = place('work'), side = place('side');
  const rowsOf = list => Math.max(1, ...list.map(s => s.r + 1));
  const selected = c.selected || entries.filter(e => e.lane === 'work').at(-1).id;
  const stop = ({ e, left, r, end }) => `
        <li class="career__stop${end ? ' is-end' : ''}" style="--x:${left.toFixed(2)}%;--r:${r}"><button type="button" class="career__btn" data-role="${esc(e.id)}" aria-pressed="${e.id === selected}" aria-controls="${idPrefix}-detail"><span class="career__name">${esc(e.label || e.employer)}</span>${tags && e.feeds ? `<span class="career__feeds">${esc(e.feeds)}</span>` : ''}<span class="sr">, ${esc(e.years)}</span></button></li>`;
  const ticks = [];
  for (let y = Math.ceil(first); y <= Math.floor(last); y++) ticks.push(`<span style="--x:${x(y).toFixed(2)}%">${y}</span>`);
  const details = entries.map(e => `
      <div class="career__card" data-detail="${esc(e.id)}"${e.id === selected ? '' : ' hidden'}>
        <p class="career__who"><b>${esc(e.employer)}</b> · ${esc(e.role)}</p>
        <p class="career__when">${esc(e.years)}${e.industry ? ` · ${esc(e.industry)}` : ''}</p>
        ${e.did ? `<p class="career__did">${esc(e.did)}</p>` : ''}
      </div>`).join('');
  return `<div class="career" role="region" aria-labelledby="${idPrefix}-h" data-career>
    <h3 class="career__h" id="${idPrefix}-h">${esc(c.heading)}</h3>
    ${c.intro ? `<p class="career__intro">${esc(c.intro)}</p>` : ''}
    <div class="career__scroll">
      <div class="career__track" style="--rows-work:${rowsOf(work)};--rows-side:${rowsOf(side)}">
        <p class="career__lane career__lane--work">${esc(c.workLabel || 'Work')}</p>
        <ol class="career__stops career__stops--work" aria-label="${esc(c.workLabel || 'Work')}">${work.map(stop).join('')}
        </ol>
        <div class="career__axis" aria-hidden="true">${work.concat(side).map(s => `<i style="--x:${s.left.toFixed(2)}%"></i>`).join('')}${ticks.join('')}</div>
        <ol class="career__stops career__stops--side" aria-label="${esc(c.sideLabel || 'Studio and volunteer')}">${side.map(stop).join('')}
        </ol>
        <p class="career__lane career__lane--side">${esc(c.sideLabel || 'Studio and volunteer')}</p>
      </div>
    </div>
    <div class="career__detail" id="${idPrefix}-detail" aria-live="polite">${details}
    </div>
  </div>`;
}

// Selecting a stop: click, or arrow keys across every stop in time order; calls onPick(id, label).
// On a narrow screen the track scrolls sideways and opens on the selected stop.
export const careerScript = `function careerInit(root,onPick){if(!root)return;const btns=[...root.querySelectorAll('.career__btn')].sort((a,b)=>parseFloat(a.parentNode.style.getPropertyValue('--x'))-parseFloat(b.parentNode.style.getPropertyValue('--x')));
const pick=(b,fire)=>{btns.forEach(x=>x.setAttribute('aria-pressed',x===b));root.querySelectorAll('[data-detail]').forEach(d=>d.hidden=d.dataset.detail!==b.dataset.role);if(fire&&onPick)onPick(b.dataset.role,b.querySelector('.career__name').textContent)};
const sel=root.querySelector('.career__btn[aria-pressed="true"]'),sc=root.querySelector('.career__scroll');if(sel&&sc&&sc.scrollWidth>sc.clientWidth)sc.scrollLeft=Math.max(0,sel.parentNode.offsetLeft-sc.clientWidth*.55);
btns.forEach((b,i)=>{b.addEventListener('click',()=>pick(b,true));b.addEventListener('keydown',e=>{const k={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!k)return;e.preventDefault();const n=btns[(i+k+btns.length)%btns.length];n.focus();pick(n,true)})})}`;
