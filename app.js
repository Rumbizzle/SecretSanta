'use strict';
/* =====================================================================
 *  PAY IT FORWARD · Arundel School Alumnae Gift & Wish List Exchange
 *
 *  ▶ STEP 1 — PASTE YOUR GOOGLE APPS SCRIPT WEB APP URL BELOW
 *    Deploy Code.gs as a Web App, copy the URL that ends in /exec
 *    (NOT /dev) and paste it between the quotes.
 *    Example: 'https://script.google.com/macros/s/AKfycb.../exec'
 *
 *    Leave it empty ('') to run in DEMO MODE with sample data.
 * ===================================================================== */
const API_URL = 'https://script.google.com/macros/s/AKfycbwuCsURdpa9fQOiJgM1ODbpfdf9Ui7BQvr4vX6IAum941uUz4eDnhQiOi1Qoznqb62BMg/exec';

const REFRESH_MS = 60000;      // auto-refresh boards every 60s while visible
const SAVE_KEY = 'pif_me_v1';  // remembers your name/email/contact on this device

/* --------------------------------------------------------------------- */
const DEMO = !API_URL;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  view: 'gifts',
  gifts: [],
  wishes: [],
  loading: true,
  error: null,
  gf: { format: 'All', city: 'All', elig: 'All', q: '' },
  wf: { format: 'All', recipient: 'All', q: '' },
  claimId: null,
};

/* ---------------------------- API ---------------------------------- */
async function apiGet() {
  if (DEMO) return demo.list();
  const res = await fetch(`${API_URL}?action=list&_=${Date.now()}`, { method: 'GET', redirect: 'follow' });
  if (!res.ok) throw new Error(`Couldn't reach the exchange (${res.status}).`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "Couldn't load the boards.");
  return data;
}

