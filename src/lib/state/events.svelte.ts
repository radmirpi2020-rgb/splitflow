import { db } from '$lib/db/db';
import type { EventState, ExpenseItem, Participant, DirectSettlement, CurrencyCode } from '$lib/types';
import { newEvent, uid } from '$lib/types';

/**
 * Реактивный реестр событий: $state-кэш + персистентность в IndexedDB.
 * Все мутации сразу записываются в Dexie (local-first, без сервера).
 * v3: Undo/Redo движок — снапшоты-команды до каждой мутации (Ctrl+Z / Ctrl+Shift+Z).
 */
class EventStore {
	events = $state<Record<string, EventState>>({});
	loaded = $state(false);
	private history = $state<Record<string, EventState[]>>({});
	private redoHistory = $state<Record<string, EventState[]>>({});
	private readonly MAX_HISTORY = 50;

	canUndo(id: string): boolean {
		return (this.history[id]?.length ?? 0) > 0;
	}

	canRedo(id: string): boolean {
		return (this.redoHistory[id]?.length ?? 0) > 0;
	}

	/** Снапшот состояния ДО мутации — каждая изменяющая команда вызывает в начале. */
	private snap(ev: EventState) {
		const stack = (this.history[ev.id] ??= []);
		stack.push(structuredClone(ev));
		if (stack.length > this.MAX_HISTORY) stack.shift();
		delete this.redoHistory[ev.id];
	}

	async undo(id: string): Promise<EventState | null> {
		await this.init();
		const cur = this.events[id];
		const stack = this.history[id];
		if (!cur || !stack || stack.length === 0) return null;
		const prev = stack.pop()!;
		(this.redoHistory[id] ??= []).push(structuredClone(cur));
		Object.assign(cur, prev); // in-place: ссылки компонентов остаются валидными
		await db.events.put(structuredClone(cur));
		return cur;
	}

	async redo(id: string): Promise<EventState | null> {
		await this.init();
		const cur = this.events[id];
		const stack = this.redoHistory[id];
		if (!cur || !stack || stack.length === 0) return null;
		const next = stack.pop()!;
		(this.history[id] ??= []).push(structuredClone(cur));
		Object.assign(cur, next);
		await db.events.put(structuredClone(cur));
		return cur;
	}

	async init() {
		if (this.loaded) return;
		try {
			const all = await db.events.toArray();
			for (const e of all) this.events[e.id] = e;
		} finally {
			this.loaded = true;
		}
	}

	async get(id: string): Promise<EventState | null> {
		await this.init();
		let e: EventState | null = this.events[id] ?? null;
		if (!e) {
			e = (await db.events.get(id)) ?? null;
			if (e) this.events[id] = e;
		}
		return e;
	}

	list(): EventState[] {
		return Object.values(this.events).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	}

	async create(title: string, baseCurrency: CurrencyCode): Promise<EventState> {
		await this.init();
		const ev = newEvent(title.trim() || `Поездка ${new Date().toLocaleDateString('ru-RU')}`, baseCurrency);
		this.events[ev.id] = ev;
		await db.events.put(ev);
		return ev;
	}

	private async touch(ev: EventState) {
		ev.updatedAt = new Date().toISOString();
		ev.version += 1;
		await db.events.put(structuredClone(ev));
	}

	async rename(ev: EventState, title: string) {
		this.snap(ev);
		ev.title = title.trim() || ev.title;
		await this.touch(ev);
	}

	async setBaseCurrency(ev: EventState, baseCurrency: CurrencyCode) {
		this.snap(ev);
		ev.baseCurrency = baseCurrency;
		await this.touch(ev);
	}

	async addParticipant(ev: EventState, p: Participant) {
		this.snap(ev);
		ev.participants.push(p);
		await this.touch(ev);
	}

	async updateParticipant(ev: EventState, p: Participant) {
		this.snap(ev);
		const i = ev.participants.findIndex((x) => x.id === p.id);
		if (i >= 0) ev.participants[i] = p;
		else ev.participants.push(p);
		await this.touch(ev);
	}

	/**
	 * Удаление участника. Если за ним закреплены расходы — возвращает false
	 * (UI показывает модальное окно: удалить расходы или переназначить).
	 */
	async removeParticipant(ev: EventState, id: string, opts?: { reassignTo?: string; deleteExpenses?: boolean }): Promise<boolean> {
		this.snap(ev);
		const hasExpenses = ev.expenses.some(
			(e) => e.payers.some((p) => p.participantId === id) || e.splits.some((s) => s.participantId === id)
		);
		if (hasExpenses) {
			if (!opts) return false;
			if (opts.reassignTo) {
				for (const e of ev.expenses) {
					for (const p of e.payers) if (p.participantId === id) p.participantId = opts.reassignTo;
					for (const s of e.splits) if (s.participantId === id) s.participantId = opts.reassignTo;
					const deduped: ExpenseItem['payers'] = [];
					for (const p of e.payers) {
						const ex = deduped.find((x) => x.participantId === p.participantId);
						if (ex) ex.amountCents += p.amountCents;
						else deduped.push({ ...p });
					}
					e.payers = deduped;
				}
				for (const s of ev.settlements) {
					if (s.fromParticipantId === id) s.fromParticipantId = opts.reassignTo;
					if (s.toParticipantId === id) s.toParticipantId = opts.reassignTo;
				}
			} else if (opts.deleteExpenses) {
				ev.expenses = ev.expenses.filter(
					(e) => !(e.payers.some((p) => p.participantId === id) || e.splits.some((s) => s.participantId === id))
				);
			}
		}
		ev.participants = ev.participants.filter((p) => p.id !== id);
		ev.settlements = ev.settlements.filter((s) => s.fromParticipantId !== id && s.toParticipantId !== id);
		await this.touch(ev);
		return true;
	}

	async addExpense(ev: EventState, e: ExpenseItem) {
		this.snap(ev);
		ev.expenses.push(e);
		await this.touch(ev);
	}

	async updateExpense(ev: EventState, e: ExpenseItem) {
		this.snap(ev);
		const i = ev.expenses.findIndex((x) => x.id === e.id);
		if (i >= 0) ev.expenses[i] = e;
		else ev.expenses.push(e);
		await this.touch(ev);
	}

	async deleteExpense(ev: EventState, id: string) {
		this.snap(ev);
		ev.expenses = ev.expenses.filter((x) => x.id !== id);
		await this.touch(ev);
	}

	async addSettlement(ev: EventState, s: DirectSettlement) {
		this.snap(ev);
		ev.settlements.push(s);
		await this.touch(ev);
	}

	async removeSettlement(ev: EventState, id: string) {
		this.snap(ev);
		ev.settlements = ev.settlements.filter((s) => s.id !== id);
		await this.touch(ev);
	}

	async confirmSettlement(ev: EventState, id: string, confirmed: boolean) {
		this.snap(ev);
		const s = ev.settlements.find((x) => x.id === id);
		if (s) {
			s.isConfirmed = confirmed;
			await this.touch(ev);
		}
	}

	async upsert(ev: EventState) {
		await this.init();
		const existing = this.events[ev.id];
		if (existing && existing.version >= ev.version) return existing;
		this.events[ev.id] = ev;
		await db.events.put(structuredClone(ev));
		return ev;
	}

	async remove(ev: EventState) {
		delete this.events[ev.id];
		await db.events.delete(ev.id);
	}
}

export const store = new EventStore();

export function newExpenseId(): string {
	return uid();
}