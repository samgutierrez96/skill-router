import { Cursor } from "@cursor/sdk";

const result = await Cursor.auth.login({
  apiKeyName: "Skill Router",
  openBrowser: true,
});

console.log(`Codex login complete${result.email ? ` for ${result.email}` : ""}.`);
console.log(`Credential expires: ${new Date(result.apiKeyExpiresAtMs).toLocaleString()}`);
