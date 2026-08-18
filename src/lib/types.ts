export type CurrencyCode = 'RUB' | 'USD' | 'EUR' | 'KZT' | 'GEL' | 'TRY' | 'AED' | 'BYN';

export type SplitMethod =
	| 'EQUAL' // Поровну между выбранными
	| 'EXACT_AMOUNT' // В точных суммах (в валюте расхода)
	| 'PERCENTAGE' // В процентах (сумма долей = 100%)
	| 'SHARES' // В условных долях (1 взрослый = 2 доли, 1 ребенок = 1 доля)
	| 'BY_ITEMS'; // По конкретным позициям чека (v2, OCR)

export type CategoryId = 'transport' | 'food' | 'housing' | 'entertainment' | 'other';

export interface Participant {
	id: string;
	name: string;
	avatarColor: string; // HEX для бейджей (#4F46E5)
	sbpPhone?: string; // Номер телефона для генерации СБП-ссылки
	sbpBankId?: string; // Идентификатор банка получателя по стандарту НСПК
}

export interface SplitDetail {
	participantId: string;
	share: number; // Числовое значение в зависимости от SplitMethod
	computedAmountCents: number; // Рассчитанная итоговая сумма доли в валюте расхода
}

export interface ExpensePayer {
	participantId: string;
	amountCents: number; // Сколько фактически внес данный человек (в валюте расхода)
}

export interface ExpenseItem {
	id: string;
	title: string;
	categoryId: CategoryId;
	date: string; // ISO 8601 (YYYY-MM-DDTHH:mm:ss.sssZ)
	currency: CurrencyCode;
	exchangeRate: number; // Курс к базовой валюте события: base за 1 единицу валюты расхода
	conversionFeePercent: number; // Комиссия карты за конвертацию, % (v1.4)
	totalAmountCents: number; // Общая сумма траты в валюте расхода
	payers: ExpensePayer[];
	splitMethod: SplitMethod;
	splits: SplitDetail[]; // Детализация разделения по участникам (в валюте расхода)
	receiptImageBlobId?: string; // Фото чека в локальной IndexedDB (v2, OCR)
}

export interface DirectSettlement {
	id: string;
	fromParticipantId: string;
	toParticipantId: string;
	amountCents: number; // В базовой валюте события
	currency: CurrencyCode;
	date: string;
	isConfirmed: boolean; // Подтвержден ли факт перевода получателем
}

export interface EventState {
	id: string;
	title: string;
	baseCurrency: CurrencyCode;
	createdAt: string;
	updatedAt: string;
	participants: Participant[];
	expenses: ExpenseItem[];
	settlements: DirectSettlement[];
	version: number; // Векторные часы / версия схемы для миграций
}

export interface NetBalance {
	participantId: string;
	paidCents: number; // Фактически оплачено (в базовой валюте)
	consumedCents: number; // Потреблено (в базовой валюте)
	netCents: number; // paid - consumed
}

export interface Transfer {
	fromId: string;
	toId: string;
	amountCents: number; // В базовой валюте
}

export function uid(): string {
	return crypto.randomUUID();
}

export function newEvent(title: string, baseCurrency: CurrencyCode): EventState {
	const now = new Date().toISOString();
	return {
		id: uid(),
		title,
		baseCurrency,
		createdAt: now,
		updatedAt: now,
		participants: [],
		expenses: [],
		settlements: [],
		version: 1
	};
}

export function newParticipant(name: string, color?: string): Participant {
	return {
		id: uid(),
		name,
		avatarColor: color ?? avatarPalette[Math.floor(Math.random() * avatarPalette.length)]
	};
}

export const avatarPalette = [
	'#4F46E5',
	'#0EA5E9',
	'#10B981',
	'#F59E0B',
	'#EF4444',
	'#8B5CF6',
	'#EC4899',
	'#14B8A6',
	'#F97316',
	'#84CC16'
];