import { describe, expect, it } from 'vitest';
import { metricEducation } from './education';

describe('metric education', () => {
  it('provides all five beginner explanations for every Stage 1 metric', () => {
    const metrics = ['peRatio', 'forwardPe', 'revenueGrowth', 'epsGrowth', 'freeCashFlow', 'totalDebt', 'roe', 'roic', 'marketCap'];
    for (const metric of metrics) {
      expect(metricEducation[metric]).toEqual(expect.objectContaining({ meaning: expect.any(String), care: expect.any(String), high: expect.any(String), low: expect.any(String), compare: expect.any(String) }));
    }
  });
});
