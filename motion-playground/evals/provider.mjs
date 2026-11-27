import { executeCase } from './core.mjs';
export default class OverlayProvider {
  constructor(options) { this.config = options?.config ?? {}; }
  id() { return 'overlay-' + (this.config.mode ?? 'smoke'); }
  async callApi(prompt) {
    try { return { output: await executeCase(JSON.parse(prompt), { mode: this.config.mode ?? 'smoke', base: this.config.base ?? 'http://127.0.0.1:5177' }), metadata: { mode: this.config.mode ?? 'smoke' } }; }
    catch (error) { return { error: error.message }; }
  }
}
