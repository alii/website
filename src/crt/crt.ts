import Router from 'next/router';
import {createRenderer} from './renderer';

// How far the glass bulges. Fingers give no hover to correct for (see `aim`),
// so touch screens get a flatter tube.
const CURVE = [0.028, 0.04] as const;
const CURVE_TOUCH = [0.008, 0.008] as const;

const POWER_ON_MS = 750;
const SCROLL_KEYS = new Set([' ', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

function supported() {
	return (
		'requestPaint' in HTMLCanvasElement.prototype &&
		'updateElementGeometry' in HTMLCanvasElement.prototype &&
		'WebGL2RenderingContext' in window &&
		'texElementSubImage2D' in WebGL2RenderingContext.prototype
	);
}

function move(node: Element, parent: Element, before: Node | null) {
	// moveBefore keeps focus, animations and playing videos going
	if (parent.moveBefore) parent.moveBefore(node, before);
	else parent.insertBefore(node, before);
}

/**
 * Puts the whole site on a cathode ray tube, using HTML-in-canvas.
 *
 * The page stays real DOM. We move React's root inside a canvas, and the
 * browser still does layout, focus, selection, find in page and the
 * accessibility tree for it. We only take over how it's painted. React can't
 * tell, because it only cares about what's inside its root.
 *
 * Browsers without HTML-in-canvas are left alone and get the normal site.
 */
export function startCrt(): () => void {
	const wanted = !matchMedia('(forced-colors: active), (prefers-contrast: more)').matches;
	const root = document.getElementById('__next');
	if (!wanted || !root || !supported()) return () => {};

	let stop = mount(root);

	// A printed canvas would come out as a photo of a screen
	const beforePrint = () => stop();
	const afterPrint = () => (stop = mount(root));
	addEventListener('beforeprint', beforePrint);
	addEventListener('afterprint', afterPrint);

	return () => {
		removeEventListener('beforeprint', beforePrint);
		removeEventListener('afterprint', afterPrint);
		stop();
	};
}

function mount(root: HTMLElement): () => void {
	const curve = matchMedia('(pointer: coarse)').matches ? CURVE_TOUCH : CURVE;
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');

	const canvas = document.createElement('canvas');
	canvas.className = 'crt';
	canvas.setAttribute('content', 'drawable');
	canvas.width = Math.round(innerWidth * devicePixelRatio);
	canvas.height = Math.round(innerHeight * devicePixelRatio);

	let renderer: ReturnType<typeof createRenderer>;
	try {
		renderer = createRenderer(canvas, curve);
	} catch (error) {
		console.error(error);
		return () => {};
	}
	if (!renderer) return () => {};
	const crt = renderer;

	const screen = document.createElement('div');
	screen.className = 'crt-screen';
	screen.setAttribute('drawable', '');
	canvas.append(screen);

	const abort = new AbortController();
	const {signal} = abort;
	const pageScroll = window.scrollY;
	const placeholder = document.createComment('crt');

	root.before(placeholder);
	document.body.prepend(canvas);
	move(root, screen, null);
	root.tabIndex = -1;
	document.documentElement.classList.add('crt-on');

	const restoreScroll = trackScroll(root, pageScroll);

	let captured = false;
	let stopped = false;
	let frame = 0;
	let last = 0;
	let startedAt = reduced.matches || sessionStorage.getItem('crt-warm') ? -Infinity : 0;
	sessionStorage.setItem('crt-warm', '1');

	const draw = (now: number) => {
		if (startedAt === 0) startedAt = now;
		crt.draw(now, now - last, Math.min(1, (now - startedAt) / POWER_ON_MS), !reduced.matches);
		last = now;
	};

	canvas.onpaint = () => {
		try {
			crt.capture(screen);
		} catch (error) {
			console.error(error);
			queueMicrotask(stop);
			return;
		}
		if (!captured) {
			captured = true;
			aim(innerWidth / 2, innerHeight / 2);
		}
		draw(performance.now());
	};
	canvas.requestPaint();

	// Static and flicker keep moving when the page doesn't, at about 30fps.
	// When the page does change, onpaint has drawn already and this skips.
	const tick = (now: number) => {
		frame = requestAnimationFrame(tick);
		const warming = now - startedAt < POWER_ON_MS + 100;
		if (!captured || (reduced.matches && !warming)) return;
		if (now - last > (warming ? 10 : 30)) draw(now);
	};
	frame = requestAnimationFrame(tick);

	// The picture is bent but the DOM isn't, and the browser only lets us tell
	// it about flat transforms. So we give it the flat transform that is exactly
	// right underneath the pointer, and redo that whenever the pointer moves.
	function aim(x: number, y: number) {
		const w = innerWidth;
		const h = innerHeight;
		const cx = (x / w) * 2 - 1;
		const cy = (y / h) * 2 - 1;
		const bx = 1 + curve[0] * cy * cy;
		const by = 1 + curve[1] * cx * cx;

		// Moves a point on the glass to a point on the page, then inverted
		const slope = new DOMMatrix([
			bx,
			(cy * curve[1] * 2 * cx * h) / w,
			(cx * curve[0] * 2 * cy * w) / h,
			by,
			0,
			0,
		]);
		const pageX = ((cx * bx + 1) / 2) * w;
		const pageY = ((cy * by + 1) / 2) * h;

		const transform = new DOMMatrix()
			.translate(x, y)
			.multiply(slope.inverse())
			.translate(-pageX, -pageY);
		canvas.updateElementGeometry(screen, {canvasTransform: transform});
	}

	const onPointer = (event: PointerEvent) => {
		if (captured) aim(event.clientX, event.clientY);
	};
	addEventListener('pointermove', onPointer, {capture: true, passive: true, signal});
	addEventListener('pointerdown', onPointer, {capture: true, passive: true, signal});

	addEventListener(
		'resize',
		() => {
			crt.resize(
				Math.round(innerWidth * devicePixelRatio),
				Math.round(innerHeight * devicePixelRatio),
			);
			canvas.requestPaint();
		},
		{signal},
	);

	// Scroll keys go to whatever has focus. With nothing focused that's the
	// window, which no longer scrolls, so hand them to the page instead.
	addEventListener(
		'keydown',
		event => {
			if (document.activeElement === document.body && SCROLL_KEYS.has(event.key)) {
				root.focus({preventScroll: true});
			}
		},
		{capture: true, signal},
	);

	// The bezel isn't part of the page, but scrolling over it should still work
	canvas.addEventListener(
		'wheel',
		event => {
			if (event.target === canvas) root.scrollBy(event.deltaX, event.deltaY);
		},
		{passive: true, signal},
	);

	canvas.addEventListener('webglcontextlost', () => stop(), {signal});

	function stop() {
		if (stopped) return;
		stopped = true;
		abort.abort();
		cancelAnimationFrame(frame);
		canvas.onpaint = null;

		const top = root.scrollTop;
		restoreScroll();
		document.documentElement.classList.remove('crt-on');
		move(root, placeholder.parentElement!, placeholder);
		placeholder.remove();
		canvas.remove();
		root.removeAttribute('tabindex');
		window.scrollTo(0, top);
		crt.destroy();
	}

	return stop;
}

/**
 * The page scrolls inside the tube instead of the window, so things the browser
 * and Next do to the window's scroll position have to be done to it here.
 */
function trackScroll(root: HTMLElement, pageScroll: number) {
	const key = () => `crt-scroll:${(history.state as {key?: string} | null)?.key ?? ''}`;
	const saved = () => Number(sessionStorage.getItem(key()) ?? 0);

	const windowScrollTo = window.scrollTo;
	window.scrollTo = root.scrollTo.bind(root) as typeof window.scrollTo;

	if (pageScroll > 0) root.scrollTop = pageScroll;
	else if (saved() > 0) root.scrollTop = saved();
	else if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();

	let returningTo: number | null = null;
	let navigating = false;

	const onScroll = () => {
		if (!navigating) sessionStorage.setItem(key(), String(Math.round(root.scrollTop)));
	};
	const onPopState = () => (returningTo = saved());
	const onStart = () => (navigating = true);
	const onDone = () => {
		navigating = false;
		if (returningTo !== null) root.scrollTop = returningTo;
		returningTo = null;
	};

	root.addEventListener('scroll', onScroll, {passive: true});
	addEventListener('popstate', onPopState);
	Router.events.on('routeChangeStart', onStart);
	Router.events.on('routeChangeComplete', onDone);
	Router.events.on('routeChangeError', onDone);
	Router.events.on('hashChangeComplete', onDone);

	return () => {
		window.scrollTo = windowScrollTo;
		root.removeEventListener('scroll', onScroll);
		removeEventListener('popstate', onPopState);
		Router.events.off('routeChangeStart', onStart);
		Router.events.off('routeChangeComplete', onDone);
		Router.events.off('routeChangeError', onDone);
		Router.events.off('hashChangeComplete', onDone);
	};
}
