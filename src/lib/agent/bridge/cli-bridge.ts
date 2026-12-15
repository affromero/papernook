import { createHash } from "node:crypto";
import {
  CLI_ATTACHMENT_MIME_TYPES,
  CLI_EFFORT_LEVELS,
  CliBridgeClient,
  CliBridgeError,
  resolveCliBridgeConfig,
  type CliAttachmentInput,
  type CliAttachmentMimeType,
  type CliEffortLevel,
  type CliExecRequest,
} from "thesidedoor-core/runtime/cli-bridge";
import type { ExecutionObserver } from "thesidedoor-core/observability";
import { ProcessExecutionError } from "thesidedoor-core/runtime/process";
import { readImageBase64 } from "../attachments";
import type { AgentEffort } from "../config";

export function isCliBridgeConfigured(): boolean {
  return Boolean(
    process.env.SIDEDOOR_CLI_BRIDGE_SOCKET?.trim() ||
    process.env.SIDEDOOR_CLI_BRIDGE_URL?.trim(),
  );
}

export function getCliBridgeClient(): CliBridgeClient | null {
  const config = resolveCliBridgeConfig(process.env);
  if (!config) return null;
  return new CliBridgeClient(config);
}

export function cliBridgeCacheKey(): string {
  const socket = process.env.SIDEDOOR_CLI_BRIDGE_SOCKET?.trim() ?? "";
  const url = process.env.SIDEDOOR_CLI_BRIDGE_URL?.trim() ?? "";
  const token = process.env.SIDEDOOR_CLI_BRIDGE_TOKEN?.trim() ?? "";
  const tokenFile = process.env.SIDEDOOR_CLI_BRIDGE_TOKEN_FILE?.trim() ?? "";
  if (!socket && !url) return "local";
  return createHash("sha256")
    .update(JSON.stringify({ socket, url, token, tokenFile }))
    .digest("hex")
    .slice(0, 16);
}

export function toBridgeEffort(
  effort: AgentEffort | undefined,
): CliEffortLevel | undefined {
  if (!effort) return undefined;
  if ((CLI_EFFORT_LEVELS as readonly string[]).includes(effort)) {
    return effort as CliEffortLevel;
  }
  throw new Error(
    `Thinking effort "${effort}" is not supported over the Sidedoor Host CLI Bridge.`,
  );
}

export function toBridgeAttachments(
  images: readonly string[] | undefined,
): CliAttachmentInput[] | undefined {
  if (!images || images.length === 0) return undefined;
  return images.map((filePath) => {
    const { mediaType, data } = readImageBase64(filePath);
    if (!(CLI_ATTACHMENT_MIME_TYPES as readonly string[]).includes(mediaType)) {
      throw new Error(
        `Unsupported image media type for CLI bridge: ${mediaType}`,
      );
    }
    return {
      mimeType: mediaType as CliAttachmentMimeType,
      base64: data,
    };
  });
}

export async function* streamViaCliBridge(
  request: CliExecRequest,
  options: {
    signal?: AbortSignal;
    maxOutputChars?: number;
    observer: ExecutionObserver;
    formatError?: (error: CliBridgeError) => Error;
  },
): AsyncGenerator<string> {
  options.signal?.throwIfAborted();
  const client = getCliBridgeClient();
  if (!client) {
    throw new CliBridgeError(
      "unavailable",
      "Sidedoor Host CLI Bridge is configured without a valid endpoint or token.",
    );
  }
  let outputChars = 0;
  let produced = false;
  let failure = "";
  try {
    for await (const event of client.streamExec(request, options.signal)) {
      if (event.type === "usage") {
        options.observer.usage(event.usage);
        continue;
      }
      if (event.type === "failure") {
        failure = (failure ? `${failure}\n` : "") + event.message;
        continue;
      }
      if (event.type === "text") {
        outputChars += event.text.length;
        if (options.maxOutputChars && outputChars > options.maxOutputChars) {
          throw new ProcessExecutionError("output_limit");
        }
        produced ||= Boolean(event.text.trim());
        yield event.text;
        continue;
      }
      if (event.type === "done") {
        if (event.usage) options.observer.usage(event.usage);
        if (!event.ok) {
          const message =
            event.error ||
            failure ||
            `${request.provider}: CLI bridge execution failed`;
          const bridgeError = new CliBridgeError(
            event.code ?? "exit_failed",
            message,
            { exitCode: event.exitCode },
          );
          throw options.formatError
            ? options.formatError(bridgeError)
            : bridgeError;
        }
        if (!produced && event.finalText) {
          outputChars += event.finalText.length;
          if (options.maxOutputChars && outputChars > options.maxOutputChars) {
            throw new ProcessExecutionError("output_limit");
          }
          produced = Boolean(event.finalText.trim());
          yield event.finalText;
        }
      }
    }
    if (!produced) {
      throw new Error(`${request.provider}: no output produced.`);
    }
  } catch (error) {
    if (error instanceof CliBridgeError && options.formatError) {
      throw options.formatError(error);
    }
    throw error;
  }
}
