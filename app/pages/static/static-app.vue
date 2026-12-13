<template>
  <el-config-provider :locale="elementLocale">
    <div class="static-app" :class="themeClass">
      <header class="static-bar">
        <a
          class="brand"
          href="https://github.com/fsiaonma/elpis-demo"
          target="_blank"
          rel="noopener noreferrer"
        >elpis-demo · Resume Studio</a>
        <span class="tag" :class="{ 'tag--sim': simulated }">模拟简历</span>
        <span class="note">{{ note }}</span>
        <a v-if="indexUrl" class="more" :href="indexUrl">全部报告</a>
      </header>
      <router-view />
    </div>
  </el-config-provider>
</template>

<script setup>
import { elementLocale } from '$elpisCommon/i18n.js';
import { staticInfo } from '../dashboard/resume-studio/report/data-source.js';
import { themeClass } from '../dashboard/resume-studio/report/themes.js';


const indexUrl = staticInfo?.indexUrl || '';

// 两种报告用的都是模拟简历。绿色那份跑过一次真实分析；黄色的连模型判定也是模拟的。
const simulated = Boolean(staticInfo?.simulated);
const note = simulated
  ? '静态导出：简历与模型判定均为模拟，分数与排序由线上同一套规则算出。这里不能发起新的分析。'
  : '静态导出：页面与线上的分析报告页相同，数据来自一次真实分析的运行记录。这里不能发起新的分析。';
</script>

<style scoped>
.static-app {
  min-height: 100vh;
  /* 指定了外观时用外观的底色（themes.css），否则是原来的浅灰 */
  background: var(--rs-bg, #f3f4f6);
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

.tag {
  padding: 1px 10px;
  border: 1px solid #b7e4c7;
  border-radius: 999px;
  font-size: 12px;
  white-space: nowrap;
  color: #15803d;
  background: #ecfdf3;
}

.tag--sim {
  border-color: #f5d48a;
  color: #b45309;
  background: #fffaeb;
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
