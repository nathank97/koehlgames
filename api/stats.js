/* /api/stats: the scorekeeper for every game. Logic is in _lib/stats.js so it can be tested without the real database. */
const { neon } = require('@neondatabase/serverless');
const { makeHandler } = require('./_lib/stats.js');

let sql;
const query = (text, params) => (sql ||= neon(process.env.DATABASE_URL)).query(text, params);

// The live site and test versions share one database but keep separate tables, so testing never touches real stats.
module.exports = makeHandler(query, process.env.VERCEL_ENV === 'production' ? 'live' : 'test');
