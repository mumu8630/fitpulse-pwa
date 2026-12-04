import {
  ChevronDown,
  ChevronUp,
  Database,
  Download,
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
import type { UserProfile } from '../db/types';
import { testAiConnection } from '../engine/aiParser';

interface SettingsPageProps {
  profile: UserProfile;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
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

export function SettingsPage({ profile, onUpdateProfile, onRefreshAll }: SettingsPageProps) {
  const [form, setForm] = useState(profile);
  const [profileExpanded, setProfileExpanded] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [aiTestResult, setAiTestResult] = useState<string | null>(null);

  const handleSaveProfile = async () => {
    await onUpdateProfile(form);
    setSavedMsg('个人设置已保存');
    setTimeout(() => setSavedMsg(null), 2500);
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-slate-900">我的设置</h1>
        {savedMsg && <span className="text-xs font-medium text-emerald-600">{savedMsg}</span>}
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
              value={form.heightCm}
              onChange={(e) => setForm({ ...form, heightCm: Number(e.target.value) || 175 })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-500">当前体重 (kg)</span>
            <input
              type="number"
              step="0.1"
              value={form.weightKg}
              onChange={(e) => setForm({ ...form, weightKg: Number(e.target.value) || 70 })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-500">年龄</span>
            <input
              type="number"
              min={12}
              max={90}
              value={form.age}
              onChange={(e) => setForm({ ...form, age: Number(e.target.value) || 28 })}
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
              value={form.dumbbellWeightKg}
              onChange={(e) => setForm({ ...form, dumbbellWeightKg: Number(e.target.value) || 10 })}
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
                placeholder="腰围 cm"
                value={form.waistCm ?? ''}
                onChange={(e) =>
                  setForm({ ...form, waistCm: e.target.value ? Number(e.target.value) : undefined })
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 tabular-nums text-xs"
              />
              <input
                type="number"
                step="0.5"
                placeholder="颈围 cm"
                value={form.neckCm ?? ''}
                onChange={(e) =>
                  setForm({ ...form, neckCm: e.target.value ? Number(e.target.value) : undefined })
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 tabular-nums text-xs"
              />
              <input
                type="number"
                step="0.5"
                placeholder="臀围 cm"
                value={form.hipCm ?? ''}
                onChange={(e) =>
                  setForm({ ...form, hipCm: e.target.value ? Number(e.target.value) : undefined })
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 tabular-nums text-xs"
              />
            </div>
          </div>
        </div>

            <button
              type="button"
              onClick={async () => {
                await handleSaveProfile();
                setProfileExpanded(false);
              }}
              className="w-full rounded-2xl bg-indigo-600 text-white font-semibold py-2 text-xs hover:bg-indigo-700 transition-colors"
            >
              保存并收起
            </button>
          </div>
        )}
      </section>

      {/* Step 2: Human Body Model & Real-time Calculated Metrics */}
      <BodyMetricsCard
        heightCm={form.heightCm}
        weightKg={form.weightKg}
        sex={form.sex}
        weeklyDaysGoal={form.weeklyDaysGoal}
        age={form.age}
        fitnessGoal={form.fitnessGoal}
        activityLevel={form.activityLevel}
        waistCm={form.waistCm}
        neckCm={form.neckCm}
        hipCm={form.hipCm}
        onApplyGoals={(dailyKcalGoal, weeklyKcalGoal) => {
          setForm((prev) => ({ ...prev, dailyKcalGoal, weeklyKcalGoal }));
          setSavedMsg(`已填入推荐目标 ${dailyKcalGoal} kcal/天`);
          setTimeout(() => setSavedMsg(null), 2500);
        }}
      />

      {/* Step 3: Editable Calorie & Weekly Goals */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <h2 className="text-sm font-semibold text-slate-800">热量与打卡目标（可手动微调）</h2>
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-slate-500">每日目标活动热量 (kcal)</span>
            <input
              type="number"
              step="10"
              value={form.dailyKcalGoal}
              onChange={(e) => setForm({ ...form, dailyKcalGoal: Number(e.target.value) || 350 })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-500">每周热量目标 (kcal)</span>
            <input
              type="number"
              value={form.weeklyKcalGoal}
              onChange={(e) => setForm({ ...form, weeklyKcalGoal: Number(e.target.value) || 2000 })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1 col-span-2">
            <span className="text-slate-500">每周打卡天数目标</span>
            <input
              type="number"
              min={1}
              max={7}
              value={form.weeklyDaysGoal}
              onChange={(e) => setForm({ ...form, weeklyDaysGoal: Number(e.target.value) || 4 })}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 tabular-nums"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => void handleSaveProfile()}
          className="w-full rounded-2xl bg-slate-900 text-white font-semibold py-2.5 text-sm"
        >
          保存体征与目标
        </button>
      </section>

      {/* Optional AI Config */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-500" />
            可选 AI 增强解析（OpenAI 兼容）
          </h2>
          <input
            type="checkbox"
            checked={form.aiConfig.enabled}
            onChange={(e) =>
              setForm({ ...form, aiConfig: { ...form.aiConfig, enabled: e.target.checked } })
            }
            className="w-4 h-4 accent-indigo-600"
          />
        </div>
        <div className="space-y-2 text-xs">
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
              onClick={() => void handleSaveProfile()}
              className="flex-1 rounded-xl bg-slate-900 text-white py-2 font-medium"
            >
              保存 AI 配置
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
      </section>

      {/* Backup & Demo Data */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
          <Database className="w-4 h-4 text-slate-600" />
          数据备份与体验
        </h2>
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
              setSavedMsg('已载入 21 天示例数据，可切到“趋势”查看图表');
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
      </section>
    </div>
  );
}
