import crypto from "node:crypto";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import { execFile } from "node:child_process";

// A dedicated Skill Router Slack app can be overridden for testing, but the
// existing Sam XA Automation app is now the default client for this router.
const clientId = process.env.SKILL_ROUTER_SLACK_CLIENT_ID || "2275183503.11294233247015";
const port = 3118;
const redirectUri = `http://127.0.0.1:${port}/callback`;
const scopes = [
  "channels:read", "channels:history", "chat:write", "users:read",
  "users:read.email", "search:read.public", "search:read.private",
].join(",");
const verifier = crypto.randomBytes(32).toString("base64url");
const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
const state = crypto.randomBytes(16).toString("hex");
const authorize = new URL("https://slack.com/oauth/v2_user/authorize");
authorize.searchParams.set("client_id", clientId);
authorize.searchParams.set("redirect_uri", redirectUri);
authorize.searchParams.set("response_type", "code");
authorize.searchParams.set("scope", scopes);
authorize.searchParams.set("state", state);
authorize.searchParams.set("code_challenge", challenge);
authorize.searchParams.set("code_challenge_method", "S256");

const tokenDir = `${os.homedir()}/.skill-router`;
const tokenPath = process.env.SKILL_ROUTER_SLACK_TOKEN_FILE || `${tokenDir}/slack-token.json`;

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, redirectUri);
  if (url.pathname !== "/callback") {
    response.writeHead(404).end("Not found");
    return;
  }
  if (url.searchParams.get("state") !== state) {
    response.writeHead(400).end("OAuth state mismatch. You can close this tab.");
    server.close();
    process.exitCode = 1;
    return;
  }
  const error = url.searchParams.get("error");
  if (error) {
    response.writeHead(400).end(`Slack authorization failed: ${error}`);
    server.close();
    process.exitCode = 1;
    return;
  }
  const code = url.searchParams.get("code");
  if (!code) {
    response.writeHead(400).end("No authorization code returned. You can close this tab.");
    server.close();
    process.exitCode = 1;
    return;
  }
  try {
    const body = new URLSearchParams({
      client_id: clientId,
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    });
    const result = await fetch("https://slack.com/api/oauth.v2.user.access", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const payload = await result.json();
    if (!payload.ok || !payload.authed_user?.access_token) {
      throw new Error(payload.error || "Slack did not return an access token");
    }
    fs.mkdirSync(tokenDir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(tokenPath, JSON.stringify({
      access_token: payload.authed_user.access_token,
      refresh_token: payload.authed_user.refresh_token,
      expires_in: payload.authed_user.expires_in,
      obtained_at: Date.now(),
      team: payload.team,
    }, null, 2), { mode: 0o600 });
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<h2>Slack connected.</h2><p>You can close this tab and return to Skill Router.</p>");
    console.log(`Slack OAuth complete. Token saved to ${tokenPath}`);
  } catch (caught) {
    response.writeHead(500).end(`Slack token exchange failed: ${caught.message}`);
    process.exitCode = 1;
  } finally {
    setTimeout(() => server.close(), 250);
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log("Opening Slack authorization in your browser...");
  console.log(authorize.toString());
  execFile("open", [authorize.toString()]);
});

setTimeout(() => {
  console.error("Timed out waiting for Slack authorization.");
  server.close();
  process.exit(1);
}, 5 * 60 * 1000).unref();
