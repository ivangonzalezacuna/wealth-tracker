import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import type { BarSeriesOption, LineSeriesOption, PieSeriesOption } from 'echarts/charts';
import {
  AriaComponent,
  AxisPointerComponent,
  DataZoomComponent,
  GraphicComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  ToolboxComponent,
  TooltipComponent,
} from 'echarts/components';
import type {
  AriaComponentOption,
  AxisPointerComponentOption,
  DataZoomComponentOption,
  GraphicComponentOption,
  GridComponentOption,
  LegendComponentOption,
  MarkAreaComponentOption,
  MarkLineComponentOption,
  MarkPointComponentOption,
  ToolboxComponentOption,
  TooltipComponentOption,
} from 'echarts/components';
import { LabelLayout } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';
import localeDe from 'echarts/i18n/langDE-obj.js';
import localeEs from 'echarts/i18n/langES-obj.js';
import { lang } from '../../i18n';

echarts.use([
  LineChart,
  BarChart,
  PieChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  ToolboxComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkPointComponent,
  MarkAreaComponent,
  AxisPointerComponent,
  AriaComponent,
  GraphicComponent,
  LabelLayout,
  CanvasRenderer,
]);

// ECharts' own texts, such as the generated aria description; English is built in.
if (lang !== 'en') {
  const locale = structuredClone(lang === 'de' ? localeDe : localeEs) as unknown as {
    aria: { series: { multiple: { prefix: string } } };
  };
  // ECharts' German series count reads as a literal mistranslation.
  if (lang === 'de') locale.aria.series.multiple.prefix = '. Es enthält {seriesCount} Datenreihen.';
  echarts.registerLocale(
    lang.toUpperCase(),
    locale as unknown as Parameters<typeof echarts.registerLocale>[1],
  );
}

export type ChartOption = echarts.ComposeOption<
  | LineSeriesOption
  | BarSeriesOption
  | PieSeriesOption
  | GridComponentOption
  | LegendComponentOption
  | TooltipComponentOption
  | ToolboxComponentOption
  | DataZoomComponentOption
  | MarkLineComponentOption
  | MarkPointComponentOption
  | MarkAreaComponentOption
  | AxisPointerComponentOption
  | AriaComponentOption
  | GraphicComponentOption
>;

export type { LineSeriesOption, BarSeriesOption, PieSeriesOption };
export type ChartInstance = echarts.ECharts;
export { echarts };
