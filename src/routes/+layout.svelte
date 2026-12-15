<script lang="ts">
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';
	import '../app.css';

	let { data, children }: LayoutProps = $props();
	let showNav = $derived(data.authed || data.isPublic);
</script>

<svelte:head>
	<title>Lookbook</title>
	<link rel="icon" href="/favicon.svg" />
</svelte:head>

<header>
	<a class="brand" href="/">Lookbook</a>
	{#if showNav}
		<nav>
			{#if data.authed}
				{#if page.url.pathname !== '/upload'}<a class="link" href="/upload">Upload</a>{/if}
				<form method="POST" action="/login?/logout">
					<button class="link muted" type="submit">Sign out</button>
				</form>
			{:else if page.url.pathname !== '/login'}
				<a class="link muted" href="/login">Sign in</a>
			{/if}
		</nav>
	{/if}
</header>

<main>
	{@render children()}
</main>

<style>
	header {
		position: sticky;
		top: 0;
		z-index: 10;
		display: flex;
		justify-content: space-between;
		align-items: center;
		height: 3.25rem;
		padding: 0 var(--pad);
		background: var(--bg);
		border-bottom: 1px solid var(--line);
	}
	.brand {
		font-size: 0.8125rem;
		font-weight: 600;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		text-decoration: none;
	}
	nav {
		display: flex;
		align-items: center;
		gap: 1.25rem;
	}
	form {
		display: contents;
	}
</style>
