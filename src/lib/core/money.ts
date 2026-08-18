import type { CurrencyCode } from '$lib/types';

/** Все суммы хранятся в целых минимальных единицах (копейки/центы) — никакого float. */

export const MINOR_UNITS: Record<CurrencyCode, number> = {
	RUB: 2,
	USD: 2,
	EUR: 2,
	KZT: 2,
	GEL: 2,
	TRY: 2,
	AED: 2,
	BYN: 2
};

export const CURRENCY_NAMES: Record<CurrencyCode, string> = {
	RUB: 'Российский рубль',
	USD: 'Доллар США',
	EUR: 'Евро',
	KZT: 'Казахстанский тенге',
	GEL: 'Грузинский лари',
	TRY: 'Турецкая лира',
	AED: 'Дирхам ОАЭ',
	BYN: 'Белорусский рубль'
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
	RUB: '₽',
	USD: '$',
	EUR: '€',
	KZT: '₸',
	GEL: '₾',
	TRY: '₺',
	AED: 'د.إ',
	BYN: 'Br'
};

export const ALL_CURRENCIES = Object.keys(CURRENCY_NAMES) as CurrencyCode[];

export function centsFromString(input: string): number {
	const cleaned = input.replace(/\s/g, '').replace(',', '.');
	if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return NaN;
	const [whole, frac] = cleaned.split('.');
	const wholeCents = parseInt(whole || '0', 10) * 100;
	const fracPart = (frac || '') === '' ? 0 : parseInt(frac.padEnd(2, '0'), 10);
	return wholeCents + fracPart;
}

export function centsToInputString(cents: number): string {
	return (cents / 100).toFixed(2);
}

export function formatMoney(cents: number, currency: CurrencyCode, opts?: { compact?: boolean }): string {
	const value = cents / 100;
	const symbol = CURRENCY_SYMBOLS[currency];
	if (opts?.compact && Math.abs(value) >= 1000) {
		return `${formatNumber(value)} ${symbol}`;
	}
	return `${formatNumber(value)} ${symbol}`;
}

export function formatNumber(value: number): string {
	return new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

export function formatCentsShort(cents: number, currency: CurrencyCode): string {
	return `${formatNumber(cents / 100)} ${CURRENCY_SYMBOLS[currency]}`;
}

export function formatFullDate(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '';
	return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

export function formatRate(rate: number): string {
	return rate.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
}

/**
 * Детерминированное распределение total целых единиц пропорционально весам.
 * Сумма результата ВСЕГДА равна total (largest-remainder method, стабильный тай-брейк по индексу).
 */
export function allocateByWeights(weights: number[], total: number): number[] {
	const n = weights.length;
	if (n === 0) return [];
	if (total <= 0) return weights.map(() => 0);
	const sumW = weights.reduce((a, b) => a + b, 0);
	if (sumW <= 0) {
		const base = Math.floor(total / n);
		const rem = total - base * n;
		return weights.map((_, i) => base + (i < rem ? 1 : 0));
	}
	const exact = weights.map((w) => (total * w) / sumW);
	const floors = exact.map(Math.floor);
	let rem = total - floors.reduce((a, b) => a + b, 0);
	const ranked = exact
		.map((v, i) => [v - Math.floor(v), i] as [number, number])
		.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
	const out = [...floors];
	for (let k = 0; k < rem; k++) out[ranked[k][1]] += 1;
	return out;
}