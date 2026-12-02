const { test } = require('node:test');
const assert = require('node:assert/strict');
const c = require('../lib/recruitment.cjs');

test('invitation for a category links its website template and a pre-filled registration', () => {
  const text = c.offer({ name: 'Sunny Carwash', type: 'Carwash' });
  assert.match(text, /^Bula Sunny Carwash,/);
  assert.match(text, /website-templates\.html\?category=Carwash/);
  assert.match(text, /\/join\?category=Carwash#business/);
  assert.match(text, /two months/);
  assert.match(text, /decline to continue/);
  assert.match(text, /stop following up/);
  assert.match(c.offer({ name: 'X', type: 'Salon, barber & spa' }), /category=Salon%2C%20barber%20%26%20spa/);
  assert.match(c.offer({ name: 'X', type: 'car washes' }), /\/register and view plans/);
  assert.equal(c.categories.length, 22);
  assert.equal(c.towns.length, 15);
});

test('only businesses with no website listed are kept', () => {
  const r = c.withoutWebsite([{ id: 'a' }, { id: 'b', websiteUri: 'https://b.example' }, { id: 'c', websiteUri: '' }, null]);
  assert.deepEqual(r.places.map(x => x.id), ['a', 'c']);
  assert.equal(r.hidden, 2);
  assert.deepEqual(c.withoutWebsite(undefined), { places: [], hidden: 0 });
});

test('Google Maps phone numbers become WhatsApp numbers, or nothing', () => {
  assert.equal(c.waNumber({ nationalPhoneNumber: '921 1153' }), '6799211153');
  assert.equal(c.waNumber({ internationalPhoneNumber: '+679 670 0000', nationalPhoneNumber: '670 0000' }), '6796700000');
  assert.equal(c.waNumber({ nationalPhoneNumber: '12' }), '');
  assert.equal(c.waNumber({}), '');
});

test('search route asks Google for phones, hides businesses with websites, and needs the operator key', async () => {
  process.env.RECRUIT_OPERATOR_TOKEN = 'k'.repeat(40);
  process.env.GOOGLE_PLACES_API_KEY = 'test-key';
  let sent;
  global.fetch = async (url, opts) => { sent = { url, opts }; return { ok: true, json: async () => ({ places: [{ id: '1', displayName: { text: 'No Site Wash' }, nationalPhoneNumber: '921 1153' }, { id: '2', displayName: { text: 'Has Site' }, websiteUri: 'https://x.example' }], nextPageToken: 'n' }) }; };
  const { POST } = await import('../app/api/recruit/route.js');
  const call = (body, key = 'k'.repeat(40)) => POST(new Request('https://bhf.test/api/recruit', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  assert.equal((await call({ action: 'discover', area: 'Lautoka', type: 'Carwash' }, 'wrong')).status, 401);
  const res = await (await call({ action: 'discover', area: 'Lautoka', type: 'Carwash' })).json();
  assert.deepEqual(res.places.map(p => p.id), ['1']);
  assert.equal(res.hiddenWithWebsite, 1);
  assert.match(sent.opts.headers['X-Goog-FieldMask'], /places\.nationalPhoneNumber/);
  assert.match(JSON.parse(sent.opts.body).textQuery, /^Carwash in Lautoka, Fiji$/);
  const all = await (await call({ action: 'discover', area: 'Lautoka', type: 'Carwash', noWebsiteOnly: false })).json();
  assert.equal(all.places.length, 2);
  delete global.fetch;
});
