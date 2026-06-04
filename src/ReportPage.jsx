import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import {
  FileBarChart,
  Download,
  Calendar,
  MapPin,
  Clock,
  Smartphone,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  DEFAULT_EXCEL_FORMAT,
  normalizeExcelFormatFromSaved,
} from './MasterManagePage';

const API_BASE = '';

/**
 * CSV 셀 이스케이프 (쉼표·줄바꿈·큰따옴표).
 */
function escapeCSV(value) {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** 엑셀이 선행 0을 잃지 않도록, 0으로 시작하는 문자열 앞에 작은따옴표 */
function excelLeadingQuoteIfZeroStart(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.length === 0) return s;
  if (s.startsWith('0')) return `'${s}`;
  return s;
}

/**
 * 품목요약: API가 채운 product_names 우선, 없으면 items_json에서 생성
 */
function extractProductNames(row) {
  if (row.product_names != null && String(row.product_names).trim() !== '') {
    return String(row.product_names);
  }
  const raw = row.items_json;
  if (!raw) return '';
  try {
    const items = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(items) || items.length === 0) return '';
    const firstName = items[0]?.name || '알 수 없는 상품';
    return items.length > 1 ? `${firstName} 외 ${items.length - 1}건` : firstName;
  } catch {
    return '';
  }
}

/** 리포트 row 필드명과 EXCEL_FORMAT key 정렬 (확장 키용) */
function getReportFieldValue(row, colKey) {
  if (!row || !colKey) return '';
  switch (colKey) {
    case 'store':
      return row.store ?? '';
    case 'product_names':
      return extractProductNames(row);
    case 'buy_date':
      return row.buy_date ?? '';
    case 'target_sum':
      return row.target_sum ?? '';
    case 'is_pass':
      return row.is_pass ?? '';
    case 'memo':
      return row.memo ?? '';
    case 'pos_no':
      return row.pos_no ?? '';
    case 'sub_date':
      return row.sub_date ?? '';
    case 'id':
      return row.id ?? '';
    case 'name':
      return row.name ?? '';
    case 'phone':
      return row.phone ?? '';
    case 'address':
      return row.address ?? '';
    default:
      return row[colKey] ?? '';
  }
}

function formatCellForCsv(value, colKey) {
  const s = value === null || value === undefined ? '' : String(value);
  if (colKey === 'phone' || colKey === 'pos_no') {
    return excelLeadingQuoteIfZeroStart(s);
  }
  return s;
}

/**
 * 캠페인 rules에서 EXCEL_FORMAT 파싱 → visible 컬럼 배열
 */
function getVisibleExcelColumns(selectedCampaign) {
  const rule = selectedCampaign?.rules?.find(
    (r) => r.rule_type === 'EXCEL_FORMAT',
  );
  let excelFormat = DEFAULT_EXCEL_FORMAT.map((r) => ({ ...r }));
  if (rule?.rule_value) {
    try {
      const parsed = JSON.parse(rule.rule_value);
      excelFormat = normalizeExcelFormatFromSaved(parsed);
    } catch {
      excelFormat = DEFAULT_EXCEL_FORMAT.map((r) => ({ ...r }));
    }
  }
  return excelFormat.filter((c) => c.visible === true);
}

// 간단 막대 차트
const SimpleBarChart = ({ data, color = 'bg-blue-500' }) => {
  if (!data || data.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-gray-400 text-sm">
        데이터 없음
      </div>
    );
  }
  const maxVal = Math.max(...data.map((d) => d.value), 1);

  return (
    <div className="w-full h-64 flex items-end gap-2 overflow-x-auto pb-2">
      {data.map((item, i) => (
        <div
          key={i}
          className="flex-1 min-w-[40px] flex flex-col justify-end items-center group"
        >
          <div className="text-xs text-gray-500 font-bold mb-1 opacity-0 group-hover:opacity-100 transition-opacity">
            {item.value}
          </div>
          <div
            className={`w-full rounded-t-md hover:opacity-80 transition-all ${color}`}
            style={{ height: `${(item.value / maxVal) * 100}%` }}
          />
          <div
            className="text-[10px] text-gray-500 mt-2 truncate w-full text-center"
            title={item.label}
          >
            {item.label}
          </div>
        </div>
      ))}
    </div>
  );
};

