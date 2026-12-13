<template>
  <div class="report-page">
    <header class="report-page__header">
      <div class="report-page__info">
        <p class="report-page__eyebrow">Resume Studio</p>
        <h1 class="report-page__title">分析报告</h1>
        <dl class="report-page__meta">
          <div class="report-page__meta-item">
            <dt>文件名</dt>
            <dd>{{ resumeMeta.fileName || '—' }}</dd>
          </div>
          <div class="report-page__meta-item">
            <dt>上传时间</dt>
            <dd>{{ resumeMeta.uploadedAt || '—' }}</dd>
          </div>
          <div class="report-page__meta-item">
            <dt>状态</dt>
            <dd>
              <span class="report-page__status" :class="`report-page__status--${statusTone}`">
                {{ statusLabel }}
              </span>
            </dd>
          </div>
          <div v-if="analyzeMeta.cand_name" class="report-page__meta-item">
            <dt>姓名</dt>
            <dd>{{ analyzeMeta.cand_name }}</dd>
          </div>
          <div v-if="analyzeMeta.email" class="report-page__meta-item">
            <dt>邮箱</dt>
            <dd>{{ analyzeMeta.email }}</dd>
          </div>
          <div v-if="analyzeMeta.last_company" class="report-page__meta-item">
            <dt>最近公司</dt>
            <dd>{{ analyzeMeta.last_company }}</dd>
          </div>
          <div
            v-if="analyzeMeta.skill_count !== null && analyzeMeta.skill_count !== undefined"
            class="report-page__meta-item"
          >
            <dt>技能数</dt>
            <dd>{{ analyzeMeta.skill_count }}</dd>
          </div>
        </dl>
        <p v-if="analyzeMeta.error" class="report-page__error">{{ analyzeMeta.error }}</p>
      </div>

      <div v-if="!isStatic" class="report-page__actions">
        <el-button
          type="primary"
          :loading="isAnalyzing"
          :disabled="isAnalyzing || !resumeId"
          @click="runAnalyze"
        >
          {{ isAnalyzing ? '分析中' : '分析' }}
        </el-button>
      </div>
    </header>

    <section v-if="progressSteps.length" class="report-page__progress">
      <div class="report-page__progress-grid">
        <article class="report-page__progress-cell" :class="progressClass(resumeStep)">
          <h3>读简历</h3>
          <p><i class="report-page__progress-dot"></i>{{ stepStatusText(resumeStep) }}</p>
          <small>{{ formatDuration(resumeStep) }}</small>
        </article>

        <div
          class="report-page__progress-parallel"
          :class="{ 'report-page__progress-parallel--overlap': parallelHighlight }"
        >
          <article class="report-page__progress-cell" :class="progressClass(profileStep)">
            <h3>画像</h3>
            <p><i class="report-page__progress-dot"></i>{{ stepStatusText(profileStep) }}</p>
            <small>{{ formatDuration(profileStep) }}</small>
          </article>
          <span class="report-page__parallel-divider">‖</span>
          <article class="report-page__progress-cell" :class="progressClass(matchStep)">
            <h3>匹配</h3>
            <p><i class="report-page__progress-dot"></i>{{ stepStatusText(matchStep) }}</p>
            <small>{{ formatDuration(matchStep) }}</small>
          </article>
        </div>

        <article class="report-page__progress-cell" :class="progressClass(assembleStep)">
          <h3>汇总</h3>
          <p><i class="report-page__progress-dot"></i>{{ stepStatusText(assembleStep) }}</p>
          <small>{{ formatDuration(assembleStep) }}</small>
        </article>
      </div>
    </section>

    <section class="report-page__trace">
      <header class="report-page__trace-header">
        <div>
          <h2>步骤明细</h2>
          <p class="report-page__trace-hint">队长与每个 worker 走过的每一步 · 缩进的是被派出去的 worker</p>
        </div>
        <span v-if="analyzeRunId" class="report-page__trace-run">runId: {{ analyzeRunId }}</span>
      </header>
      <p v-if="analyzeMeta.error" class="report-page__trace-error">{{ analyzeMeta.error }}</p>
      <p v-if="!traceRows.length" class="report-page__trace-empty">
        点分析之后，这里按时间列出队长和每个 worker 的 step。
      </p>
      <ul v-else class="report-page__trace-list">
        <li
          v-for="(row, index) in traceRows"
          :key="`${row.type}-${row.name}-${index}`"
          class="report-page__trace-row"
          :class="traceRowClass(row)"
          :style="{ marginLeft: `${row.depth * 28}px` }"
        >
          <div class="report-page__trace-main">
            <span class="report-page__trace-tag">{{ row.type }}</span>
            <span class="report-page__trace-agent">{{ row.agent }}</span>
            <span v-if="row.name" class="report-page__trace-name">{{ row.name }}</span>
            <span v-if="row.status" class="report-page__trace-status">{{ row.status }}</span>
            <button
              v-if="row.detail"
              type="button"
              class="report-page__trace-toggle"
              @click="toggleTraceRow(index)"
            >
              {{ expandedTraceRows.has(index) ? '收起' : '展开' }}
            </button>
          </div>
          <pre
            v-if="row.detail && expandedTraceRows.has(index) && row.detailKind === 'json'"
            class="report-page__trace-detail report-page__trace-detail--json"
          >{{ row.detail }}</pre>
          <p
            v-else-if="row.detail && expandedTraceRows.has(index)"
            class="report-page__trace-detail"
          >
            {{ row.detail }}
          </p>
        </li>
      </ul>
    </section>

    <ProfilePanel
      class="report-page__section"
      :profile="profileData"
      :loading="profilePanelLoading"
      :degraded-reason="profileDegradedReason"
    />

    <MatchPanel
      class="report-page__section"
      :match="matchData"
      :loading="matchPanelLoading"
      :resume-id="resumeId"
      :degraded-reason="matchDegradedReason"
      @update:match="handleMatchUpdate"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useRoute } from 'vue-router';
