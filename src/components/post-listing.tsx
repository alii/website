import clsx from 'clsx';
import {listing, muted, row, rowLabel} from '../ui';

export interface ListedPost {
	readonly slug: string;
	readonly name: string;
	readonly date: string;
}

const fmt = new Intl.DateTimeFormat('en-GB', {
	month: 'short',
	year: 'numeric',
	timeZone: 'UTC',
});

export function PostListing({posts}: {posts: readonly ListedPost[]}) {
	return (
		<ol className={listing}>
			{posts.map(post => (
				<li key={post.slug}>
					<a href={`/${post.slug}`} className={clsx(row, 'py-[5px]')}>
						<span className={clsx(rowLabel, 'underline')}>{post.name}</span>{' '}
						<span className={muted} suppressHydrationWarning>
							&middot; {fmt.format(new Date(post.date))}
						</span>
					</a>
				</li>
			))}
		</ol>
	);
}
