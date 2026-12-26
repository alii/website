import '../globals.css';
import '../crt/crt.css';
import '../justify.css';
import '../components/video-player.css';

import {GoogleAnalytics} from '@next/third-parties/google';
import type {AppProps} from 'next/app';
import Head from 'next/head';
import {useEffect} from 'react';
import {trueColourPages} from '../crt/boot';
import {startCrt} from '../crt/crt';

const tag = process.env.NEXT_PUBLIC_GTM_ID;

export default function App({Component, pageProps, router}: AppProps) {
	const crt = !trueColourPages.includes(router.pathname);
	useEffect(() => (crt ? startCrt() : undefined), [crt]);

	return (
		<>
			<Head>
				<title>Alistair Smith</title>
				<meta content="width=device-width, initial-scale=1" name="viewport" />
				<link rel="icon" href="/favicon.ico" />
			</Head>

			<Component {...pageProps} />

			{tag && <GoogleAnalytics gaId={tag} />}
		</>
	);
}
