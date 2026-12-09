// AI Provider Abstraction — supports multiple LLM backends behind a unified interface.
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface AIMessage {
   role: "system" | "user" | "assistant" | "tool";
   content: string;
   toolCallId?: string;
   toolCalls?: AIToolCall[];
}

interface AIToolCall {
   id: string;
   name: string;
   arguments: Record<string, unknown>;
}

export interface AIToolResult {
   toolCallId: string;
   name: string;
   result: unknown;
   error?: string;
}

export interface AIResponse {
   content: string;
   toolCalls: AIToolCall[];
   usage?: {
      inputTokens?: number;
      outputTokens?: number;
   };
}

export interface AIProviderConfig {
   provider: string;
   model: string;
   apiKey?: string;
   baseUrl?: string;
   timeout: number;
   maxTokens: number;
   /** Optional reasoning switch understood by some OpenAI-compatible providers (e.g. LongCat). */
   thinking?: "enabled" | "disabled";
}

export interface AIProvider {
   generate(messages: AIMessage[], tools: AIToolDefinition[]): Promise<AIResponse>;
}

export interface AIToolDefinition {
   name: string;
   description: string;
   inputSchema: Record<string, unknown>;
}

// ─── OpenAI-compatible provider ───

export class OpenAICompatibleProvider implements AIProvider {
   private config: AIProviderConfig;

   constructor(config: AIProviderConfig) {
      this.config = config;
   }

   async generate(messages: AIMessage[], tools: AIToolDefinition[]): Promise<AIResponse> {
      const url = `${this.config.baseUrl || "https://api.openai.com/v1"}/chat/completions`;

      const body = {
         model: this.config.model,
         messages: messages.map((m) => ({
            role: m.role === "tool" ? "tool" : m.role,
            content: m.content,
            tool_call_id: m.toolCallId,
            tool_calls: m.toolCalls?.map((tc) => ({
               id: tc.id,
               type: "function",
               function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
            })),
         })),
         tools: tools.length > 0
            ? tools.map((t) => ({
                 type: "function",
                 function: { name: t.name, description: t.description, parameters: t.inputSchema },
              }))
            : undefined,
         max_tokens: this.config.maxTokens,
         temperature: 0.1,
         // Optional provider switch (AI_THINKING=disabled): reasoning models such as LongCat-2.0 answer several times faster without it.
         ...(this.config.thinking ? { thinking: { type: this.config.thinking } } : {}),
      };

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.config.timeout);

      try {
         const response = await fetch(url, {
            method: "POST",
            headers: {
               "Content-Type": "application/json",
               Authorization: `Bearer ${this.config.apiKey}`,
            },
            body: JSON.stringify(body),
            signal: controller.signal,
         });

         if (!response.ok) {
            throw new Error(`AI provider error: ${response.status} ${response.statusText}`);
         }


         const data = await response.json() as any;
         const choice = data.choices?.[0];
         if (!choice) throw new Error("No response from AI provider");

         const toolCalls: AIToolCall[] = [];
         if (choice.message?.tool_calls) {
            for (const tc of choice.message.tool_calls) {
               toolCalls.push({
                  id: tc.id,
                  name: tc.function.name,
                  arguments: JSON.parse(tc.function.arguments || "{}"),
               });
            }
         }

         return {
            content: choice.message?.content || "",
            toolCalls,
            usage: data.usage
               ? { inputTokens: data.usage.prompt_tokens, outputTokens: data.usage.completion_tokens }
               : undefined,
         };
      } finally {
         clearTimeout(timeout);
      }
   }
}

// ─── Mock provider for testing/demo ───

export class MockAIProvider implements AIProvider {
   async generate(messages: AIMessage[], tools: AIToolDefinition[]): Promise<AIResponse> {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg?.role === "tool") {
         return { content: `Retrieved authorized XD Resource Portal data: ${lastMsg.content}`, toolCalls: [] };
      }
      const question = lastMsg?.content?.toLowerCase() || "";
      // A direct provider unit test may omit definitions; the route always
      // supplies the registry and then this guard permits only registered names.
      const hasTool = (name: string) => tools.length === 0 || tools.some((tool) => tool.name === name);

