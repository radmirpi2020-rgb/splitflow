<script lang="ts">
	import {
		ArrowDownLeft,
		ArrowUpRight,
		Banknote,
		Check,
		Copy,
		Download,
		FileDown,
		Link2,
		MessageCircle,
		Phone,
		Send,
		Trash2,
		Upload
	} from '@lucide/svelte';
	import Avatar from './Avatar.svelte';
	import MoneyInput from './MoneyInput.svelte';
	import { formatCentsShort, formatMoney } from '$lib/core/money';
	import { computeBalances, computeTransfers } from '$lib/core/balanced';
	import { eventToText, shareUrl, downloadSplitflow, importSplitflowFile, eventToShareHash, URL_LIMIT } from '$lib/serialize';
	import { printReport } from '$lib/report';
	import type { DirectSettlement, EventState } from '$lib/types';

	let {
		event,
		onconfirmTransfer,
		onaddSettlement,
		onremoveSettlement
	}: {
		event: EventState;
		onconfirmTransfer: (fromId: string, toId: string, amountCents: number) => void;
		onaddSettlement: (fromId: string, toId: string, amountCents: number) => void;
		onremoveSettlement: (id: string) => void;
	} = $props();

	const name = (id: string) => event.participants.find((p) => p.id === id)?.name ?? '?';
	const participant = (id: string) => event.participants.find((p) => p.id === id);

	const balances = $derived(computeBalances(event));
	const transfers = $derived(computeTransfers(event, balances));
	const sortedBalances = $derived(
		[...balances.values()].sort((a, b) => b.netCents - a.netCents)
	);

	const shareLink = $derived(() => shareUrl(event));
	const shareHash = $derived(() => shareUrl(event).split('e=')[1] ?? '');
	let copied = $state<'link' | 'text' | null>(null);
	let importError = $state('');
	let importInput: HTMLInputElement | undefined = $state();

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(shareLink());
			copied = 'link';
		} catch {
			/* noop */
		}
	}

	async function copyText() {
		try {
			await navigator.clipboard.writeText(
				eventToText(event, transfers, balances as Map<string, { participantId: string; netCents: number }>)
			);
			copied = 'text';
		} catch {
			/* noop */
		}
	}

	async function onImportFile(file: File) {
		importError = '';
		const ev = await importSplitflowFile(file);
		if (!ev) {
			importError = 'Не удалось прочитать файл .splitflow';
			return;
		}
		location.href = `${window.location.origin}/?e=${eventToShareHash(ev)}`;
	}

	// ---------- Прямой возврат ----------
	let settlementFrom = $state(event.participants[0]?.id ?? '');
	let settlementTo = $state(event.participants[1]?.id ?? event.participants[0]?.id ?? '');
	let settlementCents = $state(0);

	function addSettlement() {
		if (!settlementFrom || !settlementTo || settlementFrom === settlementTo || settlementCents <= 0) return;
		onaddSettlement(settlementFrom, settlementTo, settlementCents);
		settlementCents = 0;
	}
</script>

