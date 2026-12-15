import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startCliBridgeServer,
  type CliBridgeServer,
} from "thesidedoor-core/runtime/cli-bridge";
import { configureTestAgent } from "../../../helpers/agent";
import {
  getProvider,
  providerStatus,
  resetProviderStatusCache,
} from "@/lib/agent/registry";
import { listOfferedModels, resetModelCache } from "@/lib/agent/models";
import { readAiState } from "@/lib/agent/config";

const TEST_TOKEN = "papernook-bridge-test-secret-0123456789";
// Minimal 1x1 transparent PNG
const ONE_PX_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

function writeExecutable(pathname: string, body: string): void {
  fs.writeFileSync(pathname, `#!${process.execPath}\n${body}\n`, {
    mode: 0o755,
  });
}

describe("Sidedoor Host CLI Bridge and Antigravity (agy) provider", () => {
  let tmpDir = "";
  let dataDir = "";
  let imagePath = "";
  let codexImageLog = "";
  let server: CliBridgeServer | null = null;
  let socketPath = "";

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "papernook-bridge-"));
    dataDir = path.join(tmpDir, "data");
    const binDir = path.join(tmpDir, "bin");
    const homeDir = path.join(tmpDir, "home");
    socketPath = path.join(tmpDir, "cli-bridge.sock");
    imagePath = path.join(dataDir, "crop.png");
    codexImageLog = path.join(tmpDir, "codex-images.json");
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(path.join(homeDir, ".claude"), { recursive: true });
    fs.mkdirSync(path.join(homeDir, ".codex"), { recursive: true });
    fs.writeFileSync(imagePath, ONE_PX_PNG);
    fs.writeFileSync(
      path.join(homeDir, ".claude", ".credentials.json"),
      JSON.stringify({
        claudeAiOauth: {
          accessToken: "test-token",
          expiresAt: Date.now() + 3_600_000,
        },
      }),
    );
    fs.writeFileSync(
      path.join(homeDir, ".codex", "auth.json"),
      JSON.stringify({
        tokens: { access_token: "test-codex-token", account_id: "acct-1" },
      }),
    );

    vi.stubEnv("PAPERNOOK_DATA_DIR", dataDir);
    await configureTestAgent({ provider: "codex" });

    writeExecutable(
      path.join(binDir, "claude"),
      `
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('2.1.283 (Claude Code)'); process.exit(0); }
if (args[0] === 'auth' && args[1] === 'status') {
  console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max', email: 'reader@example.com' }));
  process.exit(0);
}
process.stdin.resume();
process.stdin.on('end', () => {
  console.log(JSON.stringify({
    type: 'result',
    subtype: 'success',
    result: 'claude-bridge-answer',
    usage: { input_tokens: 15, output_tokens: 6, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
  }));
});
`,
    );

    writeExecutable(
      path.join(binDir, "codex"),
      `
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('codex-cli 0.177.4'); process.exit(0); }
if (args[0] === 'login' && args[1] === 'status') { console.log('Logged in using ChatGPT'); process.exit(0); }
if (args[0] === 'app-server') {
  let buf = '';
  process.stdin.on('data', chunk => {
    buf += chunk.toString();
    let idx;
    while ((idx = buf.indexOf('\\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id === 0) process.stdout.write(JSON.stringify({ id: 0, result: {} }) + '\\n');
      else if (msg.method === 'model/list') {
        process.stdout.write(JSON.stringify({
          id: msg.id,
          result: {
            data: [{
              model: 'gpt-5.6-codex',
              displayName: 'GPT-5.6 Codex',
              isDefault: true,
              defaultReasoningEffort: 'medium',
              supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'medium' }]
            }],
            nextCursor: null
          }
        }) + '\\n');
      }
    }
  });
  return;
}
const stagedImages = [];
for (let i = 0; i < args.length; i++) {
  if ((args[i] === '-i' || args[i] === '--image') && args[i + 1]) {
    stagedImages.push({ path: args[i + 1], size: fs.statSync(args[i + 1]).size });
  }
}
fs.writeFileSync(${JSON.stringify(codexImageLog)}, JSON.stringify(stagedImages));
process.stdin.resume();
process.stdin.on('end', () => {
  const outIdx = args.indexOf('-o');
  const reply = 'codex-bridge-answer:' + stagedImages.length;
  if (outIdx >= 0 && args[outIdx + 1]) fs.writeFileSync(args[outIdx + 1], reply);
  console.log(JSON.stringify({ type: 'item.completed', item: { id: 'a', type: 'agent_message', text: reply } }));
  console.log(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 20, cached_input_tokens: 0, output_tokens: 8 } }));
});
`,
    );

    writeExecutable(
      path.join(binDir, "agy"),
      `
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('agy 1.5.30'); process.exit(0); }
if (args[0] === 'login' && args[1] === '--status') { console.log('Logged in as reader@example.com'); process.exit(0); }
if (args[0] === 'models') {
  console.log('gemini-4-neon-medium\\tGemini 4 Neon (Medium)\\ngemini-4-neon-high\\tGemini 4 Neon (High)');
  process.exit(0);
}
if (args[0] === 'conversations' && args[1] === 'clean') { process.exit(0); }
process.stdin.resume();
process.stdin.on('end', () => {
  const reply = 'agy-bridge-answer';
  console.log(JSON.stringify({ event: 'init', init: { conversation_id: 'conv-pn-1', permission_mode: 'request-review' } }));
  console.log(JSON.stringify({ event: 'step_update', step_update: { step_index: 0, step_type: 'agent_response', text_delta: reply, state: 'DONE' } }));
  console.log(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: reply, usage: { input_tokens: 14, output_tokens: 7 } } }));
});
`,
    );

    server = await startCliBridgeServer({
      listen: { socketPath },
      token: TEST_TOKEN,
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH ?? ""}`,
        HOME: homeDir,
      },
      commands: {
        "claude-code": path.join(binDir, "claude"),
        codex: path.join(binDir, "codex"),
        agy: path.join(binDir, "agy"),
      },
    });
    vi.stubEnv("SIDEDOOR_CLI_BRIDGE_SOCKET", socketPath);
    vi.stubEnv("SIDEDOOR_CLI_BRIDGE_TOKEN", TEST_TOKEN);
    vi.stubEnv("PATH", "");
    resetProviderStatusCache();
    resetModelCache();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    resetProviderStatusCache();
    resetModelCache();
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("checks readiness, discovers models, and executes claude-code, codex (with base64 image staging), and agy over the host bridge", async () => {
    const state = readAiState();
    await expect(providerStatus("claude-code", state)).resolves.toBe("ready");
    await expect(providerStatus("codex", state)).resolves.toBe("ready");
    await expect(providerStatus("agy", state)).resolves.toBe("ready");

    const codexOffered = await listOfferedModels("codex", state);
    expect(codexOffered).toMatchObject({
      live: true,
      models: ["gpt-5.6-codex"],
      defaultEffort: "medium",
      effortOptions: ["low", "medium"],
    });

    const agyOffered = await listOfferedModels("agy", state);
    expect(agyOffered).toMatchObject({
      live: true,
      models: ["gemini-4-neon-medium", "gemini-4-neon-high"],
    });

    const claudeText = await getProvider("claude-code").execute({
      system: "Summarize.",
      prompt: "Paper abstract",
      allowWeb: false,
    });
    expect(claudeText).toBe("claude-bridge-answer");

    const codexText = await getProvider("codex").execute({
      system: "Inspect figure.",
      prompt: "Describe this crop",
      images: [imagePath],
      allowWeb: false,
    });
    expect(codexText).toBe("codex-bridge-answer:1");
    const staged = JSON.parse(fs.readFileSync(codexImageLog, "utf8")) as Array<{
      path: string;
      size: number;
    }>;
    expect(staged).toHaveLength(1);
    expect(staged[0]!.size).toBe(ONE_PX_PNG.length);
    // Bridge staged a temporary copy on the host instead of passing the app container path directly.
    expect(staged[0]!.path).not.toBe(imagePath);

    const agyText = await getProvider("agy").execute({
      system: "Summarize.",
      prompt: "Paper abstract",
      allowWeb: false,
    });
    expect(agyText).toBe("agy-bridge-answer");
  });

  it("fails closed when the bridge rejects auth and rejects image attachments on agy", async () => {
    await expect(
      getProvider("agy").execute({
        system: "Inspect.",
        prompt: "Look at image",
        images: [imagePath],
      }),
    ).rejects.toThrow(/image attachments are not supported/i);

    vi.stubEnv("SIDEDOOR_CLI_BRIDGE_TOKEN", "invalid-token-0123456789");
    resetProviderStatusCache();
    await expect(providerStatus("agy", readAiState())).resolves.toBe(
      "unreachable",
    );
    await expect(
      getProvider("agy").execute({
        system: "Summarize.",
        prompt: "Paper abstract",
      }),
    ).rejects.toThrow(/unauthorized|token|401/i);
  });
});
