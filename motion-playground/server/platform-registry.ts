import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { LabDataset } from '../src/observability/lab-types.js';
import type { QualityGateReport } from './quality-gates.js';
import type { DataPlatform } from './data-platform.js';
import type { QualityLab } from './quality-lab.js';

/** Publication mappings and reports are durable; a repeated HTTP request cannot create a second dataset identity. */
export class PlatformRegistry {
  private readonly db: DatabaseSync;
  constructor(dir: string) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, 'registry.sqlite'); this.db = new DatabaseSync(file); fs.chmodSync(file, 0o600);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS release_datasets(release_id TEXT PRIMARY KEY, release_hash TEXT NOT NULL, dataset_id TEXT NOT NULL, dataset_hash TEXT NOT NULL); CREATE TABLE IF NOT EXISTS gate_reports(id TEXT PRIMARY KEY, data TEXT NOT NULL);');
  }
  dataset(releaseId: string, platform: DataPlatform, lab: QualityLab): LabDataset {
    const release = platform.release(releaseId);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db.prepare('SELECT * FROM release_datasets WHERE release_id=?').get(releaseId) as { release_hash: string; dataset_id: string; dataset_hash: string } | undefined;
      if (row) {
        const dataset = lab.state().datasets.find(dataset => dataset.id === row.dataset_id);
        if (row.release_hash !== release.hash || !dataset || dataset.hash !== row.dataset_hash) throw new Error('发布版本与实验样本指纹不一致，请检查存档');
        this.db.exec('COMMIT'); return dataset;
      }
      const sourceModes = [...new Set(release.samples.map(sample => platform.task(sample.taskId).mode))];
      const dataset = lab.createDataset({ ...release.dataset, sourceReleaseId: release.id, sourceModes, sourcePurpose: release.purpose });
      this.db.prepare('INSERT INTO release_datasets VALUES(?,?,?,?)').run(release.id, release.hash, dataset.id, dataset.hash);
      this.db.exec('COMMIT'); return dataset;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  saveReport(report: QualityGateReport) { this.db.prepare('INSERT INTO gate_reports(id,data) VALUES(?,?)').run(report.id, JSON.stringify(report)); return report; }
  reports(): QualityGateReport[] { return this.db.prepare('SELECT data FROM gate_reports ORDER BY rowid DESC LIMIT 200').all().map(row => JSON.parse(String(row.data)) as QualityGateReport); }
  report(id: string): QualityGateReport { const row = this.db.prepare('SELECT data FROM gate_reports WHERE id=?').get(id); if (!row) throw new Error('回归报告不存在'); return JSON.parse(String(row.data)) as QualityGateReport; }
  close() { this.db.close(); }
}
