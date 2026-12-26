/** Pages where the colours have to be right, so they get the normal site. */
export const trueColourPages: readonly string[] = ['/fuji'];

/**
 * Goes in <head>, so it runs before anything is on screen. If this browser can do
 * the CRT, it hides the page until the CRT is ready, so you never see the normal
 * site flash past first. It also starts downloading
 * whichever fonts will be needed.
 *
 * If the CRT never turns up, crt.css shows the page again after a few seconds.
 */
export const bootScript = `(function () {
	var root = document.documentElement;
	var canvas = HTMLCanvasElement.prototype;
	var crt =
		'requestPaint' in canvas &&
		'updateElementGeometry' in canvas &&
		window.WebGL2RenderingContext &&
		'texElementSubImage2D' in WebGL2RenderingContext.prototype &&
		!matchMedia('(forced-colors: active), (prefers-contrast: more)').matches;

	if (crt) {
		root.dataset.crt = '';
	}

	var on = crt && !${JSON.stringify(trueColourPages)}.includes(location.pathname);
	if (on) root.classList.add('crt-wait');

	(on
		? ['beam-400.woff2?v=14', 'beam-700.woff2?v=14', 'beam-mono.woff2?v=14']
		: ['karla-latin.woff2', 'lora-latin.woff2', 'iosevka-latin-400.woff2']
	).forEach(function (name) {
		var link = document.createElement('link');
		link.rel = 'preload';
		link.as = 'font';
		link.type = 'font/woff2';
		link.crossOrigin = 'anonymous';
		link.href = '/fonts/' + name;
		document.head.append(link);
	});
})();`;
