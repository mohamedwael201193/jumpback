#!/usr/bin/env node
// Backtest of the Jumpback ladder resolution rule over 52 weeks of real Pyth SOL/USD prices.
//
// What this proves: that the rule the program runs -- a strike fixed from the
// price when the ladder opens, the first Pyth print published inside the
// ten-minute settlement window, YES when that print is above the strike, NO
// otherwise -- produces a coherent series of outcomes on a year of real market
// data, and how often a ten-minute window would have produced no print at all.
//
// What this does NOT prove: that anyone traded any of these rounds. There are no
// positions, no payouts and no counterparties here. It is a property test of the
// rule, not traction, and it must never be presented as traction.
//
// Two data sources, labelled on every row:
//   "signed-update"  the exact signed Pyth update the program would consume,
//                    fetched by publish_time. Available for the recent weeks only.
//   "1m-bar"         Pyth's own one-minute bar for the bucket containing the
//                    instant, using its open. Same feed, same publisher, but a
//                    bar open is not a signed update and could not be fed to
//                    record_print. Used only where the signed update is gone.
// Where both exist for the same instant the row carries both and the run reports
// how far the bar proxy sits from the exact print, so the proxy is measured
// rather than assumed.
//
// Usage:
//   node backtest/resolve-backtest.mjs --check        re-derive the committed JSON, no key, no network
//   PYTH_API_KEY=<free key from app.pyth.com> node backtest/resolve-backtest.mjs   re-fetch and rebuild it
//
// Output: backtest/resolve-backtest.json. No dependencies; Node 18+ is enough.

import fs from "node:fs";
import path from "node:path";

const FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
const SYMBOL = "Crypto.SOL/USD";
const HERMES = "https://pyth.dourolabs.app/hermes/v2/updates/price";
const BARS = "https://pyth.dourolabs.app/v1/fixed_rate@200ms/history";
const WEEK = 604800;
const SETTLE_LAG = 600;   // MAX_SETTLE_LAG in the program
const OPEN_MAX_AGE = 60;  // MAX_PYTH_AGE in create_ladder
const OFFSETS_BPS = [300, 600, 900, 1200];
const LADDER_END_HOUR_UTC = 20;
const WEEKS_BACK = 52;

const CHECK = process.argv.includes("--check");

// --check re-derives every row of the committed output from the rule, with no
// network and no key. It answers the question a reader actually has: is this
// file the result of the rule it claims, or just numbers someone typed.
function checkCommitted() {
  const out = path.join(path.dirname(new URL(import.meta.url).pathname), "resolve-backtest.json");
  const d = JSON.parse(fs.readFileSync(out, "utf8"));
  const weeks = Array.isArray(d.weeks) ? d.weeks : [];
  const problems = [];
  const perRung = {};
  let rounds = 0;
  let yes = 0;
  for (const w of weeks) {
    if (!w.s0 || typeof w.s0.raw !== "number") problems.push(`week ${w.index}: no open price`);
    if (!w.settle || typeof w.settle.raw !== "number") problems.push(`week ${w.index}: no settle price`);
    const pt = w.settle && w.settle.publish_time;
    if (typeof pt === "number" && (pt < w.end_ts || pt > w.end_ts + SETTLE_LAG)) {
      problems.push(`week ${w.index}: settle print at ${pt} is outside [${w.end_ts}, ${w.end_ts + SETTLE_LAG}]`);
    }
    for (const r of w.rungs || []) {
      const strike = Math.floor((w.s0.raw * (10000 + r.offset_bps)) / 10000);
      if (strike !== r.strike_raw) problems.push(`week ${w.index} +${r.offset_bps / 100}%: strike ${r.strike_raw} but the rule gives ${strike}`);
      if (r.print_raw !== w.settle.raw) problems.push(`week ${w.index} +${r.offset_bps / 100}%: print ${r.print_raw} but the week settles on ${w.settle.raw}`);
      const outcome = r.print_raw > strike ? "YES" : "NO";
      if (outcome !== r.outcome) problems.push(`week ${w.index} +${r.offset_bps / 100}%: outcome ${r.outcome} but the rule gives ${outcome}`);
      const k = `+${r.offset_bps / 100}%`;
      perRung[k] = perRung[k] || { rounds: 0, yes: 0, no: 0 };
      perRung[k].rounds += 1;
      perRung[k][outcome === "YES" ? "yes" : "no"] += 1;
      rounds += 1;
      if (outcome === "YES") yes += 1;
    }
  }
  const committed = (d.counts && d.counts.rung_outcomes) || {};
  for (const k of Object.keys(committed)) {
    const a = perRung[k] || { rounds: 0, yes: 0, no: 0 };
    for (const f of ["rounds", "yes", "no"]) {
      if (a[f] !== committed[k][f]) problems.push(`${k} ${f}: committed ${committed[k][f]}, rule gives ${a[f]}`);
    }
  }
  const all = (d.counts && d.counts.all_rungs) || {};
  if (all.rounds !== rounds) problems.push(`all rungs: committed ${all.rounds}, rule gives ${rounds}`);
  if (all.yes !== yes) problems.push(`all rungs yes: committed ${all.yes}, rule gives ${yes}`);
  if (all.no !== rounds - yes) problems.push(`all rungs no: committed ${all.no}, rule gives ${rounds - yes}`);
  const listed = (d.counts && d.counts.weeks_listed) || 0;
  if (listed !== weeks.length) problems.push(`weeks listed: committed ${listed}, file has ${weeks.length}`);

  console.log(`checked ${weeks.length} weeks and ${rounds} rung-rounds against the rule, no network and no key`);
  for (const k of Object.keys(perRung).sort()) {
    const a = perRung[k];
    console.log(`  ${k}: ${a.rounds} rounds, ${a.yes} YES, ${a.no} NO`);
  }
  console.log(`  all: ${rounds} rounds, ${yes} YES, ${rounds - yes} NO`);
  if (problems.length === 0) {
    console.log("VERDICT: every row matches the rule, and the counts match the committed counts.");
    return 0;
  }
  console.log(`VERDICT: ${problems.length} row(s) do not match the rule:`);
  for (const p of problems.slice(0, 20)) console.log(`  ${p}`);
  return 1;
}

