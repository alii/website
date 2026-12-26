import {useEffect, useRef, type ReactNode} from 'react';
import {pill, pillButton} from './pill';

/** A box over everything else. It's open for as long as you render it. */
export function Modal({
	title,
	onClose,
	closeLabel = 'Close',
	actions,
	children,
}: {
	readonly title: string;
	readonly onClose: () => void;
	readonly closeLabel?: string;
	/** Buttons that go before the close button. */
	readonly actions?: ReactNode;
	readonly children: ReactNode;
}) {
	const dialog = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		if (!dialog.current?.open) dialog.current?.showModal();
	}, []);

	return (
		<dialog
			ref={dialog}
			aria-label={title}
			onClose={onClose}
			onClick={event => {
				if (event.target === event.currentTarget) event.currentTarget.close();
			}}
			className="m-auto max-h-[85dvh] w-[min(520px,calc(100vw-2rem))] rounded-[4px] border border-neutral-700 bg-neutral-900 p-0 text-neutral-200 backdrop:bg-black/70"
		>
			<div className="border-b border-neutral-700 px-4 py-2.5 text-[15px] leading-tight font-bold text-white">
				{title}
			</div>
			<div className="space-y-3 px-4 py-4 text-[15px] leading-normal text-pretty">{children}</div>
			<div className="flex flex-wrap justify-end border-t border-neutral-700 py-2 pr-2 pl-4">
				{actions}
				<button type="button" className={pillButton} onClick={() => dialog.current?.close()}>
					<span className={pill()}>{closeLabel}</span>
				</button>
			</div>
		</dialog>
	);
}
