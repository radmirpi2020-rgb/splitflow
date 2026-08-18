<script lang="ts">
	import Modal from './Modal.svelte';
	import Avatar from './Avatar.svelte';
	import { avatarPalette, type Participant } from '$lib/types';

	let {
		participant,
		onclose,
		onsave
	}: {
		participant?: Participant;
		onclose: () => void;
		onsave: (p: Participant) => void;
	} = $props();

	let name = $state(participant?.name ?? '');
	let color = $state(participant?.avatarColor ?? avatarPalette[0]);
	let sbpPhone = $state(participant?.sbpPhone ?? '');
	let sbpBankId = $state(participant?.sbpBankId ?? '');

	const valid = $derived(name.trim().length > 0);
</script>

<Modal title={participant ? 'Изменить участника' : 'Добавить участника'} onclose={onclose}>
	<form
		class="flex flex-col gap-4"
		onsubmit={(e) => {
			e.preventDefault();
			if (valid)
				onsave({
					id: participant?.id ?? crypto.randomUUID(),
					name: name.trim(),
					avatarColor: color,
					sbpPhone: sbpPhone.trim() || undefined,
					sbpBankId: sbpBankId.trim() || undefined
				});
		}}
	>
		<label class="block">
			<span class="mb-1 block text-sm font-medium text-slate-300">Имя</span>
			<input
				type="text"
				class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
				placeholder="Антон"
				bind:value={name}
				autofocus
			/>
		</label>

		<div class="flex items-center gap-3">
			<Avatar name={name || '?'} color={color} />
			<div class="flex flex-wrap gap-1.5">
				{#each avatarPalette as c}
					<button
						type="button"
						class={`size-7 rounded-full transition ${color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-950' : 'hover:scale-110'}`}
						style:background-color={c}
						onclick={() => (color = c)}
						aria-label="Цвет"
					></button>
				{/each}
			</div>
		</div>

		<label class="block">
			<span class="mb-1 block text-sm font-medium text-slate-300">Телефон для СБП (необязательно)</span>
			<input
				type="tel"
				class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 outline-none focus:border-brand-500"
				placeholder="+7 900 000-00-00"
				bind:value={sbpPhone}
			/>
			<p class="mt-1 text-xs text-slate-500">
				Хранится только на устройстве — никуда не отправляется.
			</p>
		</label>

		<div class="flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
			<button type="button" class="rounded-lg px-4 py-2 text-sm text-slate-300 hover:text-slate-100" onclick={onclose}>
				Отмена
			</button>
			<button
				type="submit"
				class="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40"
				disabled={!valid}
			>
				{participant ? 'Сохранить' : 'Добавить'}
			</button>
		</div>
	</form>
</Modal>