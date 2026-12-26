import Image from 'next/image';
import {useState} from 'react';

/** A photo you can drag across to compare how it was shot with a look. */
export function Viewer({
	before,
	after,
	title,
}: {
	readonly before: string;
	readonly after: string;
	readonly title: string;
}) {
	const [split, setSplit] = useState(35);

	return (
		<div className="relative aspect-[2/3] h-full max-h-full min-h-0 max-w-full overflow-hidden rounded-lg bg-stone-900 leading-none">
			<Image
				unoptimized
				priority
				src={after}
				alt={`The example photo in ${title}`}
				width={900}
				height={1350}
				className="size-full object-cover"
			/>
			<Image
				unoptimized
				priority
				src={before}
				alt=""
				width={900}
				height={1350}
				className="absolute inset-0 size-full object-cover"
				style={{clipPath: `inset(0 ${100 - split}% 0 0)`}}
			/>

			<input
				type="range"
				min={0}
				max={100}
				value={split}
				onChange={event => setSplit(Number(event.target.value))}
				aria-label={`Compare the photo as it was shot with ${title}`}
				className="peer absolute inset-0 z-10 size-full cursor-ew-resize touch-pan-y opacity-0"
			/>
			<div
				aria-hidden
				className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white peer-focus-visible:w-1.5 peer-focus-visible:bg-orange-400"
				style={{left: `${split}%`}}
			>
				<span className="absolute top-1/2 left-1/2 flex size-10 -translate-1/2 items-center justify-center rounded-full bg-white text-[15px] font-bold text-stone-900">
					&harr;
				</span>
			</div>

			<span className="pointer-events-none absolute bottom-3 left-3 rounded bg-black/65 px-2 py-1.5 text-[13px] text-white">
				As shot
			</span>
			<span className="pointer-events-none absolute right-3 bottom-3 rounded bg-black/65 px-2 py-1.5 text-[13px] text-white">
				{title}
			</span>
		</div>
	);
}
