/*
 * Bol Khata — speech understanding for a voice-first credit ledger.
 *
 * Turns what a shopkeeper says (Hindi, Kannada, English or any mix, in Latin,
 * Devanagari or Kannada script) into a structured action:
 *   { intent, amount, customer match, confidence }
 *
 * Runs fully offline in the browser and in Node (used by the tests), so the
 * app works without any API key.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BolParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * 1. Transliteration: Devanagari / Kannada  ->  rough Latin
   * ------------------------------------------------------------------ */
  const CONS = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
    'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
    'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ऱ': 'r', 'ल': 'l', 'ळ': 'l',
    'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
    'क़': 'k', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f', 'य़': 'y'
  };
  const NUKTA_FORM = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f' };
  const VOWELS = {
    'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai',
    'ओ': 'o', 'औ': 'au', 'ऎ': 'e', 'ऒ': 'o', 'ऍ': 'e', 'ऑ': 'o'
  };
  const MATRAS = {
    'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
    'ॆ': 'e', 'ॊ': 'o', 'ॅ': 'e', 'ॉ': 'o'
  };
  const VIRAMA = '्', NUKTA = '़', ANUSVARA = 'ं', CHANDRABINDU = 'ँ', VISARGA = 'ः';

  // Kannada (U+0C80..) has the same layout as Devanagari (U+0900..),
  // so one table covers both scripts.
  function kannadaToDevanagari(ch) {
    const c = ch.codePointAt(0);
    return c >= 0x0C80 && c <= 0x0CFF ? String.fromCodePoint(c - 0x380) : ch;
  }

  function transliterateWord(word) {
    let isKannada = false;
    let src = '';
    for (const ch of word) {
      const c = ch.codePointAt(0);
      if (c >= 0x0C80 && c <= 0x0CFF) isKannada = true;
      src += kannadaToDevanagari(ch);
    }
    let out = '';
    let pendingA = false; // inherent vowel of the last consonant
    let lastCons = null;
    let consCount = 0;
    const flushA = () => { if (pendingA) { out += 'a'; pendingA = false; } };

    for (const ch of src) {
      const code = ch.codePointAt(0);
      if (CONS[ch] !== undefined) {
        flushA();
        out += CONS[ch];
        pendingA = true; lastCons = ch; consCount++;
      } else if (ch === NUKTA) {
        if (lastCons && NUKTA_FORM[lastCons]) {
          out = out.slice(0, out.length - CONS[lastCons].length) + NUKTA_FORM[lastCons];
        }
      } else if (MATRAS[ch] !== undefined) {
        out += MATRAS[ch]; pendingA = false;
      } else if (ch === VIRAMA) {
        pendingA = false;
      } else if (ch === ANUSVARA || ch === CHANDRABINDU) {
        flushA(); out += 'n';
      } else if (ch === VISARGA) {
        flushA(); out += 'h';
      } else if (VOWELS[ch] !== undefined) {
        flushA(); out += VOWELS[ch];
      } else if (code >= 0x0966 && code <= 0x096F) {
        flushA(); out += String(code - 0x0966);
      } else {
        flushA(); out += ch;
      }
    }
    // Hindi drops the final inherent vowel ("रमेश" -> ramesh); Kannada keeps it.
    if (pendingA && (isKannada || consCount <= 1)) out += 'a';
    return out;
  }

  function transliterate(text) {
    return String(text || '').split(/(\s+)/).map(transliterateWord).join('');
  }

  /* ------------------------------------------------------------------ *
   * 2. Phonetic normalisation so spellings and scripts compare equal
   *    ("udhaar", "udhar", "उधार" -> "udar")
   * ------------------------------------------------------------------ */
  const PHONETIC_RULES = [
    [/chh/g, 'c'], [/ch/g, 'c'], [/sh/g, 's'], [/ph/g, 'f'], [/kh/g, 'k'], [/gh/g, 'g'],
    [/jh/g, 'j'], [/th/g, 't'], [/dh/g, 'd'], [/bh/g, 'b'], [/rh/g, 'r'], [/z/g, 'j'], [/w/g, 'v'],
    [/q/g, 'k'], [/x/g, 'ks'], [/ck/g, 'k'], [/aa+/g, 'a'], [/ee+/g, 'i'], [/ii+/g, 'i'],
    [/oo+/g, 'u'], [/uu+/g, 'u'], [/ou/g, 'u'], [/([b-df-hj-np-tv-z])\1+/g, '$1']
  ];

  function normalize(word) {
    let s = transliterate(word).toLowerCase();
    s = s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9.]/g, '');
    for (const [re, rep] of PHONETIC_RULES) s = s.replace(re, rep);
    return s;
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  function similarity(a, b) {
    if (!a || !b) return 0;
    return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  }

  /* ------------------------------------------------------------------ *
   * 3. Tokenising
   * ------------------------------------------------------------------ */
  function cleanText(text) {
    return String(text || '')
      .replace(/[​-‍﻿]/g, '')        // zero-width joiners from Kannada keyboards / ASR
      .replace(/(\d),(?=\d)/g, '$1')                  // 2,500 -> 2500
      .replace(/₹/g, ' ')
      .replace(/\b(rs|inr)\.?\s*(?=\d)/gi, ' ')       // Rs.250 -> 250
      .replace(/(\d)\s*(rs|\/-)(?=\s|$)/gi, '$1 ')    // 250rs, 250/- -> 250
      .replace(/(\d)k\b/gi, '$1000');                 // 2k -> 2000
  }

  function tokenize(text) {
    return cleanText(text)
      .split(/[\s,!?।॥;:"“”‘’()\[\]{}\-–—/]+|'(?=\s|$)|(?<=\D)\.(?=\s|$)/)
      .map((t) => t.replace(/^'+|'+$/g, '').replace(/\.$/, ''))
      .filter(Boolean)
      .map((raw) => ({ raw, norm: normalize(raw) }));
  }

  const buildSet = (words) => new Set(words.map(normalize));

  /* ------------------------------------------------------------------ *
   * 4. Numbers: digits, Hindi / English / Kannada number words,
   *    "dhai sau", "saade teen sau", "two fifty", "ಇನ್ನೂರ ಐವತ್ತು"
   * ------------------------------------------------------------------ */
  const NUMBER_WORDS = {};
  const addNums = (value, words) => words.forEach((w) => { NUMBER_WORDS[normalize(w)] = value; });
  addNums(1, ['ek', 'एक', 'one', 'ondu', 'ಒಂದು']);
  addNums(2, ['do', 'दो', 'two', 'eradu', 'ಎರಡು']);
  addNums(3, ['teen', 'तीन', 'three', 'mooru', 'ಮೂರು']);
  addNums(4, ['char', 'chaar', 'चार', 'four', 'naalku', 'ನಾಲ್ಕು']);
  addNums(5, ['paanch', 'panch', 'पांच', 'पाँच', 'five', 'aidu', 'ಐದು']);
  addNums(6, ['chhe', 'chhah', 'che', 'छह', 'छः', 'six', 'aaru', 'ಆರು']);
  addNums(7, ['saat', 'सात', 'seven', 'elu', 'ಏಳು']);
  addNums(8, ['aath', 'आठ', 'eight', 'entu', 'ಎಂಟು']);
  addNums(9, ['nau', 'नौ', 'nine', 'ombattu', 'ಒಂಬತ್ತು']);
  addNums(10, ['das', 'दस', 'ten', 'hattu', 'ಹತ್ತು']);
  addNums(11, ['gyarah', 'ग्यारह', 'eleven']);
  addNums(12, ['barah', 'बारह', 'twelve']);
  addNums(15, ['pandrah', 'पंद्रह', 'fifteen', 'hadinaidu', 'ಹದಿನೈದು']);
  addNums(20, ['bees', 'बीस', 'twenty', 'ippattu', 'ಇಪ್ಪತ್ತು']);
  addNums(25, ['pachchis', 'pachis', 'पच्चीस', 'twentyfive', 'ippattaidu', 'ಇಪ್ಪತ್ತೈದು']);
  addNums(30, ['tees', 'तीस', 'thirty', 'muvattu', 'ಮೂವತ್ತು']);
  addNums(40, ['chalis', 'chaalis', 'चालीस', 'forty', 'nalavattu', 'ನಲವತ್ತು']);
  addNums(50, ['pachas', 'pachaas', 'पचास', 'fifty', 'aivattu', 'ಐವತ್ತು']);
  addNums(60, ['saath', 'साठ', 'sixty', 'aravattu', 'ಅರವತ್ತು']);
  addNums(70, ['sattar', 'सत्तर', 'seventy', 'eppattu', 'ಎಪ್ಪತ್ತು']);
  addNums(75, ['pachhattar', 'पचहत्तर', 'seventyfive']);
  addNums(80, ['assi', 'अस्सी', 'eighty', 'embattu', 'ಎಂಬತ್ತು']);
  addNums(90, ['nabbe', 'नब्बे', 'ninety', 'tombattu', 'ತೊಂಬತ್ತು']);
  addNums(200, ['innooru', 'ಇನ್ನೂರು', 'ಇನ್ನೂರ']);
  addNums(300, ['munnooru', 'ಮುನ್ನೂರು', 'ಮುನ್ನೂರ']);
  addNums(400, ['naanooru', 'ನಾನೂರು', 'ನಾನೂರ']);
  addNums(500, ['ainooru', 'ಐನೂರು', 'ಐನೂರ']);

  const MULTIPLIERS = {};
  [['sau', 100], ['सौ', 100], ['hundred', 100], ['nooru', 100], ['ನೂರು', 100], ['ನೂರ', 100],
    ['hazaar', 1000], ['hazar', 1000], ['हज़ार', 1000], ['हजार', 1000], ['thousand', 1000],
    ['saavira', 1000], ['ಸಾವಿರ', 1000], ['lakh', 100000], ['लाख', 100000], ['ಲಕ್ಷ', 100000]]
    .forEach(([w, v]) => { MULTIPLIERS[normalize(w)] = v; });

  const FRACTIONS = {};
  [['dedh', 1.5], ['डेढ़', 1.5], ['dhai', 2.5], ['dhaai', 2.5], ['ढाई', 2.5], ['sava', 1.25], ['सवा', 1.25]]
    .forEach(([w, v]) => { FRACTIONS[normalize(w)] = v; });
  const HALF_MORE = buildSet(['saade', 'sade', 'साढ़े', 'साढे']);
  const CURRENCY = buildSet(['rupaye', 'rupay', 'rupaya', 'rupees', 'rupee', 'rs', 'रुपये', 'रुपए', 'रुपया', 'ರೂಪಾಯಿ', 'rupayi']);
  // "likh do" / "de do" — here "do" is a verb, not the number two.
  const VERB_BEFORE_DO = buildSet(['likh', 'de', 'kar', 'bhej', 'bata', 'hata', 'chhod', 'लिख', 'दे', 'कर', 'भेज', 'बता', 'हटा']);

  function extractAmount(tokens) {
    const candidates = []; // { value, start, end, fromDigits, nearCurrency }
    let total = 0, cur = 0, start = -1, halfMore = false, prevSmall = false;

    const flush = (end) => {
      if (start >= 0) {
        const value = Math.round(total + cur);
        if (value > 0) candidates.push({ value, start, end, fromDigits: false });
      }
      total = 0; cur = 0; start = -1; halfMore = false; prevSmall = false;
    };

    tokens.forEach((tok, i) => {
      const n = tok.norm;
      const digit = n.match(/^(\d+(?:\.\d+)?)$/);
      if (digit) {
        flush(i - 1);
        let value = parseFloat(digit[1]);
        const next = tokens[i + 1];
        if (next && MULTIPLIERS[next.norm]) value *= MULTIPLIERS[next.norm];
        candidates.push({ value: Math.round(value), start: i, end: next && MULTIPLIERS[next.norm] ? i + 1 : i, fromDigits: true });
        return;
      }
      if (FRACTIONS[n] !== undefined) {
        if (start < 0) start = i;
        cur += FRACTIONS[n]; prevSmall = false; return;
      }
      if (HALF_MORE.has(n)) {
        if (start < 0) start = i;
        halfMore = true; return;
      }
      if (NUMBER_WORDS[n] !== undefined) {
        if (n === normalize('do') && i > 0 && VERB_BEFORE_DO.has(tokens[i - 1].norm)) { flush(i - 1); return; }
        if (start < 0) start = i;
        let v = NUMBER_WORDS[n];
        if (halfMore) { v += 0.5; halfMore = false; }
        // "two fifty" = 250 (colloquial English / Hinglish shop talk)
        if (prevSmall && cur < 10 && v >= 10 && v < 100) cur = cur * 100 + v;
        else cur += v;
        prevSmall = v < 10;
        return;
      }
      if (MULTIPLIERS[n] !== undefined && start >= 0) {
        const m = MULTIPLIERS[n];
        if (m === 100) cur = (cur || 1) * 100;
        else { total += (cur || 1) * m; cur = 0; }
        prevSmall = false;
        return;
      }
      flush(i - 1);
    });
    flush(tokens.length - 1);

    if (!candidates.length) return null;
    candidates.forEach((c) => {
      const after = tokens[c.end + 1];
      const before = tokens[c.start - 1];
      c.nearCurrency = Boolean((after && CURRENCY.has(after.norm)) || (before && CURRENCY.has(before.norm)));
    });
    // Prefer: next to "rupaye" > written in digits > largest value.
    candidates.sort((a, b) =>
      (b.nearCurrency - a.nearCurrency) || (b.fromDigits - a.fromDigits) || (b.value - a.value));
    const best = candidates[0];
    const used = [];
    for (let i = best.start; i <= best.end; i++) used.push(i);
    return { value: best.value, used };
  }

  /* ------------------------------------------------------------------ *
   * 5. Intents
   * ------------------------------------------------------------------ */
  const KW = {
    creditStrong: buildSet(['udhaar', 'udhar', 'udhari', 'udhaari', 'उधार', 'उधारी', 'credit', 'khata', 'khaate', 'khate',
      'खाते', 'खाता', 'saala', 'sala', 'ಸಾಲ', 'ಸಾಲವಾಗಿ', 'borrowed']),
    creditWeak: buildSet(['liya', 'liye', 'li', 'le', 'gaya', 'लिया', 'लिए', 'ली', 'ले', 'took', 'take', 'taken',
      'tegedukonda', 'tegedukondaru', 'ತೆಗೆದುಕೊಂಡ', 'ತೆಗೆದುಕೊಂಡರು', 'ತಗೊಂಡ', 'ತಗೊಂಡರು', 'likh', 'लिख', 'write', 'add']),
    paymentStrong: buildSet(['wapas', 'vapas', 'vaapas', 'वापस', 'jama', 'जमा', 'paid', 'pay', 'payment', 'returned',
      'chukaya', 'chukaye', 'चुकाया', 'चुकाए', 'mile', 'mila', 'मिले', 'मिला', 'received', 'got', 'ವಾಪಸ್', 'ವಾಪಸ್ಸು',
      'bantu', 'ಬಂತು', 'ಕಟ್ಟಿದರು', 'kattidaru']),
    paymentWeak: buildSet(['diye', 'diya', 'di', 'दिए', 'दिये', 'दिया', 'दी', 'gave', 'give', 'kottaru', 'kotta', 'ಕೊಟ್ಟರು', 'ಕೊಟ್ಟ']),
    balance: buildSet(['baaki', 'baki', 'baqi', 'बाकी', 'बाक़ी', 'kitna', 'kitne', 'कितना', 'कितने', 'balance', 'owe',
      'owes', 'due', 'dues', 'pending', 'ಬಾಕಿ', 'eshtu', 'ಎಷ್ಟು', 'outstanding']),
    summary: buildSet(['hisaab', 'hisab', 'हिसाब', 'summary', 'report', 'hafte', 'hafta', 'हफ्ते', 'हफ़्ते', 'हफ्ता',
      'week', 'weekly', 'total', 'टोटल', 'lekka', 'ಲೆಕ್ಕ', 'vaara', 'ವಾರ', 'ವಾರದ']),
    reminder: buildSet(['reminder', 'reminders', 'remind', 'रिमाइंडर', 'yaad', 'याद', 'ರಿಮೈಂಡರ್', 'sandesh', 'whatsapp',
      'व्हाट्सएप', 'ವಾಟ್ಸಾಪ್', 'message', 'मैसेज']),
    undo: buildSet(['undo', 'galti', 'गलती', 'ग़लती', 'cancel', 'कैंसल', 'hatao', 'हटाओ', 'mitao', 'मिटाओ', 'delete',
      'mistake', 'wrong', 'tappu', 'ತಪ್ಪು', 'ತಪ್ಪಾಯಿತು', 'tappayitu', 'galat', 'गलत']),
    yes: buildSet(['haan', 'han', 'haa', 'ha', 'hanji', 'हाँ', 'हां', 'हा', 'जी', 'yes', 'yeah', 'yep', 'ok', 'okay',
      'sahi', 'सही', 'theek', 'thik', 'ठीक', 'correct', 'right', 'houdu', 'haudu', 'howdu', 'ಹೌದು', 'sari', 'ಸರಿ', 'hu', 'ಹೂ', 'pakka', 'पक्का']),
    no: buildSet(['nahi', 'nahin', 'nai', 'नहीं', 'नही', 'na', 'ना', 'no', 'nope', 'illa', 'ಇಲ್ಲ', 'beda', 'ಬೇಡ', 'galat', 'गलत']),
    markers: buildSet(['ne', 'ka', 'ki', 'ke', 'ko', 'se', 'ji', 'ने', 'का', 'की', 'के', 'को', 'से', 'जी', 'avaru', 'ಅವರು',
      'avarige', 'ಅವರಿಗೆ', 'avara', 'ಅವರ', 'inda', 'ಇಂದ', "s"]),
  };
  const FILLER = buildSet(['hai', 'he', 'tha', 'thi', 'है', 'था', 'थी', 'kya', 'क्या', 'mein', 'me', 'mai', 'में', 'aaj', 'आज',
    'is', 'iss', 'इस', 'us', 'उस', 'saman', 'saaman', 'सामान', 'maal', 'paise', 'पैसे', 'aur', 'और', 'and', 'the', 'of', 'to',
    'from', 'for', 'has', 'have', 'had', 'a', 'an', 'please', 'bhai', 'भाई', 'sir', 'madam', 'saab', 'sabko', 'सबको', 'sab',
    'सब', 'everyone', 'all', 'bhejo', 'भेजो', 'send', 'batao', 'बताओ', 'tell', 'me', 'my', 'how', 'much', 'what', 'is',
    'kar', 'karo', 'do', 'de', 'दो', 'दे', 'ಈ', 'ee', 'helu', 'ಹೇಳಿ', 'heli', 'kalisu', 'ಕಳಿಸು', 'kalisi', 'ಕಳಿಸಿ', 'ellarigu',
    'ಎಲ್ಲರಿಗೂ', 'ide', 'ಇದೆ', 'ge', 'ಗೆ', 'rupaye', 'rupees', 'ರೂಪಾಯಿ', 'रुपये', 'रुपए', 'wala', 'vala', 'वाला', 'last', 'entry',
    'pichli', 'पिछली', 'ho', 'gayi', 'gai', 'गई', 'गयी', 'हो', 'gaya', 'गया', 'on', 'new', 'naya', 'नया']);

  const KANNADA_SUFFIXES = ['avarige', 'avaru', 'avara', 'ninda', 'inda', 'ige', 'ge', 'ra', 'na', 'annu', 'alli'].map(normalize);

  function hasAny(tokens, set) {
    return tokens.some((t) => {
      if (set.has(t.norm)) return true;
      if (t.norm.length >= 6) {
        for (const k of set) if (k.length >= 6 && levenshtein(t.norm, k) <= 1) return true;
      }
      return false;
    });
  }

  function isKeyword(norm) {
    if (FILLER.has(norm)) return true;
    return Object.values(KW).some((set) => set.has(norm));
  }

  function detectIntent(tokens, hasAmount, hasName) {
    const has = (k) => hasAny(tokens, KW[k]);
    if (has('undo')) return { intent: 'UNDO', score: 0.9 };
    if (has('reminder')) return { intent: 'SEND_REMINDERS', score: 0.9 };
    if (has('summary') && !hasName) return { intent: 'WEEKLY_SUMMARY', score: 0.9 };
    if (has('balance') && !hasAmount) return { intent: 'CHECK_BALANCE', score: 0.9 };
    const cs = has('creditStrong'), ps = has('paymentStrong');
    if (ps && !cs) return { intent: 'ADD_PAYMENT', score: 0.9 };
    if (cs) return { intent: 'ADD_CREDIT', score: 0.9 };
    const cw = has('creditWeak'), pw = has('paymentWeak');
    if (pw && !cw) return { intent: 'ADD_PAYMENT', score: 0.7 };
    if (cw && !pw) return { intent: 'ADD_CREDIT', score: 0.7 };
    if (hasAmount && hasName) return { intent: 'ADD_CREDIT', score: 0.5 }; // most common action; will be read back
    if (has('summary')) return { intent: 'WEEKLY_SUMMARY', score: 0.6 };
    return { intent: null, score: 0 };
  }

  /* ------------------------------------------------------------------ *
   * 6. Customer name matching (fuzzy, phonetic, cross-script)
   * ------------------------------------------------------------------ */
  function customerVariants(c) {
    const names = [c.name, ...(c.aliases || [])];
    const out = new Set();
    names.forEach((n) => {
      const parts = String(n).split(/\s+/).filter(Boolean);
      out.add(normalize(parts.join('')));
      parts.forEach((p) => { if (normalize(p).length >= 3) out.add(normalize(p)); });
    });
    return { full: normalize(String(c.name).replace(/\s+/g, '')), variants: [...out] };
  }

  function tokenForms(norm) {
    const forms = [norm];
    KANNADA_SUFFIXES.forEach((s) => {
      if (norm.length > s.length + 2 && norm.endsWith(s)) forms.push(norm.slice(0, -s.length));
    });
    return forms;
  }

  const MATCH_THRESHOLD = 0.75;

  function resolveCustomer(tokens, customers, usedIdx) {
    const used = new Set(usedIdx || []);
    const cands = tokens
      .map((t, i) => ({ ...t, i }))
      .filter((t) => !used.has(t.i) && !isKeyword(t.norm) && !/^\d/.test(t.norm) && t.norm.length >= 2);
    if (!cands.length) return { status: 'none' };

    const scored = (customers || []).map((c) => {
      const { full, variants } = customerVariants(c);
      let best = 0;
      cands.forEach((t, k) => {
        tokenForms(t.norm).forEach((f) => {
          variants.forEach((v) => { best = Math.max(best, similarity(f, v)); });
        });
        const next = cands[k + 1];
        if (next && next.i === t.i + 1) {
          const pair = t.norm + next.norm;
          const s = similarity(pair, full);
          if (s >= 0.85) best = Math.max(best, s + 0.1); // full name spoken: stronger match
        }
      });
      return { customer: c, score: best };
    }).filter((s) => s.score >= MATCH_THRESHOLD).sort((a, b) => b.score - a.score);

    if (scored.length && (scored.length === 1 || scored[1].score < scored[0].score - 0.05)) {
      return { status: 'match', customer: scored[0].customer, score: Math.min(1, scored[0].score) };
    }
    if (scored.length > 1) {
      const top = scored.filter((s) => s.score >= scored[0].score - 0.05).map((s) => s.customer);
      return { status: 'ambiguous', options: top.slice(0, 3) };
    }

    // No known customer: guess the spoken name (words just before "ne/ka/ko/se...").
    const markerIdx = tokens.findIndex((t) => KW.markers.has(t.norm));
    let nameToks = [];
    if (markerIdx > 0) {
      nameToks = cands.filter((t) => t.i < markerIdx && t.i >= markerIdx - 2);
    }
    if (!nameToks.length) nameToks = [cands[0]];
    const raw = nameToks.map((t) => t.raw).join(' ');
    return { status: 'new', spokenName: raw, displayName: toDisplayName(raw) };
  }

  function toDisplayName(raw) {
    const latin = transliterate(raw).replace(/aa\b/g, 'a');
    return latin.split(/\s+/).filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  }

  /* ------------------------------------------------------------------ *
   * 7. Small helpers for follow-up answers
   * ------------------------------------------------------------------ */
  function detectYesNo(text) {
    const toks = tokenize(text);
    for (const t of toks) {
      if (KW.no.has(t.norm)) return 'no';
      if (KW.yes.has(t.norm)) return 'yes';
    }
    return null;
  }

  const ORDINALS = [
    buildSet(['pehla', 'pahla', 'pehle', 'पहला', 'पहले', 'first', 'modalu', 'modalane', 'ಮೊದಲು', 'ಮೊದಲನೆ', 'ek', 'one', '1']),
    buildSet(['doosra', 'dusra', 'doosre', 'दूसरा', 'दूसरे', 'second', 'eradane', 'ಎರಡನೆ', 'ಎರಡನೇ', 'two', '2']),
    buildSet(['teesra', 'tisra', 'तीसरा', 'third', 'muraneya', 'ಮೂರನೇ', 'three', '3'])
  ];

  function detectChoice(text, options) {
    const toks = tokenize(text);
    const res = resolveCustomer(toks, options, []);
    if (res.status === 'match') return res.customer;
    for (let i = 0; i < Math.min(options.length, ORDINALS.length); i++) {
      if (toks.some((t) => ORDINALS[i].has(t.norm))) return options[i];
    }
    // Distinguishing word only ("doodhwala", "kumar")
    let best = null, bestScore = 0;
    options.forEach((o) => {
      const parts = String(o.name).split(/\s+/).slice(1).map(normalize);
      toks.forEach((t) => parts.forEach((p) => {
        const s = similarity(t.norm, p);
        if (s > bestScore) { bestScore = s; best = o; }
      }));
    });
    return bestScore >= MATCH_THRESHOLD ? best : null;
  }

  function parseAmountOnly(text) {
    const amt = extractAmount(tokenize(text));
    return amt ? amt.value : null;
  }

  /* ------------------------------------------------------------------ *
   * 8. Main entry point
   * ------------------------------------------------------------------ */
  function parse(text, customers) {
    const tokens = tokenize(text);
    const amount = extractAmount(tokens);
    const match = resolveCustomer(tokens, customers, amount ? amount.used : []);
    const hasName = match.status !== 'none';
    const { intent, score } = detectIntent(tokens, Boolean(amount), hasName);
    const nameScore = match.status === 'match' ? match.score : match.status === 'none' ? 1 : 0.8;
    return {
      text,
      intent,
      amount: amount ? amount.value : null,
      match,
      confidence: Math.round(score * nameScore * 100) / 100,
    };
  }

  return {
    transliterate, normalize, similarity, levenshtein, tokenize, extractAmount,
    detectIntent, resolveCustomer, detectYesNo, detectChoice, parseAmountOnly, parse, toDisplayName,
  };
});
