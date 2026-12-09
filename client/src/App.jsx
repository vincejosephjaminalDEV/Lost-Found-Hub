import { Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context/AppContext';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import ItemsList from './pages/ItemsList';
import ItemForm from './pages/ItemForm';
import MyReports from './pages/MyReports';
import ItemDetails from './pages/ItemDetails';
import Verify from './pages/Verify';
import Messages from './pages/Messages';
import Profile from './pages/Profile';
import OfficeDashboard from './pages/OfficeDashboard';
import OfficeListings from './pages/OfficeListings';
import ManageClaims from './pages/ManageClaims';
import OfficeReports from './pages/OfficeReports';
import AdminUsers from './pages/AdminUsers';
import AdminPosts from './pages/AdminPosts';

const home = (u) => (u.is_admin ? '/admin/users' : u.role === 'office' ? '/office' : '/dashboard');

// Must be logged in
function Protected() {
  const { user, loading } = useApp();
  if (loading) return <Loading />;
  return user ? <Layout /> : <Navigate to="/login" replace />;
}
// Must have a specific role (the server enforces this too - this only avoids showing the wrong pages)
function Role({ role, children }) {
  const { user } = useApp();
  const allowed = user.role === role && !(role === 'office' && user.is_admin);
  return allowed ? children : <Navigate to={home(user)} replace />;
}
function Guest({ children }) {
  const { user, loading } = useApp();
  if (loading) return <Loading />;
  return user ? <Navigate to={home(user)} replace /> : children;
}
const S = ({ children }) => <Role role="student">{children}</Role>;
const O = ({ children }) => <Role role="office">{children}</Role>;
function Admin({ children }) { const { user } = useApp(); return user.is_admin ? children : <Navigate to={home(user)} replace />; }

export default function App() {
  const { user } = useApp();
  return (
    <Routes>
      <Route path="/login" element={<Guest><Login /></Guest>} />
      <Route path="/register" element={<Guest><Login register /></Guest>} />
      <Route element={<Protected />}>
        <Route path="/" element={user ? <Navigate to={home(user)} replace /> : null} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/admin/users" element={<Admin><AdminUsers /></Admin>} />
        <Route path="/admin/posts" element={<Admin><AdminPosts /></Admin>} />

        <Route path="/dashboard" element={<S><Dashboard /></S>} />
        <Route path="/lost" element={<S><ItemsList type="lost" source="community" title="Lost Items" subtitle="Items that students are looking for." /></S>} />
        <Route path="/found" element={<S><ItemsList type="found" source="community" title="Found Items" subtitle="Items found by students. Think one is yours? Verify ownership." /></S>} />
        <Route path="/office-branch" element={<S><ItemsList source="office" title="Office Branch" subtitle="Items officially received by the Lost and Found Office (Main Branch)." /></S>} />
        <Route path="/report" element={<S><ItemForm mode="community" /></S>} />
        <Route path="/my-reports" element={<S><MyReports /></S>} />
        <Route path="/items/:id" element={<S><ItemDetails /></S>} />
        <Route path="/items/:id/edit" element={<S><ItemForm mode="community" edit /></S>} />
        <Route path="/items/:id/verify" element={<S><Verify /></S>} />
        <Route path="/messages" element={<S><Messages /></S>} />

        <Route path="/office" element={<O><OfficeDashboard /></O>} />
        <Route path="/office/listings" element={<O><OfficeListings /></O>} />
        <Route path="/office/post" element={<O><ItemForm mode="office" /></O>} />
        <Route path="/office/claims" element={<O><ManageClaims /></O>} />
        <Route path="/office/reports" element={<O><OfficeReports /></O>} />
        <Route path="/office/items/:id" element={<O><ItemDetails /></O>} />
        <Route path="/office/items/:id/edit" element={<O><ItemForm mode="office" edit /></O>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
