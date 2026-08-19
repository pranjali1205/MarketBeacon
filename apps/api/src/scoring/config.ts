export const scoringWeights = { quality: 0.25, growth: 0.20, valuation: 0.20, pullback: 0.20, risk: 0.15 } as const;
export const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
