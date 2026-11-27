import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { ModelProfile } from "../src/memory/types.js";
import type { WorkflowRole } from '../src/workflow/types.js';
import { observation, observationAttributes, observationModelUsage, fingerprint } from './observability.js';

interface PrivateProfile extends Omit<ModelProfile, "hasKey"> { apiKey: string }
export interface ExecutionMeta { taskType?: string; mode?: 'production' | 'smoke' | 'replay' | 'live'; experimentId?: string; trialId?: string; candidateId?: string; snapshotHash?: string }
export interface ModelCallOptions { profileId?: string; images?: string[]; signal?: AbortSignal; jsonOutput?: boolean; execution?: ExecutionMeta; agent?: { groupId: string; role: WorkflowRole | 'motion' | 'icon'; purpose?: string; revision?: number; fresh?: boolean } }
export class Models {
  agentExecutor?: (system: string, input: unknown, options: ModelCallOptions) => Promise<Record<string, unknown>>;
  private file: string;
  private config: { profiles: PrivateProfile[]; activeProfileId: string };
  constructor(dir: string) {
    this.file = path.join(dir, "model-config.json");
    this.config = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, "utf8")) : { profiles: [], activeProfileId: "" };
  }
  publicConfig() {
    return { profiles: this.config.profiles.map(({ apiKey, ...p }) => ({ ...p, hasKey: !!apiKey })), activeProfileId: this.config.activeProfileId };
  }
  ready(profileId?: string) { const p = this.config.profiles.find(p => p.id === (profileId ?? this.config.activeProfileId)); return !!p?.apiKey && !!p.model; }
  save(input: Record<string, unknown>) {
    if (input.activate) {
      if (!this.config.profiles.some(p => p.id === input.activate)) throw new Error("模型配置不存在");
      this.config.activeProfileId = String(input.activate);
    } else {
      const old = this.config.profiles.find(p => p.id === input.id);
      const baseUrl = String(input.baseUrl ?? "").trim().replace(/\/+$/, "");
      const url = new URL(baseUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error("请填写不含账号和查询参数的 HTTP(S) 接口地址");
      const p: PrivateProfile = { id: old?.id ?? randomUUID(), name: String(input.name ?? '').trim().slice(0, 100), provider: String(input.provider ?? 'custom'), baseUrl, model: String(input.model ?? '').trim().slice(0, 200), apiKey: typeof input.apiKey === 'string' && input.apiKey.trim() ? input.apiKey.trim() : old?.apiKey ?? '' };
      if (!p.name || !p.model) throw new Error("请填写配置名称和模型名称");
      this.config.profiles = [...this.config.profiles.filter(x => x.id !== p.id), p];
      if (!this.config.activeProfileId || input.makeActive) this.config.activeProfileId = p.id;
    }
    const tmp = this.file + '.' + randomUUID() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.config), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    fs.chmodSync(this.file, 0o600);
    return this.publicConfig();
  }
  complete(system: string, input: unknown, options: ModelCallOptions = {}) {
    const profile = this.config.profiles.find(p => p.id === (options.profileId ?? this.config.activeProfileId));
    return observation('model.api', { ...options.execution, input: { system, input }, promptHash: fingerprint(system), model: profile?.model, provider: profile?.provider }, () => this.completeRequest(system, input, options));
  }
  private async completeRequest(system: string, input: unknown, options: ModelCallOptions = {}) {
    const p = this.config.profiles.find(p => p.id === (options.profileId ?? this.config.activeProfileId));
    if (options.profileId !== undefined && !p) throw new Error("选择的模型配置不存在，请重新选择");
    if (!p?.apiKey) throw new Error("请先在模型设置中填写 API 接口、模型名称和密钥");
    if (options.images && (!Array.isArray(options.images) || options.images.some(image => typeof image !== 'string' || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)))) throw new Error("审片图片必须来自本地实际画面的图片数据");
    const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000);
    const cancelled = () => new DOMException("模型请求已取消", "AbortError");
    if (options.signal?.aborted) throw cancelled();
    const text = JSON.stringify(input);
    const content = options.images?.length ? [{ type: 'text', text }, ...options.images.map(url => ({ type: 'image_url', image_url: { url } }))] : text;
    const endpoint = p.baseUrl.endsWith('/chat/completions') ? p.baseUrl : p.baseUrl + '/chat/completions';
    let response: Response;
    try {
      // DeepSeek enables thinking by default; a bounded JSON task can exhaust
      // its whole output budget on reasoning and return an empty content field.
      const structured = options.jsonOutput && p.provider === 'deepseek';
      response = await fetch(endpoint, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.apiKey}` }, body: JSON.stringify({ model: p.model, messages: [{ role: 'system', content: options.jsonOutput ? system + '\n仅返回一个完整的 JSON 对象。' : system }, { role: 'user', content }], stream: false, max_tokens: structured ? 16384 : 8192, ...(structured ? { response_format: { type: 'json_object' }, thinking: { type: 'disabled' } } : {}) }), signal });
    } catch {
      if (options.signal?.aborted) throw cancelled();
      throw new Error("模型请求未完成，请检查接口、网络或代理后重试；已保存的记忆不受影响");
    }
    if (options.signal?.aborted) throw cancelled();
    if (!response.ok) throw new Error(`模型接口返回 ${response.status}，请核对接口地址、模型名称及密钥`);
    let data: { choices?: { finish_reason?: string; message?: { content?: unknown } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } };
    try { data = await response.json() as typeof data; }
    catch {
      if (options.signal?.aborted) throw cancelled();
      throw new Error("模型响应无法读取，请检查接口或网络后重试");
    }
    if (options.signal?.aborted) throw cancelled();
    observationAttributes({ tokenUsage: data.usage ?? null, usageSource: data.usage ? 'provider' : 'unavailable' });
    observationModelUsage(p.model, data.usage);
    const choice = data?.choices?.[0];
    if (choice?.finish_reason === 'length') throw new Error('模型输出达到长度上限，结果被截断，本次结果未应用');
    const reply = choice?.message?.content;
    if (typeof reply !== 'string') throw new Error("模型没有返回可读取的文本");
    const cleaned = reply.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    if (!cleaned) throw new Error('模型没有返回正文，本次结果未应用，请重试');
    return cleaned;
  }
  async json(system: string, input: unknown, options: ModelCallOptions = {}): Promise<Record<string, unknown>> {
    if (options.agent) {
      if (!this.agentExecutor) throw new Error('Pi/Codex Agent 服务未连接，本次没有改用模型 API');
      return this.agentExecutor(system, input, options);
    }
    const text = await this.complete(system, input, { ...options, jsonOutput: true });
    const cleaned = text.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
    try {
      const result = JSON.parse(cleaned);
      if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
      return result;
    } catch { throw new Error("模型返回的 JSON 格式不完整，本次结果未应用，请重试"); }
  }
}
