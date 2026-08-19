import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { PrismaClient, AssetType } from '@prisma/client';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const prisma = new PrismaClient();
const stocks = ['AAPL','MSFT'];
const etfs = ['SPY','QQQ'];

await Promise.all([...stocks.map(symbol => ({ symbol, assetType: AssetType.STOCK })), ...etfs.map(symbol => ({ symbol, assetType: AssetType.ETF }))].map(item =>
  prisma.company.upsert({ where: { symbol: item.symbol }, update: { assetType: item.assetType }, create: { ...item, name: item.symbol } })
));
await prisma.$disconnect();
console.log(`Seeded ${stocks.length + etfs.length} development symbols (not investment advice).`);
