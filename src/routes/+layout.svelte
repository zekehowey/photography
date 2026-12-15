<script lang="ts">
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';
	import '../app.css';

	let { data, children }: LayoutProps = $props();
	// The home page is just the photos; the bar only appears on other pages.
	let showBar = $derived(page.url.pathname !== '/');
</script>

<svelte:head>
	<title>Lookbook</title>
	<link rel="icon" href="/favicon.svg" />
</svelte:head>

{#if showBar}
	<header>
		<a class="link" href="/">← Photos</a>
		<nav>
			{#if data.authed}
				<form method="POST" action="/login?/logout">
					<button class="link muted" type="submit">Sign out</button>
				</form>
			{:else if page.url.pathname !== '/login'}
				<a class="link muted" href="/login?next={encodeURIComponent(page.url.pathname)}">Sign in</a>
			{/if}
		</nav>
	</header>
{/if}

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
	nav {
		display: flex;
		align-items: center;
		gap: 1.25rem;
	}
	form {
		display: contents;
	}
</style>
