import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { Loading, PageHeader } from '../components/ui';

function Bars({ title, rows }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="card card-pad"><h2>{title}</h2>
      {rows.length === 0 ? <p className="muted">No data yet.</p> : rows.map((r) => (
        <div className="bar-row" key={r.label}><span>{r.label}</span><div className="bar" style={{ width: `${(r.count / max) * 60}%` }} /><b>{r.count}</b></div>
      ))}
    </div>
  );
}

export default function OfficeReports() {
  const [s, setS] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.get('/stats/office').then(setS).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="alert error">{err}</div>;
  if (!s) return <Loading />;
  return (
    <>
      <PageHeader title="Reports" subtitle="A simple summary of Office Branch activity." />
      <div className="grid grid-3" style={{ marginBottom: 18 }}>
        <div className="card stat"><div><div className="num">{s.total_items}</div>Total office items</div></div>
        <div className="card stat"><div><div className="num">{s.pending_claims}</div>Pending claims</div></div>
        <div className="card stat"><div><div className="num">{s.resolved_items}</div>Claimed / resolved</div></div>
      </div>
      <div className="grid grid-3"><Bars title="Items by status" rows={s.by_status} /><Bars title="Items by category" rows={s.by_category} /><Bars title="Claims by status" rows={s.by_claim_status} /></div>
    </>
  );
}
