<script lang="ts">
	import { centsFromString, centsToInputString } from '$lib/core/money';

	let {
		value = 0,
		placeholder = '0.00',
		disabled = false,
		compact = false,
		onchange
	}: {
		value?: number;
		placeholder?: string;
		disabled?: boolean;
		compact?: boolean;
		onchange: (cents: number) => void;
	} = $props();

	let raw = $state(centsToInputString(value));

	$effect(() => {
		const parsed = centsFromString(raw);
		if (parsed !== value && parsed >= 0) raw = centsToInputString(value);
	});

	const invalid = $derived(Number.isNaN(centsFromString(raw)));
</script>

<input
	type="text"
	inputmode="decimal"
	autocomplete="off"
	class={[
		'rounded-lg border bg-slate-900 px-3 py-2 text-slate-100 outline-none transition',
		'focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30',
		invalid ? 'border-red-500' : 'border-slate-700',
		compact ? 'text-sm' : 'text-base',
		disabled ? 'opacity-50' : ''
	].join(' ')}
	class:!border-red-500={invalid}
	placeholder={placeholder}
	disabled={disabled}
	bind:value={raw}
	oninput={() => {
		const c = centsFromString(raw);
		if (!Number.isNaN(c)) onchange(c);
	}}
	onblur={() => {
		const c = centsFromString(raw);
		if (!Number.isNaN(c)) raw = centsToInputString(c);
	}}
/>