import { scoreCase } from './core.mjs';
export default function assertion(output, context) {
  const result = scoreCase(JSON.parse(context.vars.case), output);
  return { pass: result.passed, score: result.score, reason: result.checks.filter(check => !check.pass).map(check => check.name).join('；') || '全部规则评分项通过' };
}
