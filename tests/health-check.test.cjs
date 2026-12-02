const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const ctx = vm.createContext({ console });
  for (const f of ['Code.gs', 'Payments.gs', 'HealthCheck.gs']) vm.runInContext(fs.readFileSync('apps-script/' + f, 'utf8'), ctx, { filename: f });
  return ctx;
}
const NOW = new Date('2026-12-01T06:00:00+12:00');
function base(ctx) {
  const head = ctx.COLUMNS.map(c => c[0]);
  const row = (o) => head.map(h => (h in o ? o[h] : ''));
  const shop = { 'Reference': 'BHF-A', 'Received': new Date('2026-11-19'), 'Joining as': 'Business', 'Status': 'Approved', 'Listing': 'Live',
    'Email': 'a@example.test', 'Business name': 'Alpha', 'Category': 'Land consultancy', 'Listing consent': 'Yes', 'Plan': 'Bula Free', 'Shop page': 'alpha' };
  return {
    head, row, shop,
    data: {
      props: { SHEET_ID: 'x', BHF_BOOKING_ENABLED: '1', BHF_BOOKING_BOOK: 'y', BHF_BOOKING_SECRET: 'z' },
      tabs: {
        Registrations: [head, row(shop)],
        Products: [ctx.PRODUCTS_HEAD], Payments: [ctx.PAYMENTS_HEAD],
        Clicks: [ctx.CLICKS_HEAD, [NOW, 'Alpha', 'WhatsApp']], Reports: [ctx.REPORTS_HEAD], 'Click summary': [['All time']],
      },
    },
  };
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const texts = (r) => plain(r.findings.map(f => f.level + ": " + f.text));

test('a healthy sheet produces no findings', () => {
  const ctx = load(), b = base(ctx);
  assert.deepEqual(texts(ctx.healthFindings_(b.data, NOW)), []);
});

test('missing tabs, columns and booking setup are reported as errors', () => {
  const ctx = load(), b = base(ctx);
  delete b.data.tabs.Reports;
  b.data.tabs.Products = [['Product ID', 'Shop ref']];
  b.data.props = { SHEET_ID: 'x' };
  const t = texts(ctx.healthFindings_(b.data, NOW)).join('\n');
  assert.match(t, /"Reports" tab is missing/);
  assert.match(t, /Missing column\(s\): Name, Price \(FJD\)/);
  assert.match(t, /Booking storage is not set up/);
});

test('plan cell that contradicts an applied paid payment is an error', () => {
  const ctx = load(), b = base(ctx);
  b.data.tabs.Registrations[1] = b.row({ ...b.shop, 'Plan': 'Bula Free', 'Paid until': new Date('2027-01-27') });
  b.data.tabs.Payments.push(['P-1', NOW, 'BHF-A', 'Alpha', 'Vinaka Featured', 1, 15, '1', 'Paid', 'R1', new Date('2026-11-27'), '']);
  const t = texts(ctx.healthFindings_(b.data, NOW)).join('\n');
  assert.match(t, /Error: .*approved Vinaka Featured payment .* Plan cell says "Bula Free"/);
});

test('second free trial and charged trial are flagged; unapplied approvals are queued for repair', () => {
  const ctx = load(), b = base(ctx);
  b.data.tabs.Payments.push(['P-1', NOW, 'BHF-A', 'Alpha', ctx.TRIAL, 1, 0, '1', 'Free trial approved', '', new Date('2026-11-27'), '']);
  b.data.tabs.Payments.push(['P-2', NOW, 'BHF-A', 'Alpha', 'Vinaka Featured', 1, 15, '1', 'Free trial approved', '', new Date('2026-11-27'), '']);
  b.data.tabs.Payments.push(['P-3', NOW, 'BHF-A', 'Alpha', 'Vinaka Featured', 1, 15, '1', 'Paid', 'R9999', '', '']);
  const r = ctx.healthFindings_(b.data, NOW), t = texts(r).join('\n');
  assert.match(t, /P-2 .* second free trial/);
  assert.match(t, /P-2 .* asks for FJD 15 but is marked Free trial approved/);
  assert.deepEqual(plain(r.repairs.map(x => x.type + ':' + x.row)), ['applyPayment:4']);
});

test('text in Paid until, bad category, missing consent and shop page, orphan products, duplicates', () => {
  const ctx = load(), b = base(ctx);
  b.data.tabs.Registrations[1] = b.row({ ...b.shop, 'Plan': 'Vinaka Featured', 'Paid until': 'not paid', 'Category': 'Fishing', 'Listing consent': '', 'Shop page': '' });
  b.data.tabs.Registrations.push(b.row({ 'Reference': 'BHF-C1', 'Joining as': 'Customer', 'Name': 'Vili', 'Email': 'v@example.test', 'Received': 'yesterday' }));
  b.data.tabs.Registrations.push(b.row({ 'Reference': 'BHF-C2', 'Joining as': 'Customer', 'Name': 'Vili', 'Email': 'V@example.test', 'Received': new Date() }));
  b.data.tabs.Products.push(['PR-1', 'BHF-GONE', 'Lots', '', '', '', 'Yes', NOW]);
  const r = ctx.healthFindings_(b.data, NOW), t = texts(r).join('\n');
  assert.match(t, /"Paid until" holds the text "not paid"/);
  assert.match(t, /category "Fishing" is not one of the 22/);
  assert.match(t, /"Listing consent" is not Yes/);
  assert.match(t, /no "Shop page" address/);
  assert.match(t, /PR-1 "Lots" belongs to shop BHF-GONE/);
  assert.match(t, /Vili is registered twice as Customer \(rows 3 and 4/);
  assert.match(t, /"Received" is text/);
  assert.deepEqual(plain(r.repairs.map(x => x.type + ':' + x.row + ':' + x.col)), ['paidUntilText:2:' + (b.head.indexOf('Paid until') + 1)]);
});

test('no recorded taps for live shops is reported as information', () => {
  const ctx = load(), b = base(ctx);
  b.data.tabs.Clicks = [ctx.CLICKS_HEAD];
  assert.match(texts(ctx.healthFindings_(b.data, NOW)).join('\n'), /Info: No WhatsApp, Call or Map taps/);
});

test('every page that loads website-templates.js loads shop-categories.js first', () => {
  for (const f of fs.readdirSync('public').filter(n => n.endsWith('.html'))) {
    const s = fs.readFileSync('public/' + f, 'utf8'), t = s.indexOf('src="/website-templates.js"');
    if (t < 0) continue;
    const c = s.indexOf('src="/shop-categories.js"');
    assert.ok(c >= 0 && c < t, f + ' must load /shop-categories.js before /website-templates.js');
  }
});

test('phone GPS is allowed for this site only; camera and microphone stay blocked', async () => {
  const { default: c } = await import('../next.config.mjs');
  const h = Object.fromEntries((await c.headers())[0].headers.map(x => [x.key, x.value]));
  assert.equal(h['Permissions-Policy'], 'camera=(), microphone=(), geolocation=(self)');
});
