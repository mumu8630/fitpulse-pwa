import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Cloud,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  Mic,
  Settings,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { BodyMetricsCard } from '../components/BodyMetricsCard';
import {
  clearAllData,
  exportBackupJson,
  exportWorkoutsCsv,
  importBackupJson,
  loadDemoData,
  todayDateStr,
} from '../db/database';
import type { UserProfile, WeightLog } from '../db/types';
import { testAiConnection } from '../engine/aiParser';
import {
  loadCloudSyncConfig,
  pullCloudBackup,
  pushCloudBackup,
  saveCloudSyncConfig,
} from '../engine/cloudSync';

interface SettingsPageProps {
  profile: UserProfile;
  weights?: WeightLog[];
  todayDayType?: 'train' | 'rest';
  recentAvgBurnKcal?: number;
  recentActiveDays?: number;
  recentSpanDays?: number;
  anchorWeightDate?: string;
  burnSinceWeightKcal?: number;
  cumulativeLostJin?: number;
  onUpdateProfile: (patch: Partial<UserProfile>, toastMsg?: string) => Promise<void>;
  onNotify?: (msg: string) => void;
  onRefreshAll: () => Promise<void>;
}

const GOAL_LABELS: Record<NonNullable<UserProfile['fitnessGoal']>, string> = {
  cut: '减脂',
  maintain: '塑形',
  bulk: '增肌',
};

const SEX_LABELS: Record<UserProfile['sex'], string> = {
  male: '男',
  female: '女',
};

type NumericKey =
  | 'heightCm'
  | 'weightKg'
  | 'age'
  | 'dumbbellWeightKg'
  | 'waistCm'
  | 'neckCm'
  | 'hipCm'
  | 'dailyKcalGoal'
  | 'weeklyKcalGoal'
  | 'weeklyDaysGoal';

function buildNumericDrafts(p: UserProfile): Record<NumericKey, string> {
  return {
    heightCm: String(p.heightCm),
    weightKg: String(p.weightKg),
    age: String(p.age),
    dumbbellWeightKg: String(p.dumbbellWeightKg),
    waistCm: p.waistCm != null ? String(p.waistCm) : '',
    neckCm: p.neckCm != null ? String(p.neckCm) : '',
    hipCm: p.hipCm != null ? String(p.hipCm) : '',
    dailyKcalGoal: String(p.dailyKcalGoal),
    weeklyKcalGoal: String(p.weeklyKcalGoal),
    weeklyDaysGoal: String(p.weeklyDaysGoal),
  };
}