import ProfilePanel from './profile-panel.vue';
import MatchPanel from './match-panel.vue';
import {
  isStatic,
  staticInfo,
  fetchResume,
  fetchAnalyzeStatus,
  startAnalyze,
} from './data-source.js';

const route = useRoute();

const emptyProfile = {
  dimensions: [],
  strengths: [],
  weaknesses: [],
  skills: [],
};

const emptyMatch = {
  jobs: [],
  weights: {},
};

const profileData = ref(structuredClone(emptyProfile));
const matchData = ref(structuredClone(emptyMatch));
const resumeMeta = ref({ fileName: '', uploadedAt: '', status: '' });
const analyzeMeta = ref({
  cand_name: null,
  email: null,
  last_company: null,
  skill_count: null,
  error: null,
});
const progressSteps = ref([]);
const traceRows = ref([]);
const analyzeRunId = ref('');
const analyzeStatus = ref('');
const degraded = ref([]);
const reportLoading = ref(false);
const analyzeTriggered = ref(false);
const expandedTraceRows = ref(new Set());
const pollTimer = ref(null);
const durationTick = ref(Date.now());
const durationTimer = ref(null);

// 静态导出页只有一份报告，编号由导出时写定，不看地址。
const resumeId = computed(() =>
  isStatic ? String(staticInfo.resumeId || '') : String(route.query.resumeId || ''),
);
const isAnalyzing = computed(() => analyzeStatus.value === 'parsing');

const statusLabel = computed(() => {
  const map = {
    uploaded: '已上传',
    parsing: '分析中',
    parsed: '已解析',
    failed: '失败',
  };
  return map[analyzeStatus.value] || analyzeStatus.value || resumeMeta.value.status || '—';
});

