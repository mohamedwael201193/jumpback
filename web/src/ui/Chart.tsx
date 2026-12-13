import { useEffect, useRef } from 'react';
import { ColorType, LineStyle, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
import { FRIDAY } from '../chain/friday';
import type { Point } from './useLive';

interface Props {
  series: Point[];
  height?: number;
  showStrikes?: boolean;
}

/**
 * The ladder chart. TradingView Lightweight Charts (TradingView's own library,
 * Apache-2.0), fed only by real Pyth prints. The four strikes of the open
 * ladder are drawn as price lines with their payout, and the settlement time is
 * marked on the time axis. Nothing is backfilled: the line starts when the
 * reader arrives and grows with the feed, which is the honest picture.
 */
/**
 * Bars on a grid set by the feed's own cadence.
 *
 * The app polls the feed every ten seconds and appends a point only when the
 * print's publish_time moves, so points arrive at the feed's own cadence: about
 * every fifteen seconds on devnet. The grid step is the median gap between the
 * prints actually recorded, not a guessed constant: every bar then carries a
 * real print at its real time, the axis stays proportional to time, and the
 * line joins consecutive prints. Where a real gap is more than twice the
 * median, the missing bars carry no value, so the line breaks there instead of
 * drawing a straight segment across a stretch where the feed printed nothing.
 */
type Bar = { time: UTCTimestamp; value?: number };
const MAX_BARS = 600;

function cadence(series: Point[]): number {
  const deltas: number[] = [];
  for (let i = 1; i < series.length; i++) {
    const d = series[i].time - series[i - 1].time;
    if (Number.isFinite(d) && d > 0) deltas.push(d);
  }
  if (!deltas.length) return 3;
  deltas.sort((a, b) => a - b);
  const mid = deltas[Math.floor(deltas.length / 2)];
  return Math.max(1, Math.min(60, Math.round(mid)));
}

function timeEven(series: Point[]): { data: Bar[]; step: number; prints: number } {
  const first = series[0]?.time;
  const last = series[series.length - 1]?.time;
  const printed = new Map<number, number>();
  series.forEach((p) => { if (Number.isFinite(p.value)) printed.set(p.time, p.value); });
  const step = cadence(series);
  if (!first || !last || last <= first) {
    return { data: series.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })), step, prints: series.length };
  }
  const out: Bar[] = [];
  const used = new Set<number>();
  for (let t = first; t <= last; t += step) {
    const v = printed.get(t);
    out.push(v === undefined ? { time: t as UTCTimestamp } : { time: t as UTCTimestamp, value: v });
    used.add(t);
  }
  if (!used.has(last)) {
    const v = printed.get(last);
    out.push(v === undefined ? { time: last as UTCTimestamp } : { time: last as UTCTimestamp, value: v });
    used.add(last);
  }
  printed.forEach((v, t) => {
    if (!used.has(t)) out.push({ time: t as UTCTimestamp, value: v });
  });
  out.sort((a, b) => (a.time as number) - (b.time as number));
  return { data: out.slice(-MAX_BARS), step, prints: printed.size };
}

