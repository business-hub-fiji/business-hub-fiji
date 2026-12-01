const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const appended = [];
  const ctx = { URL, window: {}, document: { createElement: () => ({}), head: { appendChild: (s) => appended.push(s) } } };
  vm.runInNewContext(fs.readFileSync('public/analytics.js', 'utf8'), ctx);
  const hook = ctx.window.vaq.find((a) => a[0] === 'beforeSend')[1];
  return { hook, send: (url) => { const e = hook({ type: 'pageview', url }); return e && e.url; }, appended };
}

test('analytics loads the Vercel script once', () => {
  const { appended } = load();
  assert.equal(appended.length, 1);
  assert.equal(appended[0].src, '/_vercel/insights/script.js');
});

test('query strings and fragments are removed before sending', () => {
  const { send } = load();
  assert.equal(send('https://business-hub-fiji.vercel.app/?welcome=BHF-123456-AB12&biz=1'), 'https://business-hub-fiji.vercel.app/');
  assert.equal(send('https://business-hub-fiji.vercel.app/booking.html?shop=petra#x'), 'https://business-hub-fiji.vercel.app/booking.html');
  assert.equal(send('https://business-hub-fiji.vercel.app/shop/petra-enterprise'), 'https://business-hub-fiji.vercel.app/shop/petra-enterprise');
});

test('private and admin pages are never counted', () => {
  const { send } = load();
  for (const p of ['/dashboard', '/dashboard.html?ref=BHF-1', '/manage', '/bookings.html', '/booking-status.html?t=x', '/recruit', '/pamphlet-preview.html', '/shopify-preview.html']) {
    assert.equal(send('https://business-hub-fiji.vercel.app' + p), null, p);
  }
  assert.equal(send('not a url'), null);
});

test('only public pages include the analytics script', () => {
  const pub = ['market', 'shop', 'register', 'plans', 'booking', 'website-templates', 'shopify-listing-policy'];
  for (const f of fs.readdirSync('public').filter((f) => f.endsWith('.html'))) {
    const has = fs.readFileSync('public/' + f, 'utf8').includes('src="/analytics.js"');
    assert.equal(has, pub.includes(f.replace('.html', '')), f);
  }
});

test('the page a visitor came from is cut back to the site origin', () => {
  const { hook } = load();
  const e = hook({ type: 'pageview', url: 'https://business-hub-fiji.vercel.app/', referrer: 'https://business-hub-fiji.vercel.app/dashboard?ref=BHF-123456-AB12' });
  assert.equal(e.url, 'https://business-hub-fiji.vercel.app/');
  assert.equal(e.referrer, 'https://business-hub-fiji.vercel.app/');
});

test('browsers only ever send the site origin as the referrer', () => {
  const cfg = fs.readFileSync('next.config.mjs', 'utf8');
  assert.match(cfg, /key: 'Referrer-Policy', value: 'strict-origin' }/);
});
