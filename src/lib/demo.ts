import { newEvent, newParticipant, type EventState, type SplitDetail } from '$lib/types';

/** Демо-событие для CTA лендингов (?demo=1) — мгновенный пример расчёта. */
export function createDemoEvent(): EventState {
	const ev = newEvent('Поездка на Алтай 2026', 'RUB');
	ev.participants = [
		newParticipant('Антон', '#4F46E5'),
		newParticipant('Денис', '#0EA5E9'),
		newParticipant('Лена', '#EC4899'),
		newParticipant('Олег', '#F59E0B')
	];

	const splitAll = (total: number): SplitDetail[] => {
		const base = Math.floor(total / 4);
		const rem = total - base * 4;
		return ev.participants.map((p, i) => ({
			participantId: p.id,
			share: 1,
			computedAmountCents: base + (i < rem ? 1 : 0)
		}));
	};

	const add = (title: string, categoryId: 'transport' | 'food' | 'housing' | 'entertainment', total: number, payerId: string, payerPortions?: Record<string, number>, currency?: 'RUB' | 'EUR', rate?: number) => {
		const payers = payerPortions
			? Object.entries(payerPortions).map(([pid, amountCents]) => ({ participantId: pid, amountCents }))
			: [{ participantId: payerId, amountCents: total }];
		ev.expenses.push({
			id: crypto.randomUUID(),
			title,
			categoryId,
			date: new Date('2026-08-' + String(12 + ev.expenses.length).padStart(2, '0') + 'T12:00:00.000Z').toISOString(),
			currency: currency ?? 'RUB',
			exchangeRate: rate ?? 1,
			conversionFeePercent: 0,
			totalAmountCents: total,
			payers,
			splitMethod: 'EQUAL',
			splits: splitAll(total)
		});
	};

	add('Аренда домика', 'housing', 52_800_00, ev.participants[0].id);
	add('Ужин в ресторане «Скала»', 'food', 12_800_00, ev.participants[0].id, {
		[ev.participants[0].id]: 8_000_00,
		[ev.participants[1].id]: 4_800_00
	});
	add('Трансфер от Горно-Алтайска', 'transport', 12_900_00, ev.participants[1].id);
	add('Общий супермаркет', 'food', 8_600_00, ev.participants[1].id);
	add('Прокат снаряжения', 'transport', 7_900_00, ev.participants[0].id);
	add('Экскурсия к водопадам', 'entertainment', 12_000_00, ev.participants[2].id, undefined, 'EUR', 100);
	add('Кафе на трассе', 'food', 3_400_00, ev.participants[2].id);

	return ev;
}