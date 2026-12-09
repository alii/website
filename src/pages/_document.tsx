import Document, {Head, Html, Main, NextScript} from 'next/document';
import {bootScript} from '../crt/boot';

export default class WebsiteDocument extends Document {
	override render() {
		return (
			<Html lang="en">
				<Head>
					<script dangerouslySetInnerHTML={{__html: bootScript}} />
					<link
						rel="alternate"
						type="application/rss+xml"
						title="Alistair Smith"
						href="/feed.xml"
					/>
				</Head>
				<body>
					<Main />
					<NextScript />
					<script async defer src="https://lab.alistair.cloud/latest.js" />
					<script defer src="https://assets.onedollarstats.com/stonks.js" />
				</body>
			</Html>
		);
	}
}
