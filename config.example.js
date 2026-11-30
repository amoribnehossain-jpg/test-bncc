// BMARPC BNCC Air Wing - Frontend Configuration
// Copy this file to config.js and update the values
// Load this script BEFORE any other scripts in your HTML files

// ──────────────────────────────────────────────
// API Configuration (Required)
// ──────────────────────────────────────────────
// Your backend API URL (e.g., Render, Railway, local)
// Must include protocol and no trailing slash
window.ENV = {
  API_URL: 'https://your-backend-api.onrender.com',
  // Or for local development:
  // API_URL: 'http://localhost:3000'
};

// ──────────────────────────────────────────────
// Usage
// ──────────────────────────────────────────────
// In your HTML files, load this first:
// <script src="config.js"></script>
// <script src="script.js"></script>
//
// Then use window.ENV.API_URL in your JavaScript:
// fetch(window.ENV.API_URL + '/login', ...)