// 状态徽标的颜色。状态有时是代号（parsed），有时已经是简历表里的中文（已解析）。
const statusTone = computed(() => {
  const tones = {
    parsed: 'parsed',
    已解析: 'parsed',
    parsing: 'parsing',
    分析中: 'parsing',
    failed: 'failed',
    失败: 'failed',
  };
  return tones[analyzeStatus.value] || 'idle';
});

const resumeStep = computed(() => progressSteps.value.find((step) => step.key === 'resume'));
const profileStep = computed(() => progressSteps.value.find((step) => step.key === 'profile'));
const matchStep = computed(() => progressSteps.value.find((step) => step.key === 'match'));
const assembleStep = computed(() => progressSteps.value.find((step) => step.key === 'assemble'));

const parallelOverlap = computed(() => {
  const assemble = assembleStep.value;
  if (!assemble || assemble.status === 'done' || assemble.status === 'failed') {
    return false;
  }
  const middleStarted = (step) => step && step.status !== 'pending';
  return middleStarted(profileStep.value) || middleStarted(matchStep.value);
});

const parallelHighlight = computed(() => {
  if (assembleStep.value?.status === 'done' || assembleStep.value?.status === 'failed') {
    return false;
  }
  const profileActive =
    profileStep.value?.status === 'running' || profileStep.value?.status === 'done';
  const matchActive =
    matchStep.value?.status === 'running' || matchStep.value?.status === 'done';
  return profileActive || matchActive || parallelOverlap.value;
});

const profileDegradedReason = computed(() => {
  const item = degraded.value.find((row) => row.key === 'profile');
  return item?.reason || '';
});

const matchDegradedReason = computed(() => {
  const item = degraded.value.find((row) => row.key === 'match');
  return item?.reason || '';
});

function isTerminalAnalyzeStatus(status) {
  return status === 'parsed' || status === 'failed';
}

function stepBlocksPanelLoading(step) {
  if (!step) return false;
  return step.status === 'pending' || step.status === 'running';
}

const profilePanelLoading = computed(() => {
  if (profileData.value.dimensions?.length) return false;
  if (profileDegradedReason.value) return false;
  if (profileStep.value?.status === 'failed') return false;
  if (isTerminalAnalyzeStatus(analyzeStatus.value)) return false;
  if (profileStep.value?.status === 'done') return false;
  return (
    analyzeTriggered.value &&
    (analyzeStatus.value === 'parsing' || stepBlocksPanelLoading(profileStep.value))
  );
});

const matchPanelLoading = computed(() => {
  if (matchData.value.jobs?.length) return false;
  if (matchDegradedReason.value) return false;
  if (matchStep.value?.status === 'failed') return false;
  if (isTerminalAnalyzeStatus(analyzeStatus.value)) return false;
  if (matchStep.value?.status === 'done') return false;
  return (
    analyzeTriggered.value &&
    (analyzeStatus.value === 'parsing' || stepBlocksPanelLoading(matchStep.value))
  );
});

function progressClass(step) {
  if (!step) return '';
  return `report-page__progress-cell--${step.status}`;
}

function stepStatusText(step) {
  if (!step) return '等待中';
  const map = {
    pending: '等待中',
    running: '进行中',
    done: '已完成',
    failed: '失败',
  };
  return map[step.status] || step.status;
}

