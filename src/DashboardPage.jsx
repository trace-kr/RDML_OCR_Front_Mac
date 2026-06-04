import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Clock,
  CheckCircle,
  AlertCircle,
  FileText,
  Activity,
  PieChart,
  BrainCircuit,
  Store,
} from 'lucide-react';

// [컴포넌트] 도넛 차트 (진행률)
const SimpleDonutChart = ({ percent, color }) => {
  const c = 50;
  const r = 40;
  const circ = 2 * Math.PI * r;
  const offset = circ - (percent / 100) * circ;
  return (
    <div className="relative w-32 h-32 flex items-center justify-center shrink-0">
      <svg className="w-full h-full transform -rotate-90">
        <circle cx={c} cy={c} r={r} stroke="#e5e7eb" strokeWidth="8" fill="none" />
        <circle
          cx={c}
          cy={c}
          r={r}
          stroke={color}
          strokeWidth="8"
          fill="none"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-1000"
        />
      </svg>
      <span className="absolute text-xl font-bold text-gray-700">{Math.round(percent)}%</span>
    </div>
  );
};

/** 수동(is_refined=1) / 자동(is_refined=0) 비율 도넛, 가운데 등록 마트 수 */
const AiLearningDonut = ({ manual, auto, martCount }) => {
  const c = 50;
  const r = 38;
  const circ = 2 * Math.PI * r;
  const total = manual + auto;
  const manualLen = total > 0 ? (manual / total) * circ : 0;
  const autoLen = total > 0 ? (auto / total) * circ : 0;

  return (
    <div className="relative w-36 h-36 flex items-center justify-center shrink-0 mx-auto">
      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
        <circle cx={c} cy={c} r={r} stroke="#e5e7eb" strokeWidth="10" fill="none" />
        {total > 0 && (
          <>
            <circle
              cx={c}
              cy={c}
              r={r}
              stroke="#7c3aed"
              strokeWidth="10"
              fill="none"
              strokeDasharray={`${manualLen} ${circ}`}
              strokeLinecap="round"
            />
            <circle
              cx={c}
              cy={c}
              r={r}
              stroke="#0d9488"
              strokeWidth="10"
              fill="none"
              strokeDasharray={`${autoLen} ${circ}`}
              strokeDashoffset={-manualLen}
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-1">
        <span className="text-[10px] font-bold text-gray-500 leading-tight">등록 마트</span>
        <span className="text-xl font-black text-gray-800 leading-tight">
          {martCount.toLocaleString()}
        </span>
      </div>
    </div>
  );
};

const TopStoresHorizontalBars = ({ items }) => {
  if (!items || items.length === 0) {
    return (
      <div className="h-48 flex items-center justify-center text-gray-400 text-sm">
        데이터 없음
      </div>
    );
  }
  const maxVal = Math.max(...items.map((d) => d.count), 1);
  return (
    <div className="flex flex-col gap-3 min-h-[220px] justify-center">
      {items.map((row) => (
        <div key={row.store_name} className="flex items-center gap-2">
          <div
            className="w-[7.5rem] shrink-0 text-xs font-medium text-gray-700 truncate"
            title={row.store_name}
          >
            {row.store_name}
          </div>
          <div className="flex-1 h-7 bg-gray-100 rounded-md overflow-hidden min-w-0">
            <div
              className="h-full bg-indigo-500 rounded-md transition-all duration-500"
              style={{ width: `${(row.count / maxVal) * 100}%` }}
            />
          </div>
          <div className="w-9 shrink-0 text-xs font-bold text-gray-600 text-right">
            {row.count}
          </div>
        </div>
      ))}
    </div>
  );
};

export default function DashboardPage() {
  const [stats, setStats] = useState({ total: 0, wait: 0, verify: 0, saved: 0 });
  const [timeData, setTimeData] = useState([]);
  const [widgets, setWidgets] = useState({
    ai_learning: { verified_mart_count: 0, manual_refined_count: 0, auto_count: 0 },
    top_stores: [],
  });

  useEffect(() => {
    const load = async () => {
      try {
        const [repRes, widRes] = await Promise.all([
          axios.get('/api/v1/report/list'),
          axios.get('/api/v1/dashboard/widgets'),
        ]);

        if (repRes.data.success) {
          const list = repRes.data.data;

          const s = { total: list.length, wait: 0, verify: 0, saved: 0 };
          list.forEach((item) => {
            if (item.is_pass === '저장') s.saved++;
            else if (item.is_pass === '검증') s.verify++;
            else s.wait++;
          });
          setStats(s);

          const times = Array(24).fill(0);
          list.forEach((item) => {
            if (item.sub_date) {
              const hour = parseInt(item.sub_date.split(' ')[1]?.split(':')[0], 10) || 0;
              times[hour]++;
            }
          });
          setTimeData(times);
        }

        if (widRes.data?.success && widRes.data.data) {
          setWidgets({
            ai_learning: {
              verified_mart_count:
                widRes.data.data.ai_learning?.verified_mart_count ?? 0,
              manual_refined_count:
                widRes.data.data.ai_learning?.manual_refined_count ?? 0,
              auto_count: widRes.data.data.ai_learning?.auto_count ?? 0,
            },
            top_stores: widRes.data.data.top_stores ?? [],
          });
        }
      } catch (e) {
        console.error('대시보드 로딩 실패:', e);
      }
    };
    load();
  }, []);

  const progressRate =
    stats.total > 0 ? ((stats.saved + stats.verify) / stats.total) * 100 : 0;
  const maxTimeVal = Math.max(...timeData, 10);

  const { manual_refined_count, auto_count, verified_mart_count } = widgets.ai_learning;
  const ocrTotal = manual_refined_count + auto_count;
  const manualPct = ocrTotal > 0 ? (manual_refined_count / ocrTotal) * 100 : 0;
  const autoPct = ocrTotal > 0 ? (auto_count / ocrTotal) * 100 : 0;

  return (
    <div className="p-8 h-full flex flex-col bg-gray-50 overflow-y-auto">
      <p className="text-sm text-gray-500 mb-4">검수 현황 요약</p>

      {/* 1. KPI 카드 영역 */}
      <div className="grid grid-cols-4 gap-6 mb-8">
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
          <div className="text-gray-500 text-sm font-bold flex items-center gap-2">
            <FileText size={16} /> 전체 접수
          </div>
          <div className="text-4xl font-extrabold text-gray-800 mt-2">
            {stats.total.toLocaleString()}{' '}
            <span className="text-sm font-normal text-gray-400">건</span>
          </div>
        </div>
        <div className="bg-red-50 p-6 rounded-xl shadow-sm border border-red-100">
          <div className="text-red-500 text-sm font-bold flex items-center gap-2">
            <Clock size={16} /> 대기 (미처리)
          </div>
          <div className="text-4xl font-extrabold text-red-600 mt-2">
            {stats.wait.toLocaleString()}{' '}
            <span className="text-sm font-normal text-red-400">건</span>
          </div>
        </div>
        <div className="bg-orange-50 p-6 rounded-xl shadow-sm border border-orange-100">
          <div className="text-orange-500 text-sm font-bold flex items-center gap-2">
            <AlertCircle size={16} /> 검증 (확인필요)
          </div>
          <div className="text-4xl font-extrabold text-orange-600 mt-2">
            {stats.verify.toLocaleString()}{' '}
            <span className="text-sm font-normal text-orange-400">건</span>
          </div>
        </div>
        <div className="bg-green-50 p-6 rounded-xl shadow-sm border border-green-100">
          <div className="text-green-500 text-sm font-bold flex items-center gap-2">
            <CheckCircle size={16} /> 저장 (확정)
          </div>
          <div className="text-4xl font-extrabold text-green-600 mt-2">
            {stats.saved.toLocaleString()}{' '}
            <span className="text-sm font-normal text-green-400">건</span>
          </div>
        </div>
      </div>

      {/* 2. 차트 영역: 2 x 2 그리드 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1 min-h-0">
        {/* Row 1 Left: 전체 처리 진행률 */}
        <div className="bg-white p-6 rounded-xl shadow-sm border flex flex-col items-center justify-center min-h-[280px]">
          <h3 className="text-lg font-bold text-gray-700 mb-4 flex items-center gap-2 self-start w-full">
            <PieChart size={18} /> 전체 처리 진행률
          </h3>
          <SimpleDonutChart percent={progressRate} color="#3b82f6" />
          <div className="mt-6 text-center text-sm text-gray-500">
            전체 {stats.total}건 중{' '}
            <span className="font-bold text-blue-600">
              {stats.saved + stats.verify}건
            </span>{' '}
            처리 완료
          </div>
        </div>

        {/* Row 1 Right: AI 엔진 자가 학습 현황 */}
        <div className="bg-white p-6 rounded-xl shadow-sm border flex flex-col min-h-[280px]">
          <h3 className="text-lg font-bold text-gray-700 mb-2 flex items-center gap-2">
            <BrainCircuit size={18} /> AI 엔진 자가 학습 현황
          </h3>
          <p className="text-xs text-gray-500 mb-4">
            OCR 로그 기준 수동 처리(검수 반영) vs 자동 처리 비율 · 중앙: 사업자 등록 마트 수
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 flex-1">
            <AiLearningDonut
              manual={manual_refined_count}
              auto={auto_count}
              martCount={verified_mart_count}
            />
            <div className="text-sm space-y-2 text-gray-600">
              <div className="flex items-center gap-2">
                <span className="inline-block w-3 h-3 rounded-sm bg-violet-600" />
                <span>수동 처리 (is_refined=1)</span>
                <span className="font-bold text-gray-800">
                  {manual_refined_count.toLocaleString()}
                  {ocrTotal > 0 ? ` (${manualPct.toFixed(1)}%)` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-3 h-3 rounded-sm bg-teal-600" />
                <span>자동 처리 (is_refined=0)</span>
                <span className="font-bold text-gray-800">
                  {auto_count.toLocaleString()}
                  {ocrTotal > 0 ? ` (${autoPct.toFixed(1)}%)` : ''}
                </span>
              </div>
              {ocrTotal === 0 && (
                <p className="text-xs text-amber-600 pt-1">OCR 로그가 없어 비율을 표시할 수 없습니다.</p>
              )}
            </div>
          </div>
        </div>

        {/* Row 2 Left: 최다 유입 매장 Top 5 */}
        <div className="bg-white p-6 rounded-xl shadow-sm border flex flex-col min-h-[280px]">
          <h3 className="text-lg font-bold text-gray-700 mb-4 flex items-center gap-2">
            <Store size={18} /> 최다 유입 매장 Top 5
          </h3>
          <TopStoresHorizontalBars items={widgets.top_stores} />
        </div>

        {/* Row 2 Right: 금일 시간대별 접수 */}
        <div className="bg-white p-6 rounded-xl shadow-sm border flex flex-col min-h-[280px]">
          <h3 className="text-lg font-bold text-gray-700 mb-4 flex items-center gap-2">
            <Activity size={18} /> 금일 시간대별 접수 현황
          </h3>
          <div className="flex-1 flex items-end gap-1 pb-6 border-b border-gray-100 min-h-[200px]">
            {timeData.map((val, idx) => {
              const height = (val / maxTimeVal) * 100;
              return (
                <div
                  key={idx}
                  className="flex-1 flex flex-col justify-end items-center group relative min-w-0"
                >
                  <div
                    className="w-full bg-blue-100 rounded-t-sm hover:bg-blue-300 transition-all"
                    style={{ height: `${height}%`, minHeight: val > 0 ? '4px' : '0' }}
                  />
                  <span className="text-[10px] text-gray-400 mt-2">{idx}시</span>
                  <div className="absolute bottom-full mb-1 hidden group-hover:block bg-black text-white text-xs px-2 py-1 rounded z-10 whitespace-nowrap">
                    {val}건
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
