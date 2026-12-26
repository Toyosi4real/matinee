const dev = process.env.NODE_ENV === 'development'
// The watch-together server is the only other place the page may talk to.
const rooms = process.env.NEXT_PUBLIC_ROOMS ? ` ${process.env.NEXT_PUBLIC_ROOMS} ${process.env.NEXT_PUBLIC_ROOMS.replace(/^http/, 'ws')}` : ''

// Pictures and films come from Wikimedia, facts about new films from TMDB, trailers from YouTube's no-cookie player. Nothing else may load.
const policy = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
  "img-src 'self' data: https://upload.wikimedia.org https://image.tmdb.org https://i.ytimg.com", "media-src 'self' blob: https://upload.wikimedia.org",
  'frame-src https://www.youtube-nocookie.com', `connect-src 'self'${rooms}${dev ? ' ws://localhost:* ws://127.0.0.1:*' : ''}`, "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')

/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  outputFileTracingIncludes: { '/**': ['./data/*.json'] },
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'Content-Security-Policy', value: policy }, { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }, { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self)' },
    ],
  }],
}
