import type { CategoryId } from '$lib/types';
import { Car, Home, PartyPopper, ShoppingBag, UtensilsCrossed, type LucideIcon } from '@lucide/svelte';

export interface CategoryMeta {
	id: CategoryId;
	label: string;
	icon: LucideIcon;
	color: string;
}

export const CATEGORIES: CategoryMeta[] = [
	{ id: 'food', label: 'Еда / Кафе', icon: UtensilsCrossed, color: '#F59E0B' },
	{ id: 'transport', label: 'Транспорт', icon: Car, color: '#0EA5E9' },
	{ id: 'housing', label: 'Жилье', icon: Home, color: '#10B981' },
	{ id: 'entertainment', label: 'Развлечения', icon: PartyPopper, color: '#EC4899' },
	{ id: 'other', label: 'Прочее', icon: ShoppingBag, color: '#8B5CF6' }
];

export function categoryById(id: CategoryId): CategoryMeta {
	return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
}