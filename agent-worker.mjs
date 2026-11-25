import { Agent } from "@cursor/sdk";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const agents = new Map();
let configuredMcp;
let opshubClient;
let zendeskClient;

const postedNoteStatePath = process.env.SKILL_ROUTER_POSTED_NOTES_FILE
  || `${os.homedir()}/.skill-router/posted-opshub-notes.json`;

function noteFingerprint(customerUuid, body) {
  return crypto.createHash("sha256")
    .update(`${customerUuid}\n${body.trim()}`)
    .digest("hex");
}

function loadPostedNoteState() {
  try {
    const value = JSON.parse(fs.readFileSync(postedNoteStatePath, "utf8"));
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

function rememberPostedNote(customerUuid, body) {
  const state = loadPostedNoteState();
  state[noteFingerprint(customerUuid, body)] = { customerUuid, postedAt: new Date().toISOString() };
  try { fs.mkdirSync(path.dirname(postedNoteStatePath), { recursive: true }); } catch {}
  try { fs.writeFileSync(postedNoteStatePath, `${JSON.stringify(state)}\n`); } catch {}
}

function wasPostedAlready(customerUuid, body) {
  return Object.prototype.hasOwnProperty.call(loadPostedNoteState(), noteFingerprint(customerUuid, body));
}

function loadConfiguredMcp() {
  if (configuredMcp) return configuredMcp;
  const path = process.env.SKILL_ROUTER_MCP_CONFIG || `${os.homedir()}/.cursor/mcp.json`;
  try {
    const parsed = JSON.parse(fs.readFileSync(path, "utf8"));
    const servers = parsed.mcpServers || {};
    configuredMcp = Object.fromEntries(Object.entries(servers).map(([name, config]) => {
      // Cursor's config uses `oauth.clientId`; the SDK's MCP shape expects
      // OAuth under `auth.CLIENT_ID`. Normalize it before Agent.create so the
      // local worker can establish the same Slack connection.
      if (config?.oauth?.clientId && config?.url && !config.auth) {
        const { oauth, ...rest } = config;
        return [name, {
          ...rest,
          auth: {
            CLIENT_ID: oauth.clientId,
            ...(oauth.scopes ? { scopes: oauth.scopes } : {}),
          },
        }];
      }
      return [name, config];
    }));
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
  } else {
    try {
      const tokenPath = process.env.SKILL_ROUTER_SLACK_TOKEN_FILE || `${os.homedir()}/.skill-router/slack-token.json`;
      const saved = JSON.parse(fs.readFileSync(tokenPath, "utf8"));
      if (saved.access_token) config.headers = { Authorization: `Bearer ${saved.access_token}` };
    } catch {
      // Let the SDK use its configured OAuth flow when no local token exists.
    }
  }
  return config;
}

function loadSavedSlackToken() {
  if (process.env.SKILL_ROUTER_SLACK_MCP_TOKEN) return process.env.SKILL_ROUTER_SLACK_MCP_TOKEN;
  try {
    const tokenPath = process.env.SKILL_ROUTER_SLACK_TOKEN_FILE || `${os.homedir()}/.skill-router/slack-token.json`;
    return JSON.parse(fs.readFileSync(tokenPath, "utf8")).access_token || null;
  } catch {
    return null;
  }
}

async function getAgent(connectorNames = [], workspace = null) {
  const profileKey = JSON.stringify([workspace, [...connectorNames].sort()]);
  if (!agents.has(profileKey)) {
    const creation = (async () => {
    const options = {
      model: { id: process.env.SKILL_ROUTER_MODEL || "composer-2.5" },
      local: { cwd: workspace || (connectorNames.includes("zendesk") ? zendeskWorkspace() : process.cwd()) },
    };
    const configured = loadConfiguredMcp();
    const selected = {};
    for (const name of connectorNames) {
      if (configured[name]) {
        selected[name] = configured[name];
        if (name === "slack") {
          const token = loadSavedSlackToken();
          if (token) selected[name] = { ...selected[name], headers: { ...(selected[name].headers || {}), Authorization: `Bearer ${token}` } };
        }
      }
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
    return await Agent.create(options);
    })();
    agents.set(profileKey, creation);
  }
  return await agents.get(profileKey);
}

function extractTicketId(query) {
  return String(query || "").match(/(?:ticket|case|assessment)\s*(?:#|number|id)?\s*(\d{5,})|#(\d{5,})/i)?.[1]
    || String(query || "").match(/(?:ticket|case|assessment)\s*(?:#|number|id)?\s*(\d{5,})|#(\d{5,})/i)?.[2]
    || null;
}

function ticketText(ticket, comments) {
  const bodies = Array.isArray(comments?.comments)
    ? comments.comments.map((comment) => comment.body || "").join("\n")
    : "";
  return [ticket?.subject, ticket?.description, bodies].filter(Boolean).join("\n").toLowerCase();
}

function zendeskWorkspace() {
  const registry = JSON.parse(fs.readFileSync(new URL("./registry.json", import.meta.url), "utf8"));
  const source = registry.skills.find((skill) => skill.id === "zendesk")?.source;
  if (!source) throw new Error("Zendesk package source is not configured.");
  const expanded = source.replace(/^~(?=\/)/, os.homedir());
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), path.dirname(expanded), "../..");
}

function isZendeskFastLane(ticket, comments) {
  if (!ticket) return false;
  if (ticket.property_address || ticket.flip_token || ticket.acquisition_offer_id) return false;
  const text = ticketText(ticket, comments);
  // A footer mentioning unsubscribe is not the customer's intent. Only a
  // standalone opt-out can remove supporting connectors; mixed asks retain them.
  const stop = /^\s*(?:stop|unsubscribe|do not contact(?: me)?|don't contact(?: me)?)[.!\s]*$/i.test(text);
  const marketing = /\b(?:registration|tuition|webinar|certification|newsletter|promotional|advertis|marketing|course|conference)\b/.test(text);
  const opendoorAsk = /\b(?:opendoor|offer|sell my home|buy my home|referral|partnership|agent program|account|property access)\b/.test(text);
  return stop || (marketing && !opendoorAsk);
}

async function getZendeskContext(query) {
  const ticketId = extractTicketId(query);
  const configured = loadConfiguredMcp();
  if (!ticketId || !configured.zendesk) return null;
  if (!zendeskClient) {
    zendeskClient = new McpStdioClient(configured.zendesk);
    await zendeskClient.initialize();
  }
  const [ticket, comments] = await Promise.all([
    zendeskClient.callTool("get_ticket", { ticket_id: Number(ticketId) }),
    zendeskClient.callTool("get_ticket_comments", { ticket_id: Number(ticketId), full: false }),
  ]);
  if (!ticket || ticket._error || !ticket.id) return null;
  return { ticket, comments, fastLane: isZendeskFastLane(ticket, comments) };
}

function appendZendeskContext(prompt, context) {
  const ticket = context.ticket || {};
  const compactTicket = {
    id: ticket.id,
    subject: ticket.subject,
    status: ticket.status,
    tags: ticket.tags,
    property_address: ticket.property_address,
    flip_token: ticket.flip_token,
    flip_state: ticket.flip_state,
    acquisition_offer_id: ticket.acquisition_offer_id,
    market: ticket.market,
    description: ticket.description,
    requester: ticket.requester,
  };
  const comments = Array.isArray(context.comments?.comments)
    ? context.comments.comments.map((comment) => ({
      public: comment.public,
      created_at: comment.created_at,
      body: comment.body,
    }))
    : [];
  return `${prompt}\n\nVerified Zendesk record context (read-only; authoritative for this ticket):\n${JSON.stringify({ ticket: compactTicket, comments })}\n\nUse this verified context before making any additional lookup. Do not claim a lookup that was not completed.`;
}

async function runRequest(prompt, connectorNames, query = "", workspace = null) {
  let effectivePrompt = prompt;
  let effectiveConnectors = connectorNames;
  if (connectorNames.includes("zendesk") && query) {
    try {
      const context = await getZendeskContext(query);
      if (context) {
        effectivePrompt = appendZendeskContext(prompt, context);
        // Exact-ticket evidence removes the need to search Glean for that ID,
        // but policy recipes may still need Glean. Browser may supply required
        // Flags/Assessments evidence. Keep both available for support requests.
        if (context.fastLane) effectiveConnectors = ["zendesk"];
      }
    } catch {
      // Preserve the normal full connector path if the direct read fails.
    }
  }
  const run = await (await getAgent(effectiveConnectors, workspace)).send(effectivePrompt);
  return await run.wait();
}

function decodeDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:([^;,]+)?;base64,(.*)$/s);
  if (!match) throw new Error("Each photo must be a base64 data URL.");
  return { contentType: match[1] || "application/octet-stream", data: Buffer.from(match[2], "base64") };
}

async function slackApi(method, token, params) {
  const response = await fetch(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const result = await response.json();
  if (!result.ok) throw new Error(`Slack ${method} failed: ${result.error || "unknown_error"}`);
  return result;
}

async function uploadSlackPhotos(payload) {
  const token = loadSavedSlackToken();
  if (!token) throw new Error("Slack is not connected. Run npm run slack:login first.");
  const channelId = String(payload?.channel_id || "").trim();
  const files = Array.isArray(payload?.files) ? payload.files : [];
  if (!channelId) throw new Error("A Slack channel ID is required.");
  if (!files.length) throw new Error("Choose at least one photo first.");
  if (files.length > 10) throw new Error("Upload up to 10 photos at a time.");
  const totalBytes = files.reduce((total, file) => total + Math.ceil(String(file.data_url || "").length * 0.75), 0);
  if (totalBytes > 50 * 1024 * 1024) throw new Error("Keep the photo batch under 50 MB.");

  const uploaded = [];
  for (const file of files) {
    const decoded = decodeDataUrl(file.data_url);
    if (!decoded.contentType.startsWith("image/")) throw new Error(`${file.name || "A file"} is not an image.`);
    if (decoded.data.length > 25 * 1024 * 1024) throw new Error(`${file.name || "A photo"} is larger than 25 MB.`);
    const name = String(file.name || "photo").replace(/[^a-zA-Z0-9._-]/g, "_");
    const upload = await slackApi("files.getUploadURLExternal", token, {
      filename: name,
      length: String(decoded.data.length),
    });
    const uploadResponse = await fetch(upload.upload_url, {
      method: "POST",
      headers: { "content-type": decoded.contentType },
      body: decoded.data,
    });
    if (!uploadResponse.ok) throw new Error(`Slack upload failed for ${name}.`);
    uploaded.push({ id: upload.file_id, title: name });
  }

  const complete = await slackApi("files.completeUploadExternal", token, {
    files: JSON.stringify(uploaded),
    channel_id: channelId,
    initial_comment: String(payload.initial_comment || "Photos attached for the escalation draft."),
  });
  return {
    status: "finished",
    result: `Uploaded ${uploaded.length} photo${uploaded.length === 1 ? "" : "s"} to Slack.`,
    files: complete.files || uploaded,
  };
}

class McpStdioClient {
  constructor(config) {
    this.nextId = 1;
    this.pending = new Map();
    const env = { ...process.env, ...(config.env || {}) };
    this.child = spawn(config.command, config.args || [], { env });
    this.buffer = "";
    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (chunk) => this.read(chunk));
    this.child.on("error", (error) => this.fail(error));
    this.child.on("exit", (code) => this.fail(new Error(`OpsHub MCP exited (${code ?? "unknown"})`)));
  }

  read(chunk) {
    this.buffer += chunk;
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      if (message.id === undefined) continue;
      const pending = this.pending.get(message.id);
      if (!pending) continue;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message || "OpsHub MCP request failed"));
      else pending.resolve(message.result || {});
    }
  }

  fail(error) {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }

  request(method, params = {}) {
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params });
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.child.stdin.write(`${payload}\n`);
    });
  }

  async initialize() {
    await this.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "skill-router", version: "1.0" },
    });
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} })}\n`);
  }

  async callTool(name, args) {
    const result = await this.request("tools/call", { name, arguments: args });
    const text = (result.content || []).find((item) => item.type === "text")?.text || "";
    try { return JSON.parse(text); } catch { return text; }
  }

  close() { this.child.kill(); }
}

function findValues(value, keys, output = []) {
  if (!value || typeof value !== "object") return output;
  for (const [key, child] of Object.entries(value)) {
    if (keys.has(key.toLowerCase()) && typeof child === "string") output.push(child);
    findValues(child, keys, output);
  }
  return output;
}

function extractPostIdentifiers(query) {
  const email = query.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || null;
  const phone = query.match(/(?:\+?1[\s.-]*)?(?:\(?\d{3}\)?[\s.-]*)\d{3}[\s.-]*\d{4}/)?.[0] || null;
  const address = query.split(/\n|\r/).map((line) => line.trim()).find((line) =>
    /\b\d{1,6}\s+[^,]+\b(?:street|st|road|rd|lane|ln|drive|dr|avenue|ave|court|ct|way|boulevard|blvd|place|pl)\b/i.test(line) ||
    /,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/.test(line)
  ) || null;
  return { email, phone, address };
}

function firstValue(value, keys) {
  return findValues(value, new Set(keys.map((key) => key.toLowerCase())))[0] || null;
}

function normalizePhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function customerCandidates(value, output = []) {
  if (!value || typeof value !== "object") return output;
  if (typeof value.uuid === "string" && typeof value.phone_numbers === "string") output.push(value);
  for (const child of Object.values(value)) customerCandidates(child, output);
  return output;
}

async function runOpshubPost(query, note, approval = null) {
  const exact = approval?.corrected_note === true;
  const rejected = (code, message) => ({status:'error',post_attempted:false,preflight_error:code,message});
  let approvedBody = null;
  if (exact) {
    // The approval covers the five-field copy box, never surrounding routing
    // commentary. Reject ambiguity rather than posting additional response text.
    const boxes = [...String(note).matchAll(/```(?:text)?[ \t]*\r?\n([\s\S]*?)\r?\n```/g)];
    approvedBody = boxes.length === 1 ? boxes[0][1].trim() : boxes.length === 0 && !String(note).includes('```') ? String(note).trim() : null;
    const labels = ['Property Address:','Reason for Call:','Customer Concerns:','Solution Offered:','Follow Up Link:'];
    if (!approvedBody || !approvedBody.startsWith(labels[0])
        || labels.some(label => approvedBody.split(label).length !== 2)
        || labels.some((label,index) => index && approvedBody.indexOf(labels[index-1]) >= approvedBody.indexOf(label))) {
      return rejected('invalid_note_body','A single complete approved note is required. Nothing was posted.');
    }
    const approvedSha = crypto.createHash('sha256').update(approvedBody.replace(/\r\n/g,'\n').trim()).digest('hex');
    if (approvedSha !== approval.body_sha256) return rejected('note_body_mismatch','The note changed after correction review. Nothing was posted.');
  }
  const configured = loadConfiguredMcp();
  if (!configured.opshub) return exact ? rejected('connector_unavailable','OpsHub MCP is not configured. Nothing was posted.') : { status: "error", message: "OpsHub MCP is not configured." };
  const identifiers = extractPostIdentifiers(query);
  const caller = (query.match(/\b(agent|buyer|seller|appraiser|inspector|vendor)\b/i)?.[1] || "caller").toLowerCase();
  if (!(exact && approval.update_receipt) && !identifiers.phone && !identifiers.email && !identifiers.address) {
    if (exact) return rejected('missing_identifier','The saved caller identifier is unavailable. Nothing was posted.');
    return { status: "finished", result: `${note}\nNOT POSTED: A caller phone, email, or property address is required to select the customer page.` };
  }
  if (!opshubClient) {
    opshubClient = new McpStdioClient(configured.opshub);
    await opshubClient.initialize();
  }

  // A server-bound, same-call receipt is sufficient for an in-place edit.
  // Do not resolve a different contact or fall back to create/delete on failure.
  if (exact && approval.update_receipt) {
    const prior = approval.update_receipt;
    if (approval.explicit_repost === true || prior.customer_url !== approval.customer_url
        || !/^https:\/\/opshub\.apps\.opendoor\.com\/customers\/[A-Za-z0-9-]{1,200}$/.test(prior.customer_url || '')
        || !/^[A-Za-z0-9_-]{1,200}$/.test(prior.note_id || '')
        || !/^[a-f0-9]{64}$/.test(prior.body_sha256 || '')) {
      return rejected('customer_mismatch','The original note receipt is invalid. Nothing was updated.');
    }
    let result;
    try {
      result = await opshubClient.callTool('call_operation', {
        operation_name:'UpdateCustomerNote',
        variables:{id:prior.note_id, contextType:'CONTACT', body:approvedBody},
      });
    } catch {
      // No raw connector diagnostics or caller data leave this path. A lost
      // response is uncertain, not permission to create, delete, or retry.
      return {status:'partial',post_attempted:true,note_update_failure:{code:'connection_error'},
        message:'The OpsHub edit response was interrupted. The corrected draft is not a verified saved edit.'};
    }
    const id = result?.notes?.updateNote?.note?.id;
    if (result?._error || result?._dry_run || result?.dry_run || result?.gate || result?.isError || result?.errors?.length || id !== prior.note_id) {
      const diagnostics = JSON.stringify([result?._error,result?.errors]).toLowerCase();
      const reviewRequired = result?.gate === 'UNREVIEWED_SOURCE_MUTATION' && result?.dry_run === true;
      const code = reviewRequired ? 'operation_review_required'
        : result?._dry_run === true || result?.dry_run === true ? 'preview_only'
        : /operation_not_(?:yet_)?captured|unknown operation/.test(diagnostics) ? 'operation_unavailable'
        : /forbidden|unauthorized|permission|access.denied/.test(diagnostics) ? 'access_denied'
        : result?._error || result?.errors?.length || result?.isError ? 'connector_rejected'
        : id ? 'receipt_mismatch' : 'missing_receipt';
      const notSubmitted = ['preview_only','operation_review_required'].includes(code);
      return {status:'partial',post_attempted:!notSubmitted,note_update_failure:{code},
        ...(notSubmitted ? {preflight_error:reviewRequired ? 'operation_review_required' : 'update_preview'} : {}),
        message:reviewRequired ? 'The OpsHub connector requires human review of its note-edit operation. The edit was not submitted.'
          : 'The OpsHub edit was not verified. No replacement, deletion, or automatic retry was attempted.'};
    }
    return {status:'finished',result:note,note_receipts:[{
      note_id:id,customer_url:prior.customer_url,body_sha256:approval.body_sha256,
    }],note_action:'updated'};
  }

  const [propertyResult, customerResult, whoamiResult] = await Promise.all([
    identifiers.address ? opshubClient.callTool("list_properties", { address: identifiers.address, limit: 5 }) : Promise.resolve(null),
    identifiers.phone || identifiers.email
      ? opshubClient.callTool("list_customers", { ...(identifiers.phone ? { phone: identifiers.phone } : { email: identifiers.email }), limit: 5 })
      : Promise.resolve(null),
    opshubClient.callTool("whoami", {}),
  ]);

  const candidates = customerCandidates(customerResult);
  let matchingCandidates = candidates;
  if (identifiers.phone) {
    const phone = normalizePhone(identifiers.phone);
    matchingCandidates = candidates.filter((candidate) =>
      candidate.phone_numbers.split(/[/,|]/).some((value) => normalizePhone(value) === phone)
    );
  } else if (identifiers.email) {
    const email = identifiers.email.toLowerCase();
    matchingCandidates = candidates.filter((candidate) => String(candidate.email || "").toLowerCase() === email);
  }
  if (matchingCandidates.length !== 1) {
    const reason = matchingCandidates.length > 1 ? "Multiple customer records matched the identifier." : "No customer record matched the exact identifier.";
    return exact ? rejected('customer_unresolved',`${reason} Nothing was posted.`) : { status: "finished", result: `${note}\nNOT POSTED: ${reason}` };
  }
  const customerUuid = matchingCandidates[0].uuid;
  if (exact && approval.customer_url !== `https://opshub.apps.opendoor.com/customers/${customerUuid}`) {
    return rejected('customer_mismatch','The corrected note target differs from the verified original customer. Nothing was posted.');
  }

  const profile = await opshubClient.callTool("get_customer_profile", { customer_uuid: customerUuid });
  const addressToken = firstValue(profile, ["addressToken", "address_token"])
    || firstValue(propertyResult, ["addressToken", "address_token"]);
  const fullAddress = firstValue(profile, ["fullAddress", "full_address"])
    || firstValue(propertyResult, ["fullAddress", "full_address"]);
  if (identifiers.address && !addressToken) {
    if (exact) return rejected('property_unresolved','The supplied property could not be verified. Nothing was posted.');
    return { status: "finished", result: `${note}\nNOT POSTED: OpsHub is connected, but no property record matched the supplied address, so a property page URL could not be created.` };
  }
  const operatorToken = firstValue(whoamiResult, ["token"]);
  if (!operatorToken) return exact ? rejected('operator_unavailable','OpsHub operator token was unavailable. Nothing was posted.') : { status: "error", message: "OpsHub operator token was unavailable." };

  let updatedNote = note;
  if (!exact && fullAddress) updatedNote = updatedNote.replace(/Property Address:\s*[^\n]*/, `Property Address: ${fullAddress}`);
  if (!exact && addressToken) updatedNote = updatedNote.replace(/Follow Up Link:\s*[^\n]*/, `Follow Up Link: https://opshub.apps.opendoor.com/property/${addressToken}`);

  const body = exact ? approvedBody : updatedNote.replace(/^```(?:\w+)?\s*\n?/, "").replace(/\n?```\s*$/, "").trim();
  const bodySha = crypto.createHash('sha256').update(body.replace(/\r\n/g,'\n').trim()).digest('hex');
  if (exact && bodySha !== approval.body_sha256) {
    return rejected('note_body_mismatch','The note changed after correction review. Nothing was posted.');
  }
  const explicitAlreadyPosted = /\b(?:already posted|posted already|was posted|has been posted)\b/i.test(query);
  if (!(exact && approval.explicit_repost === true) && (explicitAlreadyPosted || wasPostedAlready(customerUuid, body))) {
    return {
      status: "finished",
      result: `${updatedNote}\nALREADY POSTED: Skipped the duplicate on the customer OpsHub page. LINK: https://opshub.apps.opendoor.com/customers/${customerUuid}`,
    };
  }
  const createResult = await opshubClient.callTool("call_operation", {
    operation_name: "CreateCustomerNote",
    variables: {
      contextType: "CONTACT",
      contextIdentifier: String(customerUuid),
      body,
      createdByToken: operatorToken,
    },
  });
  if (createResult?._error) {
    return { status: "finished", result: `${updatedNote}\nNOT POSTED: ${createResult._error}` };
  }
  if (exact) {
    const id = createResult?.notes?.createNote?.note?.id;
    if (createResult?.errors?.length || typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) {
      return {status:'partial', message:'The corrected-note operation returned no verifiable note ID. Do not retry before checking OpsHub.'};
    }
    const receipt = {note_id:id,customer_url:approval.customer_url,body_sha256:bodySha};
    rememberPostedNote(customerUuid, body);
    return {status:'finished',result:note,note_receipts:[receipt]};
  }
  rememberPostedNote(customerUuid, body);
  return {
    status: "finished",
    result: `${updatedNote}\nPOSTED: Posted to the customer OpsHub page. LINK: https://opshub.apps.opendoor.com/customers/${customerUuid}`,
  };
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
async function planCorrection(prompt) {
  // The planner can propose text only. All file changes are made by the
  // server after guarded review, exact-match validation and a backup. The same
  // tool-free worker can revise already retrieved draft text without actions.
  const options = {
    model: { id: process.env.SKILL_ROUTER_MODEL || "composer-2.5" },
    local: { cwd: process.cwd(), settingSources: [] },
    tools: [],
    mcpServers: {},
  };
  if (process.env.CURSOR_API_KEY) options.apiKey = process.env.CURSOR_API_KEY;
  const agent = await Agent.create(options);
  try {
    return await (await agent.send(prompt)).wait();
  } finally {
    if (agent[Symbol.asyncDispose]) await agent[Symbol.asyncDispose]();
    else if (agent.close) await agent.close();
  }
}
// Start the OpsHub-enabled agent while the local server is coming up. This
// keeps uvx/MCP startup out of the user's first explicit post request.
const prewarmEnabled = process.env.SKILL_ROUTER_WORKER_PREWARM !== '0';
const opshubPrewarm = prewarmEnabled ? getAgent(["opshub"]).catch(() => null) : Promise.resolve(null);
opshubPrewarm.then(agent => {
  const readyFile = process.env.SKILL_ROUTER_OPSHUB_READY_FILE;
  if (agent && readyFile) fs.writeFileSync(readyFile, "ready\n");
}).catch(() => {});
// Warm the escalation agent independently so Slack/OpsHub setup is not paid
// on the first escalation request. Authentication failures remain non-fatal;
// the request path will return the paste-ready draft instead.
if (prewarmEnabled) getAgent(["opshub", "browser-mcp", "slack"]).catch(() => null);
// Warm the Zendesk profile independently so MCP/agent initialization is not
// paid on the first ticket draft. This does not perform a customer lookup.
// Authentication failures remain non-fatal and are surfaced on the request.
if (prewarmEnabled) getAgent(["zendesk", "glean", "browser-mcp", "opshub"]).catch(() => null);
if (prewarmEnabled) getAgent(["zendesk"]).catch(() => null);
for await (const line of rl) {
  if (!line.trim()) continue;
  try {
    const { prompt, connectors = [], mode, query, note, payload, workspace } = JSON.parse(line);
    const result = mode === "correction-plan"
      ? await planCorrection(prompt)
      : mode === "slack-upload"
      ? await uploadSlackPhotos(payload)
      : mode === "opshub-post"
      ? await runOpshubPost(query, note, payload)
      : await runRequest(prompt, connectors, query, workspace);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ status: "error", message: error?.message || String(error) })}\n`);
  }
}

for (const agent of agents.values()) {
  const resolved = await agent;
  if (resolved?.close) await resolved.close();
}
if (opshubClient) opshubClient.close();
