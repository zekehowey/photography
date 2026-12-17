<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { fly } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import BulkEditor, { type BulkChanges } from '#lib/components/BulkEditor.svelte';
	import FilterBar from '#lib/components/FilterBar.svelte';
	import Lightbox from '#lib/components/Lightbox.svelte';
	import Masonry from '#lib/components/Masonry.svelte';
	import type { PreparedImage } from '#lib/image.ts';
	import { analyzePalette, colorSortKey, hasColor, isColor, type ColorId } from '#lib/color.ts';
	import {
		errorMessage,
		imageUrl,
		tagKey,
		type Photo,
		type Sort,
		type Tag,
		type TagInput
	} from '#lib/tags.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// A local copy, so edits and deletes show up without reloading the page.
	let photos = $derived(data.photos);

	// Filters live in the URL (?tags=film:portra-400,subject:sunset) so views can be bookmarked.
	const active = new SvelteSet(
		(page.url.searchParams.get('tags') ?? '').split(',').filter(Boolean)
	);
	const colorParam = page.url.searchParams.get('color');
	let color: ColorId | null = $state(isColor(colorParam) ? colorParam : null);
	let sort: Sort = $state('color');
	let seed = $state(Math.random());

	// Photos matching the tag filters (the colour swatches count against these).
	let tagMatches = $derived(
		photos.filter((p) => {
			if (active.size === 0) return true;
			const keys = new Set(p.tags.map(tagKey));
			for (const key of active) if (!keys.has(key)) return false;
			return true;
		})
	);

	let visible = $derived.by(() => {
		const matches = color ? tagMatches.filter((p) => hasColor(p.palette, color!)) : tagMatches;
		if (sort === 'oldest') return matches.toReversed();
		if (sort === 'shuffle') return shuffled(matches, seed);
		if (sort === 'color') {
			return matches.toSorted((a, b) => colorSortKey(a.palette) - colorSortKey(b.palette));
		}
		return matches;
	});

	function shuffled(list: Photo[], s: number): Photo[] {
		// Stable per seed, so filtering while shuffled doesn't reshuffle everything.
		const rank = (id: string) => {
			let h = Math.floor(s * 2 ** 31);
			for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 2654435761);
			return h >>> 0;
		};
		return list.toSorted((a, b) => rank(a.id) - rank(b.id));
	}

	function syncUrl() {
		const url = new URL(page.url.href);
		if (active.size) url.searchParams.set('tags', [...active].join(','));
		else url.searchParams.delete('tags');
		if (color) url.searchParams.set('color', color);
		else url.searchParams.delete('color');
		goto(url, { state: page.state, shallow: true, replace: true });
	}

	function toggle(key: string) {
		if (active.has(key)) active.delete(key);
		else active.add(key);
		syncUrl();
	}

	function clear() {
		active.clear();
		color = null;
		syncUrl();
	}

	function pickColor(next: ColorId | null) {
		color = next;
		syncUrl();
	}

	// Photos uploaded before colour analysis existed get analysed here, once,
	// from their grid thumbnail (only when signed in, since it saves the result).
	const attempted = new Set<string>();
	$effect(() => {
		if (!data.authed) return;
		const missing = photos.filter((p) => !p.palette && !attempted.has(p.id));
		if (!missing.length) return;
		for (const p of missing) attempted.add(p.id);
		backfillPalettes(missing);
	});

	async function backfillPalettes(list: Photo[]) {
		for (const photo of list) {
			try {
				const img = new Image();
				img.src = imageUrl(photo, 'thumb');
				await img.decode();
				const palette = analyzePalette(img);
				const res = await fetch(`/api/photos/${photo.id}/palette`, {
					method: 'PUT',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(palette)
				});
				if (res.ok) photos = photos.map((p) => (p.id === photo.id ? { ...p, palette } : p));
			} catch {
				// try again on the next visit
			}
		}
	}

	function setSort(next: Sort) {
		if (next === 'shuffle') seed = Math.random(); // every click is a fresh shuffle
		sort = next;
	}

	// ---- viewer ----
	let openIndex = $derived(
		page.state.photo ? visible.findIndex((p) => p.id === page.state.photo) : -1
	);
	let openPhoto = $derived(openIndex >= 0 ? visible[openIndex] : null);

	let suggestions = $derived.by(() => {
		const map = new Map<string, Tag>();
		for (const p of photos) for (const t of p.tags) map.set(tagKey(t), t);
		return [...map.values()];
	});

	// ---- selecting photos for bulk editing (signed in only) ----
	let selecting = $state(false);
	const selected = new SvelteSet<string>();
	let bulkEditing = $state(false);
	let selectedPhotos = $derived(photos.filter((p) => selected.has(p.id)));
	let allVisibleSelected = $derived(visible.length > 0 && visible.every((p) => selected.has(p.id)));

	function toggleSelecting() {
		selecting = !selecting;
		selected.clear();
	}

	function selectAllVisible() {
		if (allVisibleSelected) for (const p of visible) selected.delete(p.id);
		else for (const p of visible) selected.add(p.id);
	}

	async function applyBulk(changes: BulkChanges) {
		const res = await fetch('/api/photos/bulk', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ ids: [...selected], ...changes })
		});
		if (!res.ok) throw new Error(await errorMessage(res));
		const { tags } = (await res.json()) as { tags: Record<string, Tag[]> };
		photos = photos.map((p) =>
			p.id in tags
				? {
						...p,
						tags: tags[p.id],
						private: changes.private ?? p.private
					}
				: p
		);
		bulkEditing = false;
		selecting = false;
		selected.clear();
	}

	function open(photo: Photo) {
		if (selecting) {
			if (selected.has(photo.id)) selected.delete(photo.id);
			else selected.add(photo.id);
			return;
		}
		goto(page.url.href, { state: { photo: photo.id }, shallow: true });
	}

	function close() {
		history.back();
	}

	function step(delta: number) {
		if (!visible.length) return;
		const next = visible[(openIndex + delta + visible.length) % visible.length];
		return goto(page.url.href, { state: { photo: next.id }, shallow: true, replace: true });
	}

	function filterFromViewer(key: string) {
		active.clear();
		color = null;
		active.add(key);
		history.back();
		// wait for the popstate before writing the filter into the URL
		setTimeout(syncUrl, 0);
	}

	async function saveEdits(photo: Photo, tags: TagInput[], isPrivate: boolean) {
		const res = await fetch(`/api/photos/${photo.id}`, {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ tags, private: isPrivate })
		});
		if (!res.ok) throw new Error(await errorMessage(res));
		const saved = (await res.json()) as { tags: Tag[] };
		photos = photos.map((p) =>
			p.id === photo.id ? { ...p, tags: saved.tags, private: isPrivate } : p
		);
	}

	/** Uploads re-cropped images for a photo; the grid and viewer pick them up via the new version. */
	async function replaceImages(photo: Photo, image: PreparedImage) {
		const ext = image.large.type === 'image/webp' ? 'webp' : 'jpg';
		const body = new FormData();
		body.set('large', image.large, `large.${ext}`);
		body.set('thumb', image.thumb, `thumb.${ext}`);
		body.set('width', String(image.width));
		body.set('height', String(image.height));
		body.set('color', image.color);
		body.set('palette', JSON.stringify(image.palette));
		const res = await fetch(`/api/photos/${photo.id}/image`, { method: 'PUT', body });
		if (!res.ok) throw new Error(await errorMessage(res));
		const updated = (await res.json()) as Pick<
			Photo,
			'width' | 'height' | 'color' | 'ext' | 'palette' | 'version'
		>;
		photos = photos.map((p) => (p.id === photo.id ? { ...p, ...updated } : p));
	}

	async function remove(photo: Photo) {
		const res = await fetch(`/api/photos/${photo.id}`, { method: 'DELETE' });
		if (!res.ok) throw new Error(await errorMessage(res));
		history.back();
		photos = photos.filter((p) => p.id !== photo.id);
	}
