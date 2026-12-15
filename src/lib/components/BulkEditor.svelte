<script module lang="ts">
	import type { Tag, TagInput } from '#lib/tags.ts';

	export interface BulkChanges {
		add: TagInput[];
		remove: Pick<Tag, 'category' | 'slug'>[];
		private?: boolean;
	}
</script>

<script lang="ts">
	import { fade } from 'svelte/transition';
	import { CATEGORIES, tagKey, type Photo } from '#lib/tags.ts';
	import TagEditor from './TagEditor.svelte';

	let {
		photos,
		suggestions,
		onsave,
		onclose
	}: {
		photos: Photo[];
		suggestions: Tag[];
		onsave: (changes: BulkChanges) => Promise<void>;
		onclose: () => void;
	} = $props();

	let add: TagInput[] = $state([]);
	let removing = $state(new Set<string>());
	let visibility: 'unchanged' | 'public' | 'private' = $state('unchanged');
	let busy = $state(false);
	let errorMessage = $state('');

	// Tags already on the selection, with how many of the photos have each.
	let current = $derived.by(() => {
		const counts = new Map<string, { tag: Tag; count: number }>();
		for (const p of photos)
			for (const t of p.tags) {
				const entry = counts.get(tagKey(t)) ?? { tag: t, count: 0 };
				entry.count++;
				counts.set(tagKey(t), entry);
			}
		return CATEGORIES.map((c) => ({
			...c,
			tags: [...counts.values()]
				.filter((e) => e.tag.category === c.id)
				.sort((a, b) => b.count - a.count || a.tag.name.localeCompare(b.tag.name))
		})).filter((g) => g.tags.length);
	});

	let privateCount = $derived(photos.filter((p) => p.private).length);

	function toggleRemove(key: string) {
		const next = new Set(removing);
		if (next.has(key)) next.delete(key);
		else next.add(key);
		removing = next;
	}

	let changed = $derived(add.length > 0 || removing.size > 0 || visibility !== 'unchanged');

	async function save() {
		busy = true;
		errorMessage = '';
		try {
			await onsave({
				add,
				remove: [...removing].map((key) => {
					const [category, slug] = key.split(':');
					return { category: category as Tag['category'], slug };
				}),
				private: visibility === 'unchanged' ? undefined : visibility === 'private'
			});
		} catch (e) {
			errorMessage = e instanceof Error ? e.message : 'Something went wrong';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && !busy) onclose();
	}}
/>

<div class="backdrop" transition:fade={{ duration: 150 }}>
	<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
		<header>
			<h2 id="bulk-title">Edit {photos.length} {photos.length === 1 ? 'photo' : 'photos'}</h2>
			<button class="link" onclick={onclose} disabled={busy}>Close</button>
		</header>

		<section>
			<h3 class="label">On these photos</h3>
			{#if current.length === 0}
				<p class="muted small">No tags yet.</p>
			{:else}
				<p class="muted small">Click a tag to remove it from all selected photos.</p>
				<dl>
					{#each current as group (group.id)}
						<div>
							<dt class="label">{group.label}</dt>
							<dd>
								{#each group.tags as { tag, count } (tag.slug)}
									{@const key = tagKey(tag)}
									<button
										class="existing"
										class:removing={removing.has(key)}
										onclick={() => toggleRemove(key)}
										aria-pressed={removing.has(key)}
										title={removing.has(key)
											? 'Will be removed — click to keep'
											: 'Remove from all'}
									>
										{tag.name}<span class="n">{count} of {photos.length}</span>
									</button>
								{/each}
							</dd>
						</div>
					{/each}
				</dl>
			{/if}
		</section>

		<section>
			<h3 class="label">Add to all</h3>
			<TagEditor bind:tags={add} {suggestions} />
		</section>

		<section>
			<h3 class="label">Visibility</h3>
			<div class="segmented" role="radiogroup" aria-label="Visibility">
				{#each [{ id: 'unchanged', label: 'Leave as is' }, { id: 'public', label: 'Public' }, { id: 'private', label: 'Private' }] as const as option (option.id)}
					<button
						role="radio"
						aria-checked={visibility === option.id}
						class:on={visibility === option.id}
						onclick={() => (visibility = option.id)}
					>
						{option.label}
					</button>
				{/each}
			</div>
			<p class="muted small">
				{privateCount === 0
					? 'All are public now.'
					: privateCount === photos.length
						? 'All are private now.'
						: `${privateCount} of ${photos.length} are private now.`}
			</p>
		</section>

		<footer>
			{#if errorMessage}<p class="error">{errorMessage}</p>{/if}
			<span class="spacer"></span>
			<button class="link" onclick={onclose} disabled={busy}>Cancel</button>
			<button class="button primary" onclick={save} disabled={busy || !changed}>
				{busy ? 'Saving…' : `Apply to ${photos.length}`}
			</button>
		</footer>
	</div>
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 70;
		display: grid;
		place-items: center;
		padding: 1rem;
		background: rgb(0 0 0 / 0.45);
	}
	.sheet {
		display: grid;
		gap: 1.5rem;
		width: min(44rem, 100%);
		max-height: calc(100vh - 2rem);
		overflow-y: auto;
		padding: 1.25rem var(--pad) 1.25rem;
		background: var(--bg);
		border: 1px solid var(--line);
	}
	header,
	footer {
		display: flex;
		align-items: center;
		gap: 1rem;
	}
	header {
		justify-content: space-between;
	}
	h2 {
		margin: 0;
		font-size: 1rem;
		font-weight: 500;
	}
	h3 {
		margin: 0 0 0.5rem;
	}
	.small {
		font-size: 0.75rem;
		margin-bottom: 0.75rem;
	}
	dl {
		display: grid;
		gap: 0.75rem;
		margin: 0;
	}
	dd {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		margin: 0.375rem 0 0;
	}
	.existing {
		display: inline-flex;
		align-items: baseline;
		gap: 0.4rem;
		padding: 0.2rem 0.5rem;
		border: 1px solid var(--line);
		background: transparent;
		font-size: 0.8125rem;
		cursor: pointer;
		transition:
			border-color 150ms,
			color 150ms,
			opacity 150ms;
	}
	.existing:hover {
		border-color: var(--fg);
	}
	.existing.removing {
		text-decoration: line-through;
		color: var(--danger);
		border-color: var(--danger);
		opacity: 0.8;
	}
	.n {
		font-size: 0.6875rem;
		color: var(--muted);
		text-decoration: none;
	}
	.segmented {
		display: inline-flex;
		border: 1px solid var(--fg);
		margin-bottom: 0.5rem;
	}
	.segmented button {
		border: 0;
		padding: 0.4rem 0.875rem;
		background: transparent;
		font-size: 0.8125rem;
		cursor: pointer;
		transition:
			background 150ms,
			color 150ms;
	}
	.segmented button + button {
		border-left: 1px solid var(--fg);
	}
	.segmented button.on {
		background: var(--fg);
		color: var(--bg);
	}
	.spacer {
		flex: 1;
	}
	.error {
		color: var(--danger);
		font-size: 0.8125rem;
	}
</style>