function formatDuration(step) {
  if (!step?.startedAt) return '—';
  const end =
    step.endedAt ??
    (step.status === 'running' ? durationTick.value : step.startedAt);
  const ms = Math.max(end - step.startedAt, 0);
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function startDurationTick() {
  stopDurationTick();
  durationTimer.value = window.setInterval(() => {
    durationTick.value = Date.now();
  }, 200);
}

function stopDurationTick() {
  if (durationTimer.value) {
    window.clearInterval(durationTimer.value);
    durationTimer.value = null;
  }
}

function traceRowClass(row) {
  const classes = [`report-page__trace-row--${row.type}`];
  if (row.depth > 0) classes.push('report-page__trace-row--child');
  if (row.status === 'failed') classes.push('report-page__trace-row--failed');
  return classes;
}

function toggleTraceRow(index) {
  const next = new Set(expandedTraceRows.value);
  if (next.has(index)) {
    next.delete(index);
  } else {
    next.add(index);
  }
  expandedTraceRows.value = next;
}

function normalizeProfile(profile) {
  if (!profile || typeof profile !== 'object') return structuredClone(emptyProfile);
  return {
    dimensions: Array.isArray(profile.dimensions) ? profile.dimensions : [],
    strengths: Array.isArray(profile.strengths) ? profile.strengths : [],
    weaknesses: Array.isArray(profile.weaknesses) ? profile.weaknesses : [],
    skills: Array.isArray(profile.skills) ? profile.skills : [],
  };
}

function normalizeMatch(match) {
  if (!match || typeof match !== 'object') return structuredClone(emptyMatch);
  return {
    jobs: Array.isArray(match.jobs) ? match.jobs : [],
    weights: match.weights && typeof match.weights === 'object' ? match.weights : {},
  };
}

function updateReportLoading(data) {
  if (!analyzeTriggered.value) return;

  if (data?.profile?.dimensions?.length && data?.match?.jobs?.length) {
    reportLoading.value = false;
    return;
  }
  if (data?.status === 'failed' || progressSteps.value.some((step) => step.status === 'failed')) {
    reportLoading.value = false;
    return;
  }
  if (data?.status === 'parsed') {
    reportLoading.value = false;
    return;
  }
  const assemble = progressSteps.value.find((step) => step.key === 'assemble');
  if (assemble?.status === 'done' || assemble?.status === 'failed') {
    reportLoading.value = false;
    return;
  }
  if (data?.status === 'parsing') {
    reportLoading.value = true;
  }
}

function applyAnalyzePayload(data) {
  analyzeStatus.value = data?.status || '';
  progressSteps.value = Array.isArray(data?.steps) ? data.steps : [];
  traceRows.value = Array.isArray(data?.trace) ? data.trace : [];
  analyzeRunId.value = data?.runId || '';
  degraded.value = Array.isArray(data?.degraded) ? data.degraded : [];
  analyzeMeta.value = {
    cand_name: data?.cand_name ?? null,
    email: data?.email ?? null,
    last_company: data?.last_company ?? null,
    skill_count: data?.skill_count ?? null,
    error: data?.error ?? null,
  };
  if (data?.profile) profileData.value = normalizeProfile(data.profile);
  if (data?.match) matchData.value = normalizeMatch(data.match);
  updateReportLoading(data);
}

function shouldKeepPolling(data) {
  return data?.status === 'parsing';
}

async function loadResumeMeta() {
  if (!resumeId.value) return;

  const res = await fetchResume(resumeId.value);

  if (res?.success && res.data) {
    resumeMeta.value = {
      fileName: res.data.fileName || '',
      uploadedAt: res.data.uploadedAt || '',
      status: res.data.status || '',
    };
    analyzeStatus.value = res.data.status || '';
  }
}

async function pollAnalyzeStatus() {
  if (!resumeId.value) return;

  const res = await fetchAnalyzeStatus(resumeId.value);

  if (!res?.success || !res.data) return;

  applyAnalyzePayload(res.data);

  if (!shouldKeepPolling(res.data)) {
    stopPolling();
    stopDurationTick();
    if (res.data.status === 'parsed') {
      await loadResumeMeta();
    }
  } else {
    startDurationTick();
  }
}

function startPolling() {
  stopPolling();
  pollTimer.value = window.setInterval(() => {
    void pollAnalyzeStatus();
  }, 1000);
}

function stopPolling() {
  if (pollTimer.value) {
    window.clearInterval(pollTimer.value);
    pollTimer.value = null;
  }
}

async function runAnalyze() {
  if (!resumeId.value || isAnalyzing.value) return;

  const res = await startAnalyze(resumeId.value);

  if (!res?.success) return;

  analyzeTriggered.value = true;
  reportLoading.value = true;
  analyzeStatus.value = res.data?.status || 'parsing';
  progressSteps.value = Array.isArray(res.data?.steps) ? res.data.steps : [];
  traceRows.value = [];
  expandedTraceRows.value = new Set();
  analyzeMeta.value.error = null;
  startDurationTick();
  startPolling();
  await pollAnalyzeStatus();
}

function handleMatchUpdate(match) {
  matchData.value = normalizeMatch(match);
}

onMounted(async () => {
  await loadResumeMeta();
  await pollAnalyzeStatus();
  if (analyzeStatus.value === 'parsing') {
    analyzeTriggered.value = true;
    reportLoading.value = true;
    startDurationTick();
    startPolling();
  }
});

onBeforeUnmount(() => {
  stopPolling();
  stopDurationTick();
});
</script>

<style scoped>
.report-page {
  position: relative;
  min-height: 100%;
  padding: 28px 32px 56px;
  color: var(--rs-text);
  background:
    radial-gradient(1100px 420px at 12% -8%, rgba(124, 140, 255, 0.16), transparent 62%),
    radial-gradient(900px 380px at 96% 0%, rgba(94, 234, 212, 0.09), transparent 60%),
    var(--rs-bg);
  font-feature-settings: 'tnum';
}

.report-page > * {
  max-width: 1240px;
  margin-left: auto;
  margin-right: auto;
}

/* 四块内容共用的卡片外观 */
.report-page__header,
.report-page__progress,
.report-page__trace {
  border-radius: 16px;
  border: 1px solid var(--rs-border);
  background: var(--rs-surface);
  box-shadow: var(--rs-shadow);
}

/* ---------- 抬头 ---------- */
.report-page__header {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: flex-start;
  padding: 28px 32px;
  background:
    linear-gradient(135deg, rgba(124, 140, 255, 0.1), rgba(124, 140, 255, 0) 46%),
    var(--rs-surface);
}

.report-page__info {
  min-width: 0;
}

.report-page__eyebrow {
  margin: 0 0 10px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--rs-accent);
}