/** A tick label is always a real UTC clock: seconds while the window is short. */
function label(t: number): string {
  const d = new Date(t * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export default function Chart({ series, height = 320, showStrikes = true }: Props) {
  const box = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const lineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const domainRef = useRef<{ minValue: number; maxValue: number }>({ minValue: 0, maxValue: 1 });
  const priceLineRef = useRef<ReturnType<ISeriesApi<'Line'>['createPriceLine']> | null>(null);
  // the printed time span, so the tick formatter can keep labels off the edges
  const spanRef = useRef<{ first: number; last: number }>({ first: 0, last: 0 });
  // The last tick time a label was drawn for, so a label can be dropped when the next one
  // would land on top of it. Reset whenever the data changes.
  const lastTickRef = useRef<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const chart = createChart(box.current, {
      autoSize: true,
      // Pin the chart's own locale: the library otherwise takes the browser's,
      // and a locale it cannot format throws inside the tick formatter, which
      // kills the plot before a single strike is drawn.
      localization: {
        locale: 'en-US',
        priceFormatter: (p: number) => p.toFixed(2),
        timeFormatter: (t: number) => {
          const d = new Date(t * 1000);
          const hh = String(d.getUTCHours()).padStart(2, '0');
          const mm = String(d.getUTCMinutes()).padStart(2, '0');
          const ss = String(d.getUTCSeconds()).padStart(2, '0');
          return `${hh}:${mm}:${ss}`;
        },
      },
      layout: {
        attributionLogo: false,
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#5c5545',
        fontFamily: "'JetBrains Mono Variable', ui-monospace, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(21,19,13,0.055)' },
        horzLines: { color: 'rgba(21,19,13,0.055)' },
      },
      // The axis sits on the left so the strike chips, which live on the right
      // edge of the plot, never sit on top of the tick labels.
      rightPriceScale: { visible: false, scaleMargins: { top: 0.16, bottom: 0.12 } },
      leftPriceScale: { visible: true, borderColor: 'rgba(21,19,13,0.12)', scaleMargins: { top: 0.16, bottom: 0.12 } },
      // Both edges fixed: the library then sets its own minimum bar spacing to
      // the plot width divided by the number of bars, so a window holding only
      // two or three prints still spans the whole plot instead of being centred
      // at half the width. rightOffset is 0 for the same reason: there is no
      // empty space to reserve when the last bar is the right edge.
      timeScale: {
        borderColor: 'rgba(21,19,13,0.12)',
        timeVisible: true,
        secondsVisible: true,
        rightOffset: 0,
        fixLeftEdge: true,
        fixRightEdge: true,
        // A tick label is drawn centred on its tick, so a label wider than half
        // the gap to the plot edge is cut in half. The label is always a real UTC
        // clock, never a bare mm:ss that could be read as minutes: seconds while the
        // window is short, minutes once it is longer than an hour, where seconds
        // would only be noise.
        tickMarkFormatter: (time: unknown) => {
          const t = Number(time);
          const { first, last } = spanRef.current;
          const span = Math.max(1, last - first);
          // Thin the ticks by the room there is for them: a label needs about 96px, so a
          // narrow plot keeps the first and the last and drops any tick that would land on
          // top of the one before it. A wide plot keeps every tick.
          const width = box.current?.clientWidth ?? 600;
          // Under half a minute of prints there is no room for two honest labels: any two
          // ticks are a second or two apart. One label, on the last print, and the caption
          // already says the line starts when you arrive.
          if (span < 20) return t === last ? label(t) : '';
          const minGap = Math.max(1, Math.round((span * 96) / Math.max(width, 1)));
          const prev = lastTickRef.current;
          if (prev !== null && t !== last && Math.abs(t - prev) < minGap) return '';
          lastTickRef.current = t;
          return label(t);
        },
      },
      crosshair: {
        mode: 1,
        vertLine: { color: 'rgba(21,19,13,0.35)', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#15130d' },
        horzLine: { color: 'rgba(21,19,13,0.35)', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#15130d' },
      },
      handleScale: { axisPressedMouseMove: false },
    });
    const line = chart.addLineSeries({
      color: '#15130d',
      lineWidth: 2,
      priceLineVisible: false,
      priceLineColor: '#15130d',
      priceLineStyle: LineStyle.Dotted,
      // The current print is drawn by the price line below, with its value on the
      // axis. Leaving the series' own last-value chip on puts a second chip for
      // the same number under the first one, which reads as a rendering fault.
      lastValueVisible: false,
      crosshairMarkerRadius: 3,
    });
    // The frame has to hold everything that is drawn: the base print, the four
    // strikes, the live print and the samples recorded so far. A domain built
    // from the ladder alone clipped the series out of the plot whenever the
    // live print fell below the lowest strike, which is what happened when SOL
    // dropped under $60 while the ladder was open. The range is kept in a ref
    // and recomputed on every data update below, so it follows the price.
    const strikes = FRIDAY.rungs.map((r) => r.strikeUsd);
    const base = FRIDAY.baseSolUsd;
    const fit = (values: number[]) => {
      const all = [base, ...strikes, ...values.filter((v) => Number.isFinite(v) && v > 0)];
      const lo = Math.min(...all);
      const hi = Math.max(...all);
      const pad = Math.max((hi - lo) * 0.12, hi * 0.004);
      return { minValue: lo - pad, maxValue: hi + pad };
    };
    domainRef.current = fit([]);
    line.applyOptions({
      autoscaleInfoProvider: () => ({ priceRange: domainRef.current }),
    });

    chartRef.current = chart;
    lineRef.current = line;

    return () => {
      chart.remove();
      chartRef.current = null;
      lineRef.current = null;
    };
  }, []);

  // data. The domain is refitted here, before setData, so lightweight-charts
  // re-reads the provider with the new range and the line can never be clipped
  // out of its own frame as the print moves.
  useEffect(() => {
    const line = lineRef.current;
    if (!line) return;
    if (!series.length) return;
    const strikes = FRIDAY.rungs.map((r) => r.strikeUsd);
    const all = [FRIDAY.baseSolUsd, ...strikes, ...series.map((p) => p.value).filter((v) => Number.isFinite(v) && v > 0)];
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const pad = Math.max((hi - lo) * 0.12, hi * 0.004);
    domainRef.current = { minValue: lo - pad, maxValue: hi + pad };
    const { data, step, prints } = timeEven(series);
    spanRef.current = { first: Number(data[0]?.time ?? 0), last: Number(data[data.length - 1]?.time ?? 0) };
    lastTickRef.current = null;
    line.setData(data as never);
    // reported on the element so the interval and the print count can be read
    // off the live page instead of being asserted
    if (box.current) {
      box.current.dataset.jbStep = String(step);
      box.current.dataset.jbBars = String(data.length);
      box.current.dataset.jbPrints = String(prints);
      box.current.dataset.jbValues = String(data.filter((d) => d.value !== undefined).length);
    }
    // The current print is drawn as a price line with its value on the axis, so
    // a page that has only seen one or two prints still shows the live number
    // and the level it is at, instead of an empty rectangle. It is moved, not
    // duplicated, on every update.
    const last = series[series.length - 1];
    if (last && Number.isFinite(last.value)) {
      if (priceLineRef.current) line.removePriceLine(priceLineRef.current);
      priceLineRef.current = line.createPriceLine({
        price: last.value,
        color: '#15130d',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: '',
      });
    }
    // The x-axis spans exactly the first recorded print through the latest one,
    // by logical index rather than by fitContent, so no right offset or scale
    // padding can leave the line stopping short of the right edge. Two prints
    // already fill the width, and the line grows as the reader watches.
    const ts = chartRef.current?.timeScale();
    if (ts) {
      ts.fitContent();
      ts.setVisibleLogicalRange({ from: -0.5, to: data.length - 0.5 });
    }
  }, [series]);

  // strikes: rebuilt whenever the chart or the ladder changes
  useEffect(() => {
    const line = lineRef.current;
    if (!line || !showStrikes) return;
    const created = FRIDAY.rungs.map((r) => line.createPriceLine({
      price: r.strikeUsd,
      color: 'rgba(12,107,65,0.85)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      // No label on the axis: the axis is where the ticks are, and a strike chip drawn
      // there sits on top of 68.00 / 66.00 / 64.00. The dashed line marks the level and
      // the legend under the chart names each strike with its price.
      axisLabelVisible: false,
      title: '',
    }));
    created.push(line.createPriceLine({
      price: FRIDAY.baseSolUsd,
      color: 'rgba(21,19,13,0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: false,
      title: '',
    }));
    return () => { created.forEach((p) => { try { line.removePriceLine(p); } catch { /* chart gone */ } }); };
  }, [showStrikes]);

  return <div ref={box} className="jb-chart" style={{ height }} role="img"
    aria-label="Live SOL/USD prints from Pyth with the four ladder strikes drawn across them" />;
}
