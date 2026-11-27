# Buzz 本地转写

`server/buzz-service.ts` 使用 [Buzz CLI](https://github.com/chidiwilliams/buzz/blob/main/docs/docs/cli.md) 将上传的录音转换为中文 SRT。固定参数为本地 `whispercpp`、`small` 模型和 `zh` 语言，不调用 `openaiapi`，不提供配音。第一版使用 Buzz 原生的分段时间，不传 `--word-timestamps`，不承诺逐字对齐。

## 准备

安装 Buzz，并确认其命令行入口可以执行 `add`。服务按以下顺序查找：

1. 构造参数 `executable`；未指定时使用 `OVERLAY_BUZZ_BIN`。
2. 本机项目隔离入口 `/Users/aphelion/overlay-coordinator-build/.buzz-env/bin/overlay-buzz`。
3. `/Applications/Buzz.app/Contents/MacOS/Buzz`，然后小写 `buzz`。
4. 用户 Applications 目录中的 Buzz。
5. `PATH` 中的 `buzz`。

显式指定的可执行文件无效时会报告缺失，不会悄悄切换程序。`status()` 只检测入口存在且可执行，不启动模型，也不保证模型缓存或音频解码器已就绪。首次使用模型时 Buzz 可能需要下载模型文件；由用户在本机完成准备。

## 本机已准备的环境

本机使用 Python 3.12.14 和 Buzz 1.4.5。该稳定版要求 Python `>=3.12,<3.13`，因此复用已有的 3.12 解释器建立专属虚拟环境，没有修改全局 Python。

| 内容 | 位置 |
| --- | --- |
| 应用入口 | `/Users/aphelion/overlay-coordinator-build/.buzz-env/bin/overlay-buzz` |
| Python 和依赖 | `/Users/aphelion/overlay-coordinator-build/.buzz-env` |
| small 模型缓存 | `/Users/aphelion/overlay-coordinator-build/.buzz-models` |
| 每次调用的数据库、INI 设置和日志 | `/Users/aphelion/overlay-coordinator-build/.buzz-state/run-*` |
| 模型校验信息 | `/Users/aphelion/overlay-coordinator-build/buzz-model-report.json` |
| 后端构建信息 | `/Users/aphelion/overlay-coordinator-build/buzz-whisper-build-report.json` |
| 真实验证结果 | `/Users/aphelion/overlay-coordinator-build/buzz-environment-report.json` |

应用会自动发现这个本机入口，无需设置额外环境变量。部署到其他机器时，在启动 Overlay Studio 的环境中指定 `OVERLAY_BUZZ_BIN`，值为那台机器可用的 Buzz 可执行文件或等效本地启动器。当前虚拟环境和启动器使用本机绝对路径，移动整个目录后需要重新创建，不能直接复制到其他机器。

本机启动器强制使用空 keyring 后端、禁用 Buzz 遥测、可选插件和自动插件依赖安装，使用私有 INI 文件，并为每次调用隔离应用数据库。模型缓存共用，转写任务状态独立。它默认设置 `BUZZ_FORCE_CPU=true`，不会修改用户的全局 Buzz 设置或系统 Python。

官方 PyPI macOS arm64 wheel 附带的 `whisper-cli` 缺少动态库，直接启动会中止。本机从 [whisper.cpp 1.8.6 官方发布](https://github.com/ggml-org/whisper.cpp/releases/tag/v1.8.6) 的固定提交构建了静态 CPU + Apple Accelerate 后端，仅替换该虚拟环境内的 CLI，禁用 Metal/CoreML。原文件保存在同目录的 `whisper-cli.official-wheel`。升级或重装 Buzz 会覆盖这一修复，需要重新验证后端。

固定源码、构建目录和日志都保存在构建根目录。重建 CLI 的命令为：

```sh
/Users/aphelion/overlay-coordinator-build/.buzz-env/bin/cmake -S /Users/aphelion/overlay-coordinator-build/.buzz-whisper-src -B /Users/aphelion/overlay-coordinator-build/.buzz-whisper-build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_METAL=OFF -DWHISPER_COREML=OFF -DGGML_BLAS=ON -DGGML_BLAS_VENDOR=Apple -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF -DGGML_OPENMP=OFF -DCMAKE_POLICY_VERSION_MINIMUM=3.10
/Users/aphelion/overlay-coordinator-build/.buzz-env/bin/cmake --build /Users/aphelion/overlay-coordinator-build/.buzz-whisper-build --target whisper-cli -j 4
```

构建产物位于 `.buzz-whisper-build/bin/whisper-cli`。验证后复制到当前虚拟环境的 `lib/python3.12/site-packages/buzz/whisper_cpp/whisper-cli`；这是本机依赖修复，不需要安装到系统目录。

## 接口

```ts
const buzz = new BuzzService(projectRoot);
const status = buzz.status();
const result = await buzz.transcribe({
  audioPath: uploadedRecordingPath,
  outputDir: subtitleArtifactsDirectory,
  prompt: '专有名词：Overlay Studio',
  signal: abortController.signal,
  onProgress: text => reportProgress(text),
});
// result: { srt, srtPath, model: 'whispercpp/small', language: 'zh' }
```

音频和输出路径必须在构造时指定的项目根目录内。相对路径按该根目录解析。每次调用会在 `outputDir` 下创建一个独占的 `buzz-*` 目录，只接受其中唯一一份有效 SRT，不读取父目录的历史字幕。目录留作任务产物，由上层决定保留期。

当前限制：音频不超过 512 MB，提示词不超过 6000 字符，SRT 不超过 10 MB。默认超时 20 分钟，可通过构造参数 `timeoutMs` 调整。支持 WAV、MP3、M4A、AAC、OGG、Opus、FLAC、AIFF 等音频及 MP4、MOV、WebM 文件。

进程通过参数数组启动，禁用 shell。根目录以下的音频与输出路径拒绝符号链接；返回文件还会重新检查，并验证字幕编号、时间结构、正文和时间先后关系。字幕允许重叠，但不允许倒序开始时间或结束早于开始。

Buzz 的中文逐字模式在实测中生成过零时长正文，不能作为可靠的逐字时间来源，因此使用原生分段模式。兼容校验仅允许将零时长纯标点并入前一有效字幕段，不改变已有时间。发生这一处理时，原始 SRT 保留，另写入 `accepted-*.srt` 和 `normalization.json`，接口返回验收后的文件路径。零时长正文、无可合并前段的标点、负时长和倒序时间仍会拒绝。

macOS/Linux 为每次调用建立独立进程组，取消或超时终止该组。Windows 使用 `taskkill /T /F`；当前自动化验证针对 macOS/Linux。可执行文件本身应当是受信任的本地 Buzz；这些路径检查不能替代操作系统沙箱。

## 验证

```sh
node --import tsx --test server/buzz-service.test.ts
```

测试使用真实子进程运行仿真 CLI，覆盖参数、路径、产物、超时、取消与进程隔离，不下载模型、不调用付费服务。实际中文识别质量需要在 Buzz 与模型准备后，另用录音验证。

本机已通过一次真实离线验证：macOS 本地语音生成的 7.912744 秒中文录音，经完整 `BuzzService` 调用，在约 14 秒内产出有效分段 SRT，文本为“你好,这是一次本地字幕转写测试,我们使用中文录音,检查字幕内容和时间戳。”。该验证证明本地链路可用，不代表对用户录音识别率的完整评测。

本机真实验证脚本和测试音频保存在隔离验收副本中，不随主项目源码复制。在该副本中可重跑，结果写入上表中的报告文件：

```sh
cd /Users/aphelion/overlay-coordinator-build/motion-playground
node --import tsx .buzz-validation/verify.ts
```

该脚本设置 `HF_HUB_OFFLINE=1`，只使用已经准备的本地模型；音频、原始输出和进程日志均保留用于检查。
