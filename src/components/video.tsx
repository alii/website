import {VideoPlayer, type VideoProps} from './video-player';

/** A video in a post. Posts are only HTML, so `startVideos` (start-videos.tsx) makes it work in the browser. */
export function Video(props: VideoProps) {
	return (
		<div data-video={JSON.stringify(props)}>
			<VideoPlayer {...props} />
		</div>
	);
}
