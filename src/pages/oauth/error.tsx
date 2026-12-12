import Link from 'next/link';
import {Layout} from '../../components/layout';
import {pageTitle} from '../../ui';

export default function OAuthErrorPage() {
	return (
		<Layout>
			<h1 className={`mb-4 ${pageTitle}`}>Login failed</h1>

			<p className="mb-4 text-stone-500 dark:text-stone-400">
				Sorry, I could not log you in. Please try again, and use the same browser the whole way
				through.
			</p>

			<p>
				<Link href="/">Go back home &rarr;</Link>
			</p>
		</Layout>
	);
}
