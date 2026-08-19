import { loadConfig } from './config.js';
import { prisma } from './db.js';
import { AlphaVantageProvider } from './providers/alpha-vantage.js';
import { SecEdgarProvider } from './providers/sec.js';
import { IngestionService } from './ingestion.js';

const config = loadConfig();
const ingestion = new IngestionService(prisma, new AlphaVantageProvider(config.ALPHA_VANTAGE_API_KEY), new SecEdgarProvider(config.SEC_USER_AGENT));
try {
  const result = await ingestion.syncSymbols(['SPY', 'QQQ', 'AAPL', 'MSFT'], { force: process.argv.includes('--force') });
  console.log(JSON.stringify(result, null, 2));
  if (result.results.some(item => !item.ok)) process.exitCode = 1;
} finally { await prisma.$disconnect(); }