.report-page__title {
  margin: 0 0 22px;
  font-size: 30px;
  font-weight: 650;
  letter-spacing: 0.02em;
  line-height: 1.2;
  color: var(--rs-text);
}

.report-page__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 18px 40px;
  margin: 0;
}

.report-page__meta-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.report-page__meta-item dt {
  margin: 0;
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--rs-faint);
}

.report-page__meta-item dd {
  margin: 0;
  font-size: 14px;
  color: var(--rs-text);
  white-space: pre-line;
  word-break: break-all;
}

.report-page__status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--rs-muted);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid var(--rs-border);
}

.report-page__status::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.report-page__status--parsed {
  color: var(--rs-good);
  background: rgba(74, 222, 128, 0.1);
  border-color: rgba(74, 222, 128, 0.28);
}

.report-page__status--parsing {
  color: var(--rs-accent);
  background: rgba(124, 140, 255, 0.12);
  border-color: rgba(124, 140, 255, 0.32);
}

.report-page__status--failed {
  color: var(--rs-bad);
  background: rgba(248, 113, 113, 0.1);
  border-color: rgba(248, 113, 113, 0.3);
}

.report-page__error {
  margin: 16px 0 0;
  color: var(--rs-bad);
  font-size: 14px;
}

.report-page__actions {
  flex-shrink: 0;
}

/* ---------- 进度 ---------- */
.report-page__progress {
  margin-top: 20px;
  padding: 20px 24px;
}

.report-page__progress-grid {
  display: grid;
  grid-template-columns: 1fr 2.2fr 1fr;
  gap: 28px;
  align-items: stretch;
}

.report-page__progress-parallel {
  position: relative;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 12px;
  align-items: stretch;
  border-radius: 14px;
  transition: box-shadow 0.3s, background 0.3s;
}

