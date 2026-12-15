<script lang="ts">
	import { fade } from 'svelte/transition';
	import { imageUrl, type Photo } from '#lib/tags.ts';

	let {
		photos,
		onopen,
		selecting = false,
		selected
	}: {
		photos: Photo[];
		/** called on click: opens the photo, or toggles it while selecting */
		onopen: (photo: Photo) => void;
		selecting?: boolean;
		selected?: Set<string>;
	} = $props();

	const GAP = 6;
	let width = $state(0);
	// Transitions are switched on after the first layout so tiles don't fly in from 0,0.
	let animate = $state(false);

	let columns = $derived(width < 560 ? 2 : width < 1000 ? 3 : width < 1500 ? 4 : 5);

	// Shortest-column-first masonry. Every tile is absolutely positioned, so when
	// the filter or sort changes the tiles simply glide to their new spots.
	let layout = $derived.by(() => {
		const colWidth = (width - GAP * (columns - 1)) / columns;
		const heights: number[] = Array(columns).fill(0);
		const tiles = photos.map((photo) => {
			const col = heights.indexOf(Math.min(...heights));
			const h = colWidth * (photo.height / photo.width);
			const tile = { photo, x: col * (colWidth + GAP), y: heights[col], w: colWidth, h };
			heights[col] += h + GAP;
			return tile;
		});
		return { tiles, height: Math.max(0, Math.max(...heights) - GAP) };
	});

	$effect(() => {
		if (width > 0 && !animate) requestAnimationFrame(() => (animate = true));
	});

	const loaded = new Set<string>();
</script>

<div class="masonry" class:animate bind:clientWidth={width} style:height="{layout.height}px">
	{#if width > 0}
		{#each layout.tiles as { photo, x, y, w, h } (photo.id)}
			{@const isSelected = selected?.has(photo.id) ?? false}
			<button
				class="tile"
				class:selecting
				class:selected={isSelected}
				aria-pressed={selecting ? isSelected : undefined}
				style:transform="translate3d({x}px, {y}px, 0)"
				style:width="{w}px"
				style:height="{h}px"
				style:background-color={photo.color}
				onclick={() => onopen(photo)}
				in:fade={{ duration: 300, delay: animate ? 200 : 0 }}
				out:fade={{ duration: 200 }}
				aria-label="{selecting ? 'Select' : 'Open'} photo{photo.tags.length
					? `: ${photo.tags.map((t) => t.name).join(', ')}`
					: ''}"
			>
				<img
					src={imageUrl(photo, 'thumb')}
					alt=""
					loading="lazy"
					decoding="async"
					class:loaded={loaded.has(photo.id)}
					onload={(e) => {
						loaded.add(photo.id);
						e.currentTarget.classList.add('loaded');
					}}
				/>
				{#if selecting}
					<span class="check" aria-hidden="true">{isSelected ? '✓' : ''}</span>
				{/if}
			</button>
		{/each}
	{/if}
</div>

<style>
	.masonry {
		position: relative;
		width: 100%;
	}
	.animate {
		transition: height 500ms var(--ease);
	}
	.tile {
		position: absolute;
		top: 0;
		left: 0;
		padding: 0;
		border: 0;
		cursor: zoom-in;
		overflow: hidden;
		will-change: transform;
	}
	.animate .tile {
		transition:
			transform 600ms var(--ease),
			width 600ms var(--ease),
			height 600ms var(--ease);
	}
	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		opacity: 0;
		transition:
			opacity 400ms ease,
			filter 300ms ease;
	}
	img.loaded {
		opacity: 1;
	}
	.tile:hover img,
	.tile:focus-visible img {
		filter: brightness(0.88);
	}
	.tile:focus-visible {
		outline: 2px solid var(--fg);
		outline-offset: 2px;
	}
	.tile.selecting {
		cursor: pointer;
	}
	.tile.selected img {
		filter: brightness(0.7);
	}
	.tile.selected::after {
		content: '';
		position: absolute;
		inset: 0;
		box-shadow: inset 0 0 0 3px var(--fg);
	}
	.check {
		position: absolute;
		top: 0.5rem;
		left: 0.5rem;
		z-index: 1;
		display: grid;
		place-items: center;
		width: 1.375rem;
		height: 1.375rem;
		font-size: 0.8125rem;
		line-height: 1;
		color: var(--bg);
		background: rgb(0 0 0 / 0.25);
		border: 1.5px solid #fff;
		transition: background 150ms;
	}
	.selected .check {
		background: var(--fg);
		border-color: var(--fg);
	}
</style>
