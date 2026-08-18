<script lang="ts">
	import { CalendarDays, RefreshCw, ShieldAlert } from '@lucide/svelte';
	import Modal from './Modal.svelte';
	import MoneyInput from './MoneyInput.svelte';
	import Avatar from './Avatar.svelte';
	import { CATEGORIES } from '$lib/categories';
	import { ALL_CURRENCIES, CURRENCY_NAMES, CURRENCY_SYMBOLS, centsFromString, formatCentsShort, formatMoney, formatRate } from '$lib/core/money';
	import { computeSplit, validateSplit } from '$lib/core/split';
	import { loadRates } from '$lib/core/rates';
	import type { CurrencyCode, ExpenseItem, ExpensePayer, SplitDetail, SplitMethod, EventState } from '$lib/types';

	let {
		event,
		expense,
		onclose,
		onsave
	}: {
		event: EventState;
		expense?: ExpenseItem;
		onclose: () => void;
		onsave: (item: ExpenseItem) => void | Promise<void>;
	} = $props();

	// ---------- Основные поля ----------
	let title = $state(expense?.title ?? '');
	let totalInput = $state(expense ? (expense.totalAmountCents / 100).toString().replace('.', ',') : '');
	const totalCents = $derived(centsFromString(totalInput));
	let currency = $state<CurrencyCode>(expense?.currency ?? event.baseCurrency);
	let date = $state(expense?.date.slice(0, 10) ?? new Date().toISOString().slice(0, 10));
	let categoryId = $state(expense?.categoryId ?? 'food');

	// ---------- Конвертация (v1.4) ----------
	let feeInput = $state(expense ? String(expense.conversionFeePercent ?? 0) : '0');
	const feePercent = $derived(parseFloat(feeInput.replace(',', '.')) || 0);
	let rateInput = $state(expense ? String(expense.exchangeRate ?? 1) : '');
	let autoRate = $state(expense?.exchangeRate ?? 0);
	let rateLoading = $state(false);
	let rateMissing = $state(false);
	let rateSource = $state('');
	let rateFetched = $state<string | null>(null);

	const rateValue = $derived.by(() => {
		const manual = parseFloat(rateInput.replace(',', '.'));
		if (!Number.isNaN(manual) && manual > 0) return manual;
		if (autoRate > 0) return autoRate;
		return 1;
	});

	const totalBase = $derived(
		Math.round(totalCents * rateValue * (1 + (currency === event.baseCurrency ? 0 : feePercent / 100)))
	);

	async function loadAutoRates() {
		if (currency === event.baseCurrency) {
			autoRate = 1;
			rateMissing = false;
			return;
		}
		rateLoading = true;
		try {
			const st = await loadRates(event.baseCurrency);
			const r = st.rates[currency] ?? 0;
			autoRate = r;
			rateSource = st.source;
			rateFetched = st.fetchedAt;
			rateMissing = st.missing.length > 0 || r <= 0;
			if (rateInput.trim() === '' && r > 0) rateInput = formatRate(r);
		} finally {
			rateLoading = false;
		}
	}

	$effect(() => {
		loadAutoRates();
	});

	// ---------- Плательщики ----------
	let singlePayer = $state(expense ? expense.payers.length === 1 : true);
	let singlePayerId = $state(expense?.payers[0]?.participantId ?? event.participants[0]?.id ?? '');
	let payerState = $state<Record<string, { enabled: boolean; cents: number }>>({});

	$effect(() => {
		if (Object.keys(payerState).length > 0) return;
		const init: Record<string, { enabled: boolean; cents: number }> = {};
		if (expense) {
			for (const p of expense.payers) {
				init[p.participantId] = { enabled: true, cents: p.amountCents };
			}
			const enabledIds = new Set(expense.payers.map((p) => p.participantId));
			for (const p of event.participants) {
				if (!enabledIds.has(p.id)) init[p.id] = { enabled: false, cents: 0 };
			}
		} else {
			const first = event.participants[0];
			for (const p of event.participants) {
				init[p.id] = {
					enabled: first ? p.id === first.id : false,
					cents: first ? (p.id === first.id && !Number.isNaN(totalCents) ? totalCents : 0) : 0
				};
			}
		}
		payerState = init;
	});

	const activePayers = $derived(
		event.participants
			.filter((p) => (singlePayer ? p.id === singlePayerId : payerState[p.id]?.enabled))
			.map((p): ExpensePayer =>
				singlePayer
					? { participantId: p.id, amountCents: Number.isNaN(totalCents) ? 0 : totalCents }
					: { participantId: p.id, amountCents: payerState[p.id]?.cents ?? 0 }
			)
			.filter((p) => p.amountCents > 0)
	);

	const payerSum = $derived(activePayers.reduce((a, b) => a + b.amountCents, 0));
	const payerOk = $derived(!Number.isNaN(totalCents) && payerSum === totalCents);

	// ---------- Сплит ----------
	let splitMethod = $state<SplitMethod>(expense?.splitMethod ?? 'EQUAL');
	const splitMethods: { id: SplitMethod; label: string }[] = [
		{ id: 'EQUAL', label: 'Поровну' },
		{ id: 'EXACT_AMOUNT', label: 'По суммам' },
		{ id: 'PERCENTAGE', label: 'В процентах' },
		{ id: 'SHARES', label: 'Долями' }
	];

	let splitChecked = $state<Record<string, boolean>>({});
	let shareInputs = $state<Record<string, string>>({});

	$effect(() => {
		if (Object.keys(splitChecked).length > 0) return;
		const init: Record<string, boolean> = {};
		const shares: Record<string, string> = {};
		if (expense) {
			for (const p of event.participants) {
				const d = expense.splits.find((s) => s.participantId === p.id);
				init[p.id] = !!d;
				shares[p.id] = d ? String(d.share) : '';
			}
		} else {
			for (const p of event.participants) init[p.id] = true;
		}
		splitChecked = init;
		shareInputs = shares;
	});

	const splitIds = $derived(event.participants.filter((p) => splitChecked[p.id]).map((p) => p.id));

	const splitRequest = $derived.by(() => {
		const shares: Record<string, number> = {};
		for (const id of splitIds) {
			const raw = shareInputs[id] ?? '';
			if (splitMethod === 'EXACT_AMOUNT') {
				const c = centsFromString(raw);
				shares[id] = Number.isNaN(c) ? 0 : c;
			} else {
				shares[id] = parseFloat(raw.replace(',', '.')) || 0;
			}
		}
		return { totalCents: Number.isNaN(totalCents) ? 0 : totalCents, method: splitMethod, participantIds: splitIds, shares };
	});

	const splitDetails = $derived(computeSplit(splitRequest));

	const splitProblems = $derived(validateSplit(splitRequest).problems);

	const problems = $derived.by(() => {
		const list: string[] = [];
		if (!title.trim()) list.push('Укажите название расхода.');
		if (Number.isNaN(totalCents) || totalCents <= 0) list.push('Укажите сумму расхода.');
		if (activePayers.length === 0) list.push('Никто не оплатил счет.');
		if (!payerOk && totalCents > 0) list.push('Суммы плательщиков не сходятся с итогом чека.');
		if (currency !== event.baseCurrency && rateValue <= 0) list.push('Укажите курс валюты или обновите его.');
		if (currency !== event.baseCurrency && rateMissing) list.push('Курс для этой валюты недоступен — введите вручную.');
		if (totalBase > 0 && totalCents > 0) {
			const parts: string[] = [];
			if (currency !== event.baseCurrency) {
				parts.push(`${formatCentsShort(totalBase, event.baseCurrency)} по курсу ${formatRate(rateValue)}`);
				if (feePercent > 0) parts.push(`комиссия ${feePercent}%`);
			}
			if (parts.length) list.push(`В базовой валюте: ${parts.join(', ')}.`);
		}
		list.push(...splitProblems);
		return list;
	});

	const canSave = $derived(problems.length === 0);

	const splitShareLabel = $derived.by(() => {
		switch (splitMethod) {
			case 'EQUAL':
				return 'Доля: 1.0';
			case 'EXACT_AMOUNT':
				return 'Сумма:';
			case 'PERCENTAGE':
				return 'Процент:';
			case 'SHARES':
				return 'Долей:';
		}
	});

	// ---------- Действия ----------
	function onMethodChange() {
		const n = splitIds.length || 1;
		for (const id of splitIds) {
			if (!shareInputs[id]) {
				if (splitMethod === 'PERCENTAGE') shareInputs[id] = (100 / n).toFixed(2);
				else if (splitMethod === 'SHARES') shareInputs[id] = '1';
				else if (splitMethod === 'EXACT_AMOUNT') shareInputs[id] = '';
			}
		}
	}

	function onSplitToggle(ids: string[], checked: boolean) {
		for (const id of ids) splitChecked[id] = checked;
		onMethodChange();
	}

	async function save() {
		if (!canSave) return;
		const item: ExpenseItem = {
			id: expense?.id ?? crypto.randomUUID(),
			title: title.trim(),
			categoryId,
			date: new Date(`${date}T12:00:00.000Z`).toISOString(),
			currency,
			exchangeRate: currency === event.baseCurrency ? 1 : rateValue,
			conversionFeePercent: currency === event.baseCurrency ? 0 : feePercent,
			totalAmountCents: totalCents,
			payers: activePayers,
			splitMethod,
			splits: splitDetails as SplitDetail[],
			receiptImageBlobId: expense?.receiptImageBlobId
		};
		await onsave(item);
		onclose();
	}
