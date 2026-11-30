/**
 * Single provider-agnostic AI gateway for Supabase Edge Functions.
 * Default provider: Gemini API (never expose API keys in browser code).
 *
 * Swap providers via Supabase Edge Function secrets without touching callers:
 *   LLM_PROVIDER="openai_compatible"
 *   LLM_BASE_URL="https://api.bluesminds.com/v1"
 *   LLM_MODEL="deepseek-v4.1-flash-uncen"
 *   LLM_API_KEY="your-token"
 *
 * Optional embedding override (defaults to Gemini gemini-embedding-2 @ 768 dims):
 *   EMBEDDING_PROVIDER="openai_compatible"
 *   EMBEDDING_BASE_URL="https://api.bluesminds.com/v1"
 *   EMBEDDING_MODEL="your-embedding-model"
 *   EMBEDDING_API_KEY="your-token"
 */

export type LLMProvider = 'gemini' | 'openai_compatible';

export interface CallLLMOptions {
  provider?: LLMProvider;
  model?: string;
  systemInstruction?: string;
  jsonMode?: boolean;
  /** Optional override key (e.g., decrypted from sim_settings on server only) */
  apiKey?: string;
  /** Base URL when using openai_compatible providers */
  baseUrl?: string;
  temperature?: number;
}

export interface CallLLMResult {
  text: string;
  model: string;
  provider: LLMProvider;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
  };
}

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-2';
const TARGET_VECTOR_DIMS = 768;

function resolveDefaultProvider(): LLMProvider {
  const envProvider = (Deno.env.get('LLM_PROVIDER') ?? '').trim().toLowerCase();
  if (envProvider === 'openai_compatible' || envProvider === 'openai') {
    return 'openai_compatible';
  }
  // Auto-select openai_compatible if LLM_BASE_URL or LLM_API_KEY is set without GEMINI_API_KEY
  if (
    !Deno.env.get('GEMINI_API_KEY') &&
    (Deno.env.get('LLM_API_KEY') || Deno.env.get('OPENAI_API_KEY'))
  ) {
    return 'openai_compatible';
  }
  return 'gemini';
}

export async function callLLM(
  prompt: string,
  options: CallLLMOptions = {},
): Promise<CallLLMResult> {
  const provider: LLMProvider = options.provider ?? resolveDefaultProvider();

  if (provider === 'gemini') {
    const model = options.model ?? Deno.env.get('GEMINI_MODEL') ?? DEFAULT_GEMINI_MODEL;
    const apiKey = options.apiKey ?? Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      throw new Error('Missing server-side GEMINI_API_KEY secret');
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent`;

    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    };

    if (options.systemInstruction) {
      body.systemInstruction = {
        parts: [{ text: options.systemInstruction }],
      };
    }

    const generationConfig: Record<string, unknown> = {};
    if (options.jsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }
    if (typeof options.temperature === 'number') {
      generationConfig.temperature = options.temperature;
    }
    if (Object.keys(generationConfig).length > 0) {
      body.generationConfig = generationConfig;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${errorText}`);
    }

    const payload = await response.json();
    const text =
      payload?.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text ?? '')
        .join('') ?? '';

    return {
      text,
      model,
      provider,
      usage: {
        promptTokens: payload?.usageMetadata?.promptTokenCount,
        completionTokens: payload?.usageMetadata?.candidatesTokenCount,
      },
    };
  }

  // OpenAI-compatible provider (e.g., BluesMinds, OpenAI, DeepSeek, Groq, OpenRouter)
  const apiKey =
    options.apiKey ?? Deno.env.get('LLM_API_KEY') ?? Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) {
    throw new Error('Missing server-side LLM_API_KEY (or OPENAI_API_KEY) secret');
  }

  const baseUrl = (
    options.baseUrl ??
    Deno.env.get('LLM_BASE_URL') ??
    'https://api.openai.com/v1'
  ).replace(/\/$/, '');
  const model = options.model ?? Deno.env.get('LLM_MODEL') ?? 'gpt-4o-mini';

  const messages: Array<{ role: string; content: string }> = [];
  if (options.systemInstruction) {
    messages.push({ role: 'system', content: options.systemInstruction });
  }
  messages.push({ role: 'user', content: prompt });

  const requestBody: Record<string, unknown> = {
    model,
    messages,
  };
  if (typeof options.temperature === 'number') {
    requestBody.temperature = options.temperature;
  }
  if (options.jsonMode) {
    requestBody.response_format = { type: 'json_object' };
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`LLM provider error (${response.status}): ${errorText}`);
  }

  const payload = await response.json();
  return {
    text: payload?.choices?.[0]?.message?.content ?? '',
    model,
    provider,
    usage: {
      promptTokens: payload?.usage?.prompt_tokens,
      completionTokens: payload?.usage?.completion_tokens,
    },
  };
}

