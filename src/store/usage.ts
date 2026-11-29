import { useSyncExternalStore } from 'react';
import { estimateCostUsd, type Usage } from '../ai/pricing';

/** API 利用量の記録（この端末の localStorage） */
export interface UsageRecord {
  at: string;
  model: string;
  images: number;
  usage: Usage;
  costUsd: number | null;
  demo?: boolean;
}

const KEY = 'asken-report:usage';
const MAX_RECORDS = 500;

function load(): UsageRecord[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}

let records = load();
const listeners = new Set<() => void>();

export function useUsageRecords(): UsageRecord[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => records,
  );
}

export function addUsage(model: string, images: number, usage: Usage, demo = false): UsageRecord {
  const rec: UsageRecord = { at: new Date().toISOString(), model, images, usage, costUsd: demo ? 0 : estimateCostUsd(model, usage), demo };
  records = [rec, ...records].slice(0, MAX_RECORDS);
  localStorage.setItem(KEY, JSON.stringify(records));
  listeners.forEach((l) => l());
  return rec;
}

export function clearUsage() {
  records = [];
  localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}
