<template>
  <el-config-provider :locale="elementLocale">
    <div class="static-app">
      <header class="static-bar">
        <a
          class="brand"
          href="https://github.com/fsiaonma/elpis-demo"
          target="_blank"
          rel="noopener noreferrer"
        >elpis-demo · Resume Studio</a>
        <span class="note">
          静态导出：页面与线上的分析报告页相同，数据来自一次真实分析的运行记录。这里不能发起新的分析。
        </span>
        <a v-if="indexUrl" class="more" :href="indexUrl">全部报告</a>
      </header>
      <router-view />
    </div>
  </el-config-provider>
</template>

<script setup>
import { elementLocale } from '$elpisCommon/i18n.js';
import { staticInfo } from '../dashboard/resume-studio/report/data-source.js';

const indexUrl = staticInfo?.indexUrl || '';
</script>

<style scoped>
.static-app {
  min-height: 100vh;
  background: #f3f4f6;
}

.static-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  height: 48px;
  padding: 0 24px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color);
  font-size: 13px;
}

.brand {
  font-weight: 600;
  color: var(--el-text-color-primary);
  text-decoration: none;
  white-space: nowrap;
}

.note {
  flex: 1;
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.more {
  color: var(--el-color-primary);
  text-decoration: none;
  white-space: nowrap;
}
</style>
