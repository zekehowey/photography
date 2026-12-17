<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { fade } from 'svelte/transition';
	import { CATEGORIES, imageUrl, tagKey, type Photo, type Tag, type TagInput } from '#lib/tags.ts';
	import { prepareImage, type Crop, type PreparedImage } from '#lib/image.ts';
	import Cropper from './Cropper.svelte';
	import TagEditor from './TagEditor.svelte';
	import Toggle from './Toggle.svelte';

	let {
		photo,
		prev,
		next,
		index,
		total,
		authed,
		suggestions,
		onclose,
		onstep,
		ontag,
		onsave,
		onreplace,
		ondelete
	}: {
		photo: Photo;
		/** the neighbours, shown beside the photo while swiping */
		prev?: Photo;
		next?: Photo;
		index: number;
		total: number;
		authed: boolean;
		suggestions: Tag[];
		onclose: () => void;
		onstep: (delta: number) => unknown;
		ontag: (key: string) => void;
		onsave: (tags: TagInput[], isPrivate: boolean) => Promise<void>;
		onreplace: (image: PreparedImage) => Promise<void>;
		ondelete: () => Promise<void>;
	} = $props();

	let editing = $state(false);
	let busy = $state(false);
	let draft: TagInput[] = $state([]);
	let draftPrivate = $state(false);
	let busyLabel = $state('');
	/** the stored large image, loaded for the crop editor */
	let cropSource: { blob: Blob; url: string } | null = $state(null);
	let errorMessage = $state('');

	let grouped = $derived(
		CATEGORIES.map((c) => ({ ...c, tags: photo.tags.filter((t) => t.category === c.id) })).filter(
			(g) => g.tags.length
		)
	);

	// Leave edit mode when moving to another photo (not when this one updates,
	// e.g. after a crop, which would throw away unsaved tag edits).
	let photoId = $derived(photo.id);
	$effect(() => {
		void photoId;
		editing = false;
		errorMessage = '';
	});

	function sourceHost(url: string) {
		try {
			return new URL(url).hostname.replace(/^www\./, '');
		} catch {
			return url;
		}
	}

	function startEdit() {
		draft = photo.tags.map(({ category, name }) => ({ category, name }));
		draftPrivate = photo.private;
		editing = true;
	}

	async function openCropper() {
		busyLabel = 'Loading…';
		await run(async () => {
			const res = await fetch(imageUrl(photo, 'large'));
			if (!res.ok) throw new Error('Couldn’t load the image');
			const blob = await res.blob();
			cropSource = { blob, url: URL.createObjectURL(blob) };
		});
		busyLabel = '';
	}

	function closeCropper() {
		if (cropSource) URL.revokeObjectURL(cropSource.url);
		cropSource = null;
	}

	async function applyCrop(crop: Crop) {
		const source = cropSource!.blob;
		closeCropper();
		busyLabel = 'Saving crop…';
		// cropped from the stored 2560px image, then re-saved at the same sizes
		await run(async () => onreplace(await prepareImage(source, crop)));
		busyLabel = '';
	}

	async function run(action: () => Promise<void>) {
		busy = true;
		errorMessage = '';
		try {
			await action();
		} catch (e) {
			errorMessage = e instanceof Error ? e.message : 'Something went wrong';
		} finally {
			busy = false;
		}
	}

	function onkeydown(e: KeyboardEvent) {
		if (cropSource) return; // the crop editor handles its own keys
		if (editing) {
			if (e.key === 'Escape') editing = false;
			return;
		}
		if (e.key === 'Escape') onclose();
		else if (e.key === 'ArrowRight') go(1);
		else if (e.key === 'ArrowLeft') go(-1);
	}

	// ---- no scrolling the page behind the viewer ----

	onMount(() => {
		const html = document.documentElement;
		const before = html.style.overflow;
		html.style.overflow = 'hidden';
		return () => {
			html.style.overflow = before;
		};
	});

	// ---- swiping ----
	// The previous, current and next photos sit side by side on a track. Dragging
	// moves the track with the finger; letting go either slides on to the
	// neighbour or springs back. Arrows and keys use the same slide.

	const GAP = 24; // px between photos on the track
	const SLIDE_MS = 300;

	let width = $state(0);
	let dx = $state(0); // how far the track is dragged or slid, in px
	let animating = $state(false); // whether dx changes are animated
	let pendingStep = false; // a slide finished and the photo is about to change
	let settleTimer: ReturnType<typeof setTimeout> | undefined;

	interface Pane {
		photo: Photo;
		offset: -1 | 0 | 1;
		key: string;
	}

	// Keyed by photo, so after a slide the neighbour's element (and its loaded
	// image) simply becomes the current one.
	let panes: Pane[] = $derived.by(() => {
		if (total <= 1 || !prev || !next) return [{ photo, offset: 0, key: photo.id }];
		const same = prev.id === next.id; // only two photos
		return [
			{ photo: prev, offset: -1, key: same ? `${prev.id}:prev` : prev.id },
			{ photo, offset: 0, key: photo.id },
			{ photo: next, offset: 1, key: same ? `${next.id}:next` : next.id }
		];
	});

	// When the photo changes after a slide, put the track back in the same
	// render, so the photo that slid in stays exactly where it is.
	$effect.pre(() => {
		void photo.id;
		untrack(() => {
			if (!pendingStep) return;
			pendingStep = false;
			animating = false;
			dx = 0;
		});
	});

	function settle(to: number, then?: () => void) {
		clearTimeout(settleTimer);
		animating = true;
		dx = to;
		settleTimer = setTimeout(() => {
			if (then) then();
			else animating = false;
		}, SLIDE_MS);
	}

	/** Slides to the next (1) or previous (-1) photo. */
	function go(direction: 1 | -1) {
		if (total <= 1 || pendingStep) return;
		settle(-direction * (width + GAP), () => {
			pendingStep = true;
			onstep(direction);
		});
	}

	interface Drag {
		id: number;
		x: number;
		y: number;
		/** null until the gesture is clearly sideways (or not) */
		sideways: boolean | null;
		lastX: number;
		lastT: number;
		velocity: number; // px per ms
	}
	let drag: Drag | null = null;

	function onpointerdown(e: PointerEvent) {
		if (editing || pendingStep || e.button !== 0) return;
		if ((e.target as Element).closest('button')) return;
		clearTimeout(settleTimer);
		animating = false;
		drag = {
			id: e.pointerId,
			x: e.clientX - dx, // pick up where a spring-back left off
			y: e.clientY,
			sideways: null,
			lastX: e.clientX,
			lastT: e.timeStamp,
			velocity: 0
		};
	}

	function onpointermove(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.id) return;
		const mx = e.clientX - drag.x;
		const my = e.clientY - drag.y;
		if (drag.sideways === null) {
			if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
			drag.sideways = Math.abs(mx) > Math.abs(my);
			if (drag.sideways) (e.currentTarget as Element).setPointerCapture(e.pointerId);
		}
		if (!drag.sideways) return;
		const dt = e.timeStamp - drag.lastT;
		if (dt > 0) drag.velocity = (e.clientX - drag.lastX) / dt;
		drag.lastX = e.clientX;
		drag.lastT = e.timeStamp;
		// with a single photo there's nowhere to go: resist
		dx = total <= 1 ? mx * 0.25 : mx;
	}

	function onpointerup(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.id) return;
		const { sideways, velocity } = drag;
		drag = null;
		if (!sideways) return;
		const flick = Math.abs(velocity) > 0.45 && Math.abs(dx) > 20;
		if (total > 1 && (Math.abs(dx) > width * 0.2 || flick)) {
			go(dx < 0 ? 1 : -1);
		} else {
			settle(0);
		}
	}
