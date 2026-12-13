<template>
  <section class="profile-panel">
    <header class="profile-panel__header">
      <h2 class="profile-panel__title">能力画像</h2>
      <p class="profile-panel__hint">六维雷达 · 点击维度查看依据</p>
    </header>

    <p v-if="degradedReason" class="profile-panel__degraded">{{ degradedReason }}</p>

    <div
      v-loading="loading"
      element-loading-background="rgba(17,20,27,0.86)"
      class="profile-panel__body"
    >
      <div v-if="hasProfile" class="profile-panel__radar-wrap">
        <div ref="radarRef" class="profile-panel__radar"></div>
        <ul class="profile-panel__dimension-list">
          <li
            v-for="item in dimensions"
            :key="item.dimension"
            class="profile-panel__dimension-item"
          >
            <button type="button" class="profile-panel__dimension-btn" @click="openDrawer(item)">
              <span class="profile-panel__dimension-head">
                <span class="profile-panel__dimension-name">{{ item.dimension }}</span>
                <span v-if="item.level" class="profile-panel__dimension-level">{{ item.level }}</span>
                <span class="profile-panel__dimension-score">{{ formatScore(item.score) }}</span>
                <span class="profile-panel__dimension-link">查看依据</span>
              </span>
              <span class="profile-panel__dimension-bar">
                <i :style="{ width: `${Math.max(0, Math.min(100, Number(item.score) || 0))}%` }"></i>
              </span>
            </button>
          </li>
        </ul>
      </div>
      <p v-else class="profile-panel__empty">暂无能力画像，请点击上方「分析」生成。</p>

      <div v-if="hasProfile" class="profile-panel__cards">
        <article class="profile-panel__card profile-panel__card--strength">
          <h3>优势</h3>
          <ul>
            <li v-for="(text, index) in strengths" :key="`s-${index}`">{{ text }}</li>
          </ul>
        </article>
        <article class="profile-panel__card profile-panel__card--weakness">
          <h3>劣势</h3>
          <ul>
            <li v-for="(text, index) in weaknesses" :key="`w-${index}`">{{ text }}</li>
          </ul>
        </article>
      </div>

      <div v-if="hasProfile" class="profile-panel__skills">
        <h3 class="profile-panel__skills-title">技能墙</h3>
        <div class="profile-panel__skill-tags">
          <span
            v-for="skill in skills"
            :key="skill.name"
            class="profile-panel__skill-tag"
          >
            {{ skill.name }}
            <em>{{ skill.count }}</em>
          </span>
        </div>
      </div>
    </div>

    <el-drawer
      v-model="drawerVisible"
      :title="activeDimension?.dimension || '维度依据'"
      direction="rtl"
      size="480px"
      class="profile-panel__drawer"
    >
      <section class="profile-panel__drawer-section">
        <h4>标准出处</h4>
        <p v-if="activeRubricDocId" class="profile-panel__drawer-ref">
          docId: {{ activeRubricDocId }}
        </p>
        <p class="profile-panel__drawer-text">{{ activeRubricText }}</p>
      </section>
      <section class="profile-panel__drawer-section">
        <h4>简历证据</h4>
        <p class="profile-panel__drawer-text">{{ activeDimension?.resumeRef || '—' }}</p>
      </section>
    </el-drawer>
  </section>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import * as echarts from 'echarts';
import { DIMENSION_NAMES } from '../mock/report.mock.js';

const props = defineProps({
  profile: {
    type: Object,
    default: null,
  },
  degradedReason: {
    type: String,
    default: '',
  },
  loading: {
    type: Boolean,
    default: false,
  },
});

const radarRef = ref(null);
const drawerVisible = ref(false);
const activeDimension = ref(null);

let chartInstance = null;

const dimensions = computed(() => props.profile?.dimensions ?? []);
const strengths = computed(() => props.profile?.strengths ?? []);
const weaknesses = computed(() => props.profile?.weaknesses ?? []);
const skills = computed(() => props.profile?.skills ?? []);
const hasProfile = computed(() => dimensions.value.length > 0);

const activeRubricDocId = computed(() => {
  const refValue = activeDimension.value?.rubricRef;
  if (!refValue || typeof refValue === 'string') return '';
  return refValue.docId || '';
});

const activeRubricText = computed(() => {
  const refValue = activeDimension.value?.rubricRef;
  if (!refValue) return '—';
  if (typeof refValue === 'string') return refValue;
  return refValue.text || '—';
});

