<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import FilterBar from '#lib/components/FilterBar.svelte';
	import Lightbox from '#lib/components/Lightbox.svelte';
	import Masonry from '#lib/components/Masonry.svelte';
	import {
		errorMessage,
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
	let sort: Sort = $state('newest');
	let seed = $state(Math.random());

	let visible = $derived.by(() => {
		const matches = photos.filter((p) => {
			if (active.size === 0) return true;
			const keys = new Set(p.tags.map(tagKey));
			for (const key of active) if (!keys.has(key)) return false;
			return true;
		});
		if (sort === 'oldest') return matches.toReversed();
		if (sort === 'shuffle') return shuffled(matches, seed);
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
		goto(url, { state: page.state, shallow: true, replace: true });
	}

	function toggle(key: string) {
		if (active.has(key)) active.delete(key);
		else active.add(key);
		syncUrl();
	}

	function clear() {
		active.clear();
		syncUrl();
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

	function open(photo: Photo) {
		goto(page.url.href, { state: { photo: photo.id }, shallow: true });
	}

	function close() {
		history.back();
	}

	function step(delta: number) {
		if (!visible.length) return;
		const next = visible[(openIndex + delta + visible.length) % visible.length];
		goto(page.url.href, { state: { photo: next.id }, shallow: true, replace: true });
	}

	function filterFromViewer(key: string) {
		active.clear();
		active.add(key);
		history.back();
		// wait for the popstate before writing the filter into the URL
		setTimeout(syncUrl, 0);
	}

	async function saveTags(photo: Photo, tags: TagInput[]) {
		const res = await fetch(`/api/photos/${photo.id}`, {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ tags })
		});
		if (!res.ok) throw new Error(await errorMessage(res));
		const saved = (await res.json()) as { tags: Tag[] };
		photos = photos.map((p) => (p.id === photo.id ? { ...p, tags: saved.tags } : p));
	}

	async function remove(photo: Photo) {
		const res = await fetch(`/api/photos/${photo.id}`, { method: 'DELETE' });
		if (!res.ok) throw new Error(await errorMessage(res));
		history.back();
		photos = photos.filter((p) => p.id !== photo.id);
	}
</script>

<FilterBar {photos} {visible} {active} {sort} ontoggle={toggle} onclear={clear} onsort={setSort} />

<section class="grid">
	{#if photos.length === 0}
		<div class="empty">
			<p class="muted">Nothing here yet.</p>
			{#if data.authed}<a class="button primary" href="/upload">Upload photos</a>{/if}
		</div>
	{:else}
		<Masonry photos={visible} onopen={open} />
	{/if}
</section>

{#if openPhoto}
	{@const photo = openPhoto}
	<Lightbox
		{photo}
		index={openIndex}
		total={visible.length}
		authed={data.authed}
		{suggestions}
		onclose={close}
		onstep={step}
		ontag={filterFromViewer}
		onsave={(tags) => saveTags(photo, tags)}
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
</style>
