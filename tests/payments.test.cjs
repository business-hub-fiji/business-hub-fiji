const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');

function load() {
  const store = new Map(), mail = [];
  const ctx = vm.createContext({
    console,
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { MD5: 'md5' },
      computeDigest: (_a, s) => [...crypto.createHash('md5').update(s).digest()],
      base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url'),
      formatDate: (d) => new Date(d).toISOString().slice(0, 10),
    },
    CacheService: { getScriptCache: () => ({ get: (k) => store.get(k) ?? null, put: (k, v) => store.set(k, v), remove: (k) => store.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    MailApp: { sendEmail: (...a) => mail.push(a) },
  });
  for (const f of ['Code.gs', 'Payments.gs', 'HealthCheck.gs']) vm.runInContext(fs.readFileSync('apps-script/' + f, 'utf8'), ctx, { filename: f });
  ctx.__mail = mail;
  return ctx;
}
function fakeSheet(rows) {
  return {
    rows,
    getDataRange: () => ({ getValues: () => rows.map(r => r.slice()) }),
    getRange: (r, c) => ({ getValues: () => [rows[r - 1].slice()], setValue: (v) => { rows[r - 1][c - 1] = v; return { setNote() {} }; }, setNote() {} }),
  };
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const row = (o) => ['P-261201-AB23', new Date(), 'BHF-261118-924B', 'True Boundary', 'Vinaka Featured', 3, 45, '9211153', 'Requested', '', '', '', ...[]].map((v, i) => (i in o ? o[i] : v));

test('Paid needs a receipt number and the right amount; free trial only for the trial plan', () => {
  const c = load();
  assert.match(c.paymentProblem_(row({ 8: 'Paid' })), /receipt number/);
  assert.match(c.paymentProblem_(row({ 8: 'Paid', 9: 'MP77310045', 6: 30 })), /does not match .*\(FJD 45\)/);
  assert.equal(c.paymentProblem_(row({ 8: 'Paid', 9: 'MP 7731 0045' })), '');
  assert.match(c.paymentProblem_(row({ 8: 'Free trial approved', 6: 15, 5: 1 })), /only for/);
  assert.equal(c.paymentProblem_(row({ 8: 'Free trial approved', 4: c.TRIAL, 6: 0, 5: 1 })), '');
});

test('a payment that breaks the rules is not applied and says why', () => {
  const c = load();
  const pay = fakeSheet([c.PAYMENTS_HEAD.slice(), row({ 8: 'Paid' })]);
  const out = c.applyPayment_(pay, 2);
  assert.match(out, /receipt number/);
  assert.match(pay.rows[1][11], /receipt number/);
  assert.equal(pay.rows[1][10], '');
});

test('the business can send its receipt once, only for its own requested payment', () => {
  const c = load();
  const pay = fakeSheet([c.PAYMENTS_HEAD.slice(), row({}), row({ 0: 'P-261201-ZZ99', 8: 'Paid', 9: 'X1234' })]);
  c.book_ = () => ({ getSheetByName: () => pay });
  assert.match(c.planReceipt_({ payment_ref: 'P-261201-AB23', shop_ref: 'BHF-261118-924B', receipt: '=HYPERLINK(1)' }).error, /letters and numbers/);
  assert.match(c.planReceipt_({ payment_ref: 'P-261201-AB23', shop_ref: 'BHF-261119-V98B', receipt: 'MP1234' }).error, /could not be matched/);
  assert.match(c.planReceipt_({ payment_ref: 'P-261201-ZZ99', shop_ref: 'BHF-261118-924B', receipt: 'MP1234' }).error, /already paid/);
  assert.equal(c.planReceipt_({ payment_ref: 'P-261201-AB23', shop_ref: 'BHF-261118-924B', receipt: 'MP 7731 0045' }).ok, true);
  assert.equal(pay.rows[1][9], 'MP 7731 0045');
  assert.equal(pay.rows[1][8], 'Requested');
  assert.match(c.__mail.at(-1)[1], /Receipt sent for P-261201-AB23/);
  assert.match(c.planReceipt_({ payment_ref: 'P-261201-AB23', shop_ref: 'BHF-261118-924B', receipt: 'OTHER999' }).error, /different receipt/);
});

test('rate limits stop floods; login codes are six random digits', () => {
  const c = load();
  for (let i = 0; i < 3; i++) assert.equal(c.throttle_('k', 3, 60), true);
  assert.equal(c.throttle_('k', 3, 60), false);
  assert.equal(c.throttle_('other', 3, 60), true);
  const codes = new Set(Array.from({ length: 50 }, () => c.secureCode_()));
  for (const x of codes) assert.match(x, /^\d{6}$/);
  assert.ok(codes.size > 40);
});

test('spreadsheet formulas typed into forms are neutralised', () => {
  const c = load();
  for (const bad of ['=IMPORTXML("x")', '+1', '-1', '@SUM(1)', '\t=1', '\r=1']) assert.equal(c.safe_(bad)[0], "'");
  assert.equal(c.safe_('Lautoka'), 'Lautoka');
});

test('only approved businesses are public, and a browser-sent reference cannot reuse an existing one', () => {
  const s = fs.readFileSync('apps-script/Code.gs', 'utf8');
  assert.deepEqual(plain(load().LISTED_STATUSES), ['Approved', 'Shop live']);
  assert.equal((s.match(/LISTED_STATUSES\.indexOf/g) || []).length, 3, 'mall listings, shop pages and the new-shop login budget check approval');
  assert.match(s, /while \(taken\.indexOf\(d\.reference\) >= 0\) d\.reference = ref_\(\);/);
  assert.doesNotMatch(s, /Math\.random\(\) \* 900000/);
});

test('every Apps Script POST action is either public-by-design or checks a login or signed key', () => {
  const s = fs.readFileSync('apps-script/Code.gs', 'utf8');
  const body = s.slice(s.indexOf('function doPost('), s.indexOf('function json_('));
  assert.match(body, /session_\(data\.token\)/);
  const b = fs.readFileSync('apps-script/Bookings.gs', 'utf8');
  assert.match(b, /bookingEqual_\(raw\.key,bookingKey_\(b,entry\.ref\)\)/);
  assert.match(b, /session_\(raw\.token\)/);
  assert.match(fs.readFileSync('apps-script/Operations.gs', 'utf8'), /function operations_\(raw\) \{\s*var ref = session_\(raw\.token\);/);
});

test('public pages never print a phone number as text', () => {
  for (const f of fs.readdirSync('public').filter(n => /\.(html|js)$/.test(n) && !/^(register|dashboard|manage|bookings|registration)/.test(n))) {
    const s = fs.readFileSync('public/' + f, 'utf8');
    assert.doesNotMatch(s, /fact\("Phone/, f + ' prints a phone number');
  }
});

test('no single visitor can lock everyone out of registering, logging in or reporting', () => {
  const s = fs.readFileSync('apps-script/Code.gs', 'utf8');
  assert.doesNotMatch(s, /throttle_\('(reg|login_mail|report_all|click_all)'/, 'site-wide caps must not block requests');
  assert.match(s, /throttle_\('reg_' \+ who, 3, 3600\)/);
  assert.match(s, /throttle_\('login_mail_' \+ ref, 6, 3600\)/);
  assert.match(s, /if \(mailOk\) try \{ alertHub_\(d\);/, 'a flood pauses emails but still saves the registration');
});

test('new unapproved shops cannot use up the email allowance kept for approved shops, bookings and payments', () => {
  const s = fs.readFileSync('apps-script/Code.gs', 'utf8');
  assert.match(s, /var mailOk = spareMail_\(\) && throttle_\('reg_mail', 30, 86400\)/);
  assert.match(s, /LISTED_STATUSES\.indexOf\(String\(cell_\(shop, 'Status'\)\)\) < 0 && !\(spareMail_\(\) && throttle_\('login_unapproved', 20, 86400\)\)/);
  const c = load();
  c.MailApp.getRemainingDailyQuota = () => 31; assert.equal(c.spareMail_(), true);
  c.MailApp.getRemainingDailyQuota = () => 30; assert.equal(c.spareMail_(), false);
});
