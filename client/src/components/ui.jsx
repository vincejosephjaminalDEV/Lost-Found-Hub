import { Link } from 'react-router-dom';
import { Package, MapPin, Calendar, Building2 } from 'lucide-react';
import { fmtDate, initials, statusColor } from '../utils';

export const StatusBadge = ({ status }) => <span className={`badge ${statusColor(status)}`}>{status}</span>;

export const TypeBadge = ({ item }) => (
  <>
    <span className={`badge ${item.type === 'lost' ? 'red-solid' : 'green-solid'}`}>{item.type === 'lost' ? 'Lost' : 'Found'}</span>
    {item.source === 'office' && <span className="badge navy"><Building2 size={12} /> Office · Main Branch</span>}
  </>
);

export const ItemImage = ({ src, alt, className = '' }) =>
  src ? <img src={src} alt={alt} className={`item-img ${className}`} loading="lazy" />
      : <div className={`item-img placeholder ${className}`}><Package size={36} /></div>;

export const Avatar = ({ name, size = 36 }) => (
  <div className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials(name)}</div>
);

export const Loading = ({ text = 'Loading...' }) => <div className="state">{text}</div>;
export const Empty = ({ icon: Icon = Package, title, children }) => (
  <div className="state empty"><Icon size={34} /><strong>{title}</strong>{children && <p>{children}</p>}</div>
);

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="page-header">
      <div><h1>{title}</h1>{subtitle && <p className="muted">{subtitle}</p>}</div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}

export function ItemCard({ item, to }) {
  return (
    <div className="card item-card">
      <ItemImage src={item.image_path} alt={item.name} />
      <div className="item-body">
        <div className="badges"><TypeBadge item={item} /></div>
        <h3>{item.name}</h3>
        <p className="meta"><MapPin size={14} /> {item.location}</p>
        <p className="meta"><Calendar size={14} /> {fmtDate(item.item_date)} · Posted {fmtDate(item.created_at)}</p>
        <div className="item-foot">
          <StatusBadge status={item.status} />
          <Link className="btn btn-sm" to={to}>View Details</Link>
        </div>
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, message, confirmText = 'Delete', onConfirm, onCancel, busy }) {
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <p>{message}</p>
        <div className="modal-actions">
          <button className="btn btn-outline" onClick={onCancel}>Cancel</button>
          <button className="btn btn-danger" onClick={onConfirm} disabled={busy}>{busy ? 'Please wait...' : confirmText}</button>
        </div>
      </div>
    </div>
  );
}