// text/plain avoids a CORS preflight, which Apps Script can't answer.
async function apiPost(payload) {
  if (DEMO) return demo.post(payload);
  const res = await fetch(API_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Network error (${res.status}). Please try again.`);
  return res.json();
}

async function load(quiet = false) {
  if (!quiet) { state.loading = true; render(); }
  try {
    const data = await apiGet();
    state.gifts = data.gifts || [];
    state.wishes = data.wishes || [];
    state.error = null;
  } catch (err) {
    if (!quiet || !state.gifts.length) state.error = err.message || 'Something went wrong.';
  } finally {
    state.loading = false;
    render();
  }
}

/* --------------------------- Helpers ------------------------------- */
function placeLabel(item) {
  const city = String(item.city || '').trim();
  if (item.format === 'Virtual') return `Virtual (${city || 'Global'})`;
  return `In-person: ${city || 'TBC'}`;
}
function spotsLeft(g) {
  const max = Math.max(1, +g.maxClaims || 1);
  const left = g.spotsLeft != null ? +g.spotsLeft : max - (+g.claimsCount || 0);
  return g.status === 'Claimed' ? 0 : Math.max(0, left);
}
function eligibilityText(e) {
  return e === 'Alum only'
    ? 'I confirm I am an Arundel alum.'
    : 'I confirm I am an Arundel alum, or I have been nominated by one.';
}
function contactHtml(raw) {
  const v = String(raw || '').trim();
  if (!v) return '<span class="v">—</span>';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return `<a href="mailto:${esc(v)}">${esc(v)}</a>`;
  if (/^(https?:\/\/|www\.|linkedin\.com|[a-z]{2,3}\.linkedin\.com)/i.test(v)) {
    const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
    return `<a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(v.replace(/^https?:\/\/(www\.)?/i, ''))}</a>`;
  }
  const digits = v.replace(/[^\d]/g, '');
  if (/^[+\d][\d\s().-]{6,}$/.test(v) && digits.length >= 8) {
    return `<a href="https://wa.me/${digits}" target="_blank" rel="noopener">WhatsApp ${esc(v)}</a>`;
  }
  return `<span class="v">${esc(v)}</span>`;
}
function shareHref(g) {
  const url = `${location.origin}${location.pathname}#gift=${encodeURIComponent(g.id)}`;
  const left = spotsLeft(g);
  const text = `🎁 ${g.title} — ${placeLabel(g)}. ${left} spot${left === 1 ? '' : 's'} left on the Arundel Pay It Forward board: ${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 3600);
}
function setLoading(btn, on, label) {
  btn.classList.toggle('is-loading', on);
  btn.disabled = on;
  if (label) btn.querySelector('.btn__label').textContent = label;
}
function showError(el, msg) { el.textContent = msg; el.hidden = !msg; }

/* --------------------------- Render -------------------------------- */
function render() {
  $('#demoBanner').hidden = !DEMO;
  const openGifts = state.gifts.filter((g) => spotsLeft(g) > 0).length;
  $('#giftCount').textContent = state.loading ? '' : openGifts;
  $('#wishCount').textContent = state.loading ? '' : state.wishes.length;
  renderCityOptions();
  renderGifts();
  renderWishes();
}

function renderCityOptions() {
  const sel = $('#giftCity');
  const cities = [...new Set(state.gifts.map((g) => String(g.city || '').trim()).filter(Boolean))]
    .sort((a, b) => (a === 'Global' ? -1 : b === 'Global' ? 1 : a.localeCompare(b)));
  if (state.gf.city !== 'All' && !cities.includes(state.gf.city)) state.gf.city = 'All';
  sel.innerHTML = `<option value="All">All Cities</option>` +
    cities.map((c) => `<option value="${esc(c)}"${c === state.gf.city ? ' selected' : ''}>${esc(c)}</option>`).join('');
}

const skeletons = (n) => Array.from({ length: n }, () => '<div class="skel" aria-hidden="true"></div>').join('');
const errorState = () => `<div class="error-state"><h3>Couldn't load the board</h3><p>${esc(state.error)}</p><button class="btn btn--ghost" type="button" data-retry>Try again</button></div>`;

function renderGifts() {
  const list = $('#giftList');
  const meta = $('#giftMeta');
  if (state.loading && !state.gifts.length) { list.innerHTML = skeletons(4); meta.textContent = 'Loading gifts…'; return; }
  if (state.error && !state.gifts.length) { list.innerHTML = errorState(); meta.textContent = ''; return; }

  const f = state.gf;
  const q = f.q.trim().toLowerCase();
  const items = state.gifts
    .filter((g) => f.format === 'All' || g.format === f.format)
    .filter((g) => f.city === 'All' || String(g.city).trim() === f.city)
    .filter((g) => f.elig === 'All' || g.eligibility === f.elig)
    .filter((g) => !q || [g.title, g.description, g.city].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (spotsLeft(b) > 0) - (spotsLeft(a) > 0) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const filtered = f.format !== 'All' || f.city !== 'All' || f.elig !== 'All' || q;
  meta.innerHTML = `${items.length} gift${items.length === 1 ? '' : 's'}${filtered ? ` match · <button type="button" data-clear="gifts">Clear filters</button>` : ' on the board'}`;

  if (!items.length) {
    list.innerHTML = state.gifts.length
      ? `<div class="empty"><h3>No gifts match</h3><p>Try another city or format.</p><button class="btn btn--ghost" type="button" data-clear="gifts">Clear filters</button></div>`
      : `<div class="empty"><h3>No gifts yet</h3><p>Be the first to pay it forward.</p><button class="btn btn--primary" type="button" data-open-post="gift">Offer a gift</button></div>`;
    return;
  }

  list.innerHTML = items.map((g) => {
    const max = Math.max(1, +g.maxClaims || 1);
    const left = spotsLeft(g);
    const full = left <= 0;
    const used = max - left;
    const dots = max <= 12
      ? `<span class="dots" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<i class="${i < used ? 'used' : ''}"></i>`).join('')}</span>`
      : '';
    return `<article class="card ${full ? 'card--full' : ''}" id="gift-${esc(g.id)}">
      <div class="tags">
        <span class="tag tag--format ${g.format === 'Virtual' ? 'is-virtual' : ''}">${esc(placeLabel(g))}</span>
        <span class="tag tag--elig">${esc(g.eligibility)}</span>
      </div>
      <h3 class="card__title">${esc(g.title)}</h3>
      <p class="card__desc">${esc(g.description)}</p>
      <div class="card__foot">
        <div class="spots ${full ? 'spots--none' : ''}">${dots}<span>${full ? 'Claimed' : `${left} of ${max} spot${max === 1 ? '' : 's'} left`}</span></div>
        <div class="card__actions">
          ${full ? '' : `<a class="btn btn--ghost btn--sm" href="${esc(shareHref(g))}" target="_blank" rel="noopener" aria-label="Share ${esc(g.title)} on WhatsApp">Share</a>`}
          <button class="btn btn--claim" type="button" data-claim="${esc(g.id)}" ${full ? 'disabled' : ''}>${full ? 'Claimed' : 'Claim Gift'}</button>
        </div>
      </div>
    </article>`;
  }).join('');
}

function renderWishes() {
  const list = $('#wishList');
  const meta = $('#wishMeta');
  if (state.loading && !state.wishes.length) { list.innerHTML = skeletons(3); meta.textContent = 'Loading wishes…'; return; }
  if (state.error && !state.wishes.length) { list.innerHTML = errorState(); meta.textContent = ''; return; }

  const f = state.wf;
  const q = f.q.trim().toLowerCase();
  const items = state.wishes
    .filter((w) => f.format === 'All' || w.format === f.format)
    .filter((w) => f.recipient === 'All' || w.recipient === f.recipient)
    .filter((w) => !q || [w.description, w.city].join(' ').toLowerCase().includes(q))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const filtered = f.format !== 'All' || f.recipient !== 'All' || q;
  meta.innerHTML = `${items.length} wish${items.length === 1 ? '' : 'es'}${filtered ? ` match · <button type="button" data-clear="wishes">Clear filters</button>` : ' on the board'}`;

  if (!items.length) {
    list.innerHTML = state.wishes.length
      ? `<div class="empty"><h3>No wishes match</h3><p>Try a different filter.</p><button class="btn btn--ghost" type="button" data-clear="wishes">Clear filters</button></div>`
      : `<div class="empty"><h3>No wishes yet</h3><p>Need an intro, advice or a hand? Ask.</p><button class="btn btn--primary" type="button" data-open-post="wish">Post a wish</button></div>`;
    return;
  }

  list.innerHTML = items.map((w) => `<article class="card card--wish" id="wish-${esc(w.id)}">
      <div class="tags">
        <span class="tag tag--format ${w.format === 'Virtual' ? 'is-virtual' : ''}">${esc(placeLabel(w))}</span>
        <span class="tag ${w.recipient === 'Nominee' ? 'tag--nominee' : 'tag--alum'}">${w.recipient === 'Nominee' ? 'Nominee' : 'Alum'}</span>
      </div>
      <p class="wish__text">${esc(w.description)}</p>
      <div class="reach"><span class="reach__label">Reach out directly · public</span>${contactHtml(w.contact)}</div>
    </article>`).join('');
}

/* --------------------------- Views --------------------------------- */
function setView(view, push = true) {
  state.view = view;
  $$('.switch [role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === view)));
  $('#giftsView').hidden = view !== 'gifts';
  $('#wishesView').hidden = view !== 'wishes';
  if (push) history.replaceState(null, '', view === 'wishes' ? '#wishes' : location.pathname + location.search);
}

/* --------------------------- Dialogs ------------------------------- */
function openDialog(d) {
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  document.body.classList.add('locked');
  d.scrollTop = 0;
}
function closeDialog(d) {
  if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
}
function remembered() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } }
function remember(o) { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ ...remembered(), ...o })); } catch {} }

function openClaim(id) {
  const g = state.gifts.find((x) => String(x.id) === String(id));
  if (!g) { toast("That gift isn't on the board any more."); return; }
  if (spotsLeft(g) <= 0) { toast('Every spot for this gift has been claimed.'); return; }
  state.claimId = g.id;
  const form = $('#claimForm');
  form.reset();
  $$('.invalid', form).forEach((el) => el.classList.remove('invalid'));
  form.giftId.value = g.id;
  const me = remembered();
  if (me.name) form.claimerName.value = me.name;
  if (me.email) form.claimerEmail.value = me.email;
  if (me.contact) form.claimerContact.value = me.contact;
  $('#claimEligText').textContent = eligibilityText(g.eligibility);
  const left = spotsLeft(g);
  $('#claimSummary').innerHTML = `<div class="tags"><span class="tag tag--format ${g.format === 'Virtual' ? 'is-virtual' : ''}">${esc(placeLabel(g))}</span><span class="tag tag--elig">${esc(g.eligibility)}</span></div>
    <h3>${esc(g.title)}</h3><p>${left} of ${esc(g.maxClaims)} spot${+g.maxClaims === 1 ? '' : 's'} left</p>`;
  showError($('#claimError'), '');
  form.hidden = false;
  $('#claimSuccess').hidden = true;
  setLoading($('#claimSubmit'), false, 'Claim Gift');
  openDialog($('#claimDialog'));
}

function validate(form) {
  let first = null;
  $$('input, textarea', form).forEach((el) => {
    if (el.closest('fieldset[disabled]') || el.classList.contains('hp') || el.type === 'hidden') return;
    let bad = !el.checkValidity();
    if (el.type === 'email' && el.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim())) bad = true;
    if (el.required && !el.value.trim() && el.type !== 'radio' && el.type !== 'checkbox') bad = true;
    const box = el.type === 'radio' ? el.closest('.choices') : el.type === 'checkbox' ? el.closest('.check') : el;
    box.classList.toggle('invalid', bad);
    if (bad && !first) first = el;
  });
  if (first) { first.focus({ preventScroll: false }); return false; }
  return true;
}

async function submitClaim(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const err = $('#claimError');
  showError(err, '');
  if (!validate(form)) { showError(err, 'Please complete the highlighted fields.'); return; }
  const btn = $('#claimSubmit');
  setLoading(btn, true, 'Claiming…');
  const payload = {
    action: 'claim',
    giftId: form.giftId.value,
    claimerName: form.claimerName.value.trim(),
    claimerEmail: form.claimerEmail.value.trim(),
    claimerContact: form.claimerContact.value.trim(),
    eligibilityConfirmed: form.eligibilityConfirmed.checked,
    website: form.website.value,
  };
  try {
    const res = await apiPost(payload);
    if (!res.ok) {
      if (res.code === 'SOLD_OUT') {
        const g = state.gifts.find((x) => x.id === payload.giftId);
        if (g) { g.status = 'Claimed'; g.spotsLeft = 0; render(); }
      }
      showError(err, res.error || "That didn't work. Please try again.");
      setLoading(btn, false, 'Claim Gift');
      return;
    }
    remember({ name: payload.claimerName, email: payload.claimerEmail, contact: payload.claimerContact });
    const g = state.gifts.find((x) => x.id === payload.giftId);
    if (g) {
      g.claimsCount = (+g.claimsCount || 0) + 1;
      g.spotsLeft = res.spotsLeft != null ? res.spotsLeft : Math.max(0, (+g.maxClaims || 1) - g.claimsCount);
      if (g.spotsLeft <= 0) g.status = 'Claimed';
    }
    render();
    $('#claimSuccessMsg').textContent = res.message || `We've emailed ${payload.claimerEmail} with how to receive this gift.`;
    form.hidden = true;
    $('#claimSuccess').hidden = false;
    $('#claimDialog').scrollTop = 0;
    load(true);
  } catch (ex) {
    showError(err, ex.message || 'Network problem. Check your connection and try again.');
    setLoading(btn, false, 'Claim Gift');
  }
}

/* ------------------------ Offer / Wish form ------------------------ */
function postMode() { return $('input[name="mode"]:checked').value; }
function setPostMode(mode) {
  $(`input[name="mode"][value="${mode}"]`).checked = true;
  $$('#postForm fieldset[data-mode]').forEach((fs) => {
    const on = fs.dataset.mode === mode;
    fs.disabled = !on;
    fs.hidden = !on;
  });
  $('#postSubmit .btn__label').textContent = mode === 'gift' ? 'Publish Gift' : 'Post Wish';
  showError($('#postError'), '');
}
function openPost(mode = 'gift') {
  setPostMode(mode);
  const me = remembered();
  if (me.email && !$('#gEmail').value) $('#gEmail').value = me.email;
  openDialog($('#postDialog'));
}
function onFormatChange(e) {
  const fs = e.target.closest('fieldset');
  const city = $('[data-city]', fs);
  const hint = $('[data-city-hint]', fs);
  if (e.target.value === 'Virtual') {
    if (!city.value.trim()) city.value = 'Global';
    hint.textContent = 'Use "Global" for virtual, or a city if time zone matters.';
    city.placeholder = 'Global';
  } else {
    if (city.value.trim() === 'Global') city.value = '';
    hint.textContent = 'Suburb or city where this happens, e.g. Borrowdale, Harare or Sandton.';
    city.placeholder = 'e.g. Sandton';
    city.focus();
  }
}

async function submitPost(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const err = $('#postError');
  showError(err, '');
  if (!validate(form)) { showError(err, 'Please complete the highlighted fields.'); return; }
  const mode = postMode();
  const fs = $(`fieldset[data-mode="${mode}"]`, form);
  const val = (name) => { const el = fs.querySelector(`[name="${name}"]:checked`) || fs.querySelector(`[name="${name}"]`); return el ? el.value.trim() : ''; };
  const payload = mode === 'gift'
    ? { action: 'offerGift', title: val('title'), description: val('description'), format: val('format'), city: val('city'), eligibility: val('eligibility'), maxClaims: Math.max(1, parseInt(val('maxClaims'), 10) || 1), handoffInfo: val('handoffInfo'), giverEmail: val('giverEmail') }
    : { action: 'postWish', description: val('description'), format: val('format'), city: val('city'), recipient: val('recipient'), contact: val('contact') };
  payload.website = form.website.value;

  const btn = $('#postSubmit');
  const label = mode === 'gift' ? 'Publish Gift' : 'Post Wish';
  setLoading(btn, true, mode === 'gift' ? 'Publishing…' : 'Posting…');
  try {
    const res = await apiPost(payload);
    if (!res.ok) { showError(err, res.error || "That didn't save. Please try again."); setLoading(btn, false, label); return; }
    if (mode === 'gift') remember({ email: payload.giverEmail });
    closeDialog($('#postDialog'));
    fs.querySelectorAll('input[type="text"], input[type="email"], textarea').forEach((el) => { el.value = ''; });
    $$('[data-city]', fs).forEach((el) => { el.value = 'Global'; });
    $$('input[type="radio"]', fs).forEach((el) => { el.checked = el.value === 'Virtual'; });
    if ($('#gMax')) $('#gMax').value = 1;
    setLoading(btn, false, label);
    toast(mode === 'gift' ? 'Gift published. Thank you for paying it forward.' : 'Wish posted. Fingers crossed!');
    setView(mode === 'gift' ? 'gifts' : 'wishes');
    await load(true);
    const id = res.id;
    if (id) {
      const card = document.getElementById(`${mode}-${id}`);
      if (card) {
        window.scrollTo({ top: card.getBoundingClientRect().top + window.scrollY - 90, behavior: 'smooth' });
        card.classList.add('flash');
      }
    }
  } catch (ex) {
    showError(err, ex.message || 'Network problem. Check your connection and try again.');
    setLoading(btn, false, label);
  }
}

/* --------------------------- Wire up ------------------------------- */
function clearFilters(which) {
  if (which === 'gifts') {
    state.gf = { format: 'All', city: 'All', elig: 'All', q: '' };
    $('#giftSearch').value = ''; $('#giftElig').value = 'All';
    syncSeg('giftFormat', 'All');
  } else {
    state.wf = { format: 'All', recipient: 'All', q: '' };
    $('#wishSearch').value = '';
    syncSeg('wishFormat', 'All'); syncSeg('wishRecipient', 'All');
  }
  render();
}
function syncSeg(group, value) {
  $$(`.seg[data-group="${group}"] button`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === value)));
}

function handleHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h === 'wishes') setView('wishes', false);
  else if (h.startsWith('gift=')) {
    setView('gifts', false);
    const id = h.slice(5);
    const tryOpen = () => (state.gifts.length ? openClaim(id) : null);
    if (state.gifts.length) tryOpen(); else document.addEventListener('pif:loaded', tryOpen, { once: true });
  }
}

function init() {
  $$('.switch [role="tab"]').forEach((t) => t.addEventListener('click', () => setView(t.dataset.view)));

  $$('.seg').forEach((seg) => seg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const g = seg.dataset.group;
    syncSeg(g, b.dataset.value);
    if (g === 'giftFormat') state.gf.format = b.dataset.value;
    if (g === 'wishFormat') state.wf.format = b.dataset.value;
    if (g === 'wishRecipient') state.wf.recipient = b.dataset.value;
    render();
  }));
  $('#giftCity').addEventListener('change', (e) => { state.gf.city = e.target.value; renderGifts(); });
  $('#giftElig').addEventListener('change', (e) => { state.gf.elig = e.target.value; renderGifts(); });
  $('#giftSearch').addEventListener('input', (e) => { state.gf.q = e.target.value; renderGifts(); });
  $('#wishSearch').addEventListener('input', (e) => { state.wf.q = e.target.value; renderWishes(); });

  document.addEventListener('click', (e) => {
    const claim = e.target.closest('[data-claim]');
    if (claim && !claim.disabled) return openClaim(claim.dataset.claim);
    const clear = e.target.closest('[data-clear]');
    if (clear) return clearFilters(clear.dataset.clear);
    const op = e.target.closest('[data-open-post]');
    if (op) return openPost(op.dataset.openPost);
    if (e.target.closest('[data-retry]')) return load();
    const close = e.target.closest('[data-close]');
    if (close) return closeDialog(close.closest('dialog'));
  });

  $('#openPost').addEventListener('click', () => openPost(state.view === 'wishes' ? 'wish' : 'gift'));
  $('#fab').addEventListener('click', () => openPost(state.view === 'wishes' ? 'wish' : 'gift'));

  $$('dialog').forEach((d) => {
    d.addEventListener('close', () => { if (!$$('dialog[open]').length) document.body.classList.remove('locked'); });
    d.addEventListener('click', (e) => { if (e.target === d) closeDialog(d); }); // backdrop tap
  });

  $('#claimForm').addEventListener('submit', submitClaim);
  $('#postForm').addEventListener('submit', submitPost);
  $$('input[name="mode"]').forEach((r) => r.addEventListener('change', () => setPostMode(r.value)));
  $$('#postForm input[name="format"]').forEach((r) => r.addEventListener('change', onFormatChange));
  $$('.stepper button').forEach((b) => b.addEventListener('click', () => {
    const inp = $('#gMax');
    inp.value = Math.min(50, Math.max(1, (parseInt(inp.value, 10) || 1) + +b.dataset.step));
  }));
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.closest || !el.closest('form')) return;
    const box = el.type === 'radio' ? el.closest('.choices') : el.type === 'checkbox' ? el.closest('.check') : el;
    if (box) box.classList.remove('invalid');
  });

  // Mobile floating CTA appears once the header button scrolls away
  const fab = $('#fab');
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => {
      const show = !en.isIntersecting;
      fab.classList.toggle('show', show);
      fab.setAttribute('aria-hidden', String(!show));
      fab.tabIndex = show ? 0 : -1;
    }).observe($('#openPost'));
  }

  window.addEventListener('hashchange', handleHash);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(true); });
  setInterval(() => { if (!document.hidden && !$$('dialog[open]').length) load(true); }, REFRESH_MS);

  render();
  load().then(() => document.dispatchEvent(new Event('pif:loaded')));
  handleHash();
}

