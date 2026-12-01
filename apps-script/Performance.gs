/**
 * Business Hub Fiji - business performance and upgrade offers.
 * Add to the SAME Apps Script project as Code.gs.
 *
 * - Every payment a business records in its Business desk (and every sale it voids) adds a row to
 *   the "Performance" tab: when, which shop, document number, amount and method. Customer names are
 *   never copied here. Future upgrades, promotions and commission can be worked out from this tab.
 * - The daily health check adds a line summing yesterday's transactions per shop.
 * - When a shop's 5th subscription payment is marked Paid, the business is invited to move up to
 *   Tabua Premium (Business Hub advertising room) and the hub is told.
 */
var PERFORMANCE_SHEET = 'Performance';
var PERFORMANCE_HEAD = ['Time', 'Shop ref', 'Business', 'Event', 'Document', 'Amount (FJD)', 'Method'];
var UPGRADE_AFTER_PAYMENTS = 5;

/** New payments and voids between two Business desk states. Pure, for tests. */
function perfEvents_(before, after) {
  var seenPay = {}, wasVoid = {}, out = [];
  ((before && before.documents) || []).forEach(function (d) {
    (d.payments || []).forEach(function (p) { seenPay[p.id] = true; });
    if (d.voided) wasVoid[d.id] = true;
  });
  ((after && after.documents) || []).forEach(function (d) {
    (d.payments || []).forEach(function (p) {
      if (!seenPay[p.id]) out.push({ at: p.at, event: 'Payment received', document: d.number, amount: p.amount / 100, method: p.method });
    });
    if (d.voided && !wasVoid[d.id] && d.kind !== 'quote') {
      // Only money actually received counts; paid documents cannot be voided, so this is normally 0.
      var paid = (d.payments || []).reduce(function (n, p) { return n + p.amount; }, 0);
      out.push({ at: d.voided_at || '', event: 'Sale voided', document: d.number, amount: -paid / 100, method: '' });
    }
  });
  return out;
}

/** Append Business desk events to the Performance tab. */
function recordPerformance_(ss, ref, business, events) {
  if (!events.length) return;
  var sh = ss.getSheetByName(PERFORMANCE_SHEET);
  if (!sh) {
    sh = ss.insertSheet(PERFORMANCE_SHEET);
    sh.getRange(1, 1, 1, PERFORMANCE_HEAD.length).setValues([PERFORMANCE_HEAD])
      .setFontWeight('bold').setBackground('#10213c').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, sh.getMaxRows() - 1, 1).setNumberFormat('d mmm yyyy, h:mm am/pm');
    sh.getRange(2, 6, sh.getMaxRows() - 1, 1).setNumberFormat('0.00');
  }
  var now = new Date();
  sh.getRange(sh.getLastRow() + 1, 1, events.length, PERFORMANCE_HEAD.length).setValues(events.map(function (e) {
    return [e.at ? new Date(e.at) : now, ref, safe_(business), e.event, e.document, e.amount, e.method];
  }));
}

/** Totals per shop for one day of Performance rows. Pure, for tests. rows include the heading row. */
function performanceDay_(rows, dayStart, dayEnd) {
  var by = {};
  for (var i = 1; i < (rows || []).length; i++) {
    var r = rows[i], t = r[0];
    if (Object.prototype.toString.call(t) !== '[object Date]' || t < dayStart || t >= dayEnd) continue;
    // Group by shop reference: two shops can share a business name but never a reference.
    var ref = String(r[1] || ''), name = String(r[2] || '');
    var k = ref || 'name:' + name;
    by[k] = by[k] || { ref: ref, business: name || ref, payments: 0, amount: 0 };
    if (r[3] === 'Payment received') by[k].payments++;
    by[k].amount = Math.round((by[k].amount + Number(r[5] || 0)) * 100) / 100;
  }
  return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.amount - a.amount; });
}

/** After the 5th applied Paid subscription payment, invite the business to Tabua Premium. */
function upgradeOffer_(pay, shopRef, regRow, head, plan) {
  if (plan === 'Tabua Premium') return false;
  var paid = pay.getDataRange().getValues().filter(function (v) {
    return String(v[2]) === shopRef && v[8] === 'Paid' && v[10];
  }).length;
  if (paid !== UPGRADE_AFTER_PAYMENTS) return false;
  var name = String(regRow[head.indexOf('Business name')] || '').replace(/^'/, '');
  var email = String(regRow[head.indexOf('Email')] || '').replace(/^'/, '').trim();
  var link = SITE + '/plans?ref=' + encodeURIComponent(shopRef);
  if (EMAIL_RE.test(email)) MailApp.sendEmail(email, 'Vinaka for 5 payments: your Business Hub advertising room is ready',
    'Bula ' + name + ',\n\nYou have now made ' + UPGRADE_AFTER_PAYMENTS + ' subscription payments with Business Hub Fiji. Vinaka!\n\n' +
    'Your next level is Tabua Premium, the Business Hub advertising room:\n' +
    '- a promo video, reel or short made for your business every month and posted on Business Hub\'s social media pages\n' +
    '- your posts first and more often, to help your reach\n- 12 photos and 100 products on your shop website\n- a monthly report of customer taps\n\n' +
    'Move up here, paying by the same BSP QR: ' + link + '\n\nBusiness Hub Fiji', { name: SENDER_NAME, replyTo: HUB_EMAIL });
  MailApp.sendEmail(HUB_EMAIL, 'Upgrade offer sent: ' + name + ' (' + UPGRADE_AFTER_PAYMENTS + ' payments)',
    name + ' (' + shopRef + ') has made ' + UPGRADE_AFTER_PAYMENTS + ' paid subscription payments and was invited to Tabua Premium.' +
    (EMAIL_RE.test(email) ? '' : '\nThere is no valid email on file, so contact them on WhatsApp.') + '\nPerformance: see the Performance tab.', { name: SENDER_NAME });
  return true;
}
