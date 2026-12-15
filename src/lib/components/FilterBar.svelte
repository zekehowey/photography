<script lang="ts">
	import { slide } from 'svelte/transition';
	import { CATEGORIES, tagKey, type Photo, type Sort, type Tag } from '#lib/tags.ts';

	let {
		photos,
		visible,
		active,
		sort,
		ontoggle,
		onclear,
		onsort
	}: {
		photos: Photo[];
		visible: Photo[];
		active: Set<string>;
		sort: Sort;
		ontoggle: (key: string) => void;
		onclear: () => void;
		onsort: (sort: Sort) => void;
	} = $props();

	let open = $state(false);

	// Every tag in the library, with how many of the currently visible photos carry it.
	let groups = $derived.by(() => {
		const all = new Map<string, Tag>();
		for (const p of photos) for (const t of p.tags) all.set(tagKey(t), all.get(tagKey(t)) ?? t);
		const counts = new Map<string, number>();
		for (const p of visible)
			for (const t of p.tags) counts.set(tagKey(t), (counts.get(tagKey(t)) ?? 0) + 1);

		return CATEGORIES.map((c) => ({
			...c,
			tags: [...all.values()]
				.filter((t) => t.category === c.id)
				.map((t) => ({ ...t, key: tagKey(t), count: counts.get(tagKey(t)) ?? 0 }))
				.sort((a, b) => a.name.localeCompare(b.name))
		})).filter((g) => g.tags.length > 0);
	});

	let activeTags = $derived(groups.flatMap((g) => g.tags).filter((t) => active.has(t.key)));

	const SORTS: { id: Sort; label: string }[] = [
		{ id: 'newest', label: 'Newest' },
		{ id: 'oldest', label: 'Oldest' },
		{ id: 'shuffle', label: 'Shuffle' }
	];
</script>

<div class="bar">
	<div class="left">
		<button class="link" class:on={open} onclick={() => (open = !open)} aria-expanded={open}>
			Filter{active.size ? ` (${active.size})` : ''}
		</button>
		{#each activeTags as tag (tag.key)}
			<button
				class="pill"
				onclick={() => ontoggle(tag.key)}
				transition:slide={{ axis: 'x', duration: 200 }}
			>
				{tag.name} <span aria-hidden="true">×</span>
			</button>
		{/each}
		{#if active.size}
			<button class="link muted" onclick={onclear}>Clear</button>
		{/if}
	</div>
	<div class="right">
		{#each SORTS as s (s.id)}
			<button class="link" class:on={sort === s.id} onclick={() => onsort(s.id)}>{s.label}</button>
		{/each}
		<span class="count">{visible.length}</span>
	</div>
</div>

{#if open}
	<div class="panel" transition:slide={{ duration: 250 }}>
		{#if groups.length === 0}
			<p class="muted">No tags yet. Add some when you upload.</p>
		{/if}
		<div class="groups">
			{#each groups as group (group.id)}
				<section>
					<h2 class="label">{group.label}</h2>
					<ul>
						{#each group.tags as tag (tag.key)}
							{@const on = active.has(tag.key)}
							<li>
								<button
									class="tag"
									class:on
									disabled={!on && tag.count === 0}
									onclick={() => ontoggle(tag.key)}
									aria-pressed={on}
								>
									{tag.name}<span class="n">{tag.count}</span>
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
</style>
