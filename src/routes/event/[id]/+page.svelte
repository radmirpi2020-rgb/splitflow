<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { store } from '$lib/state/events.svelte';
	import { eventFromShareHash } from '$lib/serialize';
	import { newParticipant, type EventState, type ExpenseItem, type Participant } from '$lib/types';
	import { formatCentsShort } from '$lib/core/money';
	import { computeBalances, totalSpentCents } from '$lib/core/balanced';
	import ExpenseModal from '$lib/components/ExpenseModal.svelte';
	import ParticipantModal from '$lib/components/ParticipantModal.svelte';
	import TransfersView from '$lib/components/TransfersView.svelte';
	import AnalyticsTab from '$lib/components/AnalyticsTab.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import { categoryById } from '$lib/categories';
	import {
		ArrowLeft,
		HandCoins,
		Plus,
		Pencil,
		Redo2,
		Scale,
		Trash2,
		Undo2,
		UserPlus,
		Users,
		Wallet,
		WifiOff
	} from '@lucide/svelte';

	const eventId = $derived(page.params.id as string);
	let event = $state<EventState | null>(null);
	let loading = $state(true);
	let error = $state('');

	let expenseModalOpen = $state(false);
	let editingExpense = $state<ExpenseItem | null>(null);
	let participantModalOpen = $state(false);
	let editingParticipant = $state<Participant | null>(null);
	let reassignTarget: { participant: Participant; reassignTo: string; deleteExpenses: boolean } | null =
		$state(null);

	const balances = $derived(event ? computeBalances(event) : new Map());
	const spent = $derived(event ? totalSpentCents(event) : 0);

	onMount(async () => {
		await store.init();
		const share = new URLSearchParams(window.location.search).get('share');
		if (share) {
			const imported = eventFromShareHash(share);
			if (imported) {
				await store.upsert(imported);
				window.history.replaceState(null, '', `/event/${imported.id}`);
				event = store.events[imported.id] ?? imported;
			}
		}
		if (!event) {
			event = (await store.get(eventId)) ?? null;
		}
		if (!event) error = 'Событие не найдено. Оно могло быть создано на другом устройстве — попросите ссылку.';
		loading = false;
	});

	// ---------- Расходы ----------
	async function saveExpense(item: ExpenseItem) {
		if (!event) return;
		const existing = event.expenses.find((e) => e.id === item.id);
		if (existing) await store.updateExpense(event, item);
		else await store.addExpense(event, item);
		editingExpense = null;
	}

	async function deleteExpense(item: ExpenseItem) {
		if (!event) return;
		if (confirm(`Удалить расход «${item.title}»?`)) await store.deleteExpense(event, item.id);
	}

	// ---------- Участники ----------
	async function saveParticipant(p: Participant) {
		if (!event) return;
		if (event.participants.some((x) => x.id === p.id)) await store.updateParticipant(event, p);
		else await store.addParticipant(event, p);
		participantModalOpen = false;
		editingParticipant = null;
	}

	async function deleteParticipant(p: Participant) {
		if (!event) return;
		const ok = await store.removeParticipant(event, p.id);
		if (!ok) reassignTarget = { participant: p, reassignTo: '', deleteExpenses: false };
	}

	async function applyReassign() {
		if (!event || !reassignTarget) return;
		const { participant: p, reassignTo, deleteExpenses } = reassignTarget;
		await store.removeParticipant(event, p.id, {
			reassignTo: reassignTo || undefined,
			deleteExpenses
		});
		reassignTarget = null;
	}

	// ---------- Баланс ----------
	function confirmTransfer(fromId: string, toId: string, amountCents: number) {
		if (!event) return;
		store.addSettlement(event, {
			id: crypto.randomUUID(),
			fromParticipantId: fromId,
			toParticipantId: toId,
			amountCents,
			currency: event.baseCurrency,
			date: new Date().toISOString(),
			isConfirmed: true
		});
	}

	function addSettlement(fromId: string, toId: string, amountCents: number) {
		if (!event) return;
		store.addSettlement(event, {
			id: crypto.randomUUID(),
			fromParticipantId: fromId,
			toParticipantId: toId,
			amountCents,
			currency: event.baseCurrency,
			date: new Date().toISOString(),
			isConfirmed: false
		});
	}

	// ---------- UI ----------
	type TabId = 'expenses' | 'participants' | 'balance' | 'analytics';
	let tab = $state<TabId>('expenses');
	const tabs: { id: TabId; label: string }[] = [
		{ id: 'expenses', label: 'Расходы' },
		{ id: 'participants', label: 'Участники' },
		{ id: 'balance', label: 'Баланс и переводы' },
		{ id: 'analytics', label: 'Аналитика' }
	];

	function handleKeydown(e: KeyboardEvent) {
		if (!event || !(e.ctrlKey || e.metaKey) || e.altKey) return;
		if (e.key === 'z' && !e.shiftKey) {
			e.preventDefault();
			store.undo(event.id);
		} else if (e.key === 'z' && e.shiftKey) {
			e.preventDefault();
			store.redo(event.id);
		} else if (e.key === 'y') {
			e.preventDefault();
			store.redo(event.id);
		}
	}

	async function undo() {
		if (event) await store.undo(event.id);
	}

	async function redo() {
		if (event) await store.redo(event.id);
	}

	const splitLabel = (m: ExpenseItem['splitMethod']) =>
		({ EQUAL: 'Поровну', EXACT_AMOUNT: 'По суммам', PERCENTAGE: 'В процентах', SHARES: 'Долями', BY_ITEMS: 'По позициям' })[m];
