import { Info, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { metricEducation } from './education';
import type { Freshness, SignalWithCompany } from './types';

export const money = (value: number | null | undefined, compact = false) => value == null ? 'Data unavailable' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: compact ? 'compact' : 'standard', maximumFractionDigits: compact ? 1 : 2 }).format(value);
export const pct = (value: number | null | undefined, storedAsRatio = false) => value == null ? 'Data unavailable' : `${(value * (storedAsRatio ? 100 : 1)).toFixed(1)}%`;
export const label = (value: string) => value.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
export const freshnessText = (freshness?: Freshness) => {
  if (!freshness || freshness.state === 'MISSING') return 'Data unavailable';
  const value = freshness.marketDate ?? freshness.retrievedAt;
  const date = value ? new Date(value).toLocaleDateString() : 'unknown date';
  return freshness.stale ? `Showing cached data from ${date}` : `Updated ${date}`;
};

export function Metric({ name, value }: { name: string; value: string }) {
  const item = metricEducation[name];
  return <div className="metric"><div className="metric-label">{item?.label ?? name}{item && <span className="tooltip"><Info size={14}/><span><b>What it means:</b> {item.meaning}<br/><b>Why care:</b> {item.care}<br/><b>High:</b> {item.high}<br/><b>Low:</b> {item.low}<br/><b>Compare with:</b> {item.compare}</span></span>}</div><strong>{value}</strong></div>;
}

export function SignalCard({ item, risk = false, watched, onWatch }: { item: SignalWithCompany; risk?: boolean; watched?: boolean; onWatch?: () => void }) {
  const latest = item.company.prices?.[0];
  const points = risk ? item.risks : item.reasons;
  return <article className="signal-card">
    <div className="card-top"><div><Link to={`/stocks/${item.company.symbol}`} className="ticker">{item.company.symbol}</Link><div className="company-name">{item.company.name}</div></div>{onWatch && <button className={`icon-button ${watched ? 'watched' : ''}`} onClick={onWatch} aria-label="Toggle watchlist"><Star size={18} fill={watched ? 'currentColor' : 'none'}/></button>}</div>
    <div className="price-row"><strong>{money(latest?.close)}</strong>{item.priceChange != null && <span className={item.priceChange >= 0 ? 'positive' : 'negative'}>{item.priceChange >= 0 ? '↑' : '↓'} {Math.abs(item.priceChange).toFixed(1)}%</span>}</div>
    <small className="muted">{freshnessText(item.company.dataFreshness?.prices)}</small>
    <div className="score"><span>{risk ? 'Risk score' : 'Opportunity score'}</span><b>{(risk ? item.riskScore : item.overallScore) == null ? '—' : Math.round((risk ? item.riskScore : item.overallScore)!)}</b></div>
    <span className={`pill ${risk ? 'risk' : ''}`}>{label(risk ? item.riskClassification : item.classification)}</span>
    <h4>{risk ? 'Why this needs caution' : 'Why this is showing up'}</h4>
    {points.length ? <ul>{points.slice(0, 3).map(reason => <li key={reason}>{reason}</li>)}</ul> : <p className="muted">No additional factors available.</p>}
  </article>;
}

export function EmptyState({ children }: { children: React.ReactNode }) { return <div className="empty">{children}</div>; }
