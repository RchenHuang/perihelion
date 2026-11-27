# 录屏提取动效包

工作台入口：效果库 → 录屏提取，共8张。

完整可编辑源码、参考分析、示例JSON、实际验证与透明视频位于 [动效包说明](../../effect-warehouse/recording-20261022/README.md)。

运行时适配器位于 src/effects/imported/recording-pack，复用现有宿主时间轴与视频播放/导出；不要对已注册kind重复用通用导入器入库。独立Frame保留在动效包中，PIP在该宿主用mediaIn映射源clipStart。

本次接入只新增模板与修复视频导出时间映射，没有替换当前制作的稿件、录音、字幕或32张动效卡。
