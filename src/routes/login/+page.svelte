<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Sign in · Lookbook</title>
</svelte:head>

<div class="login">
	{#if data.configured}
		<form method="POST" action="?/login" use:enhance>
			<label class="label" for="password">Password</label>
			<!-- svelte-ignore a11y_autofocus -->
			<input
				id="password"
				name="password"
				type="password"
				autocomplete="current-password"
				autofocus
				required
			/>
			<input type="hidden" name="next" value={data.next} />
			<button class="button primary" type="submit">Enter</button>
			{#if form?.message}<p class="error">{form.message}</p>{/if}
		</form>
	{:else}
		<p class="muted">
			No password is set yet. Add an <code>ADMIN_PASSWORD</code> secret (see the README) to enable signing
			in.
		</p>
	{/if}
</div>

<style>
	.login {
		display: grid;
		place-items: center;
		min-height: 60vh;
		padding: 2rem;
	}
	form {
		display: grid;
		gap: 0.75rem;
		width: min(320px, 100%);
	}
	.error {
		color: var(--danger);
		font-size: 0.8125rem;
	}
	.muted {
		max-width: 36ch;
		text-align: center;
	}
</style>
