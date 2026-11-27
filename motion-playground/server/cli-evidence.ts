import fs from 'node:fs';

/** Read only provider-emitted model metadata for this task; terminal claims are not evidence. */
export function piModelEvidence(file: string, startedAt: string): { model: string; provider: string }[] {
  const models = new Map<string, { model: string; provider: string }>();
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 16_000_000) return [];
    const since = Date.parse(startedAt);
    if (!Number.isFinite(since)) return [];
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      try {
        const event = JSON.parse(line), message = event.message;
        if (event.type !== 'message' || message?.role !== 'assistant' || Date.parse(event.timestamp) < since || !Number.isFinite(Date.parse(event.timestamp))) continue;
        if (typeof message.model !== 'string' || !message.model || message.model.length > 200 || typeof message.provider !== 'string' || message.provider.length > 200) continue;
        models.set(message.provider + '/' + message.model, { model: message.model, provider: message.provider });
      } catch { /* An unfinished trailing event is not model evidence. */ }
    }
  } catch { /* Codex and interrupted Pi sessions may not have model metadata. */ }
  return [...models.values()];
}
