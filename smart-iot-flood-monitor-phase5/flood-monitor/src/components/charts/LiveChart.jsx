import { useId } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtTime } from '../../lib/format';
import ChartTooltip from './ChartTooltip';

const axis = { fill: '#64748b', fontSize: 11 };

/**
 * Chart for streaming readings.
 *  type: 'area' | 'line' | 'bar'
 *  timeAxis: { start, end, ticks }  -> real time scale (used by the "last N minutes" filters)
 *  rightAxis: { domain, unit }      -> second scale (e.g. cm next to %)
 *  tooltipExtra(row) -> [{ name, value, unit, digits }]
 * Rows with a null value break the line (gaps, e.g. after a page refresh).
 */
export default function LiveChart({
  data, dataKey, name, unit, color, type = 'area', height = 220, domain, refLines = [], digits = 1,
  xKey = 'time', timeAxis, rightAxis, tooltipExtra, emptyText = 'Collecting readings...',
}) {
  const gid = `g${useId().replace(/:/g, '')}`;
  if (!data.some((d) => d[dataKey] != null)) {
    return (
      <div style={{ height }} className="grid place-items-center rounded-xl border border-dashed border-white/10 px-4 text-center text-sm text-slate-500">
        {emptyText}
      </div>
    );
  }

  const common = { data, margin: { top: 8, right: rightAxis ? 0 : 8, left: -6, bottom: 0 } };
  const grid = <CartesianGrid stroke="#ffffff0d" vertical={false} />;
  const x = timeAxis ? (
    <XAxis dataKey="t" type="number" scale="time" domain={[timeAxis.start, timeAxis.end]} ticks={timeAxis.ticks}
      tickFormatter={fmtTime} allowDataOverflow tick={axis} tickLine={false} axisLine={{ stroke: '#ffffff14' }} />
  ) : (
    <XAxis dataKey={xKey} tick={axis} tickLine={false} axisLine={{ stroke: '#ffffff14' }} interval="preserveStartEnd" minTickGap={48} />
  );
  const yLeft = <YAxis yAxisId="left" tick={axis} tickLine={false} axisLine={false} width={44} domain={domain || ['auto', 'auto']} />;
  const yRight = rightAxis ? (
    <YAxis yAxisId="right" orientation="right" tick={axis} tickLine={false} axisLine={false} width={48}
      domain={rightAxis.domain} tickFormatter={(v) => `${v}${rightAxis.unit || ''}`} />
  ) : null;
  const tooltip = (
    <Tooltip cursor={{ stroke: '#ffffff22' }} content={<ChartTooltip items={{ [dataKey]: { name, unit, digits } }} extra={tooltipExtra} />} />
  );
  const refs = refLines.map((r) => (
    <ReferenceLine key={r.label} yAxisId="left" y={r.y} stroke={r.color} strokeDasharray="5 5" strokeOpacity={0.7}
      label={{ value: r.label, fill: r.color, fontSize: 10, position: 'insideTopLeft' }} />
  ));

  let chart;
  if (type === 'bar') {
    chart = (
      <BarChart {...common}>
        {grid}{x}{yLeft}{yRight}{tooltip}{refs}
        <Bar yAxisId="left" dataKey={dataKey} fill={color} radius={[2, 2, 0, 0]} isAnimationActive={false} />
      </BarChart>
    );
  } else if (type === 'line') {
    chart = (
      <LineChart {...common}>
        {grid}{x}{yLeft}{yRight}{tooltip}{refs}
        <Line yAxisId="left" type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
      </LineChart>
    );
  } else {
    chart = (
      <AreaChart {...common}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.45} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        {grid}{x}{yLeft}{yRight}{tooltip}{refs}
        <Area yAxisId="left" type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} fill={`url(#${gid})`} isAnimationActive={false} dot={false} connectNulls={false} />
      </AreaChart>
    );
  }
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">{chart}</ResponsiveContainer>
    </div>
  );
}
