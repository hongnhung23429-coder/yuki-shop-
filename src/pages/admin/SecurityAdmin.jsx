import { useCallback, useEffect, useState } from "react";
import { AIcon, PageHead, api, toast } from "./ui";

function fmt(at) {
  if (!at) return "—";
  try { return new Date(at).toLocaleString("km-KH", { dateStyle: "short", timeStyle: "medium" }); } catch { return String(at); }
}

export default function SecurityAdmin() {
  const [sec, setSec] = useState(null);
  const [events, setEvents] = useState([]);
  const [backups, setBackups] = useState([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("status");

  const load = useCallback(async () => {
    setErr("");
    try {
      const [s, a, b] = await Promise.all([
        api("/api/admin/security/status"),
        api("/api/admin/audit-log?limit=150"),
        api("/api/admin/backups"),
      ]);
      setSec(s); setEvents((a.events || []).slice().reverse()); setBackups(b.backups || []);
    } catch (e) { setErr(e?.message || "ផ្ទុកមិនបាន"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function unlock(ip) {
    try { await api("/api/admin/security/unlock-ip", { method: "POST", body: JSON.stringify({ ip }) }); toast("បានដោះសោ " + ip); load(); }
    catch { toast("ដោះសោមិនបាន", "bad"); }
  }
  async function runBackup() {
    setBusy(true);
    try { const d = await api("/api/admin/backups/run", { method: "POST", body: "{}" }); setBackups(d.backups || []); toast("បាន Backup"); }
    catch { toast("Backup មិនបាន", "bad"); }
    finally { setBusy(false); }
  }
  async function testTelegram() {
    try { await api("/api/admin/telegram/test", { method: "POST", body: "{}" }); toast("បានផ្ញើសារសាកល្បង Telegram"); }
    catch (e) { toast(String(e?.data?.error || e?.data?.message || "Telegram មិនដំណើរការ"), "bad"); }
  }

  return (
    <div>
      <PageHead km="សុវត្ថិភាព · Backup" en="Security status, locked IPs, audit log, backups">
        <button type="button" className="ad-btn soft" onClick={load}><AIcon name="refresh" size={15} /> ផ្ទុកឡើងវិញ</button>
      </PageHead>
      {err ? <p className="ad-error">{err}</p> : null}
      <div className="ad-seg" role="tablist">
        {[["status", "ស្ថានភាព"], ["audit", "Audit log"], ["backup", "Backup"]].map(([k, l]) => (
          <button key={k} type="button" role="tab" className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === "status" && sec ? (
        <>
          <div className="ad-px-stats">
            <div className="ad-px-stat"><span className="ad-px-stat-l">IP ជាប់សោ</span><strong>{sec.locked?.length || 0}</strong></div>
            <div className="ad-px-stat"><span className="ad-px-stat-l">IP ស្កែន (probe)</span><strong>{sec.probeIpCount}</strong></div>
            <div className="ad-px-stat"><span className="ad-px-stat-l">IP ដែលមាន strike</span><strong>{sec.strikeIpCount}</strong></div>
            <div className="ad-px-stat"><span className="ad-px-stat-l">កំពុងតភ្ជាប់</span><strong>{sec.inFlightIps}</strong></div>
          </div>
          <section className="ad-card" style={{ overflowX: "auto" }}>
            <h3 className="ad-card-title">IP ដែលត្រូវបានចាក់សោ</h3>
            <table className="ad-table">
              <thead><tr><th>IP</th><th>Strikes</th><th>ដល់ពេល</th><th /></tr></thead>
              <tbody>
                {(sec.locked || []).map((l) => (
                  <tr key={l.ip}><td>{l.ip}</td><td>{l.strikes}</td><td>{fmt(l.until)} ({l.remainingSec}s)</td>
                    <td><button type="button" className="ad-btn soft" onClick={() => unlock(l.ip)}>ដោះសោ</button></td></tr>
                ))}
                {!(sec.locked || []).length ? <tr><td colSpan={4} style={{ textAlign: "center", opacity: .6 }}>គ្មាន IP ជាប់សោ</td></tr> : null}
              </tbody>
            </table>
          </section>
          <section className="ad-card">
            <h3 className="ad-card-title">ជាន់ការពារ</h3>
            <ol style={{ paddingLeft: 18, fontSize: 13, lineHeight: 1.7 }}>{(sec.flow || []).map((f) => <li key={f}>{f.replace(/^\d+\.\s*/, "")}</li>)}</ol>
            <button type="button" className="ad-btn soft" onClick={testTelegram}>សាកល្បងផ្ញើ Telegram</button>
          </section>
        </>
      ) : null}

      {tab === "audit" ? (
        <section className="ad-card" style={{ overflowX: "auto" }}>
          <table className="ad-table">
            <thead><tr><th>ពេលវេលា</th><th>ព្រឹត្តិការណ៍</th><th>ព័ត៌មាន</th></tr></thead>
            <tbody>
              {events.map((e, i) => {
                const { at, ts, time, event, type, ...rest } = e;
                return (
                  <tr key={i}><td style={{ whiteSpace: "nowrap" }}>{fmt(at || ts || time)}</td><td><b>{event || type || e.raw || "—"}</b></td>
                    <td style={{ fontSize: 12, opacity: .8, wordBreak: "break-all" }}>{Object.keys(rest).length ? JSON.stringify(rest).slice(0, 220) : ""}</td></tr>
                );
              })}
              {!events.length ? <tr><td colSpan={3} style={{ textAlign: "center", opacity: .6 }}>គ្មាន log</td></tr> : null}
            </tbody>
          </table>
        </section>
      ) : null}

      {tab === "backup" ? (
        <section className="ad-card">
          <h3 className="ad-card-title">Backup</h3>
          <div className="ad-row-btns">
            <button type="button" className="ad-btn primary" disabled={busy} onClick={runBackup}>{busy ? "…" : "Backup ឥឡូវនេះ"}</button>
            <a className="ad-btn soft" href="/api/admin/backup" download>ទាញយក Backup ពេញ (JSON)</a>
          </div>
          <ul style={{ marginTop: 14, fontSize: 13, lineHeight: 1.8 }}>
            {backups.map((b, i) => <li key={i}>{typeof b === "string" ? b : `${b.name || b.file || ""} ${b.size ? "· " + Math.round(b.size / 1024) + " KB" : ""} ${b.at || b.mtime ? "· " + fmt(b.at || b.mtime) : ""}`}</li>)}
            {!backups.length ? <li style={{ opacity: .6 }}>មិនទាន់មាន backup</li> : null}
          </ul>
          <p style={{ fontSize: 12, opacity: .7 }}>Restore ពី backup ធ្វើនៅ Settings → Backup / Restore។</p>
        </section>
      ) : null}
    </div>
  );
}
