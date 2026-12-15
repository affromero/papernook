import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { dataRoot } from "../data-dir";
import type { AiState } from "./state";
import { codexEnvironment } from "./codex";
import { apiProviders } from "thesidedoor-core/ai/providers";
import {
  LocalCliExecutor,
  type CliModelOption,
} from "thesidedoor-core/runtime/cli-bridge";
import { apiCredentials } from "./api";
import { agyEnvironment } from "./bridge/agy";
import {
  cliBridgeCacheKey,
  getCliBridgeClient,
  isCliBridgeConfigured,
} from "./bridge/cli-bridge";
import {
  configuredModel,
  readAiState,
  effortSuggestions,
  isAgentEffort,
  modelSuggestions,
  type AgentEffort,
} from "./config";
import { buildAgentInvocation, getCodexSshHost } from "./invocation";
import type { ProviderId } from "./types";

/**
 * The models a provider currently offers. Anthropic, OpenAI, and local HTTP
 * providers use live list endpoints. Codex uses its app-server model/list
 * method, locally or over SSH. Claude Code intentionally offers its moving
 * aliases because its CLI has no equivalent discovery method. Results cache
 * for 10 minutes; failures fall back to curated.
 */

const CACHE_MS = 10 * 60 * 1000;

export interface OfferedModels {
  models: string[];
  live: boolean;
  discoveryError?: string;
  effortOptions?: AgentEffort[];
  defaultEffort?: AgentEffort | null;
}

const cache = new Map<string, { at: number; offering: OfferedModels }>();

interface CodexModelListResult {
  data?: Array<{
    id?: unknown;
    model?: unknown;
    hidden?: unknown;
    isDefault?: unknown;
    defaultReasoningEffort?: unknown;
    supportedReasoningEfforts?: Array<{ reasoningEffort?: unknown }>;
  }>;
  nextCursor?: unknown;
}

interface CodexAppServerMessage {
  id?: unknown;
  result?: CodexModelListResult;
  error?: { message?: unknown };
}

interface CodexModelOffering {
  model: string;
  isDefault: boolean;
  defaultEffort: AgentEffort | null;
  effortOptions: AgentEffort[];
}

/** Discover picker-visible Codex models through the supported app-server API. */
function codexModels(
  model: string | undefined,
): Promise<Omit<OfferedModels, "live">> {
  const invocation = buildAgentInvocation(
    "codex",
    ["app-server"],
    getCodexSshHost(),
  );
  return new Promise((resolve, reject) => {
    const child = spawn(invocation.command, invocation.args, {
      stdio: ["pipe", "pipe", "pipe"],
      env: codexEnvironment(),
    });
    let settled = false;
    let buffer = "";
    let stderr = "";
    let requestId = 1;
    const offerings: CodexModelOffering[] = [];
    const timer = setTimeout(() => {
      finish(new Error("Codex model discovery timed out."));
    }, 5_000);

    function finish(error?: Error): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.stdin.end();
      child.kill("SIGTERM");
      if (error) reject(error);
      else {
        const selected =
          offerings.find((entry) => entry.model === model) ??
          offerings.find((entry) => entry.isDefault) ??
          offerings[0];
        resolve({
          models: offerings.map((entry) => entry.model),
          effortOptions: selected?.effortOptions ?? [],
          defaultEffort: selected?.defaultEffort ?? null,
        });
      }
    }

    function send(message: unknown): void {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    }

    function requestPage(cursor?: string): void {
      const params: { limit: number; includeHidden: boolean; cursor?: string } =
        {
          limit: 100,
          includeHidden: false,
        };
      if (cursor) params.cursor = cursor;
      send({ method: "model/list", id: requestId, params });
    }

    function handleLine(line: string): void {
      let message: CodexAppServerMessage;
      try {
        message = JSON.parse(line) as CodexAppServerMessage;
      } catch {
        return;
      }
      if (message.id === 0) {
        if (message.error) {
          finish(new Error("Codex app-server initialization failed."));
          return;
        }
        send({ method: "initialized", params: {} });
        requestPage();
        return;
      }
      if (message.id !== requestId) return;
      if (message.error) {
        const detail =
          typeof message.error.message === "string"
            ? `: ${message.error.message}`
            : "";
        finish(new Error(`Codex model discovery failed${detail}`));
        return;
      }
      for (const entry of message.result?.data ?? []) {
        if (entry.hidden === true) continue;
        const model =
          typeof entry.model === "string"
            ? entry.model
            : typeof entry.id === "string"
              ? entry.id
              : null;
        if (model && !offerings.some((entry) => entry.model === model)) {
          const effortOptions = (entry.supportedReasoningEfforts ?? []).flatMap(
            (option) =>
              isAgentEffort(option.reasoningEffort)
                ? [option.reasoningEffort]
                : [],
          );
          offerings.push({
            model,
            isDefault: entry.isDefault === true,
            defaultEffort: isAgentEffort(entry.defaultReasoningEffort)
              ? entry.defaultReasoningEffort
              : null,
            effortOptions,
          });
        }
      }
      const cursor = message.result?.nextCursor;
      if (typeof cursor === "string" && cursor.length > 0) {
        requestId += 1;
        requestPage(cursor);
        return;
      }
      if (offerings.length === 0) {
        finish(new Error("Codex returned no picker-visible models."));
        return;
      }
      finish();
    }

    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) handleLine(line);
        newline = buffer.indexOf("\n");
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = `${stderr}${chunk.toString()}`.slice(-500);
    });
    child.stdin.on("error", (error) => finish(error));
    child.on("error", (error) => finish(error));
    child.on("close", (code) => {
      if (!settled) {
        finish(
          new Error(
            `Codex app-server exited with code ${code ?? "unknown"}: ${stderr}`,
          ),
        );
      }
    });

    send({
      method: "initialize",
      id: 0,
      params: {
        clientInfo: {
          name: "papernook",
          title: "papernook",
          version: "0.1.0",
        },
      },
    });
  });
}

