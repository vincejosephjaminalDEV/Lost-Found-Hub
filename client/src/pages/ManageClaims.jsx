import { useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { Empty, Loading, PageHeader } from '../components/ui';
import ClaimCard from '../components/ClaimCard';

export default function ManageClaims() {
  const { toast } = useApp();
  const [status, setStatus] = useState('Pending');
  const [claims, setClaims] = useState(null);
  const load = () => api.get('/claims/office' + (status ? `?status=${status}` : '')).then((d) => setClaims(d.claims)).catch((e) => toast(e.message, 'error'));
  useEffect(() => { setClaims(null); load(); }, [status]);

  return (
    <>
      <PageHeader title="Manage Claims" subtitle="Review ownership claims for Office Branch items." />
      <div className="tabs">
        {[['Pending', 'Pending'], ['Approved', 'Approved'], ['Rejected', 'Rejected'], ['', 'All']].map(([v, l]) => (
          <button key={l} className={status === v ? 'on' : ''} onClick={() => setStatus(v)}>{l}</button>
        ))}
      </div>
      {!claims ? <Loading /> : claims.length === 0 ? <Empty icon={ClipboardCheck} title="No claims here">Claims submitted by students will appear in this list.</Empty> :
        claims.map((c) => <ClaimCard key={c.id} claim={c} showItem onDone={load} />)}
    </>
  );
}
