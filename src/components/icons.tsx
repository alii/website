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
