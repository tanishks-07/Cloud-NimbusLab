const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const hostRoutes = require('./routes/hosts');
const settingRoutes = require('./routes/settings');
const tenantRoutes = require('./routes/tenants');
const vmRoutes = require('./routes/vms');
const eventRoutes = require('./routes/events');
const billingRoutes = require('./routes/billing');
const autoscalingRoutes = require('./routes/autoscaling');
const utilisationRoutes = require('./routes/utilisation');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function normalizeOrigin(origin) {
  return String(origin || '').trim().replace(/\/+$/, '');
}

function isAllowedVercelPreviewOrigin(origin) {
  return /^https:\/\/cloud-nimbuslab(?:-(?:[a-z0-9-]+-)?tanishk-singh)?\.vercel\.app$/i.test(origin);
}

function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  const corsOptions = {
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = normalizeOrigin(origin);
      if (
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(normalized) ||
        isAllowedVercelPreviewOrigin(normalized)
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    optionsSuccessStatus: 204,
  };

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  app.use(express.json({ limit: '1mb' }));

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'test' ? 10000 : 500,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many requests. Please slow down.' },
  });
  app.use('/api', limiter);

  // Required health check endpoint at root
  app.use('/health', healthRoutes);

  // REST API endpoints
  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/hosts', hostRoutes);
  app.use('/api/settings', settingRoutes);
  app.use('/api/tenants', tenantRoutes);
  app.use('/api/vms', vmRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/autoscaling', autoscalingRoutes);
  app.use('/api/utilisation', utilisationRoutes);

  app.get('/', (req, res) => {
    res.json({
      name: 'NimbusLab API',
      status: 'running',
      health: '/health',
    });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
