<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';

	let { children } = $props();

	$effect(() => {
		if (!import.meta.env.SSR && 'serviceWorker' in navigator && import.meta.env.PROD) {
			navigator.serviceWorker.register('/sw.js').catch(() => {});
		}
	});
</script>

<svelte:head>
	<title>SplitFlow Pro — расчет совместных трат и долгов</title>
	<meta name="description" content="Сведение балансов, сплит расходов и оптимизация переводов без регистрации и сервера." />
	<meta name="theme-color" content="#0b1120" />
	<link rel="icon" href={favicon} />
	<link rel="manifest" href="/manifest.webmanifest" />
	<meta name="mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
	
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="min-h-screen">
	<div class="mx-auto max-w-5xl px-4 pb-24 pt-4 sm:px-6">{@render children()}</div>
</main>