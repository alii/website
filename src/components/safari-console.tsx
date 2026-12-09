import clsx from 'clsx';
import type {ReactNode} from 'react';
import {ChevronLeftIcon, ChevronRightIcon, ErrorIcon, LinesIcon, TriangleIcon} from './icons';
import {MacWindow} from './mac-window';

// A static imitation of Safari's Web Inspector console: one evaluated input
// and the rows it produced. Not interactive. Colours follow Safari's own
// light and dark inspector themes.

export type ConsoleRow =
	| {readonly kind: 'error'; readonly children: ReactNode}
	| {readonly kind: 'log'; readonly children: ReactNode}
	| {readonly kind: 'result'; readonly children: ReactNode};

const MONO =
	'font-[Menlo,Monaco,ui-monospace,monospace] text-[12px] leading-[1.5] [font-variant-ligatures:none]';
const RULE = 'border-[#e4e4e4] dark:border-[#3c3c3c]';

const ICON = 'mt-[3px] size-3';
const GREY = 'text-[#7a7a7a] dark:text-[#9a9a9a]';

export function SafariConsole({
	code,
	rows,
	title = 'Safari',
}: {
	/** The input as it was typed; echoed in Safari's uniform input blue */
	readonly code: string;
	/** What the inspector printed, in order */
	readonly rows: readonly ConsoleRow[];
	/** Window title, shown after the traffic lights */
	readonly title?: string;
}) {
	return (
		<figure className="not-prose my-8">
			<MacWindow title={title} className="w-full">
				<div className={clsx(MONO, 'text-[#1d1d1f] dark:text-[#e6e6e6]')}>
					<div className={clsx('flex items-start gap-2 border-b px-3 py-2', RULE)}>
						<ChevronRightIcon className={clsx(ICON, GREY)} />
						<pre
							className={clsx(
								MONO,
								'm-0 overflow-x-auto whitespace-pre text-[#2a59c7] dark:text-[#7aa2ff]',
							)}
						>
							{code}
						</pre>
					</div>

					{rows.map((row, i) => {
						switch (row.kind) {
							case 'error':
								return (
									<div
										key={i}
										className={clsx(
											'flex items-start gap-2 border-b bg-[#fdf1f1] px-3 py-1.5 text-[#c0251c] dark:bg-[#3a2626] dark:text-[#ff7b72]',
											RULE,
										)}
									>
										<ErrorIcon className={ICON} />
										<TriangleIcon className={clsx(ICON, GREY)} />
										<span>{row.children}</span>
									</div>
								);
							case 'log':
								return (
									<div
										key={i}
										className={clsx('flex items-start gap-2 border-b px-3 py-1.5', RULE)}
									>
										<LinesIcon className={clsx(ICON, GREY)} />
										<span>{row.children}</span>
									</div>
								);
							case 'result':
								return (
									<div
										key={i}
										className={clsx('flex items-start gap-2 border-b px-3 py-1.5', RULE)}
									>
										<ChevronLeftIcon className={clsx(ICON, GREY)} />
										<TriangleIcon className={clsx(ICON, GREY)} />
										<span>{row.children}</span>
									</div>
								);
						}
					})}

					<div className="flex h-8 items-center gap-2 px-3">
						<ChevronRightIcon className="size-3 text-[#2a7fff] dark:text-[#5aa2ff]" />
						<span className="-ml-1 inline-block h-[14px] w-px bg-[#1d1d1f] dark:bg-[#e6e6e6]" />
					</div>
				</div>
			</MacWindow>
		</figure>
	);
}
