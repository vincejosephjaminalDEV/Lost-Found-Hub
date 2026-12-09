const router = require('express').Router();
const { requireAuth, requireRole } = require('../middleware/auth');
const upload = require('../middleware/upload')('image');
const messageUpload = require('../middleware/messageUpload');
const auth = require('../controllers/authController');
const items = require('../controllers/itemController');
const claims = require('../controllers/claimController');
const msgs = require('../controllers/messageController');
const notifs = require('../controllers/notificationController');
const stats = require('../controllers/statsController');
const admin = require('../controllers/adminController');

const student = requireRole('student');
const office = requireRole('office');
const adminOnly = requireRole('admin');

// Public
router.post('/auth/register', auth.register);
router.post('/auth/login', auth.login);

// Everything below needs a logged-in user
router.use(requireAuth);
router.post('/auth/logout', auth.logout);
router.get('/auth/me', auth.me);
router.put('/auth/profile', auth.updateProfile);
router.put('/auth/password', auth.changePassword);

// Administrator-only posting permission management (Office Branch is not governed here).
router.get('/admin/students', adminOnly, admin.students);
router.put('/admin/students/:id/posting-permission', adminOnly, admin.setPostingPermission);
router.get('/admin/posts', adminOnly, admin.posts);
router.put('/admin/posts/:id/review', adminOnly, admin.reviewPost);

router.get('/items', items.list);
router.get('/items/:id/matches', student, items.matches);
router.post('/items', student, upload, items.create);          // community report (students only)
router.post('/items/office', office, upload, items.create);    // office listing (staff only)
router.get('/items/:id', items.get);
router.put('/items/:id', upload, items.update);                // ownership checked in controller
router.put('/items/:id/status', items.setStatus);
router.delete('/items/:id', items.remove);

router.post('/items/:id/claims', student, claims.submit);
router.get('/items/:id/claims', claims.forItem);
router.get('/claims/mine', student, claims.mine);
router.get('/claims/office', office, claims.office);
router.put('/claims/:id/review', claims.review);
router.post('/claims/:id/approve', claims.approve);
router.post('/claims/:id/reject', claims.reject);

router.get('/conversations', student, msgs.list);
router.post('/conversations', student, msgs.start);
router.get('/conversations/:id/messages', student, msgs.messages);
router.post('/conversations/:id/messages', student, messageUpload, msgs.send);
router.put('/conversations/:id/messages/:messageId', student, msgs.edit);
router.delete('/conversations/:id/messages/:messageId', student, msgs.remove);

router.get('/notifications', notifs.list);
router.post('/notifications/read-all', notifs.readAll);
router.post('/notifications/:id/read', notifs.read);

router.get('/stats/student', student, stats.student);
router.get('/stats/office', office, stats.office);

router.use((req, res) => res.status(404).json({ error: 'Not found.' }));
module.exports = router;
