import fs from 'node:fs';
const [beforeFile, afterFile] = process.argv.slice(2);
if (!beforeFile || !afterFile) throw new Error('请提供两份测评报告：npm run eval:compare -- before.json after.json');
const before = JSON.parse(fs.readFileSync(beforeFile, 'utf8')), after = JSON.parse(fs.readFileSync(afterFile, 'utf8'));
if (before.datasetHash !== after.datasetHash || before.mode !== after.mode) throw new Error('两份报告的输入、评分标准或运行方式不同，不能直接比较');
console.log(`实验：${before.experiment} → ${after.experiment}`);
console.log(`通过样本：${before.summary.passed}/${before.summary.total} → ${after.summary.passed}/${after.summary.total}`);
console.log(`平均规则分：${(before.summary.meanScore * 100).toFixed(1)}% → ${(after.summary.meanScore * 100).toFixed(1)}%`);
if (before.mode === 'smoke') console.log('这是框架示例比较，不是 Agent 能力提升的证据。');
for (const row of after.results) {
  const old = before.results.find((item: {caseId: string}) => item.caseId === row.caseId);
  if (old && old.passed !== row.passed) console.log(`${row.name}：${old.passed ? '通过' : '失败'} → ${row.passed ? '通过' : '失败'}`);
  const oldMemory = old?.output?.evaluation?.initialMemoryHash, newMemory = row.output?.evaluation?.initialMemoryHash;
  if (oldMemory && newMemory && oldMemory !== newMemory) console.log(`注意：${row.name} 的初始记忆不同，不能把差异单独归因于提示词或模型。`);
}