function formatScore(score) {
  if (score === null || score === undefined) {
    return '证据不足';
  }
  return `${score} 分`;
}

function getScoreMap() {
  return dimensions.value.reduce((map, item) => {
    map[item.dimension] = item.score;
    return map;
  }, {});
}

function renderChart() {
  if (!radarRef.value || !hasProfile.value) {
    return;
  }

  if (!chartInstance) {
    chartInstance = echarts.init(radarRef.value);
  }

  const scoreMap = getScoreMap();

  chartInstance.setOption({
    tooltip: {
      trigger: 'item',
      backgroundColor: '#1c212c',
      borderColor: 'rgba(255, 255, 255, 0.14)',
      textStyle: { color: '#e9ebf2', fontSize: 12 },
      formatter(params) {
        const values = params?.value ?? [];
        return DIMENSION_NAMES.map((name, index) => {
          const score = values[index];
          const label = score === null || score === undefined ? '证据不足' : `${score} 分`;
          return `${name}: ${label}`;
        }).join('<br/>');
      },
    },
    radar: {
      triggerEvent: true,
      indicator: DIMENSION_NAMES.map((name) => ({
        name,
        max: 100,
      })),
      radius: '64%',
      splitNumber: 4,
      axisName: { color: '#aab1c5', fontSize: 13 },
      axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.08)' } },
      splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.09)' } },
      splitArea: { areaStyle: { color: ['rgba(124, 140, 255, 0.02)', 'rgba(124, 140, 255, 0.05)'] } },
    },
    series: [{
      type: 'radar',
      data: [{
        value: DIMENSION_NAMES.map((name) => {
          const score = scoreMap[name];
          return score === null || score === undefined ? null : score;
        }),
        name: '能力得分',
        symbolSize: 7,
        areaStyle: {
          color: new echarts.graphic.RadialGradient(0.5, 0.5, 0.9, [
            { offset: 0, color: 'rgba(94, 234, 212, 0.12)' },
            { offset: 1, color: 'rgba(124, 140, 255, 0.42)' },
          ]),
        },
        lineStyle: {
          color: '#8f9cff',
          width: 2,
          shadowColor: 'rgba(124, 140, 255, 0.7)',
          shadowBlur: 12,
        },
        itemStyle: {
          color: '#0a0c11',
          borderColor: '#a5b0ff',
          borderWidth: 2,
        },
      }],
    }],
  });

  chartInstance.off('click');
  chartInstance.on('click', (params) => {
    const dimensionName = typeof params.name === 'string' ? params.name : '';
    if (!DIMENSION_NAMES.includes(dimensionName)) {
      return;
    }

    const dimension = dimensions.value.find((item) => item.dimension === dimensionName);
    if (dimension) {
      openDrawer(dimension);
    }
  });
}

function openDrawer(dimension) {
  activeDimension.value = dimension;
  drawerVisible.value = true;
}

function handleResize() {
  chartInstance?.resize();
}

watch(
  () => [props.profile, props.loading],
  async () => {
    if (props.loading) {
      return;
    }

    await nextTick();
    renderChart();
  },
  { deep: true, immediate: true },
);

onMounted(() => {
  window.addEventListener('resize', handleResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  chartInstance?.dispose();
  chartInstance = null;
});
</script>

<style scoped>
.profile-panel {
  background: var(--rs-surface);
  border: 1px solid var(--rs-border);
  border-radius: 16px;
  padding: 28px 32px;
  box-shadow: var(--rs-shadow);
  color: var(--rs-text);
}

.profile-panel__header {
  margin-bottom: 8px;
}

.profile-panel__title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--rs-text);
}

.profile-panel__hint {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--rs-muted);
}

.profile-panel__degraded {
  margin: 12px 0;
  padding: 10px 14px;
  border-radius: 8px;
  background: rgba(251, 191, 36, 0.08);
  border: 1px solid rgba(251, 191, 36, 0.3);
  color: var(--rs-warn);
  font-size: 13px;
}

.profile-panel__body {
  min-height: 320px;
}

.profile-panel__empty {
  margin: 0;
  padding: 72px 0;
  text-align: center;
  color: var(--rs-muted);
  font-size: 14px;
}

.profile-panel__radar-wrap {
  display: grid;
  grid-template-columns: minmax(300px, 1.1fr) minmax(300px, 1fr);
  gap: 32px;
  align-items: center;
}

.profile-panel__radar {
  width: 100%;
  height: 400px;
}

.profile-panel__dimension-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.profile-panel__dimension-item + .profile-panel__dimension-item {
  margin-top: 8px;
}

