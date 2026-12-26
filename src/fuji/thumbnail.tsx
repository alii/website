import Image from 'next/image';
import blurs from './blurs.json';

const blurOf: Readonly<Record<string, string | undefined>> = blurs;

/** A small photo that fills its box, with a blurry one in its place until it loads. */
export function Thumbnail({src}: {readonly src: string}) {
	// Photos people develop themselves don't have one, and don't need to download
	const blur = blurOf[src];

	return (
		<Image
			key={src}
			unoptimized
			draggable={false}
			src={src}
			alt=""
			fill
			{...(blur && {placeholder: 'blur', blurDataURL: blur})}
			className="object-cover"
		/>
	);
}
