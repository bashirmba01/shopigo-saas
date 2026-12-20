// Recharts widgets for the Dashboard, split into their own chunk so the
// charting library (~100kB gzip) does not block first paint of KPIs/POS.
import {
  PieChart, Pie, Cell, BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer,
} from 'recharts';
import { fmtRs } from '../api';
import { ChartTooltip } from './ui';

export const PIE_COLORS_DARK = ['#10B981', '#60A5FA', '#F59E0B', '#A78BFA', '#94A3B8'];
export const PIE_COLORS_LIGHT = ['#047857', '#2563EB', '#B45309', '#7C3AED', '#64748B'];

export function PaymentSplitChart({ data, dark }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={data}
          dataKey="total"
          nameKey="method"
          innerRadius="55%"
          outerRadius="85%"
          paddingAngle={3}
          strokeWidth={0}
          animationDuration={800}
          animationEasing="ease-out"
        >
          {data.map((_, i) => (
            <Cell key={i} fill={(dark ? PIE_COLORS_DARK : PIE_COLORS_LIGHT)[i % PIE_COLORS_DARK.length]} />
          ))}
        </Pie>
        <Tooltip
          content={
            <ChartTooltip
              format={(v) => fmtRs(v)}
              labelFormat={(m) => String(m || '').toUpperCase()}
            />
          }
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function TopProductsChart({ data, dark, isNarrow, soldLabel }) {
  const axisTick = { fill: dark ? '#9ca3af' : '#6b7280', fontSize: 12 };
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }}>
        <defs>
          <linearGradient id="barFill" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={dark ? '#10B981' : '#059669'} stopOpacity={0.7} />
            <stop offset="100%" stopColor="#059669" stopOpacity={1} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#ffffff14' : '#e5e7eb'} horizontal={false} />
        <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="name" tick={axisTick} tickLine={false} axisLine={false} width={isNarrow ? 78 : 110} tickFormatter={(v) => (isNarrow && String(v).length > 11 ? `${String(v).slice(0, 10)}…` : v)} />
        <Tooltip
          content={<ChartTooltip format={(v) => `${v} ${soldLabel}`} />}
        />
        <Bar dataKey="qty" fill="url(#barFill)" radius={[0, 6, 6, 0]} barSize={18} animationDuration={800} animationEasing="ease-out" />
      </BarChart>
    </ResponsiveContainer>
  );
}
