/** @type {import('next').NextConfig} */
const nextConfig = {
  // A second dev server (e.g. a preview next to your own) needs its own build dir,
  // or both overwrite .next and the app breaks. Usage: NEXT_DIST_DIR=.next-preview
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The 3D muscle model (1.7 MB) is kept on the phone for a week instead of being re-checked on
  // every visit; after a week it's refreshed in the background. The page around it changes more
  // often, so a day.
  async headers() {
    return [
      { source: '/muscle-map/model.glb', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' }] },
      { source: '/muscle-map/index.html', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }] },
    ]
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'raw.githubusercontent.com',
        pathname: '/yuhonas/free-exercise-db/**',
      },
    ],
  },
}

export default nextConfig
