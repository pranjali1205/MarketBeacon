import { useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { EmptyState, SignalCard, freshnessText, money, pct } from './components';
import type { SignalWithCompany, Stock } from './types';

export function Dashboard() {
  const [stocks, setStocks] = useState<Stock[]>([]); const [opportunities, setOpportunities] = useState<SignalWithCompany[]>([]); const [risks, setRisks] = useState<SignalWithCompany[]>([]); const [error, setError] = useState('');
  const [watchlist, setWatchlist] = useState<string[]>(() => JSON.parse(localStorage.getItem('market-beacon-watchlist') ?? '[]'));
  useEffect(() => { Promise.all([api<Stock[]>('/api/stocks'), api<SignalWithCompany[]>('/api/opportunities'), api<SignalWithCompany[]>('/api/risks')]).then(([s, o, r]) => { setStocks(s); setOpportunities(o); setRisks(r); }).catch(e => setError(e.message)); }, []);
  const toggle = (symbol: string) => { const next = watchlist.includes(symbol) ? watchlist.filter(s => s !== symbol) : [...watchlist, symbol]; setWatchlist(next); localStorage.setItem('market-beacon-watchlist', JSON.stringify(next)); };
  const overview = ['SPY', 'QQQ'].map(symbol => stocks.find(s => s.symbol === symbol)).filter(Boolean) as Stock[];
  const watchedStocks = useMemo(() => stocks.filter(s => watchlist.includes(s.symbol)), [stocks, watchlist]);
  if (error) return <main><EmptyState>Could not load the dashboard: {error}</EmptyState></main>;
  const freshnessBySymbol = new Map(stocks.map(stock => [stock.symbol, stock.dataFreshness]));
  const withFreshness = (item: SignalWithCompany) => ({ ...item, company: { ...item.company, dataFreshness: freshnessBySymbol.get(item.company.symbol) ?? item.company.dataFreshness } });
  return <main>
    <section className="hero"><p className="eyebrow">TODAY’S RESEARCH BRIEF</p><h1>What should I pay attention to?</h1><p>Explainable signals drawn from cached end-of-day prices and company fundamentals.</p></section>
    <section><div className="section-heading"><div><p className="eyebrow">MARKET OVERVIEW</p><h2>The broad picture</h2></div><span className="muted">Latest available market session—not live</span></div><div className="overview-grid">{overview.length ? overview.map(stock => { const latest = stock.prices[0]; const prior = stock.prices[1]; const change = latest && prior ? ((latest.close - prior.close) / prior.close) * 100 : null; return <div className="market-tile" key={stock.symbol}><div><b>{stock.symbol}</b><span>{stock.symbol === 'SPY' ? 'S&P 500 proxy' : 'Nasdaq-100 proxy'} · {freshnessText(stock.dataFreshness?.prices)}</span></div><strong>{money(latest?.close)}</strong><span className={change != null && change >= 0 ? 'positive' : 'negative'}>{pct(change)}</span></div>; }) : <EmptyState>Sync SPY and QQQ to populate the market overview.</EmptyState>}</div></section>
    <section><div className="section-heading"><div><p className="eyebrow">POTENTIAL OPPORTUNITIES</p><h2>Worth a closer look</h2></div><p className="muted">Pullbacks with supporting fundamentals—not buy recommendations.</p></div><div className="card-grid">{opportunities.length ? opportunities.map(item => <SignalCard key={item.id ?? item.company.symbol} item={withFreshness(item)} watched={watchlist.includes(item.company.symbol)} onWatch={() => toggle(item.company.symbol)}/>) : <EmptyState>No opportunity signals yet. Seed the universe, then run a sync.</EmptyState>}</div></section>
    <section><div className="section-heading"><div><p className="eyebrow warning">POTENTIAL DOWNSIDE</p><h2>Setups needing caution</h2></div></div><div className="card-grid">{risks.length ? risks.map(item => <SignalCard key={item.id ?? item.company.symbol} item={withFreshness(item)} risk/>) : <EmptyState>No elevated downside signals in the cached dataset.</EmptyState>}</div></section>
    <section><div className="section-heading"><div><p className="eyebrow">WATCHLIST</p><h2>Your research queue</h2></div><span className="muted">Stored only in this browser</span></div>{watchedStocks.length ? <div className="watch-row">{watchedStocks.map(stock => <a key={stock.symbol} href={`/stocks/${stock.symbol}`}><b>{stock.symbol}</b><span>{stock.name}</span></a>)}</div> : <EmptyState>Use the star on an opportunity card to build a local watchlist.</EmptyState>}</section>
  </main>;
}
