import clsx from 'clsx';
import Head from 'next/head';
import {useEffect, useRef, useState, useSyncExternalStore, type ReactNode} from 'react';
import {ExternalLink} from '../components/external-link';
import {Layout} from '../components/layout';
import {Note} from '../components/note';
import {fromBackup, toBackup} from '../fuji/backup';
import {Camera, type Slot} from '../fuji/camera';
import {CameraProblem, type ProblemKind} from '../fuji/ptp';
import {recipes} from '../fuji/recipes';
import {describe, encode, filmName, type Settings} from '../fuji/settings';
import {boxHd, muted, pageTitle, row, rowLabel} from '../ui';

interface Choice {
	readonly name: string;
	readonly title: string;
	readonly settings: Settings;
}

const library = new Map<string, Choice>(
	recipes.map(({id, name, title, look}) => [id, {name, title, settings: encode(look)}]),
);

const button = clsx(
	row,
	'cursor-pointer py-2 pr-4 text-orange-800 disabled:cursor-default disabled:opacity-40 dark:text-orange-300',
);
const buttonLabel = clsx(rowLabel, 'underline underline-offset-2 group-hover:no-underline');

function Button({
	onClick,
	disabled,
	children,
}: {
	readonly onClick: () => void;
	readonly disabled?: boolean;
	readonly children: ReactNode;
}) {
	return (
		<button type="button" className={button} onClick={onClick} disabled={disabled}>
			<span className={buttonLabel}>{children}</span>
		</button>
	);
}

function LookDetails({settings}: {readonly settings: Settings}) {
	return (
		<dl className="grid grid-cols-[auto_1fr] gap-x-4 pb-3 text-[14px] leading-normal">
			{describe(settings).map(([name, value]) => (
				<div key={name} className="contents">
					<dt className={muted}>{name}</dt>
					<dd>{value}</dd>
				</div>
			))}
		</dl>
	);
}

function UsbModeSteps() {
	return (
		<ol className="list-decimal space-y-1 pl-5">
			<li>Unplug the camera and open its menu.</li>
			<li>
				Go to the spanner, then <b>Network/USB setting</b>, then <b>Connection mode</b>.
			</li>
			<li>
				Pick <b>USB RAW conv./backup restore</b>.
			</li>
			<li>Plug it back in, turn it on and connect again.</li>
		</ol>
	);
}

function Problem({kind, message}: {readonly kind: ProblemKind; readonly message: string}) {
	return (
		<div role="alert">
			<Note variant="warning" title="That didn’t work">
				<p>{message}</p>
				{kind === 'usb-mode' && <UsbModeSteps />}
				{kind === 'busy' && (
					<>
						<p>
							Close anything else that uses the camera, like Photos or X RAW Studio. On a Mac, the
							system also grabs cameras for itself. Paste this into Terminal to make it let go, then
							connect again straight away:
						</p>
						<pre className="overflow-x-auto py-1">killall ptpcamerad</pre>
					</>
				)}
				{kind === 'lost' && <p>Turn the camera off and on, check the cable and connect again.</p>}
			</Note>
		</div>
	);
}

type Phase =
	| {readonly at: 'idle'}
	| {readonly at: 'connecting'}
	| {readonly at: 'ready'}
	| {readonly at: 'writing'; readonly slot: number};

const never = () => () => {};

