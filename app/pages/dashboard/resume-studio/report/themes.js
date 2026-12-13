// 报告页的可选外观。
//
// 线上的报告页不带外观，用各组件自己的样式（原样）。静态导出页可以给每份报告指定一个外观
// （window.__RESUME_STUDIO_STATIC__.theme），这时页面根节点和抽屉会带上下面这些 class，
// 颜色、圆角、字体和版式都由 themes.css 接管。
//
// 颜色只在 themes.css 里写一遍：图表要用颜色时，从节点上把 CSS 变量读出来（readPalette）。

import { staticInfo } from './data-source.js';

/** 每个外观在版式上的不同之处，对应 themes.css 里的 rs-l-* 规则。 */
const LAYOUTS = {
  midnight: [],
  paper: ['rs-l-header-center', 'rs-l-trace-last'],
  emerald: ['rs-l-sidebar-left'],
  navy: ['rs-l-header-band', 'rs-l-radar-right'],
  sunset: ['rs-l-progress-flat', 'rs-l-gauge-left'],
  graphite: ['rs-l-trace-last', 'rs-l-radar-right', 'rs-l-gauge-left'],
  mint: ['rs-l-header-center', 'rs-l-sidebar-right'],
  violet: ['rs-l-header-band', 'rs-l-progress-flat', 'rs-l-trace-last'],
};

const requested = staticInfo?.theme;

/** 当前外观的名字；没有指定或不认识时为空。 */
export const themeName = requested && LAYOUTS[requested] ? requested : '';
export const themed = Boolean(themeName);

/** 带颜色变量的 class：页面根节点、抽屉、静态页外壳都用它。 */
export const themeClass = themed ? `rs-themed rs-theme-${themeName}` : '';

/** 报告页根节点的 class：颜色加版式。 */
export const pageClasses = themed ? [themeClass, ...LAYOUTS[themeName]] : [];

/** 抽屉的 class。 */
export const drawerClass = themed ? `rs-themed-drawer ${themeClass}` : '';

/** 从节点上读出当前外观的颜色，给图表用。 */
export function readPalette(element) {
  const style = getComputedStyle(element);
  const read = (name) => style.getPropertyValue(name).trim();
  return {
    accent: read('--rs-accent'),
    accent2: read('--rs-accent-2'),
    text: read('--rs-text'),
    muted: read('--rs-muted'),
    faint: read('--rs-faint'),
    ink: read('--rs-ink'),
    bad: read('--rs-bad'),
    tooltip: read('--rs-surface-3'),
    mono: read('--rs-mono'),
  };
}

/** 给 #rrggbb 的颜色加上透明度。 */
export function alpha(hex, opacity) {
  const value = hex.replace('#', '');
  const channel = (index) => parseInt(value.slice(index, index + 2), 16);
  return `rgba(${channel(0)}, ${channel(2)}, ${channel(4)}, ${opacity})`;
}

/**
 * 把外观的图表配置叠到原配置上：对象逐项合并，数组按位置合并，其余直接替换。
 * 先合并再一次性交给图表，比分两次 setOption 可靠。
 */
export function mergeLook(option, look) {
  if (Array.isArray(option) && Array.isArray(look)) {
    return option.map((item, index) => (index in look ? mergeLook(item, look[index]) : item));
  }
  if (isPlainObject(option) && isPlainObject(look)) {
    const merged = { ...option };
    Object.keys(look).forEach((key) => {
      merged[key] = key in option ? mergeLook(option[key], look[key]) : look[key];
    });
    return merged;
  }
  return look;
}

function isPlainObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]';
}
