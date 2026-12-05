import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { formatCurrency } from '../lib/utils';

export interface DashboardChartPoint {
  time: string;
  approved: number;
  blocked: number;
  flagged: number;
  approvedAmount?: number;
  blockedAmount?: number;
  flaggedAmount?: number;
}

export default function DashboardCharts({
  chartData,
  chartMode,
}: {
  chartData: DashboardChartPoint[];
  chartMode: 'count' | 'amount';
}) {
  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="time"
            tick={{ fontSize: 12, fill: 'var(--text-secondary)' }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            tick={{ fontSize: 12, fill: 'var(--text-secondary)' }}
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
            tickFormatter={v => (chartMode === 'amount' ? `$${v}` : `${v}`)}
          />
          <Tooltip
            contentStyle={{
              borderRadius: 10,
              border: '1px solid var(--border)',
              backgroundColor: 'var(--surface)',
              color: 'var(--text-primary)',
              fontSize: 12,
            }}
            formatter={(val: any, name: any) => [
              chartMode === 'amount' ? formatCurrency(Number(val)) : `${val} tx`,
              name,
            ]}
          />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          <Bar
            dataKey={chartMode === 'amount' ? 'approvedAmount' : 'approved'}
            name="Approved"
            stackId="a"
            fill="#10B981"
          />
          <Bar
            dataKey={chartMode === 'amount' ? 'blockedAmount' : 'blocked'}
            name="Blocked"
            stackId="a"
            fill="#F43F5E"
          />
          <Bar
            dataKey={chartMode === 'amount' ? 'flaggedAmount' : 'flagged'}
            name="Flagged"
            stackId="a"
            fill="#F59E0B"
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