/**
 * Normalizes an embedding vector to exactly 768 dimensions to match
 * knowledge_chunks.embedding VECTOR(768) in PostgreSQL.
 */
function fitTo768Dims(values: number[]): number[] {
  if (values.length === TARGET_VECTOR_DIMS) return values;
  if (values.length > TARGET_VECTOR_DIMS) {
    // Truncate and L2-normalize (Matryoshka-safe)
    const sliced = values.slice(0, TARGET_VECTOR_DIMS);
    const norm = Math.sqrt(sliced.reduce((acc, v) => acc + v * v, 0)) || 1;
    return sliced.map((v) => v / norm);
  }
  // Zero-pad if a smaller embedding model is used
  return [...values, ...new Array(TARGET_VECTOR_DIMS - values.length).fill(0)];
}

/**
 * Generates 768-dimension embeddings for knowledge_chunks pgvector indexing.
 * Supports Gemini (default) or any OpenAI-compatible /v1/embeddings endpoint.
 */
export async function embedText(
  text: string,
  options: {
    provider?: LLMProvider;
    apiKey?: string;
    model?: string;
    baseUrl?: string;
  } = {},
): Promise<number[]> {
  const envEmbedProvider = (Deno.env.get('EMBEDDING_PROVIDER') ?? '').trim().toLowerCase();
  const provider: LLMProvider =
    options.provider ??
    (envEmbedProvider === 'openai_compatible' || envEmbedProvider === 'openai'
      ? 'openai_compatible'
      : !Deno.env.get('GEMINI_API_KEY') &&
          (Deno.env.get('EMBEDDING_MODEL') || Deno.env.get('EMBEDDING_API_KEY'))
        ? 'openai_compatible'
        : 'gemini');

  if (provider === 'openai_compatible') {
    const apiKey =
      options.apiKey ??
      Deno.env.get('EMBEDDING_API_KEY') ??
      Deno.env.get('LLM_API_KEY') ??
      Deno.env.get('OPENAI_API_KEY');
    if (!apiKey) {
      throw new Error('Missing server-side EMBEDDING_API_KEY or LLM_API_KEY secret');
    }

    const baseUrl = (
      options.baseUrl ??
      Deno.env.get('EMBEDDING_BASE_URL') ??
      Deno.env.get('LLM_BASE_URL') ??
      'https://api.openai.com/v1'
    ).replace(/\/$/, '');
    const model =
      options.model ?? Deno.env.get('EMBEDDING_MODEL') ?? 'text-embedding-3-small';

    const response = await fetch(`${baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        input: text,
        dimensions: TARGET_VECTOR_DIMS,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`OpenAI-compatible Embedding API error (${response.status}): ${errorText}`);
    }

    const payload = await response.json();
    const values: number[] | undefined = payload?.data?.[0]?.embedding;
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error('Invalid embedding response from OpenAI-compatible provider');
    }
    return fitTo768Dims(values);
  }

  const apiKey = options.apiKey ?? Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('Missing server-side GEMINI_API_KEY secret for embeddings');
  }

  const model = options.model ?? DEFAULT_EMBEDDING_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:embedContent`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
      'User-Agent': 'aistudio-build',
    },
    body: JSON.stringify({
      content: { parts: [{ text }] },
      outputDimensionality: TARGET_VECTOR_DIMS,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini Embedding API error (${response.status}): ${errorText}`);
  }

  const payload = await response.json();
  const values: number[] | undefined = payload?.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Invalid embedding response from Gemini API');
  }
  return fitTo768Dims(values);
}
