import test from 'node:test';
import assert from 'node:assert/strict';
import { motionContext, writingContext } from './context-retrieval.js';

test('writing reference pool survives a previously disabled production reference policy and ablates independently', () => {
  const input = { settings: { audience: 'technical', scenario: 'tutorial' }, writingMemory: { rules: [] }, memoryPool: [{ id: 'rule', status: 'confirmed', audience: 'technical', scenario: 'all' }], referenceLibrary: [], referencePool: [{ id: 'real-reference', excerpt: 'confirmed evidence' }], feedback: ['this episode instruction'] };
  const baseline = writingContext(input, 'baseline'); const memory = writingContext(input, 'memory'); const reference = writingContext(input, 'reference'); const combined = writingContext(input, 'combined');
  assert.equal(baseline.writingMemory.rules.length, 0); assert.equal(baseline.referenceLibrary.length, 0);
  assert.equal(memory.writingMemory.rules.length, 1); assert.equal(memory.referenceLibrary.length, 0);
  assert.equal(reference.writingMemory.rules.length, 0); assert.equal(reference.referenceLibrary.length, 1);
  assert.equal(combined.writingMemory.rules.length, 1); assert.equal(combined.referenceLibrary.length, 1);
  assert.equal('referencePool' in combined, false); assert.equal('memoryPool' in combined, false); assert.deepEqual(combined.feedback, baseline.feedback);
});

test('motion rules and historical cases form independent arms; mandatory constraints survive count limits', () => {
  const input = { motionMemory: { confirmed_rules: [{ id: 'must1', data: { strength: 'must' } }, { id: 'must2', data: { strength: 'avoid' } }, { id: 'optional', data: { strength: 'prefer' } }], reference_cases: [{ id: 'historical-case' }], verified_style: [{ id: 'external' }] } };
  const policy = { component: 'memory.retrieval' as const, instructions: '', parameters: { memoryLimit: 1, referenceLimit: 1 } };
  assert.equal(motionContext(input, 'memory', policy).motionMemory.confirmed_rules.length, 2);
  assert.equal(motionContext(input, 'memory', policy).motionMemory.reference_cases.length, 0);
  assert.equal(motionContext(input, 'reference', policy).motionMemory.confirmed_rules.length, 0);
  assert.equal(motionContext(input, 'reference', policy).motionMemory.reference_cases.length, 1);
  assert.equal(motionContext(input, 'baseline', policy).motionMemory.reference_cases.length, 0);
});
