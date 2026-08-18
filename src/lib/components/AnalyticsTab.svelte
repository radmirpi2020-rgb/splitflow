<script lang="ts">
	import { CATEGORIES } from '$lib/categories';
	import { expenseBaseCents } from '$lib/core/balanced';
	import { formatCentsShort, formatFullDate } from '$lib/core/money';
	import type { EventState } from '$lib/types';
	import { ArrowUpRight, CalendarRange, ChartPie, Trophy, Wallet } from '@lucide/svelte';

	let { event }: { event: EventState } = $props();

	// ---------- Сборка аналитики ----------
	const byCategory = $derived.by(() => {
		const map = new Map<string, number>();
		for (const e of event.expenses) {
			map.set(e.categoryId, (map.get(e.categoryId) ?? 0) + expenseBaseCents(e, event.baseCurrency));
		}
		return [...map.entries()].sort((a, b) => b[1] - a[1]);
	});

	const byDay = $derived.by(() => {
		const map = new Map<string, number>();
		for (const e of event.expenses) {
			const day = e.date.slice(0, 10);
			map.set(day, (map.get(day) ?? 0) + expenseBaseCents(e, event.baseCurrency));
		}
		return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-14);
	});

	const byPayer = $derived.by(() => {
		const map = new Map<string, number>();
		for (const e of event.expenses) {
			for (const p of e.payers) {
				map.set(p.participantId, (map.get(p.participantId) ?? 0) + expenseBaseCents(e, event.baseCurrency));
			}
		}
		return [...map.entries()].sort((a, b) => b[1] - a[1]);
	});

	const total = $derived(byCategory.reduce((a, [, v]) => a + v, 0));

	const days = $derived.by(() => {
		if (event.expenses.length === 0) return 0;
		const dates = event.expenses.map((e) => e.date.slice(0, 10)).sort();
		return Math.max(1, Math.round((+new Date(dates[dates.length - 1]) - +new Date(dates[0])) / 86_400_000) + 1);
	});

	const avgPerDay = $derived(total / Math.max(days, 1));
	const avgPerPerson = $derived(total / Math.max(event.participants.length, 1));
	const currencies = $derived.by(() => {
		const map = new Map<string, { count: number; baseCents: number }>();
		for (const e of event.expenses) {
			const cur = map.get(e.currency) ?? { count: 0, baseCents: 0 };
			cur.count += 1;
			cur.baseCents += expenseBaseCents(e, event.baseCurrency);
			map.set(e.currency, cur);
		}
		return [...map.entries()];
	});

	const name = (id: string) => event.participants.find((p) => p.id === id)?.name ?? '?';

	const categoryColor = (id: string) => CATEGORIES.find((c) => c.id === id)?.color ?? '#94a3b8';

	// ---------- SVG doughnut (pathLength=100 → доли без тригонометрии) ----------
	const DONUT_SIZE = 180;
	const donutSegments = $derived.by(() => {
		const segments: { pct: number; color: string; offset: number }[] = [];
		let offset = 0;
		for (const [id, cents] of byCategory) {
			const pct = total > 0 ? (cents / total) * 100 : 0;
			if (pct <= 0) continue;
			segments.push({ pct, color: categoryColor(id), offset });
			offset += pct;
		}
		return segments;
	});

	const maxDay = $derived(Math.max(...byDay.map(([, v]) => v), 1));
	const maxPayer = $derived(Math.max(...byPayer.map(([, v]) => v), 1));
</script>

