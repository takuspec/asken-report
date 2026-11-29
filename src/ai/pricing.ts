/**
 * モデルごとの料金（Anthropic の API 料金、100万トークンあたりの米ドル。2026年11月時点）。
 * キャッシュ書き込みは入力の1.25倍、キャッシュ読み込みは表の値。
 */
export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  // Haiku 5.5 は 10万トークンまでの料金（解析1回はこの範囲に収まる）
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens: number;
  cache_read_input_tokens: number;
}

/** 推定料金（米ドル）。不明なモデルは null */
export function estimateCostUsd(model: string, u: Usage): number | null {
  const p = MODEL_PRICES[model] ?? MODEL_PRICES[Object.keys(MODEL_PRICES).find((k) => model.startsWith(k)) ?? ''];
  if (!p) return null;
  return (
    (u.input_tokens * p.input +
      u.cache_creation_input_tokens * p.input * 1.25 +
      u.cache_read_input_tokens * p.cacheRead +
      u.output_tokens * p.output) /
    1_000_000
  );
}

export function formatUsd(v: number | null): string {
  if (v == null) return '—';
  return `$${v < 0.01 ? v.toFixed(4) : v.toFixed(3)}`;
}
