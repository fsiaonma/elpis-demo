<template>
  <section class="match-panel">
    <header class="match-panel__header">
      <h2 class="match-panel__title">岗位匹配</h2>
      <p class="match-panel__hint">Top 5 排行 · 选中岗位查看综合分与差距清单</p>
    </header>

    <p v-if="degradedReason" class="match-panel__degraded">{{ degradedReason }}</p>

    <div
      v-loading="loading"
      element-loading-background="rgba(17,20,27,0.86)"
      class="match-panel__body"
    >
      <div v-if="weightEntries.length" class="match-panel__weights">
        <h3 class="match-panel__sub-title">维度权重</h3>
        <div
          v-for="entry in weightEntries"
          :key="entry.key"
          class="match-panel__weight-row"
        >
          <span class="match-panel__weight-label">{{ entry.key }}</span>
          <el-slider
            v-model="entry.value"
            :min="0"
            :max="100"
            :step="1"
            :show-tooltip="true"
            :disabled="isStatic"
            @change="handleWeightChange"
          />
          <span class="match-panel__weight-value">{{ entry.value }}%</span>
        </div>
        <p v-if="isStatic" class="match-panel__static-note">
          静态导出页不重算：这里是本次分析所用的权重。
        </p>
        <div v-else class="match-panel__weight-actions">
          <el-button size="small" @click="resetWeights">恢复默认权重</el-button>
          <span class="match-panel__recompute-meta">
            本次重算：{{ recomputeMeta.modelCalls }} 次模型调用 · 耗时 {{ recomputeMeta.elapsedMs }} ms
          </span>
        </div>
      </div>

      <div class="match-panel__charts">
        <div class="match-panel__rank">
          <h3 class="match-panel__sub-title">Top 5 岗位排行</h3>
          <div ref="barRef" class="match-panel__bar"></div>
        </div>
        <div class="match-panel__gauge">
          <h3 class="match-panel__sub-title">综合分</h3>
          <p class="match-panel__selected">{{ selectedJobLabel }}</p>
          <div ref="gaugeRef" class="match-panel__gauge-chart"></div>
        </div>
      </div>

      <div class="match-panel__gaps">
        <h3 class="match-panel__sub-title">差距清单</h3>
        <el-table :data="gaps" class="match-panel__table">
          <el-table-column label="要求" min-width="220">
            <template #default="{ row }">
              {{ formatRequirement(row) }}
            </template>
          </el-table-column>
          <el-table-column prop="verdict" label="判定" width="120">
            <template #default="{ row }">
              <span :class="['match-panel__verdict', `match-panel__verdict--${row.verdict}`]">
                {{ verdictLabel(row.verdict) }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="证据" min-width="260">
            <template #default="{ row }">
              {{ row.evidence?.trim() ? row.evidence : '简历里没找到相关内容' }}
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <el-drawer
      v-model="drawerVisible"
      :title="drawerJob?.title || '岗位明细'"
      direction="rtl"
      size="520px"
      class="match-panel__drawer"
    >
      <div v-if="drawerJob" class="match-panel__drawer-content">
        <p class="match-panel__drawer-meta">
          {{ drawerJob.company }}
          <span v-if="drawerJob.disqualified" class="match-panel__disqualified-tag">未过门槛</span>
        </p>
        <article
          v-for="item in drawerJob.items || []"
          :key="item.requirementId"
          class="match-panel__item-card"
        >
          <div class="match-panel__item-head">
            <strong>{{ formatRequirement(item) }}</strong>
            <span :class="['match-panel__verdict', `match-panel__verdict--${item.verdict}`]">
              {{ verdictLabel(item.verdict) }}
            </span>
          </div>
          <p class="match-panel__item-evidence">
            {{ item.evidence?.trim() ? item.evidence : '简历里没找到相关内容' }}
          </p>
          <p v-if="item.reason" class="match-panel__item-reason">理由：{{ item.reason }}</p>
          <p class="match-panel__item-meta">
            权重 {{ formatWeight(item.weight) }} · 贡献 {{ formatContribution(item.contribution) }}
          </p>
        </article>
      </div>
    </el-drawer>
  </section>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import * as echarts from 'echarts';
import { isStatic, recomputeMatch } from './data-source.js';

const props = defineProps({
  match: {
    type: Object,
    required: true,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  resumeId: {
    type: String,
    default: '',
  },
  degradedReason: {
    type: String,
    default: '',
  },
});

const emit = defineEmits(['update:match']);

const barRef = ref(null);
const gaugeRef = ref(null);
const drawerVisible = ref(false);
const drawerJob = ref(null);
const selectedJobId = ref('');
const weightEntries = ref([]);
const defaultWeights = ref({});
const recomputeMeta = ref({ modelCalls: 0, elapsedMs: 0 });

let barChart = null;
let gaugeChart = null;

const jobs = computed(() => (Array.isArray(props.match.jobs) ? props.match.jobs : []));

const topJobs = computed(() => {
  return [...jobs.value]
    .sort((left, right) => Number(right.total ?? 0) - Number(left.total ?? 0))
    .slice(0, 5);
});

const selectedJob = computed(() => {
  return jobs.value.find((job) => job.jobId === selectedJobId.value) || topJobs.value[0] || null;
});

const selectedJobLabel = computed(() => {
  if (!selectedJob.value) return '未选择岗位';
  const suffix = selectedJob.value.disqualified ? ' · 未过门槛' : '';
  return `${selectedJob.value.title} · ${selectedJob.value.company}${suffix}`;
});

const gaps = computed(() => {
  const list = selectedJob.value?.gaps || [];
  return [...list].sort((left, right) => (right.weight ?? 0) - (left.weight ?? 0));
});

function formatRequirement(row) {
  if (row.text?.trim()) return row.text;
  return row.requirementId || '—';
}

function verdictLabel(verdict) {
  if (verdict === 'hit') return '命中';
  if (verdict === 'partial') return '部分命中';
  return '未命中';
}

// 图上的分数只显示一位小数；数据本身不动。
function formatScore(value) {
  const number = Number(value ?? 0);
  return Number.isInteger(number) ? String(number) : number.toFixed(1);
}

function formatWeight(value) {
  return `${Math.round(Number(value ?? 0) * 100)}%`;
}

function formatContribution(value) {
  return Number(value ?? 0).toFixed(3);
}

function syncWeightsFromMatch() {
  const dimensionWeights =
    props.match?.weights?.dimensionWeights &&
    typeof props.match.weights.dimensionWeights === 'object'
      ? props.match.weights.dimensionWeights
      : {};
  defaultWeights.value = { ...dimensionWeights };
  weightEntries.value = Object.entries(dimensionWeights).map(([key, value]) => ({
    key,
    value: Math.round(Number(value) * 100),
  }));
}

async function handleWeightChange() {
  if (!props.resumeId) return;
  const dimensionWeights = weightEntries.value.reduce((map, entry) => {
    map[entry.key] = entry.value / 100;
    return map;
  }, {});

  const res = await recomputeMatch(props.resumeId, dimensionWeights);

  if (!res?.success || !res.data?.match) return;

  recomputeMeta.value = {
    modelCalls: res.data.modelCalls ?? 0,
    elapsedMs: res.data.elapsedMs ?? 0,
  };
  emit('update:match', res.data.match);
}

function resetWeights() {
  weightEntries.value = Object.entries(defaultWeights.value).map(([key, value]) => ({
    key,
    value: Math.round(Number(value) * 100),
  }));
  void handleWeightChange();
}

function renderBarChart() {
  if (!barRef.value) return;
  if (!barChart) barChart = echarts.init(barRef.value);

  const sortedJobs = [...topJobs.value].reverse();

  const barColor = (job) => {
    if (job.disqualified) return 'rgba(248, 113, 113, 0.55)';
    if (job.jobId !== selectedJobId.value) return 'rgba(124, 140, 255, 0.32)';
    return new echarts.graphic.LinearGradient(0, 0, 1, 0, [
      { offset: 0, color: '#7c8cff' },
      { offset: 1, color: '#5eead4' },
    ]);
  };

  barChart.setOption({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(255, 255, 255, 0.04)' } },
      backgroundColor: '#1c212c',
      borderColor: 'rgba(255, 255, 255, 0.14)',
      textStyle: { color: '#e9ebf2', fontSize: 12 },
    },
    grid: { left: 8, right: 56, top: 8, bottom: 8, containLabel: true },
    xAxis: {
      type: 'value',
      max: 100,
      axisLabel: { color: '#5b6377', fontSize: 11 },
      splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.06)' } },
    },
    yAxis: {
      type: 'category',
      data: sortedJobs.map((job) => {
        const mark = job.disqualified ? ' ⚠' : '';
        return `${job.title} · ${job.company}${mark}`;
      }),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { width: 240, overflow: 'break', color: '#aab1c5', fontSize: 12 },
    },
    series: [{
      type: 'bar',
      data: sortedJobs.map((job) => ({
        value: job.total,
        jobId: job.jobId,
        itemStyle: { color: barColor(job), borderRadius: [0, 6, 6, 0] },
      })),
      barMaxWidth: 16,
      showBackground: true,
      backgroundStyle: { color: 'rgba(255, 255, 255, 0.03)', borderRadius: [0, 6, 6, 0] },
      label: {
        show: true,
        position: 'right',
        color: '#e9ebf2',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 12,
        formatter: (params) => formatScore(params.value),
      },
    }],
  });

  barChart.off('click');
  barChart.on('click', (params) => {
    const jobId = params.data?.jobId;
    if (!jobId) return;
    selectedJobId.value = jobId;
    const job = jobs.value.find((item) => item.jobId === jobId);
    if (job) {
      drawerJob.value = job;
      drawerVisible.value = true;
    }
    renderBarChart();
    renderGaugeChart();
  });
}

