import {numberParam as num, stringParam as str} from "../../runtime";
import type {ImportedParams} from "../../runtime";

export interface ChatRole {name: string; subtitle: string; avatarSrc: string; color: string; at: number; kind: "role" | "group"}
export interface ChatMessage {at: number; room: number; speaker: number; type: "text" | "metric" | "summary"; content: string; detail: string; value: string; bar: number}
export interface ChatSwitch {at: number; role: number}
export const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const ease = (value: number) => {const t = clamp(value); return 1 - Math.pow(1 - t, 3);};
export const mix = (a: number, b: number, amount: number) => a + (b - a) * amount;
export const color = (value: unknown, fallback: string) => typeof value === "string" && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim()) ? value.trim() : fallback;

export function parseChatRoles(value: unknown, accent = "#45bda8"): ChatRole[] {
  return str(value).split("\n").filter(line => line.trim()).map((line, index) => {
    const [name = "", subtitle = "", avatarSrc = "", tone = "", at = "0", kind = "role"] = line.split("|").map(item => item.trim());
    return {name: name || `角色 ${index + 1}`, subtitle, avatarSrc, color: color(tone, accent), at: num(at, 0, 0), kind: kind === "group" ? "group" : "role"};
  });
}
export function parseChatMessages(value: unknown): ChatMessage[] {
  return str(value).split("\n").filter(line => line.trim()).map(line => {
    const [at = "0", room = "1", speaker = "0", type = "text", content = "", detail = "", value = "", bar = "0"] = line.split("|").map(item => item.trim());
    return {at: num(at, 0, 0), room: Math.floor(num(room, 1, 1)), speaker: Math.floor(num(speaker, 0, 0)), type: type === "metric" || type === "summary" ? type : "text", content, detail, value, bar: num(bar, 0, 0, 100)} satisfies ChatMessage;
  }).sort((a, b) => a.at - b.at);
}
export function parseChatSwitches(value: unknown): ChatSwitch[] {
  return str(value).split("\n").filter(line => line.trim()).map(line => {
    const [at = "0", role = "1"] = line.split("|");
    return {at: num(at, 0, 0), role: Math.floor(num(role, 1, 1))};
  }).sort((a, b) => a.at - b.at);
}
export function activeChatRole(roles: ChatRole[], switches: ChatSwitch[], time: number) {
  let active = roles.findIndex(role => role.at <= time);
  for (const item of switches) {
    if (item.at > time) break;
    if (roles[item.role - 1]?.at <= time) active = item.role - 1;
  }
  return active;
}

/** Deterministic wrapping keeps message height and timeline scrolling in sync. */
export function wrapChatText(value: string, maxUnits: number): string[] {
  const lines: string[] = [];
  for (const paragraph of value.split("\n")) {
    let line = "", units = 0;
    for (const char of Array.from(paragraph)) {
      const weight = /[\u0000-\u00ff]/.test(char) ? .56 : 1;
      if (line && units + weight > Math.max(1, maxUnits)) {lines.push(line); line = ""; units = 0;}
      line += char; units += weight;
    }
    lines.push(line);
  }
  return lines;
}
export const textUnits = (value: string) => Array.from(value).reduce((total, char) => total + (/[\u0000-\u00ff]/.test(char) ? .56 : 1), 0);

export function chatMessageLayout(message: ChatMessage, fontSize: number, maxWidth: number, group: boolean) {
  const maxTextWidth = maxWidth - 40;
  const lines = wrapChatText(message.content, maxTextWidth / fontSize);
  const details = message.type === "summary" ? message.detail.split("；").filter(Boolean).flatMap(item => wrapChatText(item, maxTextWidth / (fontSize * .84))) : wrapChatText(message.detail, maxTextWidth / (fontSize * .8));
  const bodyWidth = message.type === "text" ? Math.max(155, Math.min(maxWidth, Math.max(...lines.map(textUnits), 1) * fontSize + 40)) : maxWidth;
  const contentHeight = lines.length * fontSize * 1.5;
  const height = message.type === "text" ? contentHeight + 24 : message.type === "metric" ? contentHeight + Math.max(1, details.length) * fontSize * 1.2 + fontSize * 1.65 + 101 : contentHeight + details.length * fontSize * 1.45 + 48;
  const labelHeight = message.speaker !== 0 && group ? 24 : 0;
  return {lines, details, width: bodyWidth, height, totalHeight: height + labelHeight + 16, labelHeight};
}

export function chatSceneState(params: ImportedParams, time: number) {
  const t = Math.max(0, Number.isFinite(time) ? time : 0), roles = parseChatRoles(params.roles, color(params.accent, "#45bda8"));
  const active = activeChatRole(roles, parseChatSwitches(params.switchSchedule), t);
  const messages = parseChatMessages(params.messages).filter(message => message.room === active + 1 && message.at <= t && (message.speaker === 0 || roles[message.speaker - 1]?.at <= t));
  const showProfile = params.showProfile !== false;
  const profileAt = num(params.profileAt, 9, 0), zoomAt = Math.max(profileAt, num(params.profileZoomAt, 10, 0));
  const profile = showProfile ? ease((t - profileAt) / num(params.profileEnterDuration, .5, .01)) : 0;
  const zoom = showProfile ? ease((t - zoomAt) / num(params.profileZoomDuration, .7, .01)) : 0;
  const typed = Array.from(str(params.profilePrompt)).slice(0, Math.max(0, Math.floor((t - num(params.profileTypeAt, 10.3, 0)) * num(params.profileCps, 24, 1)))).join("");
  return {time: t, roles, active, messages, profile, zoom, typed, typing: typed.length < str(params.profilePrompt).length && t >= num(params.profileTypeAt, 10.3, 0)};
}
