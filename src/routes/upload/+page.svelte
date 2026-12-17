<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { flip } from 'svelte/animate';
	import { goto } from '$app/navigation';
	import Cropper from '#lib/components/Cropper.svelte';
	import TagEditor from '#lib/components/TagEditor.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import { cropPreview, FULL, isFull, prepareImage, type Crop } from '#lib/image.ts';
	import { errorMessage, type TagInput } from '#lib/tags.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	interface Item {
		id: string;
		file: File;
		/** the whole image, for the crop editor */
		source: string;
		/** what the list shows: the cropped image once a crop is applied */
		preview: string;
		crop: Crop;
		/** the web page it was collected from (browser extension) */
		sourceUrl?: string;
		status: 'waiting' | 'working' | 'done' | 'error';
		message?: string;
	}

	let items: Item[] = $state([]);
	let tags: TagInput[] = $state([]);
	let makePrivate = $state(false);
	let uploading = $state(false);
	let dragging = $state(false);
	let input: HTMLInputElement;
	let cropping: Item | null = $state(null);

	let pending = $derived(items.filter((i) => i.status !== 'done'));
	let doneCount = $derived(items.filter((i) => i.status === 'done').length);

	function addFiles(files: Iterable<File>, sourceUrl?: string) {
		for (const file of files) {
			if (!file.type.startsWith('image/')) continue;
			const url = URL.createObjectURL(file);
			items.push({
				id: crypto.randomUUID(),
				file,
				source: url,
				preview: url,
				crop: FULL,
				sourceUrl,
				status: 'waiting'
			});
		}
	}

	// ---- receiving images from the Lookbook browser extension ----
	// Its bridge script runs in this tab and talks to the page with postMessage.

	interface ExtensionFile {
		id: string;
		file: File;
		sourceUrl?: string;
	}

	function onExtensionMessage(e: MessageEvent) {
		if (e.source !== window || e.origin !== location.origin) return;
		const data = e.data as { type?: string; files?: ExtensionFile[] } | null;
		if (data?.type === 'lookbook-extension:hello') {
			postMessage({ type: 'lookbook-upload:ready' }, location.origin);
		} else if (data?.type === 'lookbook-extension:import' && Array.isArray(data.files)) {
			const ids: string[] = [];
			for (const { id, file, sourceUrl } of data.files) {
				if (!(file instanceof File)) continue;
				addFiles([file], typeof sourceUrl === 'string' ? sourceUrl : undefined);
				ids.push(id);
			}
			postMessage({ type: 'lookbook-upload:received', ids }, location.origin);
		}
	}

	onMount(() => postMessage({ type: 'lookbook-upload:ready' }, location.origin));

	function sourceHost(url: string) {
		try {
			return new URL(url).hostname.replace(/^www\./, '');
		} catch {
			return '';
		}
	}

	function removeItem(item: Item) {
		URL.revokeObjectURL(item.source);
		if (item.preview !== item.source) URL.revokeObjectURL(item.preview);
		items = items.filter((i) => i !== item);
	}

	async function applyCrop(item: Item, crop: Crop) {
		cropping = null;
		if (item.preview !== item.source) URL.revokeObjectURL(item.preview);
		item.crop = crop;
		item.preview = isFull(crop) ? item.source : await cropPreview(item.file, crop);
	}

	async function upload() {
		uploading = true;
		for (const item of items) {
			if (item.status === 'done') continue;
			item.status = 'working';
			item.message = undefined;
			try {
				const image = await prepareImage(item.file, item.crop);
				const ext = image.large.type === 'image/webp' ? 'webp' : 'jpg';
				const body = new FormData();
				body.set('large', image.large, `large.${ext}`);
				body.set('thumb', image.thumb, `thumb.${ext}`);
				body.set('width', String(image.width));
				body.set('height', String(image.height));
				body.set('color', image.color);
				body.set('palette', JSON.stringify(image.palette));
				body.set('tags', JSON.stringify(tags));
				body.set('private', String(makePrivate));
				if (item.sourceUrl) body.set('source', item.sourceUrl);
				const res = await fetch('/api/photos', { method: 'POST', body });
				if (!res.ok) throw new Error(await errorMessage(res));
				item.status = 'done';
			} catch (e) {
				item.status = 'error';
				item.message = e instanceof Error ? e.message : 'Upload failed';
			}
		}
		uploading = false;
		if (items.every((i) => i.status === 'done')) {
			await goto('/', { invalidateAll: true });
		}
	}
</script>

<svelte:head>
	<title>Upload · Lookbook</title>
</svelte:head>

<svelte:window
	onpaste={(e) => {
		// paste an image copied from anywhere
		if (e.clipboardData?.files.length) addFiles(e.clipboardData.files);
	}}
	onmessage={onExtensionMessage}
/>

