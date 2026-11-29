/**
 * あすけんレポート用の API 中継（Cloudflare Worker）。
 * - Anthropic の API キーはこの Worker の秘密情報（ANTHROPIC_API_KEY）にだけ置き、アプリには渡さない。
 * - アプリからは APP_TOKEN（アクセス用の合言葉）付きで呼ぶ。許可したオリジンからのみ受け付ける。
 * - 1分あたりの回数制限、使えるモデル・画像枚数・サイズの上限を設ける。
 */
import Anthropic from '@anthropic-ai/sdk';
import { EXTRACTION_SCHEMA, EXTRACTION_SYSTEM_PROMPT, type AiExtraction } from '../../src/ai/schema';

export interface Env {
  ANTHROPIC_API_KEY: string;
  APP_TOKEN: string;
  /** 許可するオリジン（カンマ区切り）。例: https://example.github.io,http://localhost:5179 */
  ALLOWED_ORIGINS: string;
  LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

/** 使えるモデル（アプリの設定画面と合わせる） */
const ALLOWED_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'] as const;
/** 安全判定で断られたときに別モデルでやり直す仕組み（Haiku 5.5 は非対応） */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);
const MAX_IMAGES = 20;
/** 画像データ（base64）の合計の上限 */
const MAX_TOTAL_BASE64 = 24 * 1024 * 1024;
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;

interface AnalyzeRequest {
  model: string;
  images: { media_type: string; data: string }[];
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin') ?? '';
    const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
    const originOk = allowed.includes(origin);
    const cors: Record<string, string> = originOk
      ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Max-Age': '86400',
          Vary: 'Origin',
        }
      : {};
    const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors, ...extra },
      });

    if (req.method === 'OPTIONS') return new Response(null, { status: originOk ? 204 : 403, headers: cors });
    if (!originOk) return json(403, { error: 'このオリジンからは利用できません' });

    const url = new URL(req.url);
    if (url.pathname === '/health') return json(200, { ok: true });
    if (url.pathname !== '/analyze' || req.method !== 'POST') return json(404, { error: 'not found' });

    // 認証
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!env.APP_TOKEN || !timingSafeEqual(token, env.APP_TOKEN)) return json(401, { error: 'アクセス用の合言葉が違います' });

    // 回数制限
    const { success } = await env.LIMITER.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'unknown' });
    if (!success) return json(429, { error: '短時間に送信しすぎです。1分ほど待ってから再試行してください' }, { 'Retry-After': '60' });

    // 入力の検証
    let body: AnalyzeRequest;
    try {
      body = await req.json();
    } catch {
      return json(400, { error: '送信内容を読み取れません' });
    }
    if (!ALLOWED_MODELS.includes(body.model as (typeof ALLOWED_MODELS)[number])) return json(400, { error: 'このモデルは使えません' });
    if (!Array.isArray(body.images) || body.images.length === 0) return json(400, { error: '画像がありません' });
    if (body.images.length > MAX_IMAGES) return json(400, { error: `画像は1回に${MAX_IMAGES}枚までです` });
    let total = 0;
    for (const im of body.images) {
      if (!MEDIA_TYPES.includes(im.media_type as (typeof MEDIA_TYPES)[number]) || typeof im.data !== 'string')
        return json(400, { error: '画像の形式が正しくありません' });
      total += im.data.length;
    }
    if (total > MAX_TOTAL_BASE64) return json(413, { error: '画像のサイズが大きすぎます' });

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2 });

    const content: Anthropic.Beta.BetaContentBlockParam[] = [];
    body.images.forEach((im, i) => {
      content.push({ type: 'text', text: `画像 ${i}:` });
      content.push({
        type: 'image',
        source: { type: 'base64', media_type: im.media_type as (typeof MEDIA_TYPES)[number], data: im.data },
      });
    });
    content.push({
      type: 'text',
      text: `以上 ${body.images.length} 枚のスクリーンショットから、1日分の記録を指定の形式で書き写してください。`,
    });

    try {
      const response = await client.beta.messages.create({
        model: body.model,
        max_tokens: 16000,
        system: [{ type: 'text', text: EXTRACTION_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content }],
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: EXTRACTION_SCHEMA } },
        ...(FALLBACK_MODELS.has(body.model)
          ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
          : {}),
      });

      const usage = {
        input_tokens: response.usage.input_tokens,
        output_tokens: response.usage.output_tokens,
        cache_creation_input_tokens: response.usage.cache_creation_input_tokens ?? 0,
        cache_read_input_tokens: response.usage.cache_read_input_tokens ?? 0,
      };

      if (response.stop_reason === 'refusal') {
        return json(422, { error: '画像を解析できませんでした（安全判定により中止）', usage, model: response.model });
      }
      if (response.stop_reason === 'max_tokens') {
        return json(502, { error: '解析結果が長すぎて途中で切れました。画像を分けて送ってください', usage, model: response.model });
      }
      const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('');
      let extraction: AiExtraction;
      try {
        extraction = JSON.parse(text);
      } catch {
        return json(502, { error: '解析結果の形式が正しくありません', usage, model: response.model });
      }
      return json(200, { extraction, usage, model: response.model });
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) {
        return json(429, { error: 'API の利用上限に達しました。少し待ってから再試行してください' }, { 'Retry-After': '30' });
      }
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
        return json(500, { error: 'API キーの設定に問題があります（中継側の設定を確認してください）' });
      }
      if (e instanceof Anthropic.BadRequestError) {
        return json(400, { error: `API がリクエストを受け付けませんでした: ${e.message}` });
      }
      if (e instanceof Anthropic.APIError) {
        return json(503, { error: `API が一時的に利用できません（${e.status ?? '接続エラー'}）。少し待ってから再試行してください` });
      }
      return json(500, { error: '中継サーバーでエラーが発生しました' });
    }
  },
};

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
