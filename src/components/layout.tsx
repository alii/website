import clsx from 'clsx';
import Link from 'next/link';
import type {ReactNode} from 'react';
import {row, rowLabel, wrap} from '../ui';

const footerLinks = [
	{href: '/', label: 'home'},
	{href: 'https://github.com/alii/website', label: 'github'},
	{href: 'https://x.com/intent/user?screen_name=alistaiir', label: 'twitter'},
	{href: '/feed.xml', label: 'rss'},
];

export function Layout({children, wide}: {children: ReactNode; wide?: boolean}) {
	return (
		<div
			className={clsx(
				wide ? 'mx-auto w-full max-w-[1180px] px-4 pt-10' : [wrap, 'pt-20 max-sm:pt-10'],
				'flex min-h-screen flex-col pb-20 max-sm:pb-10',
			)}
		>
			<main className="flex-1">{children}</main>

			<footer className="mt-24 -mb-2 flex flex-wrap items-center text-[13px] text-stone-400 dark:text-stone-500">
				<span className="py-2 pr-2">&copy; {new Date().getFullYear()} Alistair Smith</span>
				{footerLinks.map(link => {
					return (
						<Link
							key={link.href}
							href={link.href}
							className={clsx(row, 'px-2 py-2 text-stone-400 dark:text-stone-500')}
						>
							<span className={clsx(rowLabel, 'group-hover:underline')}>{link.label}</span>
						</Link>
					);
				})}
			</footer>
		</div>
	);
}