/* 三段之间的连接线 */
.report-page__progress-parallel::before,
.report-page__progress-parallel::after {
  content: '';
  position: absolute;
  top: 50%;
  width: 28px;
  height: 1px;
  background: linear-gradient(90deg, var(--rs-border-strong), var(--rs-accent));
  opacity: 0.7;
}

.report-page__progress-parallel::before { left: -28px; }
.report-page__progress-parallel::after { right: -28px; transform: scaleX(-1); }

.report-page__progress-parallel--overlap {
  box-shadow: 0 0 0 1px rgba(124, 140, 255, 0.45), 0 0 32px rgba(124, 140, 255, 0.18);
  background: rgba(124, 140, 255, 0.06);
  padding: 8px;
}

.report-page__parallel-divider {
  display: flex;
  align-items: center;
  color: var(--rs-accent);
  font-size: 16px;
  font-weight: 700;
  opacity: 0.8;
}

.report-page__progress-cell {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--rs-border);
  border-radius: 12px;
  padding: 16px 18px;
  background: var(--rs-surface-2);
  transition: border-color 0.3s, background 0.3s;
}

.report-page__progress-cell::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 2px;
  background: var(--rs-border-strong);
}

.report-page__progress-cell h3 {
  margin: 0 0 10px;
  font-size: 15px;
  font-weight: 600;
  color: var(--rs-text);
}

.report-page__progress-cell p {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 12px;
  color: var(--rs-muted);
}

.report-page__progress-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--rs-faint);
}

.report-page__progress-cell small {
  display: block;
  margin-top: 12px;
  font-family: var(--rs-mono);
  font-size: 20px;
  font-weight: 500;
  color: var(--rs-text);
}

.report-page__progress-cell--pending small {
  color: var(--rs-faint);
}

.report-page__progress-cell--running {
  border-color: rgba(124, 140, 255, 0.45);
  background: rgba(124, 140, 255, 0.08);
}

.report-page__progress-cell--running::before {
  background: linear-gradient(90deg, transparent, var(--rs-accent), transparent);
  background-size: 200% 100%;
  animation: report-page-sweep 1.4s linear infinite;
}

.report-page__progress-cell--running .report-page__progress-dot {
  background: var(--rs-accent);
  box-shadow: 0 0 0 4px rgba(124, 140, 255, 0.2);
}

.report-page__progress-cell--done::before {
  background: linear-gradient(90deg, var(--rs-accent), var(--rs-accent-2));
}

.report-page__progress-cell--done .report-page__progress-dot {
  background: var(--rs-good);
}

.report-page__progress-cell--failed {
  border-color: rgba(248, 113, 113, 0.4);
  background: rgba(248, 113, 113, 0.07);
}

.report-page__progress-cell--failed::before,
.report-page__progress-cell--failed .report-page__progress-dot {
  background: var(--rs-bad);
}

@keyframes report-page-sweep {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

/* ---------- 步骤明细 ---------- */
.report-page__trace {
  margin-top: 20px;
  padding: 24px 28px;
  min-height: 240px;
}

.report-page__trace-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 12px;
  margin-bottom: 18px;
}

.report-page__trace-header h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--rs-text);
}

.report-page__trace-hint {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--rs-muted);
}

.report-page__trace-run {
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--rs-border);
  background: var(--rs-surface-2);
  font-size: 12px;
  color: var(--rs-muted);
  font-family: var(--rs-mono);
  white-space: nowrap;
}

.report-page__trace-error {
  margin: 0 0 12px;
  color: var(--rs-bad);
  font-size: 14px;
}

.report-page__trace-empty {
  margin: 0;
  padding: 48px 0;
  text-align: center;
  color: var(--rs-muted);
  font-size: 14px;
}

.report-page__trace-list {
  margin: 0;
  padding: 0 6px 0 0;
  list-style: none;
  max-height: 420px;
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--rs-border-strong) transparent;
}

