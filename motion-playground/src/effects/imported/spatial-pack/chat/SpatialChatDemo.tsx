import type {CSSProperties} from "react";
import type {Control, EffectDef, EffectProps} from "../../../types";
import {importedStyle, numberParam as num, stringParam as str, useImportedTime} from "../../runtime";
import type {ImportedParams} from "../../runtime";
import {chatMessageLayout, chatSceneState, color, ease, mix, wrapChatText} from "./model";
import type {ChatRole} from "./model";
import {parseSpatialPointer, spatialPointerAt} from "../media/model";

function Avatar({role, size = 48, src = ""}: {role?: ChatRole; size?: number; src?: string}) {
  const source = src || role?.avatarSrc;
  if (source) return <img data-motion-image src={source} alt="" style={{width: size, height: size, objectFit: "cover", borderRadius: size * .3, flexShrink: 0}}/>;
  const tone = role?.color ?? "#45bda8";
  return <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true" style={{flexShrink: 0}}>
    {role?.kind === "group" ? <><circle cx="25" cy="29" r="16" fill={tone} opacity=".65"/><circle cx="55" cy="29" r="16" fill={tone} opacity=".85"/><circle cx="40" cy="50" r="21" fill={tone}/><circle cx="34" cy="49" r="2" fill="#203b35"/><circle cx="46" cy="49" r="2" fill="#203b35"/></> : <><path d="M40 6C18 6 10 24 12 44c2 18 13 28 28 31 15-3 26-13 28-31C70 24 62 6 40 6Z" fill={tone}/><path d="M21 20c-4 8-5 17-2 24" fill="none" stroke="white" strokeOpacity=".32" strokeWidth="6" strokeLinecap="round"/><ellipse cx="31" cy="36" rx="2.8" ry="4" fill="#203b35"/><ellipse cx="49" cy="36" rx="2.8" ry="4" fill="#203b35"/><path d="M35 49q5 4 10 0" fill="none" stroke="#203b35" strokeWidth="2.5" strokeLinecap="round"/></>}
  </svg>;
}

