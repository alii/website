import clsx from 'clsx';

// Every icon on the site is straight lines on a 16 by 16 grid, with square ends
// and sharp corners, so they match the CRT's font.

function icon(path: string) {
	return function Icon({className}: {readonly className?: string}) {
		return (
			<svg
				viewBox="0 0 16 16"
				className={clsx('size-[1em] shrink-0', className)}
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="square"
				strokeLinejoin="miter"
				aria-hidden
			>
				<path d={path} />
			</svg>
		);
	};
}

const S = 'M13 5.5 H10 V8.5 H13 V11.5 H10';

export const TypeScriptIcon = icon(`M1 1 H15 V15 H1 Z M3.5 5.5 H7.5 M5.5 5.5 V11.5 ${S}`);
export const JavaScriptIcon = icon(`M1 1 H15 V15 H1 Z M7 5.5 V11.5 H4 V9.5 ${S}`);
export const HtmlIcon = icon('M5 4 L1 8 L5 12 M11 4 L15 8 L11 12 M9 3 L7 13');
export const CssIcon = icon('M6 2 L4 14 M12 2 L10 14 M2 6 H14 M2 10 H14');
export const GleamIcon = icon(
	'M8 1.5 L10 6 L14.5 6.5 L11 9.5 L12 14 L8 11.5 L4 14 L5 9.5 L1.5 6.5 L6 6 Z',
);

export const WarningIcon = icon('M8 2 L15 14 H1 Z M8 7 V9.5 M8 12 V12.01');
export const InfoIcon = icon('M8 1 L15 8 L8 15 L1 8 Z M8 7.5 V11 M8 5 V5.01');
export const CheckIcon = icon('M2 8 L6 12 L14 4');
export const ErrorIcon = icon('M5 1 H11 L15 5 V11 L11 15 H5 L1 11 V5 Z M8 4.5 V8.5 M8 11.5 V11.51');

export const ChevronRightIcon = icon('M5 2 L11 8 L5 14');
export const ChevronLeftIcon = icon('M11 2 L5 8 L11 14');
export const TriangleIcon = icon('M4 2.5 L12 8 L4 13.5 Z');
export const LinesIcon = icon('M2 3.5 H14 M2 8 H14 M2 12.5 H9');

/** Close, minimise and zoom, for windows on the CRT. */
export function WindowButtons({className}: {readonly className?: string}) {
	return (
		<svg viewBox="0 0 44 12" className={className} fill="none" strokeWidth="1.25" aria-hidden>
			<path stroke="#ff6b61" d="M1.5 1.5 H10.5 V10.5 H1.5 Z M4 4 L8 8 M8 4 L4 8" />
			<path stroke="#febc2e" d="M17.5 1.5 H26.5 V10.5 H17.5 Z M20 6 H24" />
			<path stroke="#3fcf5a" d="M33.5 1.5 H42.5 V10.5 H33.5 Z M36 6 H40 M38 4 V8" />
		</svg>
	);
}

const SPEAKER = 'M1 6 H4 L8 2 V14 L4 10 H1 Z';

export const PlayIcon = icon('M4 2 L13 8 L4 14 Z');
export const PauseIcon = icon('M4.5 3 V13 M11.5 3 V13');
export const ReplayIcon = icon('M13.5 8 V13.5 H2.5 V4 H12 M9 1 L12 4 L9 7');
export const SoundIcon = icon(`${SPEAKER} M11 6.5 V9.5 M14 4 V12`);
export const MutedIcon = icon(`${SPEAKER} M11 6 L15 10 M15 6 L11 10`);
export const ExpandIcon = icon(
	'M1.5 5 V1.5 H5 M11 1.5 H14.5 V5 M14.5 11 V14.5 H11 M5 14.5 H1.5 V11',
);
export const ShrinkIcon = icon(
	'M5 1.5 V5 H1.5 M14.5 5 H11 V1.5 M11 14.5 V11 H14.5 M1.5 11 H5 V14.5',
);
