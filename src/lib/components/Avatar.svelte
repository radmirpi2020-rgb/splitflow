<script lang="ts">
	let { name, color, size = 'md' }: { name: string; color: string; size?: 'sm' | 'md' | 'lg' } = $props();

	const initials = $derived(
		name
			.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map((w) => w[0]?.toUpperCase() ?? '')
			.join('') || '?'
	);

	const sizeCls = $derived(
		{
			sm: 'size-7 text-xs',
			md: 'size-9 text-sm',
			lg: 'size-12 text-base'
		}[size]
	);
</script>

<div
	class={`${sizeCls} flex shrink-0 items-center justify-center rounded-full font-bold text-white select-none`}
	style:background-color={color}
	title={name}
>
	{initials}
</div>