if (CHECK) process.exit(checkCommitted());

const KEY = process.env.PYTH_API_KEY;
if (!KEY) {
  console.error("PYTH_API_KEY is not set. A free key from https://app.pyth.com is required to re-fetch the data.");
  console.error("To check the committed output instead, with no key: node backtest/resolve-backtest.mjs --check");
  process.exit(2);
}
const AUTH = { Authorization: `Bearer ${KEY}` };

async function getJson(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: AUTH });
    if (res.status === 200) return { ok: true, body: await res.json() };
    if (res.status === 404) return { ok: false, missing: true };
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      continue;
    }
    throw new Error(`${res.status} ${url}: ${(await res.text()).slice(0, 160)}`);
  }
  throw new Error(`retries exhausted: ${url}`);
}

// The exact signed update the program would consume, at or after a timestamp.
async function fetchSignedUpdate(publishTime) {
  const r = await getJson(`${HERMES}/${publishTime}?ids[]=0x${FEED_ID}&parsed=true`);
  if (!r.ok) return null;
  const p = (r.body.parsed || [])[0];
  if (!p) return null;
  return {
    publish_time: p.price.publish_time,
    price_raw: Number(p.price.price),
    expo: p.price.expo,
    price_usd: Number(p.price.price) / 10 ** -p.price.expo,
  };
}

// Pyth's one-minute bar covering the minute that contains `ts`, taking its open.
async function fetchBarOpen(ts) {
  const from = Math.floor(ts / 60) * 60;
  const r = await getJson(`${BARS}?symbol=${encodeURIComponent(SYMBOL)}&resolution=1&from=${from}&to=${from + 60}`);
  if (!r.ok) return null;
  const t = r.body.t || [];
  const o = r.body.o || [];
  const i = t.indexOf(from);
  if (i < 0 || o[i] == null) return null;
  return { bar_ts: from, open_usd: o[i], open_raw: Math.round(o[i] * 1e8) };
}

// Price at an instant, preferring the signed update and falling back to the bar.
async function priceAt(ts) {
  const exact = await fetchSignedUpdate(ts);
  if (exact) return { source: "signed-update", raw: exact.price_raw, usd: exact.price_usd, publish_time: exact.publish_time, exact };
  const bar = await fetchBarOpen(ts);
  if (bar) return { source: "1m-bar", raw: bar.open_raw, usd: bar.open_usd, publish_time: bar.bar_ts, exact: null };
  return null;
}

// The settlement print: the first print published inside [end, end + 600].
// Two calls, because the historical search only reaches five minutes past the
// timestamp asked for and the window is ten minutes wide.
async function settlePrint(end) {
  let best = null;
  for (const t of [end, end + SETTLE_LAG / 2]) {
    const u = await fetchSignedUpdate(t);
    if (u && u.publish_time >= end && u.publish_time <= end + SETTLE_LAG) {
      if (!best || u.publish_time < best.publish_time) best = u;
    }
  }
  if (best) {
    return { source: "signed-update", raw: best.price_raw, usd: best.price_usd, publish_time: best.publish_time, exact: best };
  }
  const bar = await fetchBarOpen(end);
  if (bar) return { source: "1m-bar", raw: bar.open_raw, usd: bar.open_usd, publish_time: bar.bar_ts, exact: null };
  return null;
}

function latestLadderEnd(nowSec) {
  const d = new Date(nowSec * 1000);
  const daysBack = (d.getUTCDay() - 5 + 7) % 7;
  const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - daysBack, LADDER_END_HOUR_UTC, 0, 0) / 1000;
  return end <= nowSec - SETTLE_LAG ? end : end - WEEK;
}

const usdOf = (raw) => raw / 1e8;

