console.log('🔄 Starting server...');

const express = require('express');
const cors = require('cors');

require('dotenv').config();
console.log('✅ dotenv loaded');
console.log('🔍 DB_HOST:', process.env.DB_HOST);
console.log('🔍 PORT:', process.env.PORT);

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

console.log('🔄 Loading routes...');

try {
  const authRoutes = require('./routes/auth');
  const resultsRoutes = require('./routes/results');
  const adminRoutes = require('./routes/admin');

  app.use('/api/auth', authRoutes);
  app.use('/api/results', resultsRoutes);
  app.use('/api/admin', adminRoutes);
  console.log('✅ Routes loaded');
} catch (err) {
  console.error('❌ Route error:', err.message);
}

app.get('/', (req, res) => {
  res.json({ message: '✅ Despo Result Portal API is running' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
}).on('error', (err) => {
  console.error('❌ Server error:', err.message);
});

process.on('uncaughtException', (err) => {
  console.error('❌ Uncaught Exception:', err.message);
});