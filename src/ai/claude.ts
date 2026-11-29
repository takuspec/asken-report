import Anthropic from '@anthropic-ai/sdk';
import type { PreparedImage } from './images';
import type { Usage } from './pricing';
import { EXTRACTION_SYSTEM_PROMPT, type AiExtraction } from './schema';
import { parseWire, WIRE_SCHEMA, WireError } from './wire';

/**
 * Claude API を端末から直接呼ぶ。API キーは利用者が設定画面で入力し、この端末にだけ保存する。
 * このファイルは解析するときだけ読み込む。
 */

/** 混雑や通信エラーのときに自動で再試行する回数 */
const MAX_RETRIES = 2;
/** 安全判定で断られたときに別モデルでやり直す仕組み（Haiku 5.5 は非対応） */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);

export class ClaudeError extends Error {
  /** 失敗しても使ったトークンがあれば入る */
  usage?: Usage;
  model?: string;
}
const fail = (message: string, extra: { usage?: Usage; model?: string } = {}) => Object.assign(new ClaudeError(message), extra);

export async function readScreenshots(
  apiKey: string,
  model: string,
  images: PreparedImage[],
): Promise<{ extraction: AiExtraction; usage: Usage; model: string }> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: MAX_RETRIES });

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  images.forEach((im, i) => {
    content.push({ type: 'text', text: `画像 ${i}:` });
    content.push({ type: 'image', source: { type: 'base64', media_type: im.media_type, data: im.data } });
  });
  content.push({ type: 'text', text: `以上 ${images.length} 枚のスクリーンショットから、1日分の記録を指定の形式で書き写してください。` });

  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await client.beta.messages
      .stream({
        model,
        max_tokens: 32000,
        system: EXTRACTION_SYSTEM_PROMPT,
        messages: [{ role: 'user', content }],
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: WIRE_SCHEMA } },
        ...(FALLBACK_MODELS.has(model) ? { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const } : {}),
      })
      .finalMessage();
  } catch (e) {
    throw toClaudeError(e);
  }

  const usage: Usage = {
    input_tokens: res.usage.input_tokens,
    output_tokens: res.usage.output_tokens,
    cache_creation_input_tokens: res.usage.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: res.usage.cache_read_input_tokens ?? 0,
  };
  const extra = { usage, model: res.model };
  if (res.stop_reason === 'refusal') throw fail('画像を解析できませんでした（Claude の安全判定により中止されました）。', extra);
  if (res.stop_reason === 'max_tokens') throw fail('解析結果が長すぎて途中で切れました。画像を減らして、もう一度お試しください。', extra);

  const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  try {
    return { extraction: parseWire(text), ...extra };
  } catch (e) {
    throw fail(e instanceof WireError ? `${e.message}。もう一度お試しください。` : '解析結果を読み取れませんでした。', extra);
  }
}

function toClaudeError(e: unknown): ClaudeError {
  if (e instanceof Anthropic.APIConnectionError) return fail('Claude に接続できませんでした。通信状態を確認してください。');
  if (e instanceof Anthropic.AuthenticationError) return fail('APIキーが正しくありません。設定で入力し直してください。');
  if (e instanceof Anthropic.PermissionDeniedError) return fail('このAPIキーでは使えません。Claude Console でキーとモデルの権限を確認してください。');
  if (e instanceof Anthropic.RateLimitError) return fail('短時間に使いすぎたか、利用上限に達しています。少し待ってからお試しください。');
  if (e instanceof Anthropic.BadRequestError)
    return fail(/credit balance/i.test(e.message) ? 'APIの残高が足りません。Claude Console で残高を確認してください。' : `Claude が受け付けませんでした：${e.message}`);
  if (e instanceof Anthropic.APIError) return fail(`Claude が一時的に使えません${e.status ? `（${e.status}）` : ''}。少し待ってからお試しください。`);
  return fail('解析中にエラーが発生しました。アプリを閉じずに、もう一度お試しください。');
}
