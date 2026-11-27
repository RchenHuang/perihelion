import type {Control} from '../effects/types.js';
export const SFX_OPTIONS = [
  {label:'🔊 自动(按特效类型)',value:''},{label:'🔇 无音效',value:'none'},
  {label:'轻点 pop',value:'pop-light'},{label:'弹出 pop',value:'pop'},
  {label:'连环 pop(多物弹入)',value:'pop-cluster'},{label:'大转场 嗖',value:'whoosh'},
  {label:'轻转场 嗖',value:'whoosh-soft'},{label:'打字声',value:'type'},
  {label:'点击',value:'click'},{label:'相机快门',value:'shutter'},
  {label:'翻页 叮',value:'chime'},{label:'达成铃',value:'ding'},
  {label:'重击(盖章/落锤)',value:'impact'},{label:'轻击',value:'hit-soft'},
  {label:'电子故障',value:'glitch'},{label:'魔法闪光',value:'sparkle'},{label:'数字上升',value:'rise'},
];
export const COMMON_CARD_CONTROLS:Control[] = [
  {key:'accentColor',label:'此卡自定义强调色',type:'color'},
  {key:'motionStates',label:'颜色 / 位置动作（JSON，atMs为卡内毫秒）',type:'textarea',rows:4,help:'[{"atMs":0,"accentColor":"#ff5555"},{"atMs":1200,"durationMs":350,"accentColor":"#9900ff"},{"atMs":2200,"durationMs":450,"offsetX":140}]'},
  {key:'scale',label:'卡片大小',type:'range',min:0.4,max:3,step:0.05,unit:'×'},
  {key:'speed',label:'动画速度(此卡)',type:'range',min:0.3,max:3,step:0.05,unit:'×'},
  {key:'sfx',label:'音效(出现时响,导出自动混入)',type:'select',options:SFX_OPTIONS},
  {key:'dimAt',label:'讲过变浅时刻',type:'range',min:0,max:14400,step:0.05,unit:'s'},
  {key:'dimMode',label:'讲过后的呈现',type:'select',options:[{label:'变浅并缩小',value:'both'},{label:'只变浅',value:'fade'},{label:'只缩小',value:'shrink'}]},
];
