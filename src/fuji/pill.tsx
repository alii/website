import clsx from 'clsx';
import type {ReactNode} from 'react';
import {ExternalLink} from '../components/external-link';
import {clicks, type Click} from './sounds';

// The padding around the label is part of the button, so there are no dead spots between them
export const pillButton =
	'group cursor-pointer py-1 pr-2 text-left outline-none disabled:cursor-default disabled:opacity-40';

export function pill(solid = false) {
	return clsx(
		'inline-block whitespace-nowrap rounded-[3px] border px-3 py-1.5 text-[14px] leading-tight outline-offset-2 outline-white group-focus-visible:outline-2 group-has-focus-visible:outline-2',
		solid
			? 'border-amber-400 bg-amber-400 font-semibold text-black group-enabled:group-hover:border-amber-300 group-enabled:group-hover:bg-amber-300'
			: 'border-neutral-600 bg-neutral-800 text-neutral-100 group-hover:border-neutral-400',
	);
}

/** Looks like a button, but goes to another site. */
export function PillLink({
	href,
	children,
}: {
	readonly href: `https://${string}`;
	readonly children: ReactNode;
}) {
	return (
		<ExternalLink href={href} className={clsx(pillButton, 'no-underline!')}>
			<span className={pill()}>{children} &#8599;</span>
		</ExternalLink>
	);
}

export function PillButton({
	onClick,
	disabled,
	solid,
	click,
	children,
}: {
	readonly onClick: () => void;
	/** The sound it makes. Without one it's silent. */
	readonly click?: Click;
	readonly disabled?: boolean;
	readonly solid?: boolean;
	readonly children: ReactNode;
}) {
	return (
		<button
			type="button"
			className={pillButton}
			{...(click ? clicks(click, onClick) : {onClick})}
			disabled={disabled}
		>
			<span className={pill(solid)}>{children}</span>
		</button>
	);
}

export function PillFile({
	accept,
	onFile,
	disabled,
	children,
}: {
	readonly accept: string;
	readonly onFile: (file: File) => void;
	readonly disabled?: boolean;
	readonly children: ReactNode;
}) {
	return (
		<label className={clsx(pillButton, disabled && 'pointer-events-none opacity-40')}>
			<input
				type="file"
				accept={accept}
				className="sr-only"
				disabled={disabled}
				onChange={event => {
					const file = event.target.files?.[0];
					event.target.value = '';
					if (file) onFile(file);
				}}
			/>
			<span className={pill()}>{children}</span>
		</label>
	);
}