export function SettingsPage({
  profile,
  weights,
  todayDayType = 'train',
  recentAvgBurnKcal,
  recentActiveDays,
  recentSpanDays,
  anchorWeightDate,
  burnSinceWeightKcal = 0,
  cumulativeLostJin,
  onUpdateProfile,
  onNotify,
  onRefreshAll,
}: SettingsPageProps) {
  const [form, setForm] = useState(profile);
  const [numInputs, setNumInputs] = useState<Record<NumericKey, string>>(() =>
    buildNumericDrafts(profile),
  );
  const [profileExpanded, setProfileExpanded] = useState(false);
  const [subView, setSubView] = useState<'profile' | 'system'>('profile');
  const [openSection, setOpenSection] = useState<'goals' | 'cloud' | 'data' | 'stt' | 'ai' | null>(
    null,
  );
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const toggleSection = (key: 'goals' | 'cloud' | 'data' | 'stt' | 'ai') =>
    setOpenSection((prev) => (prev === key ? null : key));
  const [savedSection, setSavedSection] = useState<'profile' | 'goals' | 'ai' | 'stt' | null>(null);
  const [aiTestResult, setAiTestResult] = useState<string | null>(null);
  const [cloudCfg, setCloudCfg] = useState(loadCloudSyncConfig);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudNote, setCloudNote] = useState<string | null>(null);

  const handleNumericChange = (key: NumericKey, raw: string, opts?: { optional?: boolean }) => {
    setNumInputs((prev) => ({ ...prev, [key]: raw }));
    if (opts?.optional && raw.trim() === '') {
      setForm((prev) => ({ ...prev, [key]: undefined }));
      return;
    }
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      setForm((prev) => ({ ...prev, [key]: parsed }));
    }
  };

  const handleNumericBlur = (
    key: NumericKey,
    fallback: number,
    opts?: { min?: number; max?: number },
  ) => {
    const raw = numInputs[key].trim();
    let val = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(val) || val <= 0) {
      val = (form[key] as number | undefined) || fallback;
    }
    if (opts?.min != null) val = Math.max(opts.min, val);
    if (opts?.max != null) val = Math.min(opts.max, val);
    setForm((prev) => ({ ...prev, [key]: val }));
    setNumInputs((prev) => ({ ...prev, [key]: String(val) }));
  };

  const handleSaveProfile = async (
    section: 'profile' | 'goals' | 'ai' | 'stt' = 'goals',
    toastMsg = '个人设置已保存',
  ) => {
    const normalized: UserProfile = {
      ...form,
      heightCm: form.heightCm > 0 ? form.heightCm : 175,
      weightKg: form.weightKg > 0 ? form.weightKg : 70,
      age: Math.min(90, Math.max(12, form.age || 28)),
      dumbbellWeightKg: form.dumbbellWeightKg > 0 ? form.dumbbellWeightKg : 10,
      dailyKcalGoal: form.dailyKcalGoal > 0 ? form.dailyKcalGoal : 350,
      weeklyKcalGoal: form.weeklyKcalGoal > 0 ? form.weeklyKcalGoal : 2000,
      weeklyDaysGoal: Math.min(7, Math.max(1, form.weeklyDaysGoal || 4)),
    };
    setForm(normalized);
    setNumInputs(buildNumericDrafts(normalized));
    await onUpdateProfile(normalized, toastMsg);
    setSavedSection(section);
    setSavedMsg(toastMsg);
    setTimeout(() => {
      setSavedMsg(null);
      setSavedSection((prev) => (prev === section ? null : prev));
    }, 2000);
  };

  const handleExportJson = async () => {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fitpulse-backup-${todayDateStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = async () => {
    const csv = await exportWorkoutsCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fitpulse-workouts-${todayDateStr()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreJson = async (file: File) => {
    const text = await file.text();
    const res = await importBackupJson(text);
    await onRefreshAll();
    setSavedMsg(`恢复完成：${res.workouts} 条训练，${res.weights} 条体重`);
  };

  if (subView === 'system') {
    const cloudStatusText =
      cloudCfg.autoSync && cloudCfg.syncKey.trim().length >= 4
        ? '自动同步开'
        : cloudCfg.syncKey.trim().length >= 4
          ? '已设口令'
          : '未配置';

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSubView('profile')}
            className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200/90 pl-2 pr-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 active:scale-95 transition-all"
          >
            <ChevronLeft className="w-4 h-4 text-slate-500" />
            <span>返回我的</span>
          </button>
          <h1 className="text-base font-bold text-slate-900">系统设置</h1>
          <div className="w-16 text-right">
            {savedMsg && <span className="text-[11px] font-medium text-emerald-600">{savedMsg}</span>}
          </div>
        </div>

        {/* Group 1: 训练与目标 */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-400 px-2">训练与目标</p>
          <section className="rounded-3xl bg-white border border-slate-200/80 shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('goals')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Sliders className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="text-sm font-semibold text-slate-800">热量与打卡目标</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs text-slate-400 tabular-nums">
                  {form.dailyKcalGoal} kcal · 每周{form.weeklyDaysGoal}练
                </span>
                {openSection === 'goals' ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>
            {openSection === 'goals' && (
              <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <label className="flex flex-col gap-1">
                    <span className="text-slate-500">每日目标活动热量 (kcal)</span>
                    <input
                      type="number"
                      step="10"
                      inputMode="numeric"
                      value={numInputs.dailyKcalGoal}
                      onChange={(e) => handleNumericChange('dailyKcalGoal', e.target.value)}
                      onBlur={() => handleNumericBlur('dailyKcalGoal', 350, { min: 50, max: 3000 })}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-slate-500">每周热量目标 (kcal)</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={numInputs.weeklyKcalGoal}
                      onChange={(e) => handleNumericChange('weeklyKcalGoal', e.target.value)}
                      onBlur={() =>
                        handleNumericBlur('weeklyKcalGoal', 2000, { min: 200, max: 20000 })
                      }
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1 col-span-2">
                    <span className="text-slate-500">每周打卡天数目标</span>
                    <input
                      type="number"
                      min={1}
                      max={7}
                      inputMode="numeric"
                      value={numInputs.weeklyDaysGoal}
                      onChange={(e) => handleNumericChange('weeklyDaysGoal', e.target.value)}
                      onBlur={() => handleNumericBlur('weeklyDaysGoal', 4, { min: 1, max: 7 })}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveProfile('goals', '热量与打卡目标已保存')}
                  className={`w-full rounded-2xl text-white font-semibold py-2.5 text-sm transition-colors ${
                    savedSection === 'goals' ? 'bg-emerald-600' : 'bg-slate-900'
                  }`}
                >
                  {savedSection === 'goals' ? '✓ 已保存' : '保存目标'}
                </button>
              </div>
            )}
          </section>
        </div>

        {/* Group 2: 云端与数据 */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-400 px-2">云端与数据</p>
          <section className="rounded-3xl bg-white border border-slate-200/80 shadow-xs divide-y divide-slate-100 overflow-hidden">
            <div>
              <button
                type="button"
                onClick={() => toggleSection('cloud')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Cloud className="w-4 h-4 text-sky-500 shrink-0" />
                  <span className="text-sm font-semibold text-slate-800">云端防丢失备份</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      cloudCfg.autoSync && cloudCfg.syncKey.trim().length >= 4
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {cloudStatusText}
                  </span>
                  {openSection === 'cloud' ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </div>
              </button>
              {openSection === 'cloud' && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-500 leading-relaxed flex-1">
                      设置专属同步口令，数据会加密备份到你的 Cloudflare 云端；换机或清缓存时输入同一口令即可找回。
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const next = { ...cloudCfg, autoSync: !cloudCfg.autoSync };
                        setCloudCfg(next);
                        saveCloudSyncConfig(next);
                      }}
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        cloudCfg.autoSync
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      自动同步 {cloudCfg.autoSync ? '开' : '关'}
                    </button>
                  </div>

                  <input
                    type="password"
                    value={cloudCfg.syncKey}
                    onChange={(e) => {
                      const next = { ...cloudCfg, syncKey: e.target.value };
                      setCloudCfg(next);
                      saveCloudSyncConfig(next);
                    }}
                    placeholder="输入至少 4 位专属同步口令（如手机号或自定义密码）"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-sky-400 focus:outline-none"
                  />

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={async () => {
                        setCloudBusy(true);
                        setCloudNote(null);
                        const res = await pushCloudBackup(cloudCfg.syncKey);
                        setCloudBusy(false);
                        setCloudCfg(loadCloudSyncConfig());
                        setCloudNote(res.message);
                        if (res.ok) onNotify?.('已同步备份到云端');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white py-2.5 font-semibold"
                    >
                      <CloudUpload className="w-4 h-4" />
                      立即备份到云端
                    </button>
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={async () => {
                        setCloudBusy(true);
                        setCloudNote(null);
                        const res = await pullCloudBackup(cloudCfg.syncKey);
                        setCloudBusy(false);
                        if (res.ok) {
                          setCloudCfg(loadCloudSyncConfig());
                          await onRefreshAll();
                          onNotify?.(res.message);
                        }
                        setCloudNote(res.message);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 disabled:opacity-50 text-sky-700 py-2.5 font-semibold"
                    >
                      <CloudDownload className="w-4 h-4" />
                      从云端恢复
                    </button>
                  </div>

                  {(cloudNote || cloudCfg.lastSyncedAt) && (
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {cloudNote ??
                        `上次同步：${new Date(cloudCfg.lastSyncedAt!).toLocaleString('zh-CN', {
                          month: 'numeric',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div>
              <button
                type="button"
                onClick={() => toggleSection('data')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Database className="w-4 h-4 text-slate-600 shrink-0" />
                  <span className="text-sm font-semibold text-slate-800">本地数据管理</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs text-slate-400">导出 / 导入 / 清空</span>
                  {openSection === 'data' ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </div>
              </button>
              {openSection === 'data' && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => void handleExportJson()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2.5 font-medium text-slate-700"
                    >
                      <Download className="w-4 h-4" />
                      导出 JSON 备份
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportCsv()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2.5 font-medium text-slate-700"
                    >
                      <Download className="w-4 h-4" />
                      导出 CSV 表格
                    </button>
                    <label className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2.5 font-medium text-slate-700 cursor-pointer">
                      <Upload className="w-4 h-4" />
                      <span>从 JSON 恢复</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleRestoreJson(f);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={async () => {
                        await loadDemoData();
                        await onRefreshAll();
                        setSavedMsg('已载入 21 天示例数据');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 py-2.5 font-medium text-indigo-700"
                    >
                      载入示例数据
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm('确定清空所有本地训练与体重数据吗？（不可恢复）')) return;
                      await clearAllData();
                      await onRefreshAll();
                      setSavedMsg('已清空本地数据');
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 text-rose-600 py-2 text-xs font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    清空所有本地数据
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Group 3: 语音与智能增强 */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-400 px-2">语音与智能增强</p>
          <section className="rounded-3xl bg-white border border-slate-200/80 shadow-xs divide-y divide-slate-100 overflow-hidden">
            <div>
              <button
                type="button"
                onClick={() => toggleSection('stt')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Mic className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span className="text-sm font-semibold text-slate-800">语音转文字（iOS 桌面）</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      form.sttConfig?.enabled
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {form.sttConfig?.enabled ? '已开启' : '未开启'}
                  </span>
                  {openSection === 'stt' ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </div>
              </button>
              {openSection === 'stt' && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500 leading-relaxed flex-1">
                      开启后可在添加到主屏幕后的独立 App 中稳定录音转文字（推荐{' '}
                      <code className="text-slate-700">FunAudioLLM/SenseVoiceSmall</code>）。
                    </p>
                    <input
                      type="checkbox"
                      checked={form.sttConfig?.enabled ?? false}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          sttConfig: {
                            enabled: e.target.checked,
                            baseUrl: form.sttConfig?.baseUrl ?? 'https://api.siliconflow.cn/v1',
                            apiKey: form.sttConfig?.apiKey ?? '',
                            model: form.sttConfig?.model ?? 'FunAudioLLM/SenseVoiceSmall',
                          },
                        })
                      }
                      className="w-4 h-4 accent-indigo-600 shrink-0"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">接口地址与模型</span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          sttConfig: {
                            enabled: true,
                            baseUrl: 'https://api.siliconflow.cn/v1',
                            apiKey: form.sttConfig?.apiKey ?? '',
                            model: 'FunAudioLLM/SenseVoiceSmall',
                          },
                        })
                      }
                      className="rounded-full bg-indigo-50 text-indigo-600 px-2.5 py-0.5 text-[11px] font-medium hover:bg-indigo-100"
                    >
                      一键填硅基流动免费预设
                    </button>
                  </div>
                  <input
                    type="url"
                    placeholder="Base URL（如 https://api.siliconflow.cn/v1）"
                    value={form.sttConfig?.baseUrl ?? 'https://api.siliconflow.cn/v1'}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        sttConfig: {
                          enabled: form.sttConfig?.enabled ?? false,
                          baseUrl: e.target.value,
                          apiKey: form.sttConfig?.apiKey ?? '',
                          model: form.sttConfig?.model ?? 'FunAudioLLM/SenseVoiceSmall',
                        },
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                  />
                  <input
                    type="password"
                    placeholder="API Key（仅保存在本机浏览器）"
                    value={form.sttConfig?.apiKey ?? ''}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        sttConfig: {
                          enabled: form.sttConfig?.enabled ?? false,
                          baseUrl: form.sttConfig?.baseUrl ?? 'https://api.siliconflow.cn/v1',
                          apiKey: e.target.value,
                          model: form.sttConfig?.model ?? 'FunAudioLLM/SenseVoiceSmall',
                        },
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                  />
                  <input
                    type="text"
                    placeholder="语音模型（如 FunAudioLLM/SenseVoiceSmall / whisper-1）"
                    value={form.sttConfig?.model ?? 'FunAudioLLM/SenseVoiceSmall'}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        sttConfig: {
                          enabled: form.sttConfig?.enabled ?? false,
                          baseUrl: form.sttConfig?.baseUrl ?? 'https://api.siliconflow.cn/v1',
                          apiKey: form.sttConfig?.apiKey ?? '',
                          model: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveProfile('stt', '语音配置已保存')}
                    className={`w-full rounded-xl text-white py-2 font-medium transition-colors ${
                      savedSection === 'stt' ? 'bg-emerald-600' : 'bg-slate-900'
                    }`}
                  >
                    {savedSection === 'stt' ? '✓ 已保存' : '保存语音配置'}
                  </button>
                </div>
              )}
            </div>

            <div>
              <button
                type="button"
                onClick={() => toggleSection('ai')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-sm font-semibold text-slate-800">AI 增强解析</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      form.aiConfig.enabled
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {form.aiConfig.enabled ? '已开启' : '未开启'}
                  </span>
                  {openSection === 'ai' ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </div>
              </button>
              {openSection === 'ai' && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-2 text-xs">
                  <div className="flex items-center justify-between pb-1">
                    <span className="text-[11px] text-slate-500">启用 OpenAI 兼容接口增强运动解析</span>
                    <input
                      type="checkbox"
                      checked={form.aiConfig.enabled}
                      onChange={(e) =>
                        setForm({ ...form, aiConfig: { ...form.aiConfig, enabled: e.target.checked } })
                      }
                      className="w-4 h-4 accent-indigo-600"
                    />
                  </div>
                  <input
                    type="url"
                    placeholder="Base URL（如 https://api.deepseek.com/v1）"
                    value={form.aiConfig.baseUrl}
                    onChange={(e) =>
                      setForm({ ...form, aiConfig: { ...form.aiConfig, baseUrl: e.target.value } })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                  />
                  <input
                    type="password"
                    placeholder="API Key（仅保存在本机浏览器）"
                    value={form.aiConfig.apiKey}
                    onChange={(e) =>
                      setForm({ ...form, aiConfig: { ...form.aiConfig, apiKey: e.target.value } })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                  />
                  <input
                    type="text"
                    placeholder="模型名称（如 deepseek-chat / gpt-4o-mini）"
                    value={form.aiConfig.model}
                    onChange={(e) =>
                      setForm({ ...form, aiConfig: { ...form.aiConfig, model: e.target.value } })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveProfile('ai', 'AI 配置已保存')}
                      className={`flex-1 rounded-xl text-white py-2 font-medium transition-colors ${
                        savedSection === 'ai' ? 'bg-emerald-600' : 'bg-slate-900'
                      }`}
                    >
                      {savedSection === 'ai' ? '✓ 已保存' : '保存 AI 配置'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setAiTestResult('测试中...');
                        const res = await testAiConnection(form.aiConfig);
                        setAiTestResult(res.message);
                      }}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700"
                    >
                      测试连接
                    </button>
                  </div>
                  {aiTestResult && <p className="text-xs text-indigo-600">{aiTestResult}</p>}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">我的</h1>
          {savedMsg && <span className="text-xs font-medium text-emerald-600">{savedMsg}</span>}
        </div>
        <button
          type="button"
          onClick={() => setSubView('system')}
          className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200/90 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 active:scale-95 transition-all"
        >
          <Settings className="w-3.5 h-3.5 text-slate-500" />
          <span>设置</span>
        </button>
      </div>

      {/* Step 1: Collapsible Personal Info */}
      <section className="rounded-3xl bg-white border border-slate-200/80 shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => setProfileExpanded((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50/60 transition-colors"
        >
          <div className="min-w-0 flex items-center gap-2">
            <Sliders className="w-4 h-4 text-indigo-600 shrink-0" />
            <span className="text-sm font-semibold text-slate-800 shrink-0">个人基础信息</span>
            {!profileExpanded && (
              <span className="text-xs text-slate-400 truncate tabular-nums">
                {form.heightCm}cm / {form.weightKg}kg / {form.age}岁 / {SEX_LABELS[form.sex]} /{' '}
                {GOAL_LABELS[form.fitnessGoal ?? 'maintain']}
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 shrink-0">
            {profileExpanded ? '收起' : '编辑'}
            {profileExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </span>
        </button>

        {profileExpanded && (
          <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
            <div className="grid grid-cols-2 gap-2.5 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-slate-500">身高 (cm)</span>
            <input
              type="number"
              inputMode="decimal"
              value={numInputs.heightCm}
              onChange={(e) => handleNumericChange('heightCm', e.target.value)}
              onBlur={() => handleNumericBlur('heightCm', 175, { min: 80, max: 240 })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-500">当前体重 (kg)</span>
            <input
              type="number"
              step="0.1"
              inputMode="decimal"
              value={numInputs.weightKg}
              onChange={(e) => handleNumericChange('weightKg', e.target.value)}
              onBlur={() => handleNumericBlur('weightKg', 70, { min: 25, max: 250 })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-500">年龄</span>
            <input
              type="number"
              min={12}
              max={90}
              inputMode="numeric"
              value={numInputs.age}
              onChange={(e) => handleNumericChange('age', e.target.value)}
              onBlur={() => handleNumericBlur('age', 28, { min: 12, max: 90 })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-500">性别</span>
            <select
              value={form.sex}
              onChange={(e) => setForm({ ...form, sex: e.target.value as 'male' | 'female' })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <option value="male">男</option>
              <option value="female">女</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 col-span-2">
            <span className="text-slate-500">单只哑铃重量 (kg)</span>
            <input
              type="number"
              step="0.5"
              inputMode="decimal"
              value={numInputs.dumbbellWeightKg}
              onChange={(e) => handleNumericChange('dumbbellWeightKg', e.target.value)}
              onBlur={() => handleNumericBlur('dumbbellWeightKg', 10, { min: 0.5, max: 100 })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
            />
          </label>

          {/* Fitness Goal */}
          <div className="col-span-2 space-y-1">
            <span className="text-slate-500">训练目标</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['cut', '减脂'],
                  ['maintain', '塑形维持'],
                  ['bulk', '增肌'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setForm({ ...form, fitnessGoal: id })}
                  className={`rounded-xl py-2 font-semibold transition-all ${
                    (form.fitnessGoal ?? 'maintain') === id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Activity Level */}
          <div className="col-span-2 space-y-1">
            <span className="text-slate-500">日常活动量</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['sedentary', '久坐办公'],
                  ['light', '轻度活动'],
                  ['moderate', '经常走动'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setForm({ ...form, activityLevel: id })}
                  className={`rounded-xl py-2 font-semibold transition-all ${
                    (form.activityLevel ?? 'light') === id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Circumferences for US Navy Body Fat & WHR */}
          <div className="col-span-2 space-y-1 pt-1">
            <span className="text-slate-500">围度（选填，用于精准体脂 & 腰臀比）</span>
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="number"
                step="0.5"
                inputMode="decimal"
                placeholder="腰围 cm"
                value={numInputs.waistCm}
                onChange={(e) => handleNumericChange('waistCm', e.target.value, { optional: true })}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 tabular-nums text-xs"
              />
              <input
                type="number"
                step="0.5"
                inputMode="decimal"
                placeholder="颈围 cm"
                value={numInputs.neckCm}
                onChange={(e) => handleNumericChange('neckCm', e.target.value, { optional: true })}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 tabular-nums text-xs"
              />
              <input
                type="number"
                step="0.5"
                inputMode="decimal"
                placeholder="臀围 cm"
                value={numInputs.hipCm}
                onChange={(e) => handleNumericChange('hipCm', e.target.value, { optional: true })}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 tabular-nums text-xs"
              />
            </div>
          </div>
        </div>

            <button
              type="button"
              onClick={async () => {
                await handleSaveProfile('profile', '个人基础信息已保存');
                setProfileExpanded(false);
              }}
              className={`w-full rounded-2xl text-white font-semibold py-2 text-xs transition-colors ${
                savedSection === 'profile' ? 'bg-emerald-600' : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {savedSection === 'profile' ? '✓ 已保存' : '保存并收起'}
            </button>
          </div>
        )}
      </section>

      {/* Step 2: Human Body Model & Real-time Calculated Metrics */}
      <BodyMetricsCard
        heightCm={form.heightCm}
        weightKg={form.weightKg}
        weights={weights}
        sex={form.sex}
        weeklyDaysGoal={form.weeklyDaysGoal}
        age={form.age}
        fitnessGoal={form.fitnessGoal}
        activityLevel={form.activityLevel}
        todayDayType={todayDayType}
        recentAvgBurnKcal={recentAvgBurnKcal}
        recentActiveDays={recentActiveDays}
        recentSpanDays={recentSpanDays}
        anchorWeightDate={anchorWeightDate}
        burnSinceWeightKcal={burnSinceWeightKcal}
        cumulativeLostJin={cumulativeLostJin}
        waistCm={form.waistCm}
        neckCm={form.neckCm}
        hipCm={form.hipCm}
        bodyFatPct={profile.bodyFatPct}
        dietMode={form.dietMode ?? 'dual'}
        cycleStartDate={form.cycleStartDate}
        cheatMeals={form.cheatMeals ?? []}
        onSaveCheatMeals={async (nextCheatMeals, toastMsg) => {
          setForm((prev) => ({ ...prev, cheatMeals: nextCheatMeals }));
          await onUpdateProfile({ cheatMeals: nextCheatMeals }, toastMsg);
        }}
        onChangeDietMode={async (nextMode, resetStartDate) => {
          const nextStart =
            nextMode === 'cycle112113'
              ? resetStartDate || form.cycleStartDate || todayDateStr()
              : form.cycleStartDate;
          setForm((prev) => ({ ...prev, dietMode: nextMode, cycleStartDate: nextStart }));
          await onUpdateProfile(
            { dietMode: nextMode, cycleStartDate: nextStart },
            nextMode === 'cycle112113' ? '已切换至 112113 碳循环模式' : '已切回双日碳循环模式',
          );
        }}
        onApplyGoals={async (dailyKcalGoal, weeklyKcalGoal) => {
          setForm((prev) => ({ ...prev, dailyKcalGoal, weeklyKcalGoal }));
          setNumInputs((prev) => ({
            ...prev,
            dailyKcalGoal: String(dailyKcalGoal),
            weeklyKcalGoal: String(weeklyKcalGoal),
          }));
          await onUpdateProfile(
            { dailyKcalGoal, weeklyKcalGoal },
            `已应用并保存推荐目标 ${dailyKcalGoal} kcal/天`,
          );
          setSavedMsg(`已保存目标 ${dailyKcalGoal} kcal/天`);
          setTimeout(() => setSavedMsg(null), 2500);
        }}
      />
    </div>
  );
}