function renderGaugeChart() {
  if (!gaugeRef.value) return;
  if (!gaugeChart) gaugeChart = echarts.init(gaugeRef.value);

  const score = selectedJob.value?.total ?? 0;
  const disqualified = Boolean(selectedJob.value?.disqualified);
  gaugeChart.setOption({
    series: [{
      type: 'gauge',
      min: 0,
      max: 100,
      startAngle: 220,
      endAngle: -40,
      radius: '78%',
      center: ['50%', '54%'],
      progress: {
        show: true,
        width: 12,
        roundCap: true,
        itemStyle: {
          color: disqualified
            ? '#f87171'
            : new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: '#7c8cff' },
              { offset: 1, color: '#5eead4' },
            ]),
          shadowColor: disqualified ? 'rgba(248, 113, 113, 0.5)' : 'rgba(124, 140, 255, 0.55)',
          shadowBlur: 14,
        },
      },
      axisLine: { roundCap: true, lineStyle: { width: 12, color: [[1, 'rgba(255, 255, 255, 0.06)']] } },
      axisTick: { show: false },
      splitLine: { distance: -20, length: 5, lineStyle: { width: 1, color: 'rgba(255, 255, 255, 0.22)' } },
      axisLabel: { distance: -34, color: '#5b6377', fontSize: 10 },
      anchor: { show: false },
      pointer: { show: false },
      title: { offsetCenter: [0, '30%'], color: '#8b93a7', fontSize: 12 },
      detail: {
        valueAnimation: true,
        offsetCenter: [0, '-4%'],
        color: '#e9ebf2',
        fontSize: 44,
        fontWeight: 600,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        formatter: (value) => formatScore(value),
      },
      data: [{ value: score, name: '综合分' }],
    }],
  });
}