      // Simple pattern matching for demo
      if (question.includes("bench") && hasTool("getBenchResources")) {
         return {
            content: "",
            toolCalls: [{ id: "call_1", name: "getBenchResources", arguments: {} }],
         };
      }
      if (question.includes("available") && question.includes("30") && hasTool("getBenchResources")) {
         return {
            content: "",
            toolCalls: [{ id: "call_1", name: "getBenchResources", arguments: { horizon: "30_DAYS" } }],
         };
      }
      if (question.includes("java") && hasTool("searchResources")) {
         return {
            content: "",
            toolCalls: [{ id: "call_1", name: "searchResources", arguments: { skill: "Java" } }],
         };
      }
      return {
         content: "I can help you with resource queries. Try asking about bench, availability, skills, projects, or forecasts.",
         toolCalls: [],
      };
   }
}

// ─── Factory ───

export function createAIProvider(config: AIProviderConfig): AIProvider {
   switch (config.provider) {
      case "openai":
      case "anthropic":
      case "longcat":
      case "gemini":
         return new OpenAICompatibleProvider(config);
      case "mock":
         return new MockAIProvider();
      default:
         return new OpenAICompatibleProvider(config);
   }
}

export function getDefaultProviderConfig(): AIProviderConfig {
   return {
      provider: process.env.AI_PROVIDER || "mock",
      model: process.env.AI_MODEL || "gpt-4o-mini",
      apiKey: process.env.AI_API_KEY,
      baseUrl: process.env.AI_BASE_URL,
      timeout: Number(process.env.AI_TIMEOUT || 30000),
      maxTokens: Number(process.env.AI_MAX_TOKENS || 2048),
      thinking: process.env.AI_THINKING === "disabled" || process.env.AI_THINKING === "enabled" ? process.env.AI_THINKING : undefined,
   };
}

// ─── Configuration validation ───

export interface AIHealthStatus {
   status: "READY" | "MISCONFIGURED" | "DISABLED" | "UNAVAILABLE";
   provider: string;
   model: string;
   baseUrl?: string;
   toolCalling: boolean;
   streaming: boolean;
   message?: string;
}

export function getAIHealthStatus(): AIHealthStatus {
   const enabled = process.env.AI_ENABLED === "true";
   const config = getDefaultProviderConfig();

   if (!enabled && process.env.AI_PROVIDER !== "mock") {
      return { status: "DISABLED", provider: config.provider, model: config.model, toolCalling: true, streaming: false };
   }

   const isProduction = process.env.NODE_ENV === "production";
   const isMock = config.provider === "mock";

   if (isProduction && isMock) {
      return { status: "MISCONFIGURED", provider: config.provider, model: config.model, toolCalling: true, streaming: false, message: "Mock provider not allowed in production" };
   }

   if (!isMock && !config.apiKey) {
      return { status: "MISCONFIGURED", provider: config.provider, model: config.model, toolCalling: true, streaming: false, message: "API key missing" };
   }

   if (!isMock && !config.model) {
      return { status: "MISCONFIGURED", provider: config.provider, model: config.model, toolCalling: true, streaming: false, message: "Model not configured" };
   }

   if (!isMock && config.provider !== "openai" && !config.baseUrl) {
      return { status: "MISCONFIGURED", provider: config.provider, model: config.model, toolCalling: false, streaming: false, message: "This provider requires an OpenAI-compatible base URL" };
   }

   return {
      status: "READY",
      provider: config.provider,
      model: config.model,
      baseUrl: config.baseUrl,
      toolCalling: true,
      streaming: false,
   };
}

export function isAIEnabled(): boolean {
   return process.env.AI_ENABLED === "true" || process.env.AI_PROVIDER === "mock";
}

// ─── Provider compatibility docs ───

export const PROVIDER_COMPATIBILITY: Record<string, { mode: string; baseUrl?: string; toolCalling: boolean; streaming: boolean }> = {
   openai: { mode: "OpenAI Chat Completions protocol", baseUrl: "https://api.openai.com/v1", toolCalling: true, streaming: false },
   longcat: { mode: "openai-compatible", toolCalling: true, streaming: false },
   gemini: { mode: "openai-compatible", toolCalling: true, streaming: false },
   anthropic: { mode: "openai-compatible", toolCalling: true, streaming: false },
   mock: { mode: "native", toolCalling: true, streaming: false },
};
