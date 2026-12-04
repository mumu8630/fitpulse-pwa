import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../../db/database';
import { parseHuaweiImportFile, parseSyncHash } from '../huaweiSync';

describe('huaweiSync', () => {
  it('parses #sync query parameters from iOS Shortcut', () => {
    const res = parseSyncHash('#sync?weight=69.5&runKm=4.5&activeKcal=290&date=2026-12-04', DEFAULT_PROFILE);
    expect(res).not.toBeNull();
    expect(res!.weights).toHaveLength(1);
    expect(res!.weights[0]).toMatchObject({ date: '2026-12-04', weightKg: 69.5, source: 'shortcut' });
    expect(res!.workouts).toHaveLength(1);
    expect(res!.workouts[0].totalKcal).toBe(290);
    expect(res!.workouts[0].items[0].distanceKm).toBe(4.5);
  });

  it('parses base64 payload in #sync hash', () => {
    const json = JSON.stringify([
      { date: '2026-12-03', weight: 70.1, runKm: 3 },
      { date: '2026-12-04', weight: 69.8, activeKcal: 250, sportName: '椭圆机' },
    ]);
    const bytes = new TextEncoder().encode(json);
    const b64 = btoa(String.fromCharCode(...bytes));
    const res = parseSyncHash(`#sync?payload=${encodeURIComponent(b64)}`, DEFAULT_PROFILE);
    expect(res).not.toBeNull();
    expect(res!.weights).toHaveLength(2);
    expect(res!.workouts).toHaveLength(2);
  });

  it('parses Huawei CSV export with Chinese headers and meter-to-km conversion', () => {
    const csv = `日期,体重(kg),运动类型,距离(m),热量(kcal)\n2026-12-01,70.2,户外跑步,5200,340\n2026-12-02,69.9,,0,0`;
    const preview = parseHuaweiImportFile('huawei_export.csv', csv, DEFAULT_PROFILE);
    expect(preview.warnings).toHaveLength(0);
    expect(preview.weights).toHaveLength(2);
    expect(preview.workouts).toHaveLength(1);
    expect(preview.workouts[0].items[0].distanceKm).toBe(5.2);
    expect(preview.workouts[0].totalKcal).toBe(340);
  });
});
