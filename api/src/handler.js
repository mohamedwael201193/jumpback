// Serverless entry point for the same app.
//
// The service is a plain Express app with no database on the read path, so it
// runs unchanged as a single serverless function on any host that speaks
// (req, res): a Vercel function can require this file and export it, and every
// route under /health, /stats, /receipts, /ladders and /verify-data answers from
// the chain exactly as it does on Render.
//
//   // web/api/[...path].ts (the lead's file, not this repo's api/)
//   import handler from '../../api/src/handler.js';
//   export default handler;
//
// Nothing here holds a key, a connection pool or per-request state that a
// cold start would lose: the only cache is the 30-second chain index, and a
// cold start simply reads the chain again.
const app = require('./server');

module.exports = app;
module.exports.default = app;
