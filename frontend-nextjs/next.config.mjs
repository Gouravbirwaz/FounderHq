import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
    output: 'standalone',
    turbopack: {
        resolveAlias: {
            tailwindcss: resolve(__dirname, 'node_modules/tailwindcss'),
        },
    },
    async rewrites() {
        return [
            {
                source: '/server/:path*',
                destination: 'http://127.0.0.1:8000/server/:path*',
            },
            {
                source: '/api/v1/:path*',
                destination: 'http://127.0.0.1:8000/api/v1/:path*',
            },
            {
                source: '/rooms/:path*',
                destination: 'http://127.0.0.1:5001/rooms/:path*',
            },
            {
                source: '/messages/:path*',
                destination: 'http://127.0.0.1:5001/messages/:path*',
            },
        ];
    },
};

export default nextConfig;