function handleResize() {
  barChart?.resize();
  gaugeChart?.resize();
}

watch(
  () => [props.match, props.loading],
  async () => {
    syncWeightsFromMatch();
    if (!selectedJobId.value && topJobs.value[0]?.jobId) {
      selectedJobId.value = topJobs.value[0].jobId;
    }
    if (props.loading) return;
    await nextTick();
    renderBarChart();
    renderGaugeChart();
  },
  { deep: true, immediate: true },
);

onMounted(() => window.addEventListener('resize', handleResize));
onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  barChart?.dispose();
  gaugeChart?.dispose();
  barChart = null;
  gaugeChart = null;
});
</script>

<style scoped>
.match-panel {
  background: var(--rs-surface);
  border: 1px solid var(--rs-border);
  border-radius: 16px;
  padding: 28px 32px;
  box-shadow: var(--rs-shadow);
  color: var(--rs-text);
}
.match-panel__header { margin-bottom: 20px; }
.match-panel__title { margin: 0; font-size: 18px; font-weight: 600; color: var(--rs-text); }
.match-panel__hint { margin: 6px 0 0; font-size: 13px; color: var(--rs-muted); }
.match-panel__degraded {
  margin: 0 0 12px;
  padding: 10px 14px;
  border-radius: 8px;
  background: rgba(251, 191, 36, 0.08);
  border: 1px solid rgba(251, 191, 36, 0.3);
  color: var(--rs-warn);
  font-size: 13px;
}
.match-panel__body { min-height: 320px; }
.match-panel__sub-title {
  margin: 0 0 14px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: var(--rs-muted);
}
.match-panel__weights {
  margin-bottom: 24px;
  padding: 20px 24px 16px;
  border: 1px solid var(--rs-border);
  border-radius: 12px;
  background: var(--rs-surface-2);
  --el-slider-main-bg-color: var(--rs-accent);
  --el-slider-runway-bg-color: rgba(255, 255, 255, 0.07);
  --el-slider-disabled-color: var(--rs-accent);
  --el-slider-height: 4px;
  --el-slider-button-size: 14px;
}
.match-panel__weights :deep(.el-slider__bar) {
  background: linear-gradient(90deg, var(--rs-accent), var(--rs-accent-2));
}
.match-panel__weights :deep(.el-slider__button) {
  border-color: var(--rs-accent-2);
  background: var(--rs-bg);
}
.match-panel__weight-row {
  display: grid;
  grid-template-columns: 96px 1fr 56px;
  gap: 16px;
  align-items: center;
  margin-bottom: 4px;
}
.match-panel__weight-label { font-size: 13px; color: var(--rs-text); }
.match-panel__weight-value {
  font-family: var(--rs-mono);
  font-size: 13px;
  color: var(--rs-text);
  text-align: right;
}
.match-panel__weight-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
.match-panel__recompute-meta { font-size: 12px; color: var(--rs-muted); }
.match-panel__static-note { margin: 12px 0 0; font-size: 12px; color: var(--rs-faint); }
.match-panel__charts {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(280px, 0.8fr);
  gap: 20px;
}
.match-panel__rank,
.match-panel__gauge {
  border: 1px solid var(--rs-border);
  border-radius: 12px;
  padding: 20px 24px;
  background: var(--rs-surface-2);
}
.match-panel__gauge {
  background:
    radial-gradient(260px 180px at 50% 62%, rgba(124, 140, 255, 0.12), transparent 70%),
    var(--rs-surface-2);
}
.match-panel__bar { width: 100%; height: 300px; }
.match-panel__selected {
  margin: 0;
  min-height: 40px;
  font-size: 14px;
  line-height: 1.45;
  color: var(--rs-text);
}
.match-panel__gauge-chart { width: 100%; height: 260px; }
.match-panel__gaps { margin-top: 28px; }
.match-panel__table {
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: var(--rs-surface-2);
  --el-table-row-hover-bg-color: var(--rs-surface-2);
  --el-table-border-color: var(--rs-border);
  --el-table-text-color: var(--rs-text);
  --el-table-header-text-color: var(--rs-muted);
  border: 1px solid var(--rs-border);
  border-radius: 12px;
  font-size: 13px;
}
.match-panel__table :deep(th.el-table__cell) {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
}
.match-panel__table :deep(.el-table__cell) { padding: 12px 0; }
.match-panel__table :deep(.el-table__inner-wrapper::before) { display: none; }
.match-panel__verdict {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  white-space: nowrap;
  color: var(--verdict-color);
  background: color-mix(in srgb, var(--verdict-color) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--verdict-color) 30%, transparent);
}
.match-panel__verdict::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}
.match-panel__verdict--hit { --verdict-color: #4ade80; }
.match-panel__verdict--partial { --verdict-color: #fbbf24; }
.match-panel__verdict--miss { --verdict-color: #f87171; }
.match-panel__drawer-meta { margin: 0 0 8px; color: var(--rs-muted); line-height: 1.6; }
.match-panel__disqualified-tag {
  margin-left: 8px;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(248, 113, 113, 0.12);
  border: 1px solid rgba(248, 113, 113, 0.3);
  color: #f87171;
  font-size: 12px;
}
.match-panel__item-card {
  padding: 16px 0;
  border-bottom: 1px solid var(--rs-border);
}
.match-panel__item-card:last-child { border-bottom: none; }
.match-panel__item-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
}
.match-panel__item-head strong { font-size: 14px; font-weight: 500; color: var(--rs-text); }
.match-panel__item-evidence,
.match-panel__item-reason,
.match-panel__item-meta {
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--rs-muted);
}
.match-panel__item-meta { color: var(--rs-faint); font-size: 12px; font-family: var(--rs-mono); }

@media (max-width: 960px) {
  .match-panel { padding: 20px; }
  .match-panel__charts { grid-template-columns: 1fr; }
}
</style>

<style>
.match-panel__drawer.el-drawer {
  --el-drawer-bg-color: var(--rs-surface);
  border-left: 1px solid var(--rs-border-strong);
}
.match-panel__drawer .el-drawer__header {
  margin-bottom: 0;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--rs-border);
  color: var(--rs-text);
}
.match-panel__drawer .el-drawer__title {
  font-size: 18px;
  font-weight: 600;
  color: var(--rs-text);
}
.match-panel__drawer .el-drawer__body {
  color: var(--rs-text);
}
</style>
