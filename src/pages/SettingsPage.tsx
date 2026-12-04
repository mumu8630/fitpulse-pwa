import {
  Check,
  Copy,
  Database,
  Download,
  FileUp,
  Play,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import {
  clearAllData,
  exportBackupJson,
  exportWorkoutsCsv,
  importBackupJson,
  loadDemoData,
  todayDateStr,
} from '../db/database';
import type { UserProfile, WeightLog, WorkoutLog } from '../db/types';
import { testAiConnection } from '../engine/aiParser';
import { parseHuaweiImportFile, type HuaweiImportPreview } from '../engine/huaweiSync';

interface SettingsPageProps {
  profile: UserProfile;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onBatchImport: (weights: WeightLog[], workouts: WorkoutLog[]) => Promise<void>;
  onRefreshAll: () => Promise<void>;
}

export function SettingsPage({ profile, onUpdateProfile, onBatchImport, onRefreshAll }: SettingsPageProps) {
  const [form, setForm] = useState(profile);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<string | null>(null);
  const [huaweiPreview, setHuaweiPreview] = useState<HuaweiImportPreview | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-app.vercel.app';
  const shortcutTemplate = `${origin}/#sync?weight=[体重]&runKm=[跑步距离]&activeKcal=[活动能量]&date=${todayDateStr()}`;

  const handleSaveProfile = async () => {
    await onUpdateProfile(form);
    setSavedMsg('个人设置已保存');
    setTimeout(() => setSavedMsg(null), 2500);
  };

  const handleCopyUrl = async () => {
    await navigator.clipboard.writeText(shortcutTemplate);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSimulateSync = () => {
    window.location.hash = `#sync?weight=${form.weightKg}&runKm=4.2&activeKcal=285&date=${todayDateStr()}`;
  };

  const handleHuaweiFile = async (file: File) => {
    const text = await file.text();
    const preview = parseHuaweiImportFile(file.name, text, profile);
    setHuaweiPreview(preview);
  };

  const handleConfirmHuaweiImport = async () => {
    if (!huaweiPreview) return;
    await onBatchImport(huaweiPreview.weights, huaweiPreview.workouts);
    setSavedMsg(`已导入 ${huaweiPreview.weights.length} 条体重、${huaweiPreview.workouts.length} 条运动记录`);
    setHuaweiPreview(null);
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
        <h1 className="text-lg font-bold text-slate-900">我的与同步中心</h1>
        {savedMsg && <span className="text-xs font-medium text-emerald-600">{savedMsg}</span>}
      </div>

      {/* Body Profile */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
          <Sliders className="w-4 h-4 text-indigo-600" />
          个人体征与周目标（用于热量计算）
        </h2>
        <div className="grid grid-cols-2 gap-2.5 text-xs">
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
            <span className="text-slate-500">单只哑铃重量 (kg)</span>
            <input
              type="number"
              step="0.5"
              value={form.dumbbellWeightKg}
              onChange={(e) => setForm({ ...form, dumbbellWeightKg: Number(e.target.value) || 10 })}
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
          <label className="flex flex-col gap-1">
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

      {/* Huawei Health Sync Center */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs space-y-3">
        <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
          <Smartphone className="w-4 h-4 text-emerald-600" />
          华为运动健康同步中心
        </h2>

        <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/70 p-3 space-y-2 text-xs text-emerald-950">
          <p className="font-semibold">方式一：iOS 快捷指令每日一键/自动同步</p>
          <ol className="list-decimal list-inside space-y-1 text-emerald-900/90 leading-relaxed">
            <li>在「华为运动健康 App → 我的 → 隐私管理 → 数据共享」开启同步到 **Apple 健康**。</li>
            <li>在 iPhone「快捷指令」新建指令：分别「查找健康样本」获取最新体重、跑步距离、活动能量。</li>
            <li>添加「打开 URL」动作，填入下方专属链接并替换中括号变量即可（可设为每天自动化运行）：</li>
          </ol>
          <div className="rounded-xl bg-white border border-emerald-200 p-2 font-mono text-[11px] break-all text-slate-700">
            {shortcutTemplate}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 text-white py-2 font-medium"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? '已复制模板' : '复制同步 URL 模板'}
            </button>
            <button
              type="button"
              onClick={handleSimulateSync}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-300 bg-white text-emerald-800 px-3 py-2 font-medium"
            >
              <Play className="w-3.5 h-3.5" />
              模拟同步
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2 text-xs">
          <p className="font-semibold text-slate-800">方式二：导入华为运动健康历史 CSV / JSON</p>
          <p className="text-slate-500">支持导入华为隐私中心导出的体重与运动历史文件，自动按日期去重。</p>
          <label className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 font-medium text-slate-700 cursor-pointer">
            <FileUp className="w-4 h-4 text-indigo-600" />
            <span>选择 CSV / JSON 文件</span>
            <input
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleHuaweiFile(f);
              }}
            />
          </label>

          {huaweiPreview && (
            <div className="rounded-xl bg-white border border-indigo-200 p-2.5 space-y-2">
              <p className="font-medium text-slate-800">
                解析结果：{huaweiPreview.weights.length} 条体重，{huaweiPreview.workouts.length} 条运动
                {huaweiPreview.skippedRows > 0 ? `（跳过 ${huaweiPreview.skippedRows} 行）` : ''}
              </p>
              {huaweiPreview.warnings.map((w, idx) => (
                <p key={idx} className="text-amber-600">
                  {w}
                </p>
              ))}
              <button
                type="button"
                onClick={() => void handleConfirmHuaweiImport()}
                className="w-full rounded-xl bg-indigo-600 text-white py-2 font-semibold"
              >
                确认合并导入
              </button>
            </div>
          )}
        </div>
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