async function main() {
  const nowSec = Math.floor(Date.now() / 1000);
  const newestEnd = latestLadderEnd(nowSec);
  const weeks = [];
  const proxyErrors = [];

  for (let k = 0; k < WEEKS_BACK; k++) {
    const end = newestEnd - k * WEEK;
    const open = end - WEEK;

    const openPx = await priceAt(open);
    const settlePx = await settlePrint(end);
    if (!openPx && !settlePx) break; // older than either source goes back

    const row = {
      index: 0,
      open_ts: open,
      open_iso: new Date(open * 1000).toISOString(),
      end_ts: end,
      end_iso: new Date(end * 1000).toISOString(),
      s0: openPx ? { source: openPx.source, raw: openPx.raw, usd: openPx.usd, publish_time: openPx.publish_time } : null,
      settle: settlePx ? { source: settlePx.source, raw: settlePx.raw, usd: settlePx.usd, publish_time: settlePx.publish_time } : null,
      settle_lag_s: settlePx && settlePx.source === "signed-update" ? settlePx.publish_time - end : null,
      rungs: [],
    };

    // Where the signed update also exists, measure the bar proxy against it.
    if (openPx && openPx.exact) {
      const bar = await fetchBarOpen(open);
      if (bar) proxyErrors.push(Math.abs(bar.open_usd - openPx.usd) / openPx.usd);
    }

    if (row.s0 && row.settle) {
      for (const bps of OFFSETS_BPS) {
        const strikeRaw = Math.floor((row.s0.raw * (10000 + bps)) / 10000);
        row.rungs.push({
          offset_bps: bps,
          strike_raw: strikeRaw,
          strike_usd: usdOf(strikeRaw),
          print_raw: row.settle.raw,
          print_usd: row.settle.usd,
          outcome: row.settle.raw > strikeRaw ? "YES" : "NO",
        });
      }
    }
    weeks.push(row);
  }

  weeks.reverse();
  weeks.forEach((w, i) => (w.index = i));

  const complete = weeks.filter((w) => w.rungs.length === OFFSETS_BPS.length);
  const bySource = (s) => complete.filter((w) => w.settle.source === s).length;
  const rungOutcomes = {};
  for (const bps of OFFSETS_BPS) {
    const rows = complete.flatMap((w) => w.rungs.filter((r) => r.offset_bps === bps));
    rungOutcomes[`+${bps / 100}%`] = {
      rounds: rows.length,
      yes: rows.filter((r) => r.outcome === "YES").length,
      no: rows.filter((r) => r.outcome === "NO").length,
    };
  }
  const allRungs = complete.flatMap((w) => w.rungs);
  const lags = complete.filter((w) => w.settle_lag_s !== null).map((w) => w.settle_lag_s);

  const out = {
    generated_at: new Date(nowSec * 1000).toISOString(),
    source: {
      hermes: HERMES,
      bars: BARS,
      feed: "SOL/USD",
      feed_id: FEED_ID,
      note: "Real Pyth prices only. Nothing is simulated, interpolated or hand-entered.",
    },
    rule: {
      ladder_end: `Friday ${LADDER_END_HOUR_UTC}:00 UTC, weekly`,
      strike: "floor(S0 * (10000 + offset_bps) / 10000), S0 the price at ladder open",
      open: "the moment the previous ladder settled, so each ladder runs exactly one week",
      settle_window_s: SETTLE_LAG,
      settle_print: "first print with end <= publish_time <= end + 600",
      outcome: "YES when print > strike, NO otherwise",
    },
    horizon: {
      weeks_requested: WEEKS_BACK,
      weeks_covered: weeks.length,
      first_week_end: weeks.length ? weeks[0].end_iso : null,
      last_week_end: weeks[weeks.length - 1].end_iso,
    },
    counts: {
      weeks_listed: weeks.length,
      weeks_complete: complete.length,
      weeks_without_open_price: weeks.filter((w) => !w.s0).length,
      weeks_without_settle_price: weeks.filter((w) => !w.settle).length,
      weeks_settled_on_signed_update: bySource("signed-update"),
      weeks_settled_on_1m_bar: bySource("1m-bar"),
      settle_lag_max_s: lags.length ? Math.max(...lags) : null,
      settle_lag_mean_s: lags.length ? Math.round(lags.reduce((a, b) => a + b, 0) / lags.length) : null,
      bar_proxy: {
        compared: proxyErrors.length,
        max_rel_error: proxyErrors.length ? Math.max(...proxyErrors) : null,
        mean_rel_error: proxyErrors.length ? proxyErrors.reduce((a, b) => a + b, 0) / proxyErrors.length : null,
      },
      rung_outcomes: rungOutcomes,
      all_rungs: {
        rounds: allRungs.length,
        yes: allRungs.filter((r) => r.outcome === "YES").length,
        no: allRungs.filter((r) => r.outcome === "NO").length,
      },
    },
    weeks,
  };

  const file = path.join(path.dirname(new URL(import.meta.url).pathname), "resolve-backtest.json");
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify({ horizon: out.horizon, counts: out.counts }, null, 2));
  console.log(`wrote ${file}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
