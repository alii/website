'use client';

import clsx from 'clsx';
import {useEffect, useRef, useState, type CSSProperties, type KeyboardEvent} from 'react';
import {
	ExpandIcon,
	MutedIcon,
	PauseIcon,
	PlayIcon,
	ReplayIcon,
	ShrinkIcon,
	SoundIcon,
} from './icons';

type IPhoneVideo = HTMLVideoElement & {webkitEnterFullscreen?: () => void};

function clock(seconds: number) {
	const s = Math.floor(seconds);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function fill(input: HTMLInputElement | null, value: number, max: number) {
	if (!input) return;
	input.value = String(value);
	input.style.setProperty('--fill', String(max > 0 ? value / max : 0));
}

export interface VideoProps {
	readonly src: string;
	/** What the video shows, for people who can't see it. */
	readonly label: string;
	readonly width: number;
	readonly height: number;
}

export function VideoPlayer({src, label, width, height}: VideoProps) {
	const video = useRef<HTMLVideoElement>(null);
	const seek = useRef<HTMLInputElement>(null);
	const loudness = useRef<HTMLInputElement>(null);

	const [playing, setPlaying] = useState(false);
	const [started, setStarted] = useState(false);
	const [ended, setEnded] = useState(false);
	const [muted, setMuted] = useState(false);
	const [full, setFull] = useState(false);
	const [time, setTime] = useState(0);
	const [duration, setDuration] = useState(0);

	const showTime = () => {
		const el = video.current;
		if (!el) return;
		fill(seek.current, el.currentTime, el.duration || 0);
		setTime(Math.floor(el.currentTime));
	};

	const showDuration = () => {
		const length = video.current?.duration ?? 0;
		if (!Number.isFinite(length)) return;
		setDuration(length);
		if (seek.current) seek.current.max = String(length);
	};

	const showVolume = () => {
		const el = video.current;
		if (!el) return;
		const silent = el.muted || el.volume === 0;
		setMuted(silent);
		fill(loudness.current, silent ? 0 : el.volume, 1);
	};

	useEffect(() => {
		// The video can load before React does, and then we've missed the event
		if (video.current && video.current.readyState > 0) showDuration();
		showVolume();

		const onFullscreen = () => {
			if (!document.fullscreenElement) setFull(false);
		};
		document.addEventListener('fullscreenchange', onFullscreen);
		return () => document.removeEventListener('fullscreenchange', onFullscreen);
	}, []);

	useEffect(() => {
		if (!playing) return;
		let frame = requestAnimationFrame(function tick() {
			showTime();
			frame = requestAnimationFrame(tick);
		});
		return () => cancelAnimationFrame(frame);
	}, [playing]);

	const toggle = () => {
		const el = video.current;
		if (!el) return;
		if (el.paused) void el.play().catch(() => {});
		else el.pause();
	};

	const jump = (to: number) => {
		const el = video.current;
		if (!el) return;
		el.currentTime = Math.min(Math.max(to, 0), el.duration || 0);
		setEnded(false);
		showTime();
	};

	const setVolume = (to: number) => {
		const el = video.current;
		if (!el) return;
		el.volume = Math.min(Math.max(to, 0), 1);
		el.muted = false;
	};

	const toggleMute = () => {
		const el = video.current;
		if (!el) return;
		if (el.volume === 0) setVolume(1);
		else el.muted = !el.muted;
	};

	// The browser can't make something inside the CRT's canvas full screen. So the whole
	// page goes full screen, and the player covers it.
	const toggleFull = () => {
		const page = document.documentElement;
		if (full) {
			setFull(false);
			if (document.fullscreenElement) void document.exitFullscreen();
		} else if ('requestFullscreen' in page) {
			setFull(true);
			void page.requestFullscreen().catch(() => {});
		} else {
			(video.current as IPhoneVideo | null)?.webkitEnterFullscreen?.();
		}
	};

	useEffect(() => {
		if (!full) return;
		const onEscape = (event: globalThis.KeyboardEvent) => {
			if (event.key === 'Escape') setFull(false);
		};
		addEventListener('keydown', onEscape);
		return () => removeEventListener('keydown', onEscape);
	}, [full]);

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const el = video.current;
		if (!el) return;
		const onButton = event.target instanceof HTMLButtonElement;
		const keys: Record<string, () => void> = {
			k: toggle,
			m: toggleMute,
			f: toggleFull,
			ArrowLeft: () => jump(el.currentTime - 5),
			ArrowRight: () => jump(el.currentTime + 5),
			ArrowUp: () => setVolume(el.volume + 0.1),
			ArrowDown: () => setVolume(el.volume - 0.1),
			// Space already presses a focused button
			...(onButton ? {} : {' ': toggle}),
		};
		const action = keys[event.key];
		if (!action) return;
		event.preventDefault();
		action();
	};

	const PlayPause = playing ? PauseIcon : ended ? ReplayIcon : PlayIcon;
	const playLabel = playing ? 'Pause' : ended ? 'Play again' : 'Play';

	return (
		<div
			role="group"
			aria-label={label}
			className={clsx('not-prose video-player', full && 'video-full')}
			style={{'--ratio': width / height} as CSSProperties}
			onKeyDown={onKeyDown}
		>
			<div className="video-picture" onClick={toggle}>
				{/* The time makes iPhones show the first frame instead of nothing */}
				<video
					ref={video}
					src={`${src}#t=0.001`}
					width={width}
					height={height}
					preload="metadata"
					playsInline
					onLoadedMetadata={showDuration}
					onPlay={() => {
						setPlaying(true);
						setStarted(true);
						setEnded(false);
					}}
					onPause={() => setPlaying(false)}
					onEnded={() => setEnded(true)}
					onTimeUpdate={showTime}
					onVolumeChange={showVolume}
				/>
				{!started && (
					<span className="video-start" aria-hidden>
						<PlayIcon />
					</span>
				)}
			</div>

			<div className="video-controls">
				<button type="button" aria-label={playLabel} title={playLabel} onClick={toggle}>
					<PlayPause />
				</button>
				<input
					ref={seek}
					className="video-seek"
					type="range"
					aria-label="Position"
					aria-valuetext={`${clock(time)} of ${clock(duration)}`}
					min={0}
					step="any"
					defaultValue={0}
					onInput={event => jump(Number(event.currentTarget.value))}
				/>
				<span className="video-time">{`${clock(time)} / ${clock(duration)}`}</span>
				<button
					type="button"
					aria-label={muted ? 'Unmute' : 'Mute'}
					title={muted ? 'Unmute' : 'Mute'}
					onClick={toggleMute}
				>
					{muted ? <MutedIcon /> : <SoundIcon />}
				</button>
				<input
					ref={loudness}
					className="video-volume"
					type="range"
					aria-label="Volume"
					min={0}
					max={1}
					step="any"
					defaultValue={1}
					onInput={event => setVolume(Number(event.currentTarget.value))}
				/>
				<button
					type="button"
					aria-label={full ? 'Exit full screen' : 'Full screen'}
					title={full ? 'Exit full screen' : 'Full screen'}
					onClick={toggleFull}
				>
					{full ? <ShrinkIcon /> : <ExpandIcon />}
				</button>
			</div>
		</div>
	);
}
