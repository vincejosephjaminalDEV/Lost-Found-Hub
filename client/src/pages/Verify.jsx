import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { ItemImage, Loading, PageHeader, TypeBadge } from '../components/ui';

export default function Verify() {
  const { id } = useParams();
  const { toast } = useApp();
  const nav = useNavigate();
  const [item, setItem] = useState(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.get('/items/' + id).then(setItem).catch((e) => setError(e.message)); }, [id]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (text.trim().length < 10) return setError('Please describe the unique characteristic in at least 10 characters.');
    setBusy(true);
    try {
      await api.post(`/items/${id}/claims`, { verification_description: text });
      toast('Verification submitted. You will be notified of the decision.');
      nav('/my-reports', { replace: true });
    } catch (err) { setError(err.message); setBusy(false); }
  };

  if (!item) return error ? <div className="alert error">{error}</div> : <Loading />;
  return (
    <>
      <Link className="back" to={`/items/${id}`}><ArrowLeft size={16} /> Back to item</Link>
      <PageHeader title="Unique Identity Verification" subtitle="Help us confirm that this item really belongs to you." />
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.4fr)', alignItems: 'start' }}>
        <div className="card item-card"><ItemImage src={item.image_path} alt={item.name} />
          <div className="item-body"><div className="badges"><TypeBadge item={item} /></div><h3>{item.name}</h3>
            <p className="meta">{item.category} · {item.location}</p></div></div>
        <form className="card card-pad" onSubmit={submit}>
          <div className="alert info"><strong><ShieldCheck size={15} style={{ verticalAlign: -3 }} /> How verification works</strong>
            <ol style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              <li>Describe one unique detail of the item that is <b>not visible</b> in the public listing (a scratch, sticker, custom tag, hidden mark...).</li>
              <li>The {item.source === 'office' ? 'Office Staff' : 'finder'} compares it with the real item. Nothing is approved automatically.</li>
              <li>You will get a notification when your claim is approved or rejected.</li>
            </ol></div>
          {error && <div className="alert error" role="alert">{error}</div>}
          <div className="field"><label htmlFor="v">Unique characteristic *</label>
            <textarea id="v" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="e.g. There is a small scratch near the zipper and a sticker of a cat inside the front pocket." />
            <p className="hint">Only the authorised reviewer can read this. It is treated as supporting evidence, not guaranteed proof.</p></div>
          <button className="btn" disabled={busy}>{busy ? 'Submitting...' : 'Submit Verification'}</button>
        </form>
      </div>
    </>
  );
}
