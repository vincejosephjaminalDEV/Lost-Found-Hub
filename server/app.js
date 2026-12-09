require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
const db = require('./config/db');
const createStore = require('./config/sessionStore');

const app = express();
const isProd = process.env.NODE_ENV === 'production';
if (!process.env.SESSION_SECRET) console.warn('⚠  SESSION_SECRET not set - using an insecure development secret.');

app.use(express.json({ limit: '1mb' }));
app.use(session({
  name: 'foundit.sid',
  secret: process.env.SESSION_SECRET || 'dev-only-secret-change-me',
  resave: false,
  saveUninitialized: false,
  store: createStore(session, db),
  cookie: { httpOnly: true, sameSite: 'lax', secure: isProd && process.env.COOKIE_SECURE === 'true', maxAge: 7 * 24 * 60 * 60 * 1000 },
}));

app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  index: false, dotfiles: 'ignore',
  setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'), // never let a file be treated as HTML/script
}));
app.use('/api', require('./routes'));

// Serve the built React app when it exists (npm start)
const dist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`FoundIt API running on http://localhost:${PORT}`));
