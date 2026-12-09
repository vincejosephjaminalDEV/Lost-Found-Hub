import { useEffect, useState } from 'react';
import { CheckCircle, XCircle, RefreshCw, Image as ImageIcon } from 'lucide-react';
import { api } from '../services/api';
import { Loading, PageHeader, ItemImage } from '../components/ui';
import { fmtDate } from '../utils';

const FILTERS = ['Pending', 'Approved', 'Rejected'];

export default function AdminPosts() {
  const [filter, setFilter] = useState('Pending');
  const [posts, setPosts] = useState([]);
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const load = () => {
    setLoading(true); setError('');
    api.get(`/admin/posts?status=${filter}`).then((d) => setPosts(d.posts || []))
      .catch((e) => setError(e.message)).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [filter]);

  const review = async (post, decision) => {
    const note = (notes[post.id] || '').trim();
    if (decision === 'Rejected' && !note) return setError(`Add a rejection reason for “${post.name}” first.`);
    setBusy(post.id); setError('');
    try {
      await api.put(`/admin/posts/${post.id}/review`, { decision, note });
      setPosts((all) => all.filter((p) => p.id !== post.id));
    } catch (e) { setError(e.message); }
    finally { setBusy(null); }
  };

  return <>
    <PageHeader title="Post Approvals" subtitle="Review each student community listing before it becomes visible to everyone." />
    <div className="tabs">
      {FILTERS.map((f) => <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{f}</button>)}
      <button className="btn btn-outline btn-sm" style={{ marginLeft: 'auto' }} onClick={load}><RefreshCw size={15}/> Refresh</button>
    </div>
    {error && <div className="alert error" role="alert">{error}</div>}
    {loading ? <Loading /> : posts.length === 0 ? <div className="card card-pad"><p className="muted">No {filter.toLowerCase()} community posts.</p></div> :
      <div className="grid" style={{ gap: 14 }}>
        {posts.map((p) => <article className="card card-pad" key={p.id}>
          <div className="row-card" style={{ alignItems: 'flex-start', padding: 0, border: 0 }}>
            <ItemImage src={p.image_path} alt={p.name} className="thumb" />
            <div className="grow">
              <div className="badges"><span className={`badge ${p.type === 'lost' ? 'red-solid' : 'green-solid'}`}>{p.type === 'lost' ? 'Lost' : 'Found'}</span><span className="badge navy">Community</span><span className={`badge ${p.moderation_status === 'Approved' ? 'green' : p.moderation_status === 'Rejected' ? 'red' : 'orange'}`}>{p.moderation_status}</span></div>
              <h3 style={{ marginTop: 8 }}>{p.name}</h3>
              <p className="muted">{p.category} · {p.location} · {fmtDate(p.item_date)}</p>
              <p>{p.description}</p>
              <small className="muted">Submitted by {p.reporter_name} ({p.reporter_email}) · {p.student_id || 'No student ID'} · {fmtDate(p.created_at)}</small>
              {p.moderation_note && <p className="muted"><b>Previous review note:</b> {p.moderation_note}</p>}
            </div>
          </div>
          {filter === 'Pending' && <div style={{ marginTop: 16 }}>
            <label className="field"><span>Rejection reason (required only when rejecting)</span><textarea rows="2" value={notes[p.id] || ''} onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))} placeholder="Explain what needs to be corrected..." /></label>
            <div className="actions" style={{ marginTop: 10 }}>
              <button className="btn btn-success" disabled={busy === p.id} onClick={() => review(p, 'Approved')}><CheckCircle size={16}/> Approve & Publish</button>
              <button className="btn btn-danger" disabled={busy === p.id || !(notes[p.id] || '').trim()} onClick={() => review(p, 'Rejected')}><XCircle size={16}/> Reject</button>
            </div>
          </div>}
        </article>)}
      </div>}
    <p className="hint" style={{ marginTop: 14 }}><ImageIcon size={14}/> Office Branch posts are not shown here and continue to publish immediately through the Office Staff account.</p>
  </>;
}
