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
        <span v-if="simulated" class="tag tag--sim">模拟数据</span>
        <span v-else class="tag">真实运行</span>
        <span class="note">{{ note }}</span>
        <a v-if="indexUrl" class="more" :href="indexUrl">全部报告 →</a>
      </header>
      <router-view />
    </div>
  </el-config-provider>
</template>

<script setup>
import { elementLocale } from '$elpisCommon/i18n.js';
import { staticInfo } from '../dashboard/resume-studio/report/data-source.js';

const indexUrl = staticInfo?.indexUrl || '';
const simulated = Boolean(staticInfo?.simulated);
const note = simulated
  ? '静态导出 · 简历与模型判定为虚构示例，分数与排序由线上同一套规则算出。这里不能发起新的分析。'
  : '静态导出 · 页面与线上的分析报告页相同，数据来自一次真实分析的运行记录。这里不能发起新的分析。';
</script>

<style scoped>
.static-app {
  min-height: 100vh;
  background: #0a0c11;
}

.static-bar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 14px;
  height: 52px;
  padding: 0 32px;
  background: rgba(10, 12, 17, 0.72);
  backdrop-filter: saturate(160%) blur(14px);
  -webkit-backdrop-filter: saturate(160%) blur(14px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  font-size: 13px;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #e9ebf2;
  text-decoration: none;
  white-space: nowrap;
}

.brand::before {
  content: '';
  width: 10px;
  height: 10px;
  border-radius: 3px;
  background: linear-gradient(135deg, #7c8cff, #5eead4);
  box-shadow: 0 0 12px rgba(124, 140, 255, 0.7);
}

.tag {
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  white-space: nowrap;
  color: #4ade80;
  background: rgba(74, 222, 128, 0.1);
  border: 1px solid rgba(74, 222, 128, 0.28);
}

.tag--sim {
  color: #fbbf24;
  background: rgba(251, 191, 36, 0.1);
  border-color: rgba(251, 191, 36, 0.3);
}

.note {
  flex: 1;
  color: #8b93a7;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.more {
  color: #a5b0ff;
  text-decoration: none;
  white-space: nowrap;
}

.more:hover {
  color: #5eead4;
}
</style>
