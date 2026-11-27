export const ICON_NAMES = ['auto','cat','waveform','camera','image','search','code','document','chart','database','link','sparkles','question','coins','scale','target','check','zap','shield','globe','layers','box','settings','brain'] as const;
export type IconName = typeof ICON_NAMES[number];
export function autoIconName(text: string): IconName {
  const rules: [RegExp, IconName][] = [
    [/猫|cat\b/i,'cat'],[/识曲|听歌|音乐|声音|audio|music|song|voice/i,'waveform'],[/拍照|相机|搜题|camera|photo solve/i,'camera'],[/相册|图片|照片|image|photo|album/i,'image'],
    [/代码|编程|脚本|code|coding|script/i,'code'],[/数据库|存储|database|storage/i,'database'],[/搜索|检索|search|retrieve/i,'search'],[/文档|文章|文件|document|article|file/i,'document'],
    [/费用|价格|成本|便宜|收费|贵|cost|price|cheap|money/i,'coins'],[/取舍|平衡|选择|该不该|比较|balance|should|compare/i,'scale'],[/什么|原理|疑问|问题|what|why|question/i,'question'],
    [/连接|链接|关系|link|connect/i,'link'],[/图表|数据|增长|chart|trend|growth/i,'chart'],[/完成|核对|确认|check|done|confirm/i,'check'],[/安全|权限|保护|security|safe|permission/i,'shield'],
    [/目标|定位|target|goal/i,'target'],[/网络|网站|全球|web|globe|internet/i,'globe'],[/分层|堆叠|layer|stack/i,'layers'],[/设置|配置|setting|config/i,'settings'],[/模型|思考|智能|brain|model|intelligence/i,'brain'],[/速度|快|性能|speed|fast|performance/i,'zap']
  ];
  return rules.find(([test])=>test.test(text))?.[1] ?? 'sparkles';
}
const paths: Record<Exclude<IconName,'auto'>,string> = {
 cat:'M5 8 4 3l5 3a10 10 0 0 1 6 0l5-3-1 5a8 8 0 1 1-14 0M8 12h.01M16 12h.01M10 16q2 2 4 0',
 waveform:'M3 9v6M7 5v14M11 2v20M15 6v12M19 9v6M23 7v10',
 camera:'M3 7h4l2-3h6l2 3h4v14H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
 image:'M3 3h18v18H3ZM3 17l5-6 4 4 4-6 5 8M7 7h.01',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
 code:'m8 5-6 7 6 7m8-14 6 7-6 7m-3-17-2 20',
 document:'M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8M8 16h8M8 20h5',
 chart:'M3 3v18h18M7 16v-4M12 16V8M17 16V4',
 database:'M21 5c0 2-4 3-9 3S3 7 3 5s4-3 9-3 9 1 9 3ZM3 5v14c0 2 4 3 9 3s9-1 9-3V5M3 12c0 2 4 3 9 3s9-1 9-3',
 link:'m10 14 4-4M8 16l-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m4 2 1-1a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0',
 sparkles:'m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3ZM20 2v4M18 4h4',
 question:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 8a3 3 0 0 1 6 0c0 2-3 2-3 5M12 17h.01',
 coins:'M16 9a6 6 0 1 1-12 0 6 6 0 0 1 12 0M11 16a6 6 0 1 0 7-10M10 6v6M8 7h3M9 11h3M18 11v6',
 scale:'M12 3v18M6 21h12M3 7h18M6 7l-4 9h8ZM18 7l-4 9h8Z',
 target:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 check:'m4 12 5 5L21 5',zap:'m13 2-9 12h7l-1 8 10-13h-7Z',
 shield:'m12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6ZM8 12l3 3 5-6',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2c6 6 6 14 0 20-6-6-6-14 0-20',
 layers:'m12 2 10 5-10 5L2 7Zm-10 10 10 5 10-5M2 17l10 5 10-5',
 box:'m12 2 10 5v10l-10 5-10-5V7ZM2 7l10 5 10-5M12 12v10M7 4l10 5',
 settings:'M4 7h16M4 17h16M8 3v8M16 13v8',
 brain:'M9 3a4 4 0 0 0-6 4 4 4 0 0 0-1 7 4 4 0 0 0 7 6M15 3a4 4 0 0 1 6 4 4 4 0 0 1 1 7 4 4 0 0 1-7 6M9 2v20M15 2v20M3 9h3M18 9h3M5 16h4M15 16h4'
};
export function IconGlyph({name='auto',label='',src='',color='currentColor',size=24}:{name?:string;label?:string;src?:string;color?:string;size?:number}) {
 const normalized=name.toLowerCase().trim();
 const resolved:Exclude<IconName,'auto'>=normalized==='auto'?autoIconName(label) as Exclude<IconName,'auto'>:(Object.prototype.hasOwnProperty.call(paths,normalized)?normalized:'sparkles') as Exclude<IconName,'auto'>;
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-label={src?'自选图标':resolved}>
  {src?<image href={src} width="24" height="24" preserveAspectRatio="xMidYMid meet"/>:<path d={paths[resolved]}/>}
 </svg>;
}