<div class="flex flex-col gap-5">
	{#if event.expenses.length === 0}
		<div class="rounded-xl border border-dashed border-slate-700 p-8 text-center text-slate-400">
			Добавьте расходы — и здесь появятся графики структуры трат.
		</div>
	{:else}
		<!-- KPI -->
		<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
			<div class="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
				<div class="flex items-center gap-1.5 text-xs text-slate-400">
					<Wallet class="size-3.5" /> Всего потрачено
				</div>
				<div class="mt-1 text-lg font-bold tabular-nums text-slate-100">
					{formatCentsShort(total, event.baseCurrency)}
				</div>
			</div>
			<div class="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
				<div class="flex items-center gap-1.5 text-xs text-slate-400">
					<ChartPie class="size-3.5" /> На человека
				</div>
				<div class="mt-1 text-lg font-bold tabular-nums text-slate-100">
					{formatCentsShort(avgPerPerson, event.baseCurrency)}
				</div>
			</div>
			<div class="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
				<div class="flex items-center gap-1.5 text-xs text-slate-400">
					<CalendarRange class="size-3.5" /> В день (за {days} дн.)
				</div>
				<div class="mt-1 text-lg font-bold tabular-nums text-slate-100">
					{formatCentsShort(avgPerDay, event.baseCurrency)}
				</div>
			</div>
			<div class="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
				<div class="flex items-center gap-1.5 text-xs text-slate-400">
					<span class="size-3.5"></span> Чеков
				</div>
				<div class="mt-1 text-lg font-bold text-slate-100">{event.expenses.length}</div>
			</div>
		</div>

		<div class="grid gap-4 lg:grid-cols-2">
			<!-- Категории: doughnut -->
			<section class="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
				<h3 class="mb-3 text-sm font-semibold text-slate-200">Структура расходов по категориям</h3>
				<div class="flex items-center gap-4">
					<svg viewBox="0 0 {DONUT_SIZE} {DONUT_SIZE}" class="size-40 shrink-0 -rotate-90">
						<circle
							class="stroke-slate-800"
							cx={DONUT_SIZE / 2}
							cy={DONUT_SIZE / 2}
							r="42%"
							pathLength="100"
							stroke-width="22"
							fill="none"
						/>
						{#each donutSegments as s}
							<circle
								cx={DONUT_SIZE / 2}
								cy={DONUT_SIZE / 2}
								r="42%"
								pathLength="100"
								stroke={s.color}
								stroke-width="22"
								fill="none"
								stroke-dasharray={`${s.pct} ${100 - s.pct}`}
								stroke-dashoffset={-s.offset}
							/>
						{/each}
					</svg>
					<ul class="min-w-0 grow space-y-1.5">
						{#each byCategory as [id, cents]}
							{@const cat = CATEGORIES.find((c) => c.id === id)}
							<li class="flex items-center gap-2 text-sm">
								<span class="size-2.5 shrink-0 rounded-full" style:background-color={categoryColor(id)}></span>
								<span class="truncate text-slate-300">{cat?.label ?? id}</span>
								<span class="ml-auto shrink-0 tabular-nums text-slate-200">{formatCentsShort(cents, event.baseCurrency)}</span>
								<span class="w-10 shrink-0 text-right text-xs tabular-nums text-slate-500">
									{total > 0 ? Math.round((cents / total) * 100) : 0}%
								</span>
							</li>
						{/each}
					</ul>
				</div>
			</section>

			<!-- Спонсоры -->
			<section class="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
				<h3 class="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-200">
					<Trophy class="size-4 text-amber-400" /> Рейтинг спонсоров поездки
				</h3>
				<div class="flex flex-col gap-2">
					{#each byPayer as [pid, cents]}
						<div>
							<div class="mb-1 flex items-center justify-between text-sm">
								<span class="text-slate-300">{name(pid)}</span>
								<span class="tabular-nums text-slate-200">{formatCentsShort(cents, event.baseCurrency)}</span>
							</div>
							<div class="h-2 overflow-hidden rounded-full bg-slate-800">
								<div
									class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
									style:width={`${Math.max((cents / maxPayer) * 100, 4)}%`}
								></div>
							</div>
						</div>
					{/each}
				</div>
				{#if currencies.length > 1}
					<div class="mt-4 border-t border-slate-800 pt-3 text-xs text-slate-400">
						Валюта трат:
						{#each currencies as [code, info]}
							<span class="ml-2 inline-flex items-center gap-1">
								<span class="rounded bg-slate-800 px-1.5 py-0.5">{code} ×{info.count}</span>
								<span class="tabular-nums">({formatCentsShort(info.baseCents, event.baseCurrency)})</span>
							</span>
						{/each}
					</div>
				{/if}
			</section>
		</div>

		<!-- График по дням -->
		<section class="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
			<h3 class="mb-3 text-sm font-semibold text-slate-200">Расходы по дням (последние {byDay.length})</h3>
			<div class="flex h-36 items-end gap-1.5">
				{#each byDay as [day, cents]}
					<div class="group relative flex h-full min-w-0 grow flex-col items-center justify-end">
						<div
							class="w-full rounded-t bg-gradient-to-t from-brand-600 to-indigo-400 transition group-hover:from-brand-500"
							style:height={`${Math.max((cents / maxDay) * 100, 3)}%`}
						></div>
						<div class="mt-1 w-full truncate text-center text-[10px] tabular-nums text-slate-500">
							{day.slice(8, 10)}.{day.slice(5, 7)}
						</div>
						<div class="pointer-events-none absolute -top-9 z-10 hidden whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs shadow-xl group-hover:block">
							{formatFullDate(day)}: {formatCentsShort(cents, event.baseCurrency)}
						</div>
					</div>
				{/each}
			</div>
		</section>

		<p class="flex items-center gap-1.5 text-xs text-slate-500">
			<ArrowUpRight class="size-3.5" />
			Все суммы пересчитаны в базовую валюту {event.baseCurrency} по курсам чеков.
		</p>
	{/if}
</div>