// Pages may only load code and data from this site, Google Fonts, the registrations
// Apps Script and the image hosts the mall uses (Drive photos and Shopify product images).
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://lh3.googleusercontent.com https://cdn.shopify.com",
  "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join('; ');

const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
      { key: 'Content-Security-Policy', value: CSP },
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    ] }];
  },
  async rewrites() {
    // The main address opens the mall, so one link does everything.
    return [
      { source: "/", destination: "/market.html" },
      { source: "/shop/:slug", destination: "/shop.html" },
      { source: "/dashboard", destination: "/dashboard.html" },
      { source: "/manage", destination: "/manage.html" },
    ];
  },
  async redirects() {
    return [
      { source: "/join", destination: "/register.html", permanent: false },
      { source: "/register", destination: "/register.html", permanent: false },
      { source: "/plans", destination: "/plans.html", permanent: false },
      { source: "/mall", destination: "/", permanent: false },
      { source: "/myshop", destination: "/dashboard", permanent: false },
      { source: "/market", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
