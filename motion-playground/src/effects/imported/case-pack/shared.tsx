import type {CSSProperties, ReactNode} from 'react';
import type {Control} from '../../types';
import {importedStyle, numberParam, stringParam, type ImportedParams} from '../runtime';
import './case-pack.css';

export const caseLayoutControls: Control[] = [
  {key: 'offsetX', label: '水平微调', type: 'range', min: -960, max: 960, step: 1, unit: 'px'},
  {key: 'offsetY', label: '垂直微调', type: 'range', min: -540, max: 540, step: 1, unit: 'px'},
];
export function CaseRoot({params: p, children}: {params: ImportedParams; children: ReactNode}) {
  const style = {...importedStyle(p),
    '--case-accent': stringParam(p.accent, '#ff7a00'), '--case-ink': stringParam(p.textColor, '#ffffff'),
    '--case-muted': stringParam(p.mutedColor, '#96989c'), '--case-panel': stringParam(p.panelColor, '#070b12'),
    '--case-border': stringParam(p.borderColor, '#30343b'),
    fontSize: numberParam(p.fontSize, 27),
  } as CSSProperties;
  return <div className="hud case-pack" style={style}>{children}</div>;
}
