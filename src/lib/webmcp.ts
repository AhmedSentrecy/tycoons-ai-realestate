import { parseSearchQuery } from "@/lib/propertySearch";
import { mentionsPayment } from "@/lib/unitPaymentQuote";
import { TOOL_DEFINITIONS } from "./mcpToolDefinitions";
import { agentResultCount, recordAgentToolCall } from "@/lib/agentUsage";

type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (input: Record<string, unknown>) => Promise<unknown> | unknown;
  annotations?: {
    readOnlyHint?: boolean;
    untrustedContentHint?: boolean;
  };
};

type ModelContext = {
  registerTool?: (
    tool: ToolDefinition,
    options?: { signal?: AbortSignal },
  ) => Promise<void> | void;
  provideContext?: (context: { tools: ToolDefinition[] }) => Promise<void> | void;
};

let registrationStarted = false;

async function callPublicTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  // Preserve the existing shortlist privacy rule: never forward contact details.
  if (name === "search_properties" && (typeof args.query !== "string" ||
      args.query.trim().length < 2 || args.query.length > 300 ||
      /@|(?:[0-9٠-٩۰-۹][\s().-]*){10}/.test(args.query))) {
    throw new Error("Use property criteria only; remove contact details.");
  }
  if (name === "search_properties" && args.project_name !== undefined &&
      (typeof args.project_name !== "string" || args.project_name.length < 2 || args.project_name.length > 160 ||
       /[@:/]|(?:[0-9٠-٩۰-۹][\s().-]*){10}/.test(args.project_name))) {
    throw new Error("Use the project name only.");
  }
  const monthly = name === "search_properties" && typeof args.query === "string" &&
    parseSearchQuery(args.query).monthlyInstallmentMax !== null;
  const id = crypto.randomUUID();
  // Use the same origin and the same public read-only handlers as external MCP.
  // No credentials or automatic fallback to an older inventory snapshot.
  const response = await fetch("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "MCP-Protocol-Version": "2025-11-25",
      "X-Tycoons-Channel": "webmcp",
    },
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }),
  });
  if (!response.ok || response.redirected) throw new Error("Could not verify current inventory. Try again.");
  const body = await response.json();
  if (body?.jsonrpc !== "2.0" || body.id !== id || body.error || body.result?.isError !== false ||
      !body.result.structuredContent || typeof body.result.structuredContent !== "object" ||
      Array.isArray(body.result.structuredContent)) {
    throw new Error("Could not verify current inventory or request. Try again.");
  }
  const data = body.result.structuredContent as Record<string, unknown>;
  if (!monthly) return data;
  // Screen/voice still check the raw terms against the inventory snapshot.
  // The browser's agent only needs the checked payment result, not older texts.
  if (!Array.isArray(data.results)) throw new Error("Invalid inventory results");
  const withoutPaymentReasons = (lines: unknown) => Array.isArray(lines)
    ? lines.filter((line): line is string => typeof line === "string" && !mentionsPayment(line))
    : [];
  const results = data.results.map(row => {
    const { down_payment: _down, installments: _term, project_expert: _expert,
      payment_details: payment, reasons, differences, ...property } = row;
    const { confirmed_payment, rough_monthly } = payment ?? {};
    return { ...property, payment_details: { confirmed_payment, rough_monthly },
      reasons: withoutPaymentReasons(reasons), differences: withoutPaymentReasons(differences) };
  });
  return { ...data, results };
}

// Server records these forwarded calls once. The channel header is only a usage label.
const tools: ToolDefinition[] = TOOL_DEFINITIONS.map(({ name, description, inputSchema, annotations }) => ({
  name, description, inputSchema,
  annotations: { readOnlyHint: annotations.readOnlyHint, untrustedContentHint: true },
  execute: args => callPublicTool(name, args),
}));

// Retained for independent local tool callers/tests; forwarded tools do not use it.
// Wraps a tool so every call an AI agent makes is counted in agent_tool_calls.
// Logging runs in the background and never delays or changes the tool's answer.
export function withUsageLogging(tool: ToolDefinition): ToolDefinition {
  return {
    ...tool,
    async execute(input) {
      const args = input && typeof input === "object" ? input : {};
      const usage = {
        channel: "webmcp" as const,
        tool: tool.name,
        query: args.query ?? args.request,
        client: typeof navigator !== "undefined" ? navigator.userAgent : null,
        pagePath: typeof window !== "undefined" ? window.location.pathname : null,
      };
      try {
        const result = await tool.execute(args);
        void recordAgentToolCall({ ...usage, ok: true, resultCount: agentResultCount(result) });
        return result;
      } catch (error) {
        void recordAgentToolCall({ ...usage, ok: false });
        throw error;
      }
    },
  };
}

export async function registerWebMcpTools(): Promise<void> {
  if (registrationStarted || typeof document === "undefined" || typeof navigator === "undefined") return;

  const modern = (document as Document & { modelContext?: ModelContext }).modelContext;
  const legacy = (navigator as Navigator & { modelContext?: ModelContext }).modelContext;
  const context = modern ?? legacy;
  if (!context) return;

  registrationStarted = true;
  try {
    if (typeof context.registerTool === "function") {
      const controller = new AbortController();
      window.addEventListener("pagehide", () => controller.abort(), { once: true });
      await Promise.all(
        tools.map((tool) => Promise.resolve(context.registerTool?.(tool, { signal: controller.signal }))),
      );
      return;
    }

    if (typeof context.provideContext === "function") {
      await context.provideContext({ tools });
    }
  } catch (error) {
    registrationStarted = false;
    console.warn("[Tycoons] WebMCP registration failed", error);
  }
}