</script>

<Modal title={expense ? 'Изменить расход' : 'Добавить расход'} onclose={onclose}>
	<form
		class="flex flex-col gap-4"
		onsubmit={(e) => {
			e.preventDefault();
			save();
		}}
	>
		<!-- Основные поля -->
		<label class="block">
			<span class="mb-1 block text-sm font-medium text-slate-300">Название расхода</span>
			<input
				type="text"
				class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
				placeholder="Ужин в ресторане «Скала»"
				bind:value={title}
			/>
		</label>

		<div class="grid grid-cols-2 gap-3">
			<label class="block">
				<span class="mb-1 block text-sm font-medium text-slate-300">Сумма</span>
				<div class="flex items-stretch gap-2">
					<div class="grow">
						<MoneyInput value={expense?.totalAmountCents ?? 0} onchange={(c) => (totalInput = (c / 100).toFixed(2).replace('.', ','))} />
					</div>
					<select
						class="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100 outline-none focus:border-brand-500"
						bind:value={currency}
					>
						{#each ALL_CURRENCIES as code}
							<option value={code}>{code}</option>
						{/each}
					</select>
				</div>
			</label>
			<label class="block">
				<span class="mb-1 block text-sm font-medium text-slate-300">Дата</span>
				<div class="relative">
					<CalendarDays class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
					<input
						type="date"
						class="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-slate-100 outline-none focus:border-brand-500"
						bind:value={date}
					/>
				</div>
			</label>
		</div>

		<label class="block">
			<span class="mb-1 block text-sm font-medium text-slate-300">Категория</span>
			<div class="flex flex-wrap gap-2">
				{#each CATEGORIES as cat}
					<button
						type="button"
						class={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${
							categoryId === cat.id
								? 'border-brand-500 bg-brand-500/15 text-brand-50'
								: 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
						}`}
						onclick={() => (categoryId = cat.id)}
					>
						<span style:color={cat.color}><cat.icon class="size-4" /></span>
						{cat.label}
					</button>
				{/each}
			</div>
		</label>

		{#if currency !== event.baseCurrency}
			<fieldset class="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
				<legend class="px-2 text-sm font-medium text-slate-300">
					Конвертация в {event.baseCurrency}
				</legend>
				<div class="flex flex-wrap items-end gap-3">
					<label class="block">
						<span class="mb-1 block text-xs text-slate-400">
							Курс: 1 {currency} = {rateInput || '—'} {event.baseCurrency}
						</span>
						<input
							type="text"
							inputmode="decimal"
							class="w-36 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-brand-500"
							placeholder={autoRate ? formatRate(autoRate) : 'вручную'}
							bind:value={rateInput}
						/>
					</label>
					<label class="block">
						<span class="mb-1 block text-xs text-slate-400">Комиссия карты, %</span>
						<input
							type="text"
							inputmode="decimal"
							class="w-24 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-brand-500"
							bind:value={feeInput}
						/>
					</label>
					<button
						type="button"
						class="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 transition hover:border-slate-500 disabled:opacity-50"
						onclick={() => loadAutoRates()}
						disabled={rateLoading}
					>
						<RefreshCw class={`size-4 ${rateLoading ? 'animate-spin' : ''}`} />
						Обновить
					</button>
				</div>
				<p class="mt-2 text-xs text-slate-500">
					Авто-курс: {autoRate > 0 ? formatRate(autoRate) : '—'}
					{#if rateSource} · источник {rateSource}{/if}
					{#if rateFetched} · {new Date(rateFetched).toLocaleDateString('ru-RU')}{/if}
					{#if rateMissing} · <span class="text-amber-400">нет данных — введите вручную</span>{/if}
				</p>
			</fieldset>
		{/if}

		<!-- Кто оплатил -->
		<fieldset class="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
			<legend class="px-2 text-sm font-medium text-slate-300">КТО ОПЛАТИЛ СЧЕТ?</legend>
			<div class="mb-2 flex gap-4 text-sm">
				<label class="flex cursor-pointer items-center gap-2 text-slate-300">
					<input type="radio" bind:group={singlePayer} value={true} class="accent-indigo-500" />
					Один человек
				</label>
				<label class="flex cursor-pointer items-center gap-2 text-slate-300">
					<input type="radio" bind:group={singlePayer} value={false} class="accent-indigo-500" />
					Несколько человек
				</label>
			</div>

			{#if singlePayer}
				<select
					class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 outline-none focus:border-brand-500"
					bind:value={singlePayerId}
				>
					{#each event.participants as p}
						<option value={p.id}>{p.name}</option>
					{/each}
				</select>
			{:else}
				<div class="flex flex-col gap-1.5">
					{#each event.participants as p}
						{@const st = payerState[p.id]}
						{@const paid = st?.cents ?? 0}
						<div class="flex items-center gap-3">
							<label class="flex w-44 shrink-0 cursor-pointer items-center gap-2 text-sm text-slate-300">
								<input
									type="checkbox"
									class="size-4 accent-indigo-500"
									checked={st?.enabled ?? false}
									onchange={(e) => {
										payerState[p.id] = { enabled: e.currentTarget.checked, cents: paid };
									}}
								/>
								<Avatar name={p.name} color={p.avatarColor} size="sm" />
								<span class="truncate">{p.name}</span>
							</label>
							<div class="w-36 shrink-0">
								<MoneyInput
									value={paid}
									compact
									disabled={!st?.enabled}
									onchange={(c) => {
										payerState[p.id] = { enabled: st?.enabled ?? false, cents: c };
									}}
								/>
							</div>
							<span class="text-sm text-slate-500">{CURRENCY_SYMBOLS[currency] ?? currency}</span>
						</div>
					{/each}
				</div>
				<div class="mt-2 flex items-center justify-between text-sm">
					<span class="text-slate-400">Сумма плательщиков</span>
					<span class={payerOk ? 'font-semibold text-emerald-400' : 'font-semibold text-red-400'}>
						{formatCentsShort(payerSum, currency)} / {formatCentsShort(totalCents, currency)}
						{payerOk ? ' ✓' : ' ✗'}
					</span>
				</div>
			{/if}
		</fieldset>

		<!-- Сплит -->
		<fieldset class="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
			<legend class="px-2 text-sm font-medium text-slate-300">МЕЖДУ КЕМ ДЕЛИТЬ?</legend>
			<div class="mb-3 grid grid-cols-4 gap-1 rounded-lg bg-slate-900 p-1 text-center text-xs">
				{#each splitMethods as m}
					<button
						type="button"
						class={`rounded-md px-1 py-1.5 transition ${
							splitMethod === m.id ? 'bg-brand-600 font-semibold text-white' : 'text-slate-400 hover:text-slate-200'
						}`}
						onclick={() => {
							splitMethod = m.id;
							onMethodChange();
						}}
					>
						{m.label}
					</button>
				{/each}
			</div>

			<label class="mb-1 flex cursor-pointer items-center gap-2 text-sm text-slate-300">
				<input
					type="checkbox"
					class="size-4 accent-indigo-500"
					checked={event.participants.length > 0 && splitIds.length === event.participants.length}
					onchange={(e) => onSplitToggle(event.participants.map((p) => p.id), e.currentTarget.checked)}
				/>
				Выбрать всех ({event.participants.length})
			</label>

			<div class="flex flex-col gap-1">
				{#each event.participants as p}
					{@const detail = splitDetails.find((d) => d.participantId === p.id)}
					{@const isPayer = activePayers.some((x) => x.participantId === p.id)}
					<div class="flex items-center gap-3 rounded-lg px-1 py-1.5">
						<label class="flex w-44 shrink-0 cursor-pointer items-center gap-2 text-sm text-slate-300">
							<input
								type="checkbox"
								class="size-4 accent-indigo-500"
								checked={splitChecked[p.id] ?? false}
								onchange={(e) => onSplitToggle([p.id], e.currentTarget.checked)}
							/>
							<Avatar name={p.name} color={p.avatarColor} size="sm" />
							<span class="truncate">
								{p.name}
								{#if isPayer}
									<span class="ml-1 rounded bg-emerald-500/15 px-1 py-0.5 text-[10px] font-medium text-emerald-400">оплатил</span>
								{/if}
							</span>
						</label>
						{#if detail && splitMethod !== 'EQUAL'}
							<input
								type="text"
								inputmode="decimal"
								class="w-24 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-right text-sm text-slate-100 outline-none focus:border-brand-500"
								placeholder={splitMethod === 'EXACT_AMOUNT' ? '0.00' : splitMethod === 'PERCENTAGE' ? '%100' : '1'}
								disabled={!splitChecked[p.id]}
								bind:value={shareInputs[p.id]}
							/>
						{/if}
						<div class="ml-auto text-right text-sm tabular-nums">
							<span class={detail ? 'text-slate-300' : 'text-slate-600'}>
								{detail && !Number.isNaN(totalCents) ? `${splitShareLabel} ${detail.share}` : splitShareLabel}
							</span>
							<div class="text-xs tabular-nums text-slate-500">
								{detail && !Number.isNaN(totalCents) ? formatCentsShort(detail.computedAmountCents, currency) : '—'}
							</div>
						</div>
					</div>
				{/each}
			</div>
		</fieldset>

		{#if problems.length > 0}
			<ul class="flex flex-col gap-1 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
				{#each problems as pr}
					<li class="flex items-start gap-2">
						<ShieldAlert class="mt-0.5 size-4 shrink-0" />
						<span>{pr}</span>
					</li>
				{/each}
			</ul>
		{/if}

		<div class="flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
			<button
				type="button"
				class="rounded-lg px-4 py-2 text-sm font-medium text-slate-300 transition hover:text-slate-100"
				onclick={onclose}
			>
				Отмена
			</button>
			<button
				type="submit"
				class="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
				disabled={!canSave}
			>
				{expense ? 'Сохранить' : 'Сохранить расход'}
			</button>
		</div>
	</form>
</Modal>