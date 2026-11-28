/*
 * Demo data: 7 customers and two weeks of credit history, dated relative to
 * "now" so the weekly summary and reminder flows always have something to show.
 */
'use strict';

const DAY = 24 * 60 * 60 * 1000;

const CUSTOMERS = [
  { key: 'rk', name: 'Ramesh Kumar', aliases: ['रमेश कुमार', 'ರಮೇಶ್ ಕುಮಾರ್'], phone: '9800000001' },
  { key: 'rd', name: 'Ramesh Doodhwala', aliases: ['रमेश दूधवाला', 'ರಮೇಶ್ ದೂಧ್‌ವಾಲಾ'], phone: '9800000002' },
  { key: 'su', name: 'Suresh', aliases: ['सुरेश', 'ಸುರೇಶ್'], phone: '9800000003' },
  { key: 'fa', name: 'Fatima', aliases: ['फ़ातिमा', 'ಫಾತಿಮಾ'], phone: '9800000004' },
  { key: 'ma', name: 'Manjunath', aliases: ['मंजुनाथ', 'ಮಂಜುನಾಥ್'], phone: '9800000005' },
  { key: 'pr', name: 'Priya', aliases: ['प्रिया', 'ಪ್ರಿಯಾ'], phone: '9800000006' },
  { key: 'an', name: 'Anil', aliases: ['अनिल', 'ಅನಿಲ್'], phone: '9800000007' },
];

// [customer, days ago, hour of day, type, amount]
const HISTORY = [
  ['su', 13, 10, 'credit', 600], ['rk', 12, 18, 'credit', 350], ['ma', 12, 9, 'credit', 500],
  ['an', 11, 19, 'credit', 300], ['pr', 10, 11, 'credit', 240], ['su', 10, 17, 'credit', 400],
  ['rk', 9, 8, 'credit', 150], ['ma', 9, 20, 'credit', 350], ['fa', 8, 12, 'credit', 180],
  ['an', 8, 18, 'credit', 150], ['pr', 7, 10, 'payment', 240], ['fa', 6, 19, 'payment', 180],
  ['su', 5, 9, 'credit', 200], ['rd', 4, 7, 'credit', 120], ['rk', 3, 18, 'payment', 100],
  ['fa', 3, 11, 'credit', 300], ['rd', 2, 7, 'credit', 80], ['ma', 2, 13, 'credit', 120],
  ['rk', 1, 19, 'credit', 100], ['pr', 1, 16, 'credit', 90],
];

function buildSeed(now) {
  const ids = {};
  const customers = CUSTOMERS.map((c, i) => {
    ids[c.key] = 'c' + (i + 1);
    return { id: ids[c.key], name: c.name, aliases: c.aliases, phone: c.phone, createdAt: now - 20 * DAY };
  });
  const transactions = HISTORY.map(([key, daysAgo, hour, type, amount], i) => {
    const d = new Date(now - daysAgo * DAY);
    d.setHours(hour, (i * 7) % 60, 0, 0);
    return {
      id: 'seed' + (i + 1), clientId: null, customerId: ids[key], type, amount,
      timestamp: Math.min(d.getTime(), now - 60 * 1000), rawTranscript: '', via: 'voice',
    };
  });
  return {
    version: 1,
    settings: { shopName: 'Lakshmi Store', language: null },
    customers,
    transactions,
  };
}

module.exports = { buildSeed };
