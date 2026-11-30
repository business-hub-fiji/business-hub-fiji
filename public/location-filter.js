/* Business Hub Fiji - "Your area" filter for the mall.
 * Phone GPS picks the nearest supported town. The coordinates are used once, on the
 * device, and never stored or sent anywhere; only the chosen town name is remembered.
 * Towns match the registration form, so a shop's "Town/area" lines up with the filter.
 * Results use each business's registered town, not exact distance or delivery coverage. */
(function (root) {
  'use strict';
  var TOWNS = [
    { name: 'Suva', lat: -18.1416, lng: 178.4419 },
    { name: 'Nasinu', lat: -18.0667, lng: 178.5000 },
    { name: 'Nausori', lat: -18.0333, lng: 178.5333 },
    { name: 'Lami', lat: -18.1167, lng: 178.4167 },
    { name: 'Navua', lat: -18.2167, lng: 178.1667 },
    { name: 'Lautoka', lat: -17.6167, lng: 177.4500 },
    { name: 'Nadi', lat: -17.8000, lng: 177.4167 },
    { name: 'Ba', lat: -17.5333, lng: 177.6833 },
    { name: 'Tavua', lat: -17.4433, lng: 177.8603 },
    { name: 'Rakiraki', lat: -17.3550, lng: 178.0950 },
    { name: 'Sigatoka', lat: -18.1414, lng: 177.5069 },
    { name: 'Labasa', lat: -16.4167, lng: 179.3833 },
    { name: 'Savusavu', lat: -16.7833, lng: 179.3333 },
    { name: 'Taveuni', lat: -16.7700, lng: -179.9500 },
    { name: 'Levuka', lat: -17.6833, lng: 178.8333 }
  ];
  var ALL = 'All areas', MAX_KM = 60, KEY = 'bhf_area';

  function km(aLat, aLng, bLat, bLng) {
    var r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
    var h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.pow(Math.sin(dLng / 2), 2);
    return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  /** Nearest supported town within MAX_KM, or null. Works across the 180° line (Taveuni). */
  function nearestTown(lat, lng) {
    var best = null, bestKm = Infinity;
    TOWNS.forEach(function (t) { var d = km(lat, lng, t.lat, t.lng); if (d < bestKm) { best = t; bestKm = d; } });
    return best && bestKm <= MAX_KM ? { name: best.name, km: Math.round(bestKm) } : null;
  }
  /** Does a listing's free-text town belong to the chosen area? Whole words only, so Ba ≠ Labasa. */
  function matches(listingTown, area) {
    if (!area || area === ALL) return true;
    var t = String(listingTown || '').toLowerCase(), a = String(area).toLowerCase();
    var aliases = a === 'taveuni' ? ['taveuni', 'matei', 'somosomo', 'waiyevo'] : [a];
    return aliases.some(function (x) { return new RegExp('(^|[^a-z])' + x + '([^a-z]|$)').test(t); });
  }
  function isTown(name) { return TOWNS.some(function (t) { return t.name === name; }); }

  /** Wire the select, GPS button and status line on the mall page. */
  function attach(o) {
    var select = o.select, button = o.button, status = o.status, area = ALL;
    select.textContent = '';
    [ALL].concat(TOWNS.map(function (t) { return t.name; })).forEach(function (n) {
      var op = document.createElement('option'); op.value = op.textContent = n; select.appendChild(op);
    });
    function say(text) { status.textContent = text; }
    function set(name, how) {
      area = isTown(name) ? name : ALL; select.value = area;
      try { localStorage.setItem(KEY, area); } catch (e) {}
      if (how) say(how);
      o.onChange();
    }
    function locate(auto) {
      if (!navigator.geolocation) { if (!auto) say('This browser cannot share location. Choose your area instead.'); return; }
      button.disabled = true; say('Finding your local market…');
      navigator.geolocation.getCurrentPosition(function (p) {
        button.disabled = false;
        var t = nearestTown(p.coords.latitude, p.coords.longitude);
        if (t) set(t.name, 'Showing shops registered in ' + t.name + ', your nearest town. Choose another area or All areas any time.');
        else set(ALL, 'You are more than ' + MAX_KM + ' km from the towns we cover, so all areas are shown.');
      }, function (err) {
        button.disabled = false;
        say(err && err.code === 1 ? 'Location is turned off for this site. Choose your area, or allow location and tap Use phone GPS.' : 'We could not get your location. Choose your area instead.');
      }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
    }
    select.addEventListener('change', function () { set(select.value, select.value === ALL ? 'Showing all areas.' : 'Showing shops registered in ' + select.value + '.'); });
    button.addEventListener('click', function () { locate(false); });

    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    if (saved) { area = isTown(saved) ? saved : ALL; select.value = area; if (area !== ALL) say('Showing shops registered in ' + area + '.'); }
    else locate(true);
    return { current: function () { return area; } };
  }

  var api = { TOWNS: TOWNS, ALL: ALL, km: km, nearestTown: nearestTown, matches: matches, attach: attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BHFLocation = api;
})(this);
