import type { EventState, ExpenseItem, NetBalance, Transfer } from '$lib/types';
import { allocateByWeights } from '$lib/core/money';

/** Сумма расхода в копейках базовой валюты (курс × комиссия), единая точка конвертации. */
export function expenseBaseCents(e: ExpenseItem, baseCurrency: EventState['baseCurrency']): number {
	const feeFactor = 1 + (e.currency === baseCurrency ? 0 : e.conversionFeePercent / 100);
	return Math.round(e.totalAmountCents * e.exchangeRate * feeFactor);
}

/**
 * Нетто-балансы участников в базовой валюте события.
 * Все конвертации выполняются по фиксированному курсу расхода (exchangeRate)
 * с учетом комиссии карты (conversionFeePercent) через централизованный largest-remainder,
 * поэтому сумма Net строго равна нулю — инвариант Min-Cash-Flow не нарушается.
 */
export function computeBalances(event: EventState): Map<string, NetBalance> {
	const balances = new Map<string, NetBalance>();
	for (const p of event.participants) {
		balances.set(p.id, { participantId: p.id, paidCents: 0, consumedCents: 0, netCents: 0 });
	}

	for (const e of event.expenses) {
		const totalBase = expenseBaseCents(e, event.baseCurrency);
		if (totalBase === 0) continue;

		// Потребление: доли в валюте расхода масштабируются до суммарной базы
		const shareWeights = event.participants.map((p) => {
			const d = e.splits.find((s) => s.participantId === p.id);
			return d ? d.computedAmountCents : 0;
		});
		const consumedBase = allocateByWeights(shareWeights, totalBase);
		event.participants.forEach((p, i) => {
			balances.get(p.id)!.consumedCents += consumedBase[i];
		});

		// Фактическая оплата: те же копейки курса, распределенные по пайерам
		const payerWeights = event.participants.map((p) => {
			const pay = e.payers.find((x) => x.participantId === p.id);
			return pay ? pay.amountCents : 0;
		});
		const paidBase = allocateByWeights(payerWeights, totalBase);
		event.participants.forEach((p, i) => {
			balances.get(p.id)!.paidCents += paidBase[i];
		});
	}

	// Прямые возвраты наличными меняют чистое сальдо: должник «отдал» → его требование падает
	for (const s of event.settlements) {
		const from = balances.get(s.fromParticipantId);
		const to = balances.get(s.toParticipantId);
		if (from && to) {
			from.netCents += s.amountCents;
			to.netCents -= s.amountCents;
		}
	}

	for (const b of balances.values()) {
		b.netCents += b.paidCents - b.consumedCents;
	}
	return balances;
}

/**
 * Greedy Min-Cash-Flow: схлопывает граф взаимных долгов до <= n-1 переводов.
 * Debtors (|Net| по убыванию) ↔ Creditors (Net по убыванию), O(V log V).
 */
export function computeTransfers(event: EventState, balances?: Map<string, NetBalance>): Transfer[] {
	const net = balances ?? computeBalances(event);
	const transfers: Transfer[] = [];
	const debtors: { id: string; amount: number }[] = [];
	const creditors: { id: string; amount: number }[] = [];

	for (const b of net.values()) {
		if (b.netCents < 0) debtors.push({ id: b.participantId, amount: -b.netCents });
		else if (b.netCents > 0) creditors.push({ id: b.participantId, amount: b.netCents });
	}

	const pushBack = (
		q: { id: string; amount: number }[],
		item: { id: string; amount: number }
	) => {
		if (item.amount <= 0) return;
		let i = 0;
		while (i < q.length && q[i].amount >= item.amount) i++;
		q.splice(i, 0, item);
	};

	while (debtors.length > 0 && creditors.length > 0) {
		const d = debtors[0];
		const c = creditors[0];
		if (d.amount <= 0 || c.amount <= 0) break;
		const t = Math.min(d.amount, c.amount);
		transfers.push({ fromId: d.id, toId: c.id, amountCents: t });
		debtors.shift();
		creditors.shift();
		pushBack(debtors, { id: d.id, amount: d.amount - t });
		pushBack(creditors, { id: c.id, amount: c.amount - t });
	}
	return transfers;
}

export function totalSpentCents(event: EventState): number {
	let total = 0;
	for (const e of event.expenses) {
		total += expenseBaseCents(e, event.baseCurrency);
	}
	return total;
}