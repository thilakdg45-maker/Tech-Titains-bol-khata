/*
 * Bol Khata — voice conversation and screens.
 *
 * Flow: mic button -> speech recognition (browser, hi-IN / kn-IN / en-IN)
 *   -> BolParser.parse() -> dialogue state machine (ask name / amount /
 *   confirm / choose) -> API -> spoken reply (speechSynthesis).
 */
(function () {
  'use strict';

  const { t, money, nameFor, SPEECH_LOCALE } = window.I18N;
  const P = window.BolParser;
  const $ = (sel) => document.querySelector(sel);
  const BIG_AMOUNT = 5000;
  const LOW_CONFIDENCE = 0.7;

  const state = {
    lang: null,
    data: null,
    pending: null,      // what the app is waiting for: confirm / amount / name / choose / newCustomer / bigAmount / reminders
    listening: false,
    recognition: null,
    view: 'home',
  };
  const L = () => state.lang || 'hi';

  /* ----------------------------- storage ----------------------------- */
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } },
  };
  const QUEUE_KEY = 'bolkhata.queue';
  const queue = () => { try { return JSON.parse(store.get(QUEUE_KEY) || '[]'); } catch (_) { return []; } };
  const setQueue = (q) => store.set(QUEUE_KEY, JSON.stringify(q));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ------------------------------- API ------------------------------- */
  async function api(method, url, body) {
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      const err = new Error('offline'); err.offline = true; throw err;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const err = new Error(data.error || String(res.status)); err.status = res.status; err.data = data; throw err; }
    return data;
  }

  async function refresh() {
    try {
      state.data = await api('GET', '/api/state');
      if (!state.lang && state.data.settings.language) state.lang = state.data.settings.language;
    } catch (_) { /* keep last data while offline */ }
    render();
  }

  async function flushQueue() {
    const q = queue();
    if (!q.length) return;
    const rest = [];
    for (const item of q) {
      try { await api('POST', '/api/transactions', item); } catch (e) { if (e.offline) rest.push(item); }
    }
    setQueue(rest);
    if (rest.length !== q.length) await refresh();
  }
  window.addEventListener('online', flushQueue);
  setInterval(flushQueue, 15000);

  const customers = () => (state.data ? state.data.customers : []);

  /* ------------------------- sounds & haptics ------------------------- */
  let audioCtx = null;
  function tone(freqs, dur) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      let t0 = audioCtx.currentTime;
      freqs.forEach((f) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.15, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        o.connect(g).connect(audioCtx.destination);
        o.start(t0); o.stop(t0 + dur);
        t0 += dur;
      });
    } catch (_) { /* audio not available */ }
  }
  const beep = () => tone([880], 0.12);
  const okTone = () => tone([660, 990], 0.09);
  const softNo = () => tone([392, 300], 0.14);
  const vibrate = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (_) { /* ignore */ } };

  /* --------------------------- text to speech --------------------------- */
  function pickVoice() {
    if (!('speechSynthesis' in window)) return null;
    const loc = SPEECH_LOCALE[L()];
    const voices = speechSynthesis.getVoices();
    return voices.find((v) => v.lang === loc) || voices.find((v) => v.lang && v.lang.replace('_', '-').startsWith(L())) || null;
  }

  function speak(text, opts) {
    const { listenAfter = false } = opts || {};
    showBot(text);
    if (!('speechSynthesis' in window)) { if (listenAfter) startListening(); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/₹/g, ''));
    u.lang = SPEECH_LOCALE[L()];
    const v = pickVoice(); if (v) u.voice = v;
    u.rate = 0.95;
    u.onend = () => { if (listenAfter) startListening(); };
    speechSynthesis.speak(u);
  }

  /* ------------------------- speech recognition ------------------------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function micStatus() {
    if (!SR) return 'unavailable';
    if (!window.isSecureContext) return 'insecure';
    return 'ok';
  }

  function startListening() {
    if (micStatus() !== 'ok') { $('#typeInput').focus(); return; }
    if (state.listening) return;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    const rec = new SR();
    rec.lang = SPEECH_LOCALE[L()];
    rec.interimResults = true;
    rec.maxAlternatives = 3;   // used to recover from mishearing
    rec.continuous = false;    // stops by itself after a short silence
    let handled = false;

    rec.onstart = () => { state.listening = true; beep(); renderMic(); };
    rec.onresult = (e) => {
      const res = e.results[e.results.length - 1];
      const alts = Array.from(res).map((a) => ({ text: a.transcript.trim(), confidence: a.confidence }));
      showUser(alts[0].text, !res.isFinal);
      if (res.isFinal && !handled) { handled = true; handleSpeech(alts, 'voice'); }
    };
    rec.onerror = (e) => {
      state.listening = false; renderMic();
      if (e.error === 'no-speech' || e.error === 'audio-capture') { vibrate(80); speak(t(L(), 'notClear')); }
      else if (e.error === 'not-allowed' || e.error === 'service-not-allowed') showBanner(t(L(), 'micUnavailable'));
      else if (e.error === 'network') showBanner(t(L(), 'offlineSaved'));
    };
    rec.onend = () => { state.listening = false; renderMic(); };
    state.recognition = rec;
    try { rec.start(); } catch (_) { state.listening = false; renderMic(); }
  }

  function stopListening() {
    if (state.recognition) try { state.recognition.stop(); } catch (_) { /* already stopped */ }
  }

  /* ------------------------- understanding input ------------------------- */
  async function handleSpeech(alts, via) {
    alts = (alts || []).filter((a) => a.text);
    if (!alts.length) { vibrate(80); speak(t(L(), 'notClear')); return; }
    if (state.pending) { handleReply(alts[0].text, alts, via); return; }

    // Try every alternative the recogniser heard; take the first that makes sense.
    for (const a of alts) {
      const p = P.parse(a.text, customers());
      if (p.intent) {
        p.asrConfidence = a.confidence > 0 ? a.confidence : 0.9; // some phones report 0 = unknown
        p.via = via;
        runIntent(p);
        return;
      }
    }
    await notUnderstood(alts[0].text, via);
  }

  async function notUnderstood(text, via) {
    if (state.data && state.data.config.aiKeySet) {
      try {
        const { result } = await api('POST', '/api/ai-parse', { text });
        if (result && result.intent) {
          const match = result.customer_name
            ? P.resolveCustomer(P.tokenize(result.customer_name), customers(), [])
            : { status: 'none' };
          runIntent({ intent: result.intent, amount: result.amount, match, text, via, confidence: result.confidence || 0.6, asrConfidence: 1 });
          return;
        }
      } catch (_) { /* fall through to the quiet "not understood" */ }
    }
    // Probably customer chatter picked up by the mic: stay quiet, just a soft tone and an on-screen hint.
    softNo(); vibrate([40, 60, 40]);
    showBot(t(L(), 'notUnderstood'), true);
  }

  function runIntent(p) {
    const action = {
      intent: p.intent, amount: p.amount, match: p.match, text: p.text, via: p.via,
      confidence: Math.min(p.confidence || 0, p.asrConfidence || 1),
    };
    switch (p.intent) {
      case 'ADD_CREDIT':
      case 'ADD_PAYMENT': return continueEntry(action);
      case 'CHECK_BALANCE': return continueBalance(action);
      case 'WEEKLY_SUMMARY': return doSummary();
      case 'SEND_REMINDERS': return askReminders();
      case 'UNDO': return doUndo();
      default: return notUnderstood(p.text, p.via);
    }
  }

  function ask(pending, text) {
    state.pending = pending;
    renderPending();
    speak(text, { listenAfter: true });
  }

  function clearPending() { state.pending = null; renderPending(); }

  // Returns true if the customer is known; otherwise asks the right question.
  function ensureCustomer(a) {
    if (a.customer) return true;
    const m = a.match || { status: 'none' };
    if (m.status === 'match') { a.customer = m.customer; return true; }
    if (m.status === 'ambiguous') {
      ask({ kind: 'choose', options: m.options, action: a },
        t(L(), 'which', { options: m.options.map((o) => nameFor(o, L())).join(t(L(), 'or')) }));
    } else if (m.status === 'new' && a.intent !== 'CHECK_BALANCE') {
      ask({ kind: 'newCustomer', name: m.displayName, spoken: m.spokenName, action: a }, t(L(), 'newCustomer', { name: m.spokenName }));
    } else if (m.status === 'new') {
      speak(t(L(), 'balanceZero', { name: m.spokenName }));
    } else {
      ask({ kind: 'name', action: a }, t(L(), 'askName'));
    }
    return false;
  }

  function resume(a) { return a.intent === 'CHECK_BALANCE' ? continueBalance(a) : continueEntry(a); }

  function continueEntry(a) {
    if (!ensureCustomer(a)) return;
    if (!a.amount) { ask({ kind: 'amount', action: a }, t(L(), 'askAmount')); return; }
    if (a.amount > BIG_AMOUNT && !a.bigOk) {
      ask({ kind: 'bigAmount', action: a }, t(L(), 'bigAmount', { amt: money(a.amount) }));
      return;
    }
    // Credit is always read back. Payments are saved directly unless we are unsure what we heard.
    const needsConfirm = a.intent === 'ADD_CREDIT' || a.confidence < LOW_CONFIDENCE;
    if (needsConfirm && !a.confirmed) {
      const key = a.intent === 'ADD_CREDIT' ? 'confirmCredit' : 'confirmPayment';
      ask({ kind: 'confirm', action: a }, t(L(), key, { name: nameFor(a.customer, L()), amt: money(a.amount) }));
      return;
    }
    saveEntry(a);
  }

  async function saveEntry(a) {
    clearPending();
    const body = {
      customerId: a.customer.id,
      type: a.intent === 'ADD_CREDIT' ? 'credit' : 'payment',
      amount: a.amount,
      rawTranscript: a.text || '',
      clientId: uid(),
      via: a.via,
      timestamp: Date.now(),
      _name: a.customer.name,
    };
    try {
      const r = await api('POST', '/api/transactions', body);
      okTone();
      await refresh();
      speak(t(L(), body.type === 'credit' ? 'savedCredit' : 'savedPayment', {
        name: nameFor(r.customer, L()), amt: money(a.amount), bal: money(r.customer.balance),
      }));
    } catch (e) {
      if (e.offline) {
        setQueue([...queue(), body]);
        renderRecent();
        speak(t(L(), 'offlineSaved'));
      } else {
        speak(e.message);
      }
    }
  }

  async function createCustomer(name, spoken) {
    const aliases = spoken && spoken !== name ? [spoken] : [];
    const r = await api('POST', '/api/customers', { name, aliases });
    await refresh();
    return r.customer;
  }

  function continueBalance(a) {
    if (!ensureCustomer(a)) return;
    clearPending();
    const c = customers().find((x) => x.id === a.customer.id) || a.customer;
    const name = nameFor(c, L());
    if (!c.balance) { speak(t(L(), 'balanceZero', { name })); return; }
    let text = t(L(), 'balance', { name, bal: money(c.balance) });
    if (c.lastCreditAt) {
      const days = Math.floor((Date.now() - c.lastCreditAt) / 86400000);
      text += days === 0 ? t(L(), 'lastCreditToday') : t(L(), 'lastCredit', { days });
    }
    speak(text);
  }

  async function doSummary() {
    clearPending();
    try {
      const s = await api('GET', '/api/summary?days=7');
      let text = t(L(), 'summary', { credit: money(s.credit), paid: money(s.paid) });
      if (s.top) text += t(L(), 'summaryTop', { name: nameFor(s.top, L()), bal: money(s.top.balance) });
      speak(text);
    } catch (_) { speak(t(L(), 'offlineSaved')); }
  }

  async function askReminders() {
    try {
      const list = await api('GET', '/api/reminders?olderThanDays=7');
      if (!list.length) { clearPending(); speak(t(L(), 'reminderNone')); return; }
      ask({ kind: 'reminders', list }, t(L(), 'reminderAsk', { n: list.length }));
    } catch (_) { speak(t(L(), 'offlineSaved')); }
  }

  function showReminders(list) {
    state.pending = null;
    const shop = (state.data && state.data.settings.shopName) || 'Bol Khata';
    const box = $('#pendingBox');
    box.innerHTML = '';
    box.hidden = false;
    list.forEach((c) => {
      const msg = t(L(), 'reminderMsg', { name: nameFor(c, L()), bal: money(c.balance), shop });
      const a = document.createElement('a');
      a.className = 'btn whatsapp';
      a.target = '_blank'; a.rel = 'noopener';
      a.href = 'https://wa.me/' + (c.phone ? '91' + c.phone : '') + '?text=' + encodeURIComponent(msg);
      a.innerHTML = '<span>💬 ' + esc(nameFor(c, L())) + '</span><strong>₹' + money(c.balance) + '</strong>';
      a.addEventListener('click', () => a.classList.add('sent'));
      box.appendChild(a);
    });
    const done = document.createElement('button');
    done.className = 'btn ghost'; done.textContent = t(L(), 'close');
    done.onclick = () => { box.hidden = true; box.innerHTML = ''; };
    box.appendChild(done);
    speak(t(L(), 'reminderReady'));
  }

  async function doUndo() {
    clearPending();
    const q = queue();
    if (q.length) { // an entry still waiting for internet is removed first
      const last = q.pop(); setQueue(q); renderRecent();
      speak(t(L(), 'undoDone', { name: last._name, amt: money(last.amount) }));
      return;
    }
    try {
      const r = await api('POST', '/api/undo');
      if (!r.removed) { speak(t(L(), 'undoNone')); return; }
      await refresh();
      speak(t(L(), 'undoDone', { name: nameFor(r.customer, L()), amt: money(r.removed.amount) }));
    } catch (_) { speak(t(L(), 'offlineSaved')); }
  }

  /* ---------------------- answers to the app's questions ---------------------- */
  async function handleReply(text, alts, via) {
    const p = state.pending;
    const yn = P.detectYesNo(text);
    const reask = () => ask(p, state.lastQuestion || t(L(), 'retry'));

    switch (p.kind) {
      case 'confirm':
        if (yn === 'yes') { p.action.confirmed = true; saveEntry(p.action); return; }
        if (yn === 'no') { clearPending(); speak(t(L(), 'retry'), { listenAfter: true }); return; }
        break;
      case 'bigAmount':
        if (yn === 'yes') { p.action.bigOk = true; p.action.confirmed = true; clearPending(); continueEntry(p.action); return; }
        if (yn === 'no') { p.action.amount = null; ask({ kind: 'amount', action: p.action }, t(L(), 'askAmount')); return; }
        break;
      case 'amount': {
        const amt = P.parseAmountOnly(text);
        if (amt) { p.action.amount = amt; clearPending(); continueEntry(p.action); return; }
        if (yn === 'no') { clearPending(); speak(t(L(), 'cancelled')); return; }
        break;
      }
      case 'name': {
        const m = P.resolveCustomer(P.tokenize(text), customers(), []);
        if (m.status !== 'none') { p.action.match = m; clearPending(); resume(p.action); return; }
        break;
      }
      case 'choose': {
        const c = P.detectChoice(text, p.options);
        if (c) { p.action.customer = c; clearPending(); resume(p.action); return; }
        if (yn === 'no') { clearPending(); speak(t(L(), 'cancelled')); return; }
        break;
      }
      case 'newCustomer':
        if (yn === 'yes') {
          clearPending();
          try { p.action.customer = await createCustomer(p.name, p.spoken); continueEntry(p.action); }
          catch (_) { speak(t(L(), 'offlineSaved')); }
          return;
        }
        if (yn === 'no') { clearPending(); speak(t(L(), 'cancelled')); return; }
        break;
      case 'reminders':
        if (yn === 'yes') { showReminders(p.list); return; }
        if (yn === 'no') { clearPending(); speak(t(L(), 'cancelled')); return; }
        break;
      default: break;
    }

    // Not an answer to the question: maybe the shopkeeper started a new command.
    const fresh = P.parse(text, customers());
    if (fresh.intent && fresh.confidence >= 0.7) {
      clearPending();
      fresh.asrConfidence = (alts && alts[0] && alts[0].confidence) || 1; fresh.via = via;
      runIntent(fresh);
      return;
    }
    vibrate(80);
    reask();
  }

  /* ------------------------------- rendering ------------------------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function relDay(ts) {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const days = Math.ceil((d0.getTime() - ts) / 86400000);
    const time = new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    if (ts >= d0.getTime()) return t(L(), 'today') + ', ' + time;
    if (days <= 1) return t(L(), 'yesterday') + ', ' + time;
    return t(L(), 'daysAgo', { days });
  }

  function showBot(text, isHint) {
    if (!isHint) state.lastQuestion = text;
    const el = $('#botText');
    el.textContent = text;
    el.parentElement.classList.toggle('hint', Boolean(isHint));
    el.parentElement.classList.remove('pop'); void el.parentElement.offsetWidth; el.parentElement.classList.add('pop');
  }

  function showUser(text, interim) {
    const el = $('#userText');
    el.textContent = text;
    el.parentElement.hidden = !text;
    el.classList.toggle('interim', Boolean(interim));
  }

  function showBanner(text) {
    const b = $('#banner');
    b.textContent = text; b.hidden = !text;
  }

  function renderMic() {
    const btn = $('#micBtn');
    btn.classList.toggle('listening', state.listening);
    $('#micLabel').textContent = state.listening ? t(L(), 'listening') : t(L(), 'tapToSpeak');
  }

  function renderPending() {
    const box = $('#pendingBox');
    const p = state.pending;
    box.innerHTML = '';
    if (!p) { box.hidden = true; return; }
    box.hidden = false;
    const addBtn = (label, cls, fn) => {
      const b = document.createElement('button');
      b.className = 'btn ' + cls; b.innerHTML = label; b.onclick = fn;
      box.appendChild(b);
    };
    if (p.kind === 'choose') {
      p.options.forEach((o) => addBtn('👤 ' + esc(o.name), 'choice', () => { stopListening(); p.action.customer = o; clearPending(); resume(p.action); }));
      addBtn('✕ ' + t(L(), 'no'), 'no', () => { stopListening(); handleReply('no', null, 'tap'); });
    } else if (p.kind !== 'amount' && p.kind !== 'name') {
      addBtn('✓ ' + t(L(), 'yes'), 'yes', () => { stopListening(); handleReply('yes', null, 'tap'); });
      addBtn('✕ ' + t(L(), 'no'), 'no', () => { stopListening(); handleReply('no', null, 'tap'); });
    }
    if (p.kind === 'confirm' || p.kind === 'bigAmount') {
      const a = p.action;
      const card = document.createElement('div');
      card.className = 'draft ' + (a.intent === 'ADD_CREDIT' ? 'credit' : 'payment');
      card.innerHTML = '<span>' + esc(nameFor(a.customer, L())) + '</span><span>₹' + money(a.amount) + '</span><span>' +
        esc(t(L(), a.intent === 'ADD_CREDIT' ? 'credit' : 'payment')) + '</span>';
      box.prepend(card);
    }
  }

  function txCard(tx, name, pending) {
    const li = document.createElement('li');
    li.className = 'tx ' + tx.type + (pending ? ' pending' : '');
    const label = t(L(), tx.type === 'credit' ? 'credit' : 'payment');
    li.innerHTML =
      '<div class="tx-main"><span class="tx-name">' + esc(name) + '</span>' +
      '<span class="tx-meta">' + esc(label) + ' · ' + esc(relDay(tx.timestamp)) +
      (pending ? ' · <b class="badge">' + esc(t(L(), 'pending')) + '</b>' : '') + '</span></div>' +
      '<span class="tx-amt">' + (tx.type === 'credit' ? '+' : '−') + '₹' + money(tx.amount) + '</span>';
    const sp = document.createElement('button');
    sp.className = 'speaker'; sp.setAttribute('aria-label', 'Read aloud'); sp.textContent = '🔊';
    sp.onclick = () => speak(name + ', ' + money(tx.amount) + ' ' + label + ', ' + relDay(tx.timestamp));
    li.appendChild(sp);
    return li;
  }

  function renderRecent() {
    const ul = $('#recentList');
    ul.innerHTML = '';
    const byId = Object.fromEntries(customers().map((c) => [c.id, c]));
    queue().slice().reverse().forEach((q) => ul.appendChild(txCard(q, q._name, true)));
    (state.data ? state.data.transactions : []).slice(0, 5).forEach((tx) => {
      const c = byId[tx.customerId];
      ul.appendChild(txCard(tx, c ? nameFor(c, L()) : '?', false));
    });
  }

  function renderCustomers() {
    const ul = $('#customerList');
    ul.innerHTML = '';
    customers().forEach((c) => {
      const li = document.createElement('li');
      li.className = 'cust' + (c.balance > 0 ? ' due' : '');
      li.innerHTML = '<span class="avatar">' + esc(c.name.charAt(0)) + '</span>' +
        '<span class="cust-name">' + esc(nameFor(c, L())) + (nameFor(c, L()) !== c.name ? '<small>' + esc(c.name) + '</small>' : '') + '</span>' +
        '<span class="cust-bal">₹' + money(c.balance) + '</span>';
      li.onclick = () => openHistory(c.id);
      ul.appendChild(li);
    });
  }

  async function openHistory(id) {
    try {
      const { customer, history } = await api('GET', '/api/customers/' + id);
      $('#histTitle').textContent = nameFor(customer, L()) + ' · ' + t(L(), 'owes') + ' ₹' + money(customer.balance);
      const ul = $('#histList'); ul.innerHTML = '';
      history.forEach((tx) => ul.appendChild(txCard(tx, nameFor(customer, L()), false)));
      $('#histModal').hidden = false;
      const days = customer.lastCreditAt ? Math.floor((Date.now() - customer.lastCreditAt) / 86400000) : null;
      let text = customer.balance ? t(L(), 'balance', { name: nameFor(customer, L()), bal: money(customer.balance) }) : t(L(), 'balanceZero', { name: nameFor(customer, L()) });
      if (customer.balance && days !== null) text += days === 0 ? t(L(), 'lastCreditToday') : t(L(), 'lastCredit', { days });
      speak(text);
    } catch (_) { /* offline */ }
  }

  function renderTryLines() {
    const box = $('#tryLines');
    box.innerHTML = '';
    t(L(), 'tryLines').forEach((line) => {
      const b = document.createElement('button');
      b.className = 'chip'; b.textContent = '“' + line + '”';
      b.onclick = () => { showUser(line); handleSpeech([{ text: line, confidence: 1 }], 'text'); };
      box.appendChild(b);
    });
  }

  function renderStaticText() {
    document.documentElement.lang = L();
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(L(), el.dataset.t); });
    $('#typeInput').placeholder = t(L(), 'typePlaceholder');
    $('#langSelect').value = L();
  }

  function render() {
    if (!state.lang) { $('#setup').hidden = false; return; }
    $('#setup').hidden = true;
    renderStaticText();
    if (state.data) {
      $('#shopName').textContent = state.data.settings.shopName;
      $('#todayCredit').textContent = '₹' + money(state.data.today.credit);
      $('#todayPaid').textContent = '₹' + money(state.data.today.paid);
      $('#aiStatus').textContent = state.data.config.aiKeySet
        ? 'AI fallback: on'
        : 'AI fallback: key not set — built-in offline parser is active';
    }
    const mic = micStatus();
    if (mic === 'unavailable') showBanner(t(L(), 'micUnavailable'));
    else if (mic === 'insecure') showBanner(t(L(), 'micInsecure'));
    renderMic();
    renderRecent();
    renderCustomers();
    renderTryLines();
    $('#homeView').hidden = state.view !== 'home';
    $('#customersView').hidden = state.view !== 'customers';
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
  }

  /* ------------------------------- events ------------------------------- */
  async function chooseLanguage(lang) {
    state.lang = lang;
    store.set('bolkhata.lang', lang);
    const shopName = $('#shopInput').value.trim();
    try { await api('POST', '/api/settings', { language: lang, shopName: shopName || undefined }); } catch (_) { /* offline */ }
    await refresh();
    speak(t(lang, 'welcome'));
  }

  function bind() {
    document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => chooseLanguage(b.dataset.lang)));
    $('#langSelect').addEventListener('change', (e) => chooseLanguage(e.target.value));
    $('#micBtn').addEventListener('click', () => (state.listening ? stopListening() : startListening()));
    $('#replayBtn').addEventListener('click', () => speak($('#botText').textContent));
    $('#typeForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#typeInput').value.trim();
      if (!v) return;
      $('#typeInput').value = '';
      showUser(v);
      handleSpeech([{ text: v, confidence: 1 }], 'text');
    });
    document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => { state.view = b.dataset.view; render(); }));
    $('#histClose').addEventListener('click', () => { $('#histModal').hidden = true; });
    $('#undoBtn').addEventListener('click', doUndo);
    $('#resetBtn').addEventListener('click', async () => {
      setQueue([]);
      try { state.data = await api('POST', '/api/reset-demo'); } catch (_) { /* offline */ }
      render();
    });
    // Voices load asynchronously in Chrome.
    if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => {};
  }

  async function init() {
    state.lang = store.get('bolkhata.lang');
    bind();
    await refresh();
    flushQueue();
    if (state.lang) showBot(t(L(), 'welcome'));
  }

  // Exposed for debugging and demos in the browser console.
  window.BolKhata = { state, handleSpeech, speak };
  document.addEventListener('DOMContentLoaded', init);
})();
