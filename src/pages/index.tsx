import clsx from 'clsx';
import type {GetStaticProps} from 'next';
import Link from 'next/link';
import {get, useLanyard, type Types} from 'use-lanyard';
import {posts, sortPosts} from '../blog/posts';
import {Glyph} from '../components/glyph';
import {Layout} from '../components/layout';
import {PostListing, type ListedPost} from '../components/post-listing';
import {env} from '../server/env';
import {boxHd, listing, muted, row, rowLabel} from '../ui';
import {backupDiscordId, discordId} from '../utils/constants';

export interface Props {
	lanyard: Types.Presence | null;
	backupLanyard: Types.Presence | null;
	location: string;
	posts: ListedPost[];
}

export const getStaticProps: GetStaticProps<Props> = async () => {
	const lanyard = await get(discordId).catch(() => null);
	const backupLanyard = await get(backupDiscordId).catch(() => null);
	const location = lanyard?.kv.location ?? env.DEFAULT_LOCATION;

	return {
		revalidate: 10,
		props: {
			posts: sortPosts(posts)
				.filter(post => !post.hidden)
				.map(({slug, name, date}) => ({slug, name, date: date.toISOString()})),
			location,
			lanyard,
			backupLanyard,
		},
	};
};

export default function Home(props: Props) {
	const {[discordId]: lanyard, [backupDiscordId]: backupLanyard} = useLanyard(
		[discordId, backupDiscordId],
		{
			initialData: {
				[discordId]: props.lanyard ?? undefined,
				[backupDiscordId]: props.backupLanyard ?? undefined,
			},
		},
	);

	const spotify = lanyard?.spotify ?? backupLanyard?.spotify ?? null;
	const location = lanyard?.kv.location ?? props.location;

	return (
		<Layout>
			<Glyph />

			<h1 className="mb-6 text-[15px] font-bold text-stone-950 dark:text-stone-50">
				Alistair Smith
			</h1>

			<div className="space-y-4 text-pretty">
				<p>
					I work at{' '}
					<Link href="https://www.anthropic.com/" target="_blank">
						Anthropic
					</Link>{' '}
					on{' '}
					<Link href="https://bun.com" target="_blank">
						Bun
					</Link>{' '}
					and{' '}
					<Link href="https://www.claude.com/product/claude-code" target="_blank">
						Claude Code
					</Link>
					.
				</p>

				<p>
					Before that, I built a cloud platform and an AI research app on early language models.
					I&apos;ve worked on software with 100M+ monthly downloads and lots of open source.
					It&apos;s nice to meet you.
				</p>

				<p className={muted}>
					Currently in{' '}
					<Link href={`https://maps.apple.com/?q=${location}`} target="_blank">
						{location}
					</Link>
					.
					{spotify && (
						<>
							{' '}
							Listening to{' '}
							<Link href={`https://open.spotify.com/track/${spotify.track_id}`} target="_blank">
								{spotify.song}
							</Link>
							{spotify.artist && <> by {spotify.artist.split('; ').join(', ')}</>}.
						</>
					)}
				</p>
			</div>

			<section className="mt-16 text-pretty">
				<h2 className={boxHd}>writing</h2>
				<PostListing posts={props.posts} />
			</section>

			<section className="mt-12 text-pretty">
				<h2 className={boxHd}>experiments</h2>
				<ul className={listing}>
					<li>
						<Link href="/fuji" className={clsx(row, 'py-[5px]')}>
							<span className={clsx(rowLabel, 'underline')}>Fuji recipes</span>{' '}
							<span className={muted}>&middot; Put film looks on your camera over USB</span>
						</Link>
					</li>
				</ul>
			</section>
		</Layout>
	);
}