export default function FujiPage() {
	// null while rendering on the server, where we can't know
	const supported = useSyncExternalStore<boolean | null>(
		never,
		() => navigator.usb !== undefined,
		() => null,
	);

	const camera = useRef<Camera | null>(null);
	const savedBackup = useRef(false);
	const [model, setModel] = useState('');
	const [phase, setPhase] = useState<Phase>({at: 'idle'});
	const [slots, setSlots] = useState<readonly Slot[]>([]);
	const [picks, setPicks] = useState<ReadonlyMap<number, Choice>>(new Map());
	const [problem, setProblem] = useState<{kind: ProblemKind; message: string} | null>(null);
	const [status, setStatus] = useState('');

	const connected = phase.at === 'ready' || phase.at === 'writing';

	function forget() {
		camera.current = null;
		savedBackup.current = false;
		setSlots([]);
		setPicks(new Map());
		setPhase({at: 'idle'});
	}

	useEffect(() => {
		const usb = navigator.usb;
		const onUnplug = (event: Event) => {
			if (
				!camera.current ||
				(event as Event & {device: USBDevice}).device !== camera.current.device
			)
				return;
			forget();
			setStatus('The camera was unplugged.');
		};
		usb?.addEventListener('disconnect', onUnplug);
		return () => {
			usb?.removeEventListener('disconnect', onUnplug);
			void camera.current?.close();
			camera.current = null;
		};
	}, []);

	useEffect(() => {
		if (phase.at !== 'writing') return;
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		addEventListener('beforeunload', warn);
		return () => removeEventListener('beforeunload', warn);
	}, [phase.at]);

	function fail(error: unknown) {
		if (!(error instanceof CameraProblem)) console.error(error);
		const {kind, message} =
			error instanceof CameraProblem
				? error
				: {kind: 'lost' as const, message: 'Something went wrong.'};
		if (kind !== 'cancelled') setProblem({kind, message});
		return kind;
	}

	async function connect() {
		setProblem(null);
		setStatus('');
		setPhase({at: 'connecting'});
		let opened: Camera | null = null;
		try {
			opened = await Camera.connect(navigator.usb!);
			const found = await opened.readAll();
			camera.current = opened;
			setModel(opened.model);
			setSlots(found);
			setPhase({at: 'ready'});
		} catch (error) {
			await opened?.close();
			fail(error);
			setPhase({at: 'idle'});
		}
	}

	async function disconnect() {
		const open = camera.current;
		forget();
		setStatus('You can unplug the camera now.');
		await open?.close();
	}

	function downloadBackup() {
		const url = URL.createObjectURL(new Blob([toBackup(model, slots)], {type: 'application/json'}));
		const link = document.createElement('a');
		link.href = url;
		link.download = `${model.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-slots.json`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
		savedBackup.current = true;
	}

	async function openBackup(file: File) {
		setProblem(null);
		const backup = fromBackup(await file.text());
		if (!backup) {
			setStatus('That file isn’t a backup from this page.');
			return;
		}
		if (backup.model !== model) {
			setStatus(`That backup is from a different camera (${backup.model}).`);
			return;
		}
		// We can't empty a slot again, so leave those out
		const full = backup.slots.filter(
			slot => slot.name !== '' && slots.some(({number}) => number === slot.number),
		);
		setPicks(
			new Map(
				full.map(({number, name, settings}) => [
					number,
					{name, title: `${name} (from your backup)`, settings},
				]),
			),
		);
		setStatus('Your backup is picked below. Nothing changes until you save.');
	}

	async function save() {
		const open = camera.current;
		if (!open) return;
		setProblem(null);
		if (!savedBackup.current) downloadBackup();

		let done = 0;
		try {
			for (const [number, {name, settings}] of [...picks].sort(([a], [b]) => a - b)) {
				setPhase({at: 'writing', slot: number});
				setStatus(`Saving C${number}. Don’t unplug the camera.`);
				const saved = await open.write(number, name, settings);
				setSlots(before => before.map(slot => (slot.number === number ? saved : slot)));
				setPicks(before => new Map([...before].filter(([n]) => n !== number)));
				done++;
			}
			setPhase({at: 'ready'});
			setStatus(
				`Saved and checked ${done === 1 ? '1 slot' : `${done} slots`}. Disconnect, then press Q on the camera to try them.`,
			);
		} catch (error) {
			setStatus('');
			if (fail(error) === 'lost') {
				forget();
				return;
			}
			setPhase({at: 'ready'});
			// Part of the slot may have been written, so show what's there now
			await open.readAll().then(setSlots, () => forget());
		}
	}

	function pick(number: number, id: string) {
		setPicks(before => {
			const next = new Map(before);
			const choice = library.get(id);
			if (choice) next.set(number, choice);
			else if (id === '') next.delete(number);
			return next;
		});
	}

	const picked = (number: number) => {
		const choice = picks.get(number);
		if (!choice) return '';
		return [...library].find(([, other]) => other === choice)?.[0] ?? 'backup';
	};

	const replaced = slots.filter(({number, name}) => name !== '' && picks.has(number));

	return (
		<Layout>
			<Head>
				<title>Fuji recipes</title>
				<meta
					name="description"
					content="Put film recipes on your Fujifilm camera from your browser, over USB."
				/>
			</Head>

			<h1 className={`mb-4 ${pageTitle}`}>Fuji recipes</h1>

			<div className="space-y-4 text-pretty">
				<p>
					Plug in your Fujifilm camera and put new film looks in its custom slots, C1 to C7. It all
					happens between your browser and the camera, so nothing is uploaded.
				</p>
				<p className={muted}>
					I made this for my X100VI and haven&apos;t tried any other camera. It isn&apos;t made by
					Fujifilm, so use it at your own risk.
				</p>
			</div>

			<section className="mt-12">
				<h2 className={boxHd}>your camera</h2>

				{supported === false && (
					<Note variant="info" title="Try another browser">
						<p>
							This browser can&apos;t talk to USB devices. Chrome, Edge and other Chromium browsers
							can, on a computer or an Android phone.
						</p>
					</Note>
				)}

				{!connected && supported !== false && (
					<>
						<p>
							First, set the camera&apos;s <b>Connection mode</b> to{' '}
							<b>USB RAW conv./backup restore</b>. It&apos;s in the spanner menu, under{' '}
							<b>Network/USB setting</b>.
						</p>
						<Button onClick={() => void connect()} disabled={!supported || phase.at !== 'idle'}>
							{phase.at === 'connecting' ? 'Reading your camera…' : 'Connect camera'}
						</Button>
					</>
				)}

				{connected && (
					<>
						<p className="mb-2">Your {model} is connected. Pick a look for any slot.</p>

						<ul className="list-none p-0">
							{slots.map(slot => (
								<li key={slot.number}>
									<label className="group grid cursor-pointer grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)] items-center">
										<span className={muted}>C{slot.number}</span>
										<span className="truncate pr-3">
											{slot.name || <span className={muted}>Empty</span>}
											{slot.name && (
												<span className={clsx(muted, 'max-sm:hidden')}>
													{' '}
													&middot; {filmName(slot.settings)}
												</span>
											)}
										</span>
										<select
											className="w-full cursor-pointer truncate border-0 bg-transparent py-2 text-[16px] text-orange-800 outline-offset-[-4px] outline-current group-hover:underline focus-visible:outline-[1.5px] disabled:opacity-40 dark:text-orange-300 [&_option]:text-stone-900"
											value={picked(slot.number)}
											disabled={phase.at === 'writing'}
											onChange={event => pick(slot.number, event.target.value)}
											aria-label={`New look for C${slot.number}`}
										>
											<option value="">Keep it as it is</option>
											{picked(slot.number) === 'backup' && (
												<option value="backup">{picks.get(slot.number)?.title}</option>
											)}
											{recipes.map(({id, title}) => (
												<option key={id} value={id}>
													{title}
												</option>
											))}
										</select>
									</label>
								</li>
							))}
						</ul>

						{replaced.length > 0 && phase.at === 'ready' && (
							<Note variant="warning" title="Check before you save">
								<p>
									This replaces{' '}
									{replaced.map(({number, name}) => `${name} in C${number}`).join(', ')}.
								</p>
							</Note>
						)}

						<p className={clsx(muted, 'mt-2 text-[14px]')}>
							The first time you save, you&apos;ll also get a backup file of what was there before.
						</p>

						<div className="flex flex-wrap">
							<Button
								onClick={() => void save()}
								disabled={picks.size === 0 || phase.at === 'writing'}
							>
								{phase.at === 'writing' ? `Saving C${phase.slot}…` : 'Save to camera'}
							</Button>
							<Button onClick={downloadBackup} disabled={phase.at === 'writing'}>
								Download backup
							</Button>
							<label
								className={clsx(button, phase.at === 'writing' && 'pointer-events-none opacity-40')}
							>
								<input
									type="file"
									accept="application/json,.json"
									className="sr-only"
									disabled={phase.at === 'writing'}
									onChange={event => {
										const file = event.target.files?.[0];
										event.target.value = '';
										if (file) void openBackup(file);
									}}
								/>
								<span className={clsx(buttonLabel, 'group-has-focus-visible:outline-[1.5px]')}>
									Open backup
								</span>
							</label>
							<Button onClick={() => void disconnect()} disabled={phase.at === 'writing'}>
								Disconnect
							</Button>
						</div>
					</>
				)}

				<p role="status" className="min-h-[1.8em]">
					{status}
				</p>
				{problem && <Problem {...problem} />}
			</section>

			<section className="mt-12">
				<h2 className={boxHd}>looks</h2>
				{recipes.map(recipe => (
					<details key={recipe.id}>
						<summary className="group cursor-pointer list-none py-[5px] outline-none [&::-webkit-details-marker]:hidden">
							<span
								className={clsx(
									rowLabel,
									'text-orange-800 underline decoration-orange-800/30 underline-offset-2 group-hover:decoration-orange-800 dark:text-orange-300 dark:decoration-orange-300/30 dark:group-hover:decoration-orange-300',
								)}
							>
								{recipe.title}
							</span>{' '}
							<span className={muted}>&middot; {recipe.use}</span>
						</summary>
						<LookDetails settings={library.get(recipe.id)!.settings} />
						<p className="pb-3 text-[14px]">
							<ExternalLink href={recipe.source}>See it on Fuji X Weekly</ExternalLink>
						</p>
					</details>
				))}
			</section>

			<p className={clsx(muted, 'mt-12 text-[14px]')}>
				The recipes are by <ExternalLink href="https://fujixweekly.com">Fuji X Weekly</ExternalLink>
				. I learned how the camera stores them from{' '}
				<ExternalLink href="https://github.com/eggricesoy/filmkit">FilmKit</ExternalLink> and{' '}
				<ExternalLink href="https://github.com/ILFforever/fujifilm-ptp-recipes">
					fujifilm-ptp-recipes
				</ExternalLink>
				.
			</p>
		</Layout>
	);
}
