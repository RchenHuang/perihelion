/** Type-only adapter for TencentDB Agent Memory 0.3.6. Runtime storage is upstream. */
export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  debug?(message: string): void;
}
export interface EmbeddingProviderInfo { provider: string; model: string }
export interface EmbeddingService {
  getDimensions(): number;
  embed(text: string, options?: { timeoutMs?: number }): Promise<Float32Array>;
  embedBatch(texts: string[], options?: { timeoutMs?: number }): Promise<Float32Array[]>;
}
export interface MemoryRecord {
  id: string; content: string; type: "persona" | "episodic" | "instruction";
  priority: number; scene_name: string; source_message_ids: string[];
  metadata: Record<string, unknown>; timestamps: string[];
  createdAt: string; updatedAt: string; sessionKey: string; sessionId: string;
}