.report-page__trace-row {
  --row-color: var(--rs-faint);
  margin-bottom: 6px;
  padding: 9px 14px;
  border: 1px solid var(--rs-border);
  border-left: 2px solid var(--row-color);
  border-radius: 8px;
  background: var(--rs-surface-2);
  transition: background 0.2s, border-color 0.2s;
}

.report-page__trace-row:hover {
  background: var(--rs-surface-3);
}

.report-page__trace-row--child {
  background: transparent;
}

.report-page__trace-row--plan { --row-color: #7c8cff; }
.report-page__trace-row--tool { --row-color: #4ade80; }
.report-page__trace-row--skill { --row-color: #c084fc; }
.report-page__trace-row--observe { --row-color: #fbbf24; }
.report-page__trace-row--delegation { --row-color: #38bdf8; }
.report-page__trace-row--final { --row-color: #5eead4; }

.report-page__trace-row--failed {
  --row-color: var(--rs-bad);
  background: rgba(248, 113, 113, 0.08);
  border-color: rgba(248, 113, 113, 0.3);
}

.report-page__trace-main {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  font-size: 13px;
}

.report-page__trace-tag {
  min-width: 88px;
  padding: 2px 6px;
  border-radius: 4px;
  text-align: center;
  font-family: var(--rs-mono);
  font-size: 11px;
  letter-spacing: 0.04em;
  color: var(--row-color);
  background: color-mix(in srgb, var(--row-color) 14%, transparent);
}

.report-page__trace-agent {
  color: var(--rs-text);
}

.report-page__trace-name {
  font-family: var(--rs-mono);
  font-size: 12px;
  color: var(--rs-muted);
}

.report-page__trace-status {
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  color: var(--rs-good);
  background: rgba(74, 222, 128, 0.1);
}

.report-page__trace-row--failed .report-page__trace-status {
  color: var(--rs-bad);
  background: rgba(248, 113, 113, 0.12);
}

.report-page__trace-toggle {
  margin-left: auto;
  padding: 2px 8px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--rs-accent);
  cursor: pointer;
  font-size: 12px;
}

.report-page__trace-toggle:hover {
  background: rgba(124, 140, 255, 0.12);
}

.report-page__trace-detail {
  margin: 10px 0 2px;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid var(--rs-border);
  background: var(--rs-bg);
  font-size: 13px;
  line-height: 1.6;
  color: var(--rs-muted);
  white-space: pre-wrap;
  word-break: break-word;
}

.report-page__trace-detail--json {
  font-family: var(--rs-mono);
  font-size: 12px;
  color: #b8c0d9;
  overflow: visible;
}

.report-page__section {
  margin-top: 20px;
}

@media (max-width: 960px) {
  .report-page {
    padding: 16px;
  }

  .report-page__progress-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }

  .report-page__progress-parallel::before,
  .report-page__progress-parallel::after {
    display: none;
  }
}
</style>

<style>
/* 报告页的色板。抽屉是挂在 body 下面的，所以也写在这里。 */
.report-page,
.profile-panel__drawer,
.match-panel__drawer {
  --rs-bg: #0a0c11;
  --rs-surface: #11141b;
  --rs-surface-2: #161a23;
  --rs-surface-3: #1c212c;
  --rs-border: rgba(255, 255, 255, 0.07);
  --rs-border-strong: rgba(255, 255, 255, 0.14);
  --rs-text: #e9ebf2;
  --rs-muted: #8b93a7;
  --rs-faint: #5b6377;
  --rs-accent: #7c8cff;
  --rs-accent-2: #5eead4;
  --rs-good: #4ade80;
  --rs-warn: #fbbf24;
  --rs-bad: #f87171;
  --rs-shadow: 0 1px 0 rgba(255, 255, 255, 0.03) inset, 0 18px 40px -24px rgba(0, 0, 0, 0.7);
  --rs-mono: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace;
}
</style>
