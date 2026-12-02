/**
 * Business Hub Fiji - daily workflow health check.
 *
 * Add this file to the SAME Apps Script project as Code.gs and Bookings.gs.
 * Run installHealthCheck() once from the editor. After that it runs every morning
 * (Fiji time), writes its findings to the "Health check" tab and emails the hub
 * address when something needs attention.
 *
 * It only repairs things that cannot change a customer's or a business's outcome:
 *  - a payment marked Paid / Free trial approved that was never applied (for example
 *    because it was pasted or edited by a tool, which does not fire onEdit) is applied
 *    with the same applyPayment_ the sheet uses when you edit the Status by hand;
 *  - words typed into a "Paid until" date cell are moved into a cell note (the app
 *    already treats them as blank).
 * Everything else is reported with the fix to make, and is left for you to decide.
 */
var HEALTH_SHEET = 'Health check';
var HEALTH_HEAD = ['Checked', 'Level', 'Area', 'Finding', 'What to do', 'Auto-fixed'];

/** Run once from the editor: daily trigger at about 6:40am Fiji time. */
function installHealthCheck() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runHealthCheck') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('runHealthCheck').timeBased().everyDays(1).atHour(6).nearMinute(40)
    .inTimezone('Pacific/Fiji').create();
  runHealthCheck();
}

/** Run any time from the editor, or let the daily trigger run it. */
function runHealthCheck() {
  var ss = book_(), props = PropertiesService.getScriptProperties().getProperties();
  var data = { tabs: {}, props: props, sheetIds: {} };
  [SHEET_NAME, PRODUCTS_SHEET, PAYMENTS_SHEET, CLICKS_SHEET, REPORTS_SHEET, SUMMARY_SHEET].forEach(function (name) {
    var sh = ss.getSheetByName(name);
    data.tabs[name] = sh ? sh.getDataRange().getValues() : null;
  });
  var result = healthFindings_(data, new Date());
  try {
    var perf = ss.getSheetByName(PERFORMANCE_SHEET), dayEnd = new Date(); dayEnd.setHours(0, 0, 0, 0);
    var dayStart = new Date(dayEnd.getTime() - 86400000);
    var totals = perf ? performanceDay_(perf.getDataRange().getValues(), dayStart, dayEnd) : [];
    result.findings.push({ level: 'Info', area: 'Performance', text: totals.length
      ? 'Yesterday: ' + totals.map(function (t) { return t.business + (t.ref ? ' (' + t.ref + ')' : '') + ' ' + t.payments + ' payment(s), FJD ' + t.amount.toFixed(2); }).join('; ') + '.'
      : 'No Business desk payments were recorded yesterday.', fix: '' });
  } catch (err) { console.error('performance summary: ' + err); }
  try {
    var reminded = sendPlanReminders_();
    if (reminded) result.findings.push({ level: 'Info', area: 'Plans', text: reminded + ' renewal reminder email(s) sent today.', fix: '' });
  } catch (err) { result.findings.push({ level: 'Warning', area: 'Plans', text: 'Renewal reminders could not be sent: ' + String(err.message || err).slice(0, 120), fix: 'Run runHealthCheck from the editor to see the error.' }); }

  // Safe repairs, each re-checked against the live sheet before it is applied.
  var reg = ss.getSheetByName(SHEET_NAME), pay = ss.getSheetByName(PAYMENTS_SHEET);
  result.repairs.forEach(function (fix) {
    try {
      if (fix.type === 'applyPayment' && pay) {
        var v = pay.getRange(fix.row, 1, 1, PAYMENTS_HEAD.length).getValues()[0];
        if (!v[10] && (v[8] === 'Paid' || v[8] === 'Free trial approved')) { applyPayment_(pay, fix.row); fix.finding.fixed = 'Applied'; }
      } else if (fix.type === 'paidUntilText' && reg) {
        var cell = reg.getRange(fix.row, fix.col), cur = cell.getValue();
        if (cur && !(cur instanceof Date)) {
          cell.setValue('').setNote('Was "' + String(cur).slice(0, 80) + '". Leave blank until a payment is marked Paid; the date then fills in automatically.');
          fix.finding.fixed = 'Moved to note';
        }
      }
    } catch (err) { fix.finding.fixed = 'Repair failed: ' + String(err.message || err).slice(0, 120); }
  });

  var out = ss.getSheetByName(HEALTH_SHEET) || ss.insertSheet(HEALTH_SHEET);
  out.clear();
  out.getRange(1, 1, 1, HEALTH_HEAD.length).setValues([HEALTH_HEAD])
    .setFontWeight('bold').setBackground('#10213c').setFontColor('#ffffff');
  out.setFrozenRows(1);
  var now = new Date();
  var rows = result.findings.length ? result.findings.map(function (f) {
    return [now, f.level, f.area, f.text, f.fix, f.fixed || ''];
  }) : [[now, 'OK', 'All', 'Every check passed.', '', '']];
  out.getRange(2, 1, rows.length, HEALTH_HEAD.length).setValues(rows).setWrap(true);
  out.getRange(2, 1, rows.length, 1).setNumberFormat('d mmm yyyy, h:mm am/pm');
  out.setColumnWidth(4, 420); out.setColumnWidth(5, 360);

  var open = result.findings.filter(function (f) { return f.level !== 'Info' && !f.fixed; });
  if (open.length) {
    MailApp.sendEmail(HUB_EMAIL, 'Business Hub Fiji health check: ' + open.length + ' item(s) need attention',
      open.map(function (f) { return '- [' + f.level + '] ' + f.area + ': ' + f.text + '\n  Fix: ' + f.fix; }).join('\n\n') +
      '\n\nFull list: the "Health check" tab of the registrations sheet.', { name: SENDER_NAME });
  }
  return result.findings;
}

