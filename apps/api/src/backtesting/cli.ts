import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { prisma } from '../db.js';
import { loadDataset } from './data-source.js';
import { runBacktest } from './engine.js';

loadConfig();
const args = process.argv.slice(2);
const option = (name: string, fallback: string) => { const index = args.indexOf(`--${name}`); return index >= 0 && args[index + 1] ? args[index + 1]! : fallback; };
const symbols = option('symbols', 'AAPL,MSFT,SPY,QQQ').split(',').map(item => item.trim().toUpperCase()).filter(Boolean);
const start = option('start', '2024-01-01'); const end = option('end', new Date().toISOString().slice(0, 10)); const output = option('output', 'backtest-results.json');
const outputPath = path.isAbsolute(output) ? output : path.join(fileURLToPath(new URL('../../../../', import.meta.url)), output);
if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) throw new Error('Backtest start/end must be valid YYYY-MM-DD dates with start <= end.');
try {
  const [benchmark, ...datasets] = await Promise.all(['SPY', ...symbols].map(symbol => loadDataset(prisma, symbol)));
  const report = runBacktest(datasets, benchmark!, start, end);
  await fs.writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
  console.log(`Beacon backtest ${report.version}`);
  console.log(`Range: ${start} to ${end} | Benchmark: SPY | Output: ${outputPath}`);
  for (const symbol of symbols) { const item = report.availability[symbol]!; console.log(`${symbol}: ${item.eligibleEvaluationDates} eligible, ${item.sufficientFundamentals} with point-in-time fundamentals, ${item.sufficientScoringInputs} scoreable, ${item.completeForwardOutcomes} with complete 60D outcomes`); }
  for (const summary of report.summaries) console.log(`${summary.classification}: n=${summary.sampleCount}, 20D avg=${summary.averageReturn20D === null ? 'N/A' : `${(summary.averageReturn20D * 100).toFixed(2)}%`}, win rate=${summary.winRate20D === null ? 'N/A' : `${(summary.winRate20D * 100).toFixed(1)}%`}`);
  if (!report.results.some(item => item.classification !== 'INSUFFICIENT_DATA')) console.log('No meaningful signal-performance baseline can be calculated from current point-in-time data.');
} finally { await prisma.$disconnect(); }
