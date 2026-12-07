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
 * Even time steps between the first print and the latest one.
 *
 * Lightweight Charts spaces bars by index, not by time, so a window holding
 * only three or five prints drew a short line in the middle of a plot whose
 * axis still spanned the real minute. These bars put one slot on the axis at a
 * fixed time step, and the slots between prints carry no value: they are gaps,
 * not invented samples. Every number the line draws is a real Pyth print at its
 * true time, and the axis is time-proportional.
 */
type Bar = { time: UTCTimestamp; value?: number };
const MAX_BARS = 240;

function timeEven(series: Point[]): Bar[] {
  const first = series[0]?.time;
  const last = series[series.length - 1]?.time;
  const printed = new Map<number, number>();
  series.forEach((p) => { if (Number.isFinite(p.value)) printed.set(p.time, p.value); });
  if (!first || !last || last <= first) {
    return series.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }));
  }
  const step = Math.max(1, Math.ceil((last - first) / MAX_BARS));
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
  return out;
}

export default function Chart({ series, height = 320, showStrikes = true }: Props) {
  const box = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const lineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const domainRef = useRef<{ minValue: number; maxValue: number }>({ minValue: 0, maxValue: 1 });
  const priceLineRef = useRef<ReturnType<ISeriesApi<'Line'>['createPriceLine']> | null>(null);
  // the printed time span, so the tick formatter can keep labels off the edges
  const spanRef = useRef<{ first: number; last: number }>({ first: 0, last: 0 });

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
        // A tick label is drawn centred on its tick, so the one on either edge
        // is cut in half by the plot boundary. Those two are left blank, so the
        // axis shows only labels that read whole.
        tickMarkFormatter: (time: unknown) => {
          const t = Number(time);
          const { first, last } = spanRef.current;
          const span = last - first;
          if (span > 0 && (t - first < span * 0.14 || last - t < span * 0.14)) return '';
          const d = new Date(t * 1000);
          const hh = String(d.getUTCHours()).padStart(2, '0');
          const mm = String(d.getUTCMinutes()).padStart(2, '0');
          const ss = String(d.getUTCSeconds()).padStart(2, '0');
          return `${hh}:${mm}:${ss}`;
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
      const pad = Math.max((hi - lo) * 0.04, hi * 0.0015);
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
    const pad = Math.max((hi - lo) * 0.04, hi * 0.0015);
    domainRef.current = { minValue: lo - pad, maxValue: hi + pad };
    const data = timeEven(series);
    spanRef.current = { first: Number(data[0]?.time ?? 0), last: Number(data[data.length - 1]?.time ?? 0) };
    line.setData(data as never);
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