/* ---------------------- Demo mode (no backend) --------------------- */
const demo = (() => {
  const now = Date.now();
  const iso = (d) => new Date(now - d * 864e5).toISOString();
  const gifts = [
    { id: 'G-DEMO1', createdAt: iso(1), title: '30-min CV & LinkedIn review', description: 'I hire for consulting teams. Send your CV ahead and we will go through it live on a call.', format: 'Virtual', city: 'Global', eligibility: 'Alum or alum-nominated', maxClaims: 3, claimsCount: 1, status: 'Open' },
    { id: 'G-DEMO2', createdAt: iso(2), title: 'Coffee & career chat in Sandton', description: 'Moved into fintech product after 8 years in audit. Happy to talk about switching careers.', format: 'In-Person', city: 'Sandton', eligibility: 'Alum only', maxClaims: 2, claimsCount: 0, status: 'Open' },
    { id: 'G-DEMO3', createdAt: iso(3), title: 'Matric maths tutoring (4 sessions)', description: 'For a younger sibling or daughter of an alum. Weekly, after school.', format: 'In-Person', city: 'Harare', eligibility: 'Alum or alum-nominated', maxClaims: 1, claimsCount: 1, status: 'Claimed' },
    { id: 'G-DEMO4', createdAt: iso(4), title: 'UK visa application walkthrough', description: 'I have been through Skilled Worker and Global Talent routes. One hour on Zoom.', format: 'Virtual', city: 'London', eligibility: 'Alum only', maxClaims: 4, claimsCount: 2, status: 'Open' },
    { id: 'G-DEMO5', createdAt: iso(6), title: 'Pitch deck feedback', description: 'Founder-to-founder feedback on your deck and fundraising story.', format: 'Virtual', city: 'Global', eligibility: 'Alum only', maxClaims: 2, claimsCount: 0, status: 'Open' },
  ];
  const wishes = [
    { id: 'W-DEMO1', createdAt: iso(1), description: 'An intro to anyone working in renewable energy finance in Cape Town.', format: 'Virtual', city: 'Global', recipient: 'Alum', contact: 'linkedin.com/in/example' },
    { id: 'W-DEMO2', createdAt: iso(2), description: 'My niece is applying to medical school and would love 20 minutes with a junior doctor.', format: 'Virtual', city: 'Global', recipient: 'Nominee', contact: 'niece.mentor@example.com' },
    { id: 'W-DEMO3', createdAt: iso(5), description: 'Borrow a pram and car seat for a month while family visits.', format: 'In-Person', city: 'Borrowdale', recipient: 'Alum', contact: '+263 77 123 4567' },
  ];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pub = (g) => ({ ...g, spotsLeft: Math.max(0, g.maxClaims - g.claimsCount) });
  return {
    async list() { await wait(500); return { ok: true, gifts: gifts.map(pub), wishes: wishes.slice() }; },
    async post(p) {
      await wait(800);
      if (p.action === 'claim') {
        const g = gifts.find((x) => x.id === p.giftId);
        if (!g) return { ok: false, code: 'NOT_FOUND', error: "We couldn't find that gift. It may have been removed." };
        if (g.claimsCount >= g.maxClaims) return { ok: false, code: 'SOLD_OUT', error: 'Sorry, every spot for this gift has just been claimed.' };
        g.claimsCount++; if (g.claimsCount >= g.maxClaims) g.status = 'Claimed';
        return { ok: true, spotsLeft: g.maxClaims - g.claimsCount, message: `Demo: in the live version, ${p.claimerEmail} would now receive the giver's booking link, and the giver gets your contact details.` };
      }
      if (p.action === 'offerGift') {
        const id = 'G-' + Math.random().toString(36).slice(2, 8).toUpperCase();
        gifts.unshift({ id, createdAt: new Date().toISOString(), title: p.title, description: p.description, format: p.format, city: p.city, eligibility: p.eligibility, maxClaims: p.maxClaims, claimsCount: 0, status: 'Open' });
        return { ok: true, id };
      }
      if (p.action === 'postWish') {
        const id = 'W-' + Math.random().toString(36).slice(2, 8).toUpperCase();
        wishes.unshift({ id, createdAt: new Date().toISOString(), description: p.description, format: p.format, city: p.city, recipient: p.recipient, contact: p.contact });
        return { ok: true, id };
      }
      return { ok: false, error: 'Unknown action.' };
    },
  };
})();

