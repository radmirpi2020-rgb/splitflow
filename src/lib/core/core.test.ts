import { describe, expect, it } from 'vitest';
import { allocateByWeights, centsFromString, formatMoney } from './money';
import { computeSplit, validateSplit } from './split';
import { computeBalances, computeTransfers } from './balanced';
import { newEvent, newParticipant, type EventState } from '$lib/types';

describe('Деньги в копейках', () => {
	it('парсит сумму с запятой и точкой', () => {
		expect(centsFromString('12 800,00')).toBe(1280000);
		expect(centsFromString('333.33')).toBe(33333);
		expect(centsFromString('1000')).toBe(100000);
		expect(centsFromString('0.01')).toBe(1);
		expect(Number.isNaN(centsFromString('abc'))).toBe(true);
	});

	it('форматирует без float-погрешностей', () => {
		expect(formatMoney(33333, 'RUB')).toBe('333,33 ₽');
		expect(formatMoney(1, 'USD')).toBe('0,01 $');
	});
});

describe('Penny-Perfect Split (квант: копейка)', () => {
	it('делит 1000 ₽ на 3 участников без остатка', () => {
		const allocated = allocateByWeights([1, 1, 1], 100000);
		expect(allocated.reduce((a, b) => a + b, 0)).toBe(100000);
		expect(allocated).toEqual([33334, 33333, 33333]);
	});

	it('сумма долей строго равна total для случайных весов', () => {
		for (let i = 0; i < 1000; i++) {
			const n = 2 + Math.floor(Math.random() * 7);
			const weights = Array.from({ length: n }, () => Math.random() * 10);
			const total = Math.floor(Math.random() * 10_000_000);
			const out = allocateByWeights(weights, total);
			expect(out.length).toBe(n);
			expect(out.reduce((a, b) => a + b, 0)).toBe(total);
			expect(out.every((x) => x >= 0)).toBe(true);
		}
	});

	it('проценты: 33.33 + 33.33 + 33.34 = 100.00', () => {
		const splits = computeSplit({
			totalCents: 99999,
			method: 'PERCENTAGE',
			participantIds: ['a', 'b', 'c'],
			shares: { a: 33.33, b: 33.33, c: 33.34 }
		});
		const sum = splits.reduce((a, s) => a + s.computedAmountCents, 0);
		expect(sum).toBe(99999);
	});
});

describe('Min-Cash-Flow', () => {
	function makeEvent(): EventState {
		const ev = newEvent('Тест', 'RUB');
		for (const name of ['Антон', 'Денис', 'Лена', 'Олег']) {
			ev.participants.push(newParticipant(name));
		}
		return ev;
	}

	it('схлопывает полный граф 4 человек до <= 3 переводов и сохраняет нетто', () => {
		const ev = makeEvent();
		const [a, d, l, o] = ev.participants;
		// Антон и Денис заплатили за всех поровну: 42000 и 36000, Лена 6500, Олег 0
		const add = (total: number, payerId: string) => {
			ev.expenses.push({
				id: crypto.randomUUID(),
				title: 'трата',
				categoryId: 'other',
				date: new Date().toISOString(),
				currency: 'RUB',
				exchangeRate: 1,
				conversionFeePercent: 0,
				totalAmountCents: total,
				payers: [{ participantId: payerId, amountCents: total }],
				splitMethod: 'EQUAL',
				splits: ev.participants.map((p) => ({
					participantId: p.id,
					share: 1,
					computedAmountCents: Math.floor(total / 4)
				}))
			});
		};
		// ручная поправка последнего сплита до точной суммы
		const fixLast = () => {
			const e = ev.expenses[ev.expenses.length - 1];
			const sum = e.splits.reduce((a, s) => a + s.computedAmountCents, 0);
			e.splits[0].computedAmountCents += e.totalAmountCents - sum;
		};
		add(4_200_000, a.id);
		fixLast();
		add(3_600_000, d.id);
		fixLast();
		add(650_000, l.id);
		fixLast();

		const balances = computeBalances(ev);
		const netSum = [...balances.values()].reduce((s, b) => s + b.netCents, 0);
		expect(netSum).toBe(0);

		const transfers = computeTransfers(ev, balances);
		expect(transfers.length).toBeLessThanOrEqual(3);
		const expected = balances.get(a.id)!.netCents;
		const received = transfers
			.filter((t) => t.toId === a.id)
			.reduce((s, t) => s + t.amountCents, 0);
		expect(received).toBe(expected);
	});

	it('инвариант нулевого нетто на 1000 случайных чеков', () => {
		for (let run = 0; run < 50; run++) {
			const ev = makeEvent();
			const ps = ev.participants;
			for (let i = 0; i < 20; i++) {
				const total = 1 + Math.floor(Math.random() * 500_000);
				const payer = ps[Math.floor(Math.random() * ps.length)];
				const shareN = 2 + Math.floor(Math.random() * 3);
				const ids = ps.slice(0, shareN).map((p) => p.id);
				const split = computeSplit({
					totalCents: total,
					method: 'EQUAL',
					participantIds: ids,
					shares: {}
				});
				ev.expenses.push({
					id: crypto.randomUUID(),
					title: 'чек',
					categoryId: 'other',
					date: new Date().toISOString(),
					currency: 'RUB',
					exchangeRate: 1,
					conversionFeePercent: 0,
					totalAmountCents: total,
					payers: [{ participantId: payer.id, amountCents: total }],
					splitMethod: 'EQUAL',
					splits: split
				});
			}
			const balances = computeBalances(ev);
			const netSum = [...balances.values()].reduce((s, b) => s + b.netCents, 0);
			expect(netSum).toBe(0);
			const transfers = computeTransfers(ev, balances);
			const nonZero = [...balances.values()].filter((b) => b.netCents !== 0).length;
			expect(transfers.length).toBeLessThanOrEqual(Math.max(nonZero - 1, 0));
		}
	});

	it('прямые возвраты (settlements) уменьшают количество переводов', () => {
		const ev = makeEvent();
		const [a, d, l, o] = ev.participants;
		ev.expenses.push({
			id: crypto.randomUUID(),
			title: 'аренда',
			categoryId: 'housing',
			date: new Date().toISOString(),
			currency: 'RUB',
			exchangeRate: 1,
			conversionFeePercent: 0,
			totalAmountCents: 4_000_000,
			payers: [{ participantId: a.id, amountCents: 4_000_000 }],
			splitMethod: 'EQUAL',
			splits: ev.participants.map((p) => ({
				participantId: p.id,
				share: 1,
				computedAmountCents: 1_000_000
			}))
		});
		const before = computeTransfers(ev);
		ev.settlements.push({
			id: crypto.randomUUID(),
			fromParticipantId: o.id,
			toParticipantId: a.id,
			amountCents: 1_000_000,
			currency: 'RUB',
			date: new Date().toISOString(),
			isConfirmed: true
		});
		const after = computeTransfers(ev);
		expect(after.length).toBeLessThan(before.length);
	});

	it('валидация EXACT_AMOUNT ловит расхождение', () => {
		const v = validateSplit({
			totalCents: 1000,
			method: 'EXACT_AMOUNT',
			participantIds: ['a', 'b'],
			shares: { a: 400, b: 500 }
		});
		expect(v.ok).toBe(false);
		const ok = validateSplit({
			totalCents: 1000,
			method: 'EXACT_AMOUNT',
			participantIds: ['a', 'b'],
			shares: { a: 500, b: 500 }
		});
		expect(ok.ok).toBe(true);
	});
});