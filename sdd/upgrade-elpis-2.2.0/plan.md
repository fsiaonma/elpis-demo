# 验证计划

1. 在隔离副本按原锁文件安装，执行 npm run build:modules、npm run build:prod 和临时离线服务探测。
2. 固定 2.2.0，核对锁文件、安装路径及完整性。按新锁文件重装复验，使用框架 T07 检查入口、Job 和模板。
3. 对照原版排查差异。回退时恢复升级前的清单和锁文件，重新安装并构建。如需恢复原本的联调方式，在已构建的同级框架执行 npm link，回到应用执行 npm link --no-save @fsiaonma/elpis。
