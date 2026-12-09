import Router from 'next/router';
import {createRenderer} from './renderer';

const SCROLL_KEYS = new Set([' ', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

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
 * The script in boot.ts decides whether this browser can do it. If not, it's left
 * alone and gets the normal site.
 */
export function startCrt(): () => void {
	const root = document.getElementById('__next');
	if (!root || !('crt' in document.documentElement.dataset)) return () => {};

	let stop = () => {};
	let cancelled = false;

	// Wait for the fonts, so the text doesn't visibly change twice
	void Promise.allSettled([
		document.fonts.load('400 16px Beam'),
		document.fonts.load('700 16px Beam'),
		document.fonts.load('400 16px Beam Mono'),
	]).then(() => {
		if (!cancelled) stop = mount(root);
	});

	// A printed canvas would come out as a photo of a screen
	const beforePrint = () => stop();
	const afterPrint = () => (stop = mount(root));
	addEventListener('beforeprint', beforePrint);
	addEventListener('afterprint', afterPrint);

	return () => {
		cancelled = true;
		removeEventListener('beforeprint', beforePrint);
		removeEventListener('afterprint', afterPrint);
		stop();
	};
}

function mount(root: HTMLElement): () => void {
	const page = document.documentElement.classList;

	const reduced = matchMedia('(prefers-reduced-motion: reduce)');

	const canvas = document.createElement('canvas');
	canvas.className = 'crt';
	canvas.setAttribute('content', 'drawable');
	canvas.width = Math.round(innerWidth * devicePixelRatio);
	canvas.height = Math.round(innerHeight * devicePixelRatio);

	let renderer: ReturnType<typeof createRenderer> | undefined;
	try {
		renderer = createRenderer(canvas);
	} catch (error) {
		console.error(error);
	}
	if (!renderer) {
		page.remove('crt-wait');
		return () => {};
	}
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
	// Swap these together. With neither, the browser would fetch the normal fonts.
	page.add('crt-on');
	page.remove('crt-wait');

	const matchPaper = () => {
		const rgb = getComputedStyle(screen).backgroundColor.match(/\d+/g) ?? [];
		crt.setPaper(rgb.slice(0, 3).map(n => Number(n) / 255));
		canvas.requestPaint();
	};
	matchPaper();
	matchMedia('(prefers-color-scheme: dark)').addEventListener('change', matchPaper, {signal});

	const restoreScroll = trackScroll(root, pageScroll);
	const resumeDiagrams = pauseDiagrams(root);

	let captured = false;
	let stopped = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let lastPaint = 0;
	let lastInput = 0;

	// We only draw when the page changes. Small animations change it constantly,
	// so unless you're doing something, those get 30fps instead of the full rate.
	canvas.onpaint = () => {
		const now = performance.now();
		const wait = 32 - (now - lastPaint);
		if (captured && wait > 0 && now - lastInput > 400) {
			timer ??= setTimeout(() => {
				timer = undefined;
				canvas.requestPaint();
			}, wait);
			return;
		}
		lastPaint = now;

		try {
			crt.capture(screen);
		} catch (error) {
			console.error(error);
			queueMicrotask(stop);
			return;
		}

		if (!captured) {
			captured = true;
			// The picture lines up with the DOM, so clicks land where they look like they do
			canvas.updateElementGeometry(screen, {canvasTransform: new DOMMatrix()});
		}

		draw(now);
	};

	let lastDraw = 0;
	let fading = 0;
	let burning: ReturnType<typeof setTimeout> | undefined;

	function draw(now: number) {
		crt.draw(Math.min(now - lastDraw, 150), !reduced.matches);
		lastDraw = now;

		// The page can stop changing while the phosphor is still catching up. After
		// you've moved something, that needs a smooth fade. Otherwise it's only
		// burn-in, which needs a few frames a second, and then we can rest.
		clearTimeout(burning);
		cancelAnimationFrame(fading);
		if (now - lastInput < 1500) fading = requestAnimationFrame(redraw);
		else if (now - lastPaint < 25_000) burning = setTimeout(redraw, 200);
	}

	function redraw() {
		const now = performance.now();
		// While the page is painting, onpaint does the drawing. This runs first in
		// each frame, so without the check we'd draw everything twice.
		if (now - lastDraw < 12 || now - lastPaint < 20) fading = requestAnimationFrame(redraw);
		else draw(now);
	}

	canvas.requestPaint();

	const onInput = () => (lastInput = performance.now());
	for (const type of ['wheel', 'scroll', 'keydown', 'pointermove', 'pointerdown', 'touchmove']) {
		addEventListener(type, onInput, {capture: true, passive: true, signal});
	}

	addEventListener(
		'resize',
		() => {
			crt.resize(
				Math.round(innerWidth * devicePixelRatio),
				Math.round(innerHeight * devicePixelRatio),
			);
			onInput();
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

	canvas.addEventListener('webglcontextlost', () => stop(), {signal});

	function stop() {
		if (stopped) return;
		stopped = true;
		abort.abort();
		clearTimeout(timer);
		clearTimeout(burning);
		cancelAnimationFrame(fading);
		canvas.onpaint = null;

		const top = root.scrollTop;
		restoreScroll();
		resumeDiagrams();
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

	let saving: ReturnType<typeof setTimeout> | undefined;
	const save = () => {
		clearTimeout(saving);
		saving = undefined;
		if (!navigating) sessionStorage.setItem(key(), String(Math.round(root.scrollTop)));
	};
	// Storage is slow, so don't touch it in the middle of a scroll
	const onScroll = () => {
		saving ??= setTimeout(save, 200);
	};
	const onPopState = () => (returningTo = saved());
	const onStart = () => {
		clearTimeout(saving);
		saving = undefined;
		navigating = true;
	};
	const onDone = () => {
		navigating = false;
		if (returningTo !== null) root.scrollTop = returningTo;
		returningTo = null;
	};

	root.addEventListener('scroll', onScroll, {passive: true});
	addEventListener('pagehide', save);
	addEventListener('popstate', onPopState);
	Router.events.on('routeChangeStart', onStart);
	Router.events.on('routeChangeComplete', onDone);
	Router.events.on('routeChangeError', onDone);
	Router.events.on('hashChangeComplete', onDone);

	return () => {
		window.scrollTo = windowScrollTo;
		clearTimeout(saving);
		root.removeEventListener('scroll', onScroll);
		removeEventListener('pagehide', save);
		removeEventListener('popstate', onPopState);
		Router.events.off('routeChangeStart', onStart);
		Router.events.off('routeChangeComplete', onDone);
		Router.events.off('routeChangeError', onDone);
		Router.events.off('hashChangeComplete', onDone);
	};
}

/**
 * Animated diagrams make the browser repaint the whole page every frame, even when
 * they've been scrolled out of sight. This pauses them until they're back.
 */
function pauseDiagrams(root: HTMLElement) {
	const observer = new IntersectionObserver(
		entries => {
			for (const {target, isIntersecting} of entries) {
				if (isIntersecting) (target as SVGSVGElement).unpauseAnimations();
				else (target as SVGSVGElement).pauseAnimations();
			}
		},
		{root, rootMargin: '50px'},
	);

	let diagrams: SVGSVGElement[] = [];
	const find = () => {
		observer.disconnect();
		diagrams = [...root.querySelectorAll<SVGSVGElement>('svg:has(animate, animateMotion)')];
		for (const svg of diagrams) observer.observe(svg);
	};

	find();
	Router.events.on('routeChangeComplete', find);

	return () => {
		Router.events.off('routeChangeComplete', find);
		observer.disconnect();
		for (const svg of diagrams) svg.unpauseAnimations();
	};
}
