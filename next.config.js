const path = require('path');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Pin the file-tracing root to this project. Without it Next walks up
  // and finds a stray package-lock.json in the user's home directory,
  // picks that as the root, and traces files from the wrong tree — which
  // both emits a build warning and can pull unrelated files into the
  // Cloudflare Worker bundle.
  outputFileTracingRoot: path.join(__dirname),

  experimental: {
    serverActions: { bodySizeLimit: '5mb' }
  },

  // /dept and /ldr were public, in the sitemap, and are almost certainly
  // indexed. Both are gone: departments moved into the portal behind
  // sign-in, and the LDR pages were removed outright.
  //
  // These are 302s, not 301s. A 301 is cached by browsers more or less
  // permanently, and if the unit ever puts a public department page back
  // at /dept/<slug>, every visitor who followed the old link once would
  // keep landing on the homepage with no way to notice. The cost of a
  // 302 is a little SEO equity on pages that are no longer public
  // anyway.
  //
  // Department slugs redirect home rather than to the portal on purpose:
  // sending a signed-out visitor from a search result to a login wall
  // reads as a broken site, not as a private page.
  async redirects() {
    return [
      { source: '/dept', destination: '/', permanent: false },
      { source: '/dept/:slug', destination: '/', permanent: false },
      { source: '/ldr', destination: '/', permanent: false },
      { source: '/ldr/:slug', destination: '/', permanent: false }
    ];
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.supabase.co' },
      { protocol: 'https', hostname: '**.neon.tech' }
    ]
  }
};

module.exports = nextConfig;
