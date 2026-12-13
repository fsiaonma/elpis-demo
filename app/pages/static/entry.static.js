// 静态导出页的入口（scripts/export-report.js）：只有分析报告页本身，
// 没有外面那层后台，也不需要服务端。
//
// 地址放在 `#` 后面，导出的目录放到任何静态托管的任何路径下都能打开。
// 这里只用静态 import：导出时按「入口引用了哪些文件」来拷贝。

import { createApp } from 'vue';
import ElementPlus from 'element-plus';
import 'element-plus/theme-chalk/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import '$elpisPages/asserts/custom.css';
import { createRouter, createWebHashHistory } from 'vue-router';
import StaticApp from './static-app.vue';
import Report from '../dashboard/resume-studio/report/index.vue';

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: Report },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
});

const app = createApp(StaticApp);
app.use(ElementPlus);
app.use(router);
router.isReady().then(() => app.mount('#root'));
