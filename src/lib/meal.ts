import type { Meal } from '../types/report';

/** 食品も写真もカロリーも無い食事は「食べていない」とみなす（時刻も持たない） */
export const isSkippedMeal = (m: Meal) => m.items.length === 0 && m.photos.length === 0 && !m.totalKcal;