export function resetModelCache(): void {
  cache.clear();
}

function mapBridgeOffering(
  entries: readonly CliModelOption[],
  selectedModel: string | undefined,
): Omit<OfferedModels, "live"> {
  const selected =
    entries.find((entry) => entry.id === selectedModel) ??
    entries.find((entry) => entry.isDefault) ??
    entries[0];
  const effortOptions = (selected?.effortOptions ?? []).filter((effort) =>
    isAgentEffort(effort),
  );
  const defaultEffort = isAgentEffort(selected?.defaultEffort)
    ? selected.defaultEffort
    : null;
  return {
    models: entries.map((entry) => entry.id),
    ...(effortOptions.length > 0 ? { effortOptions, defaultEffort } : {}),
  };
}

export async function listOfferedModels(
  provider: ProviderId,
  state: AiState = readAiState(),
): Promise<OfferedModels> {
  if (provider === "claude-code") {
    return {
      models: modelSuggestions(provider),
      live: false,
      effortOptions: effortSuggestions(provider),
      defaultEffort: null,
    };
  }

  const isCli = provider === "codex" || provider === "agy";
  const credentials = isCli ? undefined : apiCredentials(provider, state);
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify(
        credentials ?? {
          ssh: provider === "codex" ? getCodexSshHost() : undefined,
          bridge: cliBridgeCacheKey(),
          model: configuredModel(state.selection),
        },
      ),
    )
    .digest("hex");
  const cacheKey = `${dataRoot()}:${state.revision}:${provider}:${fingerprint}`;
  if (cache.size > 100) cache.clear();
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return cached.offering;
  }
  try {
    let models: string[] | null = null;
    if (provider === "codex" || provider === "agy") {
      const useBridge =
        isCliBridgeConfigured() && (provider === "agy" || !getCodexSshHost());
      if (useBridge) {
        const bridge = getCliBridgeClient();
        if (!bridge) throw new Error("CLI bridge is not configured cleanly");
        const discovered = await bridge.models(
          provider,
          AbortSignal.timeout(10_000),
        );
        if (discovered.error || discovered.models.length === 0) {
          throw new Error(
            discovered.error || `${provider} returned no available models.`,
          );
        }
        const offering: OfferedModels = {
          ...mapBridgeOffering(
            discovered.models,
            configuredModel(state.selection),
          ),
          live: discovered.source === "live",
        };
        cache.set(cacheKey, { at: Date.now(), offering });
        return offering;
      }
      if (provider === "codex") {
        const offering = {
          ...(await codexModels(configuredModel(state.selection))),
          live: true,
        };
        cache.set(cacheKey, { at: Date.now(), offering });
        return offering;
      }
      const executor = new LocalCliExecutor({
        env: agyEnvironment(),
        allowedProviders: ["agy"],
      });
      const discovered = await executor.models(
        "agy",
        AbortSignal.timeout(5_000),
      );
      if (discovered.error || discovered.models.length === 0) {
        throw new Error(
          discovered.error || "Antigravity returned no available models.",
        );
      }
      const offering: OfferedModels = {
        ...mapBridgeOffering(
          discovered.models,
          configuredModel(state.selection),
        ),
        live: discovered.source === "live",
      };
      cache.set(cacheKey, { at: Date.now(), offering });
      return offering;
    } else {
      const adapter = apiProviders().find(
        (entry) => entry.descriptor.id === provider,
      );
      if (!adapter) throw new Error("Unknown AI provider");
      if (!credentials) throw new Error("Provider credentials are unavailable");
      models = (
        await adapter.models({
          credentials,
          signal: AbortSignal.timeout(5_000),
        })
      ).map((entry) => entry.id);
      if (provider === "openai" && !credentials.baseUrl)
        models = models.filter((id) => /^(gpt|o\d)/.test(id));
      if (provider !== "anthropic" && provider !== "ollama")
        models.sort().reverse();
    }
    if (models && models.length > 0) {
      const offering = { models, live: true };
      cache.set(cacheKey, { at: Date.now(), offering });
      return offering;
    }
  } catch {
    // fall through to curated
  }
  const effortOptions = effortSuggestions(provider);
  return {
    models: modelSuggestions(provider),
    live: false,
    discoveryError:
      "Live model discovery failed. Check the provider connection and refresh to retry.",
    ...(effortOptions.length > 0 ? { effortOptions, defaultEffort: null } : {}),
  };
}