{#if event.participants.length < 2}
	<div class="rounded-xl border border-dashed border-slate-700 p-6 text-center text-slate-400">
		Добавьте хотя бы двух участников, чтобы рассчитать балансы.
	</div>
{:else}
	<div class="flex flex-col gap-6">
		<!-- Сводка нетто-балансов -->
		<section>
			<h3 class="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
				Нетто-балансы (кто в плюсе / кто в минусе)
			</h3>
			<div class="grid gap-2 sm:grid-cols-2">
				{#each sortedBalances as b}
					{@const p = participant(b.participantId)}
					{@const positive = b.netCents >= 0}
					<div
						class={`flex items-center gap-3 rounded-xl border p-3 ${
							positive ? 'border-emerald-500/25 bg-emerald-500/5' : 'border-red-500/25 bg-red-500/5'
						}`}
					>
						{#if p}
							<Avatar name={p.name} color={p.avatarColor} />
						{/if}
						<div class="min-w-0 grow">
							<div class="truncate font-medium text-slate-100">{p?.name}</div>
							<div class="text-xs text-slate-400">
								Оплатил: {formatCentsShort(b.paidCents, event.baseCurrency)} · Потребил:{' '}
								{formatCentsShort(b.consumedCents, event.baseCurrency)}
							</div>
						</div>
						<div class={`text-right font-semibold tabular-nums ${positive ? 'text-emerald-400' : 'text-red-400'}`}>
							{positive ? '+' : '−'}{formatCentsShort(Math.abs(b.netCents), event.baseCurrency)}
						</div>
					</div>
				{/each}
			</div>
		</section>

		<!-- Оптимизированные переводы -->
		<section>
			<div class="mb-2 flex items-center justify-between">
				<h3 class="text-sm font-semibold uppercase tracking-wide text-slate-400">
					Оптимизированные переводы
					<span class="ml-1 text-slate-500">
						({transfers.length} вместо {(() => {
							const m = [...balances.values()].filter((b) => b.netCents !== 0).length;
							return m > 2 ? Math.floor((m * (m - 1)) / 2) : 0;
						})()} взаимных долгов — максимум {Math.max(event.participants.length - 1, 0)})
					</span>
				</h3>
			</div>

			{#if transfers.length === 0}
				<div class="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-center text-emerald-300">
					Все сведено — переводы не нужны
				</div>
			{:else}
				<div class="flex flex-col gap-2">
					{#each transfers as t, i}
						{@const from = participant(t.fromId)}
						{@const to = participant(t.toId)}
						<div class="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
							<div class="flex flex-wrap items-center gap-2">
								<span class="text-sm text-slate-500">#{i + 1}</span>
								{#if from}
									<Avatar name={from.name} color={from.avatarColor} size="sm" />
								{/if}
								<span class="font-medium text-slate-100">{from?.name ?? '?'}</span>
								<ArrowUpRight class="size-4 text-slate-500" />
								{#if to}
									<Avatar name={to.name} color={to.avatarColor} size="sm" />
								{/if}
								<span class="font-medium text-slate-100">{to?.name ?? '?'}</span>
								<span class="ml-auto text-lg font-bold tabular-nums text-brand-50">
									{formatMoney(t.amountCents, event.baseCurrency)}
								</span>
							</div>
							<div class="mt-2 flex flex-wrap items-center gap-2">
								{#if to?.sbpPhone}
									<a
										class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
										href={`tel:${to.sbpPhone.replace(/\D/g, '')}`}
										title={`Телефон получателя для СБП: ${to.sbpPhone}`}
									>
										<Phone class="size-3.5" /> Перевести по СБП
									</a>
								{/if}
								<button
									class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-500"
									onclick={() =>
										onconfirmTransfer(t.fromId, t.toId, t.amountCents)}
								>
									<Check class="size-3.5" /> Подтвердить
								</button>
								<span class="ml-auto text-xs text-slate-500">
									<i>Прямой возврат: {to?.name ?? '?'} получит {formatCentsShort(t.amountCents, event.baseCurrency)}</i>
								</span>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</section>

		<!-- Прямые возвраты наличными -->
		<section>
			<h3 class="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
				Прямые возвраты (наличными / на месте)
			</h3>
			<div class="flex flex-wrap items-end gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3">
				<label class="block">
					<span class="mb-1 block text-xs text-slate-400">Кто вернул</span>
					<select
						class="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100"
						bind:value={settlementFrom}
					>
						{#each event.participants as p}
							<option value={p.id}>{p.name}</option>
						{/each}
					</select>
				</label>
				<Banknote class="mb-2 size-4 text-slate-500" />
				<label class="block">
					<span class="mb-1 block text-xs text-slate-400">Кому вернул</span>
					<select
						class="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100"
						bind:value={settlementTo}
					>
						{#each event.participants as p}
							<option value={p.id}>{p.name}</option>
						{/each}
					</select>
				</label>
				<div class="w-36">
					<MoneyInput value={settlementCents} compact onchange={(c) => (settlementCents = c)} />
				</div>
				<button
					class="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40"
					disabled={!settlementFrom || !settlementTo || settlementFrom === settlementTo || settlementCents <= 0}
					onclick={addSettlement}
				>
					<Send class="size-4" /> Зафиксировать
				</button>
			</div>

			{#if event.settlements.length > 0}
				<div class="mt-2 flex flex-col gap-1.5">
					{#each event.settlements as s}
						<div class="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2 text-sm">
							<ArrowDownLeft class="size-4 text-emerald-400" />
							<span class="text-slate-200">
								{name(s.fromParticipantId)} → {name(s.toParticipantId)}:{' '}
								<b class="tabular-nums">{formatCentsShort(s.amountCents, s.currency)}</b>
							</span>
							<span class="text-xs text-slate-500">{new Date(s.date).toLocaleDateString('ru-RU')}</span>
							<button
								class="ml-auto rounded p-1 text-slate-500 transition hover:text-red-400"
								onclick={() => onremoveSettlement(s.id)}
								aria-label="Удалить возврат"
							>
								<Trash2 class="size-4" />
							</button>
						</div>
					{/each}
				</div>
			{/if}
		</section>

		<!-- Поделиться результатом -->
		<section>
			<h3 class="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">Поделиться результатом</h3>
			<div class="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3">
				<div class="flex items-center gap-2">
					<div class="grow rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-400">
						<div class="flex items-center gap-1.5">
							<Link2 class="size-3.5 shrink-0" />
							<span class="truncate">{shareLink()}</span>
						</div>
						<div class="mt-1 flex items-center gap-2 text-slate-500">
							<span>Сжатая сессия: {shareHash().length} символов</span>
							{#if shareHash().length > URL_LIMIT}
								<span class="font-semibold text-amber-400">превышен лимит {URL_LIMIT} — используйте экспорт .splitflow</span>
							{:else}
								<span class="text-emerald-400">в пределах {URL_LIMIT}</span>
							{/if}
						</div>
					</div>
					<button
						class="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-brand-700"
						onclick={copyLink}
					>
						{#if copied === 'link'}<Check class="size-4" /> Скопировано{:else}<Copy class="size-4" /> Копировать{/if}
					</button>
				</div>

				<div class="flex flex-wrap gap-2">
					<a
						class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-500"
						href={`https://t.me/share/url?url=${encodeURIComponent(shareLink())}&text=${encodeURIComponent(event.title)}`}
						target="_blank"
						rel="noopener"
					>
						<Send class="size-3.5" /> Открыть в Telegram
					</a>
					<a
						class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-500"
						href={`https://wa.me/?text=${encodeURIComponent(eventToText(event, transfers, balances as Map<string, { participantId: string; netCents: number }>))}`}
						target="_blank"
						rel="noopener"
					>
						<MessageCircle class="size-3.5" /> Отправить в WhatsApp
					</a>
					<button
						class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-500"
						onclick={() => downloadSplitflow(event)}
					>
						<FileDown class="size-3.5" /> Экспорт .splitflow
					</button>
					<button
						class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-500"
						onclick={() => importInput?.click()}
					>
						<Upload class="size-3.5" /> Импорт .splitflow
					</button>
					<input
						class="hidden"
						type="file"
						accept=".splitflow,.json"
						bind:this={importInput}
						onchange={(e) => {
							const f = e.currentTarget.files?.[0];
							if (f) onImportFile(f);
						}}
					/>
					<button
						class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-500"
						onclick={copyText}
					>
						{#if copied === 'text'}<Check class="size-3.5" /> Скопировано{:else}<Download class="size-3.5" /> Копировать текст{/if}
					</button>
					<button
						class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-500"
						onclick={() => printReport(event)}
					>
						<FileDown class="size-3.5" /> PDF-отчёт
					</button>
				</div>
				{#if importError}
					<p class="text-xs text-red-400">{importError}</p>
				{/if}
			</div>
		</section>
	</div>
{/if}