<div class="upload">
	<button
		class="drop"
		class:dragging
		type="button"
		onclick={() => input.click()}
		ondragover={(e) => {
			e.preventDefault();
			dragging = true;
		}}
		ondragleave={() => (dragging = false)}
		ondrop={(e) => {
			e.preventDefault();
			dragging = false;
			if (e.dataTransfer) addFiles(e.dataTransfer.files);
		}}
	>
		<span>Drop photos here, paste, or click to choose</span>
		<span class="label">JPEG · PNG · WebP</span>
	</button>
	<input
		bind:this={input}
		type="file"
		accept="image/*"
		multiple
		hidden
		onchange={(e) => {
			if (e.currentTarget.files) addFiles(e.currentTarget.files);
			e.currentTarget.value = '';
		}}
	/>

	{#if items.length}
		<ul class="previews">
			{#each items as item (item.id)}
				<li
					class={item.status}
					animate:flip={{ duration: 300 }}
					transition:fade={{ duration: 200 }}
				>
					<img
						src={item.preview}
						alt=""
						title={item.sourceUrl ? `From ${sourceHost(item.sourceUrl)}` : undefined}
					/>
					{#if item.status === 'waiting' || item.status === 'error'}
						<button
							class="crop"
							onclick={() => (cropping = item)}
							disabled={uploading}
							aria-label="Crop photo"
						>
							{isFull(item.crop) ? 'Crop' : 'Cropped'}
						</button>
						<button
							class="remove"
							onclick={() => removeItem(item)}
							aria-label="Remove"
							disabled={uploading}
						>
							×
						</button>
					{/if}
					{#if item.status !== 'waiting'}
						<span class="status">
							{item.status === 'working'
								? 'Uploading…'
								: item.status === 'done'
									? 'Done'
									: 'Failed'}
						</span>
					{/if}
					{#if item.message}<span class="message" title={item.message}>{item.message}</span>{/if}
				</li>
			{/each}
		</ul>
	{/if}

	<section>
		<h2 class="label">Tags for {items.length === 1 ? 'this photo' : 'these photos'}</h2>
		<TagEditor bind:tags suggestions={data.tags} />
		<p class="hint muted">
			Start typing to pick an existing tag, or press Enter to add a new one. You can change tags per
			photo later.
		</p>
	</section>

	<section>
		<Toggle bind:checked={makePrivate}>
			Make private
			<span class="muted hint-inline">Only visible when you're signed in</span>
		</Toggle>
	</section>

	<div class="actions">
		<button class="button primary" disabled={!pending.length || uploading} onclick={upload}>
			{uploading
				? `Uploading ${doneCount + 1} of ${items.length}…`
				: `Upload ${pending.length || ''} ${pending.length === 1 ? 'photo' : 'photos'}`}
		</button>
		<a class="link" href="/">Cancel</a>
	</div>
</div>

{#if cropping}
	{@const item = cropping}
	<Cropper
		file={item.file}
		src={item.source}
		crop={item.crop}
		onapply={(crop) => applyCrop(item, crop)}
		onclose={() => (cropping = null)}
	/>
{/if}

<style>
	.upload {
		display: grid;
		gap: 2rem;
		max-width: 56rem;
		margin: 0 auto;
		padding: 2rem var(--pad) 4rem;
	}
	.drop {
		display: grid;
		place-items: center;
		align-content: center;
		gap: 0.5rem;
		min-height: 12rem;
		border: 1px dashed var(--muted);
		background: transparent;
		cursor: pointer;
		transition:
			background 150ms,
			border-color 150ms;
	}
	.drop:hover,
	.drop.dragging {
		background: var(--hover);
		border-color: var(--fg);
	}
	.previews {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
		gap: 6px;
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		position: relative;
		aspect-ratio: 1;
		background: var(--hover);
		overflow: hidden;
	}
	li img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
		transition: opacity 200ms;
	}
	li.working img {
		opacity: 0.5;
	}
	li.error {
		outline: 2px solid var(--danger);
		outline-offset: -2px;
	}
	.remove {
		position: absolute;
		top: 0;
		right: 0;
		width: 1.75rem;
		height: 1.75rem;
		border: 0;
		background: var(--bg);
		cursor: pointer;
	}
	.crop {
		position: absolute;
		left: 0;
		bottom: 0;
		border: 0;
		padding: 0.25rem 0.5rem;
		font-size: 0.6875rem;
		background: var(--bg);
		cursor: pointer;
		transition: background 150ms;
	}
	.crop:hover:not(:disabled) {
		background: var(--hover);
	}
	.status,
	.message {
		position: absolute;
		left: 0;
		right: 0;
		padding: 0.25rem 0.375rem;
		font-size: 0.6875rem;
		background: var(--bg);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.status {
		bottom: 0;
	}
	.message {
		top: 0;
		color: var(--danger);
	}
	h2 {
		margin: 0 0 0.75rem;
	}
	.hint {
		margin-top: 0.5rem;
		font-size: 0.75rem;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 1.25rem;
	}
	.hint-inline {
		margin-left: 0.5rem;
		font-size: 0.75rem;
	}
</style>
