# openfox.vip 域名接入

## 已核对

- SSH 别名 aliyun-server，对应已确认服务器 47.107.92.13。
- 本项目发布目录 /opt/opentu-publisher/current，当前指向 releases/20261017085414；网关 opentu-publisher 正常运行于既有 7211 配置。
- 旧域名配置 /etc/nginx/conf.d/opentu-test.conf；旧网关允许来源仍为 https://op.47.107.92.13.nip.io。
- 另一个项目使用 /etc/nginx/conf.d/openfox.conf，服务 admin.openfox.vip 和 api.openfox.vip。不得覆盖该文件。
- 现有证书目录虽然名为 openfox.vip，但 SAN 只有 admin.openfox.vip、api.openfox.vip，不能用于主域名。
- 本轮从本机、阿里公共 DNS 及权威 dns23.hichina.com 查询：根域没有 A/AAAA，www 为 NXDOMAIN；admin 的 A 为 47.107.92.13。主域接入等待补齐解析。

## DNS

| 主机记录 | 类型 | 记录值 |
|---|---|---|
| @ | A | 47.107.92.13 |
| www | CNAME | openfox.vip |

保留现有 admin/api 记录。确认公开解析后再申请主站独立证书。

## 待执行切换

1. 将现有 opentu-test.conf 和 /etc/opentu-publisher.env 备份到仅管理员可读目录；环境文件含凭据，不进入仓库或日志。
2. 新增独立 HTTP 站点 /etc/nginx/conf.d/openfox-site.conf，只声明 openfox.vip/www.openfox.vip，提供 /var/www/opentu-acme 下的 ACME 验证路径。nginx -t 后 reload。
3. 用现有 Certbot 账户及 webroot 签发证书，证书名 openfox-site，域名 openfox.vip 和 www.openfox.vip；不扩展或替换另一个项目的证书。
4. 安装仓库 services/publisher-gateway/deploy/nginx-openfox.conf 到该独立站点，nginx -t 后 reload。
5. 仅将环境文件中的 PUBLISHER_ORIGIN 改为 https://openfox.vip，保留其他字段，重启 opentu-publisher。此时旧域网关将不再接受请求，提前完成旧域数据备份。
6. 核验 HTTPS 主站、www 跳转、深层画布路径、静态资源、/publisher、公开网关接口和来源校验，并回查 admin/api 原站点。
7. 更新发布脚本的 origin 及本地私有访问记录，避免后续发布恢复临时域名。部署现有服务器版本即可；本地未发布的手机和性能改动不包含在此次域名配置中。

## 数据与回退

画布及个人配置按浏览器 origin 存储，旧域数据不会自动迁移。保留旧域静态入口用于导出备份，在新域恢复；本轮不设置旧域整站跳转。

回退时恢复本项目环境备份、重启其网关，移出新建站点配置并在 nginx -t 成功后 reload。另一个项目的站点和证书全程保持原配置。

## 当前状态

用户补齐 DNS 后，主域 A 和 www CNAME 已经公开解析成功。已新增 /etc/nginx/conf.d/openfox-site.conf，签发独立 openfox-site 证书（覆盖主域和 www，到期 2027-01-22），Certbot 定时续期和 Nginx reload hook 已配置。

已将网关允许来源切换为 https://openfox.vip 并重启。首页、深层画布静态路由、/publisher 返回 200，health 返回 ok；HTTP 和 www HTTPS 返回主站 301。未登录管理接口 401、错误 Origin 登录 403、正确 Origin 空登录 401，表明来源检查和鉴权仍生效；未提交真实生成或修改管理配置。

另一个项目 openfox.conf 的 SHA-256 在操作前后完全一致：e981e8bc6c47e0c9828ae37031ae155d52311f88d595aa08930ee0a000fe4221。admin 首页仍为 200，api 根路径仍为原先的 404（不将其误报为 API 全部健康）。旧域静态首页仍为 200，保留用于本地数据导出，旧域网关因来源切换不再可用。

服务器仍运行现有 1.1.29，未发布本地手机/性能改动。备份在 /root/opentu-domain-backup-20261024（仅管理员可访问）。本地发布脚本地址及私有访问记录已同步，安装脚本在已存在主站配置时保留独立证书和站点。尚未进行真实浏览器双画布交互、真实后台登录或计费生成验收。
