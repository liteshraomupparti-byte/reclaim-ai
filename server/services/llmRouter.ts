export interface LLMToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface LLMToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | Array<Record<string, unknown>> | null;
  tool_calls?: LLMToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface LLMChatResult {
  ok: boolean;
  content: string;
  toolCalls: LLMToolCall[];
  modelUsed?: string;
  latencyMs?: number;
}

interface ProviderSlot {
  provider: 'groq' | 'openrouter';
  model: string;
  url: string;
  timeoutMs: number;
  maxTokens: number;
}

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Speed-prioritized chat + tool-calling routing table based on live latency benchmarks:
 * 1. Groq qwen/qwen3.8-27b (~200ms, native tool calling)
 * 2. OpenRouter google/gemini-2.5-flash-lite (~1.1s, reliable tool calling)
 * 3. OpenRouter openai/gpt-4o-mini (~1.4s, rock-solid tool calling)
 * 4. Groq openai/gpt-oss-20b (~500ms, fast text fallback)
 * 5. Groq openai/gpt-oss-120b (~2.2s, deep fallback)
 */
function getChatRoutingChain(requireTools: boolean): ProviderSlot[] {
  const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY?.trim());

  const slots: ProviderSlot[] = [];

  if (hasGroq) {
    slots.push({
      provider: 'groq',
      model: 'qwen/qwen3.8-27b',
      url: GROQ_URL,
      timeoutMs: 9000,
      maxTokens: 900,
    });
  }

  if (hasOpenRouter) {
    slots.push({
      provider: 'openrouter',
      model: 'google/gemini-2.5-flash-lite',
      url: OPENROUTER_URL,
      timeoutMs: 12000,
      maxTokens: 900,
    });
    slots.push({
      provider: 'openrouter',
      model: 'openai/gpt-4o-mini',
      url: OPENROUTER_URL,
      timeoutMs: 12000,
      maxTokens: 900,
    });
  }

  if (hasGroq && !requireTools) {
    slots.push({
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
      url: GROQ_URL,
      timeoutMs: 9000,
      maxTokens: 900,
    });
  }

  if (hasGroq) {
    slots.push({
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      url: GROQ_URL,
      timeoutMs: 14000,
      maxTokens: 900,
    });
  }

  return slots;
}

function getVisionRoutingChain(): ProviderSlot[] {
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const slots: ProviderSlot[] = [];
  if (hasOpenRouter) {
    slots.push({
      provider: 'openrouter',
      model: 'google/gemini-2.5-flash-lite',
      url: OPENROUTER_URL,
      timeoutMs: 14000,
      maxTokens: 450,
    });
    slots.push({
      provider: 'openrouter',
      model: 'openai/gpt-4o-mini',
      url: OPENROUTER_URL,
      timeoutMs: 14000,
      maxTokens: 450,
    });
  }
  return slots;
}

export function stripReasoningTags(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*<think>[\s\S]*$/gi, '')
    .trim();
}

export function hasConfiguredLLMs(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim() || process.env.OPENROUTER_API_KEY?.trim());
}

export async function runLLMChat(params: {
  messages: LLMMessage[];
  tools?: LLMToolDefinition[];
  temperature?: number;
}): Promise<LLMChatResult> {
  const requireTools = Boolean(params.tools && params.tools.length > 0);
  const chain = getChatRoutingChain(requireTools);

  if (chain.length === 0) {
    return { ok: false, content: '', toolCalls: [] };
  }

  for (const slot of chain) {
    const apiKey =
      slot.provider === 'groq'
        ? process.env.GROQ_API_KEY?.trim()
        : process.env.OPENROUTER_API_KEY?.trim();

    if (!apiKey) continue;

    const started = Date.now();
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      };
      if (slot.provider === 'openrouter') {
        headers['HTTP-Referer'] = 'https://reclaim-ai-sandy.vercel.app';
        headers['X-Title'] = 'RECLAIM AI';
      }

      const body: Record<string, unknown> = {
        model: slot.model,
        messages: params.messages,
        temperature: params.temperature ?? 0.25,
        max_tokens: slot.maxTokens,
      };

      if (params.tools && params.tools.length > 0) {
        body.tools = params.tools;
        body.tool_choice = 'auto';
      }

      const res = await fetch(slot.url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(slot.timeoutMs),
      });

      if (!res.ok) {
        continue;
      }

      const data = (await res.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: LLMToolCall[];
          };
        }>;
      };

      const msg = data.choices?.[0]?.message;
      const rawContent = typeof msg?.content === 'string' ? stripReasoningTags(msg.content) : '';
      const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];

      if (!rawContent && toolCalls.length === 0) {
        continue;
      }

      return {
        ok: true,
        content: rawContent,
        toolCalls,
        modelUsed: `${slot.provider}:${slot.model}`,
        latencyMs: Date.now() - started,
      };
    } catch {
      // Automatically fail over to the next fastest model in the chain
      continue;
    }
  }

  return { ok: false, content: '', toolCalls: [] };
}

export async function runLLMVisionJSON<T>(params: {
  prompt: string;
  imageBase64: string;
  mimeType: string;
}): Promise<T | null> {
  const chain = getVisionRoutingChain();
  if (chain.length === 0) return null;

  const dataUri = `data:${params.mimeType};base64,${params.imageBase64}`;

  for (const slot of chain) {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim();
    if (!apiKey) continue;

    try {
      const res = await fetch(slot.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://reclaim-ai-sandy.vercel.app',
          'X-Title': 'RECLAIM AI',
        },
        body: JSON.stringify({
          model: slot.model,
          temperature: 0.1,
          max_tokens: slot.maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: params.prompt },
                { type: 'image_url', image_url: { url: dataUri } },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(slot.timeoutMs),
      });

      if (!res.ok) continue;

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const raw = stripReasoningTags(data.choices?.[0]?.message?.content || '');
      if (!raw) continue;

      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      return JSON.parse(cleaned) as T;
    } catch {
      continue;
    }
  }

  return null;
}
