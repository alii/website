import type {VideoProps} from './video-player';

/** Posts are only HTML, so this makes the videos in one work. */
export function startVideos(post: HTMLElement): () => void {
	const videos = [...post.querySelectorAll<HTMLElement>('[data-video]')];
	if (videos.length === 0) return () => {};

	let stopped = false;
	let stop = () => {};

	void Promise.all([import('react-dom/client'), import('./video-player')]).then(
		([{hydrateRoot}, {VideoPlayer}]) => {
			if (stopped) return;
			const roots = videos.map(el =>
				hydrateRoot(el, <VideoPlayer {...(JSON.parse(el.dataset.video!) as VideoProps)} />),
			);
			stop = () => roots.forEach(root => root.unmount());
		},
	);

	return () => {
		stopped = true;
		stop();
	};
}
