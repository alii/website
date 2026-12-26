import clsx from 'clsx';
import Head from 'next/head';
import Link from 'next/link';
import {useCallback, useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {ExternalLink} from '../components/external-link';
import {fromBackup, toBackup} from '../fuji/backup';
import {Camera, type Slot} from '../fuji/camera';
import {Modal} from '../fuji/modal';
import {PillButton, PillFile, PillLink} from '../fuji/pill';
import {CameraProblem, type ProblemKind} from '../fuji/ptp';
import {choices, groups, recipes, recognise, type Choice} from '../fuji/recipes';
import {search} from '../fuji/search';
import {describe, encode, filmName} from '../fuji/settings';
import {clicks, sound} from '../fuji/sounds';
import {Thumbnail} from '../fuji/thumbnail';
import {SavingToast, type Saving} from '../fuji/toast';
import toastStyles from '../fuji/toast.module.css';
import {Viewer} from '../fuji/viewer';
import {row} from '../ui';

const muted = 'text-neutral-400';
const focusRing = 'outline-white outline-offset-2 group-focus-visible:outline-2';

/** The holes along the edge of a strip of film. */
const sprockets = {
	backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='22' height='14'%3E%3Crect x='6' y='3' width='10' height='8' rx='2' fill='%23303030'/%3E%3C/svg%3E")`,
};

const AS_SHOT = 'as-shot';

/** Pictures the camera made from your own photo. Until there are some, we show the example. */
type Pictures = ReadonlyMap<string, string>;

type Phase =
	| {readonly at: 'idle'}
	| {readonly at: 'connecting'; readonly busy: boolean}
	| {readonly at: 'ready'}
	| {readonly at: 'writing'; readonly slot: number}
	| {readonly at: 'developing'};

/** How many semitones up each saved slot sounds, which makes a major scale. */
const scale = [0, 2, 4, 5, 7, 9, 11];

const tabs = ['All', ...groups] as const;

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

/** A look you can pick. */
function LookTile({
	picture,
	title,
	note,
	active,
	disabled,
	onAim,
	onClick,
}: {
	readonly picture: string;
	readonly title: string;
	readonly note: string;
	readonly active: boolean;
	readonly disabled: boolean;
	/** They look about to pick it. */
	readonly onAim: () => void;
	readonly onClick: () => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={active}
			disabled={disabled}
			{...clicks('shutter', onClick)}
			onPointerEnter={onAim}
			onFocus={onAim}
			className="group block w-full cursor-pointer p-1 text-left leading-snug outline-none disabled:cursor-default"
		>
			<span
				className={clsx(
					'relative block aspect-square overflow-hidden bg-black',
					focusRing,
					active ? 'ring-2 ring-amber-400' : 'ring-neutral-300 group-enabled:group-hover:ring-1',
				)}
			>
				<Thumbnail src={picture} />
			</span>
			<span
				className={clsx(
					'mt-1.5 block truncate text-[13px]',
					active ? 'text-amber-400' : 'text-neutral-100',
				)}
			>
				{title}
			</span>
			<span className={clsx(muted, 'tiny:hidden block truncate text-[12px]')}>{note}</span>
		</button>
	);
}

/** One frame on the strip of film, which is one of the camera's slots. */
function Frame({
	number,
	picture,
	blank,
	title,
	changed,
	active,
	writing,
	saved,
	disabled,
	onClick,
}: {
	readonly number: number;
	/** Without one we show the blank text instead. */
	readonly picture: string | null;
	readonly blank: string;
	readonly title: string;
	readonly changed: boolean;
	readonly active: boolean;
	readonly writing: boolean;
	/** It was just saved, so flash. */
	readonly saved: boolean;
	readonly disabled: boolean;
	readonly onClick: () => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={active}
			disabled={disabled}
			{...clicks('dial', onClick)}
			className="group block w-full cursor-pointer px-[3px] text-left outline-none disabled:cursor-default"
		>
			<span
				className={clsx(
					'tiny:hidden relative flex h-16 items-center justify-center overflow-hidden bg-neutral-900 px-1 text-center text-[12px] leading-tight text-neutral-400 sm:h-20 lg:h-28 [@media(max-height:600px)]:h-12',
					focusRing,
					active ? 'ring-2 ring-white' : 'ring-neutral-400 group-enabled:group-hover:ring-1',
				)}
			>
				{picture ? <Thumbnail src={picture} /> : <span className="max-sm:hidden">{blank}</span>}
				{writing && (
					<span
						className={clsx(
							toastStyles.scan,
							'absolute inset-y-0 w-[3px] bg-amber-400 shadow-[0_0_12px_3px] shadow-amber-400/70',
						)}
					/>
				)}
				{saved && <span className={clsx(toastStyles.flash, 'absolute inset-0 bg-white')} />}
			</span>
			<span
				className={clsx(
					'mt-1 flex items-baseline font-mono text-[12px] leading-snug tracking-normal text-amber-400',
					// Half a screen only has room for the label
					'tiny:my-1 tiny:justify-center tiny:rounded-[3px] tiny:py-1 tiny:group-focus-visible:outline-2 outline-offset-2 outline-white',
					active && 'tiny:bg-white',
				)}
			>
				<span
					className={clsx('tiny:pr-0 pr-1.5 font-bold', active && 'tiny:text-black text-white')}
				>
					C{number}
				</span>
				<span className="tiny:hidden min-w-0 flex-1 truncate uppercase max-sm:hidden">{title}</span>
				{changed && (
					<span
						role="img"
						aria-label="Not saved"
						title="Not saved"
						className="ml-1 size-1.5 shrink-0 self-center rounded-full bg-red-500"
					/>
				)}
			</span>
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
		<div className="flex items-center border border-neutral-700 bg-black pl-3">
			<code className="min-w-0 flex-1 py-2 pr-3 font-mono text-[14px] leading-normal tracking-normal wrap-anywhere text-amber-400">
				{children}
			</code>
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
function Busy({onClose}: {readonly onClose: () => void}) {
	const mac = /Mac/.test(navigator.userAgent);

	return (
		<Modal title="Waiting for the camera" onClose={onClose} closeLabel="Hide">
			{mac ? (
				<>
					<p>
						Your Mac grabs cameras for itself. Paste this into Terminal to make it let go.
						We&apos;ll connect by ourselves as soon as it does.
					</p>
					<Command>{letGo}</Command>
					<p className={muted}>
						If we&apos;re still waiting after that, this tells you which app has it:
					</p>
					<Command>{whoHasIt}</Command>
				</>
			) : (
				<p>
					Another app is using the camera. Close it, and we&apos;ll connect by ourselves as soon as
					it lets go.
				</p>
			)}
		</Modal>
	);
}

function Problem({
	kind,
	message,
	onClose,
}: {
	readonly kind: ProblemKind;
	readonly message: string;
	readonly onClose: () => void;
}) {
	return (
		<Modal title="That didn’t work" onClose={onClose}>
			<p>{message}</p>
			{kind === 'usb-mode' && <UsbModeSteps />}
			{kind === 'busy' && <p>Close it, then connect again.</p>}
			{kind === 'photo' && <p>You can pick another photo, or use the example.</p>}
			{kind === 'lost' && <p>Turn the camera off and on, check the cable and connect again.</p>}
		</Modal>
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
	const [group, setGroup] = useState<(typeof tabs)[number]>('All');
	const [query, setQuery] = useState('');
	const looks = useRef<HTMLUListElement>(null);
	// A search goes through every look, whichever tab they were on
	const searching = query.trim() !== '';
	const tab = searching ? 'All' : group;
	const shownLooks = searching
		? search(query)
		: recipes.filter(recipe => tab === 'All' || recipe.group === tab);
	const [open, setOpen] = useState<'about' | 'replace' | null>(null);
	const [saving, setSaving] = useState<Saving | null>(null);
	const hideSaving = useCallback(() => setSaving(null), []);
	const [hideBusy, setHideBusy] = useState(false);
	const [showSettings, setShowSettings] = useState(false);

	const connected = phase.at !== 'idle' && phase.at !== 'connecting';
	const working = phase.at === 'writing' || phase.at === 'developing';

	const picture = (id: string) => own.get(id) ?? `/fuji/${id}.avif`;
	const thumbnail = (id: string) => own.get(id) ?? `/fuji/${id}-small.webp`;
	const photo = (id: string) => ({large: picture(id), small: thumbnail(id)});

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
		setHideBusy(false);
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

		const order = [...picks].sort(([a], [b]) => a - b);
		const looks = order.map(([slot, {id}]) => ({slot, picture: id ? thumbnail(id) : null}));
		setSaving({looks, done: 0, finished: false});

		let done = 0;
		try {
			for (const [number, {name, settings}] of order) {
				setPhase({at: 'writing', slot: number});
				setStatus(`Saving C${number}. Don’t unplug the camera.`);
				const saved = await open.write(number, name, settings);
				setSlots(before => before.map(slot => (slot.number === number ? saved : slot)));
				setPicks(before => new Map([...before].filter(([n]) => n !== number)));
				sound('slot', {pitch: scale[done] ?? 0});
				done++;
				setSaving({looks, done, finished: false});
			}
			// Let the last one land before the big finish
			await new Promise(resolve => setTimeout(resolve, 400));
			sound('success');
			setSaving({looks, done, finished: true});
			setPhase({at: 'ready'});
			setStatus(
				`Saved and checked ${done === 1 ? '1 slot' : `${done} slots`}. You can unplug the camera now, then press Q on it to try them.`,
			);
		} catch (error) {
			setStatus('');
			setSaving(null);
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

	return (
		<div className="tiny:min-h-[372px] flex h-dvh flex-col overflow-hidden bg-neutral-950 text-neutral-200 scheme-dark [&_a]:text-amber-400!">
			<Head>
				<title>Fuji recipes</title>
				<meta
					name="description"
					content="See film looks on a real photo, then put them on your Fujifilm camera over USB."
				/>
			</Head>

			<header className="flex shrink-0 flex-wrap items-center border-b border-neutral-800 bg-neutral-900 px-3 py-1 sm:px-4">
				<h1 className="pr-3 text-[16px] leading-tight font-bold text-white">Fuji recipes</h1>
				<p className="flex items-center pr-2 font-mono text-[13px] leading-tight tracking-normal text-neutral-300 max-sm:hidden">
					<span
						aria-hidden
						className={clsx(
							'mr-1.5 size-2 rounded-full',
							connected
								? 'bg-green-500'
								: phase.at === 'connecting'
									? 'bg-amber-400 motion-safe:animate-pulse'
									: 'bg-neutral-600',
						)}
					/>
					{connected ? model : phase.at === 'connecting' ? 'Connecting' : 'No camera'}
				</p>
				<button
					type="button"
					onClick={() => setOpen('about')}
					className={clsx(row, 'cursor-pointer px-2 py-1.5 text-[14px] leading-tight')}
				>
					<span className={clsx(focusRing, muted, 'group-hover:text-white')}>
						About<span className="tiny:hidden"> and backups</span>
					</span>
				</button>
				<Link
					href="/"
					className={clsx(
						row,
						'tiny:hidden px-2 py-1.5 text-[14px] leading-tight max-[359px]:hidden',
					)}
				>
					<span className={clsx(focusRing, muted, 'group-hover:text-white')}>alistair.sh</span>
				</Link>

				<div className="tiny:ml-auto flex items-center sm:ml-auto">
					{connected ? (
						<>
							<PillButton onClick={() => void disconnect()} disabled={working}>
								Disconnect
							</PillButton>
							<PillButton onClick={shuffle} disabled={working}>
								Shuffle
							</PillButton>
							<PillButton
								solid
								onClick={() => (replaced.length > 0 ? setOpen('replace') : void save())}
								disabled={picks.size === 0 || working}
							>
								{phase.at === 'writing'
									? `Saving C${phase.slot}…`
									: picks.size === 0
										? 'Nothing to save'
										: `Save ${picks.size === 1 ? '1 change' : `${picks.size} changes`}`}
							</PillButton>
						</>
					) : supported === false ? (
						<p className="py-1.5 text-[14px] leading-tight font-semibold text-amber-400">
							<span className="tiny:hidden">Saving only works in Chrome or Edge on a computer</span>
							<span className="tiny:inline hidden">Saving needs a computer</span>
						</p>
					) : (
						<PillButton
							solid
							onClick={() => void connect()}
							disabled={!supported || phase.at !== 'idle'}
						>
							{phase.at !== 'connecting'
								? 'Connect camera'
								: phase.busy
									? 'Waiting for the camera…'
									: 'Reading your camera…'}
						</PillButton>
					)}
				</div>
			</header>

			<main className="flex min-h-0 flex-1 flex-col md:flex-row">
				<div className="flex min-h-0 min-w-0 flex-1 flex-col">
					<section
						aria-label="Close up"
						className="tiny:flex-row tiny:items-stretch relative flex min-h-0 flex-1 flex-col"
					>
						{recipe ? (
							<>
								<div className="tiny:p-2 flex min-h-0 flex-1 items-center justify-center px-3 pt-3">
									<Viewer before={photo(AS_SHOT)} after={photo(recipe.id)} title={recipe.title} />
								</div>
								{showSettings && (
									<div className="tiny:fixed tiny:inset-3 tiny:w-auto tiny:bg-neutral-900 absolute top-3 right-3 bottom-16 z-20 w-[min(320px,calc(100%-1.5rem))] overflow-y-auto border border-neutral-700 bg-neutral-900/95 text-[13px] leading-tight">
										<div className="tiny:flex sticky top-0 hidden justify-end border-b border-neutral-800 bg-neutral-900 pt-1">
											<PillButton click="dial" onClick={() => setShowSettings(false)}>
												Close
											</PillButton>
										</div>
										<dl>
											{describe(encode(recipe.look)).map(([name, value]) => (
												<div
													key={name}
													className="flex justify-between gap-3 border-b border-neutral-800 px-3 py-[7px]"
												>
													<dt className={muted}>{name}</dt>
													<dd className="text-right text-white">{value}</dd>
												</div>
											))}
										</dl>
									</div>
								)}
								<div className="tiny:w-[44%] tiny:flex-col tiny:items-start tiny:justify-center tiny:py-0 tiny:pr-2 tiny:pl-1 flex shrink-0 items-center px-4 py-2 leading-tight">
									<div className="tiny:w-full tiny:flex-none min-w-0 flex-1">
										<h2 className="truncate text-[16px] font-bold text-white">{recipe.title}</h2>
										<p className={clsx(muted, 'tiny:hidden truncate text-[13px]')}>{recipe.use}</p>
									</div>
									<div className="tiny:shrink tiny:flex-wrap flex shrink-0">
										<PillButton click="dial" onClick={() => setShowSettings(!showSettings)}>
											{showSettings ? 'Hide settings' : 'Settings'}
										</PillButton>
										<PillLink href={recipe.source}>Fuji X Weekly</PillLink>
									</div>
								</div>
							</>
						) : (
							<div className="tiny:py-1 m-auto max-h-full max-w-sm overflow-y-auto p-4 text-center leading-snug text-pretty">
								<h2 className="text-xl leading-tight font-bold text-white">
									{connected && current.name !== ''
										? `C${current.number} has your own look, ${current.name}`
										: `Pick a look for C${current.number}`}
								</h2>
								<p className={clsx(muted, 'tiny:hidden mt-2 text-[15px]')}>
									{connected
										? 'Tap any look to try it here. Nothing changes on your camera until you save.'
										: 'Your camera has seven slots for looks. Tap a slot, then tap a look to try it.'}
								</p>
								{supported && !connected && (
									<p className={clsx(muted, 'tiny:block hidden text-[13px]')}>
										Connecting may void your camera&apos;s warranty.
									</p>
								)}
								<div className="tiny:pt-1 pt-3 pl-2">
									<PillLink href="https://fujixweekly.com">Recipes by Fuji X Weekly</PillLink>
								</div>
							</div>
						)}
						{saving && <SavingToast saving={saving} model={model} onGone={hideSaving} />}
					</section>

					<section aria-label="Slots" className="shrink-0 bg-black">
						<div
							aria-hidden
							className="short:hidden h-[14px] [@media(max-height:600px)]:hidden"
							style={sprockets}
						/>
						<ul className="grid list-none grid-cols-7 px-1 py-0.5">
							{shownSlots.map(slot => {
								const change = picks.get(slot.number);
								const id = change ? change.id : idIn(slot);
								const empty = !change && slot.name === '';
								return (
									<li key={slot.number} className="min-w-0">
										<Frame
											number={slot.number}
											picture={id ? thumbnail(id) : null}
											blank={
												empty ? (connected ? 'Empty' : '') : filmName((change ?? slot).settings)
											}
											title={change?.title ?? slot.name}
											changed={change !== undefined}
											active={slot.number === current.number}
											writing={phase.at === 'writing' && phase.slot === slot.number}
											saved={
												saving?.looks
													.slice(0, saving.done)
													.some(look => look.slot === slot.number) ?? false
											}
											disabled={working}
											onClick={() => setSelected(slot.number)}
										/>
									</li>
								);
							})}
						</ul>
						<div
							aria-hidden
							className="short:hidden h-[14px] [@media(max-height:600px)]:hidden"
							style={sprockets}
						/>
						<p
							role="status"
							className={clsx(
								muted,
								'min-h-[2.2em] bg-neutral-950 px-4 py-1.5 text-[13px] leading-snug text-pretty max-md:empty:hidden [@media(max-height:600px)]:empty:hidden',
								// Only a tip, and the photo needs the room more
								!status && (supported === false ? 'short:hidden' : 'tiny:hidden'),
							)}
						>
							{status ||
								(supported === false
									? 'You can still look through all the looks here. To put them on your camera, open this page on a computer.'
									: !connected && (
											<>
												<span className="short:hidden">
													Before you connect, set <b>Connection mode</b> on the camera to{' '}
													<b>USB RAW conv./backup restore</b>. It&apos;s in the spanner menu, under{' '}
													<b>Network/USB setting</b>.{' '}
												</span>
												Fujifilm may not honour your warranty if you connect unofficial tools like
												this one.
											</>
										))}
						</p>
					</section>
				</div>

				<section
					aria-label="Looks"
					className="tiny:h-[212px] flex min-h-0 shrink-0 flex-col border-neutral-800 bg-neutral-900 max-md:h-[246px] max-md:border-t md:w-[300px] md:border-l xl:w-[380px]"
				>
					<div className="flex shrink-0 items-center pt-1.5 pr-1 pl-3 md:flex-wrap">
						<h2 className="shrink-0 text-[15px] leading-tight font-bold text-white md:flex-1">
							Looks for C{current.number}
						</h2>
						<label className="min-w-0 flex-1 cursor-text px-2 py-1 md:order-last md:flex-none md:basis-full md:pr-2 md:pl-0">
							<input
								type="search"
								aria-label="Search looks"
								placeholder="Search looks"
								autoComplete="off"
								spellCheck={false}
								value={query}
								onChange={event => {
									setQuery(event.target.value);
									looks.current?.scrollTo(0, 0);
								}}
								className="block w-full rounded-[3px] border border-neutral-600 bg-black px-2.5 py-1.5 text-[16px] leading-tight text-white outline-offset-2 outline-white placeholder:text-neutral-400 hover:border-neutral-400 focus-visible:outline-2 md:text-[14px]"
							/>
						</label>
						<PillButton click="dial" onClick={() => pick(null)} disabled={!picked || working}>
							Undo
						</PillButton>
					</div>
					<div
						role="group"
						aria-label="Kinds of look"
						className="flex shrink-0 border-b border-neutral-700 px-1"
					>
						{tabs.map(name => (
							<button
								key={name}
								type="button"
								aria-pressed={name === tab}
								{...clicks('dial', () => {
									setGroup(name);
									setQuery('');
								})}
								className={clsx(row, 'flex-auto cursor-pointer px-1 text-center')}
							>
								<span
									className={clsx(
										focusRing,
										'-mb-px block border-b-2 py-2 text-[14px] leading-tight',
										name === tab
											? 'border-amber-400 text-white'
											: 'border-transparent text-neutral-400 group-hover:text-white',
									)}
								>
									{name}
								</span>
							</button>
						))}
					</div>
					{shownLooks.length === 0 && (
						<p className={clsx(muted, 'px-3 pt-4 text-[14px] leading-snug text-pretty')}>
							Nothing matches that. Try a film like Portra, or something like beaches or night.
						</p>
					)}
					<ul
						ref={looks}
						key={tab}
						aria-label={searching ? 'Search results' : tab}
						className="tiny:auto-cols-[88px] grid min-h-0 flex-1 list-none content-start overflow-auto p-2 max-md:auto-cols-[104px] max-md:grid-flow-col md:grid-cols-2 xl:grid-cols-3"
					>
						{shownLooks.map(recipe => (
							<li key={recipe.id} className="min-w-0">
								<LookTile
									picture={thumbnail(recipe.id)}
									title={recipe.title}
									note={recipe.use}
									active={recipe.id === lookId}
									disabled={working}
									onAim={() => {
										new window.Image().src = picture(recipe.id);
									}}
									onClick={() => pick(choices[recipes.indexOf(recipe)]!)}
								/>
							</li>
						))}
					</ul>
					<p role="status" className="sr-only">
						{searching && `${shownLooks.length} found`}
					</p>
				</section>
			</main>

			{phase.at === 'connecting' && phase.busy && !hideBusy && (
				<Busy onClose={() => setHideBusy(true)} />
			)}
			{problem && <Problem {...problem} onClose={() => setProblem(null)} />}

			{open === 'replace' && (
				<Modal
					title="Replace your own look?"
					onClose={() => setOpen(null)}
					closeLabel="Cancel"
					actions={
						<>
							<PillButton onClick={downloadBackup}>Download a backup</PillButton>
							<PillButton
								solid
								onClick={() => {
									setOpen(null);
									void save();
								}}
							>
								Save anyway
							</PillButton>
						</>
					}
				>
					<p>
						This replaces {replaced.map(({number, name}) => `${name} in C${number}`).join(', ')}. If
						you download a backup first, you can put it back later.
					</p>
				</Modal>
			)}

			{open === 'about' && (
				<Modal title="About and backups" onClose={() => setOpen(null)}>
					{connected ? (
						<div className="flex flex-wrap">
							<PillFile
								accept=".raf"
								onFile={file => {
									setOpen(null);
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
									setOpen(null);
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
						Fujifilm, so use it at your own risk. Fujifilm may not honour your warranty if you
						connect unofficial tools like this one, and{' '}
						<ExternalLink href="https://fujixweekly.com/2026/06/08/your-cameras-warranty-might-be-voided/">
							Fuji X Weekly explains why
						</ExternalLink>
						. Your photos and settings stay between your browser and your camera.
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
				</Modal>
			)}
		</div>
	);
}
