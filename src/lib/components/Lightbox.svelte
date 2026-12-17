<script lang="ts">
	import { fade } from 'svelte/transition';
	import { CATEGORIES, imageUrl, tagKey, type Photo, type Tag, type TagInput } from '#lib/tags.ts';
	import { prepareImage, type Crop, type PreparedImage } from '#lib/image.ts';
	import Cropper from './Cropper.svelte';
	import TagEditor from './TagEditor.svelte';
	import Toggle from './Toggle.svelte';

	let {
		photo,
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
		index: number;
		total: number;
		authed: boolean;
		suggestions: Tag[];
		onclose: () => void;
		onstep: (delta: number) => void;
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
		else if (e.key === 'ArrowRight') onstep(1);
		else if (e.key === 'ArrowLeft') onstep(-1);
	}

	// Swipe left/right on touch screens.
	let touchX: number | null = null;
	function ontouchstart(e: TouchEvent) {
		touchX = e.touches[0].clientX;
	}
	function ontouchend(e: TouchEvent) {
		if (touchX === null || editing) return;
		const dx = e.changedTouches[0].clientX - touchX;
		touchX = null;
		if (Math.abs(dx) > 50) onstep(dx < 0 ? 1 : -1);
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
	{ontouchstart}
	{ontouchend}
>
	<div class="top">
		<span class="count">{index + 1} / {total}</span>
		<button class="link" onclick={onclose}>Close</button>
	</div>

	<div class="stage">
		<button class="nav prev" onclick={() => onstep(-1)} aria-label="Previous photo">←</button>
		<div class="frame">
			{#key photo.id}
				<img
					src={imageUrl(photo, 'large')}
					alt={photo.tags.map((t) => t.name).join(', ')}
					width={photo.width}
					height={photo.height}
					style:background-color={photo.color}
					in:fade={{ duration: 250 }}
				/>
			{/key}
		</div>
		<button class="nav next" onclick={() => onstep(1)} aria-label="Next photo">→</button>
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
	}
	.top {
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
	}
	.frame {
		position: absolute;
		inset: 0 3.5rem;
	}
	/* centred and scaled down to fit, whatever the aspect ratio */
	.frame img {
		position: absolute;
		inset: 0;
		margin: auto;
		max-width: 100%;
		max-height: 100%;
		width: auto;
		height: auto;
	}
	.nav {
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