</script>

<svelte:head>
	<title>{event?.title ?? 'SplitFlow Pro'} — SplitFlow Pro</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

{#if loading}
	<div class="flex justify-center py-24 text-slate-500">Загрузка…</div>
{:else if error}
	<div class="flex flex-col items-center gap-4 py-24 text-center">
		<p class="text-slate-400">{error}</p>
		<button
			class="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
			onclick={() => goto('/')}
		>
			Вернуться на главную
		</button>
	</div>
{:else if event}
	<div class="flex flex-col gap-5 pt-3">
		<div class="flex items-center gap-3">
			<button class="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200" onclick={() => goto('/')} aria-label="Назад">
				<ArrowLeft class="size-5" />
			</button>
			<div class="min-w-0 grow">
				<input
					type="text"
					class="w-full truncate rounded-lg bg-transparent px-2 py-1 text-xl font-bold text-slate-50 outline-none transition hover:bg-slate-900 focus:bg-slate-900 focus:ring-1 focus:ring-brand-500"
					value={event.title}
					onchange={(e) => {
						const ev = event;
						if (ev) store.rename(ev, e.currentTarget.value);
					}}
				/>
			</div>
			<span class="hidden shrink-0 items-center gap-1.5 rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300 sm:inline-flex">
				<WifiOff class="size-3.5" /> Офлайн (PWA)
			</span>
		</div>

		<div class="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-400">
			<span>Базовая валюта: <b class="text-slate-200">{event.baseCurrency}</b></span>
			<span>Участников: <b class="text-slate-200">{event.participants.length}</b></span>
			<span>Всего расходов: <b class="text-slate-200">{formatCentsShort(spent, event.baseCurrency)}</b></span>
			<span class="ml-auto flex items-center gap-1">
				<button
					class="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-300 transition enabled:hover:border-slate-500 disabled:opacity-40"
					onclick={undo}
					disabled={!store.canUndo(event.id)}
					aria-label="Отменить (Ctrl+Z)"
					title="Отменить (Ctrl+Z)"
				>
					<Undo2 class="size-3.5" />
				</button>
				<button
					class="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-300 transition enabled:hover:border-slate-500 disabled:opacity-40"
					onclick={redo}
					disabled={!store.canRedo(event.id)}
					aria-label="Вернуть (Ctrl+Shift+Z)"
					title="Вернуть (Ctrl+Shift+Z)"
				>
					<Redo2 class="size-3.5" />
				</button>
			</span>
		</div>

		<nav class="flex gap-1 rounded-xl border border-slate-800 bg-slate-900/60 p-1">
			{#each tabs as t}
				<button
					class={`grow rounded-lg px-3 py-2 text-sm font-medium transition ${
						tab === t.id ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-slate-200'
					}`}
					onclick={() => (tab = t.id)}
				>
					{t.label}
					{#if t.id === 'expenses' && event.expenses.length > 0}
						<span class="ml-1 text-xs opacity-80">({event.expenses.length})</span>
					{/if}
				</button>
			{/each}
		</nav>

		{#if tab === 'expenses'}
			<section class="flex flex-col gap-2">
				<div class="flex items-center justify-between">
					<h2 class="text-sm font-semibold uppercase tracking-wide text-slate-400">Расходы</h2>
					<button
						class="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-700"
						onclick={() => {
							editingExpense = null;
							expenseModalOpen = true;
						}}
						disabled={event.participants.length === 0}
						title={event.participants.length === 0 ? 'Сначала добавьте участников' : ''}
					>
						<Plus class="size-4" /> Расход
					</button>
				</div>

				{#if event.participants.length === 0}
					<div class="rounded-xl border border-dashed border-slate-700 p-6 text-center text-slate-400">
						Сначала добавьте участников во вкладке «Участники».
					</div>
				{:else if event.expenses.length === 0}
					<div class="rounded-xl border border-dashed border-slate-700 p-6 text-center text-slate-400">
						Расходов пока нет. Добавьте первый чек — до копейки и в любой валюте.
					</div>
				{:else}
					{#each [...event.expenses].sort((a, b) => b.date.localeCompare(a.date)) as e}
						{@const cat = categoryById(e.categoryId)}
						<div class="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3">
							<div
								class="flex size-10 shrink-0 items-center justify-center rounded-lg"
								style:background-color={`${cat.color}22`}
							>
								<span style:color={cat.color}><cat.icon class="size-5" /></span>
							</div>
							<div class="min-w-0 grow">
								<div class="truncate font-medium text-slate-100">{e.title}</div>
								<div class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
									<span>{new Date(e.date).toLocaleDateString('ru-RU')}</span>
									<span class="rounded bg-slate-800 px-1.5 py-0.5">{splitLabel(e.splitMethod)}</span>
									{#if e.currency !== event.baseCurrency}
										<span class="rounded bg-amber-500/10 px-1.5 py-0.5 text-amber-400">
											{e.currency} → {event.baseCurrency} @ {e.exchangeRate.toLocaleString('ru-RU', { maximumFractionDigits: 4 })}
										</span>
									{/if}
								</div>
								<div class="mt-1 flex flex-wrap items-center gap-1">
									{#each e.payers as payer}
										{@const p = event.participants.find((x) => x.id === payer.participantId)}
										{#if p}
											<span class="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
												<span class="size-1.5 rounded-full" style:background-color={p.avatarColor}></span>
												{p.name} · {formatCentsShort(payer.amountCents, e.currency)}
											</span>
										{/if}
									{/each}
								</div>
							</div>
							<div class="shrink-0 text-right">
								<div class="font-bold tabular-nums text-slate-100">{formatCentsShort(e.totalAmountCents, e.currency)}</div>
								{#if e.currency !== event.baseCurrency}
									<div class="text-xs tabular-nums text-slate-500">
										≈ {formatCentsShort(Math.round(e.totalAmountCents * e.exchangeRate * (1 + (e.conversionFeePercent || 0) / 100)), event.baseCurrency)}
									</div>
								{/if}
							</div>
							<div class="flex shrink-0 flex-col gap-1">
								<button
									class="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-800 hover:text-slate-200"
									onclick={() => {
										editingExpense = e;
										expenseModalOpen = true;
									}}
									aria-label="Изменить расход"
								>
									<Pencil class="size-4" />
								</button>
								<button
									class="rounded-md p-1.5 text-slate-500 transition hover:bg-red-500/10 hover:text-red-400"
									onclick={() => deleteExpense(e)}
									aria-label="Удалить расход"
								>
									<Trash2 class="size-4" />
								</button>
							</div>
						</div>
					{/each}
				{/if}
			</section>
		{/if}

		{#if tab === 'participants'}
			<section class="flex flex-col gap-3">
				<div class="flex items-center justify-between">
					<h2 class="text-sm font-semibold uppercase tracking-wide text-slate-400">Участники</h2>
					<button
						class="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-700"
						onclick={() => {
							editingParticipant = newParticipant('');
							participantModalOpen = true;
						}}
					>
						<UserPlus class="size-4" /> Участник
					</button>
				</div>

				{#if event.participants.length === 0}
					<div class="rounded-xl border border-dashed border-slate-700 p-6 text-center text-slate-400">
						Добавьте участников — Антон, Лена, Олег…
					</div>
				{:else}
					<div class="grid gap-2 sm:grid-cols-2">
						{#each event.participants as p}
							{@const b = balances.get(p.id)}
							<div class="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3">
								<Avatar name={p.name} color={p.avatarColor} />
								<div class="min-w-0 grow">
									<div class="truncate font-medium text-slate-100">{p.name}</div>
									<div class="text-xs text-slate-500">
										{#if p.sbpPhone}
											<p class="inline-flex items-center gap-1">{p.sbpPhone}</p>
										{:else}
											Без телефона СБП
										{/if}
									</div>
								</div>
								{#if b}
									<div
										class={`shrink-0 text-right text-sm font-semibold tabular-nums ${
											b.netCents >= 0 ? 'text-emerald-400' : 'text-red-400'
										}`}
									>
										{b.netCents >= 0 ? '+' : '−'}{formatCentsShort(Math.abs(b.netCents), event.baseCurrency)}
									</div>
								{/if}
								<div class="flex shrink-0 gap-1">
									<button
										class="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-800 hover:text-slate-200"
										onclick={() => {
											editingParticipant = p;
											participantModalOpen = true;
										}}
										aria-label="Изменить"
									>
										<Pencil class="size-4" />
									</button>
									<button
										class="rounded-md p-1.5 text-slate-500 transition hover:bg-red-500/10 hover:text-red-400"
										onclick={() => deleteParticipant(p)}
										aria-label="Удалить"
									>
										<Trash2 class="size-4" />
									</button>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</section>
		{/if}

		{#if tab === 'balance'}
			<TransfersView
				{event}
				onconfirmTransfer={confirmTransfer}
				onaddSettlement={addSettlement}
				onremoveSettlement={(id: string) => {
					const ev = event;
					if (ev) store.removeSettlement(ev, id);
				}}
			/>
		{/if}

		{#if tab === 'analytics'}
			<AnalyticsTab {event} />
		{/if}
	</div>

	{#if expenseModalOpen}
		<ExpenseModal {event} expense={editingExpense ?? undefined} onclose={() => (expenseModalOpen = false)} onsave={saveExpense} />
	{/if}

	{#if participantModalOpen}
		<ParticipantModal
			participant={editingParticipant ?? undefined}
			onclose={() => {
				participantModalOpen = false;
				editingParticipant = null;
			}}
			onsave={saveParticipant}
		/>
	{/if}

	{#if reassignTarget}
		{@const target = reassignTarget}
		<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
			<div class="absolute inset-0 bg-black/70 backdrop-blur-sm"></div>
			<div class="relative z-10 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-950 p-5 shadow-2xl">
				<h3 class="mb-2 flex items-center gap-2 font-semibold text-slate-100">
					<HandCoins class="size-5 text-amber-400" /> Удаление участника
				</h3>
				<p class="mb-4 text-sm text-slate-400">
					За участником <b class="text-slate-200">{target.participant.name}</b> закреплены расходы.
					Действия с расходом требуют решения:
				</p>
				<div class="flex flex-col gap-2">
					<label class="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-sm text-slate-200">
						<input type="radio" bind:group={target.deleteExpenses} value={false} class="accent-indigo-500" />
						Переназначить расходы другому участнику
					</label>
					{#if !target.deleteExpenses}
						<select class="ml-7 w-48 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm" bind:value={target.reassignTo}>
							<option value="">— выберите —</option>
							{#each event.participants.filter((x) => x.id !== target.participant.id) as p}
								<option value={p.id}>{p.name}</option>
							{/each}
						</select>
					{/if}
					<label class="flex items-center gap-2 rounded-lg border border-red-500/25 bg-red-500/5 p-3 text-sm text-red-300">
						<input type="radio" bind:group={target.deleteExpenses} value={true} class="accent-red-500" />
						Удалить все связанные расходы
					</label>
				</div>
				<div class="mt-4 flex justify-end gap-2">
					<button class="rounded-lg px-4 py-2 text-sm text-slate-300 hover:text-slate-100" onclick={() => (reassignTarget = null)}>
						Отмена
					</button>
					<button
						class="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-40"
						disabled={!target.deleteExpenses && !target.reassignTo}
						onclick={applyReassign}
					>
						Удалить участника
					</button>
				</div>
			</div>
		</div>
	{/if}
{/if}