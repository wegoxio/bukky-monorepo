import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  distDir: process.env.NEXT_BUILD_DIR || '.next',
  images: {
    // Los recursos de marca (logo, favicon) y las imagenes de servicios,
    // metodos de pago y avatares se sirven desde el bucket publico de S3.
    // El bucket lleva un sufijo que cambia entre entornos (por ejemplo
    // -prod, -production o el id de la cuenta), por eso se autoriza el
    // prefijo del proyecto en lugar de un nombre fijo. Con un nombre fijo
    // el optimizador responde 400 y la imagen nunca llega a pintarse.
    remotePatterns: [
      {
        // Estilo virtual-hosted: https://<bucket>.s3.<region>.amazonaws.com/<clave>
        protocol: 'https',
        hostname: 'bukky-public-assets-*.s3.*.amazonaws.com',
        pathname: '/**',
      },
      {
        // Estilo virtual-hosted contra el endpoint global: https://<bucket>.s3.amazonaws.com/<clave>
        protocol: 'https',
        hostname: 'bukky-public-assets-*.s3.amazonaws.com',
        pathname: '/**',
      },
      {
        // Estilo path-style: https://s3.<region>.amazonaws.com/<bucket>/<clave>
        protocol: 'https',
        hostname: 's3.*.amazonaws.com',
        pathname: '/bukky-public-assets-*/**',
      },
    ],
  },

  async headers() {
    return [
      {
        source: '/bookings/manage/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store, private' }],
      },
      {
        source: '/:path*',
        headers: [
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(self), payment=()',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
