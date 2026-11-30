// BMARPC BNCC Air Wing - Frontend Configuration
// This file is loaded BEFORE other scripts in HTML files
// For production, update API_URL to your deployed backend URL

// ──────────────────────────────────────────────
// API Configuration
// ──────────────────────────────────────────────
// Backend API URL - Update this for your deployment
window.ENV = {
  // Production (deployed backend on Render/Railway/Heroku)
  API_URL: 'https://bncc-backend.onrender.com',

  // Local development (uncomment and comment above for local testing)
  // API_URL: 'http://localhost:3000'
};