const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Ops = require('../public/ops-core.js');

function load() {
  const mail = [];
  const ctx = vm.createContext({ console, MailApp: { sendEmail: (...a) => mail.push(a) } });
  for (const f of ['Code.gs', 'Payments.gs', 'Performance.gs']) vm.runInContext(fs.readFileSync('apps-script/' + f, 'utf8'), ctx, { filename: f });
  ctx.__mail = mail;
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test('every Business desk payment and void becomes a performance event, without customer names', () => {
  const c = load();
  let n = 0; const ctx = { now: '2026-12-01T01:00:00.000Z', id: () => 'id-' + (++n), catalog: [] };
  let s = Ops.empty();
  const run = (body) => { const o = Ops.execute(s, { request_id: 'r' + String(++n).padStart(12, '0'), ...body }, ctx); const before = s; s = o.state; return plain(c.perfEvents_(before, s)); };
  run({ action: 'ops_stock', name: 'Gravel', price: '40.00', quantity: 10, reason: 'Opening count' });
  const item = s.inventory[0].id;
  const sale = run({ action: 'ops_document', kind: 'sale', customer: 'Private Person', lines: [{ item_id: item, quantity: 2 }], payment: '80.00', method: 'M-PAiSA' });
  assert.deepEqual(sale.map(e => [e.event, e.amount, e.method]), [['Payment received', 80, 'M-PAiSA']]);
  assert.doesNotMatch(JSON.stringify(sale), /Private Person/);
  const inv = run({ action: 'ops_document', kind: 'invoice', customer: 'Someone', lines: [{ item_id: item, quantity: 1 }] });
  assert.deepEqual(inv, []);
  const doc = s.documents.at(-1);
  const part = run({ action: 'ops_payment', document_id: doc.id, amount: '15.00', method: 'Cash' });
  assert.deepEqual(part.map(e => [e.event, e.amount, e.document]), [['Payment received', 15, doc.number]]);
  run({ action: 'ops_document', kind: 'invoice', customer: 'Other', lines: [{ item_id: item, quantity: 1 }] });
  const voided = run({ action: 'ops_void', document_id: s.documents.at(-1).id, reason: 'Cancelled' });
  assert.deepEqual(voided.map(e => [e.event, e.amount]), [['Sale voided', 0]]);
});

test('yesterday totals are grouped per business, largest first', () => {
  const c = load();
  const d = (h) => new Date(2026, 10, 30, h);
  const rows = [c.PERFORMANCE_HEAD, [d(9), 'BHF-A', 'Alpha', 'Payment received', 'BHF-00001', 40, 'Cash'], [d(10), 'BHF-B', 'Bravo', 'Payment received', 'BHF-00001', 120, 'M-PAiSA'], [d(11), 'BHF-A', 'Alpha', 'Payment received', 'BHF-00002', 15.5, 'Cash'], [new Date(2026, 11, 1, 1), 'BHF-A', 'Alpha', 'Payment received', 'x', 999, 'Cash']];
  const t = plain(c.performanceDay_(rows, new Date(2026, 10, 30), new Date(2026, 11, 1)));
  assert.deepEqual(t, [{ ref: 'BHF-B', business: 'Bravo', payments: 1, amount: 120 }, { ref: 'BHF-A', business: 'Alpha', payments: 2, amount: 55.5 }]);
});

test('two shops with the same business name keep separate daily totals', () => {
  const c = load();
  const d = (h) => new Date(2026, 10, 30, h);
  const rows = [c.PERFORMANCE_HEAD, [d(9), 'BHF-A', 'Island Hardware', 'Payment received', 'BHF-00001', 40, 'Cash'], [d(10), 'BHF-C', 'Island Hardware', 'Payment received', 'BHF-00001', 25, 'M-PAiSA']];
  const t = plain(c.performanceDay_(rows, new Date(2026, 10, 30), new Date(2026, 11, 1)));
  assert.deepEqual(t, [{ ref: 'BHF-A', business: 'Island Hardware', payments: 1, amount: 40 }, { ref: 'BHF-C', business: 'Island Hardware', payments: 1, amount: 25 }]);
});

test('the 5th paid subscription payment invites the business to Tabua Premium, once', () => {
  const c = load();
  const head = c.COLUMNS.map(x => x[0]);
  const reg = head.map(h => ({ 'Business name': 'Alpha', Email: 'alpha@example.test' }[h] ?? ''));
  const rows = (n) => [c.PAYMENTS_HEAD, ...Array.from({ length: n }, (_, i) => ['P-' + i, '', 'BHF-A', 'Alpha', 'Vinaka Featured', 1, 15, '', 'Paid', 'R' + i, new Date(), ''])];
  const pay = (n) => ({ getDataRange: () => ({ getValues: () => rows(n) }) });
  assert.equal(c.upgradeOffer_(pay(4), 'BHF-A', reg, head, 'Vinaka Featured'), false);
  assert.equal(c.upgradeOffer_(pay(5), 'BHF-A', reg, head, 'Vinaka Featured'), true);
  assert.equal(c.__mail.length, 2);
  assert.equal(c.__mail[0][0], 'alpha@example.test');
  assert.match(c.__mail[0][2], /advertising room/);
  assert.match(c.__mail[0][2], /plans\?ref=BHF-A/);
  assert.equal(c.upgradeOffer_(pay(6), 'BHF-A', reg, head, 'Vinaka Featured'), false);
  assert.equal(c.upgradeOffer_(pay(5), 'BHF-A', reg, head, 'Tabua Premium'), false);
});

test('Business desk writes performance and payments trigger the upgrade check', () => {
  assert.match(fs.readFileSync('apps-script/Operations.gs', 'utf8'), /recordPerformance_\(ss, ref, plain_\(cell_\(shop, 'Business name'\)\), perfEvents_\(state, outcome\.state\)\)/);
  assert.match(fs.readFileSync('apps-script/Code.gs', 'utf8'), /upgradeOffer_\(pay, shopRef, values\[r\], head, plan\)/);
});