export function SpatialChatDemoFrame({params, time}: {params: ImportedParams; time: number}) {
  const p = {...spatialChatDemoDef.defaults, ...params}, state = chatSceneState(p, time);
  // Frame time is already local and speed-adjusted by the wrapper; do not run a second clock.
  const pointer = spatialPointerAt(parseSpatialPointer(p.pointer), state.time);
  const width = num(p.windowWidth, 1540, 900, 1760), height = num(p.windowHeight, 820, 500, 940), x = (1920 - width) / 2, y = (1080 - height) / 2;
  const sidebar = num(p.sidebarWidth, 300, 200, 460), fontSize = num(p.messageFontSize, 26, 16, 40);
  const ink = color(p.textColor, "#1a201e"), muted = color(p.mutedColor, "#91968e"), accent = color(p.accent, "#45bda8");
  const panel = color(p.panelColor, "#fdfefb"), side = color(p.sidebarColor, "#f1f3ee"), border = color(p.borderColor, "#e0e4dc");
  const botBubble = color(p.bubbleColor, "#edf0e9"), userBubble = color(p.userBubbleColor, "#1a201e"), userInk = color(p.userTextColor, "#ffffff");
  const role = state.roles[state.active], grouped = role?.kind === "group", profileRole = state.roles[Math.floor(num(p.profileRole, 2, 1)) - 1];
  const maxWidth = Math.min(num(p.bubbleWidth, 720, 280, 1000), width - sidebar - 130);
  const messageLayouts = state.messages.map(message => chatMessageLayout(message, fontSize, maxWidth, grouped));
  const messageHeight = height - 226, totalHeight = messageLayouts.reduce((sum, item) => sum + item.totalHeight, 0);
  let cursor = -Math.max(0, totalHeight - messageHeight);
  const profileWidth = mix(390, num(p.profileExpandedWidth, 620, 420, 800), state.zoom), profileHeight = mix(610, 770, state.zoom);
  const profileX = x + width - profileWidth + mix(34, -20, state.zoom), profileY = y + mix(82, 5, state.zoom);
  const profileName = str(p.profileName) || profileRole?.name || "角色资料", profilePrompt = wrapChatText(state.typed, mix(13, 19, state.zoom));
  const profileSource = str(p.profileAvatarSrc) || profileRole?.avatarSrc || "";
  const bodyStyle: CSSProperties = {fontFamily: 'var(--hud-font, "PingFang SC", "Microsoft YaHei", sans-serif)', color: ink, boxSizing: "border-box"};
  const visibleRoles = state.roles.map((item, index) => ({item, index})).filter(({item}) => item.at <= state.time);
  const activeVisibleIndex = visibleRoles.findIndex(({index}) => index === state.active), roleHeight = 94, sidebarArea = height - 125;
  const sidebarShift = Math.max(0, (activeVisibleIndex + 1) * roleHeight - sidebarArea);
  const blur = state.zoom * num(p.backgroundBlur, 10, 0, 30), windowEnter = ease(state.time / num(p.enterDuration, .55, .01));
  return <div className="hud spatial-chat-demo" style={{...importedStyle(p), ...bodyStyle}}>
    {num(p.backdropOpacity, 0, 0, 1) > 0 && <div style={{position: "absolute", inset: 0, background: color(p.backdropColor, "#e4e6df"), opacity: num(p.backdropOpacity, 0, 0, 1)}}/>}
    <div data-chat-window="true" data-chat-active-role={state.active + 1} data-chat-blur={blur.toFixed(3)} style={{position: "absolute", left: x, top: y, width, height, background: panel, border: `1px solid ${border}`, borderRadius: 24, overflow: "hidden", boxShadow: "0 22px 60px #1c2b2425", opacity: windowEnter * (1 - state.zoom * num(p.backgroundFade, .18, 0, .8)), filter: `blur(${blur}px)`, transform: `translateY(${(1 - windowEnter) * 34}px) scale(${mix(1, .975, state.zoom)})`, transformOrigin: "center"}}>
      <div style={{position: "absolute", inset: `0 auto 0 0`, width: sidebar, background: side, borderRight: `1px solid ${border}`}}>
        <div style={{height: 97, padding: "25px 24px 14px", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "space-between"}}><span style={{fontSize: 20, fontWeight: 650, color: muted}}>{str(p.sidebarTitle)}</span><span style={{width: 30, height: 30, borderRadius: 9, background: ink, color: panel, fontSize: 25, display: "grid", placeItems: "center", lineHeight: 1}}>＋</span></div>
        <div style={{height: sidebarArea, position: "relative", overflow: "hidden", margin: "0 12px"}}>
          <div style={{transform: `translateY(${-sidebarShift}px)`}}>
            {visibleRoles.map(({item, index}) => <div data-chat-role={index + 1} data-chat-role-selected={index === state.active ? "true" : "false"} key={index} style={{height: roleHeight - 4, marginBottom: 4, borderRadius: 13, boxSizing: "border-box", padding: "17px 13px", display: "flex", alignItems: "center", gap: 12, background: index === state.active ? color(p.selectedColor, "#e1e7dd") : "transparent", opacity: ease((state.time - item.at) / .35)}}>
              <Avatar role={item} size={48}/><div style={{minWidth: 0}}><div style={{fontSize: 23, fontWeight: 760, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"}}>{item.name}</div><div style={{fontSize: 15, color: muted, marginTop: 5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"}}>{item.subtitle}</div></div>
            </div>)}
          </div>
        </div>
      </div>
      <div style={{position: "absolute", left: sidebar + 28, right: 30, top: 28, height: 68, display: "flex", alignItems: "center", gap: 16}}>
        {role && <Avatar role={role} size={56}/>}<div><div style={{fontSize: 29, fontWeight: 800, lineHeight: 1.2}}>{role?.name ?? str(p.emptyTitle)}</div><div style={{fontSize: 17, color: muted, marginTop: 5}}>{role?.subtitle}</div></div>
        <span style={{marginLeft: "auto", color: muted, letterSpacing: 5, fontWeight: 800}}>···</span>
      </div>
      <div data-chat-messages="true" style={{position: "absolute", top: 122, left: sidebar + 26, right: 26, height: messageHeight, overflow: "hidden"}}>
        {state.messages.map((message, index) => {
          const layout = messageLayouts[index], top = cursor; cursor += layout.totalHeight;
          const author = state.roles[message.speaker - 1], self = message.speaker === 0, enter = ease((state.time - message.at) / .32);
          const bubbleStyle: CSSProperties = {position: "relative", width: layout.width, height: layout.height, boxSizing: "border-box", padding: message.type === "text" ? "12px 20px" : "19px 20px", borderRadius: message.type === "text" ? 16 : 14, background: self ? userBubble : message.type === "text" ? botBubble : panel, color: self ? userInk : ink, border: message.type === "text" ? "none" : `1.5px solid ${message.type === "summary" ? accent : border}`, boxShadow: message.type === "text" ? undefined : "0 3px 12px #20372c05", overflow: "hidden"};
          return <div key={index} data-chat-message={index + 1} data-chat-message-type={message.type} data-chat-speaker={message.speaker} style={{position: "absolute", left: 0, right: 0, top, height: layout.totalHeight - 16, display: "flex", justifyContent: self ? "flex-end" : "flex-start", gap: 10, opacity: enter, transform: `translateY(${(1 - enter) * 12}px)`}}>
            {!self && grouped && <div style={{paddingTop: 19}}><Avatar role={author} size={36}/></div>}
            <div style={{maxWidth: "100%"}}>
              {!self && grouped && <div style={{fontSize: 15, lineHeight: "24px", color: muted}}>{author?.name}</div>}
              <div style={bubbleStyle}>
                <div style={{fontSize, lineHeight: `${fontSize * 1.5}px`, fontWeight: message.type === "text" ? 500 : 750, whiteSpace: "pre"}}>{layout.lines.join("\n")}</div>
                {message.type === "metric" && <><div style={{display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginTop: 13}}><span style={{fontSize: fontSize * 1.36, fontWeight: 800, color: color(p.metricColor, "#45bda8")}}>{message.value}</span><span style={{fontSize: 13, color: muted}}>DATA</span></div><div style={{height: 24, borderRadius: 5, marginTop: 12, background: color(p.metricTrackColor, "#e4e8e1"), overflow: "hidden"}}><div data-chat-bar="true" style={{height: "100%", width: `${message.bar * ease((state.time - message.at) / .7)}%`, borderRadius: 5, background: color(p.metricColor, "#45bda8")}}/></div><div style={{fontSize: fontSize * .8, lineHeight: `${fontSize * 1.2}px`, marginTop: 12, color: muted, whiteSpace: "pre"}}>{layout.details.join("\n")}</div></>}
                {message.type === "summary" && <div style={{marginTop: 8, fontSize: fontSize * .84, lineHeight: `${fontSize * 1.45}px`, whiteSpace: "pre", color: ink}}>{layout.details.map((line, item) => <div key={item}>· {line}</div>)}</div>}
              </div>
            </div>
          </div>;
        })}
      </div>
      <div style={{position: "absolute", left: sidebar + 26, right: 26, bottom: 24, height: 62, borderRadius: 15, background: side, display: "flex", alignItems: "center", padding: "0 18px", gap: 16}}><span style={{color: muted, fontSize: 22}}>{str(p.composerPlaceholder)}</span><span style={{marginLeft: "auto", width: 34, height: 34, borderRadius: "50%", background: ink, color: panel, display: "grid", placeItems: "center", fontSize: 23}}>↑</span></div>
    </div>
    {p.showProfile !== false && <div data-chat-profile="true" data-chat-profile-zoom={state.zoom.toFixed(3)} style={{position: "absolute", left: profileX + (1 - state.profile) * 70, top: profileY, width: profileWidth, height: profileHeight, borderRadius: mix(18, 25, state.zoom), background: panel, border: `1px solid ${border}`, boxShadow: "0 22px 70px #1c2b242b", opacity: state.profile, transform: `scale(${mix(.96, 1, state.profile)})`, padding: mix(28, 42, state.zoom), boxSizing: "border-box"}}>
      <div style={{display: "flex", alignItems: "center", gap: mix(18, 24, state.zoom)}}><Avatar role={profileRole} src={profileSource} size={mix(74, 112, state.zoom)}/><div style={{minWidth: 0}}><div style={{fontSize: mix(29, 40, state.zoom), fontWeight: 850, lineHeight: 1.2, overflowWrap: "anywhere"}}>{profileName}</div><div style={{color: muted, fontSize: 13, letterSpacing: 3, marginTop: 8}}>{str(p.profileEyebrow)}</div></div></div>
      <div style={{fontSize: mix(18, 22, state.zoom), fontWeight: 650, color: muted, marginTop: mix(36, 47, state.zoom), marginBottom: 14}}>{str(p.profilePromptLabel)}</div>
      <div style={{background: side, border: `1px solid ${border}`, borderRadius: 13, padding: mix(20, 25, state.zoom), minHeight: mix(300, 385, state.zoom), boxSizing: "border-box", fontSize: mix(24, 29, state.zoom), lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere"}} data-chat-prompt="true">{profilePrompt.join("\n")}{state.typing && Math.floor(state.time * 2) % 2 === 0 ? "▏" : ""}</div>
      {Boolean(p.profileNote) && <div style={{marginTop: 20, fontSize: mix(16, 19, state.zoom), color: muted, lineHeight: 1.5}}>{str(p.profileNote)}</div>}
    </div>}
    {p.showPointer !== false && pointer.visible && <svg data-chat-pointer="true" viewBox="0 0 1920 1080" width="100%" height="100%" aria-hidden="true" style={{position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none"}}>
      {pointer.clicks.map((click, index) => <circle data-chat-click="true" key={index} cx={click.x} cy={click.y} r={10 + click.age * 45} fill="none" stroke={color(p.clickColor, "#45bda8")} strokeWidth={2.5 * (1 - click.age) + .5} opacity={(1 - click.age) * .9}/>)}
      <g transform={`translate(${pointer.x} ${pointer.y}) scale(1.1)`} data-pointer-x={pointer.x} data-pointer-y={pointer.y}><path d="M0 0L0 31L8.5 23.5L15.5 37L22 33.5L15 20L27 19.5Z" fill={color(p.pointerColor, "#202724")} stroke="#ffffff" strokeWidth="2" strokeLinejoin="round"/></g>
    </svg>}
  </div>;
}

export function SpatialChatDemo({params, playToken}: EffectProps<ImportedParams>) {
  return <SpatialChatDemoFrame params={params} time={useImportedTime(params, playToken)}/>;
}

export const spatialChatDemoDef: EffectDef<ImportedParams> = {
  id: "spatial-chat-demo", name: "角色聊天与资料演示", description: "录屏提取 · 可编辑角色列表、独聊群聊、数据消息与资料卡放大", selfPosition: true,
  tags: ["逐条落位", "堆叠累积", "取景重构", "玻璃虚化"],
  defaults: {
    roles: "主助理|整理与协调||#45bda8|0|role\n研究员|检索与核对||#b49be8|.8|role\n记录员|记录与汇总||#e3bc66|1.6|role\n项目群|角色协作讨论||#73c9b7|4|group",
    switchSchedule: "0|1\n2.4|2\n4.4|4",
    messages: "0.6|1|0|text|请把今天的资料整理成清单。|||0\n1.2|1|1|text|可以。我会先分类，再标注需要核对的内容。|||0\n2.8|2|2|text|我负责补充来源与事实核对。|||0\n3.5|2|0|text|这部分请优先处理。|||0\n4.8|4|0|text|大家同步一下当前进度。|||0\n5.5|4|2|text|已整理第一批资料，下面是当前进度。|||0\n6.2|4|3|metric|资料整理进度|示例数据 · 可修改|8 / 12 项|67\n7.1|4|1|summary|下一步安排|先核对资料来源；合并重复项；整理成一页摘要||0",
    sidebarTitle: "角色与会话", emptyTitle: "会话", composerPlaceholder: "发送消息…",
    showProfile: true, profileRole: 2, profileName: "", profileAvatarSrc: "", profileEyebrow: "PROFILE", profilePromptLabel: "职责与提示词", profilePrompt: "负责整理资料，核对事实并指出信息缺口。先给结论，再给依据。", profileNote: "内容可按本期口播修改。",
    profileAt: 9, profileZoomAt: 10, profileTypeAt: 10.3, profileCps: 24, profileEnterDuration: .5, profileZoomDuration: .7,
    showPointer: true, pointer: "0.5|1510|850|0\n2.4|330|368|1\n4|452|170|1\n4.4|330|554|1\n8.9|239|368|1\n10|1430|480|0\n12|1330|530|0", pointerColor: "#202724", clickColor: "#45bda8",
    accent: "#45bda8", panelColor: "#fdfefb", sidebarColor: "#f1f3ee", borderColor: "#e0e4dc", textColor: "#1a201e", mutedColor: "#91968e", selectedColor: "#e1e7dd", bubbleColor: "#edf0e9", userBubbleColor: "#1a201e", userTextColor: "#ffffff", metricColor: "#45bda8", metricTrackColor: "#e4e8e1", backdropColor: "#e4e6df", backdropOpacity: 0,
    windowWidth: 1540, windowHeight: 820, sidebarWidth: 300, messageFontSize: 26, bubbleWidth: 720, profileExpandedWidth: 620, backgroundBlur: 10, backgroundFade: .18, enterDuration: .55,
    duration: 15, offsetX: 0, offsetY: 0, localScale: 1,
  },
  controls: [
    {key: "roles", label: "角色与群聊（可增删重排）", type: "textarea", rows: 5, help: "每行：名称|职责说明|头像路径|颜色|出现秒|类型\n类型 role 是独立角色，group 是群聊。头像留空使用通用图形。\n角色编号按当前列表顺序；重排后请核对切换表、消息中的会话与发言人编号。\n没有固定角色上限；左栏在选中后自动显示对应条目。", rowEditor: {itemLabel: "角色", defaultRow: ["新角色", "职责说明", "", "", "1", "role"], fields: [
      {label: "角色或群聊名称", type: "text"}, {label: "职责说明", type: "text"}, {label: "替换头像", type: "media", accept: "image/*", noun: "头像"}, {label: "头像颜色（#开头）", type: "text"}, {label: "出现秒", type: "number"}, {label: "会话类型", type: "select", options: [{label: "角色", value: "role"}, {label: "群聊", value: "group"}]},
    ]}},
    {key: "switchSchedule", label: "按秒切换会话", type: "textarea", rows: 4, help: "每行：切换秒|角色或群聊编号\n时间为相对本卡起点的秒数。编号对应角色列表；尚未出现或不存在的编号不切换。", rowEditor: {itemLabel: "切换", defaultRow: ["2", "1"], fields: [{label: "切换秒", type: "number"}, {label: "会话编号", type: "number"}]}},
    {key: "messages", label: "消息与数据卡（可增删重排）", type: "textarea", rows: 8, help: "每行：出现秒|会话编号|发言人编号|形式|内容|补充说明|显示数值|柱条百分比\n发言人 0 是用户，1 起对应角色列表。会话编号指定消息属于哪个独聊或群聊。\ntext 是对话，metric 是数据柱卡，summary 是汇总卡；汇总的补充说明可用中文分号分条。\n柱条是独立视觉值（0–100），不会从显示数值推断真实比例。请填写有依据的数据。\n消息按出现时间排序；删除全部消息会保留空界面。", rowEditor: {itemLabel: "消息", defaultRow: ["1", "1", "0", "text", "新消息", "", "", "0"], fields: [
      {label: "出现秒", type: "number"}, {label: "所属会话编号", type: "number"}, {label: "发言人（0＝用户）", type: "number"}, {label: "消息形式", type: "select", options: [{label: "对话文字", value: "text"}, {label: "数据／柱条", value: "metric"}, {label: "汇总卡", value: "summary"}]}, {label: "文字或标题", type: "text"}, {label: "补充说明（汇总用；分条）", type: "text"}, {label: "显示数值（数据卡）", type: "text"}, {label: "柱条百分比（0–100）", type: "number"},
    ]}},
    {key: "sidebarTitle", label: "左栏小标题", type: "text"}, {key: "emptyTitle", label: "无角色时标题", type: "text"}, {key: "composerPlaceholder", label: "输入栏提示文字", type: "text"},
    {key: "showProfile", label: "显示右侧资料卡", type: "toggle"}, {key: "profileRole", label: "资料卡角色编号", type: "text"}, {key: "profileName", label: "资料卡姓名（空则跟随角色）", type: "text"},
    {key: "profileAvatarSrc", label: "资料卡替换大头像", type: "media", accept: "image/*", noun: "大头像"}, {key: "profileEyebrow", label: "资料卡英文小标签", type: "text"}, {key: "profilePromptLabel", label: "职责输入框标题", type: "text"}, {key: "profilePrompt", label: "逐字输入的职责提示词", type: "textarea", rows: 4}, {key: "profileNote", label: "资料卡底部说明", type: "text"},
    {key: "profileAt", label: "资料卡从右侧出现秒", type: "range", min: 0, max: 120, step: .1, unit: "s"}, {key: "profileZoomAt", label: "资料卡放大秒", type: "range", min: 0, max: 120, step: .1, unit: "s"}, {key: "profileTypeAt", label: "提示词开始输入秒", type: "range", min: 0, max: 120, step: .1, unit: "s"}, {key: "profileCps", label: "提示词每秒输入字数", type: "range", min: 1, max: 80, step: 1},
    {key: "profileEnterDuration", label: "资料卡入场时长", type: "range", min: .05, max: 3, step: .05, unit: "s"}, {key: "profileZoomDuration", label: "资料卡放大时长", type: "range", min: .05, max: 3, step: .05, unit: "s"},
    {key: "showPointer", label: "显示模拟指针与点击光圈", type: "toggle"},
    {key: "pointer", label: "模拟指针行程（可增删）", type: "textarea", rows: 5, help: "每行：局部秒|X|Y|点击\n坐标按1920×1080画布，1为点击光圈、0为移动。时间相对本卡起点，行程自动平滑连接。\n指针只是视觉演示，不会触发真实点击；请同时对齐会话切换与资料卡时点。调整窗口尺寸或位置后要核对坐标。", rowEditor: {itemLabel: "指针时点", defaultRow: ["1", "960", "540", "0"], fields: [{label: "抵达秒", type: "number"}, {label: "X", type: "number"}, {label: "Y", type: "number"}, {label: "点击光圈", type: "select", options: [{label: "不点击", value: "0"}, {label: "点击", value: "1"}]}]}},
    {key: "pointerColor", label: "模拟指针颜色", type: "color"}, {key: "clickColor", label: "点击光圈颜色", type: "color"},
    ...([ ["accent", "强调色"], ["panelColor", "窗口与资料卡底色"], ["sidebarColor", "侧栏与输入框底色"], ["borderColor", "边线颜色"], ["textColor", "主文字颜色"], ["mutedColor", "次要文字颜色"], ["selectedColor", "选中会话底色"], ["bubbleColor", "角色气泡底色"], ["userBubbleColor", "用户气泡底色"], ["userTextColor", "用户气泡文字"], ["metricColor", "数据与柱条颜色"], ["metricTrackColor", "柱条轨道颜色"], ["backdropColor", "窗口外背景颜色"] ].map(([key, label]) => ({key, label, type: "color"}))),
    {key: "backdropOpacity", label: "窗口外背景不透明度（0透明）", type: "range", min: 0, max: 1, step: .05}, {key: "windowWidth", label: "窗口宽度", type: "range", min: 900, max: 1760, step: 10, unit: "px"}, {key: "windowHeight", label: "窗口高度", type: "range", min: 500, max: 940, step: 10, unit: "px"}, {key: "sidebarWidth", label: "左栏宽度", type: "range", min: 200, max: 460, step: 10, unit: "px"},
    {key: "messageFontSize", label: "消息字号", type: "range", min: 16, max: 40, step: 1, unit: "px"}, {key: "bubbleWidth", label: "气泡最大宽度", type: "range", min: 280, max: 1000, step: 10, unit: "px"}, {key: "profileExpandedWidth", label: "资料卡放大后宽度", type: "range", min: 420, max: 800, step: 10, unit: "px"}, {key: "backgroundBlur", label: "放大时后方虚化", type: "range", min: 0, max: 30, step: 1, unit: "px"}, {key: "backgroundFade", label: "放大时后方压浅", type: "range", min: 0, max: .8, step: .02},
    {key: "enterDuration", label: "整个窗口入场时长", type: "range", min: .05, max: 3, step: .05, unit: "s"}, {key: "offsetX", label: "水平微调", type: "range", min: -960, max: 960, step: 1, unit: "px"}, {key: "offsetY", label: "垂直微调", type: "range", min: -540, max: 540, step: 1, unit: "px"}, {key: "localScale", label: "整体大小", type: "range", min: .25, max: 1.5, step: .01, unit: "×"},
  ] as Control[],
  capability: {visualFamily: "editable-chat-workspace", relations: ["entity", "enumeration", "process", "metric"], description: "原生可编辑的浅白聊天界面：动态角色列表、独聊或群聊按秒切换、文字／数据柱／汇总消息逐项出现，右侧角色资料独立弹出并放大，后方界面虚化，提示词逐字输入。", contentKeys: ["roles", "messages", "sidebarTitle", "profileName", "profileAvatarSrc", "profilePrompt", "profileNote"], timingKeys: ["roles", "switchSchedule", "messages", "profileAt", "profileZoomAt", "profileTypeAt", "profileCps", "profileEnterDuration", "profileZoomDuration"], limits: ["界面交互是按时间模拟的演示，不连接真实软件，不发送真实消息，也不改变真实角色资料。", "角色和消息没有固定数量上限，编号跟随角色列表顺序，重排后须核对消息与切换表。每条消息只属于指定会话，发言人 0 为用户。", "数据数值为可编辑文字；柱条比例是用户填写的独立示意值，不反推真实数据。默认数字仅为通用演示。", "资料卡可换头像、姓名与职责提示词；截图替换由独立媒体组件提供。本组件没有自动识别截图或真实软件同步能力。", "所有时点相对卡片起点，预览与导出共用时间，回拖会恢复对应状态。默认窗口外透明，窗口与资料卡自身为浅白底。"]},
  Component: SpatialChatDemo,
};
