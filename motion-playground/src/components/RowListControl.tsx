import type { Control } from '../effects/types';
import {useRef, useState} from 'react';
import './RowListControl.css';

type RowControl = Extract<Control, {type: 'textarea'}>;

function RowMediaField({label, value, accept, onChange}: {label: string; value: string; accept?: string; onChange: (value: string) => void}) {
  const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const upload = async (next?: File) => {
    if (!next) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/upload-demo?name=${encodeURIComponent(next.name)}`, {method: 'POST', body: next});
      const result = await response.json();
      if (!response.ok || !result.ok || !result.src) throw new Error(result.error || '素材上传失败');
      onChange(`${result.src}${result.src.includes('?')?'&':'?'}v=${Date.now()}`);
    } catch (e) {setError(String(e instanceof Error ? e.message : e));}
    finally {setBusy(false);}
  };
  return <div>
    <input className="ctrl-input" aria-label={label} value={value} onChange={e => onChange(e.target.value)} placeholder="选择素材或填写路径" />
    <input hidden ref={file} type="file" accept={accept || 'image/*,video/*'} onChange={e => {void upload(e.target.files?.[0]); e.target.value = '';}} />
    <div className="video-row"><button type="button" className="video-btn" disabled={busy} aria-label={`选择${label}素材`} onClick={() => file.current?.click()}>{busy ? '上传中…' : '选择素材'}</button>{value && <button type="button" className="video-btn" aria-label={`清除${label}素材`} onClick={() => onChange('')}>清除</button>}</div>
    {error && <p role="alert" style={{color: '#ff978e'}}>{error}</p>}
  </div>;
}

/** Visual editing over the same text format accepted by overlay JSON and agents. */
export function RowListControl({control, value, onChange}: {control: RowControl; value: unknown; onChange: (value: string) => void}) {
  const editor = control.rowEditor!;
  const rows = String(value ?? '').split('\n').filter(line => line.trim()).map(line => line.split('|'));
  const save = (next: string[][]) => onChange(next.map(row => row.join('|')).join('\n'));
  const change = (index: number, field: number, next: string) => {
    const updated = rows.map(row => [...row]);
    while (updated[index].length < editor.fields.length) updated[index].push('');
    updated[index][field] = next.replaceAll('|', '／');
    save(updated);
  };
  const move = (index: number, direction: number) => {
    const next = [...rows];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    save(next);
  };
  const add = () => {
    const next = [...editor.defaultRow];
    if (editor.uniqueIdColumn !== undefined) {
      const column = editor.uniqueIdColumn, existing = new Set(rows.map(row => row[column]));
      const base = next[column] || 'item';
      let candidate = base;
      for (let suffix = 2; existing.has(candidate); suffix++) candidate = `${base}-${suffix}`;
      next[column] = candidate;
    }
    const timeField = editor.fields.findIndex(field => field.type === 'number');
    if (rows.length && timeField >= 0) {
      next[timeField] = String(Math.round((Math.max(...rows.map(row => Number(row[timeField]) || 0)) + Number(editor.defaultRow[timeField] || 1)) * 100) / 100);
    } else if (timeField >= 0) next[timeField] = '0';
    save([...rows, next]);
  };
  return <div className="ctrl row-list-control">
    <div className="ctrl-head"><span>{control.label}</span><span className="ctrl-val">{rows.length} 项</span></div>
    {rows.map((row, index) => <fieldset className="row-list-item" key={index}>
      <legend>{editor.itemLabel} {index + 1}</legend>
      <div className="row-list-actions">
        <button type="button" title="上移" aria-label={`上移${editor.itemLabel}${index + 1}`} disabled={!index} onClick={() => move(index, -1)}>↑</button>
        <button type="button" title="下移" aria-label={`下移${editor.itemLabel}${index + 1}`} disabled={index === rows.length - 1} onClick={() => move(index, 1)}>↓</button>
        <button type="button" aria-label={`删除${editor.itemLabel}${index + 1}`} onClick={() => save(rows.filter((_, i) => i !== index))}>删除</button>
      </div>
      {editor.fields.map((field, column) => <label className="row-list-field" key={column}>
        <span>{field.label}</span>
        {field.type === 'media' ? <RowMediaField label={`${editor.itemLabel}${index + 1}${field.label}`} value={row[column] ?? ''} accept={field.accept} onChange={value => change(index, column, value)} /> : field.type === 'select' ? <select className="ctrl-input" aria-label={`${editor.itemLabel}${index + 1}${field.label}`} value={row[column] ?? editor.defaultRow[column] ?? ''} onChange={e => change(index, column, e.target.value)}>
          {field.options?.map(option => <option value={option.value} key={option.value}>{option.label}</option>)}
        </select> : <input className="ctrl-input" aria-label={`${editor.itemLabel}${index + 1}${field.label}`} type={field.type} min={field.type === 'number' ? field.min ?? 0 : undefined} step={field.type === 'number' ? field.step ?? .1 : undefined} value={row[column] ?? ''} onChange={e => change(index, column, e.target.value)} />}
      </label>)}
    </fieldset>)}
    <button type="button" className="video-btn" onClick={add}>＋ 添加{editor.itemLabel}</button>
    {control.help && <details className="ctrl-help"><summary>填写说明与 JSON 格式</summary><pre>{control.help}</pre></details>}
  </div>;
}