document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();

/* =====================================================================
 *  DEPLOYMENT CHECKLIST
 *
 *  A) Google Apps Script backend (Code.gs)
 *   1. Create a new Google Sheet (e.g. "Pay It Forward Exchange").
 *   2. Extensions → Apps Script. Delete the sample code, paste Code.gs, Save.
 *   3. Edit CONFIG at the top of Code.gs (SITE_URL, EXCHANGE_NAME).
 *   4. Select the `setup` function → Run → approve permissions
 *      (Sheets + send email). This creates Gifts / Wishes / Claims tabs.
 *   5. Deploy → New deployment → type "Web app".
 *        Execute as: Me      Who has access: Anyone
 *      Copy the Web app URL (ends in /exec).
 *   6. After ANY later change to Code.gs: Deploy → Manage deployments →
 *      Edit (pencil) → Version: "New version" → Deploy. The /exec URL
 *      stays the same.
 *   7. Email quota: free Gmail accounts can send ~100 emails/day
 *      (each claim = 2 emails). Workspace accounts get ~1,500/day.
 *
 *  B) GitHub Pages front-end
 *   1. Paste the /exec URL into API_URL at the top of this file.
 *   2. Create a public GitHub repo, upload index.html, styles.css, app.js
 *      and the assets/ folder (crest.png) to the root of the `main` branch.
 *   3. Repo Settings → Pages → Source: "Deploy from a branch" →
 *      Branch: main / (root) → Save.
 *   4. Wait ~1 minute, open https://<user>.github.io/<repo>/ and test:
 *      offer a gift with 1 spot, claim it with a second email, confirm
 *      both emails arrive and the card shows "Claimed".
 *   5. Share the link in the WhatsApp groups.
 *
 *  Moderation (host, optional): in the Sheet, set a row's `status` to
 *  "Hidden" to remove a gift or wish from the boards, or "Fulfilled" on
 *  a wish once it's been granted.
 * ===================================================================== */
