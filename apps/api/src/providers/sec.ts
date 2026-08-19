import type { FilingData } from '@market-beacon/shared';
import { ProviderError } from '../errors.js';

export interface SecDataProvider { getFilings(cik: string): Promise<FilingData[]>; getCompanyFacts(cik: string): Promise<Record<string, unknown>> }

export class SecEdgarProvider implements SecDataProvider {
  private lastRequestAt = 0;
  constructor(private readonly userAgent: string, private readonly fetcher: typeof fetch = fetch) {}
  private async request(path: string): Promise<any> {
    const wait = Math.max(0, 120 - (Date.now() - this.lastRequestAt));
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    this.lastRequestAt = Date.now();
    let response: Response;
    try { response = await this.fetcher(`https://data.sec.gov${path}`, { headers: { 'User-Agent': this.userAgent, Accept: 'application/json' } }); }
    catch { throw new ProviderError('SEC EDGAR is currently unreachable.', 'NETWORK_ERROR', 'SEC_EDGAR', true); }
    if (!response.ok) throw new ProviderError(`SEC EDGAR returned HTTP ${response.status}.`, response.status === 404 ? 'INVALID_SYMBOL' : response.status === 429 ? 'RATE_LIMITED' : 'NETWORK_ERROR', 'SEC_EDGAR', response.status === 429 || response.status >= 500);
    try { return await response.json(); } catch { throw new ProviderError('SEC EDGAR returned malformed JSON.', 'DATA_VALIDATION_ERROR', 'SEC_EDGAR'); }
  }
  async getFilings(cik: string): Promise<FilingData[]> {
    const padded = cik.padStart(10, '0');
    const data = await this.request(`/submissions/CIK${padded}.json`);
    const recent = data.filings?.recent;
    if (!recent) return [];
    const allowed = new Set(['10-K', '10-Q', '8-K', '20-F', '6-K']);
    return recent.accessionNumber.map((accession: string, index: number) => ({ accessionNumber: accession, formType: recent.form[index], filingDate: recent.filingDate[index], reportDate: recent.reportDate[index] || null, primaryDocument: recent.primaryDocument[index] || null, filingUrl: `https://www.sec.gov/Archives/edgar/data/${Number(padded)}/${accession.replaceAll('-', '')}/${recent.primaryDocument[index]}` })).filter((filing: FilingData) => allowed.has(filing.formType)).slice(0, 40);
  }
  getCompanyFacts(cik: string): Promise<Record<string, unknown>> { return this.request(`/api/xbrl/companyfacts/CIK${cik.padStart(10, '0')}.json`); }
}
