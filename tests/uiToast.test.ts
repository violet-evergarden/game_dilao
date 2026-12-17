// Regression: ISSUE-003 — 提示消息 2 秒即自动消失，低于瞬时文字可读性下限 max(4s, 字数×400ms+2s)
// Found by /qa on 2026-12-16
// Report: .gstack/qa-reports/run-20261216T172325Z/qa-report-game_dilao-2026-12-16.md
import { describe, expect, it } from 'vitest';
import { toastLife } from '../src/ui/UIKit';

describe('瞬时提示文字可读时长', () => {
  it('（回归）toastLife 不低于可读性下限 max(4s, 字数×400ms+2s)', () => {
    for (const text of ['购买成功！', '金币不足', '出售 磨刀石，获得 11 金币', '激活烈焰共鸣：灼烧伤害 +30%']) {
      const floor = Math.max(4, text.length * 0.4 + 2);
      expect(toastLife(text), text).toBeGreaterThanOrEqual(floor);
      expect(toastLife(text), text).toBeLessThanOrEqual(12);
    }
  });
});
