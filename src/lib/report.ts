import { CATEGORIES } from '$lib/categories';
import { computeBalances, computeTransfers, expenseBaseCents, totalSpentCents } from '$lib/core/balanced';
import { formatCentsShort } from '$lib/core/money';
import type { EventState } from '$lib/types';

/**
 * Печатный PDF-отчёт v1.9: собранный на клиенте HTML c print-CSS
 * (без pdfmake, который требует npm-зависимость и сеть).
 * Открывает новое окно с отчетом и диалогом печати «Сохранить как PDF».
 */
export function printReport(event: EventState) {
	const w = window.open('', '_blank', 'width=900,height=700');
	if (!w) {
		alert('Разрешите всплывающие окна для сайта, чтобы открыть отчёт.');
		return;
	}
	const html = buildReportHtml(event);
	w.document.open();
	w.document.write(html);
	w.document.close();
	setTimeout(() => w.print(), 600);
}

function esc(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildReportHtml(ev: EventState): string {
	const balances = computeBalances(ev);
	const transfers = computeTransfers(ev, balances);
	const total = totalSpentCents(ev);
	const name = (id: string) => ev.participants.find((p) => p.id === id)?.name ?? '?';
	const cat = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;
	const cur = ev.baseCurrency;

	const expenseRows = [...ev.expenses]
		.sort((a, b) => a.date.localeCompare(b.date))
		.map(
			(e) => `<tr>
				<td>${esc(new Date(e.date).toLocaleDateString('ru-RU'))}</td>
				<td>${esc(e.title)}</td>
				<td>${esc(cat(e.categoryId))}</td>
				<td>${esc(e.payers.map((p) => name(p.participantId)).join(', '))}</td>
				<td class="num">${formatCentsShort(e.totalAmountCents, e.currency)}</td>
				<td class="num">${e.currency === cur ? '—' : formatCentsShort(expenseBaseCents(e, cur), cur)}</td>
			</tr>`
		)
		.join('');

	const balanceRows = [...balances.values()]
		.sort((a, b) => b.netCents - a.netCents)
		.map(
			(b) => `<tr>
				<td>${esc(name(b.participantId))}</td>
				<td class="num">${formatCentsShort(b.paidCents, cur)}</td>
				<td class="num">${formatCentsShort(b.consumedCents, cur)}</td>
				<td class="num ${b.netCents >= 0 ? 'plus' : 'minus'}">${b.netCents >= 0 ? '+' : '−'}${formatCentsShort(Math.abs(b.netCents), cur)}</td>
			</tr>`
		)
		.join('');

	const transferRows = transfers.length
		? transfers
				.map(
					(t, i) => `<tr>
						<td class="num">${i + 1}</td>
						<td>${esc(name(t.fromId))} → ${esc(name(t.toId))}</td>
						<td class="num strong">${formatCentsShort(t.amountCents, cur)}</td>
					</tr>`
				)
				.join('')
		: '<tr><td colspan="3" class="muted">Балансы сведены — переводы не требуются</td></tr>';

	const catRows = [...byCategory(ev)]
		.map(
			([id, cents]) => `<tr>
				<td>${esc(cat(id))}</td>
				<td class="num">${formatCentsShort(cents, cur)}</td>
				<td class="num">${total > 0 ? Math.round((cents / total) * 100) : 0}%</td>
			</tr>`
		)
		.join('');

	const dateStr = new Date().toLocaleDateString('ru-RU');

	return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>${esc(ev.title)} — отчёт SplitFlow Pro</title>
<style>
	@page { size: A4 portrait; margin: 14mm 12mm; }
	* { box-sizing: border-box; }
	body { font: 13px/1.45 'Segoe UI', Arial, sans-serif; color: #1e293b; margin: 0; }
	header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 3px solid #4f46e5; padding-bottom: 8px; margin-bottom: 14px; }
	h1 { font-size: 20px; margin: 0; color: #0f172a; }
	.meta { color: #64748b; font-size: 12px; margin-top: 4px; }
	h2 { font-size: 14px; color: #4f46e5; margin: 18px 0 6px; text-transform: uppercase; letter-spacing: 0.4px; }
	table { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
	th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; vertical-align: top; }
	th { background: #eef2ff; font-weight: 600; font-size: 12px; }
	td.num { text-align: right; white-space: nowrap; }
	.strong { font-weight: 700; }
	.plus { color: #047857; font-weight: 600; }
	.minus { color: #b91c1c; font-weight: 600; }
	.muted { color: #64748b; }
	footer { margin-top: 18px; color: #94a3b8; font-size: 11px; border-top: 1px solid #e2e8f0; padding-top: 8px; }
	.kpi { display: flex; gap: 8px; }
	.kpi div { flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; }
	.kpi .v { font-weight: 700; font-size: 15px; color: #0f172a; }
	.kpi .l { font-size: 11px; color: #64748b; }
	@media print { .no-print { display: none; } }
</style>
</head>
<body>
<header>
	<div>
		<h1>${esc(ev.title)}</h1>
		<div class="meta">Отчёт сформирован ${dateStr} · Базовая валюта: ${cur} · Участников: ${ev.participants.length} · Чеков: ${ev.expenses.length}</div>
	</div>
	<div class="no-print" style="font-size:12px">SplitFlow Pro — расчет совместных трат</div>
</header>

<div class="kpi">
	<div><div class="l">Всего расходов</div><div class="v">${formatCentsShort(total, cur)}</div></div>
	<div><div class="l">Переводов к закрытию</div><div class="v">${transfers.length}</div></div>
	<div><div class="l">Средний чек на человека</div><div class="v">${formatCentsShort(total / Math.max(ev.participants.length, 1), cur)}</div></div>
</div>

<h2>Итоговые переводы (Min-Cash-Flow)</h2>
<table>
	<thead><tr><th>#</th><th>Кто → Кому</th><th>Сумма</th></tr></thead>
	<tbody>${transferRows}</tbody>
</table>

<h2>Нетто-балансы</h2>
<table>
	<thead><tr><th>Участник</th><th>Оплатил</th><th>Потребил</th><th>Баланс</th></tr></thead>
	<tbody>${balanceRows}</tbody>
</table>

<h2>Все чеки</h2>
<table>
	<thead><tr><th>Дата</th><th>Наименование</th><th>Категория</th><th>Плательщик(и)</th><th>Сумма</th><th>В ${cur}</th></tr></thead>
	<tbody>${expenseRows}</tbody>
</table>

<h2>Структура по категориям</h2>
<table>
	<thead><tr><th>Категория</th><th>Сумма</th><th>Доля</th></tr></thead>
	<tbody>${catRows}</tbody>
</table>

<footer>
	Отчёт сгенерирован локально в браузере — данные не покидали устройство. SplitFlow Pro · zero-backend
</footer>
</body>
</html>`;
}

function byCategory(ev: EventState): [string, number][] {
	const map = new Map<string, number>();
	for (const e of ev.expenses) {
		map.set(e.categoryId, (map.get(e.categoryId) ?? 0) + expenseBaseCents(e, ev.baseCurrency));
	}
	return [...map.entries()].sort((a, b) => b[1] - a[1]);
}