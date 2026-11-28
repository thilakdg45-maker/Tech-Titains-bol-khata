'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../public/js/parser.js');

const C = [
  { id: 'c1', name: 'Ramesh Kumar', aliases: ['रमेश कुमार', 'ರಮೇಶ್ ಕುಮಾರ್'] },
  { id: 'c2', name: 'Ramesh Doodhwala', aliases: ['रमेश दूधवाला'] },
  { id: 'c3', name: 'Suresh', aliases: ['सुरेश', 'ಸುರೇಶ್'] },
  { id: 'c4', name: 'Fatima', aliases: ['फ़ातिमा', 'ಫಾತಿಮಾ'] },
  { id: 'c5', name: 'Manjunath', aliases: ['मंजुनाथ', 'ಮಂಜುನಾಥ್'] },
];

const cases = [
  ['Suresh ne 250 ka saaman udhaar liya', 'ADD_CREDIT', 250, 'Suresh'],
  ['सुरेश ने 250 का सामान उधार लिया', 'ADD_CREDIT', 250, 'Suresh'],
  ['ರಮೇಶ್ ಕುಮಾರ್ 300 ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು', 'ADD_CREDIT', 300, 'Ramesh Kumar'],
  ['Suresh ne 100 wapas diye', 'ADD_PAYMENT', 100, 'Suresh'],
  ['Fatima ka kitna baaki hai?', 'CHECK_BALANCE', null, 'Fatima'],
  ['फातिमा का कितना बाकी है', 'CHECK_BALANCE', null, 'Fatima'],
  ['ಸುರೇಶ್ ಬಾಕಿ ಎಷ್ಟು', 'CHECK_BALANCE', null, 'Suresh'],
  ['ಫಾತಿಮಾ ಅವರ ಬಾಕಿ ಎಷ್ಟು', 'CHECK_BALANCE', null, 'Fatima'],
  ['ಸುರೇಶ್ ಅವರಿಂದ 100 ರೂಪಾಯಿ ಬಂತು', 'ADD_PAYMENT', 100, 'Suresh'],
  ['Manjunath dhai sau udhaar', 'ADD_CREDIT', 250, 'Manjunath'],
  ['Suresh saade teen sau udhaar', 'ADD_CREDIT', 350, 'Suresh'],
  ['Suresh two fifty credit', 'ADD_CREDIT', 250, 'Suresh'],
  ['Ramesh Kumar 2,000 jama', 'ADD_PAYMENT', 2000, 'Ramesh Kumar'],
  ['Fatima khaate mein likh do 60', 'ADD_CREDIT', 60, 'Fatima'],
  ['ಮಂಜುನಾಥ್‌ಗೆ ಇನ್ನೂರ ಐವತ್ತು ಸಾಲ', 'ADD_CREDIT', 250, 'Manjunath'],
  ['Suresh ek hazaar paanch sau udhaar', 'ADD_CREDIT', 1500, 'Suresh'],
  ['Sures ne ₹250 udhar liya', 'ADD_CREDIT', 250, 'Suresh'],
];

for (const [text, intent, amount, name] of cases) {
  test(`parses: ${text}`, () => {
    const r = P.parse(text, C);
    assert.strictEqual(r.intent, intent);
    assert.strictEqual(r.amount, amount);
    assert.strictEqual(r.match.status, 'match');
    assert.strictEqual(r.match.customer.name, name);
  });
}

test('global intents', () => {
  assert.strictEqual(P.parse('Is hafte ka hisaab batao', C).intent, 'WEEKLY_SUMMARY');
  assert.strictEqual(P.parse('ಈ ವಾರದ ಲೆಕ್ಕ ಹೇಳಿ', C).intent, 'WEEKLY_SUMMARY');
  assert.strictEqual(P.parse('Sabko reminder bhejo', C).intent, 'SEND_REMINDERS');
  assert.strictEqual(P.parse('सबको रिमाइंडर भेजो', C).intent, 'SEND_REMINDERS');
  assert.strictEqual(P.parse('ಎಲ್ಲರಿಗೂ ರಿಮೈಂಡರ್ ಕಳಿಸಿ', C).intent, 'SEND_REMINDERS');
  assert.strictEqual(P.parse('ಎಲ್ಲರಿಗೂ ರಿಮೈಂಡರ್ ಕಳಿಸು', C).intent, 'SEND_REMINDERS');
  assert.strictEqual(P.parse('galti ho gayi', C).intent, 'UNDO');
  assert.strictEqual(P.parse('ತಪ್ಪಾಯಿತು', C).intent, 'UNDO');
});

test('two customers with the same first name are ambiguous', () => {
  const r = P.parse('Ramesh ne 100 wapas diye', C);
  assert.strictEqual(r.match.status, 'ambiguous');
  assert.deepStrictEqual(r.match.options.map((o) => o.id).sort(), ['c1', 'c2']);
  assert.strictEqual(P.detectChoice('doodhwala', r.match.options).id, 'c2');
  assert.strictEqual(P.detectChoice('दूसरा', r.match.options).id, r.match.options[1].id);
});

test('unknown customer is detected as new', () => {
  const r = P.parse('विक्रम ने पचास रुपये उधार लिए', C);
  assert.strictEqual(r.match.status, 'new');
  assert.strictEqual(r.match.displayName, 'Vikram');
  assert.strictEqual(r.amount, 50);
});

test('yes / no in three languages', () => {
  ['haan', 'हाँ', 'ಹೌದು', 'yes', 'sahi hai'].forEach((w) => assert.strictEqual(P.detectYesNo(w), 'yes', w));
  ['nahi', 'नहीं', 'ಇಲ್ಲ', 'no'].forEach((w) => assert.strictEqual(P.detectYesNo(w), 'no', w));
});

test('"likh do" is not the number two', () => {
  assert.strictEqual(P.parseAmountOnly('khaate mein likh do'), null);
});

test('chatter without a command has no intent', () => {
  assert.strictEqual(P.parse('arre bhaiya chai milegi kya', C).intent, null);
});
