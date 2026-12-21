import { useEffect, useState } from "react";
import { AIcon, PageHead, Switch, WideImageSlot, api, toast } from "./ui";

// Settings are grouped into tabs. Every pane stays mounted (hidden) so one Save still stores all fields.
const SETTINGS_TABS = [
  ["general", "ទូទៅ"],
  ["brand", "រូបភាព · Special"],
  ["tg", "Telegram"],
  ["pay", "ទូទាត់ · Supplier"],
  ["sales", "កូដ · Reseller"],
  ["backup", "Backup"],
];
const HASH_TAB = { "#set-shop": "general", "#set-brand": "brand", "#set-special": "brand", "#set-tg": "tg", "#set-kai": "tg", "#set-pay": "pay", "#set-suppliers": "pay", "#set-robux": "pay", "#set-coupon": "sales", "#set-backup": "backup" };

const emptyCoupon = { code: "", type: "percent", value: 10, min: 0 };

function Field({ label, children, hint }) {
  return (
    <label className="ad-field">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

export default function SettingsAdmin() {
  const [form, setForm] = useState(null);
  const [tab, setTab] = useState(() => (typeof window !== "undefined" && HASH_TAB[window.location.hash]) || "general");
  const pickTab = (id) => { setTab(id); try { window.scrollTo({ top: 0 }); } catch {} };
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testOut, setTestOut] = useState("");
  const [robuxTesting, setRobuxTesting] = useState(false);
  const [robuxTest, setRobuxTest] = useState("");
  const [anajakBusy, setAnajakBusy] = useState(false);
  const [anajakInfo, setAnajakInfo] = useState("");
  const [integStatus, setIntegStatus] = useState(null);
  const [supStatus, setSupStatus] = useState(null);
  const [supTest, setSupTest] = useState({}); // id -> text
  const [siteCheck, setSiteCheck] = useState(null);
  const [siteChecking, setSiteChecking] = useState(false);

  function loadSupStatus() {
    api("/api/admin/suppliers/status").then(setSupStatus).catch(() => {});
  }

  const [dnsGuide, setDnsGuide] = useState(null);
  async function loadDnsGuide() {
    setDnsGuide(null);
    try {
      setDnsGuide(await api("/api/admin/site/dns-guide?domain=" + encodeURIComponent(form.siteDomain || "")));
    } catch {
      setDnsGuide({ error: "ដាក់ domain ជាមុន ហើយចុច Save" });
    }
  }

  async function checkSite() {
    setSiteChecking(true);
    setSiteCheck(null);
    try {
      setSiteCheck(await api("/api/admin/site/check", { method: "POST", body: JSON.stringify({ domain: form.siteDomain || "" }) }));
    } catch {
      setSiteCheck({ error: "ហៅមិនបាន" });
    } finally {
      setSiteChecking(false);
    }
  }

  async function testSupplier(id) {
    setSupTest((t) => ({ ...t, [id]: "…" }));
    try {
      const r = await api("/api/admin/suppliers/test", { method: "POST", body: JSON.stringify({ id }) });
      setSupTest((t) => ({
        ...t,
        [id]: r.ok ? `✅ OK${r.balance != null ? ` · សមតុល្យ ${r.balance}` : ""}` : `❌ ${r.error || "មិនដំណើរការ"}`,
      }));
    } catch {
      setSupTest((t) => ({ ...t, [id]: "❌ ហៅមិនបាន" }));
    }
  }

  async function testPayment() {
    setTesting(true);
    setTestOut("");
    try {
      setTestOut(JSON.stringify(await api("/api/admin/payment-test"), null, 2));
    } catch {
      setTestOut("ហៅមិនបាន");
    } finally {
      setTesting(false);
    }
  }

  useEffect(() => {
    loadSupStatus();
    fetch("/api/integrations/status", { credentials: "include" })
      .then((r) => r.json())
      .then(setIntegStatus)
      .catch(() => {});
    api("/api/admin/settings")
      .then((s) => setForm({
        ...s,
        coupons: Array.isArray(s.coupons) ? s.coupons : [],
        bannerUrls: Array.isArray(s.bannerUrls) ? s.bannerUrls : [],
        specialItems: Array.isArray(s.specialItems) ? s.specialItems : [],
      }))
      .catch(() => toast("មិនអាចទាញការកំណត់បានទេ", "bad"));
  }, []);

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  }

  function setCoupon(i, p) {
    set("coupons", form.coupons.map((c, j) => (j === i ? { ...c, ...p } : c)));
  }

  async function save(e) {
    e?.preventDefault();
    setSaving(true);
    try {
      const payload = {
          ...form,
          coupons: (form.coupons || [])
            .filter((c) => c.code?.trim())
            .map((c) => ({
              code: String(c.code).trim().toUpperCase(),
              type: c.type === "fixed" ? "fixed" : "percent",
              value: Number(c.value) || 0,
              min: Number(c.min) || 0,
            })),
          autoTopup: !!form.autoTopup,
          topupProvider: form.topupProvider || "khmer",
          logoUrl: form.logoUrl || "",
          bannerUrls: (form.bannerUrls || []).filter(Boolean).slice(0, 5),
          specialItems: Array.isArray(form.specialItems) ? form.specialItems : [],
          tgBotUsername: String(form.tgBotUsername || "").trim().replace(/^@/, ""),
          tgChannelId: String(form.tgChannelId || "").trim(),
        };
      // កុំលុប token ចាស់ បើ field ទុកទទេ (password input)
      if (!String(form.tgBotToken || "").trim()) {
        delete payload.tgBotToken;
      }
      if (!String(form.robuxCookie || "").trim() || form.robuxCookie === "••••••••") {
        delete payload.robuxCookie;
      }
      if (!String(form.robuxTotpSecret || "").trim() || form.robuxTotpSecret === "••••••••") {
        delete payload.robuxTotpSecret;
      }
      if (!String(form.rielpayApiKey || "").trim() || form.rielpayApiKey === "••••••••") {
        delete payload.rielpayApiKey;
      }
      if (!String(form.rielpayWebhookSecret || "").trim() || form.rielpayWebhookSecret === "••••••••") {
        delete payload.rielpayWebhookSecret;
      }
      payload.robuxAutoEnabled = !!form.robuxAutoEnabled;
      if (form.robuxGroupId !== undefined) payload.robuxGroupId = form.robuxGroupId;
      const saved = await api("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      loadSupStatus();
      setForm({
        ...saved,
        coupons: Array.isArray(saved.coupons) ? saved.coupons : [],
        bannerUrls: Array.isArray(saved.bannerUrls) ? saved.bannerUrls : [],
        specialItems: Array.isArray(saved.specialItems) ? saved.specialItems : [],
      });
      setDirty(false);
      toast("បានរក្សាទុកការកំណត់");
    } catch {
      toast("រក្សាទុកមិនបាន", "bad");
    } finally {
      setSaving(false);
    }
  }

  if (!form) return <div className="ad-loading"><span className="ad-spin" /> កំពុងផ្ទុក…</div>;

  return (
    <form onSubmit={save} className="ad-settings">
      <PageHead km="ការកំណត់" en="Site info, announcements, store status and coupons" />

      <div className="ad-svc-tabs" role="tablist">
        {SETTINGS_TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" className={tab === id ? "on" : ""} onClick={() => pickTab(id)}>
            {label}
          </button>
        ))}
      </div>

      <div hidden={tab !== "general"}>
      <section className="ad-card" id="set-shop">
        <h2>ព័ត៌មានហាង</h2>
        <div className="ad-row2">
          <Field label="ឈ្មោះហាង">
            <input value={form.siteName || ""} onChange={(e) => set("siteName", e.target.value)} />
          </Field>
          <Field label="អ៊ីមែលជំនួយ">
            <input value={form.supportEmail || ""} onChange={(e) => set("supportEmail", e.target.value)} />
          </Field>
          <Field label="ពាក្យស្លោក (ខ្មែរ)">
            <input value={form.taglineKm || ""} onChange={(e) => set("taglineKm", e.target.value)} />
          </Field>
          <Field label="Tagline (English)">
            <input value={form.taglineEn || ""} onChange={(e) => set("taglineEn", e.target.value)} />
          </Field>
        </div>
        <Field label="តំណ Telegram">
          <input value={form.telegram || ""} onChange={(e) => set("telegram", e.target.value)} placeholder="https://t.me/…" />
        </Field>
        <Field label="តំណ Messenger (ជំនួយ)" hint="ទុកទទេ = លាក់ប៊ូតុង Messenger">
          <input value={form.messenger || ""} onChange={(e) => set("messenger", e.target.value)} placeholder="https://m.me/…" />
        </Field>
      </section>
      </div>

      
      <div hidden={tab !== "brand"}>
      <section className="ad-card" id="set-special">
        <h3 className="ad-card-title">Special Items · កញ្ចប់ពិសេស (Homepage)</h3>
        <p className="ad-hint" style={{ marginBottom: 12 }}>
          កំណត់កញ្ចប់ដាក់នៅទំព័រដើម (ខុសពី game card) — បញ្ចូល gameId + packId ដើម្បីភ្ជាប់ទៅទំព័រ top-up។
        </p>
        {(form.specialItems || []).map((it, i) => (
          <div key={it.id || i} className="ad-row" style={{ flexWrap: "wrap", gap: 8, marginBottom: 12, padding: 12, border: "1px solid var(--ad-line, #e5ebe9)", borderRadius: 12 }}>
            <Field label="Title (EN)">
              <input
                value={it.title || ""}
                onChange={(e) => {
                  const list = [...(form.specialItems || [])];
                  list[i] = { ...list[i], title: e.target.value };
                  set("specialItems", list);
                }}
              />
            </Field>
            <Field label="Title (KM)">
              <input
                value={it.titleKm || ""}
                onChange={(e) => {
                  const list = [...(form.specialItems || [])];
                  list[i] = { ...list[i], titleKm: e.target.value };
                  set("specialItems", list);
                }}
              />
            </Field>
            <Field label="Subtitle">
              <input
                value={it.subtitle || ""}
                onChange={(e) => {
                  const list = [...(form.specialItems || [])];
                  list[i] = { ...list[i], subtitle: e.target.value };
                  set("specialItems", list);
                }}
              />
            </Field>
            <Field label="Price $">
              <input
                type="number"
                step="0.01"
                value={it.price ?? ""}
                onChange={(e) => {
                  const list = [...(form.specialItems || [])];
                  list[i] = { ...list[i], price: e.target.value };
                  set("specialItems", list);
                }}
              />
            </Field>
            <Field label="Game ID">
              <input
                value={it.gameId || ""}
                onChange={(e) => {
                  const list = [...(form.specialItems || [])];
                  list[i] = { ...list[i], gameId: e.target.value };
                  set("specialItems", list);
                }}
              />
            </Field>
            <Field label="Pack ID">
              <input
                value={it.packId || ""}
                onChange={(e) => {
                  const list = [...(form.specialItems || [])];
                  list[i] = { ...list[i], packId: e.target.value };
                  set("specialItems", list);
                }}
              />
            </Field>
            <Field label="Badge">
              <input
                value={it.badge || "SPECIAL"}
                onChange={(e) => {
                  const list = [...(form.specialItems || [])];
                  list[i] = { ...list[i], badge: e.target.value };
                  set("specialItems", list);
                }}
              />
            </Field>
            <Field label="Image URL">
              <input
                value={it.image || ""}
                onChange={(e) => {
                  const list = [...(form.specialItems || [])];
                  list[i] = { ...list[i], image: e.target.value };
                  set("specialItems", list);
                }}
              />
            </Field>
            <label className="ad-field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input
                type="checkbox"
                checked={it.enabled !== false}
                onChange={(e) => {
                  const list = [...(form.specialItems || [])];
                  list[i] = { ...list[i], enabled: e.target.checked };
                  set("specialItems", list);
                }}
              />
              <span>Enabled</span>
            </label>
            <button
              type="button"
              className="ad-btn"
              onClick={() => {
                set(
                  "specialItems",
                  (form.specialItems || []).filter((_, j) => j !== i),
                );
              }}
            >
              លុប
            </button>
          </div>
        ))}
        <button
          type="button"
          className="ad-btn primary"
          onClick={() => {
            set("specialItems", [
              ...(form.specialItems || []),
              {
                id: `si-${Date.now()}`,
                enabled: true,
                title: "",
                titleKm: "",
                subtitle: "",
                price: 0,
                gameId: "",
                packId: "",
                badge: "SPECIAL",
                image: "",
                sort: (form.specialItems || []).length,
              },
            ]);
          }}
        >
          + បន្ថែម Special Item
        </button>
      </section>
      </div>

      <div hidden={tab !== "tg"}>
<section className="ad-card" id="set-tg">
        <h2>Telegram Login</h2>
        <div className="ad-grid-2">
          <Field label="Bot Username (គ្មាន @)" hint="BotFather → /setdomain = domain website">
            <input
              value={form.tgBotUsername || ""}
              onChange={(e) => set("tgBotUsername", e.target.value)}
              placeholder="YukiStoreBot"
              autoComplete="off"
            />
          </Field>
          <Field label="Bot Token" hint="ទុកទទេ = រក្សា token ចាស់ · Order notify ប្រើ token នេះ">
            <input
              type="password"
              value={form.tgBotToken === "••••••••" ? "" : (form.tgBotToken || "")}
              onChange={(e) => set("tgBotToken", e.target.value)}
              placeholder="123456:AAH…"
              autoComplete="new-password"
            />
          </Field>
          <Field label="Channel ID (Order notify)" hint="ឧ. -1004493908885 — channel Yuki topup">
            <input
              value={form.tgChannelId || ""}
              onChange={(e) => set("tgChannelId", e.target.value)}
              placeholder="-1004493908885"
              autoComplete="off"
            />
          </Field>
        </div>
        <p className="ad-hint" style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6 }}>
          <AIcon name={form.tgBotUsername ? "check" : "alert"} size={15} />
          {form.tgBotUsername
            ? `Username: @${String(form.tgBotUsername).replace(/^@/, "")} · Channel: ${form.tgChannelId || "(default)"}`
            : "បំពេញ Bot Username + Token + Channel ID រួច Save"}
        </p>
        <p className="ad-hint" style={{ marginTop: 6 }}>
          <b>សំខាន់:</b> BotFather → <code>/setdomain</code> ត្រូវដាក់ <code>YOUR-DOMAIN</code>
          (ត្រូវនឹង domain ដែលអ្នកប្រើប្រាស់ — មិនមែន your-domain.com គ្មាន www)
        </p>
      </section>
      </div>


      <div hidden={tab !== "tg"}>
      <section className="ad-card" id="set-kai">
        <h2>Kai- Bot (TikTok Khmer only)</h2>
        <p className="ad-hint">
          Order <b>TikTok Khmer តែប៉ុណ្ណោះ</b> ទៅ bot/chat ក្នុង Settings នេះ។ <b>Robux · Fox · Free Fire · service ផ្សេង មិនចូល chat នេះ</b> — ផ្ញើទៅ Channel Yuki (Render TELEGRAM_CHANNEL_ID) តែប៉ុណ្ណោះ។
        </p>
        <div className="ad-grid-2">
          <Field label="Kai Bot Token" hint="Token bot Kai- (ឬ Order Bot token)">
            <input
              type="password"
              value={form.kaiBotToken || ""}
              onChange={(e) => set("kaiBotToken", e.target.value)}
              placeholder={form.kaiBotToken ? "••••••••" : "123456:AAH…"}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Kai Bot Username" hint="សម្រាប់បើក t.me/… (គ្មាន @)">
            <input
              value={form.kaiBotUsername || ""}
              onChange={(e) => set("kaiBotUsername", e.target.value)}
              placeholder="KaiJakLikeBot"
              autoComplete="off"
            />
          </Field>
          <Field label="Kai Order Chat ID" hint="សំខាន់! Chat ID ឯកជន/Group Order Bot (លេខ -100… ឬ user id) — បើទទេ សារទៅតែ Channel">
            <input
              value={form.kaiChatId || ""}
              onChange={(e) => set("kaiChatId", e.target.value)}
              placeholder="1784262198"
              autoComplete="off"
            />
          </Field>
          <Field label="Kai Channel ID" hint="Channel Kai- — សារសាធារណៈ (Link: Private)">
            <input
              value={form.kaiChannelId || ""}
              onChange={(e) => set("kaiChannelId", e.target.value)}
              placeholder="-100…"
              autoComplete="off"
            />
          </Field>
        </div>
        <Field label="Route game IDs / keywords" hint="ខណ្ឌដោយក្បៀស — match gameId ឬឈ្មោះ">
          <input
            value={form.kaiRouteGames || "tiktok-khmer,tiktok khmer"}
            onChange={(e) => set("kaiRouteGames", e.target.value)}
            placeholder="tiktok-khmer,tiktok khmer"
          />
        </Field>
        <h3 style={{ marginTop: 16, fontSize: 14 }}>Kai- (TikTok route — optional)</h3>
        <p className="ad-hint">សម្រាប់ notify Order Bot / Channel — មិនទាក់ទង QR បង់ប្រាក់។</p>
        <div className="ad-grid-2">
          <Field label="Kai ABA Profile Key">
            <input
              type="password"
              value={form.kaiAbaKey || ""}
              onChange={(e) => set("kaiAbaKey", e.target.value)}
              placeholder={form.kaiAbaKey ? "••••••••" : "PK_…"}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Kai ABA Merchant ID">
            <input
              value={form.kaiAbaMerchant || ""}
              onChange={(e) => set("kaiAbaMerchant", e.target.value)}
              placeholder="ឧ. r72mCt"
              autoComplete="off"
            />
          </Field>
        </div>
      </section>
      </div>

      <div hidden={tab !== "brand"}>
      <section className="ad-card">
        <h2 id="set-brand-h">Logo គេហទំព័រ</h2>
        <p className="ad-hint">បង្ហាញនៅ Header ហើយក៏ជា Favicon (រូបតូចក្នុង Google/Browser) និង Icon របស់ App ពេលអតិថិជន Download ។ ណែនាំរូបការ៉េ (PNG ផ្ទៃថ្លា) ទំហំ 512×512 ។ ទុកទទេ = ប្រើ "PP" ដើម</p>
        <WideImageSlot
          src={form.logoUrl}
          ratio="1 / 1"
          width={140}
          maxWidth={512}
          contain
          label="ដាក់ Logo"
          onUrl={(url) => set("logoUrl", url)}
          onClear={() => set("logoUrl", "")}
        />
      </section>
      </div>

      <div hidden={tab !== "brand"}>
      <section className="ad-card">
        <h2>Banner គេហទំព័រ</h2>
        <p className="ad-hint">
          បង្ហាញនៅទំព័រដើម (ស្លាយអូតូ) ។ ណែនាំទំហំ 1600×500 (សមាមាត្រ 16:5) អតិបរមា 5 រូប ។ ទុកទទេ = ប្រើ Banner ដើម
        </p>
        <div className="ad-banners">
          {form.bannerUrls.map((url, i) => (
            <WideImageSlot
              key={i}
              src={url}
              ratio="16 / 5"
              maxWidth={1600}
              label="ប្តូរ Banner"
              onUrl={(u) => set("bannerUrls", form.bannerUrls.map((x, j) => (j === i ? u : x)))}
              onClear={() => set("bannerUrls", form.bannerUrls.filter((_, j) => j !== i))}
            />
          ))}
          {form.bannerUrls.length < 5 ? (
            <WideImageSlot
              key={`new-${form.bannerUrls.length}`}
              ratio="16 / 5"
              maxWidth={1600}
              label="+ បន្ថែម Banner"
              hint="1600×500"
              onUrl={(u) => set("bannerUrls", [...form.bannerUrls, u])}
            />
          ) : null}
        </div>
      </section>
      </div>

      <div hidden={tab !== "general"}>
      <section className="ad-card">
        <h2>សេចក្តីជូនដំណឹង</h2>
        <p className="ad-hint">បង្ហាញនៅលើទំព័រហាង (ទុកទទេ ប្រសិនបើមិនចង់បង្ហាញ)</p>
        <div className="ad-row2">
          <Field label="ជាភាសាខ្មែរ">
            <textarea value={form.announcementKm || ""} onChange={(e) => set("announcementKm", e.target.value)} />
          </Field>
          <Field label="In English">
            <textarea value={form.announcementEn || ""} onChange={(e) => set("announcementEn", e.target.value)} />
          </Field>
        </div>
      </section>
      </div>


      <div hidden={tab !== "pay"}>
      <section className="ad-card" id="set-pay">
        <h2>ការទូទាត់ — TikTok Khmer តែប៉ុណ្ណោះ</h2>
        <p className="ad-hint">
          <b>ABA PayWay API Key ក្នុង Admin នេះ = TikTok Khmer តែមួយ។</b>
          <br />Robux / Kairozen / Free Fire / service ផ្សេង <b>មិន</b> ប្រើ key នេះ។
          <br />Service ផ្សេង: ដាក់ <code>RIELPAY_API_KEY</code> (RielPay) លើ <b>Render Environment</b>។
          <br />ទុកទទេពេល Save = រក្សា key ចាស់។
        </p>
        <Field label="ABA PayWay API Key">
          <input
            type="password"
            value={form.rielpayApiKey === "••••••••" ? "" : (form.rielpayApiKey || "")}
            onChange={(e) => set("rielpayApiKey", e.target.value)}
            placeholder={form.rielpayApiKey ? "••••••••" : "sk_..."}
            autoComplete="new-password"
          />
        </Field>
        <button type="button" className="ad-btn ghost" disabled={testing} onClick={testPayment}>
          {testing ? "…" : "Test key (TikTok Khmer)"}
        </button>
        {testOut ? <pre className="ad-pre">{testOut}</pre> : null}
      </section>
      </div>

      
      <div hidden={tab !== "pay"}>
      <section className="ad-card" id="set-suppliers">
        <h2>Supplier API — ដាក់ Key នៅទីនេះ</h2>
        <p className="ad-hint">
          ដាក់ API key របស់ supplier រួចចុច <b>រក្សាទុកការកំណត់</b>។ ទុកទទេ = រក្សា key ចាស់។
          ប្រសិនបើមាន key នៅ <b>Environment</b> របស់ host (ENV) វាមានអាទិភាពជាង Admin។
          កុំផ្ញើ key ក្នុង chat ហើយ key មិនត្រូវបានបង្ហាញត្រឡប់មកវិញទេ។
        </p>
        <div style={{ paddingBottom: 12 }}>
          <p className="ad-provider-title">
            Domain គេហទំព័រ
            {supStatus?.site?.url ? <small> · ✅ {supStatus.site.url} ({supStatus.site.source === "env" ? "ENV" : supStatus.site.source === "admin" ? "Admin" : "host"})</small> : <small> · ⚠️ មិនទាន់ដាក់</small>}
          </p>
          <Field label="Domain (ឧ. shop.yourdomain.com)" hint="ប្រើសម្រាប់ webhook, QR link និង callback។ ENV PUBLIC_BASE_URL មានអាទិភាព">
            <input
              value={form.siteDomain || ""}
              onChange={(e) => set("siteDomain", e.target.value)}
              placeholder="shop.yourdomain.com"
              autoComplete="off"
            />
          </Field>
          <button type="button" className="ad-btn ghost" onClick={loadDnsGuide} style={{ marginRight: 8 }}>
            បង្កើត URL/record សម្រាប់ Namecheap
          </button>
          {dnsGuide ? (
            <div className="ad-muted" style={{ marginTop: 6, marginBottom: 8 }}>
              {dnsGuide.error ? <p>❌ {dnsGuide.error}</p> : (
                <>
                  {dnsGuide.target ? <p>Target URL: <code>https://{dnsGuide.target}</code></p> : null}
                  {(dnsGuide.records || []).map((r, i) => (
                    <p key={i}>
                      <b>{r.type}</b><br />
                      Host: <code>{r.host}</code><br />
                      Value: <code>{r.value}</code><br />
                      TTL: <code>{r.ttl}</code>
                    </p>
                  ))}
                  {(dnsGuide.notes || []).map((n, i) => <p key={"n" + i}>• {n}</p>)}
                </>
              )}
            </div>
          ) : null}
          <button type="button" className="ad-btn ghost" disabled={siteChecking} onClick={checkSite}>
            {siteChecking ? "…" : "ពិនិត្យ domain (DNS + ទៅដល់ server នេះ?)"}
          </button>
          {siteCheck ? (
            <div className="ad-muted" style={{ marginTop: 6 }}>
              {siteCheck.error ? <p>❌ {siteCheck.error}</p> : (
                <>
                  <p><b>{siteCheck.hint}</b></p>
                  <p>
                    {siteCheck.dns?.cname?.length ? <>CNAME: <code>{siteCheck.dns.cname.join(", ")}</code><br /></> : null}
                    {siteCheck.dns?.a?.length ? <>A: <code>{siteCheck.dns.a.join(", ")}</code><br /></> : null}
                    {siteCheck.status ? <>HTTPS: <code>{siteCheck.status}</code></> : null}
                  </p>
                </>
              )}
            </div>
          ) : null}
          {supStatus?.site?.webhooks ? (
            <p className="ad-muted" style={{ marginTop: 6 }}>
              Webhook RielPay: <code>{supStatus.site.webhooks.rielpay}</code>
              <br />Webhook Anajak: <code>{supStatus.site.webhooks.anajak}</code>
            </p>
          ) : null}
          <p className="ad-muted" style={{ marginTop: 6 }}>
            ការដាក់នៅទីនេះមិនភ្ជាប់ domain ទៅ host ទេ។ ត្រូវដាក់ DNS (Namecheap) និង Add custom domain នៅ host ដែរ។
          </p>
        </div>
        {[
          {
            id: "rielpay",
            title: "RielPay (ទទួលប្រាក់ KHQR)",
            fields: [
              { key: "rielpayApiKey", label: "RielPay API Key", secret: true, ph: "sk_live_..." },
              { key: "rielpayWebhookSecret", label: "Webhook Secret (ជម្រើស)", secret: true, ph: "" },
            ],
          },
          {
            id: "topupfox",
            title: "TopupFox",
            fields: [
              { key: "foxUid", label: "UID", secret: false, ph: "Reseller UID" },
              { key: "foxApiKey", label: "API Key", secret: true, ph: "" },
              { key: "foxApiSecret", label: "API Secret", secret: true, ph: "" },
            ],
            testable: true,
          },
          {
            id: "khmer",
            title: "Khmer TopUp",
            fields: [{ key: "khmerTopupApiKey", label: "API Key", secret: true, ph: "" }],
            testable: true,
          },
          {
            id: "bay2game",
            title: "Bay2Game",
            fields: [{ key: "bay2gameApiKey", label: "API Key", secret: true, ph: "" }],
            testable: true,
          },
        ].map((sup) => {
          const st = supStatus?.[sup.id];
          const badge = !st
            ? ""
            : st.configured
              ? (st.source === "env" || st.apiKey === "env" ? "✅ ដាក់រួច (ENV)" : "✅ ដាក់រួច (Admin)")
              : "⚠️ មិនទាន់ដាក់";
          return (
            <div key={sup.id} style={{ borderTop: "1px solid rgba(128,128,128,.25)", paddingTop: 12, marginTop: 12 }}>
              <p className="ad-provider-title">
                {sup.title} {badge ? <small>· {badge}</small> : null}
              </p>
              <div className="ad-grid-2">
                {sup.fields.map((f) => (
                  <Field key={f.key} label={f.label}>
                    <input
                      type={f.secret ? "password" : "text"}
                      value={f.secret ? (form[f.key] === "••••••••" ? "" : (form[f.key] || "")) : (form[f.key] || "")}
                      onChange={(e) => set(f.key, e.target.value)}
                      placeholder={f.secret && form[f.key] ? "••••••••" : f.ph}
                      autoComplete={f.secret ? "new-password" : "off"}
                    />
                  </Field>
                ))}
              </div>
              {sup.testable ? (
                <>
                  <button type="button" className="ad-btn ghost" onClick={() => testSupplier(sup.id)}>
                    Test key (មើលសមតុល្យ)
                  </button>
                  {supTest[sup.id] ? <p className="ad-muted" style={{ marginTop: 6 }}>{supTest[sup.id]}</p> : null}
                </>
              ) : null}
            </div>
          );
        })}
        <p className="ad-muted" style={{ marginTop: 12 }}>
          Test ត្រូវ <b>Save</b> ជាមុន។ ការ Test អានតែសមតុល្យ មិនបញ្ជាទិញទេ។ Anajak ដាក់នៅផ្នែក Anajak ខាងក្រោម។
        </p>
      </section>
      </div>

      <div hidden={tab !== "pay"}>
      <section className="ad-card" id="set-robux">
        <h2>Robux Send Auto (Group Payout)</h2>
        <p className="ad-hint">
          បើបើក — បន្ទាប់ពីអតិថិជនបង់លុយ ប្រព័ន្ធព្យាយាមផ្ញើ Robux ពី <b>Group Community Funds</b>។
          បើ Roblox ត្រូវ Challenge នឹងនៅ manual។ កុំ share Cookie ក្នុង chat។
        </p>
        <div className="ad-toggle-row">
          <div>
            <strong>បើក Auto Group Payout</strong>
            <small>ត្រូវមាន Cookie + Group ID · Group ត្រូវមាន Robux</small>
          </div>
          <Switch checked={!!form.robuxAutoEnabled} onChange={(v) => set("robuxAutoEnabled", v)} label="Robux auto" />
        </div>
        <div className="ad-grid-2">
          <Field label="Group ID" hint="ឧ. 981305109">
            <input value={form.robuxGroupId || ""} onChange={(e) => set("robuxGroupId", e.target.value)} placeholder="981305109" autoComplete="off" />
          </Field>
          <Field label="TOTP Secret (2FA)" hint="ទុកទទេ = រក្សាចាស់">
            <input type="password" value={form.robuxTotpSecret === "••••••••" ? "" : (form.robuxTotpSecret || "")} onChange={(e) => set("robuxTotpSecret", e.target.value)} placeholder={form.robuxTotpSecret ? "••••••••" : "Base32 secret"} autoComplete="new-password" />
          </Field>
        </div>
        <Field label=".ROBLOSECURITY Cookie" hint="ទុកទទេពេល Save = មិនលុប cookie ចាស់">
          <textarea
            value={form.robuxCookie === "••••••••" ? "" : (form.robuxCookie || "")}
            onChange={(e) => set("robuxCookie", e.target.value)}
            placeholder={form.robuxCookie ? "(មានរួច — បំពេញម្ដងទៀតបើចង់ប្ដូរ)" : "_|WARNING:-DO-NOT-SHARE-THIS.…"}
            rows={3}
            autoComplete="off"
            style={{ fontFamily: "monospace", fontSize: 12 }}
          />
        </Field>
        <button
          type="button"
          className="ad-btn soft"
          disabled={robuxTesting}
          onClick={async () => {
            setRobuxTesting(true);
            setRobuxTest("");
            try {
              setRobuxTest(JSON.stringify(await api("/api/admin/robux-auto/test"), null, 2));
            } catch {
              setRobuxTest("test failed");
            } finally {
              setRobuxTesting(false);
            }
          }}
        >
          {robuxTesting ? "កំពុងពិនិត្យ…" : "ពិនិត្យ Group Funds / Cookie"}
        </button>
        {robuxTest ? (
          <pre style={{ marginTop: 12, padding: 12, borderRadius: 12, background: "var(--bg)", border: "1px solid var(--line)", fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{robuxTest}</pre>
        ) : null}
      </section>
      </div>

      <div hidden={tab !== "pay"}>
<section className="ad-card ad-anajak-card">
        <div className="ad-anajak-head">
          <div>
            <h2>Anajak Top Up</h2>
            <p className="ad-muted" style={{ margin: "4px 0 0" }}>
              Reseller API ·{" "}
              <a href="https://www.anajaktopup.com/" target="_blank" rel="noreferrer">anajaktopup.com</a>
              {" "}· បើកហ្គេមនៅ <b>Admin → សេវាកម្ម → Anajak Top Up</b>
            </p>
          </div>
          <span className={`ad-pill ${integStatus?.anajakTopupReady ? "ok" : "off"}`}>
            {integStatus?.anajakTopupReady ? "Ready" : "Not configured"}
          </span>
        </div>
        <p className="ad-muted" style={{ margin: "0 0 10px", fontSize: 13 }}>
          Env: <code>ANAJAK_API_KEY</code> · Webhook <code>/api/webhook/anajak</code> · ត្រូវ IP whitelist នៅ Anajak
        </p>
        <div className="ad-anajak-actions">
          <button
            type="button"
            className="ad-btn ghost"
            disabled={anajakBusy}
            onClick={async () => {
              setAnajakBusy(true);
              setAnajakInfo("");
              try {
                const r = await fetch("/api/admin/anajak/balance", { credentials: "include" });
                const j = await r.json();
                if (!r.ok) throw new Error(j.error || j.msg || `HTTP ${r.status}`);
                setAnajakInfo(`Balance: $${Number(j.balance ?? 0).toFixed(2)} ${j.currency || "USD"}`);
              } catch (e) {
                setAnajakInfo(`Error: ${e.message}`);
              } finally {
                setAnajakBusy(false);
              }
            }}
          >
            {anajakBusy ? "…" : "ពិនិត្យ Balance"}
          </button>
        </div>
        {anajakInfo ? <pre className="ad-anajak-result">{anajakInfo}</pre> : null}
      </section>
      </div>

      <div hidden={tab !== "general"}>
<section className="ad-card">
        <h2>ស្ថានភាពហាង</h2>
        <div className="ad-toggle-row">
          <div>
            <strong>បញ្ចូលហ្គេមស្វ័យប្រវត្តិ</strong>
            <small>បន្ទាប់ពីបង់ប្រាក់ — ប្រព័ន្ធបញ្ជាទិញទៅ provider ដែលជ្រើស (ខាងក្រោម)</small>
          </div>
          <Switch checked={!!form.autoTopup} onChange={(v) => set("autoTopup", v)} label="Auto top-up" />
        </div>

        <div className="ad-provider-split">
          <p className="ad-provider-title">ជ្រើស Top-up provider</p>
          <div className="ad-provider-cards ad-provider-4">
            {[
              {
                id: "khmer",
                title: "Khmer TopUp",
                desc: "Env: KHMER_TOPUP_API_KEY · Catalog tab Khmer TopUp",
              },
              {
                id: "fox",
                title: "TopupFox",
                desc: "Env: FOX_TOPUP_UID + API_KEY + API_SECRET",
              },
              {
                id: "anajak",
                title: "Anajak Top Up",
                desc: "Env: ANAJAK_API_KEY · anajaktopup.com · productscode លើ package",
              },
              {
                id: "both",
                title: "All providers",
                desc: "Fox / Anajak តាម game · ផ្សេងទៀត Khmer",
              },
            ].map((opt) => {
              const cur = form.topupProvider || "khmer";
              const on = cur === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`ad-provider-card${on ? " on" : ""}`}
                  onClick={() => set("topupProvider", opt.id)}
                  aria-pressed={on}
                >
                  <span className={`ad-provider-radio${on ? " on" : ""}`} aria-hidden />
                  <span className="ad-provider-text">
                    <strong>{opt.title}</strong>
                    <small>{opt.desc}</small>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="ad-muted" style={{ marginTop: 8 }}>
            ចុចជ្រើស → រួចចុច <b>រក្សាទុកការកំណត់</b>។ Anajak = ប្រើ ANAJAK_API_KEY + productscode លើ package។ Both = Fox/Anajak តាម game · ផ្សេងទៀត Khmer។
          </p>
        </div>
        <div className="ad-toggle-row">
          <div>
            <strong>បិទហាងបណ្តោះអាសន្ន</strong>
            <small>អតិថិជនមិនអាចបង្កើតការបញ្ជាទិញថ្មីបានទេ ពេលបើកមុខងារនេះ</small>
          </div>
          <Switch checked={!!form.maintenance} onChange={(v) => set("maintenance", v)} label="Maintenance" />
        </div>
      </section>
      </div>

      <div hidden={tab !== "sales"}>
      <section className="ad-card">
        <h2>កូដបញ្ចុះតម្លៃ</h2>
        {form.coupons.length > 0 ? (
          <div className="ad-coupon head">
            <span>កូដ</span>
            <span>ប្រភេទ</span>
            <span>តម្លៃ</span>
            <span>អប្បបរមា $</span>
            <span />
          </div>
        ) : (
          <p className="ad-empty">មិនទាន់មានកូដបញ្ចុះតម្លៃទេ</p>
        )}
        {form.coupons.map((c, i) => (
          <div key={i} className="ad-coupon">
            <input placeholder="CODE" value={c.code} onChange={(e) => setCoupon(i, { code: e.target.value })} />
            <select value={c.type} onChange={(e) => setCoupon(i, { type: e.target.value })}>
              <option value="percent">ភាគរយ %</option>
              <option value="fixed">ចំនួន $</option>
            </select>
            <input type="number" step="0.01" min="0" value={c.value} onChange={(e) => setCoupon(i, { value: e.target.value })} />
            <input type="number" step="0.01" min="0" value={c.min} onChange={(e) => setCoupon(i, { min: e.target.value })} />
            <button type="button" className="ad-icon-btn danger" aria-label="Remove coupon" onClick={() => set("coupons", form.coupons.filter((_, j) => j !== i))}>
              <AIcon name="trash" size={15} />
            </button>
          </div>
        ))}
        <button type="button" className="ad-btn soft" onClick={() => set("coupons", [...form.coupons, { ...emptyCoupon }])}>
          <AIcon name="plus" size={15} /> បន្ថែមកូដ
        </button>
      </section>
      </div>


      <div hidden={tab !== "sales"}>
      <section className="ad-card">
        <h2>Reseller (តម្លៃថេរ $ — មិនមែន %)</h2>
        <p className="ad-muted" style={{ marginBottom: 12 }}>
          ជ្រើស <strong>Telegram username</strong> របស់អ្នកលក់បន្ត។ ពេលគេ Login TG ក្នុង website នឹងឃើញ/បង់តម្លៃ reseller ថេរ (USD) ដែលអ្នកកំណត់តាម Pack ID។
        </p>
        <h3 style={{ fontSize: 14, margin: "8px 0" }}>Username Reseller</h3>
        {(form.resellers || []).map((r, i) => (
          <div key={i} className="ad-coupon" style={{ gridTemplateColumns: "1.4fr 1fr 1fr auto" }}>
            <input
              placeholder="username (គ្មាន @)"
              value={r.username || ""}
              onChange={(e) =>
                set(
                  "resellers",
                  form.resellers.map((x, j) => (j === i ? { ...x, username: e.target.value } : x)),
                )
              }
            />
            <input
              placeholder="Telegram ID (optional)"
              value={r.telegramId || ""}
              onChange={(e) =>
                set(
                  "resellers",
                  form.resellers.map((x, j) => (j === i ? { ...x, telegramId: e.target.value } : x)),
                )
              }
            />
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={r.active !== false}
                onChange={(e) =>
                  set(
                    "resellers",
                    form.resellers.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)),
                  )
                }
              />
              Active
            </label>
            <button
              type="button"
              className="ad-icon-btn danger"
              onClick={() => set("resellers", form.resellers.filter((_, j) => j !== i))}
            >
              <AIcon name="trash" size={15} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="ad-btn soft"
          onClick={() => set("resellers", [...(form.resellers || []), { username: "", telegramId: "", active: true }])}
        >
          + បន្ថែម username
        </button>

        <h3 style={{ fontSize: 14, margin: "20px 0 8px" }}>តម្លៃ Reseller ថេរ តាម Pack ID ($)</h3>
        <p className="ad-muted" style={{ marginBottom: 8 }}>
          Pack ID យកពី Admin → Services (លេខ package របស់ Khmer TopUp ឬ id gift card)។ តម្លៃជា <strong>ដុល្លាថេរ</strong> មិនមែនភាគរយ។
        </p>
        {Object.entries(form.resellerPrices || {}).map(([packId, price], i) => (
          <div key={packId + i} className="ad-coupon" style={{ gridTemplateColumns: "1.6fr 1fr auto" }}>
            <input
              placeholder="Pack ID"
              value={packId}
              onChange={(e) => {
                const next = { ...(form.resellerPrices || {}) };
                const val = next[packId];
                delete next[packId];
                const nk = e.target.value.trim();
                if (nk) next[nk] = val;
                set("resellerPrices", next);
              }}
            />
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="តម្លៃ $"
              value={price}
              onChange={(e) =>
                set("resellerPrices", { ...(form.resellerPrices || {}), [packId]: e.target.value })
              }
            />
            <button
              type="button"
              className="ad-icon-btn danger"
              onClick={() => {
                const next = { ...(form.resellerPrices || {}) };
                delete next[packId];
                set("resellerPrices", next);
              }}
            >
              <AIcon name="trash" size={15} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="ad-btn soft"
          onClick={() => {
            let k = "pack-id";
            let n = 1;
            const cur = form.resellerPrices || {};
            while (cur[k]) {
              k = `pack-id-${n++}`;
            }
            set("resellerPrices", { ...cur, [k]: 1 });
          }}
        >
          + បន្ថែមតម្លៃ pack
        </button>
      </section>
      </div>

      <div className="ad-savebar">
        <span className={dirty ? "wait" : "ok"}>{dirty ? "មានការផ្លាស់ប្តូរមិនទាន់រក្សាទុក" : "គ្មានការផ្លាស់ប្តូរ"}</span>
        <button type="submit" className="ad-btn primary" disabled={saving || !dirty}>
          {saving ? <span className="ad-spin light" /> : <AIcon name="check" size={16} />} រក្សាទុក
        </button>
      </div>

      <div hidden={tab !== "backup"}>
      <section className="ad-card" id="set-backup">
        <h2>Backup / Restore (ផ្លាស់ Server)</h2>
        <p className="ad-hint">
          ទាញ JSON ពេញមុនដូរ server — រួមមាន <b>services</b>, settings, orders, stock, live chat, រូប upload។
          លើ server ថ្មី: login admin → ជ្រើស file → Restore។
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
          <a className="ad-btn soft" href="/api/admin/backup" target="_blank" rel="noreferrer">
            <AIcon name="download" size={15} /> ទាញ Backup ពេញ
          </a>
          <label className="ad-btn soft" style={{ cursor: "pointer" }}>
            <input
              type="file"
              accept="application/json,.json"
              style={{ display: "none" }}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                if (!window.confirm("Restore backup នេះ? Services / orders / settings នឹងជំនួសទិន្នន័យបច្ចុប្បន្ន។")) return;
                try {
                  const text = await f.text();
                  const payload = JSON.parse(text);
                  if (payload.kind !== "yuki-full-backup" && !payload.db && !payload.settings) {
                    alert("File មិនមែន Yuki backup");
                    return;
                  }
                  const j = await api("/api/admin/restore", { method: "POST", body: JSON.stringify(payload) });
                  const sum = j.summary || {};
                  alert(
                    "Restore រួច\n" +
                      "Services: " + (sum.services ?? "?") + "\n" +
                      "Orders: " + (sum.orders ?? "?") + "\n" +
                      "Uploads: " + (sum.uploadsRestored ?? 0) + "\n" +
                      "Live chat: " + (sum.livechat ? "yes" : "no")
                  );
                  window.location.reload();
                } catch (err) {
                  alert("Restore error: " + (err?.message || err));
                }
              }}
            />
            <AIcon name="upload" size={15} /> Restore ពី file JSON
          </label>
        </div>
        <p className="ad-hint" style={{ marginTop: 10 }}>
          ក្រោយ restore លើ server ថ្មី ត្រូវដាក់ env ដដែល: ADMIN_PASSWORD, TELEGRAM_BOT_TOKEN, payment API keys (Render)។
        </p>
      </section>
      </div>
    </form>
  );
}