</script>

<FilterBar
	{photos}
	{visible}
	{tagMatches}
	{active}
	{color}
	{sort}
	ontoggle={toggle}
	oncolor={pickColor}
	onclear={clear}
	onsort={setSort}
	authed={data.authed}
	{selecting}
	onselect={toggleSelecting}
/>

<section class="grid">
	{#if photos.length === 0}
		<div class="empty">
			<p class="muted">Nothing here yet.</p>
			{#if data.authed}<a class="button primary" href="/upload">Upload photos</a>{/if}
		</div>
	{:else}
		<Masonry photos={visible} onopen={open} {selecting} {selected} />
	{/if}
</section>

{#if selecting}
	<div class="selection" transition:fly={{ y: 40, duration: 200 }}>
		<span class="selected-count">{selected.size} selected</span>
		<button class="link" onclick={selectAllVisible}>
			{allVisibleSelected ? 'Deselect all' : `Select all ${visible.length}`}
		</button>
		{#if selected.size}<button class="link" onclick={() => selected.clear()}>Clear</button>{/if}
		<span class="spacer"></span>
		<button class="link" onclick={toggleSelecting}>Cancel</button>
		<button
			class="button primary"
			disabled={selected.size === 0}
			onclick={() => (bulkEditing = true)}
		>
			Edit {selected.size || ''}
		</button>
	</div>
{/if}

{#if bulkEditing}
	<BulkEditor
		photos={selectedPhotos}
		{suggestions}
		onsave={applyBulk}
		onclose={() => (bulkEditing = false)}
	/>
{/if}

{#if openPhoto}
	{@const photo = openPhoto}
	<Lightbox
		{photo}
		prev={visible[(openIndex - 1 + visible.length) % visible.length]}
		next={visible[(openIndex + 1) % visible.length]}
		index={openIndex}
		total={visible.length}
		authed={data.authed}
		{suggestions}
		onclose={close}
		onstep={step}
		ontag={filterFromViewer}
		onsave={(tags, isPrivate) => saveEdits(photo, tags, isPrivate)}
		onreplace={(image) => replaceImages(photo, image)}
		ondelete={() => remove(photo)}
	/>
{/if}

<style>
	.grid {
		padding: var(--pad);
	}
	.empty {
		display: grid;
		justify-items: center;
		gap: 1rem;
		padding: 20vh 0;
	}
	.empty .button {
		text-decoration: none;
	}
	.selection {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		gap: 1.25rem;
		padding: 0.75rem var(--pad);
		background: var(--bg);
		border-top: 1px solid var(--line);
	}
	.selected-count {
		font-size: 0.875rem;
		font-variant-numeric: tabular-nums;
	}
	.spacer {
		flex: 1;
	}
	/* room for the selection bar */
	.grid:has(+ .selection) {
		padding-bottom: 5rem;
	}
</style>
