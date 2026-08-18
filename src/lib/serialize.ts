import LZString from 'lz-string';
import type { EventState } from '$lib/types';
import { formatCentsShort, formatFullDate } from '$lib/core/money';
import { computeSplit } from '$lib/core/split';

export const URL_LIMIT = 1800; // лимит совместимости мессенджеров

/**
 * Ленивая сериализация: поля, которые можно пересчитать (computedAmountCents,
 * EQUAL-доли), не пишутся в ссылку — это вдвое ужимает URL-хеш.
 */
export function serializeEvent(ev: EventState): string {
	const expenses = ev.expenses.map((e) => ({
		id: e.id,
		title: e.title,
		categoryId: e.categoryId,
		date: e.date,
		currency: e.currency,
		exchangeRate: e.exchangeRate,
		conversionFeePercent: e.conversionFeePercent || 0,
		totalAmountCents: e.totalAmountCents,
		payers: e.payers,
		splitMethod: e.splitMethod,
		splits: e.splits.map((s) =>
			e.splitMethod === 'EQUAL'
				? s.participantId
				: { participantId: s.participantId, share: s.share }
		)
	}));
	return JSON.stringify({
		id: ev.id,
		title: ev.title,
		baseCurrency: ev.baseCurrency,
		createdAt: ev.createdAt,
		updatedAt: ev.updatedAt,
		version: ev.version,
		participants: ev.participants,
		settlements: ev.settlements.map((s) => ({
			id: s.id,
			fromParticipantId: s.fromParticipantId,
			toParticipantId: s.toParticipantId,
			amountCents: s.amountCents,
			currency: s.currency,
			date: s.date,
			isConfirmed: s.isConfirmed
		})),
		expenses
	});
}

export function deserializeEvent(json: string): EventState | null {
	try {
		const ev = JSON.parse(json) as EventState;
		if (!ev || typeof ev.id !== 'string' || !Array.isArray(ev.participants)) return null;
		ev.participants ??= [];
		ev.expenses ??= [];
		ev.settlements ??= [];
		ev.version ??= 1;
		// Миграции схемы: новые обязательные поля расходов + восстановление долей
		ev.expenses = ev.expenses.map((e) => {
			e.exchangeRate ??= 1;
			e.conversionFeePercent ??= 0;
			if (!Array.isArray(e.splits) || e.splits.length === 0) {
				e.splits = [];
			}
			// EQUAL-доли в ссылке хранятся как список id — восстанавливаем расчет
			if (e.splitMethod === 'EQUAL' && typeof e.splits[0] === 'string') {
				const ids = e.splits as unknown as string[];
				e.splits = computeSplit({
					totalCents: e.totalAmountCents,
					method: 'EQUAL',
					participantIds: ids,
					shares: {}
				});
			}
			return e;
		});
		ev.settlements = ev.settlements.map((s) => ({ ...s, isConfirmed: s.isConfirmed ?? false }));
		return ev;
	} catch {
		return null;
	}
}

export function eventToShareHash(ev: EventState): string {
	return LZString.compressToEncodedURIComponent(serializeEvent(ev));
}

export function eventFromShareHash(hash: string): EventState | null {
	try {
		const json = LZString.decompressFromEncodedURIComponent(hash);
		if (!json) return null;
		return deserializeEvent(json);
	} catch {
		return null;
	}
}

/**
 * Ссылка шеринга через корень `/?e=<hash>`:
 * работает на любом статическом хостинге (GitHub Pages не делает SPA-fallback,
 * поэтому глубокие пути `/event/…` открытые напрямую отдают 404).
 */
export function shareUrl(ev: EventState): string {
	const hash = eventToShareHash(ev);
	const base = typeof window !== 'undefined' ? window.location.origin : '';
	return `${base}/?e=${hash}`;
}

export function demoUrl(): string {
	const base = typeof window !== 'undefined' ? window.location.origin : '';
	return `${base}/?demo=1`;
}

export function downloadSplitflow(ev: EventState) {
	const blob = new Blob([serializeEvent(ev)], { type: 'application/json' });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = `${slugify(ev.title)}.splitflow`;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function importSplitflowFile(file: File): Promise<EventState | null> {
	return new Promise((resolve) => {
		const reader = new FileReader();
		reader.onload = () => resolve(deserializeEvent(String(reader.result)));
		reader.onerror = () => resolve(null);
		reader.readAsText(file);
	});
}

function slugify(title: string): string {
	return (
		title
			.toLowerCase()
			.replace(/[^\p{L}\p{N}]+/gu, '-')
			.replace(/^-+|-+$/g, '') || 'splitflow'
	);
}

/** Текстовый экспорт «Кто кому сколько должен» для WhatsApp/Telegram */
export function eventToText(ev: EventState, transfers: { fromId: string; toId: string; amountCents: number }[], balances: Map<string, { participantId: string; netCents: number }>): string {
	const name = (id: string) => ev.participants.find((p) => p.id === id)?.name ?? '?';
	const lines: string[] = [];
	lines.push(`💸 ${ev.title} — итоговый расчет`);
	lines.push(`Создано: ${formatFullDate(ev.createdAt)} · Базовая валюта: ${ev.baseCurrency}`);
	lines.push('');
	lines.push('ИТОГОВЫЕ ПЕРЕВОДЫ:');
	if (transfers.length === 0) {
		lines.push('Все сведено, переводить ничего не нужно 🎉');
	} else {
		for (const t of transfers) {
			lines.push(`  ${name(t.fromId)} → ${name(t.toId)}: ${formatCentsShort(t.amountCents, ev.baseCurrency)}`);
		}
	}
	lines.push('');
	lines.push('БАЛАНСЫ:');
	for (const b of balances.values()) {
		const sign = b.netCents >= 0 ? '+' : '−';
		lines.push(`  ${name(b.participantId)}: ${sign}${formatCentsShort(Math.abs(b.netCents), ev.baseCurrency)}`);
	}
	lines.push('');
	lines.push(`Расчет создан в SplitFlow Pro: ${shareUrl(ev)}`);
	return lines.join('\n');
}