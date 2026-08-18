<script lang="ts">
	import { ArrowRight, Fingerprint, Globe2, Layers, Link2, Plus, Sparkles, Trash2, Users, Wallet, BarChart3, Printer, Undo2, HardDriveDownload, ShieldCheck } from '@lucide/svelte';
	import { ALL_CURRENCIES, CURRENCY_NAMES, formatCentsShort } from '$lib/core/money';
	import { store } from '$lib/state/events.svelte';
	import { computeBalances, totalSpentCents } from '$lib/core/balanced';
	import { eventFromShareHash } from '$lib/serialize';
	import { createDemoEvent } from '$lib/demo';

	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	let title = $state('');
	let baseCurrency = $state('RUB' as (typeof ALL_CURRENCIES)[number]);
	let creating = $state(false);
	let error = $state('');

	const events = $derived(store.list());

	onMount(async () => {
		await store.init();
		// Чужая ссылка /?e=<hash> — подхватываем событие по-новому (корневой маршрут работает на GitHub Pages)
		const e = page.url.searchParams.get('e');
		if (e) {
			const ev = eventFromShareHash(e);
			if (ev) {
				await store.upsert(ev);
				goto(`/event/${ev.id}`, { replaceState: true });
				return;
			}
		}
		// Демо-режим из промо-материалов
		if (page.url.searchParams.has('demo')) {
			const ev = await store.upsert(createDemoEvent());
			goto(`/event/${ev.id}`, { replaceState: true });
		}
	});

	async function openDemo() {
		const ev = await store.upsert(createDemoEvent());
		goto(`/event/${ev.id}`);
	}

	async function create() {
		if (creating) return;
		creating = true;
		error = '';
		try {
			const ev = await store.create(title, baseCurrency);
			goto(`/event/${ev.id}`);
		} catch {
			error = 'Не удалось создать событие.';
		} finally {
			creating = false;
		}
	}

	async function remove(evId: string) {
		if (!confirm('Удалить событие безвозвратно? Все данные хранятся только на этом устройстве.')) return;
		const ev = store.events[evId];
		if (ev) await store.remove(ev);
	}

	async function copyLink(evId: string) {
		const ev = store.events[evId];
		if (!ev) return;
		const { shareUrl } = await import('$lib/serialize');
		try {
			await navigator.clipboard.writeText(shareUrl(ev));
		} catch {
			/* noop */
		}
	}
</script>

<svelte:head>
	<title>SplitFlow Pro — расчет совместных трат и долгов</title>
</svelte:head>

