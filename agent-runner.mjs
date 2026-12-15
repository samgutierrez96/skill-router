import { Agent } from "@cursor/sdk";
import { workerModel } from "./worker-model.mjs";

const prompt = await new Promise((resolve, reject) => {
  let input = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => { input += chunk; });
  process.stdin.on("end", () => resolve(input));
  process.stdin.on("error", reject);
});

try {
  const options = {
    model: { id: workerModel },
    local: { cwd: process.cwd() },
  };
  if (process.env.CURSOR_API_KEY) options.apiKey = process.env.CURSOR_API_KEY;
  const result = await Agent.prompt(prompt, options);
  process.stdout.write(JSON.stringify({ status: result.status, result: result.result || "" }));
  process.exit(result.status === "error" ? 2 : 0);
} catch (error) {
  console.error(error?.message || String(error));
  process.exit(1);
}
