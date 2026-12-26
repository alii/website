import clsx from 'clsx';
import Head from 'next/head';
import Image from 'next/image';
import Link from 'next/link';
import {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {ExternalLink} from '../components/external-link';
import {Note} from '../components/note';
import {fromBackup, toBackup} from '../fuji/backup';
import {Camera, type Slot} from '../fuji/camera';
import {pill, PillButton, pillButton, PillFile} from '../fuji/pill';
import {CameraProblem, type ProblemKind} from '../fuji/ptp';
import {choices, groups, recipes, recognise, type Choice} from '../fuji/recipes';
import {describe, encode, filmName} from '../fuji/settings';
import {clicks, sound, type Click} from '../fuji/sounds';
import {Viewer} from '../fuji/viewer';
import {muted, row, rowLabel} from '../ui';

const AS_SHOT = 'as-shot';

/** Pictures the camera made from your own photo. Until there are some, we show the example. */
type Pictures = ReadonlyMap<string, string>;

type Phase =
	| {readonly at: 'idle'}
	| {readonly at: 'connecting'; readonly busy: boolean}
	| {readonly at: 'ready'}
	| {readonly at: 'writing'; readonly slot: number}
	| {readonly at: 'developing'};

const never = () => () => {};

/** What we show before there's a camera. */
const unknownSlots: readonly Slot[] = Array.from({length: 7}, (_, i) => ({
	number: i + 1,
	name: '',
	settings: new Map(),
}));

/** Which of our looks is in a slot, if any. */
function idIn(slot: Slot) {
	return slot.name === '' ? null : (recognise(slot.settings)?.id ?? null);
}

/** Is there a look in this slot that we couldn't put back? */
function isOwn(slot: Slot) {
	return slot.name !== '' && idIn(slot) === null;
}

/** One picture you can pick, with its name underneath. */
function Tile({
	picture,
	blank,
	title,
	note,
	corner,
	active,
	dashed,
	pulse,
	disabled,
	shape,
	click,
	onClick,
}: {
	/** Without one we show the blank text instead. */
	readonly picture: string | null;
	readonly blank: string;
	readonly title: string;
	readonly note?: string | undefined;
	readonly corner?: string;
	readonly active: boolean;
	readonly dashed?: boolean;
	readonly pulse?: boolean;
	readonly disabled: boolean;
	/** Tailwind classes for how big the picture is. */
	readonly shape: string;
	readonly click: Click;
	readonly onClick: () => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={active}
			disabled={disabled}
			{...clicks(click, onClick)}
			className="group block w-full cursor-pointer p-1 text-left leading-snug outline-none disabled:cursor-default sm:p-1.5"
		>
			<span
				className={clsx(
					'relative flex items-center justify-center overflow-hidden rounded-md border p-1 text-center text-[13px] leading-snug outline-offset-2 outline-orange-700 group-focus-visible:outline-2 dark:outline-orange-300',
					shape,
					active
						? 'border-transparent outline-3'
						: 'border-stone-300 group-enabled:group-hover:border-stone-600 dark:border-stone-700 dark:group-enabled:group-hover:border-stone-300',
					dashed && 'border-dashed',
					pulse && 'motion-safe:animate-pulse',
				)}
			>
				{picture ? (
					<Image unoptimized draggable={false} src={picture} alt="" fill className="object-cover" />
				) : (
					<span className={clsx(muted, corner && 'max-sm:hidden')}>{blank}</span>
				)}
				{corner && (
					<span className="absolute top-1 left-1 rounded bg-black/65 px-1.5 py-1 text-[12px] leading-none font-bold text-white">
						{corner}
					</span>
				)}
			</span>
			<span className="mt-1 block truncate text-[13px]">{title}</span>
			{note !== undefined && (
				<span className={clsx(muted, 'block min-h-[1.4em] truncate text-[12px]')}>{note}</span>
			)}
		</button>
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

// It ignores a plain killall
const letGo = 'killall -9 ptpcamerad';
const whoHasIt = 'ioreg -lrn "USB PTP Camera" | grep UsbExclusiveOwner';

function Command({children}: {readonly children: string}) {
	const [copied, setCopied] = useState(false);

	return (
		<div className="flex flex-wrap items-center">
			<code className="py-1 pr-3 text-[14px] leading-normal wrap-anywhere">{children}</code>
			<PillButton
				onClick={() =>
					void navigator.clipboard.writeText(children).then(
						() => setCopied(true),
						() => {},
					)
				}
			>
				{copied ? 'Copied' : 'Copy'}
			</PillButton>
		</div>
	);
}

/** Shows while another app has the camera and we're trying to get it. */
function Busy() {
	const mac = /Mac/.test(navigator.userAgent);

	return (
		<div role="alert" className="max-w-[650px]">
			<Note variant="info" title="Waiting for the camera">
				{mac ? (
					<>
						<p>
							Your Mac grabs cameras for itself. Paste this into Terminal to make it let go.
							We&apos;ll connect by ourselves as soon as it does.
						</p>
						<Command>{letGo}</Command>
						<p>If we&apos;re still waiting after that, this tells you which app has it:</p>
						<Command>{whoHasIt}</Command>
					</>
				) : (
					<p>
						Another app is using the camera. Close it, and we&apos;ll connect by ourselves as soon
						as it lets go.
					</p>
				)}
			</Note>
		</div>
	);
}

function Problem({kind, message}: {readonly kind: ProblemKind; readonly message: string}) {
	return (
		<div role="alert">
			<Note variant="warning" title="That didn’t work">
				<p>{message}</p>
				{kind === 'usb-mode' && <UsbModeSteps />}
				{kind === 'busy' && <p>Close it, then connect again.</p>}
				{kind === 'photo' && <p>You can pick another photo, or use the example.</p>}
				{kind === 'lost' && <p>Turn the camera off and on, check the cable and connect again.</p>}
			</Note>
		</div>
	);
}

export default function FujiPage() {
	// null while rendering on the server, where we can't know
	const supported = useSyncExternalStore<boolean | null>(
		never,
		() => navigator.usb !== undefined,
		() => null,
	);

	const camera = useRef<Camera | null>(null);
	const [model, setModel] = useState('');
	const [phase, setPhase] = useState<Phase>({at: 'idle'});
	const [slots, setSlots] = useState<readonly Slot[]>([]);
	const [picks, setPicks] = useState<ReadonlyMap<number, Choice>>(new Map());
	const [selected, setSelected] = useState(1);
	const [own, setOwn] = useState<Pictures>(new Map());
	const [limited, setLimited] = useState(false);
	const [problem, setProblem] = useState<{kind: ProblemKind; message: string} | null>(null);
	const [status, setStatus] = useState('');
	const [group, setGroup] = useState<(typeof groups)[number]>(groups[0]);
	const about = useRef<HTMLDialogElement>(null);

	const connected = phase.at !== 'idle' && phase.at !== 'connecting';
	const working = phase.at === 'writing' || phase.at === 'developing';

	const picture = (id: string) => own.get(id) ?? `/fuji/${id}.webp`;
	const thumbnail = (id: string) => own.get(id) ?? `/fuji/${id}-small.webp`;

	function forget() {
		camera.current = null;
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
		if (!working) return;
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		addEventListener('beforeunload', warn);
		return () => removeEventListener('beforeunload', warn);
	}, [working]);

	useEffect(() => () => own.forEach(url => URL.revokeObjectURL(url)), [own]);

	function fail(error: unknown) {
		if (!(error instanceof CameraProblem)) console.error(error);
		const {kind, message} =
			error instanceof CameraProblem
				? error
				: {kind: 'lost' as const, message: 'Something went wrong.'};
		if (kind !== 'cancelled') {
			setProblem({kind, message});
			sound('error');
		}
		return kind;
	}

	async function connect() {
		setProblem(null);
		setStatus('');
		setPhase({at: 'connecting', busy: false});
		let opened: Camera | null = null;
		try {
			opened = await Camera.connect(navigator.usb!, () => setPhase({at: 'connecting', busy: true}));
			const found = await opened.readAll();
			camera.current = opened;
			setModel(opened.model);
			setSlots(found);

			setPicks(before => new Map([...before].filter(([n]) => n <= found.length)));
			const empty = found.find(({name}) => name === '')?.number ?? 1;
			setSelected(now => (picks.size > 0 && now <= found.length ? now : empty));
			setPhase({at: 'ready'});
			sound('success', {emphasis: 'subtle'});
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
	}

	async function openBackup(file: File) {
		setProblem(null);
		const backup = fromBackup(await file.text());
		if (!backup) {
			setStatus('That file isn’t a backup from this page.');
			return;
		}
		// Older backups have the camera's USB name instead of its model
		if (backup.model !== model && backup.model !== camera.current?.device.productName) {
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
					{id: recognise(settings)?.id ?? null, name, title: name, settings},
				]),
			),
		);
		setStatus('Your backup is back in the slots above. Nothing changes until you save.');
	}

	async function save() {
		const open = camera.current;
		if (!open) return;
		setProblem(null);

		let done = 0;
		try {
			for (const [number, {name, settings}] of [...picks].sort(([a], [b]) => a - b)) {
				setPhase({at: 'writing', slot: number});
				setStatus(`Saving C${number}. Don’t unplug the camera.`);
				const saved = await open.write(number, name, settings);
				setSlots(before => before.map(slot => (slot.number === number ? saved : slot)));
				setPicks(before => new Map([...before].filter(([n]) => n !== number)));
				sound('shutter', {emphasis: 'strong'});
				done++;
			}
			sound('success', {delay: 0.35});
			setPhase({at: 'ready'});
			setStatus(
				`Saved and checked ${done === 1 ? '1 slot' : `${done} slots`}. You can unplug the camera now, then press Q on it to try them.`,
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

	async function develop(file: File) {
		const open = camera.current;
		if (!open) return;
		setProblem(null);
		setPhase({at: 'developing'});
		setStatus('Sending your photo to the camera.');

		const made = new Map<string, string>();
		try {
			const wanted = [
				[AS_SHOT, null] as const,
				...choices.map(({id, settings}) => [id, settings] as const),
			];
			const photo = new Uint8Array(await file.arrayBuffer());
			const short = await open.develop(photo, wanted, (id, blob) => {
				made.set(id, URL.createObjectURL(blob));
				setStatus(`Your camera has made ${made.size} of ${wanted.length} pictures.`);
			});
			setOwn(made);
			setLimited(short);
			setStatus('These pictures are your photo now.');
			sound('success');
			setPhase({at: 'ready'});
		} catch (error) {
			made.forEach(url => URL.revokeObjectURL(url));
			setStatus('');
			if (fail(error) === 'lost') forget();
			else setPhase({at: 'ready'});
		}
	}

	function pick(look: Choice | null) {
		setProblem(null);
		setStatus('');
		setPicks(before => {
			const next = new Map(before);
			// Picking what's already there isn't a change
			if (look && look.id !== idIn(current)) next.set(selected, look);
			else next.delete(selected);
			return next;
		});
	}

	/** Picks a random look for every slot, except the ones with your own looks in. */
	function shuffle() {
		const used = new Set(slots.map(idIn));
		// Start with looks that aren't on the camera, so you always get new ones
		const deck = choices
			.map(look => ({look, order: Math.random() + (used.has(look.id) ? 1 : 0)}))
			.sort((a, b) => a.order - b.order)
			.map(({look}) => look);
		const kept = slots.filter(isOwn);
		const rest = slots.filter(slot => !isOwn(slot));
		sound(rest.length > 0 ? 'wind' : 'warning');

		setPicks(new Map(rest.map(({number}, i) => [number, deck[i]!])));
		if (rest[0] && !rest.some(({number}) => number === selected)) setSelected(rest[0].number);
		setStatus(
			rest.length === 0
				? 'All your slots have your own looks in, so we left them alone.'
				: kept.length > 0
					? `We left ${kept.map(({number}) => `C${number}`).join(', ')} alone, because you made ${kept.length === 1 ? 'that look' : 'those looks'} yourself.`
					: '',
		);
	}

	const shownSlots: readonly Slot[] = connected ? slots : unknownSlots;
	const current = shownSlots.find(({number}) => number === selected) ?? shownSlots[0]!;
	const picked = picks.get(selected);
	const lookId = picked ? picked.id : idIn(current);
	const recipe = recipes.find(({id}) => id === lookId);
	const replaced = slots.filter(slot => isOwn(slot) && picks.has(slot.number));

	const cameraButtons = connected ? (
		<>
			<PillButton onClick={shuffle} disabled={working}>
				Shuffle
			</PillButton>
			<PillButton onClick={() => void disconnect()} disabled={working}>
				Disconnect
			</PillButton>
			<PillButton solid onClick={() => void save()} disabled={picks.size === 0 || working}>
				{phase.at === 'writing'
					? `Saving C${phase.slot}…`
					: picks.size === 0
						? 'Nothing to save'
						: `Save ${picks.size === 1 ? '1 change' : `${picks.size} changes`}`}
			</PillButton>
		</>
	) : (
		<PillButton solid onClick={() => void connect()} disabled={!supported || phase.at !== 'idle'}>
			{phase.at !== 'connecting'
				? 'Connect camera'
				: phase.busy
					? 'Waiting for the camera…'
					: 'Reading your camera…'}
		</PillButton>
	);

	const messages = (
		<>
			{supported === false && (
				<Note variant="info" title="Try another browser">
					<p>
						This browser can&apos;t talk to USB devices, so you can look around but not save. Use
						Chrome, Edge or another Chromium browser on a computer or an Android phone.
					</p>
				</Note>
			)}
			{phase.at === 'connecting' && phase.busy && <Busy />}
			{replaced.length > 0 && phase.at === 'ready' && (
				<Note variant="warning" title="Check before you save">
					<p>
						This replaces {replaced.map(({number, name}) => `${name} in C${number}`).join(', ')}. Do
						you want to download a backup first, so you can put it back later?
					</p>
					<PillButton onClick={downloadBackup}>Download a backup</PillButton>
				</Note>
			)}
			{problem && <Problem {...problem} />}
		</>
	);

	return (
		<div className="flex h-dvh flex-col overflow-hidden">
			<Head>
				<title>Fuji recipes</title>
				<meta
					name="description"
					content="See film looks on a real photo, then put them on your Fujifilm camera over USB."
				/>
			</Head>

			<header className="flex shrink-0 flex-wrap items-center border-b border-stone-200 px-3 py-1.5 sm:px-4 dark:border-stone-800">
				<Link href="/" className={clsx(row, 'py-1 pr-3 text-[14px]')}>
					<span className={clsx(rowLabel, 'group-hover:underline')}>alistair.sh</span>
				</Link>
				<h1 className="font-serif text-xl leading-tight font-semibold text-stone-900 max-sm:sr-only dark:text-stone-100">
					Fuji recipes
				</h1>
				<button
					type="button"
					onClick={() => about.current?.showModal()}
					className={clsx(row, 'cursor-pointer px-3 py-1 text-[14px]')}
				>
					<span className={clsx(rowLabel, muted, 'group-hover:underline')}>About and backups</span>
				</button>
				<div className="ml-auto flex items-center">{cameraButtons}</div>
			</header>

			<main className="flex min-h-0 flex-1 flex-col md:flex-row">
				<div className="flex min-h-0 min-w-0 flex-1 flex-col">
					<section
						aria-label="Close up"
						className="relative flex min-h-0 flex-1 items-center justify-center gap-8 p-3 sm:p-4"
					>
						{recipe ? (
							<>
								<Viewer before={picture(AS_SHOT)} after={picture(recipe.id)} title={recipe.title} />
								<div className="w-60 shrink-0 max-lg:hidden">
									<h2 className="font-serif text-2xl leading-tight font-semibold text-stone-900 dark:text-stone-100">
										{recipe.title}
									</h2>
									<p className="mb-2 leading-snug">{recipe.use}</p>
									<dl className="grid grid-cols-[auto_1fr] gap-x-4 text-[13px] leading-relaxed">
										{describe(encode(recipe.look)).map(([name, value]) => (
											<div key={name} className="contents">
												<dt className={muted}>{name}</dt>
												<dd>{value}</dd>
											</div>
										))}
									</dl>
									<p className="mt-2 text-[13px] leading-snug">
										<ExternalLink href={recipe.source}>More photos on Fuji X Weekly</ExternalLink>
									</p>
								</div>
							</>
						) : (
							<div className="max-w-sm text-center leading-snug text-pretty">
								<p className="font-serif text-2xl leading-tight font-semibold text-stone-900 dark:text-stone-100">
									{connected && current.name !== ''
										? `C${current.number} has your own look, ${current.name}`
										: `Pick a look for C${current.number}`}
								</p>
								<p className={clsx(muted, 'mt-2 text-[15px]')}>
									{connected
										? 'Tap any look to try it here. Nothing changes on your camera until you save.'
										: 'Your camera has seven slots for looks. Tap a slot, then tap a look to try it.'}
								</p>
							</div>
						)}
					</section>

					<div className="max-h-[45%] shrink-0 overflow-y-auto px-4 *:my-2 empty:hidden [&_.not-prose]:my-2">
						{messages}
					</div>

					<section
						aria-label="Slots"
						className="shrink-0 border-t border-stone-200 px-2 pt-1 sm:px-3 dark:border-stone-800"
					>
						<ul className="grid list-none grid-cols-7 p-0">
							{shownSlots.map(slot => {
								const change = picks.get(slot.number);
								const id = change ? change.id : idIn(slot);
								const empty = !change && slot.name === '';
								return (
									<li key={slot.number} className="min-w-0">
										<Tile
											shape="h-14 sm:h-20 lg:h-24"
											corner={`C${slot.number}`}
											picture={id ? thumbnail(id) : null}
											blank={
												empty ? (connected ? 'Empty' : '') : filmName((change ?? slot).settings)
											}
											title={change?.title ?? (slot.name || '\u00a0')}
											note={change ? 'Not saved' : ''}
											active={slot.number === current.number}
											dashed={empty}
											pulse={phase.at === 'writing' && phase.slot === slot.number}
											disabled={working}
											click="dial"
											onClick={() => setSelected(slot.number)}
										/>
									</li>
								);
							})}
						</ul>
						<p
							role="status"
							className={clsx(muted, 'min-h-[1.5em] px-1.5 pb-1 text-[13px] leading-normal')}
						>
							{status ||
								(!connected && supported !== false && (
									<>
										Before you connect, set <b>Connection mode</b> on the camera to{' '}
										<b>USB RAW conv./backup restore</b>. It&apos;s in the spanner menu, under{' '}
										<b>Network/USB setting</b>.
									</>
								))}
						</p>
					</section>
				</div>

				<section
					aria-label="Looks"
					className="flex min-h-0 shrink-0 flex-col border-stone-200 max-md:h-[42%] max-md:border-t md:w-[300px] md:border-l xl:w-[380px] dark:border-stone-800"
				>
					<div className="flex shrink-0 items-center justify-between px-3 pt-2 max-md:pt-1">
						<h2 className="font-serif text-lg leading-tight font-semibold text-stone-900 dark:text-stone-100">
							Looks for C{current.number}
						</h2>
						<PillButton click="dial" onClick={() => pick(null)} disabled={!picked || working}>
							Undo
						</PillButton>
					</div>
					<div
						role="group"
						aria-label="Kinds of look"
						className="flex shrink-0 overflow-x-auto px-3 py-1 md:flex-wrap"
					>
						{groups.map(name => (
							<button
								key={name}
								type="button"
								aria-pressed={name === group}
								{...clicks('dial', () => setGroup(name))}
								className={clsx(row, 'shrink-0 cursor-pointer py-1 pr-1.5')}
							>
								<span
									className={clsx(
										rowLabel,
										'block rounded-full px-2.5 py-1 text-[13px] leading-snug',
										name === group
											? 'bg-stone-800 text-white dark:bg-stone-200 dark:text-stone-950'
											: 'bg-stone-200/70 group-hover:bg-stone-300 dark:bg-stone-800 dark:group-hover:bg-stone-700',
									)}
								>
									{name}
								</span>
							</button>
						))}
					</div>
					<ul
						key={group}
						aria-label={group}
						className="grid min-h-0 flex-1 list-none content-start overflow-auto px-2 py-1 max-md:auto-cols-[104px] max-md:grid-flow-col md:grid-cols-2 xl:grid-cols-3"
					>
						{recipes.map((recipe, i) =>
							recipe.group === group ? (
								<li key={recipe.id} className="min-w-0">
									<Tile
										shape="aspect-square"
										picture={thumbnail(recipe.id)}
										blank=""
										title={recipe.title}
										note={recipe.use}
										active={recipe.id === lookId}
										disabled={working}
										click="shutter"
										onClick={() => pick(choices[i]!)}
									/>
								</li>
							) : null,
						)}
					</ul>
				</section>
			</main>

			<dialog
				ref={about}
				aria-label="About and backups"
				onClick={event => {
					if (event.target === event.currentTarget) event.currentTarget.close();
				}}
				className="m-auto max-h-[85dvh] w-[min(560px,calc(100vw-2rem))] rounded-lg bg-[#faf8f4] p-0 text-stone-700 backdrop:bg-black/50 dark:bg-[#1c1815] dark:text-stone-300"
			>
				<div className="p-5 text-[15px] leading-normal text-pretty [&_p]:mb-3">
					<h2 className="mb-2 font-serif text-2xl leading-tight font-semibold text-stone-900 dark:text-stone-100">
						About and backups
					</h2>
					{connected ? (
						<div className="mb-3 flex flex-wrap">
							<PillFile
								accept=".raf"
								onFile={file => {
									about.current?.close();
									void develop(file);
								}}
								disabled={working}
							>
								See the looks on my own raw photo
							</PillFile>
							<PillButton onClick={downloadBackup} disabled={working}>
								Download backup
							</PillButton>
							<PillFile
								accept="application/json,.json"
								onFile={file => {
									about.current?.close();
									void openBackup(file);
								}}
								disabled={working}
							>
								Open backup
							</PillFile>
						</div>
					) : (
						<p>Connect your camera to back up its slots, or to see the looks on your own photo.</p>
					)}
					<p>
						{own.size > 0
							? 'Your camera made these pictures from your photo.'
							: 'My X100VI made these pictures from one raw photo.'}{' '}
						{(own.size === 0 || limited) &&
							'It was shot with less dynamic range than some of the looks ask for, so your highlights may come out softer.'}
					</p>
					<p>
						I made this for my X100VI and haven&apos;t tried any other camera. It isn&apos;t made by
						Fujifilm, so use it at your own risk. Your photos and settings stay between your browser
						and your camera.
					</p>
					<p>
						The recipes are by{' '}
						<ExternalLink href="https://fujixweekly.com">Fuji X Weekly</ExternalLink>, the example
						photo is from <ExternalLink href="https://raw.pixls.us">raw.pixls.us</ExternalLink>, and
						the sounds are made with <ExternalLink href="https://ruido.ana.sh">Ruido</ExternalLink>.
						I learned how the camera stores looks from{' '}
						<ExternalLink href="https://github.com/eggricesoy/filmkit">FilmKit</ExternalLink>,{' '}
						<ExternalLink href="https://github.com/ILFforever/fujifilm-ptp-recipes">
							fujifilm-ptp-recipes
						</ExternalLink>{' '}
						and{' '}
						<ExternalLink href="https://github.com/zgrimz/fujifilm-ptp-reference">
							fujifilm-ptp-reference
						</ExternalLink>
						.
					</p>
					<button type="button" onClick={() => about.current?.close()} className={pillButton}>
						<span className={pill()}>Close</span>
					</button>
				</div>
			</dialog>
		</div>
	);
}
