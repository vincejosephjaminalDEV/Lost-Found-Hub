import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Upload } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { CATEGORIES, today } from '../utils';
import { Loading, PageHeader } from '../components/ui';

// Used for: Report Item (students), Edit Report, Office Post Item (staff), Edit Office Listing.
export default function ItemForm({ mode, edit = false }) {
  const { id } = useParams();
  const { toast, user } = useApp();
  const nav = useNavigate();
  const office = mode === 'office';
  const [f, setF] = useState({ type: 'lost', name: '', category: '', location: '', item_date: today(), description: '' });
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(edit);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (!edit) return;
    api.get('/items/' + id).then((it) => {
      if (!it.can_manage) throw new Error('You cannot edit this item.');
      setF({ type: it.type, name: it.name, category: it.category, location: it.location, item_date: it.item_date, description: it.description });
      setPreview(it.image_path); setLoading(false);
    }).catch((e) => { setError(e.message); setLoading(false); });
  }, [edit, id]);

  const pick = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Please choose an image file.');
    if (file.size > 5 * 1024 * 1024) return setError('Image must be 5MB or smaller.');
    setError(''); setFile(file); setPreview(URL.createObjectURL(file));
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!f.name.trim() || !f.category || !f.location.trim() || !f.item_date || !f.description.trim()) return setError('Please fill in all required fields.');
    const form = new FormData();
    ['name', 'category', 'location', 'item_date', 'description'].forEach((k) => form.append(k, f[k].trim()));
    if (!edit && !office) form.append('type', f.type);
    if (file) form.append('image', file);
    setBusy(true);
    try {
      if (edit) {
        await api.putForm('/items/' + id, form);
        toast('Changes saved.');
        nav(office ? `/office/items/${id}` : `/items/${id}`);
      } else {
        await api.postForm(office ? '/items/office' : '/items', form);
        toast(office ? 'Item published to the Office Branch.' : 'Report submitted. It is now waiting for Admin approval.');
        nav(office ? '/office/listings' : '/my-reports');
      }
    } catch (err) { setError(err.message); setBusy(false); }
  };

  if (loading) return <Loading />;
  if (!office && !edit && !user.can_post) return (
    <>
      <PageHeader title="Posting Access Pending" subtitle="Your account cannot publish community listings yet." />
      <div className="card card-pad form-card">
        <div className="alert info">Your posting permission has not been granted by the Lost&Found Hub administrator. You can still browse listings, message other students, and submit claims.</div>
        <p className="muted">Once the administrator approves your account, this page will become available automatically. If you believe this is a mistake, please contact the school Lost and Found administrator.</p>
        <button className="btn btn-outline" type="button" onClick={() => nav('/dashboard')}>Back to Dashboard</button>
      </div>
    </>
  );
  const found = f.type === 'found';
  const title = edit ? 'Edit Report' : office ? 'Post Recovered Item' : 'Report an Item';
  const whereLabel = office ? 'Location found / received' : found ? 'Location found' : 'Location last seen';
  const dateLabel = office ? 'Date found / received' : found ? 'Date found' : 'Date lost';

  return (
    <>
      <PageHeader title={title} subtitle={office ? 'Publish a recovered or surrendered item to the Office Branch.' : 'Tell us what you lost or found.'} />
      <form className="card card-pad form-card" onSubmit={submit}>
        {error && <div className="alert error" role="alert">{error}</div>}
        {!office && !edit && (
          <div className="field"><label>Report type</label>
            <div className="seg">
              <button type="button" className={f.type === 'lost' ? 'on' : ''} onClick={() => setF({ ...f, type: 'lost' })}>Lost Item</button>
              <button type="button" className={f.type === 'found' ? 'on' : ''} onClick={() => setF({ ...f, type: 'found' })}>Found Item</button>
            </div></div>
        )}
        <div className="field"><label htmlFor="name">Item name *</label><input id="name" value={f.name} onChange={set('name')} maxLength={100} placeholder="e.g. Black backpack" /></div>
        <div className="form-row">
          <div className="field"><label htmlFor="cat">Category *</label>
            <select id="cat" value={f.category} onChange={set('category')}><option value="">Select category...</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="field"><label htmlFor="date">{dateLabel} *</label><input id="date" type="date" max={today()} value={f.item_date} onChange={set('item_date')} /></div>
        </div>
        <div className="field"><label htmlFor="loc">{whereLabel} *</label><input id="loc" value={f.location} onChange={set('location')} placeholder="e.g. Library, 2nd floor" /></div>
        <div className="field"><label htmlFor="desc">Description *</label>
          <textarea id="desc" value={f.description} onChange={set('description')} maxLength={1000} />
          {(office || found) && <p className="hint">Tip: do NOT write unique details (stickers, scratches, tags) here. Keep them hidden so real owners can prove ownership.</p>}</div>
        <div className="field"><label>Item image (optional, max 5MB)</label>
          <label className="upload">
            {preview ? <img src={preview} alt="Preview" /> : <Upload size={28} />}
            <div>{preview ? 'Click to change image' : 'Click to upload JPG, PNG, WEBP or GIF'}</div>
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={pick} />
          </label><p className="hint">If you upload a clear photo, Lost&Found Hub can use its local CLIP image analyzer to compare visual similarity with other reports. Photos are not sent to a paid AI API.</p></div>
        <div className="actions">
          <button className="btn" disabled={busy}>{busy ? 'Saving...' : edit ? 'Save Changes' : office ? 'Publish to Office Branch' : 'Submit for Approval'}</button>
          <button type="button" className="btn btn-outline" onClick={() => nav(-1)}>Cancel</button>
        </div>
      </form>
    </>
  );
}
