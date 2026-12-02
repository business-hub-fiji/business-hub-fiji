/**
 * Business Hub Fiji - BSP QR plan payments, receipt checks and reminders.
 * Add to the SAME Apps Script project as Code.gs. Uses the existing BSP QR (/pay-qr.png).
 *
 * Flow:
 *  1. The business requests a plan on /plans and pays the amount shown by scanning the BSP QR,
 *     with the payment reference (P-YYMMDD-XXXX) in the note.
 *  2. On the same page it enters the receipt number from its banking or wallet app.
 *     It is saved in the Payments tab (column J) and you get an email to check the BSP wallet.
 *  3. When the money is in the wallet, set Status to Paid. The plan, badge and "Paid until" update,
 *     and the business gets an email saying its plan is active.
 *     Paid is refused (and set back to Requested with a note) when there is no receipt number
 *     or the amount does not match the plan price.
 *  4. Seven days and one day before "Paid until", the business is emailed a renewal link.
 *     This runs from the daily health check.
 */

/** At most `max` calls per `seconds` for one key. Returns false when over the limit. */
function throttle_(key, max, seconds) {
  var cache = CacheService.getScriptCache();
  var id = 'thr_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(key)));
  var now = Date.now(), cur = null;
  try { cur = JSON.parse(cache.get(id) || 'null'); } catch (e) { cur = null; }
  if (!cur || cur.exp <= now) cur = { n: 0, exp: now + seconds * 1000 };
  if (cur.n >= max) return false;
  cur.n++;
  cache.put(id, JSON.stringify(cur), Math.max(1, Math.ceil((cur.exp - now) / 1000)));
  return true;
}

/** True while more than MAIL_RESERVE emails are left today. Below that, only approved shops,
 *  bookings and payments send mail; registrations and new-shop login codes wait. */
var MAIL_RESERVE = 30;
function spareMail_() {
  try { return MailApp.getRemainingDailyQuota() > MAIL_RESERVE; } catch (e) { return true; }
}

/** Six-digit login code from a secure random UUID, not Math.random. */
function secureCode_() {
  var hex = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  return ('000000' + (parseInt(hex, 16) % 1000000)).slice(-6);
}

/** Why a Payments row may not be applied yet, or '' when it is fine. v = the row values. */
function paymentProblem_(v) {
  var status = String(v[8]), plan = String(v[4]), months = Number(v[5]) || 1, amount = Number(v[6]);
  var receipt = String(v[9] == null ? '' : v[9]).replace(/^'/, '').trim();
  if (status === 'Free trial approved' && plan !== TRIAL)
    return 'Free trial approved is only for "' + TRIAL + '". For a paid plan, check the BSP wallet, add the receipt number in column J and set Paid.';
  if (status === 'Paid') {
    if (!/^[A-Za-z0-9][A-Za-z0-9 \-\/]{3,39}$/.test(receipt))
      return 'Add the BSP / M-PAiSA receipt number in column J before setting Paid.';
    if (PLANS[plan] && amount !== PLANS[plan].price * months)
      return 'Amount FJD ' + amount + ' does not match ' + plan + ' for ' + months + ' month(s) (FJD ' + (PLANS[plan].price * months) + '). Correct the amount, then set Paid.';
  }
  return '';
}

/** The business sends its receipt number after paying by the BSP QR. */
function planReceipt_(raw) {
  if (raw.website) return { ok: true };
  var payRef = cut_(raw.payment_ref, 20).toUpperCase(), shopRef = cut_(raw.shop_ref, 20).toUpperCase();
  var receipt = cut_(raw.receipt, 40).replace(/\s+/g, ' ');
  if (!/^P-\d{6}-[A-Z0-9]{4}$/.test(payRef) || !/^BHF-\d{6}-[A-Z0-9]{4}$/.test(shopRef))
    return { ok: false, error: 'This payment could not be matched. WhatsApp us your receipt instead.' };
  if (!/^[A-Za-z0-9][A-Za-z0-9 \-\/]{3,39}$/.test(receipt))
    return { ok: false, error: 'Enter the receipt or transaction number from your banking or wallet app (letters and numbers only).' };
  if (!throttle_('receipt_' + payRef, 5, 3600)) return { ok: false, error: 'Too many tries. Please WhatsApp us your receipt.' };

  var pay = book_().getSheetByName(PAYMENTS_SHEET);
  if (!pay) return { ok: false, error: 'Plans are not set up yet.' };
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (err) { return { ok: false, error: 'We are busy right now. Please try again in a minute.' }; }
  var found = null;
  try {
    var values = pay.getDataRange().getValues();
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][0]) !== payRef || String(values[r][2]) !== shopRef) continue;
      var v = values[r];
      if (String(v[8]) !== 'Requested') return { ok: false, error: 'This payment is already ' + String(v[8]).toLowerCase() + '. WhatsApp us if something is wrong.' };
      var existing = String(v[9] || '').replace(/^'/, '').trim();
      if (existing && existing !== receipt) return { ok: false, error: 'A different receipt number is already saved for this payment. WhatsApp us to correct it.' };
      pay.getRange(r + 1, 10).setValue(safe_(receipt));
      pay.getRange(r + 1, 12).setValue('Receipt sent by the business ' + Utilities.formatDate(new Date(), 'Pacific/Fiji', 'd MMM yyyy, h:mm a') + '. Check the BSP wallet, then set Paid.');
      found = { amount: v[6], business: String(v[3]).replace(/^'/, ''), plan: String(v[4]) };
      break;
    }
  } finally { lock.releaseLock(); }
  if (!found) return { ok: false, error: 'This payment could not be matched. WhatsApp us your receipt instead.' };
  try {
    MailApp.sendEmail(HUB_EMAIL, 'Receipt sent for ' + payRef + ': ' + found.business + ' - FJD ' + found.amount,
      found.business + ' (' + shopRef + ') says it paid FJD ' + found.amount + ' for ' + found.plan + '.\nReceipt number: ' + receipt +
      '\n\nCheck the BSP wallet for this amount and receipt. If it is there, open the Payments tab and set ' + payRef +
      ' to Paid. The plan and badge switch on by themselves and the business is emailed.\nIf it is not there, set it to Cancelled and contact them.',
      { name: SENDER_NAME });
  } catch (err) { console.error('Receipt alert failed: ' + err); }
  return { ok: true, reference: payRef };
}

