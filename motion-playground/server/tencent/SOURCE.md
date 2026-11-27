# TencentDB Agent Memory 存储实现

来自本地0.3.6版 src/core/store/sqlite.ts 与 types.ts，保留原存储实现。仅将类型导入指向本目录的剪辑适配契约，未替换其存储与FTS检索逻辑。上游： https://github.com/TencentCloud/TencentDB-Agent-Memory 。许可证见LICENSE。

移除了四项没有使用的类型导入，以通过宿主工程的类型检查；SQLite 运行逻辑未改动。
