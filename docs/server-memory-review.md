# 阿里云服务器内存压力评审

目标：47.107.92.13。诊断与安全缓存清理已执行；用户选择 A，已于 2026-11-06 18:03（北京时间）应用并验证。

## 证据

- 系统可见内存 1608 MiB、Swap 1024 MiB。检查时可用内存约 771–779 MiB，Swap 未使用，内存 PSI 当前为 0。
- 全局 OOM 杀死了 openfox-api-1 的 Node 进程，该容器随后重启。画布服务持续运行。
- OOM 快照中 Node 进程合计 RSS 502104 KiB，unattended-upgr 合计 481616 KiB，Python 172064 KiB，apt-check 114428 KiB；另有 cron 和 sshd 积压。RSS 含共享页面，不能直接相加当作独占物理内存。
- OOM 时 1 GiB Swap 仍空闲；当前 vm.swappiness=0，降低了系统主动换出匿名页的倾向。
- apt-daily-upgrade 从 06:39 持续到 16:45，完成前发生 OOM。日志显示更新最终成功，dpkg --audit 无输出。
- API / worker 容器已有 640 / 384 MiB 内存上限、Swap 配额及日志轮转。当前各使用约 92 MiB；因此不把被杀进程当作唯一根因。

## 已清理

- docker builder prune --force：工具报告回收 244 MB 可回收构建缓存。
- apt-get clean：/var/cache/apt 从约 136 MB 降为 28 KiB，包含可重新生成的包索引缓存。
- 保留运行镜像、已标记回滚镜像、数据库、私有数据、服务日志和当前/上一画布发布版本。没有停止服务或清理 Linux 页缓存。
- 清理后网站健康检查成功。上述数字属于磁盘清理，不宣称释放同等运行内存。

## 已评审方案（用户选择 A）

| 维度 | A：Swap 与维护任务软约束 | B：升级到至少 4 GiB 内存 | C：仅缓存清理 |
|---|---|---|---|
| 实现复杂度 | 低，sysctl 与 systemd drop-in | 中，云控制台扩容及可能重启 | 已完成 |
| 运行性能 | 内存高峰允许换页，自动更新可能变慢 | 更大物理内存余量 | 不改变峰值占用 |
| 扩展性 | 缓解小实例高峰，不能替代扩容 | 最好，可容纳更多任务 | 无改善 |
| 维护难度 | 低，可撤销配置 | 低，但增加费用 | 低 |
| 潜在坑点 | 磁盘换页延迟，软约束并非硬保证 | 成本、重启窗口 | OOM 风险仍在 |

A 的具体配置：vm.swappiness 从 0 调到 30；apt-daily 与 apt-daily-upgrade 放入同一个维护 slice，MemoryHigh=256M，保持 MemoryMax=infinity，不新增硬杀进程限制。超出软阈值时触发回收/节流，允许任务继续运行；保留安全更新。配置前备份，应用时只重载 systemd 配置与 sysctl，不重启业务容器。不主动启动一次高峰更新来压测线上。

此方案减少峰值竞争但不保证杜绝 OOM。如仍持续出现内存压力，需要升级实例或将维护/业务拆分。用户已按项目规则选择 A。

## 应用与验证

- 新建 `/etc/sysctl.d/zz-openfox-memory.conf`，运行值 `vm.swappiness=30`。确认 systemd 的 sysctl 配置加载顺序中该文件位于原有值 0 的配置之后；未重启服务器验证启动过程。
- 新建 `/etc/systemd/system/openfox-maintenance.slice`，设置 `MemoryAccounting=yes`、`MemoryHigh=256M`。
- 为 `apt-daily.service` 和 `apt-daily-upgrade.service` 分别新增 `openfox-memory.conf` drop-in，指向上述共享 slice；两任务当前空闲，下一次启动使用新 slice。
- `systemd-analyze verify` 通过；输出的 cloudmonitor 旧配置警告与本次改动无关，未修改该服务。
- 已重载 systemd 并启动空 slice，未主动运行系统更新。内核 cgroup 路径 `/openfox.slice/openfox-maintenance.slice` 的 `memory.high=268435456`、`memory.max=max`；systemd 显示 `MemoryMax=infinity`、`MemorySwapMax=infinity`。
- 两个自动更新 timer 和 unattended-upgrades 服务仍为 active。
- 验证时可用内存约 775 MiB，当前内存 PSI 平均值为 0。Swap 暂未使用；低压力下无需主动填充 Swap。
- 两个业务容器均 healthy，启动时间和重启次数未变化；opentu-publisher 保持 active，NRestarts=0。
- 本机 publisher 健康接口返回 `{"ok":true}`；从开发机访问 `https://openfox.vip/` 返回 HTTP 200。应用后短时检查未发现新增内核 OOM 日志，尚未覆盖下一轮自动更新高峰。

## 备份与回退

服务器备份目录：`/root/openfox-memory-backup-20261106-180338-Mopk49`。其中保存原 sysctl 配置、原 apt unit 配置、业务进程基线及原 swappiness 值。

回退命令（仅在需要撤销本次配置时执行）：

```bash
bash /root/openfox-memory-backup-20261106-180338-Mopk49/rollback.sh
```

回退脚本只移除本次新增的四个配置文件，重载 systemd，并恢复原 swappiness；不会重启业务。若维护任务当时已经在新 slice 内运行，其归属会持续到该次任务退出。

注意：原 `/etc/sysctl.conf` 中的值 0 保留在原处。手工运行 procps `sysctl --system` 会在最后再次读取该文件，可能把运行值改回 0；执行此类全局重载后，须重新运行 `sysctl -p /etc/sysctl.d/zz-openfox-memory.conf` 并核对值。正常 systemd 启动加载顺序已检查。
