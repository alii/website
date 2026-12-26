import {config as dotenv} from 'dotenv';

// @ts-check

/** @type {import("next").NextConfig} */
const config = {
	env: dotenv().parsed,

	pageExtensions: ['tsx', 'ts', 'gleam.mjs'],

	turbopack: {
		rules: {
			'*.gleam.mjs': {
				loaders: ['./scripts/gleam-loader.cjs'],
				as: '*.js',
			},
		},
	},

	experimental: {
		// `typescript` is aliased to @typescript/typescript6 so typescript-eslint
		// still has a JS API (TS 7 ships none). That package exposes `tsc6`, not
		// `tsc`, so Next's default CLI type-check can't find a binary. Use the
		// in-process API instead. The real TS 7 `tsc` lives at @typescript/native.
		useTypeScriptCli: false,
	},

	images: {
		remotePatterns: [
			{
				protocol: 'https',
				hostname: 'i.scdn.co',
				pathname: '/image/*',
			},

			{
				protocol: 'https',
				hostname: 'snapshot.apple-mapkit.com',
				pathname: '/api/v1/snapshot',
			},
		],
	},

	async headers() {
		return [
			{
				// Otherwise browsers check with us every time they show one
				source: '/fuji/:picture',
				headers: [
					{
						key: 'Cache-Control',
						value: 'public, max-age=86400, stale-while-revalidate=604800',
					},
				],
			},
		];
	},

	async redirects() {
		return [
			{
				source: '/blog',
				destination: '/',
				permanent: false,
			},
			{
				source: '/experiments/:path*',
				destination: '/',
				permanent: false,
			},
			{
				source: '/webkit-promise-railway',
				destination: '/thenables',
				permanent: true,
			},
			{
				source: '/stats',
				destination: '/',
				permanent: false,
			},
			{
				source: '/outro',
				destination: 'https://www.youtube.com/watch?v=HeF11Av9WuU',
				permanent: true,
			},
			{
				source: '/desu',
				destination: 'https://www.youtube.com/watch?v=HotGxCSas6A',
				permanent: true,
			},
			{
				source: '/10',
				destination: 'https://youtu.be/G5HcvgepK-I',
				permanent: true,
			},
			{
				source: '/lulzsec',
				destination: 'https://www.youtube.com/watch?v=DurOYPdXyF4',
				permanent: true,
			},
			{
				source: '/wheels',
				destination: 'https://www.youtube.com/watch?v=9xRFN2i1cwQ',
				permanent: true,
			},
			{
				source: '/letterone',
				destination: 'https://hyperfollow.com/alistair6/letter100-3',
				permanent: true,
			},
			{
				source: '/live-25-01-2024',
				destination: 'https://www.youtube.com/watch?v=OvTy9xYH7LA',
				permanent: true,
			},
			{
				source: '/live-02-02-2024',
				destination: 'https://youtube.com/watch?v=zEoTeUEElZc',
				permanent: true,
			},
			{
				source: '/live-04-07-2024',
				destination: 'https://youtube.com/watch?v=-XsKN44b7ho',
				permanent: true,
			},
		];
	},
};

export default config;
