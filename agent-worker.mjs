import { Agent } from "@cursor/sdk";
import fs from "node:fs";
import os from "node:os";
import readline from "node:readline";

const agents = new Map();
let configuredMcp;

function loadConfiguredMcp() {
  if (configuredMcp) return configuredMcp;
  const path = process.env.SKILL_ROUTER_MCP_CONFIG || `${os.homedir()}/.cursor/mcp.json`;
  try {
    const parsed = JSON.parse(fs.readFileSync(path, "utf8"));
    configuredMcp = parsed.mcpServers || {};
  } catch {
    configuredMcp = {};
  }
  return configuredMcp;
}

function loadGleanMcp() {
  try {
    const urlConfig = JSON.parse(fs.readFileSync(`${os.homedir()}/.glean/mcp-server-url.json`, "utf8"));
    const credentials = JSON.parse(fs.readFileSync(`${os.homedir()}/.glean/mcp-credentials.json`, "utf8"));
    const token = credentials.tokens?.access_token;
    if (!urlConfig.serverUrl || !token) return null;
    return {
      type: "http",
      url: urlConfig.serverUrl,
      headers: { Authorization: `Bearer ${token}` },
    };
  } catch {
    return null;
  }
}

function loadSlackMcp() {
  const url = process.env.SKILL_ROUTER_SLACK_MCP_URL;
  if (!url) return null;
  const config = { type: "http", url };
  if (process.env.SKILL_ROUTER_SLACK_MCP_TOKEN) {
    config.headers = { Authorization: `Bearer ${process.env.SKILL_ROUTER_SLACK_MCP_TOKEN}` };
  }
  return config;
}

async function getAgent(connectorNames = []) {
  const profileKey = [...connectorNames].sort().join(",");
  if (!agents.has(profileKey)) {
    const options = {
      model: { id: process.env.SKILL_ROUTER_MODEL || "composer-2.5" },
      local: { cwd: process.cwd() },
    };
    const configured = loadConfiguredMcp();
    const selected = {};
    for (const name of connectorNames) {
      if (configured[name]) selected[name] = configured[name];
      if (name === "glean" && !selected.glean) {
        const glean = loadGleanMcp();
        if (glean) selected.glean = glean;
      }
      if (name === "slack" && !selected.slack) {
        const slack = loadSlackMcp();
        if (slack) selected.slack = slack;
      }
    }
    if (Object.keys(selected).length) options.mcpServers = selected;
    if (process.env.CURSOR_API_KEY) options.apiKey = process.env.CURSOR_API_KEY;
    agents.set(profileKey, await Agent.create(options));
  }
  return agents.get(profileKey);
}

async function runRequest(prompt, connectorNames) {
  const run = await (await getAgent(connectorNames)).send(prompt);
  return await run.wait();
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  try {
    const { prompt, connectors = [] } = JSON.parse(line);
    const result = await runRequest(prompt, connectors);
    process.stdout.write(`${JSON.stringify({ status: result.status, result: result.result || "" })}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ status: "error", message: error?.message || String(error) })}\n`);
  }
}

for (const agent of agents.values()) {
  if (agent?.close) await agent.close();
}
