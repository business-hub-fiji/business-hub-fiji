/* Business Hub Fiji - Vercel Web Analytics (visitor counts only).
 * Loaded on public pages. Before anything is sent, the address is cut back to the page path:
 * query strings (?welcome=BHF-..., ?ref=..., booking tokens) and #fragments never leave the device.
 * The site-wide Referrer-Policy (strict-origin, next.config.mjs) stops page addresses leaking as referrers.
 * Private and admin pages are never counted, even if this file is added to them by mistake. */
(function () {
  'use strict';
  var PRIVATE = /^\/(dashboard|manage|bookings|booking-status|recruit|myshop)(\.html)?(\/|$)|-preview(\.html)?$/;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  window.va('beforeSend', function (event) {
    try {
      var url = new URL(event.url);
      if (PRIVATE.test(url.pathname)) return null;
      url.search = '';
      url.hash = '';
      event.url = url.toString();
      // The page someone came from can carry the same private details, so keep only its origin.
      if (event.referrer) {
        try { event.referrer = new URL(event.referrer).origin + '/'; } catch (e) { event.referrer = ''; }
      }
      return event;
    } catch (e) {
      return null;
    }
  });
  var s = document.createElement('script');
  s.defer = true;
  s.src = '/_vercel/insights/script.js';
  document.head.appendChild(s);
})();
