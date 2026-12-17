/**
 * Customer wallet balances keyed by Telegram user id.
 * File: DATA_DIR/wallets.json
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const FILE = path.join(DATA_DIR, "wallets.json");

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readAll() {
  ensureDir();
  try {
    if (!fs.existsSync(FILE)) return { users: {} };
    const d = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return d && typeof d === "object" ? d : { users: {} };
  } catch {
    return { users: {} };
  }
}

function writeAll(data) {
  ensureDir();
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 0));
  fs.renameSync(tmp, FILE);
}

function uid(user) {
  if (!user) return "";
  return String(user.id || user.telegramId || "").trim();
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function getWallet(user) {
  const id = uid(user);
  if (!id) return { balance: 0, history: [] };
  const all = readAll();
  const row = all.users[id] || { balance: 0, history: [], updatedAt: 0 };
  return {
    balance: round2(row.balance),
    history: Array.isArray(row.history) ? row.history.slice(0, 30) : [],
    updatedAt: row.updatedAt || 0,
  };
}

function pushHistory(row, entry) {
  row.history = row.history || [];
  row.history.unshift({
    id: entry.id || crypto.randomBytes(6).toString("hex"),
    at: Date.now(),
    type: entry.type,
    amount: round2(entry.amount),
    balance: round2(entry.balance),
    note: String(entry.note || "").slice(0, 160),
    orderId: entry.orderId || "",
  });
  if (row.history.length > 80) row.history = row.history.slice(0, 80);
  row.updatedAt = Date.now();
}

/** Credit wallet (deposit after paid top-up). Idempotent by orderId. */
export function credit(user, amount, { orderId = "", note = "Top up" } = {}) {
  const id = uid(user);
  if (!id) return { ok: false, error: "no_user" };
  const amt = round2(amount);
  if (!(amt > 0)) return { ok: false, error: "bad_amount" };
  const all = readAll();
  const row = all.users[id] || { balance: 0, history: [] };
  if (orderId && (row.history || []).some((h) => h.orderId === orderId && h.type === "credit")) {
    return { ok: true, balance: round2(row.balance), duplicate: true };
  }
  row.balance = round2((Number(row.balance) || 0) + amt);
  pushHistory(row, { type: "credit", amount: amt, balance: row.balance, note, orderId });
  all.users[id] = row;
  writeAll(all);
  return { ok: true, balance: row.balance };
}

/** Debit wallet for checkout. Returns ok:false if insufficient. */
export function debit(user, amount, { orderId = "", note = "Purchase" } = {}) {
  const id = uid(user);
  if (!id) return { ok: false, error: "no_user" };
  const amt = round2(amount);
  if (!(amt > 0)) return { ok: false, error: "bad_amount" };
  const all = readAll();
  const row = all.users[id] || { balance: 0, history: [] };
  if (orderId && (row.history || []).some((h) => h.orderId === orderId && h.type === "debit")) {
    return { ok: true, balance: round2(row.balance), duplicate: true };
  }
  const bal = round2(row.balance);
  if (bal + 1e-9 < amt) return { ok: false, error: "insufficient", balance: bal };
  row.balance = round2(bal - amt);
  pushHistory(row, { type: "debit", amount: amt, balance: row.balance, note, orderId });
  all.users[id] = row;
  writeAll(all);
  return { ok: true, balance: row.balance };
}

/** Admin adjust (positive or negative). */
export function adminAdjust(tgId, amount, note = "Admin adjust") {
  const id = String(tgId || "").trim();
  if (!id) return { ok: false, error: "no_user" };
  const amt = round2(amount);
  if (!Number.isFinite(amt) || amt === 0) return { ok: false, error: "bad_amount" };
  const all = readAll();
  const row = all.users[id] || { balance: 0, history: [] };
  row.balance = round2((Number(row.balance) || 0) + amt);
  if (row.balance < 0) row.balance = 0;
  pushHistory(row, {
    type: amt > 0 ? "credit" : "debit",
    amount: Math.abs(amt),
    balance: row.balance,
    note,
  });
  all.users[id] = row;
  writeAll(all);
  return { ok: true, balance: row.balance };
}

/** Admin: every wallet (id, balance, last activity). */
export function listAll() {
  const all = readAll();
  return Object.entries(all.users || {})
    .map(([id, row]) => ({
      id,
      balance: round2(row.balance),
      updatedAt: row.updatedAt || 0,
      entries: Array.isArray(row.history) ? row.history.length : 0,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Admin: one wallet with full stored history. */
export function getFull(tgId) {
  const id = String(tgId || "").trim();
  const row = readAll().users?.[id];
  if (!row) return null;
  return { id, balance: round2(row.balance), history: Array.isArray(row.history) ? row.history : [], updatedAt: row.updatedAt || 0 };
}
