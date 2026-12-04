import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../../db/database';
import { buildCheckinSummary, parseSplitPlanText } from '../planParser';

describe('planParser', () => {
  it('parses multi-day split text with dumbbell and bodyweight exercises', () => {
    const raw = `
Day 1 胸与三头
哑铃卧推 4组12个
俯卧撑 3组15个
Day 2 背与二头
哑铃划船 4组12个
引体向上 4组8个
Day 3 腿与肩
高脚杯深蹲 4组12个
侧平举 4组15个
    `;
    const plan = parseSplitPlanText(raw, DEFAULT_PROFILE);
    expect(plan.days).toHaveLength(3);
    expect(plan.days[0].exercises).toHaveLength(2);
    expect(plan.days[0].exercises[0].useDumbbell).toBe('pair');
    expect(plan.days[1].exercises[0].useDumbbell).toBe('single');
    expect(plan.days[2].exercises[0].useDumbbell).toBe('single');
  });

  it('computes missed sets and applies global single dumbbell weight on check-in', () => {
    const profile = { ...DEFAULT_PROFILE, dumbbellWeightKg: 12.5 };
    const plan = parseSplitPlanText('Day 1 练胸\n哑铃卧推 4组12个\n俯卧撑 3组15个', profile);
    const day = plan.days[0];
    const summary = buildCheckinSummary(
      day,
      {
        [day.exercises[0].id]: { completedSets: 3, skipped: false }, // 缺 1 组
        [day.exercises[1].id]: { completedSets: 3, skipped: true },  // 跳过，缺 3 组
      },
      profile,
    );

    expect(summary.completedCount).toBe(1);
    expect(summary.totalCount).toBe(2);
    expect(summary.missedSets).toBe(4);
    expect(summary.items).toHaveLength(1);
    expect(summary.items[0].weightKg).toBe(25); // 12.5 * 2 (pair)
    expect(summary.totalKcal).toBeGreaterThanOrEqual(20);
  });
});