<div class="flex flex-col gap-8 pt-6 sm:pt-10">
	<header class="flex flex-col items-center gap-4 text-center">
		<div class="flex items-center gap-2 text-sm text-slate-400">
			<Fingerprint class="size-4" />
			Zero-Backend · Все данные остаются на вашем устройстве
		</div>
		<h1 class="text-4xl font-extrabold tracking-tight text-slate-50 sm:text-5xl">
			SplitFlow <span class="bg-gradient-to-r from-indigo-400 to-violet-400 bg-clip-text text-transparent">Pro</span>
		</h1>
		<p class="max-w-xl text-slate-400">
			Сведите балансы поездки, разделите чеки до копейки и получите оптимизированные переводы — без
			регистрации и отправки данных на сервер.
		</p>
	</header>

	<form
		class="mx-auto w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/50 p-5 shadow-xl shadow-black/20"
		onsubmit={(e) => {
			e.preventDefault();
			create();
		}}
	>
		<h2 class="mb-3 flex items-center gap-2 font-semibold text-slate-100">
			<Plus class="size-5 text-brand-400" /> Новое событие
		</h2>
		<label class="mb-3 block">
			<span class="mb-1 block text-sm text-slate-300">Название</span>
			<input
				type="text"
				class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
				placeholder="Поездка на Алтай 2026"
				bind:value={title}
			/>
		</label>
		<div class="flex gap-3">
			<label class="block grow">
				<span class="mb-1 block text-sm text-slate-300">Базовая валюта</span>
				<select
					class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100 outline-none focus:border-brand-500"
					bind:value={baseCurrency}
				>
					{#each ALL_CURRENCIES as code}
						<option value={code}>
							{code} — {CURRENCY_NAMES[code]}
						</option>
					{/each}
				</select>
			</label>
			<button
				type="submit"
				class="mt-6 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-6 py-2.5 font-semibold text-white transition hover:bg-brand-700 disabled:opacity-50"
				disabled={creating}
			>
				{creating ? 'Создание…' : 'Создать'}
				<ArrowRight class="size-4" />
			</button>
		</div>
		{#if error}
			<p class="mt-2 text-sm text-red-400">{error}</p>
		{/if}
	</form>

	{#if events.length === 0}
		<div class="mx-auto w-full max-w-5xl">
			<button
				class="group mx-auto flex w-full max-w-2xl items-center gap-4 rounded-2xl border border-dashed border-brand-500/40 bg-brand-500/5 p-5 text-left transition hover:border-brand-400 hover:bg-brand-500/10"
				onclick={openDemo}
			>
				<div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-lg shadow-brand-500/30">
					<Sparkles class="size-5" />
				</div>
				<div>
					<div class="font-semibold text-slate-100">Посмотреть живое демо «Поездка на Алтай»</div>
					<div class="text-sm text-slate-400">
						4 участника · 7 чеков · 2 валюты · оптимизированные переводы — попробуйте за 30 секунд
					</div>
				</div>
				<ArrowRight class="ml-auto size-5 shrink-0 text-brand-500 transition group-hover:translate-x-1" />
			</button>

			<div class="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				<div class="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
					<BarChart3 class="mb-2 size-5 text-brand-400" />
					<div class="font-semibold text-slate-100">Аналитика трат</div>
					<div class="mt-1 text-sm text-slate-400">Диаграммы по категориям, дням и рейтинг плательщиков</div>
				</div>
				<div class="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
					<Undo2 class="mb-2 size-5 text-brand-400" />
					<div class="font-semibold text-slate-100">Отмена действий</div>
					<div class="mt-1 text-sm text-slate-400">Ctrl+Z отменит последний чек, участника или правку</div>
				</div>
				<div class="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
					<Printer class="mb-2 size-5 text-brand-400" />
					<div class="font-semibold text-slate-100">PDF-отчёт</div>
					<div class="mt-1 text-sm text-slate-400">Полный отчёт с балансами — печать или «Сохранить как PDF»</div>
				</div>
				<div class="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
					<ShieldCheck class="mb-2 size-5 text-brand-400" />
					<div class="font-semibold text-slate-100">Данные — только ваши</div>
					<div class="mt-1 text-sm text-slate-400">Локальное хранилище браузера. Ноль серверов, ноль регистрации</div>
				</div>
				<div class="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
					<HardDriveDownload class="mb-2 size-5 text-brand-400" />
					<div class="font-semibold text-slate-100">Офлайн и экспорт</div>
					<div class="mt-1 text-sm text-slate-400">Работает без сети, бэкап в один клик через .splitflow</div>
				</div>
				<div class="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
					<Link2 class="mb-2 size-5 text-brand-400" />
					<div class="font-semibold text-slate-100">Шеринг ссылкой</div>
					<div class="mt-1 text-sm text-slate-400">Сжатая ссылка с состоянием события — открой на любом устройстве</div>
				</div>
			</div>
		</div>
	{/if}

	{#if events.length > 0}
		<section>
			<h2 class="mb-3 flex items-center gap-2 text-lg font-semibold text-slate-100">
				<Wallet class="size-5 text-brand-400" />
				Мои события
				<span class="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-normal text-slate-400">{events.length}</span>
			</h2>
			<div class="grid gap-3 sm:grid-cols-2">
				{#each events as ev}
					{@const spent = totalSpentCents(ev)}
					<div class="group flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-4 transition hover:border-slate-600">
						<button
							class="flex min-w-0 gap-3 text-left"
							onclick={() => goto(`/event/${ev.id}`)}
						>
							<div class="grow">
								<div class="truncate font-semibold text-slate-100">{ev.title}</div>
								<div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
									<span class="inline-flex items-center gap-1">
										<Users class="size-3.5" /> {ev.participants.length}
									</span>
									<span class="inline-flex items-center gap-1">
										<Layers class="size-3.5" /> {ev.expenses.length} расходов
									</span>
									<span class="inline-flex items-center gap-1">
										<Globe2 class="size-3.5" /> {ev.baseCurrency}
									</span>
								</div>
							</div>
							<div class="text-right">
								<div class="font-bold tabular-nums text-slate-100">{formatCentsShort(spent, ev.baseCurrency)}</div>
								<div class="text-xs text-slate-500">{new Date(ev.updatedAt).toLocaleDateString('ru-RU')}</div>
							</div>
						</button>
						<div class="flex items-center gap-2 border-t border-slate-800 pt-2.5">
							<button
								class="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-700"
								onclick={() => goto(`/event/${ev.id}`)}
							>
								Открыть <ArrowRight class="size-3.5" />
							</button>
							<button
								class="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-500"
								onclick={() => copyLink(ev.id)}
							>
								<Link2 class="size-3.5" /> Ссылка
							</button>
							<button
								class="ml-auto rounded-lg p-1.5 text-slate-500 transition hover:text-red-400"
								onclick={() => remove(ev.id)}
								aria-label="Удалить событие"
							>
								<Trash2 class="size-4" />
							</button>
						</div>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<footer class="flex items-center justify-center gap-2 text-center text-xs text-slate-600">
		<Sparkles class="size-3.5" />
		Работает офлайн · Шеринг через сжатые ссылки LZ-String · Данные не покидают устройство
	</footer>
</div>