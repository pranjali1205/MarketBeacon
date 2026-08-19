import { Navigate, Route, Routes } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { Dashboard } from './Dashboard';
import { StockDetail } from './StockDetail';
export function App() { return <><header><a href="/" className="brand"><Activity/> MarketBeacon</a><span className="delayed">End-of-day research data</span></header><Routes><Route path="/" element={<Dashboard/>}/><Route path="/stocks/:symbol" element={<StockDetail/>}/><Route path="*" element={<Navigate to="/"/>}/></Routes><footer>Research signals only—not predictions or financial advice.</footer></>; }
