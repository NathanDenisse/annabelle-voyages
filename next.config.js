/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Les photos sont déjà redimensionnées avant envoi : on évite le quota d'optimisation Vercel
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
      },
      {
        protocol: 'https',
        hostname: 'img.youtube.com',
      },
      {
        protocol: 'https',
        hostname: 'i.ytimg.com',
      },
    ],
  },
};

module.exports = nextConfig;
