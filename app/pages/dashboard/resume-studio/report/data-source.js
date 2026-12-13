// 报告页的数据从哪来。
//
// 线上：问服务端接口。
// 静态导出页（scripts/export-report.js）：没有服务端，页面会先写好
// `window.__RESUME_STUDIO_STATIC__`，同样的数据改从页面旁边的 `report.json` 读。

import $curl from '$elpisCommon/curl.js';

const exported = typeof window !== 'undefined' ? window.__RESUME_STUDIO_STATIC__ : undefined;

/** 静态导出页上为 true。那里不能发起分析，也不能重算。 */
export const isStatic = Boolean(exported);

/** 导出时写给页面的信息：`{ resumeId, indexUrl? }`。线上为 null。 */
export const staticInfo = exported || null;

let reportPromise = null;

function readReport() {
  if (!reportPromise) {
    reportPromise = fetch('report.json')
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
  }
  return reportPromise;
}

async function readReportPart(key) {
  const report = await readReport();
  return report?.[key] ? { success: true, data: report[key] } : { success: false };
}

/** 简历这一行：文件名、上传时间、状态。 */
export function fetchResume(resumeId) {
  if (isStatic) return readReportPart('resume');
  return $curl({
    method: 'get',
    url: '/api/resume',
    query: { id: resumeId },
    errorMessage: '加载简历失败',
  });
}

/** 分析做到哪了：四格进度、步骤明细、画像、匹配。 */
export function fetchAnalyzeStatus(resumeId) {
  if (isStatic) return readReportPart('analyze');
  return $curl({
    method: 'get',
    url: `/api/resume/${resumeId}/analyze`,
    errorMessage: false,
  });
}

/** 发起一次分析。静态导出页没有这个入口。 */
export function startAnalyze(resumeId) {
  if (isStatic) return Promise.resolve({ success: false });
  return $curl({
    method: 'post',
    url: `/api/resume/${resumeId}/analyze`,
    errorMessage: '启动分析失败',
  });
}

/** 按新的维度权重重算匹配。静态导出页没有这个入口。 */
export function recomputeMatch(resumeId, dimensionWeights) {
  if (isStatic) return Promise.resolve({ success: false });
  return $curl({
    method: 'post',
    url: `/api/resume/${resumeId}/match/recompute`,
    data: { dimensionWeights },
    errorMessage: '权重重算失败',
  });
}
