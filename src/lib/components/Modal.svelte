<script lang="ts">
	import { X } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && !e.defaultPrevented) onclose();
	}
</script>

<svelte:window onkeydown={onKeydown} />

<div class="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
	<button
		class="absolute inset-0 cursor-default bg-black/70 backdrop-blur-sm"
		aria-label="Закрыть"
		onclick={onclose}
	></button>
	<div
		class="relative z-10 flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-slate-800 bg-slate-950 shadow-2xl sm:rounded-2xl"
		role="dialog"
		aria-modal="true"
	>
		<div class="flex items-center justify-between border-b border-slate-800 px-5 py-4">
			<h2 class="text-lg font-semibold text-slate-100">{title}</h2>
			<button
				class="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
				onclick={onclose}
				aria-label="Закрыть"
			>
				<X class="size-5" />
			</button>
		</div>
		<div class="overflow-y-auto px-5 py-4">{@render children()}</div>
	</div>
</div>