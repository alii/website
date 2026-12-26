import clsx from 'clsx';
import type {ReactNode} from 'react';
import {clicks, type Click} from './sounds';

// The padding around the pill is part of the button, so there are no dead spots between them
export const pillButton =
	'group cursor-pointer py-1 pr-2 text-left outline-none disabled:cursor-default disabled:opacity-40';

export function pill(solid = false) {
	return clsx(
		'inline-block rounded-full border px-4 py-1.5 text-[15px] leading-normal outline-offset-2 outline-current group-focus-visible:outline-2 group-has-focus-visible:outline-2',
		solid
			? 'border-orange-800 bg-orange-800 text-white group-enabled:group-hover:bg-orange-700 dark:border-orange-300 dark:bg-orange-300 dark:text-stone-950 dark:group-enabled:group-hover:bg-orange-200'
			: 'border-stone-400 text-stone-800 group-hover:border-stone-800 dark:border-stone-600 dark:text-stone-200 dark:group-hover:border-stone-200',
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
