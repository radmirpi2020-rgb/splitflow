import type { CurrencyCode } from '$lib/types';
import { ALL_CURRENCIES } from '$lib/core/money';

export type RateSource = 'CBR' | 'ECB' | 'MANUAL';

export interface RatesState {
	base: CurrencyCode;
	source: RateSource;
	fetchedAt: string | null;
	/** Карта: base-единиц за 1 единицу валюты. rates[base] === 1 */
	rates: Record<CurrencyCode, number>;
	missing: CurrencyCode[];
}

const CACHE_KEY = 'splitflow.rates.v1';
const CBR_URL = 'https://www.cbr-xml-daily.ru/daily_json.js';
const ECB_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

const CACHE_TTL = 12 * 60 * 60 * 1000; // 12 часов

interface CachedRates {
	base: CurrencyCode;
	at: number;
	source: RateSource;
	rates: Record<string, number>;
}

function loadCache(): CachedRates | null {
	try {
		const raw = localStorage.getItem(CACHE_KEY);
		return raw ? (JSON.parse(raw) as CachedRates) : null;
	} catch {
		return null;
	}
}

function saveCache(base: CurrencyCode, rates: Record<string, number>, source: RateSource) {
	try {
		localStorage.setItem(CACHE_KEY, JSON.stringify({ base, at: Date.now(), source, rates }));
	} catch {
		/* квота — не критично */
	}
}

async function fetchCbrRates(): Promise<Record<string, number>> {
	const res = await fetch(CBR_URL, { signal: AbortSignal.timeout(8000) });
	if (!res.ok) throw new Error(`CBR HTTP ${res.status}`);
	const json = (await res.json()) as {
		Valute: Record<string, { Value: number; Nominal: number }>;
	};
	const rubPerUnit: Record<string, number> = { RUB: 1 };
	for (const code of ALL_CURRENCIES) {
		if (code === 'RUB') continue;
		const v = json.Valute?.[code];
		if (v && v.Value > 0 && v.Nominal > 0) rubPerUnit[code] = v.Value / v.Nominal;
	}
	return rubPerUnit;
}

async function fetchEcbRates(): Promise<Record<string, number>> {
	const res = await fetch(ECB_URL, { signal: AbortSignal.timeout(8000) });
	if (!res.ok) throw new Error(`ECB HTTP ${res.status}`);
	const xml = await res.text();
	const doc = new DOMParser().parseFromString(xml, 'application/xml');
	const eurPerUnit: Record<string, number> = { EUR: 1 };
	for (const cube of Array.from(doc.getElementsByTagName('Cube'))) {
		const cur = cube.getAttribute('currency');
		const rate = cube.getAttribute('rate');
		if (cur && rate) {
			const v = parseFloat(rate);
			if (v > 0) eurPerUnit[cur] = v;
		}
	}
	return eurPerUnit;
}

function pivotToBase(
	perUnit: Record<string, number>,
	base: CurrencyCode
): { rates: Record<string, number>; missing: CurrencyCode[] } {
	const rates: Record<string, number> = {};
	const missing: CurrencyCode[] = [];
	for (const code of ALL_CURRENCIES) {
		const a = perUnit[code];
		const b = perUnit[base];
		if (a && b && a > 0 && b > 0) {
			rates[code] = a / b; // base за 1 единицу code
		} else if (code !== base) {
			missing.push(code);
		} else {
			rates[code] = 1;
		}
	}
	return { rates, missing };
}

const MANUAL_KEY = 'splitflow.rates.manual.v1';

export function getManualRates(): Record<string, number> {
	try {
		return JSON.parse(localStorage.getItem(MANUAL_KEY) ?? '{}');
	} catch {
		return {};
	}
}

export function setManualRate(currency: CurrencyCode, rate: number) {
	const map = getManualRates();
	if (rate > 0) map[currency] = rate;
	else delete map[currency];
	localStorage.setItem(MANUAL_KEY, JSON.stringify(map));
}

/**
 * Загружает актуальные курсы к базовой валюте: CBR для рубля, ECB для прочих,
 * ручные курсы имеют приоритет, кеш localStorage работает офлайн.
 */
export async function loadRates(base: CurrencyCode, opts?: { force?: boolean }): Promise<RatesState> {
	const manual = getManualRates();
	const manualForBase: Record<CurrencyCode, number> = { ...(manual as Record<CurrencyCode, number>) };

	const cached = loadCache();
	const freshEnough = cached && cached.base === base && Date.now() - cached.at < CACHE_TTL;
	if (freshEnough && !opts?.force) {
		return finalize(base, cached.rates as Record<CurrencyCode, number>, cached.source ?? 'CBR', cached.at, manual);
	}

	try {
		const source: RateSource = base === 'RUB' ? 'CBR' : 'ECB';
		const raw = base === 'RUB' ? await fetchCbrRates() : await fetchEcbRates();
		const pivoted = pivotToBase(raw, base);
		saveCache(base, pivoted.rates, source);
		return finalize(base, pivoted.rates, source, Date.now(), manual);
	} catch {
		if (cached && cached.base === base) {
			return finalize(base, cached.rates as Record<CurrencyCode, number>, cached.source ?? 'CBR', cached.at, manual);
		}
		return finalize(base, manualForBase, 'MANUAL', null, manual);
	}
}

function finalize(
	base: CurrencyCode,
	rates: Record<string, number>,
	source: RateSource,
	at: number | null,
	manual: Record<string, number>
): RatesState {
	const merged: Record<CurrencyCode, number> = { ...(rates as Record<CurrencyCode, number>) };
	const missing: CurrencyCode[] = [];
	for (const code of ALL_CURRENCIES) {
		if (code === base) {
			merged[code] = 1;
			continue;
		}
		const m = manual[code];
		if (m && m > 0) merged[code] = m;
		if (!merged[code] || merged[code] <= 0) {
			merged[code] = 0;
			missing.push(code);
		}
	}
	return {
		base,
		source: manual[base] ? 'MANUAL' : source,
		fetchedAt: at ? new Date(at).toISOString() : null,
		rates: merged,
		missing
	};
}