import {
  CliBridgeError,
  LocalCliExecutor,
} from "thesidedoor-core/runtime/cli-bridge";
import type { ExecutionObserver } from "thesidedoor-core/observability";
import { ProcessExecutionError } from "thesidedoor-core/runtime/process";
import { configuredModel, readAgentConfig } from "../config";
import { minimalAgentEnvironment } from "../invocation";
import { observeAgentStream } from "../platform/observed-stream";
import {
  DEFAULT_TIMEOUT_MS,
  type AgentProvider,
  type AgentTurn,
} from "../types";
import { isCliBridgeConfigured, streamViaCliBridge } from "./cli-bridge";

export function agyEnvironment(): NodeJS.ProcessEnv {
  return minimalAgentEnvironment(["ANTIGRAVITY_HOME", "AGY_HOME"]);
}

async function executeAgy(turn: AgentTurn): Promise<string> {
  let text = "";
  for await (const chunk of streamAgy(turn)) text += chunk;
  return text.trim();
}

function streamAgy(turn: AgentTurn): AsyncGenerator<string> {
  return observeAgentStream("agy", turn, {
    prepare() {
      const config = readAgentConfig();
      return {
        model: configuredModel(config),
        open(observer) {
          const signal = AbortSignal.any([
            observer.signal,
            AbortSignal.timeout(turn.timeoutMs ?? DEFAULT_TIMEOUT_MS),
          ]);
          return streamAgyRaw({ ...turn, signal }, config, observer);
        },
      };
    },
  });
}

async function* streamAgyRaw(
  turn: AgentTurn,
  config: ReturnType<typeof readAgentConfig>,
  observer: ExecutionObserver,
): AsyncGenerator<string> {
  turn.signal?.throwIfAborted();
  if (turn.images && turn.images.length > 0) {
    throw new Error(
      "agy: image attachments are not supported by the Antigravity CLI.",
    );
  }
  const model = configuredModel(config);
  const request = {
    provider: "agy" as const,
    ...(model ? { model } : {}),
    systemPrompt: turn.system,
    prompt: turn.prompt,
    streaming: true,
    useWebSearch: Boolean(turn.allowWeb),
    timeoutMs: turn.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  };

  if (isCliBridgeConfigured()) {
    yield* streamViaCliBridge(request, {
      signal: turn.signal,
      maxOutputChars: turn.maxOutputChars,
      observer,
    });
    return;
  }

  const executor = new LocalCliExecutor({
    env: agyEnvironment(),
    allowedProviders: ["agy"],
    allowWebSearch: Boolean(turn.allowWeb),
  });
  let outputChars = 0;
  let produced = false;
  let failure = "";
  for await (const event of executor.exec(request, turn.signal)) {
    if (event.type === "usage") {
      observer.usage(event.usage);
      continue;
    }
    if (event.type === "failure") {
      failure = (failure ? `${failure}\n` : "") + event.message;
      continue;
    }
    if (event.type === "text") {
      outputChars += event.text.length;
      if (turn.maxOutputChars && outputChars > turn.maxOutputChars) {
        throw new ProcessExecutionError("output_limit");
      }
      produced ||= Boolean(event.text.trim());
      yield event.text;
      continue;
    }
    if (event.type === "done") {
      if (event.usage) observer.usage(event.usage);
      if (!event.ok) {
        const message = event.error || failure || "agy: execution failed";
        if (event.code === "start_failed") {
          throw new Error(
            "agy: failed to spawn. Install the Antigravity CLI on the host or configure the Sidedoor Host CLI Bridge.",
          );
        }
        throw new CliBridgeError(event.code ?? "exit_failed", message, {
          exitCode: event.exitCode,
        });
      }
      if (!produced && event.finalText) {
        outputChars += event.finalText.length;
        if (turn.maxOutputChars && outputChars > turn.maxOutputChars) {
          throw new ProcessExecutionError("output_limit");
        }
        produced = Boolean(event.finalText.trim());
        yield event.finalText;
      }
    }
  }
  if (!produced) {
    throw new Error("agy: no output produced.");
  }
}

export const agyProvider: AgentProvider = {
  id: "agy",
  capabilities: { web: true, vision: false, unboundedContext: true },
  execute: executeAgy,
  stream: streamAgy,
};
