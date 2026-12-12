import { loadConfig } from './config.js';
import { prisma } from './db.js';
import { AlphaVantageProvider } from './providers/alpha-vantage.js';
import { SecEdgarProvider } from './providers/sec.js';
import { IngestionService } from './ingestion.js';
import { buildApp } from './app.js';
import { MarketDataGateway } from './market-data-gateway.js';

const config = loadConfig();
const market = new AlphaVantageProvider(config.ALPHA_VANTAGE_API_KEY);
const sec = new SecEdgarProvider(config.SEC_USER_AGENT);
const gateway = new MarketDataGateway(prisma, market, sec);
const ingestion = new IngestionService(prisma, gateway);
const app = await buildApp({ db: prisma, gateway, ingestion, adminToken: config.ADMIN_SYNC_TOKEN, webOrigin: config.WEB_ORIGIN });

const shutdown = async () => { await app.close(); await prisma.$disconnect(); process.exit(0); };
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
await app.listen({ port: config.API_PORT, host: '0.0.0.0' });
