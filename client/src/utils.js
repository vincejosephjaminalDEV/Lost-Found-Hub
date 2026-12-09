export const CATEGORIES = ['Electronics', 'Bags', 'Accessories', 'School Supplies', 'Clothing', 'Other'];
export const YEAR_LEVELS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];

// SQLite stores "YYYY-MM-DD HH:MM:SS" in UTC; item dates are plain "YYYY-MM-DD".
const parse = (s) => (s.length <= 10 ? new Date(s + 'T00:00:00') : new Date(s.replace(' ', 'T') + 'Z'));
export const fmtDate = (s) => (s ? parse(s).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
export const fmtDateTime = (s) => (s ? parse(s).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export const statusColor = (s) =>
  ({ Active: 'blue', 'Pending Claim': 'orange', Pending: 'orange', Claimed: 'green', Approved: 'green', Resolved: 'green', Rejected: 'red' }[s] || 'gray');

export const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