</script>

<svelte:window {onkeydown} />

<div
	class="lightbox"
	role="dialog"
	aria-modal="true"
	aria-label="Photo viewer"
	tabindex="-1"
	transition:fade={{ duration: 200 }}
>
	<div class="top">
		<span class="count">{index + 1} / {total}</span>
		<button class="link" onclick={onclose}>Close</button>
	</div>

	<div
		class="stage"
		class:swipeable={total > 1 && !editing}
		role="group"
		aria-roledescription="carousel"
		aria-label="Photos — swipe or use the arrow keys"
		{onpointerdown}
		{onpointermove}
		{onpointerup}
		onpointercancel={onpointerup}
	>
		<button class="nav prev" onclick={() => go(-1)} aria-label="Previous photo">←</button>
		<div class="frame" bind:clientWidth={width}>
			{#each panes as pane (pane.key)}
				<div
					class="pane"
					class:animating
					style:transform="translate3d(calc({pane.offset} * (100% + {GAP}px) + {dx}px), 0, 0)"
					aria-hidden={pane.offset !== 0}
				>
					<img
						src={imageUrl(pane.photo, 'large')}
						alt={pane.offset === 0 ? pane.photo.tags.map((t) => t.name).join(', ') : ''}
						width={pane.photo.width}
						height={pane.photo.height}
						style:background-color={pane.photo.color}
						draggable="false"
					/>
				</div>
			{/each}
		</div>
		<button class="nav next" onclick={() => go(1)} aria-label="Next photo">→</button>
	</div>

	<div class="meta" class:editing>
		{#if editing}
			<TagEditor bind:tags={draft} {suggestions} />
			<div class="actions">
				<button
					class="button primary"
					disabled={busy}
					onclick={() =>
						run(async () => {
							await onsave(draft, draftPrivate);
							editing = false;
						})}
				>
					Save
				</button>
				<button class="button" disabled={busy} onclick={() => (editing = false)}>Cancel</button>
				<button class="button" disabled={busy} onclick={openCropper}>Crop</button>
				<Toggle bind:checked={draftPrivate} disabled={busy}>Private</Toggle>
				{#if busyLabel}<span class="muted busy">{busyLabel}</span>{/if}
				<span class="spacer"></span>
				<button
					class="button danger"
					disabled={busy}
					onclick={() => {
						if (confirm('Delete this photo? This can’t be undone.')) run(ondelete);
					}}
				>
					Delete
				</button>
			</div>
		{:else}
			<dl>
				{#each grouped as group (group.id)}
					<div>
						<dt class="label">{group.label}</dt>
						<dd>
							{#each group.tags as tag (tag.slug)}
								<button class="tag" onclick={() => ontag(tagKey(tag))}>{tag.name}</button>
							{/each}
						</dd>
					</div>
				{/each}
			</dl>
			{#if photo.sourceUrl}
				<a class="source" href={photo.sourceUrl} target="_blank" rel="noopener noreferrer">
					via {sourceHost(photo.sourceUrl)} ↗
				</a>
			{/if}
			{#if authed}
				<div class="owner">
					<button class="link" onclick={startEdit}>Edit</button>
					{#if photo.private}<span class="label">Private</span>{/if}
				</div>
			{/if}
		{/if}
		{#if errorMessage}<p class="error">{errorMessage}</p>{/if}
	</div>
</div>

{#if cropSource}
	<Cropper
		file={cropSource.blob}
		src={cropSource.url}
		crop={{ x: 0, y: 0, w: 1, h: 1 }}
		onapply={applyCrop}
		onclose={closeCropper}
	/>
{/if}

<style>
	.lightbox {
		position: fixed;
		inset: 0;
		z-index: 50;
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto;
		background: var(--bg);
		overscroll-behavior: contain;
	}
	.top {
		touch-action: none;
		display: flex;
		justify-content: space-between;
		align-items: center;
		height: 2.75rem;
		padding: 0 var(--pad);
	}
	.count {
		font-size: 0.75rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.stage {
		position: relative;
		min-height: 0;
		/* the viewer handles horizontal swipes itself, and nothing scrolls */
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}
	.stage.swipeable {
		cursor: grab;
	}
	.stage.swipeable:active {
		cursor: grabbing;
	}
	.frame {
		position: absolute;
		inset: 0 3.5rem;
		overflow: hidden;
	}
	.pane {
		position: absolute;
		inset: 0;
		will-change: transform;
	}
	.pane.animating {
		transition: transform 300ms var(--ease);
	}
	/* centred and scaled down to fit, whatever the aspect ratio */
	.pane img {
		position: absolute;
		inset: 0;
		margin: auto;
		max-width: 100%;
		max-height: 100%;
		width: auto;
		height: auto;
	}
	.nav {
		z-index: 1;
		position: absolute;
		top: 0;
		bottom: 0;
		width: 3.5rem;
		border: 0;
		background: none;
		font-size: 1.25rem;
		cursor: pointer;
		color: var(--muted);
		transition: color 150ms;
	}
	.nav:hover {
		color: var(--fg);
	}
	.prev {
		left: 0;
	}
	.next {
		right: 0;
	}
	.meta {
		padding: 1rem var(--pad) 1.25rem;
		max-height: 45vh;
		overflow-y: auto;
		/* long tag lists scroll here without moving the page behind */
		overscroll-behavior: contain;
	}
	.meta.editing {
		overflow: visible;
		max-height: none;
	}
	dl {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 2rem;
		margin: 0;
	}
	dd {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.75rem;
		margin: 0.25rem 0 0;
	}
	.tag {
		border: 0;
		padding: 0;
		background: none;
		cursor: pointer;
		border-bottom: 1px solid transparent;
		transition: border-color 150ms;
	}
	.tag:hover {
		border-bottom-color: var(--fg);
	}
	.source {
		display: inline-block;
		margin-top: 0.75rem;
		font-size: 0.8125rem;
		color: var(--muted);
		text-decoration: none;
		transition: color 150ms;
	}
	.source:hover {
		color: var(--fg);
	}
	.owner {
		display: flex;
		align-items: center;
		gap: 1rem;
		margin-top: 1rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
		margin-top: 1rem;
	}
	.spacer {
		flex: 1;
	}
	.busy {
		font-size: 0.8125rem;
	}
	.error {
		color: var(--danger);
		font-size: 0.8125rem;
	}
	@media (max-width: 640px) {
		.frame {
			inset: 0;
		}
		.nav {
			display: none;
		}
	}
</style>
