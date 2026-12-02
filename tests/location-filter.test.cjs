const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = require('../public/location-filter.js');

test('GPS picks the nearest supported town', () => {
  assert.equal(L.nearestTown(-17.61, 177.46).name, 'Lautoka');
  assert.equal(L.nearestTown(-17.755, 177.443).name, 'Nadi');          // Nadi airport
  assert.equal(L.nearestTown(-18.15, 178.45).name, 'Suva');
  assert.equal(L.nearestTown(-16.43, 179.37).name, 'Labasa');
  assert.equal(L.nearestTown(-16.69, -179.88).name, 'Taveuni');       // Matei, across the 180° line
});

test('far from every town falls back to all areas', () => {
  assert.equal(L.nearestTown(-19.06, 178.17), null);                  // Kadavu
  assert.equal(L.nearestTown(-33.87, 151.21), null);                  // Sydney
});

test('town matching uses whole words and handles Taveuni villages', () => {
  assert.equal(L.matches('Lautoka', 'Lautoka'), true);
  assert.equal(L.matches('Luvu Seaside, Lautoka', 'Lautoka'), true);
  assert.equal(L.matches('Labasa', 'Ba'), false);
  assert.equal(L.matches('Ba Town', 'Ba'), true);
  assert.equal(L.matches('Matei', 'Taveuni'), true);
  assert.equal(L.matches('Nadi', 'Lautoka'), false);
  assert.equal(L.matches('', L.ALL), true);
  assert.equal(L.matches('Anywhere', ''), true);
});

test('area list matches the towns businesses can register with', () => {
  const reg = fs.readFileSync('public/register.html', 'utf8');
  const sel = reg.slice(reg.indexOf('<select id="town"'), reg.indexOf('</select>', reg.indexOf('<select id="town"')));
  const towns = [...sel.matchAll(/<option>([^<]+)<\/option>/g)].map(m => m[1]).filter(t => !/^Other/.test(t));
  assert.deepEqual(L.TOWNS.map(t => t.name).sort(), towns.sort());
});

test('market page loads the location filter before its main script and has the controls', () => {
  const s = fs.readFileSync('public/market.html', 'utf8');
  assert.ok(s.indexOf('src="/location-filter.js"') > 0 && s.indexOf('src="/location-filter.js"') < s.indexOf('BHFLocation.attach'));
  for (const id of ['area', 'gps', 'area-status']) assert.match(s, new RegExp('id="' + id + '"'));
  assert.match(s, /<label for="area">Your area<\/label>/);
});
