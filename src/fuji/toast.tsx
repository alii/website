import clsx from 'clsx';
import Image from 'next/image';
import {useEffect} from 'react';
import {CheckIcon} from '../components/icons';
import styles from './toast.module.css';

export interface Saving {
	readonly looks: readonly {readonly slot: number; readonly picture: string | null}[];
	/** How many are saved so far. */
	readonly done: number;
	readonly finished: boolean;
}

/** Shows each look going on to the camera, then goes away by itself. */
export function SavingToast({
	saving,
	model,
	onGone,
}: {
	readonly saving: Saving;
	readonly model: string;
	readonly onGone: () => void;
}) {
	const {looks, done, finished} = saving;

	useEffect(() => {
		if (!finished) return;
		const timer = setTimeout(onGone, 6000);
		return () => clearTimeout(timer);
	}, [finished, onGone]);

	return (
		// The status line under the slots says the same to screen readers
		<div
			aria-hidden
			className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3"
		>
			<div className={clsx(finished && styles.leaving)}>
				<div
					className={clsx(
						styles.toast,
						'rounded-[4px] border border-neutral-600 bg-neutral-900 px-4 py-3 shadow-2xl shadow-black',
					)}
				>
					<p className="text-[15px] leading-tight font-bold text-white">
						{finished
							? `${looks.length === 1 ? '1 look' : `${looks.length} looks`} saved`
							: `Saving to your ${model}`}
					</p>
					<p className="mt-0.5 text-[13px] leading-tight text-neutral-400">
						{finished ? 'You can unplug the camera now.' : 'Don’t unplug it yet.'}
					</p>
					<ul className="mt-2.5 flex list-none gap-1.5 p-0">
						{looks.map(({slot, picture}, i) => (
							<li key={slot} className="w-9 text-center">
								<span
									className={clsx(
										'relative block h-11 overflow-hidden bg-neutral-700 transition duration-300',
										i > done && 'opacity-35 grayscale',
										i === done && 'ring-2 ring-amber-400',
									)}
								>
									{picture && (
										<Image unoptimized src={picture} alt="" fill className="object-cover" />
									)}
									{i < done && (
										<span
											className={clsx(
												styles.tick,
												'absolute right-0.5 bottom-0.5 flex size-4 items-center justify-center rounded-full bg-green-500 text-[11px] text-black',
											)}
										>
											<CheckIcon />
										</span>
									)}
								</span>
								<span className="mt-1 block font-mono text-[11px] leading-none tracking-normal text-amber-400">
									C{slot}
								</span>
							</li>
						))}
					</ul>
				</div>
			</div>
		</div>
	);
}
