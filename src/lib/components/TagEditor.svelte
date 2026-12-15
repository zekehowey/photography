<script lang="ts">
	import { CATEGORIES, slugify, type Category, type Tag, type TagInput } from '#lib/tags.ts';

	let { tags = $bindable([]), suggestions = [] }: { tags: TagInput[]; suggestions?: Tag[] } =
		$props();

	let drafts: Record<string, string> = $state({});
	const uid = $props.id();

	function add(category: Category) {
		const parts = (drafts[category] ?? '').split(',');
		drafts[category] = '';
		for (const part of parts) {
			const name = part.trim().replace(/\s+/g, ' ');
			const slug = slugify(name);
			if (!slug) continue;
			if (tags.some((t) => t.category === category && slugify(t.name) === slug)) continue;
			// Reuse the existing spelling if this tag is already in the library.
			const known = suggestions.find((s) => s.category === category && s.slug === slug);
			tags = [...tags, { category, name: known?.name ?? name }];
		}
	}

	function remove(tag: TagInput) {
		tags = tags.filter((t) => t !== tag);
	}

	function onkeydown(e: KeyboardEvent, category: Category) {
		if (e.key === 'Enter' || e.key === ',') {
			e.preventDefault();
			add(category);
		} else if (e.key === 'Backspace' && !drafts[category]) {
			const last = tags.findLast((t) => t.category === category);
			if (last) remove(last);
		}
	}
</script>

<div class="editor">
	{#each CATEGORIES as category (category.id)}
		{@const own = tags.filter((t) => t.category === category.id)}
		<div class="row">
			<label class="label" for="{uid}-{category.id}">{category.label}</label>
			<div class="field">
				{#each own as tag (tag.name)}
					<span class="chip">
						{tag.name}
						<button type="button" onclick={() => remove(tag)} aria-label="Remove {tag.name}">
							×
						</button>
					</span>
				{/each}
				<input
					id="{uid}-{category.id}"
					list="{uid}-{category.id}-list"
					placeholder={own.length ? '' : category.placeholder}
					bind:value={drafts[category.id]}
					onkeydown={(e) => onkeydown(e, category.id)}
					onblur={() => add(category.id)}
					onchange={(e) => {
						// picking from the datalist fires `change` without Enter
						if (
							suggestions.some(
								(s) => s.category === category.id && s.name === e.currentTarget.value
							)
						)
							add(category.id);
					}}
					autocomplete="off"
				/>
				<datalist id="{uid}-{category.id}-list">
					{#each suggestions.filter((s) => s.category === category.id) as s (s.slug)}
						<option value={s.name}></option>
					{/each}
				</datalist>
			</div>
		</div>
	{/each}
</div>

<style>
	.editor {
		display: grid;
		gap: 0;
		border-top: 1px solid var(--line);
	}
	.row {
		display: grid;
		grid-template-columns: 7.5rem 1fr;
		align-items: center;
		min-height: 2.75rem;
		border-bottom: 1px solid var(--line);
	}
	.field {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem;
		padding: 0.375rem 0;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.2rem 0.25rem 0.2rem 0.5rem;
		background: var(--fg);
		color: var(--bg);
		font-size: 0.8125rem;
	}
	.chip button {
		border: 0;
		background: none;
		color: inherit;
		cursor: pointer;
		padding: 0 0.25rem;
		font-size: 1rem;
		line-height: 1;
	}
	input {
		flex: 1;
		min-width: 8rem;
		border: 0;
		padding: 0.35rem 0;
		background: transparent;
	}
	input:focus {
		outline: none;
	}
	input::placeholder {
		color: var(--muted);
		opacity: 0.6;
	}
	@media (max-width: 520px) {
		.row {
			grid-template-columns: 1fr;
			padding-top: 0.5rem;
		}
	}
</style>
