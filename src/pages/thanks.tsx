import Link from 'next/link';
import {Layout} from '../components/layout';
import {pageTitle} from '../ui';

export default function ThanksPage() {
	return (
		<Layout>
			<h1 className={`mb-4 ${pageTitle}`}>Thanks</h1>

			<p className="mb-4 text-stone-500 dark:text-stone-400">I got your message.</p>

			<p>
				<Link href="/">Go back home &rarr;</Link>
			</p>
		</Layout>
	);
}
