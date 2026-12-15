<script lang="ts">
	import { slide } from 'svelte/transition';
	import { COLORS, hasColor, type ColorId } from '#lib/color.ts';
	import { CATEGORIES, tagKey, type Photo, type Sort, type Tag } from '#lib/tags.ts';

	let {
		photos,
		visible,
		tagMatches,
		active,
		color,
		sort,
		ontoggle,
		oncolor,
		onclear,
		onsort,
		authed = false,
		selecting = false,
		onselect
	}: {
		photos: Photo[];
		visible: Photo[];
		/** photos matching the tag filters, ignoring the colour filter */
		tagMatches: Photo[];
		active: Set<string>;
		color: ColorId | null;
		sort: Sort;
		ontoggle: (key: string) => void;
		oncolor: (color: ColorId | null) => void;
		onclear: () => void;
		onsort: (sort: Sort) => void;
		authed?: boolean;
		selecting?: boolean;
		/** starts or stops selecting photos for bulk editing */
		onselect?: () => void;
	} = $props();

	let open = $state(false);

	interface Entry {
		key: string;
		name: string;
		count: number;
		on: boolean;
		toggle: () => void;
	}
	interface Column {
		id: string;
		label: string;
		entries: Entry[];
	}

	// Every tag in the library, with how many of the currently visible photos carry it.
	let tagColumns: Column[] = $derived.by(() => {
		const all = new Map<string, Tag>();
		for (const p of photos) for (const t of p.tags) all.set(tagKey(t), all.get(tagKey(t)) ?? t);
		const counts = new Map<string, number>();
		for (const p of visible)
			for (const t of p.tags) counts.set(tagKey(t), (counts.get(tagKey(t)) ?? 0) + 1);

		return CATEGORIES.map((c) => ({
			id: c.id,
			label: c.label,
			entries: [...all.values()]
				.filter((t) => t.category === c.id)
				.sort((a, b) => a.name.localeCompare(b.name))
				.map((t) => {
					const key = tagKey(t);
					return {
						key,
						name: t.name,
						count: counts.get(key) ?? 0,
						on: active.has(key),
						toggle: () => ontoggle(key)
					};
				})
		})).filter((c) => c.entries.length > 0);
	});

	// Colours found in any photo. Counts are within the tag filter (only one
	// colour can be picked at a time, so the colour filter itself is ignored).
	let colorColumn: Column = $derived({
		id: 'color',
		label: 'Color',
		entries: COLORS.filter((c) => photos.some((p) => hasColor(p.palette, c.id))).map((c) => ({
			key: `color:${c.id}`,
			name: c.label,
			count: tagMatches.filter((p) => hasColor(p.palette, c.id)).length,
			on: color === c.id,
			toggle: () => oncolor(color === c.id ? null : c.id)
		}))
	});

	// Colour sits right after Subject.
	let columns = $derived(
		[...tagColumns.slice(0, 1), colorColumn, ...tagColumns.slice(1)].filter(
			(c) => c.entries.length > 0
		)
	);

	let activeColor = $derived(COLORS.find((c) => c.id === color));
	let filterCount = $derived(active.size + (color ? 1 : 0));

	let activeTags = $derived(tagColumns.flatMap((c) => c.entries).filter((e) => e.on));

	const SORTS: { id: Sort; label: string }[] = [
		{ id: 'newest', label: 'Newest' },
		{ id: 'oldest', label: 'Oldest' },
		{ id: 'shuffle', label: 'Shuffle' },
		{ id: 'color', label: 'Color' }
	];
</script>

<div class="bar">
	<div class="left">
		<button class="link" class:on={open} onclick={() => (open = !open)} aria-expanded={open}>
			Filter{filterCount ? ` (${filterCount})` : ''}
		</button>
		{#if activeColor}
			<button
				class="pill"
				onclick={() => oncolor(null)}
				transition:slide={{ axis: 'x', duration: 200 }}
				aria-label="Remove colour filter: {activeColor.label}"
			>
				{activeColor.label} <span aria-hidden="true">×</span>
			</button>
		{/if}
		{#each activeTags as tag (tag.key)}
			<button class="pill" onclick={tag.toggle} transition:slide={{ axis: 'x', duration: 200 }}>
				{tag.name} <span aria-hidden="true">×</span>
			</button>
		{/each}
		{#if filterCount}
			<button class="link muted" onclick={onclear}>Clear</button>
		{/if}
	</div>
	<div class="right">
		{#if authed}
			<button class="link select" class:on={selecting} onclick={onselect}>
				{selecting ? 'Done' : 'Select'}
			</button>
		{/if}
		{#each SORTS as s (s.id)}
			<button class="link" class:on={sort === s.id} onclick={() => onsort(s.id)}>{s.label}</button>
		{/each}
		<span class="count">{visible.length}</span>
	</div>
</div>

{#if open}
	<div class="panel" transition:slide={{ duration: 250 }}>
		{#if columns.length === 0}
			<p class="muted">No tags yet. Add some when you upload.</p>
		{/if}
		<div class="groups">
			{#each columns as column (column.id)}
				<section>
					<h2 class="label">{column.label}</h2>
					<ul>
						{#each column.entries as entry (entry.key)}
							<li>
								<button
									class="tag"
									class:on={entry.on}
									disabled={!entry.on && entry.count === 0}
									onclick={entry.toggle}
									aria-pressed={entry.on}
								>
									{entry.name}<span class="n">{entry.count}</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/each}
		</div>
	</div>
{/if}

<style>
	.bar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		min-height: 2.75rem;
		padding: 0 var(--pad);
		border-bottom: 1px solid var(--line);
	}
	.left,
	.right {
		display: flex;
		align-items: center;
		gap: 1rem;
		flex-wrap: wrap;
	}
	.left {
		gap: 0.5rem 0.75rem;
		padding: 0.5rem 0;
	}
	.pill {
		border: 1px solid var(--fg);
		background: var(--fg);
		color: var(--bg);
		padding: 0.15rem 0.5rem;
		font-size: 0.75rem;
		cursor: pointer;
		white-space: nowrap;
	}
	.count {
		font-variant-numeric: tabular-nums;
		color: var(--muted);
		font-size: 0.75rem;
		min-width: 2ch;
		text-align: right;
	}
	.panel {
		border-bottom: 1px solid var(--line);
		overflow: hidden;
	}
	.groups {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		gap: 1.5rem;
		padding: 1.25rem var(--pad) 1.5rem;
		max-height: 50vh;
		overflow-y: auto;
	}
	.panel > .muted {
		padding: 1.25rem var(--pad) 0;
	}
	h2 {
		margin: 0 0 0.5rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.tag {
		display: flex;
		justify-content: space-between;
		gap: 0.75rem;
		width: 100%;
		padding: 0.2rem 0.375rem;
		margin-left: -0.375rem;
		border: 0;
		background: none;
		text-align: left;
		cursor: pointer;
		transition:
			background 150ms,
			color 150ms,
			opacity 150ms;
	}
	.tag:hover:not(:disabled) {
		background: var(--hover);
	}
	.tag.on,
	.tag.on:hover:not(:disabled) {
		background: var(--fg);
		color: var(--bg);
	}
	.tag:disabled {
		opacity: 0.3;
		cursor: default;
	}
	.n {
		font-variant-numeric: tabular-nums;
		opacity: 0.55;
		font-size: 0.75rem;
	}
	.select {
		margin-right: 0.75rem;
	}
</style>
