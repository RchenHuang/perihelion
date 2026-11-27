import type { EffectDef } from '../types';

// Only the host importer publishes adapter.tsx after validation and its commit guard.
let modules: Record<string, { default: EffectDef<Record<string, unknown>> }> = {};
try {
  modules = import.meta.glob<{ default: EffectDef<Record<string, unknown>> }>('./*/adapter.tsx', { eager: true });
} catch {
  // Node workflow tests import the catalog without Vite's glob transform.
}
export const STUDIO_EFFECTS = Object.entries(modules).sort(([a], [b]) => a.localeCompare(b)).map(([, module]) => module.default);
