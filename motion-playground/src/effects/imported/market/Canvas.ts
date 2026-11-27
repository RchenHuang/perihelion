import type {CSSProperties} from 'react';
import {resolveAsset} from '../runtime';
import {sourceProps} from './sourceProps';
export type CanvasParams = Omit<typeof sourceProps, 'chart' | 'evidence'>;
export type CssVariables = CSSProperties & {[key: `--${string}`]: string | number};
export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const progress = (time: number, at: number, duration: number) => clamp((time-at)/duration);
export const easeOut = (value: number) => 1-(1-value)**3;
export const assetUrl = (src: string) => resolveAsset(src, 'market-reaction');
