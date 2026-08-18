import type { ExpenseItem, Participant, SplitDetail } from '$lib/types';
import { allocateByWeights } from '$lib/core/money';

export interface SplitRequest {
	totalCents: number; // в валюте расхода
	method: ExpenseItem['splitMethod'];
	participantIds: string[]; // стабильный порядок: кто участвует в сплите
	shares: Record<string, number>; // значение по методу (1, точная сумма, %, доли)
}

export interface SplitValidation {
	ok: boolean;
	problems: string[];
}

/**
 * Вычисляет доли участников в ВАЛЮТЕ РАСХОДА.
 * Penny-Perfect: сумма computedAmountCents строго равна totalCents (без потери копеек).
 */
export function computeSplit(req: SplitRequest): SplitDetail[] {
	const ids = req.participantIds;
	if (ids.length === 0) return [];
	// Плательщики идут первыми — остаток копеек детерминированно уходит к ним
	const sorted = [...ids];

	if (req.method === 'EQUAL') {
		const allocated = allocateByWeights(ids.map(() => 1), req.totalCents);
		return ids.map((id, i) => ({ participantId: id, share: 1, computedAmountCents: allocated[i] }));
	}

	if (req.method === 'EXACT_AMOUNT') {
		const values = ids.map((id) => req.shares[id] ?? 0);
		const valuesCents = values.map((v) => Math.round(v));
		const sum = valuesCents.reduce((a, b) => a + b, 0);
		const diff = req.totalCents - sum;
		// Некратный остаток сверяется с первым участником (детерминированно), остальные — как введено
		const adjusted = [...valuesCents];
		if (adjusted.length > 0) adjusted[0] += diff;
		return ids.map((id, i) => ({
			participantId: id,
			share: values[i],
			computedAmountCents: adjusted[i]
		}));
	}

	// PERCENTAGE и SHARES — взвешенное распределение с largest remainder
	const values = ids.map((id) => req.shares[id] ?? 0);
	const allocated = allocateByWeights(values, req.totalCents);
	return ids.map((id, i) => ({
		participantId: id,
		share: values[i],
		computedAmountCents: allocated[i]
	}));
}

export function validateSplit(req: SplitRequest): SplitValidation {
	const problems: string[] = [];
	if (req.totalCents <= 0) problems.push('Сумма расхода должна быть больше нуля.');
	if (req.participantIds.length === 0) problems.push('Выберите хотя бы одного участника сплита.');
	const sum = req.participantIds.reduce((acc, id) => acc + (req.shares[id] ?? 0), 0);
	if (req.method === 'PERCENTAGE') {
		if (Math.abs(sum - 100) > 0.0001)
			problems.push(`Сумма процентов должна быть 100%, сейчас ${formatPct(sum)}%.`);
	}
	if (req.method === 'SHARES' && sum <= 0) {
		problems.push('Сумма долей должна быть больше нуля.');
	}
	if (req.method === 'EXACT_AMOUNT') {
		const sumCents = req.participantIds.reduce((acc, id) => acc + Math.round(req.shares[id] ?? 0), 0);
		if (sumCents !== req.totalCents)
			problems.push(
				`Точные суммы не сходятся с итогом: ${(sumCents / 100).toFixed(2).replace('.', ',')} ≠ ${(req.totalCents / 100).toFixed(2).replace('.', ',')} (расхождение ${(Math.abs(req.totalCents - sumCents) / 100).toFixed(2)}).`
			);
	}
	return { ok: problems.length === 0, problems };
}

function formatPct(v: number): string {
	return v.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

export function participantsByIds(ps: Participant[], ids: string[]): Participant[] {
	const map = new Map(ps.map((p) => [p.id, p]));
	return ids.map((id) => map.get(id)).filter((p): p is Participant => !!p);
}