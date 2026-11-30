const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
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