.profile-panel__dimension-btn {
  display: block;
  width: 100%;
  border: 1px solid var(--rs-border);
  border-radius: 10px;
  background: var(--rs-surface-2);
  padding: 12px 16px;
  text-align: left;
  font-size: 14px;
  color: var(--rs-text);
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s, transform 0.2s;
}

.profile-panel__dimension-btn:hover {
  border-color: rgba(124, 140, 255, 0.5);
  background: var(--rs-surface-3);
  transform: translateX(2px);
}

.profile-panel__dimension-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.profile-panel__dimension-name {
  font-weight: 500;
}

.profile-panel__dimension-level {
  padding: 1px 7px;
  border-radius: 4px;
  font-family: var(--rs-mono);
  font-size: 11px;
  color: var(--rs-accent);
  background: rgba(124, 140, 255, 0.13);
}

.profile-panel__dimension-score {
  margin-left: auto;
  font-family: var(--rs-mono);
  font-size: 14px;
  color: var(--rs-text);
}

.profile-panel__dimension-link {
  color: var(--rs-faint);
  font-size: 12px;
  transition: color 0.2s;
}

.profile-panel__dimension-btn:hover .profile-panel__dimension-link {
  color: var(--rs-accent);
}

.profile-panel__dimension-bar {
  display: block;
  height: 3px;
  margin-top: 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  overflow: hidden;
}

.profile-panel__dimension-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--rs-accent), var(--rs-accent-2));
  transition: width 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}

.profile-panel__cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin-top: 28px;
}

.profile-panel__card {
  position: relative;
  border-radius: 12px;
  padding: 18px 20px 18px 24px;
  border: 1px solid var(--rs-border);
  background: var(--rs-surface-2);
  overflow: hidden;
}

.profile-panel__card::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: var(--card-color);
}

.profile-panel__card h3 {
  margin: 0 0 12px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: var(--card-color);
}

.profile-panel__card ul {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.profile-panel__card li {
  padding: 5px 12px;
  border-radius: 6px;
  font-size: 14px;
  color: var(--rs-text);
  background: color-mix(in srgb, var(--card-color) 12%, transparent);
}

.profile-panel__card--strength { --card-color: var(--rs-good); }
.profile-panel__card--weakness { --card-color: var(--rs-warn); }

.profile-panel__skills {
  margin-top: 28px;
  padding-top: 24px;
  border-top: 1px solid var(--rs-border);
}

.profile-panel__skills-title {
  margin: 0 0 14px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: var(--rs-muted);
}

.profile-panel__skill-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.profile-panel__skill-tag {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(124, 140, 255, 0.08);
  border: 1px solid rgba(124, 140, 255, 0.22);
  color: #c3caff;
  font-size: 13px;
}

.profile-panel__skill-tag em {
  font-style: normal;
  font-family: var(--rs-mono);
  font-size: 11px;
  color: var(--rs-faint);
}

@media (max-width: 960px) {
  .profile-panel {
    padding: 20px;
  }

  .profile-panel__radar-wrap,
  .profile-panel__cards {
    grid-template-columns: 1fr;
  }
}
</style>

<style>
.profile-panel__drawer.el-drawer {
  --el-drawer-bg-color: var(--rs-surface);
  border-left: 1px solid var(--rs-border-strong);
}

.profile-panel__drawer .el-drawer__header {
  margin-bottom: 0;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--rs-border);
  color: var(--rs-text);
}

.profile-panel__drawer .el-drawer__title {
  font-size: 18px;
  font-weight: 600;
  color: var(--rs-text);
}

.profile-panel__drawer .el-drawer__body {
  color: var(--rs-text);
}

.profile-panel__drawer-section + .profile-panel__drawer-section {
  margin-top: 24px;
  padding-top: 24px;
  border-top: 1px solid var(--rs-border);
}

.profile-panel__drawer-section h4 {
  margin: 0 0 12px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: var(--rs-accent);
}

.profile-panel__drawer-ref {
  display: inline-block;
  margin: 0 0 12px;
  padding: 3px 10px;
  border-radius: 6px;
  border: 1px solid var(--rs-border);
  background: var(--rs-surface-2);
  font-family: var(--rs-mono);
  font-size: 12px;
  color: var(--rs-muted);
}

.profile-panel__drawer-text {
  margin: 0;
  font-size: 14px;
  line-height: 1.8;
  color: var(--rs-text);
  white-space: pre-wrap;
}
</style>
