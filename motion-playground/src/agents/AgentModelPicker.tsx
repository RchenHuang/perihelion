import { useState } from 'react';
import type { AgentConfig, AgentRuntimeMetadata } from './types';

export function AgentModelPicker({ config, metadata, disabled, onChange }: { config: AgentConfig; metadata?: AgentRuntimeMetadata; disabled: boolean; onChange: (config: AgentConfig) => void }) {
  const [search, setSearch] = useState('');
  const [manual, setManual] = useState(false);
  const all = metadata?.models ?? [];
  const selected = all.find(model => (model.id === config.model || model.provider + '/' + model.id === config.model) && (!config.provider || model.provider === config.provider));
  const custom = manual || (!!config.model && !selected);
  const filtered = all.filter(model => (!config.provider || config.runtime === 'codex' || model.provider === config.provider) && (!search || `${model.name} ${model.id} ${model.provider}`.toLowerCase().includes(search.toLowerCase()) || model === selected)).sort((a, b) => Number(b.configured) - Number(a.configured) || a.provider.localeCompare(b.provider));
  const providers = metadata?.providers ?? [];
  const visible = filtered.slice(0, 200);
  if (selected && !visible.includes(selected)) visible.push(selected);
  return <>
    {config.runtime === 'pi' && <label>服务商<select aria-label="Pi 服务商" disabled={disabled} value={config.provider} onChange={event => { onChange({ ...config, provider: event.target.value, model: '' }); setManual(false); }}><option value="">全部服务商 / 沿用 CLI</option>{providers.map(provider => <option key={provider.id} value={provider.id}>{provider.name}{provider.configured ? ' · 已配置' : ''}</option>)}{config.provider && !providers.some(provider => provider.id === config.provider) && <option value={config.provider}>{config.provider}</option>}</select></label>}
    <label>搜索模型<input aria-label="搜索角色模型" value={search} disabled={disabled} onChange={event => setSearch(event.target.value)} placeholder="名称、服务商或模型 ID" /></label>
    <label className="ag-model-select">模型<select aria-label="选择角色模型" disabled={disabled} value={custom ? '__custom__' : selected ? selected.provider + '/' + selected.id : ''} onChange={event => {
      if (event.target.value === '__custom__') { setManual(true); return; }
      setManual(false);
      if (!event.target.value) { onChange({ ...config, model: '' }); return; }
      const model = all.find(model => model.provider + '/' + model.id === event.target.value);
      if (model) onChange({ ...config, model: model.id, provider: config.runtime === 'pi' ? model.provider : '' });
    }}><option value="">沿用 CLI 当前模型</option>{visible.map(model => <option key={model.provider + '/' + model.id} value={model.provider + '/' + model.id}>{config.runtime === 'pi' ? model.provider + ' / ' : ''}{model.name}{model.supportsImages === true ? ' · 可看图' : ''}{model.configured === false ? ' · 需配置账号' : ''}</option>)}<option value="__custom__">自定义模型 ID…</option></select></label>
    {custom && <><label>自定义模型<input aria-label="自定义角色模型" disabled={disabled} value={config.model} onChange={event => onChange({ ...config, model: event.target.value })} placeholder="填写 CLI 接受的模型 ID" /></label>{config.runtime === 'pi' && <label>自定义服务商<input aria-label="自定义 Pi 服务商" disabled={disabled} value={config.provider} onChange={event => onChange({ ...config, provider: event.target.value })} placeholder="已有 Pi 服务商 ID，可留空" /></label>}</>}
    <p className="ag-model-note">{selected?.supportsImages === true ? '所选模型目录标明支持图片，可用于审片。' : selected?.supportsImages === false ? '所选模型只接收文本；视觉审片请改选可看图模型。' : '审片请选择能看图的模型。'} {metadata ? `${metadata.models.length} 个模型来自本机 CLI 目录。` : '正在读取本机模型目录…'}{filtered.length > 200 && ' 可搜索或选择服务商缩小列表。'}{metadata?.warning && <span>{metadata.warning}</span>}</p>
  </>;
}
