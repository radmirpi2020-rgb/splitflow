import Dexie, { type Table } from 'dexie';
import type { EventState } from '$lib/types';

export class SplitFlowDB extends Dexie {
	events!: Table<EventState, string>;

	constructor() {
		super('splitflow');
		this.version(1).stores({
			events: 'id, updatedAt'
		});
	}
}

export const db = new SplitFlowDB();