/** Tell the business its plan is on. row/head come from the Registrations sheet. */
function planActiveEmail_(row, head, plan, until) {
  var email = String(row[head.indexOf('Email')] || '').replace(/^'/, '').trim();
  if (!EMAIL_RE.test(email)) return;
  var name = String(row[head.indexOf('Business name')] || '').replace(/^'/, '');
  var slug = String(row[head.indexOf('Shop page')] || '');
  MailApp.sendEmail(email, 'Your ' + plan + ' plan is active',
    'Bula ' + name + ',\n\nVinaka for your payment. Your ' + plan + ' plan is now active until ' +
    Utilities.formatDate(until, 'Pacific/Fiji', 'd MMM yyyy') + '. Your badge shows in the mall now.' +
    (slug ? '\n\nYour shop: ' + SITE + '/shop/' + slug : '') +
    '\n\nQuestions? Reply to this email or WhatsApp +679 ' + PAY_TO + '.\n\nBusiness Hub Fiji',
    { name: SENDER_NAME, replyTo: HUB_EMAIL });
}

/** Renewal reminders 7 days and 1 day before "Paid until". Each is sent once per plan period. */
function sendPlanReminders_() {
  var reg = sheet_(), values = reg.getDataRange().getValues(), head = values[0].map(String), props = PropertiesService.getScriptProperties();
  var at = function (h) { return head.indexOf(h); };
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var sent = 0;
  for (var r = 1; r < values.length; r++) {
    var v = values[r], plan = String(v[at('Plan')] || ''), until = v[at('Paid until')];
    if (v[at('Joining as')] !== 'Business' || !PLANS[plan] || Object.prototype.toString.call(until) !== '[object Date]') continue;
    var days = Math.round((new Date(until).setHours(0, 0, 0, 0) - today) / 86400000);
    var stage = days >= 0 && days <= 1 ? 'final' : days > 1 && days <= 7 ? 'week' : '';
    if (!stage) continue;
    var ref = String(v[at('Reference')]), key = 'remind_' + ref + '_' + Utilities.formatDate(until, 'Pacific/Fiji', 'yyyyMMdd') + '_' + stage;
    if (props.getProperty(key)) continue;
    var email = String(v[at('Email')] || '').replace(/^'/, '').trim();
    if (!EMAIL_RE.test(email)) continue;
    var name = String(v[at('Business name')] || '').replace(/^'/, '');
    MailApp.sendEmail(email, 'Your ' + plan + ' plan ends ' + (stage === 'final' ? 'tomorrow' : 'on ' + Utilities.formatDate(until, 'Pacific/Fiji', 'd MMM')),
      'Bula ' + name + ',\n\nYour ' + plan + ' plan ends on ' + Utilities.formatDate(until, 'Pacific/Fiji', 'd MMM yyyy') +
      '. After that your badge and top spot switch off, and your shop stays in the mall on ' + FREE_PLAN + '.' +
      '\n\nTo renew, choose your plan here and pay by the same BSP QR:\n' + SITE + '/plans?ref=' + encodeURIComponent(ref) +
      '\n\nVinaka,\nBusiness Hub Fiji', { name: SENDER_NAME, replyTo: HUB_EMAIL });
    props.setProperty(key, new Date().toISOString());
    sent++;
  }
  return sent;
}
