import { useCallback, useEffect, useState } from "react";
import { AIcon, PageHead, api, toast, usd } from "./ui";

function fmt(at) {
  if (!at) return "—";
  try { return new Date(at).toLocaleString("km-KH", { dateStyle: "medium", timeStyle: "short" }); } catch { return String(at); }
}

export default function CustomersAdmin() {
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [data, setData] = useState({ users: [], total: 0, totalBalance: 0 });
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(null); // wallet detail
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (query = "") => {
    setLoading(true); setErr("");
    try { setData(await api(`/api/admin/wallets?q=${encodeURIComponent(query)}`)); }
    catch (e) { setErr(e?.message || "ផ្ទុកមិនបាន"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(""); }, [load]);
  useEffect(() => { const t = setTimeout(() => load(q.trim()), 300); return () => clearTimeout(t); }, [q, load]);

  async function open(id) {
    try { const d = await api(`/api/admin/wallets/${id}`); setSel(d.wallet); setAmount(""); setNote(""); }
    catch { toast("រកមិនឃើញ Wallet", "bad"); }
  }

  async function adjust(sign) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) return toast("បញ្ចូលចំនួនទឹកប្រាក់ត្រឹមត្រូវ", "bad");
    if (!window.confirm(`${sign > 0 ? "បន្ថែម" : "ដក"} ${usd(n)} ${sign > 0 ? "ទៅ" : "ពី"} Telegram ID ${sel.id} ?`)) return;
    setBusy(true);
    try {
      await api(`/api/admin/wallets/${sel.id}/adjust`, { method: "POST", body: JSON.stringify({ amount: sign * n, note: note.trim() }) });
      toast("បានកែតម្រូវ Wallet");
      await open(sel.id); await load(q.trim());
    } catch (e) { toast(String(e?.data?.error || e?.message || "មិនបាន"), "bad"); }
    finally { setBusy(false); }
  }

  return (
    <div>
      <PageHead km="អតិថិជន · Wallet" en="Customer wallets (by Telegram ID) — balances, history, manual adjust">
        <button type="button" className="ad-btn soft" onClick={() => load(q.trim())} disabled={loading}><AIcon name="refresh" size={15} /> ផ្ទុកឡើងវិញ</button>
      </PageHead>
      {err ? <p className="ad-error">{err}</p> : null}

      <div className="ad-px-stats">
        <div className="ad-px-stat"><span className="ad-px-stat-l">អតិថិជនមាន Wallet</span><strong>{data.total}</strong></div>
        <div className="ad-px-stat"><span className="ad-px-stat-l">សមតុល្យសរុប</span><strong>{usd(data.totalBalance)}</strong></div>
      </div>

      <section className="ad-card ad-toolbar">
        <div className="ad-search grow">
          <AIcon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ស្វែងរក Telegram ID…" inputMode="numeric" />
        </div>
      </section>

      <div style={{ display: "grid", gridTemplateColumns: sel ? "minmax(0,1fr) minmax(0,380px)" : "1fr", gap: 16, alignItems: "start" }}>
        <section className="ad-card" style={{ overflowX: "auto" }}>
          <table className="ad-table">
            <thead><tr><th>Telegram ID</th><th>សមតុល្យ</th><th>ចលនា</th><th>សកម្មភាពចុងក្រោយ</th></tr></thead>
            <tbody>
              {data.users.map((u) => (
                <tr key={u.id} onClick={() => open(u.id)} style={{ cursor: "pointer", background: sel?.id === u.id ? "rgba(42,230,176,.12)" : undefined }}>
                  <td><b>{u.id}</b></td><td>{usd(u.balance)}</td><td>{u.entries}</td><td>{fmt(u.updatedAt)}</td>
                </tr>
              ))}
              {!data.users.length && !loading ? <tr><td colSpan={4} style={{ textAlign: "center", opacity: .6 }}>មិនមានទិន្នន័យ</td></tr> : null}
            </tbody>
          </table>
        </section>

        {sel ? (
          <section className="ad-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 className="ad-card-title" style={{ margin: 0 }}>ID {sel.id}</h3>
              <button type="button" className="ad-btn soft" onClick={() => setSel(null)}>×</button>
            </div>
            <p style={{ fontSize: 28, fontWeight: 800, margin: "10px 0" }}>{usd(sel.balance)}</p>
            <label className="ad-field"><span>ចំនួន ($)</span><input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></label>
            <label className="ad-field"><span>កំណត់សម្គាល់</span><input value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} placeholder="ឧ. refund order SH…" /></label>
            <div className="ad-row-btns" style={{ marginTop: 10 }}>
              <button type="button" className="ad-btn primary" disabled={busy} onClick={() => adjust(1)}>+ បន្ថែម</button>
              <button type="button" className="ad-btn soft" disabled={busy} onClick={() => adjust(-1)}>− ដក</button>
            </div>
            <h4 style={{ margin: "18px 0 8px", fontSize: 14 }}>ប្រវត្តិ</h4>
            <div style={{ maxHeight: 320, overflowY: "auto", fontSize: 13 }}>
              {sel.history.map((h) => (
                <div key={h.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", borderBottom: "1px solid rgba(128,128,128,.18)" }}>
                  <span><b style={{ color: h.type === "credit" ? "#16a34a" : "#dc2626" }}>{h.type === "credit" ? "+" : "−"}{usd(h.amount)}</b> · {h.note}{h.orderId ? ` · ${h.orderId}` : ""}<br /><small style={{ opacity: .6 }}>{fmt(h.at)}</small></span>
                  <span style={{ opacity: .7 }}>{usd(h.balance)}</span>
                </div>
              ))}
              {!sel.history.length ? <p style={{ opacity: .6 }}>គ្មានប្រវត្តិ</p> : null}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
