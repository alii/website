import Image from 'next/image';
import {useState} from 'react';

export interface Photo {
	readonly large: string;
	/** Already loaded for the list of looks, so it can show straight away. */
	readonly small: string;
}

/** Shows the small photo until the large one is here. */
function Photo({photo: {large, small}, alt}: {readonly photo: Photo; readonly alt: string}) {
	return (
		<>
			<Image unoptimized src={small} alt="" fill className="object-cover" />
			{/* A new key, or the last look would stay up while this one loads */}
			<Image key={large} unoptimized priority src={large} alt={alt} fill className="object-cover" />
		</>
	);
}

/** A photo you can drag across to compare how it was shot with a look. */
export function Viewer({
	before,
	after,
	title,
}: {
	readonly before: Photo;
	readonly after: Photo;
	readonly title: string;
}) {
	const [split, setSplit] = useState(35);

	return (
		<div className="tiny:aspect-auto tiny:w-full relative aspect-[2/3] h-full max-h-full min-h-0 max-w-full overflow-hidden bg-black leading-none">
			<Photo photo={after} alt={`The example photo in ${title}`} />
			<div className="absolute inset-0" style={{clipPath: `inset(0 ${100 - split}% 0 0)`}}>
				<Photo photo={before} alt="" />
			</div>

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
				className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white peer-focus-visible:w-1.5 peer-focus-visible:bg-amber-400"
				style={{left: `${split}%`}}
			>
				<span className="absolute top-1/2 left-1/2 flex h-9 w-7 -translate-1/2 items-center justify-center rounded-[3px] bg-white text-[14px] font-bold text-black">
					&harr;
				</span>
			</div>

			<span className="pointer-events-none absolute bottom-3 left-3 bg-black/70 px-1.5 py-1 text-[12px] text-white max-md:hidden [@media(max-height:600px)]:hidden">
				As shot
			</span>
		</div>
	);
}