/**
 * Pure checks: no Google services, so tests can run it.
 * data.tabs maps tab name -> 2D values (row 0 = headings) or null when the tab is missing.
 * Returns { findings: [{level, area, text, fix}], repairs: [{type, row, col, finding}] }.
 */
function healthFindings_(data, now) {
  var findings = [], repairs = [];
  var today = new Date(now.getTime()); today.setHours(0, 0, 0, 0);
  function add(level, area, text, fix) { var f = { level: level, area: area, text: text, fix: fix }; findings.push(f); return f; }
  function isDate(v) { return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime()); }
  function str(v) { return String(v == null ? '' : v).replace(/^'/, '').trim(); }

  var expected = {};
  expected[SHEET_NAME] = COLUMNS.map(function (c) { return c[0]; });
  expected[PRODUCTS_SHEET] = PRODUCTS_HEAD;
  expected[PAYMENTS_SHEET] = PAYMENTS_HEAD;
  expected[CLICKS_SHEET] = CLICKS_HEAD;
  expected[REPORTS_SHEET] = REPORTS_HEAD;
  Object.keys(expected).forEach(function (name) {
    var t = data.tabs[name];
    if (!t) { add('Error', name, 'The "' + name + '" tab is missing.', 'Run setup() from the Apps Script editor.'); return; }
    var head = (t[0] || []).map(str);
    var missing = expected[name].filter(function (h) { return head.indexOf(h) < 0; });
    if (missing.length) add('Error', name, 'Missing column(s): ' + missing.join(', ') + '.', 'Run setup() from the Apps Script editor. Do not rename column headings.');
  });
  if (!data.tabs[SUMMARY_SHEET]) add('Warning', SUMMARY_SHEET, 'The "Click summary" tab is missing.', 'Run setup() from the Apps Script editor.');

  var regT = data.tabs[SHEET_NAME] || [[]], rh = (regT[0] || []).map(str);
  var R = function (h) { return rh.indexOf(h); };
  var shops = {}, emails = {}, live = 0;
  for (var r = 1; r < regT.length; r++) {
    var v = regT[r], ref = str(v[R('Reference')]);
    if (!ref) continue;
    var who = str(v[R('Joining as')]), row = r + 1;
    var name = who === 'Business' ? str(v[R('Business name')]) || ref : str(v[R('Name')]) || ref;
    if (who === 'Business') shops[ref] = { row: row, name: name, plan: str(v[R('Plan')]), until: v[R('Paid until')], category: str(v[R('Category')]) };

    var em = str(v[R('Email')]).toLowerCase();
    if (em) { var key = who + '|' + em; if (emails[key]) add('Info', 'Registrations', name + ' is registered twice as ' + who + ' (rows ' + emails[key] + ' and ' + row + ', same email).', 'If it is the same person, set the older row\'s Status to Declined or delete it. Copy any phone number you want to keep first.'); else emails[key] = row; }

    if (R('Received') >= 0 && v[R('Received')] !== '' && !isDate(v[R('Received')]))
      add('Warning', 'Registrations', name + ' (row ' + row + '): "Received" is text, not a date.', 'Retype it as a date, for example 19 Nov 2026 3:38 am. The free website period is counted from this date.');

    if (who !== 'Business') continue;
    var until = v[R('Paid until')];
    if (until !== '' && until != null && !isDate(until)) {
      var f = add('Warning', 'Registrations', name + ' (row ' + row + '): "Paid until" holds the text "' + str(until).slice(0, 40) + '" instead of a date.', 'Leave it blank until paid; marking a payment Paid fills it in.');
      repairs.push({ type: 'paidUntilText', row: row, col: R('Paid until') + 1, finding: f });
    }
    if (CATEGORY_LIST.indexOf(str(v[R('Category')])) < 0)
      add('Error', 'Registrations', name + ' (row ' + row + '): category "' + str(v[R('Category')]) + '" is not one of the 22 mall categories, so it will not appear under any category.', 'Pick a category from the dropdown list in the registration form or dashboard.');
    var listed = typeof LISTED_STATUSES !== 'undefined' ? LISTED_STATUSES : ['Approved', 'Shop live'];
    if (str(v[R('Status')]) === 'New' || str(v[R('Status')]) === 'Contacted')
      add('Warning', 'Approvals', name + ' (row ' + row + ') registered and is waiting for approval, so it is not in the mall yet.', 'Check its registration number at ' + REGISTRY_URL + ', then set Status to Approved, or Declined.');
    var isLive = str(v[R('Listing')]) === 'Live' && listed.indexOf(str(v[R('Status')])) >= 0;
    if (isLive) {
      live++;
      if (str(v[R('Listing consent')]) !== 'Yes') add('Warning', 'Registrations', name + ' is set to Live but "Listing consent" is not Yes, so the mall hides it.', 'Get the owner\'s consent, then set Listing consent to Yes, or set Listing to Hidden.');
      if (!str(v[R('Shop page')])) add('Error', 'Registrations', name + ' is Live but has no "Shop page" address, so its shop link does not open.', 'Run setup() from the Apps Script editor; it fills in missing shop addresses.');
    }
    if (PLANS[str(v[R('Plan')])] && isDate(until) && until < today)
      add('Info', 'Plans', name + '\'s ' + str(v[R('Plan')]) + ' ended on ' + until.toDateString() + '. The badge no longer shows.', 'Contact the business about renewing.');
  }

  var payT = data.tabs[PAYMENTS_SHEET] || [[]], trials = {};
  for (var p = 1; p < payT.length; p++) {
    var pv = payT[p], pref = str(pv[0]);
    if (!pref) continue;
    var status = str(pv[8]), applied = pv[10], shopRef = str(pv[2]), plan = str(pv[4]) === TRIAL ? 'Vinaka Featured' : str(pv[4]);
    var amount = Number(pv[6]) || 0, shop = shops[shopRef], label = pref + ' (' + (shop ? shop.name : shopRef) + ')';
    if (!shop) { add('Error', 'Payments', label + ': shop reference ' + shopRef + ' does not match any business.', 'Correct the Shop ref, or set the Status to Cancelled.'); continue; }
    if ((status === 'Paid' || status === 'Free trial approved') && !applied) {
      var problem = typeof paymentProblem_ === 'function' ? paymentProblem_(pv) : '';
      if (problem) add('Warning', 'Payments', label + ' is ' + status + ' but cannot be applied: ' + problem, 'Fix the row, then set the Status again.');
      else {
        var pf = add('Warning', 'Payments', label + ' is ' + status + ' but was never applied to the shop\'s plan.', 'This is applied automatically by the health check.');
        repairs.push({ type: 'applyPayment', row: p + 1, finding: pf });
      }
    }
    if (status === 'Requested' && str(pv[9]))
      add('Warning', 'Payments', label + ': the business sent receipt ' + str(pv[9]) + ' for FJD ' + amount + '.', 'Check the BSP wallet. If the money is there, set Status to Paid; if not, set Cancelled and contact them.');
    if (status === 'Free trial approved') {
      if (trials[shopRef]) add('Warning', 'Payments', label + ' is the second free trial approved for this shop (first: ' + trials[shopRef] + ').', 'Only the first month is free. If they paid, change this row to Paid and fill in the M-PAiSA receipt no.; otherwise set it to Cancelled.');
      else trials[shopRef] = pref;
      if (amount > 0 && str(pv[4]) !== TRIAL) add('Warning', 'Payments', label + ' asks for FJD ' + amount + ' but is marked Free trial approved.', 'If the money arrived, change it to Paid and add the receipt number; if not, set it to Cancelled.');
    }
    if ((status === 'Paid' || status === 'Free trial approved') && applied && PLANS[plan] && isDate(shop.until) && shop.until >= today && shop.plan !== plan && !PLANS[shop.plan])
      add('Error', 'Plans', shop.name + ' has an approved ' + plan + ' payment (' + pref + ') and is paid until ' + shop.until.toDateString() + ', but its Plan cell says "' + (shop.plan || 'blank') + '", so no badge shows.', 'Set the Plan cell (Registrations row ' + shop.row + ') to ' + plan + ', or cancel the payment.');
  }
  for (var s in shops) if (PLANS[shops[s].plan] && !isDate(shops[s].until))
    add('Info', 'Plans', shops[s].name + ' is on ' + shops[s].plan + ' with no "Paid until" date, so it shows as a free listing.', 'Nothing to do until a payment for it is marked Paid.');

  var prodT = data.tabs[PRODUCTS_SHEET] || [[]], counts = {};
  for (var q = 1; q < prodT.length; q++) {
    var qv = prodT[q], pid = str(qv[0]), owner = str(qv[1]);
    if (!pid) continue;
    if (!shops[owner]) { add('Error', 'Products', pid + ' "' + str(qv[2]) + '" belongs to shop ' + owner + ', which does not exist.', 'Correct its Shop ref or delete the product.'); continue; }
    counts[owner] = (counts[owner] || 0) + 1;
  }
  for (var c in counts) {
    var cap = PLANS[shops[c].plan] && PLANS[shops[c].plan].key === 'premium' && isDate(shops[c].until) && shops[c].until >= today ? PREMIUM_PRODUCTS : MAX_PRODUCTS;
    if (counts[c] > cap) add('Warning', 'Products', shops[c].name + ' has ' + counts[c] + ' products; its plan allows ' + cap + '.', 'Ask them to remove some, or upgrade to Tabua Premium.');
  }

  var props = data.props || {};
  if (props.BHF_BOOKING_ENABLED !== '1' || !props.BHF_BOOKING_BOOK || !props.BHF_BOOKING_SECRET)
    add('Error', 'Bookings', 'Booking storage is not set up, so customers cannot send bookings.', 'Open the Apps Script editor and run installBookingAutomation once.');
  if (!props.SHEET_ID) add('Warning', 'Setup', 'SHEET_ID is not saved, so the web app depends on being bound to this sheet.', 'Run setup() from the Apps Script editor.');

  var clicks = data.tabs[CLICKS_SHEET];
  if (clicks && clicks.length < 2 && live > 0)
    add('Info', 'Clicks', 'No WhatsApp, Call or Map taps have been recorded yet for ' + live + ' live shop(s).', 'Tap a button on a live shop page once; a row should appear in Clicks within a minute. If none appears, the web app deployment needs redeploying.');

  return { findings: findings, repairs: repairs };
}
