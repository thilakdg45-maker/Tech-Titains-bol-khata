/*
 * Everything Bol Khata says or shows, in Hindi, Kannada and English.
 * Spoken replies use the native script so the phone's voice pronounces them well.
 */
(function (root) {
  'use strict';

  const SPEECH_LOCALE = { hi: 'hi-IN', kn: 'kn-IN', en: 'en-IN' };

  const T = {
    hi: {
      confirmCredit: '{name}, {amt} रुपये उधार। सही है?',
      confirmPayment: '{name} से {amt} रुपये मिले। सही है?',
      savedCredit: 'लिख दिया। {name} का कुल बाकी {bal} रुपये।',
      savedPayment: '{name} से {amt} रुपये मिले। अब बाकी {bal} रुपये।',
      balance: '{name} का {bal} रुपये बाकी है।',
      balanceZero: '{name} का कोई बाकी नहीं है।',
      lastCredit: ' आखिरी उधार {days} दिन पहले।',
      lastCreditToday: ' आखिरी उधार आज।',
      summary: 'इस हफ्ते {credit} रुपये उधार दिया, {paid} रुपये वापस आए।',
      summaryTop: ' सबसे ज़्यादा बाकी: {name}, {bal} रुपये।',
      reminderAsk: '{n} लोगों को रिमाइंडर भेजूं?',
      reminderNone: 'किसी का सात दिन से पुराना बाकी नहीं है।',
      reminderReady: 'रिमाइंडर तैयार हैं। हर नाम पर टैप करके व्हाट्सऐप पर भेजिए।',
      reminderMsg: 'नमस्ते {name} जी, {shop} पर आपका ₹{bal} बाकी है। सुविधा अनुसार चुका दें। धन्यवाद!',
      undoDone: '{name} का {amt} रुपये हटा दिया।',
      undoNone: 'हटाने के लिए कुछ नहीं है।',
      notClear: 'आवाज़ साफ नहीं आई, फिर से बोलिए।',
      retry: 'ठीक है, फिर से बोलिए।',
      askAmount: 'कितने रुपये?',
      askName: 'किसके नाम पे?',
      newCustomer: '{name} नया ग्राहक है। जोड़ूं?',
      which: '{options}?',
      or: ' या ',
      bigAmount: '{amt} रुपये? पक्का?',
      cancelled: 'ठीक है, रद्द कर दिया।',
      welcome: 'नमस्ते! बड़ा बटन दबाइए और बोलिए।',
      offlineSaved: 'इंटरनेट नहीं है। एंट्री बाद में सेव होगी।',
      notUnderstood: 'समझ नहीं आया। ऐसे बोलिए: "रमेश ने 250 उधार लिया"',
      // UI
      todayCredit: 'आज उधार', todayPaid: 'आज वापस', recent: 'हाल की एंट्री', customers: 'ग्राहक', home: 'होम',
      tapToSpeak: 'दबाकर बोलिए', listening: 'सुन रहा हूँ…', typePlaceholder: 'या यहाँ लिखिए…', send: 'भेजें',
      yes: 'हाँ', no: 'नहीं', credit: 'उधार', payment: 'वापस', pending: 'बाकी सेव', owes: 'बाकी',
      history: 'हिसाब', close: 'बंद करें', send_whatsapp: 'व्हाट्सऐप भेजें', undo: 'पिछली एंट्री हटाएँ',
      micUnavailable: 'इस ब्राउज़र में माइक नहीं चल रहा। नीचे लिखकर इस्तेमाल करें।',
      micInsecure: 'माइक के लिए https या localhost चाहिए। अभी लिखकर इस्तेमाल करें।',
      tryLines: ['रमेश ने 250 का सामान उधार लिया', 'सुरेश ने 100 वापस दिए', 'फ़ातिमा का कितना बाकी है?', 'इस हफ्ते का हिसाब बताओ', 'सबको रिमाइंडर भेजो', 'गलती हो गई'],
      daysAgo: '{days} दिन पहले', today: 'आज', yesterday: 'कल',
    },
    kn: {
      confirmCredit: '{name}, {amt} ರೂಪಾಯಿ ಸಾಲ. ಸರಿನಾ?',
      confirmPayment: '{name} ಅವರಿಂದ {amt} ರೂಪಾಯಿ ಬಂತು. ಸರಿನಾ?',
      savedCredit: 'ಬರೆದಿದ್ದೇನೆ. {name} ಅವರ ಒಟ್ಟು ಬಾಕಿ {bal} ರೂಪಾಯಿ.',
      savedPayment: '{name} ಅವರಿಂದ {amt} ರೂಪಾಯಿ ಬಂತು. ಈಗ ಬಾಕಿ {bal} ರೂಪಾಯಿ.',
      balance: '{name} ಅವರ ಬಾಕಿ {bal} ರೂಪಾಯಿ.',
      balanceZero: '{name} ಅವರ ಯಾವುದೇ ಬಾಕಿ ಇಲ್ಲ.',
      lastCredit: ' ಕೊನೆಯ ಸಾಲ {days} ದಿನಗಳ ಹಿಂದೆ.',
      lastCreditToday: ' ಕೊನೆಯ ಸಾಲ ಇಂದು.',
      summary: 'ಈ ವಾರ {credit} ರೂಪಾಯಿ ಸಾಲ ಕೊಟ್ಟಿದ್ದೀರಿ, {paid} ರೂಪಾಯಿ ವಾಪಸ್ ಬಂದಿದೆ.',
      summaryTop: ' ಅತಿ ಹೆಚ್ಚು ಬಾಕಿ: {name}, {bal} ರೂಪಾಯಿ.',
      reminderAsk: '{n} ಜನರಿಗೆ ರಿಮೈಂಡರ್ ಕಳಿಸಲಾ?',
      reminderNone: 'ಏಳು ದಿನಕ್ಕಿಂತ ಹಳೆಯ ಬಾಕಿ ಯಾರದೂ ಇಲ್ಲ.',
      reminderReady: 'ರಿಮೈಂಡರ್‌ಗಳು ಸಿದ್ಧವಾಗಿವೆ. ಪ್ರತಿ ಹೆಸರನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ವಾಟ್ಸಾಪ್‌ನಲ್ಲಿ ಕಳಿಸಿ.',
      reminderMsg: 'ನಮಸ್ಕಾರ {name} ಅವರೇ, {shop} ನಲ್ಲಿ ನಿಮ್ಮ ₹{bal} ಬಾಕಿ ಇದೆ. ಅನುಕೂಲವಾದಾಗ ಪಾವತಿಸಿ. ಧನ್ಯವಾದ!',
      undoDone: '{name} ಅವರ {amt} ರೂಪಾಯಿ ತೆಗೆದುಹಾಕಿದೆ.',
      undoNone: 'ತೆಗೆಯಲು ಏನೂ ಇಲ್ಲ.',
      notClear: 'ಧ್ವನಿ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ, ಮತ್ತೆ ಹೇಳಿ.',
      retry: 'ಸರಿ, ಮತ್ತೆ ಹೇಳಿ.',
      askAmount: 'ಎಷ್ಟು ರೂಪಾಯಿ?',
      askName: 'ಯಾರ ಹೆಸರಿಗೆ?',
      newCustomer: '{name} ಹೊಸ ಗ್ರಾಹಕರು. ಸೇರಿಸಲಾ?',
      which: '{options}?',
      or: ' ಅಥವಾ ',
      bigAmount: '{amt} ರೂಪಾಯಿ? ಖಚಿತವಾ?',
      cancelled: 'ಸರಿ, ರದ್ದು ಮಾಡಿದೆ.',
      welcome: 'ನಮಸ್ಕಾರ! ದೊಡ್ಡ ಬಟನ್ ಒತ್ತಿ ಮಾತನಾಡಿ.',
      offlineSaved: 'ಇಂಟರ್ನೆಟ್ ಇಲ್ಲ. ನಂತರ ಉಳಿಸಲಾಗುತ್ತದೆ.',
      notUnderstood: 'ಅರ್ಥವಾಗಲಿಲ್ಲ. ಹೀಗೆ ಹೇಳಿ: "ರಮೇಶ್ 250 ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು"',
      todayCredit: 'ಇಂದು ಸಾಲ', todayPaid: 'ಇಂದು ವಾಪಸ್', recent: 'ಇತ್ತೀಚಿನ ನಮೂದುಗಳು', customers: 'ಗ್ರಾಹಕರು', home: 'ಮುಖಪುಟ',
      tapToSpeak: 'ಒತ್ತಿ ಮಾತನಾಡಿ', listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ…', typePlaceholder: 'ಅಥವಾ ಇಲ್ಲಿ ಬರೆಯಿರಿ…', send: 'ಕಳಿಸಿ',
      yes: 'ಹೌದು', no: 'ಇಲ್ಲ', credit: 'ಸಾಲ', payment: 'ವಾಪಸ್', pending: 'ಉಳಿಸಬೇಕಿದೆ', owes: 'ಬಾಕಿ',
      history: 'ಲೆಕ್ಕ', close: 'ಮುಚ್ಚಿ', send_whatsapp: 'ವಾಟ್ಸಾಪ್ ಕಳಿಸಿ', undo: 'ಕೊನೆಯ ನಮೂದು ತೆಗೆಯಿರಿ',
      micUnavailable: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಮೈಕ್ ಕೆಲಸ ಮಾಡುತ್ತಿಲ್ಲ. ಕೆಳಗೆ ಬರೆದು ಬಳಸಿ.',
      micInsecure: 'ಮೈಕ್‌ಗೆ https ಅಥವಾ localhost ಬೇಕು. ಈಗ ಬರೆದು ಬಳಸಿ.',
      tryLines: ['ರಮೇಶ್ 250 ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು', 'ಸುರೇಶ್ 100 ರೂಪಾಯಿ ವಾಪಸ್ ಕೊಟ್ಟರು', 'ಫಾತಿಮಾ ಅವರ ಬಾಕಿ ಎಷ್ಟು?', 'ಈ ವಾರದ ಲೆಕ್ಕ ಹೇಳಿ', 'ಎಲ್ಲರಿಗೂ ರಿಮೈಂಡರ್ ಕಳಿಸಿ', 'ತಪ್ಪಾಯಿತು'],
      daysAgo: '{days} ದಿನಗಳ ಹಿಂದೆ', today: 'ಇಂದು', yesterday: 'ನಿನ್ನೆ',
    },
    en: {
      confirmCredit: '{name}, {amt} rupees on credit. Correct?',
      confirmPayment: '{name} paid {amt} rupees. Correct?',
      savedCredit: 'Noted. {name} now owes {bal} rupees in total.',
      savedPayment: 'Got {amt} rupees from {name}. {bal} rupees still due.',
      balance: '{name} owes {bal} rupees.',
      balanceZero: '{name} has nothing due.',
      lastCredit: ' Last credit was {days} days ago.',
      lastCreditToday: ' Last credit was today.',
      summary: 'This week you gave {credit} rupees on credit and got {paid} rupees back.',
      summaryTop: ' Highest due: {name}, {bal} rupees.',
      reminderAsk: 'Send reminders to {n} people?',
      reminderNone: 'Nobody has dues older than seven days.',
      reminderReady: 'Reminders are ready. Tap each name to send it on WhatsApp.',
      reminderMsg: 'Namaste {name} ji, ₹{bal} is pending at {shop}. Please pay when convenient. Thank you!',
      undoDone: 'Removed {amt} rupees for {name}.',
      undoNone: 'There is nothing to undo.',
      notClear: 'I could not hear clearly. Please say it again.',
      retry: 'Okay, please say it again.',
      askAmount: 'How many rupees?',
      askName: 'For which customer?',
      newCustomer: '{name} is a new customer. Add them?',
      which: '{options}?',
      or: ' or ',
      bigAmount: '{amt} rupees? Are you sure?',
      cancelled: 'Okay, cancelled.',
      welcome: 'Namaste! Press the big button and speak.',
      offlineSaved: 'No internet. The entry will be saved later.',
      notUnderstood: 'Sorry, try saying: "Ramesh took 250 on credit"',
      todayCredit: 'Credit today', todayPaid: 'Collected today', recent: 'Recent entries', customers: 'Customers', home: 'Home',
      tapToSpeak: 'Tap and speak', listening: 'Listening…', typePlaceholder: 'Or type here…', send: 'Send',
      yes: 'Yes', no: 'No', credit: 'Credit', payment: 'Paid', pending: 'Not saved yet', owes: 'Due',
      history: 'History', close: 'Close', send_whatsapp: 'Send on WhatsApp', undo: 'Undo last entry',
      micUnavailable: 'The microphone does not work in this browser. Type below instead.',
      micInsecure: 'The microphone needs https or localhost. Type below for now.',
      tryLines: ['Ramesh took 250 on credit', 'Suresh paid back 100', 'How much does Fatima owe?', 'Tell me this week\'s hisaab', 'Send reminders to everyone', 'Undo'],
      daysAgo: '{days} days ago', today: 'Today', yesterday: 'Yesterday',
    },
  };

  function t(lang, key, vars) {
    const table = T[lang] || T.en;
    let s = table[key] !== undefined ? table[key] : T.en[key];
    if (typeof s !== 'string') return s;
    Object.entries(vars || {}).forEach(([k, v]) => { s = s.split('{' + k + '}').join(String(v)); });
    return s;
  }

  // Indian digit grouping: 125000 -> 1,25,000
  const money = (n) => Number(n || 0).toLocaleString('en-IN');

  // Pick the name written in the script of the current language, so the voice says it naturally.
  function nameFor(customer, lang) {
    if (!customer) return '';
    const aliases = customer.aliases || [];
    const re = lang === 'hi' ? /[ऀ-ॿ]/ : lang === 'kn' ? /[ಀ-೿]/ : null;
    if (re) {
      const a = aliases.find((x) => re.test(x));
      if (a) return a;
    }
    return customer.name;
  }

  root.I18N = { T, t, money, nameFor, SPEECH_LOCALE };
})(typeof self !== 'undefined' ? self : this);
