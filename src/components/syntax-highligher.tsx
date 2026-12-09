import clsx from 'clsx';
import type {PropsWithChildren, ReactNode} from 'react';

// Fine-grained, synchronous Shiki. We preload only the languages/themes we use
// and use the pure-JS regex engine (no oniguruma WASM), so codeToHtml is sync
// and works at build time / in serverless with no async and no native deps.
import type {HighlighterCore} from 'shiki';
import {createHighlighterCoreSync} from 'shiki/core';
import {createJavaScriptRegexEngine} from 'shiki/engine/javascript';
import bash from 'shiki/langs/bash.mjs';
import css from 'shiki/langs/css.mjs';
import gleam from 'shiki/langs/gleam.mjs';
import html from 'shiki/langs/html.mjs';
import javascript from 'shiki/langs/javascript.mjs';
import json from 'shiki/langs/json.mjs';
import markdown from 'shiki/langs/markdown.mjs';
import rust from 'shiki/langs/rust.mjs';
import typescript from 'shiki/langs/typescript.mjs';
import {paperDark, paperLight} from './shiki-themes';
import {CssIcon, GleamIcon, HtmlIcon, JavaScriptIcon, TypeScriptIcon} from './icons';

const highlighter = ((
	globalThis as typeof globalThis & {__shikiHighlighter?: HighlighterCore}
).__shikiHighlighter ??= createHighlighterCoreSync({
	engine: createJavaScriptRegexEngine({forgiving: true}),
	themes: [paperLight, paperDark],
	langs: [typescript, javascript, bash, json, css, html, markdown, gleam, rust],
}));

type Language =
	'typescript' | 'javascript' | 'bash' | 'json' | 'css' | 'html' | 'markdown' | 'gleam' | 'rust';

export function Shell({
	children,
	hasDollarOnFirstLineOnly,
}: {
	readonly children: string;
	readonly hasDollarOnFirstLineOnly?: boolean;
}) {
	const lines = children.split('\n');

	return (
		<pre className="px-4">
			{lines.map((line, index) => {
				const isFirst = index === 0;

				return (
					<p
						key={index}
						className={clsx(
							'my-0! before:select-none',
							hasDollarOnFirstLineOnly
								? isFirst &&
										'text-yellow-800 before:text-yellow-600 before:content-["$_"] dark:text-yellow-200 dark:before:text-yellow-400'
								: 'before:content-["$_"]',
						)}
					>
						{line === '' ? <br /> : line}
					</p>
				);
			})}
		</pre>
	);
}

function Filename({filename}: {readonly filename: string}) {
	const icon = (() => {
		switch (true) {
			case filename.endsWith('.ts'):
				return <TypeScriptIcon className="inline size-[1.2em] align-[-0.2em]" />;
			case filename.endsWith('.js'):
			case filename.endsWith('.mjs'):
				return <JavaScriptIcon className="inline size-[1.2em] align-[-0.2em]" />;
			case filename.endsWith('.html'):
				return <HtmlIcon className="inline size-[1.2em] align-[-0.2em]" />;
			case filename.endsWith('.css'):
				return <CssIcon className="inline size-[1.2em] align-[-0.2em]" />;
			case filename.endsWith('.gleam'):
				return <GleamIcon className="inline size-[1.2em] align-[-0.2em]" />;
			default:
				return null;
		}
	})();

	return (
		<p className="m-0 border-b border-stone-200 bg-stone-100 px-3 py-1.5 font-mono text-xs text-stone-500 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400">
			{icon && <span className="mr-2">{icon}</span>}
			<span>{filename}</span>
		</p>
	);
}

export function Highlighter({
	children,
	language = 'typescript',
	filename,
	footer,
}: PropsWithChildren<{
	readonly children: string;
	readonly language?: Language;
	readonly filename?: string;
	readonly footer?: ReactNode;
}>) {
	const html = highlighter.codeToHtml(children.replace(/\n$/, ''), {
		lang: language,
		themes: {light: 'paper-light', dark: 'paper-dark'},
	});

	return (
		<div className="not-prose my-5 overflow-hidden rounded-lg border border-stone-200 text-[12.5px] dark:border-stone-800">
			{filename && <Filename filename={filename} />}
			<div dangerouslySetInnerHTML={{__html: html}} />
			{footer !== undefined && (
				<p className="px-4 py-1.5 font-sans text-xs [&_code]:rounded-xs [&_code]:bg-neutral-200 [&_code]:px-0.5 dark:[&_code]:bg-neutral-800">
					{footer}
				</p>
			)}
		</div>
	);
}