/**
 * ReportPage
 * - 통계·목록: GET /api/v1/report/list (캠페인 필터)
 * - 리포트 다운로드: 캠페인 `campaign_rules` 의 EXCEL_FORMAT(JSON) 순서·헤더·visible 반영 CSV (BOM + escapeCSV)
 */
export default function ReportPage({
  refreshSummary,
  stats: externalStats,
  dbSummary: externalDbSummary,
  campaigns = [],
  selectedCampaignId,
}) {
  const [data, setData] = useState([]);
  const [statType, setStatType] = useState('TIME'); // TIME, DAY, DATE, CHANNEL, STORE

  const [engine] = useState(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      return p.get('engine') || 'naver';
    } catch {
      return 'naver';
    }
  });

  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [isReportLoading, setIsReportLoading] = useState(true);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === parseInt(selectedCampaignId, 10)),
    [campaigns, selectedCampaignId],
  );

  const rowsForCampaign = useMemo(() => {
    if (!selectedCampaignId) return [];
    const cid = parseInt(selectedCampaignId, 10);
    return data.filter((row) => Number(row.campaign_id) === cid);
  }, [data, selectedCampaignId]);

  // 초기 데이터 로드 및 전역 통계 동기화 (탭 진입·refreshSummary 변경 시)
  useEffect(() => {
    let cancelled = false;
    setIsReportLoading(true);
    if (typeof refreshSummary === 'function') {
      refreshSummary();
    }
    axios
      .get(`${API_BASE}/api/v1/report/list`)
      .then((res) => {
        if (!cancelled && res.data.success) setData(res.data.data || []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsReportLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshSummary]);

  const handleDownload = () => {
    if (isDownloading) return;
    setDownloadError('');
    setIsDownloading(true);
    try {
      const visibleColumns = getVisibleExcelColumns(selectedCampaign);

      if (visibleColumns.length === 0) {
        setDownloadError('엑셀에 출력할 컬럼이 없습니다. 캠페인 OCR 관리에서 엑셀 양식을 확인하세요.');
        setIsDownloading(false);
        return;
      }

      const headerLine = visibleColumns.map((col) => escapeCSV(col.label)).join(',');
      const lines = [headerLine];

      for (const row of rowsForCampaign) {
        const cells = visibleColumns.map((col) => {
          const raw = getReportFieldValue(row, col.key);
          const formatted = formatCellForCsv(raw, col.key);
          return escapeCSV(formatted);
        });
        lines.push(cells.join(','));
      }

      const bom = '\uFEFF';
      const csvBody = lines.join('\r\n');
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      const fileName = `리포트_${y}-${m}-${d}.csv`;

      const blob = new Blob([bom + csvBody], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
      setDownloadError(
        e?.message || 'CSV 생성 중 오류가 발생했습니다.',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  // 통계 카드용 로컬 집계
  const localStats = useMemo(() => {
    if (!rowsForCampaign.length) {
      return { total: 0, approved: 0, rejected: 0, pending: 0 };
    }
    let approved = 0;
    let rejected = 0;
    let pending = 0;
    rowsForCampaign.forEach((row) => {
      if (row.is_pass === '승인') approved += 1;
      else if (row.is_pass === '반려') rejected += 1;
      else pending += 1;
    });
    return {
      total: rowsForCampaign.length,
      approved,
      rejected,
      pending,
    };
  }, [rowsForCampaign]);

  const statsFromProps = externalStats || {};
  const dbSummary = externalDbSummary || {};
  const effectiveStats =
    (statsFromProps.total || 0) > 0
      ? statsFromProps
      : (dbSummary.total || 0) > 0
        ? dbSummary
        : localStats;

  // 차트 데이터 가공
  const chartData = useMemo(() => {
    if (!rowsForCampaign.length) return [];
    const map = {};

    rowsForCampaign.forEach((row) => {
      let key = '기타';
      const dateStr = row.sub_date || '';

      if (statType === 'TIME') {
        key = dateStr.split(' ')[1]?.split(':')[0] + '시' || '미상';
      } else if (statType === 'DAY') {
        if (dateStr) {
          const d = new Date(dateStr.replace(' ', 'T'));
          const days = ['일', '월', '화', '수', '목', '금', '토'];
          key = Number.isNaN(d.getTime()) ? '미상' : `${days[d.getDay()]}요일`;
        } else key = '미상';
      } else if (statType === 'DATE') {
        key = dateStr.split(' ')[0] || '미상';
      } else if (statType === 'STORE') {
        key = row.store || '미확인';
      } else if (statType === 'CHANNEL') {
        key = '문자접수';
      }

      map[key] = (map[key] || 0) + 1;
    });

    let arr = Object.keys(map).map((k) => ({ label: k, value: map[k] }));
    if (statType === 'TIME') arr.sort((a, b) => parseInt(a.label, 10) - parseInt(b.label, 10));
    else if (statType === 'DATE') arr.sort((a, b) => a.label.localeCompare(b.label));
    else if (statType === 'STORE') arr.sort((a, b) => b.value - a.value);
    return arr;
  }, [rowsForCampaign, statType]);

  const isActionDisabled =
    isDownloading || !selectedCampaignId || rowsForCampaign.length === 0;

  return (
    <div className="relative p-8 h-full flex flex-col bg-gray-50">
      {isReportLoading && (
        <div
          className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-gray-50/85 backdrop-blur-[2px]"
          aria-busy="true"
          aria-label="리포트 데이터 불러오는 중"
        >
          <Loader2 size={48} className="animate-spin text-indigo-600 mb-3" />
          <p className="text-sm font-bold text-gray-600">데이터를 불러오는 중...</p>
        </div>
      )}

      {/* 상단 헤더 */}
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-lg">
            <FileBarChart size={18} />
          </div>
          <div>
            <span className="text-xs font-mono bg-blue-50 text-blue-600 px-2 py-0.5 rounded border border-blue-100">
              ENGINE: {engine.toUpperCase()}
            </span>
            <p className="text-xs text-gray-500 mt-1">
              대량 검수가 완료된 데이터를 기반으로 통계와 CSV 리포트를 생성합니다.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          disabled={isActionDisabled}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold shadow-md transition-all ${
            isActionDisabled
              ? 'bg-gray-200 text-gray-400 cursor-not-allowed shadow-none'
              : 'bg-green-600 text-white hover:bg-green-700 active:scale-95'
          }`}
        >
          {isDownloading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              CSV 생성 중...
            </>
          ) : (
            <>
              <Download size={16} />
              리포트 생성 및 다운로드
            </>
          )}
        </button>
      </div>

      {/* 통계 카드 4개 */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-xl shadow-sm border px-4 py-3 flex flex-col justify-between">
          <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
            TOTAL
          </div>
          <div className="flex items-end justify-between mt-1">
            <span className="text-2xl font-black text-gray-800">
              {effectiveStats.total ?? 0}
            </span>
            <span className="text-xs text-gray-400">전체</span>
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border px-4 py-3 flex flex-col justify-between">
          <div className="text-[10px] font-bold text-emerald-500 uppercase tracking-widest">
            APPROVED
          </div>
          <div className="flex items-end justify-between mt-1">
            <span className="text-2xl font-black text-emerald-600">
              {effectiveStats.approved ?? 0}
            </span>
            <span className="text-xs text-emerald-400">승인</span>
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border px-4 py-3 flex flex-col justify-between">
          <div className="text-[10px] font-bold text-red-500 uppercase tracking-widest">
            REJECTED
          </div>
          <div className="flex items-end justify-between mt-1">
            <span className="text-2xl font-black text-red-500">
              {effectiveStats.rejected ?? 0}
            </span>
            <span className="text-xs text-red-400">반려</span>
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border px-4 py-3 flex flex-col justify-between">
          <div className="text-[10px] font-bold text-amber-500 uppercase tracking-widest">
            PENDING
          </div>
          <div className="flex items-end justify-between mt-1">
            <span className="text-2xl font-black text-amber-500">
              {effectiveStats.pending ?? 0}
            </span>
            <span className="text-xs text-amber-400">대기</span>
          </div>
        </div>
      </div>

      {downloadError && (
        <div className="mb-4 flex items-center gap-2 bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-2 rounded-xl">
          <AlertCircle size={16} />
          <span>{downloadError}</span>
        </div>
      )}

      {/* 1. 인사이트 패널 (통계 탭) */}
      <div className="bg-white rounded-xl shadow-sm border p-6 mb-6">
        <div className="flex gap-2 mb-6 border-b pb-2 overflow-x-auto">
          {[
            { id: 'TIME', label: '시간대별', icon: Clock },
            { id: 'DAY', label: '요일별', icon: Calendar },
            { id: 'DATE', label: '일자별', icon: Calendar },
            { id: 'STORE', label: '매장별', icon: MapPin },
            { id: 'CHANNEL', label: '채널별', icon: Smartphone },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatType(tab.id)}
              className={`px-4 py-2 rounded-lg font-bold flex items-center gap-2 transition-all whitespace-nowrap ${
                statType === tab.id
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-gray-500 hover:bg-gray-100'
              }`}
            >
              <tab.icon size={16} />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="h-64 w-full">
          <h3 className="text-sm font-bold text-gray-500 mb-2">
            📊 {statType === 'STORE' ? '참여 상위 매장 현황' : '참여 추이 분석'}
          </h3>
          <SimpleBarChart
            data={chartData}
            color={statType === 'STORE' ? 'bg-indigo-500' : 'bg-blue-500'}
          />
        </div>
      </div>

      {/* 2. 상세 리스트 (Grid) */}
      <div className="flex-1 bg-white rounded shadow border overflow-hidden flex flex-col">
        <div className="p-4 border-b font-bold text-gray-700">
          📋 상세 접수 내역 ({rowsForCampaign.length}건)
        </div>
        <div className="overflow-y-auto flex-1">
          <table className="w-full text-sm text-left text-gray-500">
            <thead className="text-xs text-gray-700 uppercase bg-gray-50 sticky top-0">
              <tr>
                <th className="px-4 py-3">번호</th>
                <th className="px-4 py-3">성명</th>
                <th className="px-4 py-3">연락처</th>
                <th className="px-4 py-3">접수일</th>
                <th className="px-4 py-3">매장명</th>
                <th className="px-4 py-3">매장주소</th>
                <th className="px-4 py-3">상품명</th>
                <th className="px-4 py-3">구매금액</th>
                <th className="px-4 py-3">구매일시</th>
                <th className="px-4 py-3">상태</th>
              </tr>
            </thead>
            <tbody>
              {rowsForCampaign.map((row) => (
                <tr key={row.id} className="bg-white border-b hover:bg-gray-50">
                  <td className="px-4 py-3">{row.id}</td>
                  <td className="px-4 py-3 font-bold">{row.name}</td>
                  <td className="px-4 py-3">{row.phone}</td>
                  <td className="px-4 py-3">{row.sub_date}</td>
                  <td className="px-4 py-3">{row.store || '-'}</td>
                  <td
                    className="px-4 py-3 truncate max-w-[150px]"
                    title={row.address}
                  >
                    {row.address}
                  </td>
                  <td
                    className="px-4 py-3 truncate max-w-[150px]"
                    title={row.product_names}
                  >
                    {row.product_names}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.target_sum ? row.target_sum.toLocaleString() : 0}
                  </td>
                  <td className="px-4 py-3">{row.buy_date}</td>
                  <td className="px-4 py-3">
                    {row.is_pass === '승인' && (
                      <span className="text-emerald-600 font-bold">승인</span>
                    )}
                    {row.is_pass === '반려' && (
                      <span className="text-red-500 font-bold">반려</span>
                    )}
                    {!row.is_pass && (
                      <span className="text-gray-400 font-medium">대기</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
