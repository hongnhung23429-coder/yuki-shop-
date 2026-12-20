import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AIcon, BannerManager, DragHandle, GuideEditor, ImageSlot, PageHead, Switch, WideImageSlot, api, arrayMove, toast, usd, useSortable } from "./ui";

const blank = { enabled: false, showWhenOff: false, featured: false, famous: false, markup: null, packages: null, packPrices: {}, image: "", banner: "", banners: [], packIcon: "", packImages: {} };

function sellPrice(cost, markup) {
  return Math.ceil(cost * (1 + (Number(markup) || 0) / 100) * 100 - 1e-9) / 100;
}

function markOf(name) {
  const w = String(name).replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean);
  if (!w.length) return "?";
  return (w.length === 1 ? w[0].slice(0, 2) : w[0][0] + w[1][0]).toUpperCase();
}



/* ------------------------------------------------------------------ */
/* One game card                                                       */
/* ------------------------------------------------------------------ */
function GameCard({ g, s, defaultMarkup, isOpen, onToggleOpen, patch }) {
  const markup = s.markup === null || s.markup === "" ? defaultMarkup : s.markup;
  const chosen = s.packages ? new Set(s.packages) : new Set(g.packs.map((p) => p.id));
  const customPacks = Object.keys(s.packImages || {}).length;

  function togglePack(id) {
    const set = new Set(chosen);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    patch(g.slug, { packages: set.size === g.packs.length ? null : Array.from(set) });
  }

  function setPackLabel(field, id, val) {
    const next = { ...(s[field] || {}) };
    const v = String(val || "").slice(0, 24);
    if (v.trim()) next[id] = v;
    else delete next[id];
    patch(g.slug, { [field]: next });
  }

  function setPackImage(id, url) {
    const next = { ...(s.packImages || {}) };
    if (url) next[id] = url;
    else delete next[id];
    patch(g.slug, { packImages: next });
  }

  return (
    <article className={`ad-game${s.enabled ? " on" : ""}`}>
      <div className="ad-game-main">
        <ImageSlot
          size={76}
          round={18}
          src={s.image || g.image}
          fallback={markOf(g.name)}
          custom={!!s.image}
          label="Upload រូបហ្គេម"
          onUrl={(url) => patch(g.slug, { image: url })}
          onClear={() => patch(g.slug, { image: "" })}
        />
        <div className="ad-game-info">
          <div className="ad-game-name">{g.name}</div>
          <div className="ad-game-sub">
            {g.slug} · {g.packs.length} កញ្ចប់
          </div>
          <div className="ad-tags">
            {s.image ? <span className="ad-tag">រូបផ្ទាល់ខ្លួន</span> : null}
            {(s.banners?.length || s.banner) ? <span className="ad-tag ok">Banner {s.banners?.length || 1}</span> : null}
            {s.enabled ? (
              <span className="ad-tag ok">កំពុងលក់ · {chosen.size} កញ្ចប់</span>
            ) : s.showWhenOff ? (
              <span className="ad-tag">បង្ហាញជា OFF</span>
            ) : (
              <span className="ad-tag">លាក់ពី website</span>
            )}
          </div>
        </div>
        <div className="ad-game-sw">
          <Switch checked={s.enabled} onChange={(v) => patch(g.slug, { enabled: v })} label={`លក់ ${g.name}`} />
          <small>{s.enabled ? "បើក" : "បិទ"}</small>
        </div>
      </div>

      <BannerManager
        banners={s.banners}
        legacy={s.banner}
        onChange={(list) => patch(g.slug, { banners: list, banner: list[0] || "" })}
      />

      <div className="ad-game-controls">
        <button
          type="button"
          className={`ad-chip small${s.featured ? " active" : ""}`}
          onClick={() => {
            const next = !s.featured;
            patch(g.slug, { featured: next, famous: next });
          }}
          title="បង្ហាញក្នុងផ្នែកពេញនិយមលើទំព័រដើម"
        >
          <AIcon name="star" size={13} /> ពេញនិយម
        </button>
        <label className="ad-inline">
          បូកថែម %
          <input
            type="number"
            min="0"
            step="0.5"
            value={s.markup ?? ""}
            placeholder={String(defaultMarkup)}
            onChange={(e) => patch(g.slug, { markup: e.target.value === "" ? null : e.target.value })}
          />
        </label>
        {!s.enabled ? (
          <label className="ad-check" title="ពេលបិទលក់ ហ្គេមនេះលាក់ពី website។ ធីកនេះដើម្បីបង្ហាញវាជា OFF/ថែទាំ">
            <input
              type="checkbox"
              checked={!!s.showWhenOff}
              onChange={(e) => patch(g.slug, { showWhenOff: e.target.checked })}
            />
            បង្ហាញជា OFF
          </label>
        ) : null}
        <button type="button" className="ad-btn soft sm" onClick={onToggleOpen}>
          កញ្ចប់ ({chosen.size}/{g.packs.length}){customPacks ? ` · ${customPacks} រូប` : ""}
          <span className={`ad-chev${isOpen ? " up" : ""}`}>
            <AIcon name="chevron" size={14} />
          </span>
        </button>
      </div>

      <div className="ad-game-guide">
        <label className="ad-form-grid" style={{ display: "block", marginBottom: 10 }}>
          <span style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4, color: "var(--ad-muted, #89bab8)" }}>
            Note ក្រោម username (website) — គ្រប់ service · បន្ទាត់ថ្មី = មួយជួរ
          </span>
          <textarea
            rows={3}
            style={{ width: "100%", borderRadius: 10, padding: "8px 10px", fontSize: 13 }}
            value={s.notesKm || ""}
            placeholder={"• បញ្ចូល ID / Username ឲ្យត្រឹមត្រូវ\n• ពិនិត្យមុនបង់ប្រាក់"}
            onChange={(e) => patch(g.slug, { notesKm: e.target.value, notesEn: e.target.value })}
          />
        </label>
        <GuideEditor value={s.safetyGuide} onChange={(v) => patch(g.slug, { safetyGuide: v })} />
      </div>

      {isOpen ? (
        <div className="ad-packs">
          <div className="ad-packs-tools">
            <div className="ad-default-icon">
              <ImageSlot
                size={48}
                round={12}
                src={s.packIcon}
                fallback="＋"
                custom={!!s.packIcon}
                label="Upload រូបកញ្ចប់ស្តង់ដារ"
                onUrl={(url) => patch(g.slug, { packIcon: url })}
                onClear={() => patch(g.slug, { packIcon: "" })}
              />
              <div>
                <strong>រូបកញ្ចប់ស្តង់ដារ</strong>
                <small>ប្រើជាមួយគ្រប់កញ្ចប់ដែលមិនទាន់មានរូបផ្ទាល់ខ្លួន</small>
              </div>
            </div>
            <div className="ad-packs-btns">
              <button type="button" className="ad-btn soft sm" onClick={() => patch(g.slug, { packages: null })}>
                ជ្រើសទាំងអស់
              </button>
              <button type="button" className="ad-btn soft sm" onClick={() => patch(g.slug, { packages: [] })}>
                ដកទាំងអស់
              </button>
            </div>
          </div>

          <div className="ad-pk-head">
            <span />
            <span>រូប</span>
            <span>កញ្ចប់</span>
            <span className="r">ដើម</span>
            <span className="r">លក់ $</span>
          </div>
          {g.packs.map((p) => {
            const custom = s.packImages?.[p.id] || "";
            const effective = custom || s.packIcon || p.image || "";
            return (
              <div key={p.id} className={`ad-pk${chosen.has(p.id) ? "" : " off"}`}>
                <input type="checkbox" checked={chosen.has(p.id)} onChange={() => togglePack(p.id)} aria-label={p.name} />
                <ImageSlot
                  size={44}
                  round={11}
                  src={effective}
                  fallback="＋"
                  custom={!!custom}
                  label={`Upload រូប ${p.name}`}
                  onUrl={(url) => setPackImage(p.id, url)}
                  onClear={() => setPackImage(p.id, "")}
                />
                <div className="ad-pk-name">
                  <strong>{p.name}</strong>
                  <small>
                    {p.category}
                    {p.inStock ? "" : " · អស់ស្តុក"}
                  </small>
                  <span className="ad-pk-badges">
                    <input
                      placeholder="ស្លាក (GAMEPASS)"
                      maxLength={24}
                      value={s.packTags?.[p.id] || ""}
                      onChange={(e) => setPackLabel("packTags", p.id, e.target.value)}
                      aria-label="Tag"
                    />
                    <input
                      placeholder="+1 Coin"
                      maxLength={24}
                      value={s.packBonus?.[p.id] || ""}
                      onChange={(e) => setPackLabel("packBonus", p.id, e.target.value)}
                      aria-label="Bonus"
                    />
                  </span>
                </div>
                <span className="r muted">{usd(p.cost)}</span>
                <span className="r price ad-pk-price-edit">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    title="តម្លៃលក់ (ទុកចោល = តាម markup %)"
                    placeholder={String(sellPrice(p.cost, markup))}
                    value={
                      s.packPrices && s.packPrices[p.id] != null && s.packPrices[p.id] !== ""
                        ? s.packPrices[p.id]
                        : ""
                    }
                    onChange={(e) => {
                      const next = { ...(s.packPrices || {}) };
                      const v = e.target.value;
                      if (v === "" || v == null) delete next[p.id];
                      else next[p.id] = v;
                      patch(g.slug, { packPrices: Object.keys(next).length ? next : {} });
                    }}
                  />
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

/* ─── Local services (Roblox / manual delivery) ─── */
function blankLocal() {
  return {
    id: "",
    name: "",
    nameKm: "",
    region: "Cambodia / Global",
    blurbKm: "បង់រួចទទួលកូដតាម Live Chat",
    blurbEn: "Pay then get code via Live Chat",
    famous: true,
    hot: true,
    open: true,
    hue: 210,
    mark: "GC",
    image: "",
    banner: "",
    banners: [],
    deliveryType: "gift_code",
    idHintKm: "",
    idHintEn: "",
    packs: [{ id: "", name: "", price: 0, cost: 0, category: "Roblox" }],
  };
}




function LocalServicesPanel() {
  const [products, setProducts] = useState([]);
  const [usingDefaults, setUsingDefaults] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editIdx, setEditIdx] = useState(0);
  const [stockCounts, setStockCounts] = useState({});
  const [stockDraft, setStockDraft] = useState({});
  const [stockBusy, setStockBusy] = useState("");
  const [stockOk, setStockOk] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api("/api/admin/local-products");
      setProducts(Array.isArray(d.products) ? d.products : []);
      setUsingDefaults(!!d.usingDefaults);
      let counts = d.stockCounts || {};
      try {
        const st = await api("/api/admin/gift-stock");
        counts = st.counts || counts;
        setStockOk(true);
      } catch {
        setStockOk(false);
      }
      setStockCounts(counts);
    } catch {
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(list) {
    setSaving(true);
    try {
      const d = await api("/api/admin/local-products", {
        method: "PUT",
        body: JSON.stringify({ products: list }),
      });
      setProducts(d.products || list);
      setUsingDefaults(false);
      toast("បានរក្សាទុក services");
      await load();
    } catch {
      toast("រក្សាទុកមិនបាន", "bad");
    } finally {
      setSaving(false);
    }
  }

  async function saveStock(packId, mode) {
    const text = stockDraft[packId] ?? "";
    if (!String(text).trim() && mode === "append") {
      toast("សូមបិទកូដសិន", "bad");
      return;
    }
    setStockBusy(packId);
    try {
      const d = await api(`/api/admin/gift-stock/${encodeURIComponent(packId)}`, {
        method: "PUT",
        body: JSON.stringify({ codes: text, mode: mode || "replace" }),
      });
      setStockCounts((c) => ({ ...c, [packId]: d.count }));
      setStockOk(true);
      toast(mode === "append" ? `បន្ថែមស្តុក · សរុប ${d.count}` : `ស្តុកថ្មី · ${d.count} កូដ`);
      if (d.autoDelivered > 0) toast(`បានបញ្ជូនស្វ័យប្រវត្តិ ${d.autoDelivered} order ដែលកំពុងរង់ចាំស្តុក`);
      if (mode !== "append") setStockDraft((s) => ({ ...s, [packId]: "" }));
    } catch {
      setStockOk(false);
      toast("Stock API មិនដំណើរការ — deploy server/index.js + store.js", "bad");
    } finally {
      setStockBusy("");
    }
  }

  function addProduct(type) {
    const id = `svc-${Date.now().toString(36)}`;
    const isChat = type === "live_chat";
    const p = {
      id,
      name: isChat ? "Live Chat Service" : "Stock Gift Service",
      nameKm: isChat ? "សេវា Live Chat" : "សេវាស្តុកកូដ",
      region: "Cambodia",
      blurbKm: isChat ? "បង់រួចទាក់ទង Live Chat / Telegram" : "បង់រួចទទួលកូដស្វ័យប្រវត្តិ",
      blurbEn: isChat ? "Pay then contact Live Chat" : "Pay then get code from stock",
      famous: true,
      hot: true,
      open: true,
      hue: isChat ? 280 : 210,
      mark: isChat ? "LC" : "ST",
      image: "",
      deliveryType: isChat ? "live_chat" : (p.deliveryType === "robux_send" ? "robux_send" : "stock"),
      requireUsername: isChat ? true : false,
      packs: [{ id: `${id}-1`, name: "Pack 1", nameKm: "Pack 1", price: 1, cost: 1, category: "Roblox", image: "" }],
    };
    setProducts((x) => [...x, p]);
    setEditIdx(products.length);
  }

  function updateAt(i, patch) {
    setProducts((list) => list.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }
  function updatePack(pi, pk, patch) {
    setProducts((list) =>
      list.map((p, idx) => {
        if (idx !== pi) return p;
        return { ...p, packs: (p.packs || []).map((x, j) => (j === pk ? { ...x, ...patch } : x)) };
      }),
    );
  }
  function addPack(pi) {
    setProducts((list) =>
      list.map((p, idx) => {
        if (idx !== pi) return p;
        const n = (p.packs || []).length + 1;
        return {
          ...p,
          packs: [...(p.packs || []), { id: `${p.id}-${n}`, name: `Pack ${n}`, nameKm: `Pack ${n}`, price: 1, cost: 1, category: "Roblox", image: "" }],
        };
      }),
    );
  }
  function removePack(pi, pk) {
    setProducts((list) =>
      list.map((p, idx) => {
        if (idx !== pi) return p;
        return { ...p, packs: (p.packs || []).filter((_, j) => j !== pk) };
      }),
    );
  }
  // drag-to-reorder: services (array order = order on the storefront) and packs inside a service
  function moveProduct(from, to) {
    setProducts((list) => arrayMove(list, from, to));
    setEditIdx((cur) => (cur === from ? to : cur > from && cur <= to ? cur - 1 : cur < from && cur >= to ? cur + 1 : cur));
    toast("រៀបលំដាប់រួច — ចុច «រក្សាទុក» ដើម្បីប្រើ");
  }
  function movePack(pi, from, to) {
    setProducts((list) => list.map((p, idx) => (idx === pi ? { ...p, packs: arrayMove(p.packs || [], from, to) } : p)));
  }
  const svcSort = useSortable(moveProduct);
  const packSort = useSortable((from, to) => movePack(editIdx, from, to));
  function removeProduct(i) {
    if (!confirm("លុប service នេះ?")) return;
    setProducts((list) => list.filter((_, idx) => idx !== i));
    setEditIdx(0);
  }

  const stockPacks = [];
  products.forEach((p) => {
    const dt = p.deliveryType === "gift_code" ? "stock" : p.deliveryType;
    if (dt !== "stock") return;
    (p.packs || []).forEach((pk) => stockPacks.push({ service: p.name || p.id, pack: pk }));
  });

  return (
    <section className="ad-local">
      <header className="ad-local-head">
        <div className="ad-local-head-text">
          <h1>
            <AIcon name="box" size={20} /> សេវា Local
          </h1>
          <p>
            <b>ស្តុក</b> = កូដ auto · <b>Live Chat</b> = ឆាត Admin បន្ទាប់ពីបង់
          </p>
        </div>
        <div className="ad-local-actions">
          <button type="button" className="ad-btn soft" onClick={load} disabled={loading}>
            <AIcon name="refresh" size={16} /> ផ្ទុក
          </button>
          <button type="button" className="ad-btn soft" onClick={() => addProduct("stock")}>
            <AIcon name="plus" size={15} /> ស្តុក
          </button>
          <button type="button" className="ad-btn soft" onClick={() => addProduct("live_chat")}>
            <AIcon name="plus" size={15} /> Live Chat
          </button>
          <button type="button" className="ad-btn primary" disabled={saving} onClick={() => save(products)}>
            {saving ? "…" : (<><AIcon name="check" size={16} /> រក្សាទុក</>)}
          </button>
        </div>
      </header>

      <div className="ad-local-body">
        {/* Stock zone */}
        <div className="ad-stock-zone">
          <div className="ad-stock-zone-head">
            <div className="ad-stock-zone-title">
              <span className="ad-stock-ico" aria-hidden>
                <AIcon name="box" size={18} />
              </span>
              <div>
                <strong>ដាក់ស្តុកកូដ</strong>
                <p>បិទកូដ ១ បន្ទាត់ = ១ កូដ · បន្ថែម = រក្សាចាស់ · ជំនួស = លុបចាស់</p>
              </div>
            </div>
            <div className="ad-stock-summary">
              <span className="ad-stock-pill">
                {stockPacks.length} packs
              </span>
              <span className={`ad-stock-pill ${(Object.values(stockCounts).reduce((a, b) => a + (Number(b) || 0), 0)) > 0 ? "ok" : "empty"}`}>
                សរុប {Object.values(stockCounts).reduce((a, b) => a + (Number(b) || 0), 0)} កូដ
              </span>
            </div>
          </div>

          {!stockOk ? (
            <div className="ad-banner warn">
              <AIcon name="alert" size={16} />
              <span>Stock API មិនទាន់ដំណើរការ — deploy <code>server/index.js</code> + <code>server/store.js</code></span>
            </div>
          ) : null}

          {loading ? (
            <div className="ad-loading"><span className="ad-spin" /> កំពុងផ្ទុក…</div>
          ) : stockPacks.length === 0 ? (
            <div className="ad-stock-empty">
              <div className="ad-stock-empty-ico"><AIcon name="box" size={28} /></div>
              <strong>មិនទាន់មាន pack ស្តុក</strong>
              <p>ចុចប៊ូតុង <b>+ ស្តុក</b> ខាងលើ ដើម្បីបង្កើត service រួចបន្ថែម pack</p>
            </div>
          ) : (
            <div className="ad-stock-list">
              {stockPacks.map(({ service, pack: pk }) => {
                const left = stockCounts[pk.id] || 0;
                const busy = stockBusy === pk.id;
                const lines = String(stockDraft[pk.id] ?? "")
                  .split(/\n/)
                  .map((x) => x.trim())
                  .filter(Boolean).length;
                return (
                  <div key={pk.id} className={`ad-stock-card${left > 0 ? " has" : " low"}`}>
                    <div className="ad-stock-card-top">
                      <div className="ad-stock-card-info">
                        <div className="ad-stock-card-name">
                          <strong>{pk.name || pk.id}</strong>
                          <span className="ad-stock-svc">{service}</span>
                        </div>
                        <div className="ad-stock-card-meta">
                          <code>{pk.id}</code>
                          <span>${Number(pk.price || 0).toFixed(2)}</span>
                        </div>
                      </div>
                      <div className={`ad-stock-badge${left > 0 ? " ok" : " zero"}`}>
                        <span className="ad-stock-badge-n">{left}</span>
                        <span className="ad-stock-badge-l">នៅសល់</span>
                      </div>
                    </div>

                    <label className="ad-stock-label">
                      បិទកូដ (១ បន្ទាត់ ១ កូដ)
                      {lines > 0 ? <em> · {lines} បន្ទាត់</em> : null}
                    </label>
                    <textarea
                      className="ad-stock-ta"
                      rows={4}
                      placeholder={"CODE-001\nCODE-002\nCODE-003"}
                      value={stockDraft[pk.id] ?? ""}
                      onChange={(e) => setStockDraft((s) => ({ ...s, [pk.id]: e.target.value }))}
                    />

                    <div className="ad-stock-actions">
                      <button
                        type="button"
                        className="ad-btn primary"
                        disabled={busy}
                        onClick={() => saveStock(pk.id, "append")}
                      >
                        {busy ? "…" : (<><AIcon name="box" size={15} /> បន្ថែមស្តុក</>)}
                      </button>
                      <button
                        type="button"
                        className="ad-btn soft"
                        disabled={busy}
                        onClick={() => confirm("ជំនួសស្តុកទាំងអស់? កូដចាស់នឹងត្រូវលុប។") && saveStock(pk.id, "replace")}
                      >
                        ជំនួសទាំងអស់
                      </button>
                      <button
                        type="button"
                        className="ad-btn soft sm"
                        disabled={busy || !(stockDraft[pk.id] || "").trim()}
                        onClick={() => setStockDraft((s) => ({ ...s, [pk.id]: "" }))}
                        title="សម្អាត"
                      >
                        សម្អាត
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Service list */}
        <div className="ad-svc-list">
          <div className="ad-section-title">
            <strong>បញ្ជី Service</strong>
          </div>
          {products.length > 1 ? <p className="ad-sort-hint">⠿ ទាញចំណុច ⠿ ខាងឆ្វេង ដើម្បីរៀបលំដាប់ (លើទូរស័ព្ទក៏បាន) · លំដាប់នេះគឺជាលំដាប់លើ website</p> : null}

          {loading ? null : products.length === 0 ? (
            <p className="ad-empty">មិនទាន់មាន — ចុច + ស្តុក ឬ + Live Chat</p>
          ) : (
            products.map((p, i) => {
              const open = editIdx === i;
              let dt = p.deliveryType || "stock";
              if (dt === "gift_code") dt = "stock";
              const isStock = dt === "stock";
              const needUser =
                typeof p.requireUsername === "boolean"
                  ? p.requireUsername
                  : dt === "live_chat";
              const totalStock = (p.packs || []).reduce((s, pk) => s + (stockCounts[pk.id] || 0), 0);
              return (
                <article key={p.id || i} className={`ad-svc-item${p.open !== false ? " on" : ""}`} {...svcSort.item(i)}>
                  <div className="ad-svc-row">
                    <DragHandle props={svcSort.handle(i)} />
                    {p.image ? (
                      <img src={p.image} alt="" className="ad-svc-thumb" />
                    ) : (
                      <span className="ad-svc-mark">{(p.mark || "GC").slice(0, 2)}</span>
                    )}
                    <div className="ad-svc-info">
                      <strong>{p.name || p.id}</strong>
                      <small>
                        {(p.packs || []).length} packs
                        {isStock ? ` · ស្តុក ${totalStock}` : " · Live Chat"}
                        {needUser ? " · Username" : ""}
                        {(p.banners?.length || p.banner) ? ` · Banner ${p.banners?.length || 1}` : ""}
                      </small>
                    </div>
                    <span className={`ad-tag${isStock ? " ok" : ""}`}>{isStock ? "ស្តុក" : "Live Chat"}</span>
                    <button
                      type="button"
                      className={`ad-btn${needUser ? " primary" : " soft"} sm`}
                      onClick={async () => {
                        const next = products.map((x, idx) =>
                          idx === i ? { ...x, requireUsername: !needUser } : x,
                        );
                        setProducts(next);
                        await save(next);
                      }}
                    >
                      <AIcon name={needUser ? "check" : "x"} size={13} /> User
                    </button>
                    <label className="ad-check">
                      <input
                        type="checkbox"
                        checked={p.open !== false}
                        onChange={(e) => updateAt(i, { open: e.target.checked })}
                      />
                      បើកលក់
                    </label>
                    {p.open === false ? (
                      <label className="ad-check" title="ពេលបិទ វាលាក់ពី website។ ធីកនេះដើម្បីបង្ហាញជា OFF">
                        <input
                          type="checkbox"
                          checked={!!p.showWhenOff}
                          onChange={(e) => updateAt(i, { showWhenOff: e.target.checked })}
                        />
                        បង្ហាញជា OFF
                      </label>
                    ) : null}
                    <button type="button" className={`ad-btn${(p.banners?.length || p.banner) ? " primary" : " soft"} sm`} onClick={() => setEditIdx(i)} title="កំណត់ banner">
                      <AIcon name="upload" size={13} /> Banner
                    </button>
                    <button type="button" className="ad-btn soft sm" onClick={() => setEditIdx(open ? -1 : i)}>
                      {open ? "បិទ" : "កែ"}
                    </button>
                    <button type="button" className="ad-btn danger sm" onClick={() => removeProduct(i)}>
                      <AIcon name="trash" size={14} /> លុប
                    </button>
                  </div>

                  {open ? (
                    <div className="ad-svc-edit">
                      <div className="ad-svc-edit-top">
                        <ImageSlot
                          src={p.image || ""}
                          fallback={(p.mark || "GC").slice(0, 2)}
                          size={64}
                          custom={!!p.image}
                          label="រូប"
                          onUrl={(url) => updateAt(i, { image: url })}
                          onClear={() => updateAt(i, { image: "" })}
                        />
                        <div className="ad-form-grid">
                          <label>
                            ID
                            <input value={p.id} onChange={(e) => updateAt(i, { id: e.target.value })} />
                          </label>
                          <label>
                            Name EN
                            <input value={p.name || ""} onChange={(e) => updateAt(i, { name: e.target.value })} />
                          </label>
                          <label>
                            Name KM
                            <input value={p.nameKm || ""} onChange={(e) => updateAt(i, { nameKm: e.target.value })} />
                          </label>
                          <label className="span-2">
                            ការពិពណ៌នា
                            <input
                              value={p.blurbKm || ""}
                              onChange={(e) => updateAt(i, { blurbKm: e.target.value, blurbEn: e.target.value })}
                            />
                          </label>
                          <label className="span-2">
                            Hint ក្នុងប្រអប់ (ខ្លី) — placeholder
                            <input
                              value={p.idHintKm || ""}
                              placeholder="ឧ. បញ្ចូល Username Roblox"
                              onChange={(e) =>
                                updateAt(i, { idHintKm: e.target.value, idHintEn: e.target.value })
                              }
                            />
                          </label>
                          <label className="span-2">
                            Note ក្រោម username (បង្ហាញលើ website) — Admin កែបាន · បន្ទាត់ថ្មី = មួយ bullet
                            <textarea
                              rows={4}
                              value={p.notesKm || ""}
                              placeholder={"• បញ្ចូល Roblox Username (មិនមែន Display Name)\n• Robux ចូលក្នុង 1–2 ថ្ងៃ\n• !️ អតិបរមា 500 Robux/ថ្ងៃ"}
                              onChange={(e) =>
                                updateAt(i, { notesKm: e.target.value, notesEn: e.target.value })
                              }
                            />
                          </label>

                          <GuideEditor value={p.safetyGuide} onChange={(v) => updateAt(i, { safetyGuide: v })} />
                        </div>
                      </div>

                      <BannerManager
                        banners={p.banners}
                        legacy={p.banner}
                        onChange={(list) => {
                          setProducts((prev) => {
                            const next = prev.map((p, idx) =>
                              idx === i ? { ...p, banners: list, banner: list[0] || "" } : p
                            );
                            // autosave banner so service keeps its own image
                            setTimeout(() => save(next), 400);
                            return next;
                          });
                        }}
                      />

                      <div className="ad-mode-label">របៀបដំណើរការ</div>
                      <div className="ad-mode-grid">
                        {[
                          { dt: "stock", user: false, label: "ស្តុក", sub: "កូដ auto · គ្មាន username" },
                          { dt: "stock", user: true, label: "ស្តុក + User", sub: "កូដ auto · មាន form" },
                          { dt: "live_chat", user: false, label: "Live Chat", sub: "ឆាត Admin · គ្មាន username" },
                          { dt: "live_chat", user: true, label: "Live Chat + User", sub: "ឆាត Admin · មាន form" },
                        ].map((m) => {
                          const on = dt === m.dt && !!needUser === m.user;
                          return (
                            <button
                              key={m.dt + String(m.user)}
                              type="button"
                              className={`ad-mode${on ? " on" : ""}`}
                              onClick={() =>
                                updateAt(i, {
                                  deliveryType: m.dt,
                                  requireUsername: m.user,
                                  mark: m.dt === "live_chat" ? "LC" : "ST",
                                })
                              }
                            >
                              <strong>{m.label}</strong>
                              <span>{m.sub}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="ad-mode-label">Packs</div>
                      {(p.packs || []).map((pk, j) => (
                        <div key={pk.id || j} className="ad-pack-row" {...packSort.item(j)}>
                          <DragHandle props={packSort.handle(j)} />
                          <ImageSlot
                            src={pk.image || ""}
                            fallback={(pk.name || "?").slice(0, 1)}
                            size={40}
                            custom={!!pk.image}
                            label=""
                            onUrl={(url) => updatePack(i, j, { image: url })}
                            onClear={() => updatePack(i, j, { image: "" })}
                          />
                          <input placeholder="id" value={pk.id} onChange={(e) => updatePack(i, j, { id: e.target.value })} />
                          <input
                            placeholder="name"
                            value={pk.name}
                            onChange={(e) => updatePack(i, j, { name: e.target.value, nameKm: e.target.value })}
                          />
                          <input
                            type="number"
                            step="0.01"
                            placeholder="$"
                            value={pk.price}
                            onChange={(e) => updatePack(i, j, { price: Number(e.target.value) })}
                          />
                          <input
                            type="number"
                            step="0.01"
                            placeholder="cost"
                            value={pk.cost}
                            onChange={(e) => updatePack(i, j, { cost: Number(e.target.value) })}
                          />
                          <input
                            className="ad-pack-mini"
                            placeholder="ស្លាក"
                            maxLength={24}
                            value={pk.tag || ""}
                            onChange={(e) => updatePack(i, j, { tag: e.target.value })}
                            aria-label="Tag"
                          />
                          <input
                            className="ad-pack-mini"
                            placeholder="+Coin"
                            maxLength={24}
                            value={pk.bonus || ""}
                            onChange={(e) => updatePack(i, j, { bonus: e.target.value })}
                            aria-label="Bonus"
                          />
                          <button type="button" className="ad-btn danger sm" onClick={() => removePack(i, j)}>
                            <AIcon name="x" size={14} />
                          </button>
                        </div>
                      ))}
                      <button type="button" className="ad-btn soft sm" onClick={() => addPack(i)}>
                        <AIcon name="plus" size={14} /> Pack
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}






const FOX_CFG = {
  label: "Kairozen Store",
  sub: "Games from Kairozen Store API · enable · markup · banners",
  games: "/api/admin/fox-games",
  balance: "/api/admin/fox/balance",
  select: "/api/admin/fox-selection",
  errHint: "Kairozen API error — ពិនិត្យ URL / UID / API Key នៅកាត «API Kairozen Store» ខាងក្រោម",
};
const B2G_CFG = {
  label: "Bay2Game",
  sub: "Games from Bay2Game API · enable · markup · banners",
  games: "/api/admin/b2g-games",
  balance: "/api/admin/b2g/balance",
  select: "/api/admin/b2g-selection",
  errHint: "Bay2Game API error — ពិនិត្យ BAY2GAME_API_KEY ក្នុង Render",
  setup: true,
  envKey: "BAY2GAME_API_KEY",
};
const ANAJAK_CFG = {
  label: "Anajak Top Up",
  sub: "Games from Anajak API · enable · markup · បំពេញ API key ខាងក្រោម",
  games: "/api/admin/anajak-games",
  balance: "/api/admin/anajak/balance",
  select: "/api/admin/anajak-selection",
  errHint: "Anajak API error — ពិនិត្យ API key ក្នុង tab នេះ + IP whitelist",
  setup: true,
  envKey: "ANAJAK_API_KEY (ឬបំពេញក្នុង Admin)",
  extraStep: " · ឬបំពេញ API key ក្នុងប្រអប់ខាងក្រោម · ផ្ញើ Render IP ទៅ Anajak whitelist",
  keyForm: true,
};

function B2gSetup({ err, bal, games, sel, enabledCount, onMarkup, onEnableAll, cfg }) {
  const label = cfg?.label || "Bay2Game";
  const envKey = cfg?.envKey || "BAY2GAME_API_KEY";
  const noKey = /not set|not configured|ANAJAK_API_KEY/i.test(err || "");
  const connected = !err && bal && bal.balance != null;
  const hasGames = !!games && games.length > 0;
  const sample = games?.[0]?.packs?.[0];
  const mk = Number(sel.markupPercent) || 0;
  const cost = sample ? Number(sample.cost) || 0 : 0;
  const steps = [
    { ok: !noKey && !(err && /not set|not configured/i.test(err)), t: "ដាក់ API key ក្នុង Render", d: `Render → Environment → ${envKey} (មិនដាក់ក្នុង chat/repo) រួច Redeploy` + (cfg?.extraStep || "") },
    { ok: connected, t: "តភ្ជាប់ជោគជ័យ", d: connected ? `Wallet $${Number(bal.balance).toFixed(2)}${bal.profile?.username ? ` · ${bal.profile.username}` : ""}` : `ចុច «ទាញពី ${label}» បន្ទាប់ពី redeploy` },
    { ok: enabledCount > 0, t: "ជ្រើសហ្គេម + កំណត់ margin", d: enabledCount > 0 ? `កំពុងលក់ ${enabledCount} ហ្គេម` : "ជ្រើស % ខាងក្រោម រួចបើកហ្គេម" },
    { ok: false, t: "សាកល្បងទិញ ១ ដង", d: "ទិញ product តម្លៃទាបពីហាង ដើម្បីបញ្ជាក់ថាដឹកជញ្ជូនបាន" },
  ];
  return (
    <section className="ad-card b2g-setup">
      <div className="b2g-head">
        <strong>{label} · ដំណើរការរៀបចំ</strong>
        <span className={`b2g-badge ${connected ? "ok" : noKey ? "bad" : "wait"}`}>
          {connected ? "តភ្ជាប់រួច" : noKey ? "មិនទាន់មាន key" : "កំពុងពិនិត្យ"}
        </span>
      </div>
      <ol className="b2g-steps">
        {steps.map((st, i) => (
          <li key={i} className={st.ok ? "done" : ""}>
            <span className="b2g-dot">{st.ok ? "OK" : i + 1}</span>
            <span>
              <b>{st.t}</b>
              <small>{st.d}</small>
            </span>
          </li>
        ))}
      </ol>
      {hasGames ? (
        <div className="b2g-quick">
          <span className="b2g-lbl">Margin ទូទៅ</span>
          {[10, 15, 20, 30, 50].map((n) => (
            <button key={n} type="button" className={`ad-chip${mk === n ? " active" : ""}`} onClick={() => onMarkup(n)}>
              +{n}%
            </button>
          ))}
          <span className="grow" />
          <button type="button" className="ad-btn sm" onClick={() => onEnableAll(mk || 15)}>
            បើកទាំងអស់{mk ? "" : " + 15%"}
          </button>
        </div>
      ) : null}
      {hasGames && sample ? (
        <p className="ad-muted b2g-prev">
          ឧទាហរណ៍៖ {games[0].name} · {sample.name} — ថ្លៃដើម <b>${cost.toFixed(2)}</b> → លក់ <b>${(Math.round(cost * (1 + mk / 100) * 100) / 100).toFixed(2)}</b>
          {" "}(ចំណេញ ${(Math.round(cost * mk) / 100).toFixed(2)})។ ថ្លៃដើមជា USD ពី {label}។
        </p>
      ) : null}
    </section>
  );
}


function AnajakKeyForm({ onSaved }) {
  const [key, setKey] = useState("");
  const [url, setUrl] = useState("https://www.anajaktopup.com/api/v1");
  const [meta, setMeta] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  function loadCfg() {
    api("/api/admin/anajak-config")
      .then((d) => {
        setMeta(d);
        if (d.anajakApiUrl) setUrl(d.anajakApiUrl);
        if (d.hasKey) setKey("••••••••");
        else setKey("");
      })
      .catch((e) => setMsg(e.message || "load failed"));
  }
  useEffect(() => {
    loadCfg();
  }, []);

  async function save(clear) {
    setBusy(true);
    setMsg("");
    try {
      const body = { anajakApiUrl: url };
      if (clear) body.clearKey = true;
      else if (key && key !== "••••••••") body.anajakApiKey = key;
      const d = await api("/api/admin/anajak-config", { method: "PUT", body: JSON.stringify(body) });
      setMeta(d);
      if (d.hasKey) setKey("••••••••");
      setMsg(clear ? "លុប key រួច" : "រក្សាទុក API key រួច");
      toast(clear ? "លុប Anajak key រួច" : "រក្សាទុក Anajak API key រួច", "ok");
      onSaved?.();
    } catch (e) {
      setMsg(e.message || "save failed");
      toast(e.message || "រក្សាទុកមិនបាន", "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ad-card ad-anajak-key">
      <div className="ad-anajak-head" style={{ marginBottom: 12 }}>
        <div>
          <strong>API Key · បំពេញក្នុង Admin</strong>
          <p className="ad-muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
            ដាក់ key ទីនេះ — មិនចាំបាច់ Render env (បើ env មាន នឹងប្រើជា fallback)
          </p>
        </div>
        <span className={`ad-pill ${meta?.ready ? "ok" : "off"}`}>
          {meta?.ready ? `Ready · ${meta.source || "admin"}` : "Not configured"}
        </span>
      </div>
      <div className="ad-anajak-fields">
        <label>
          <span>API Key</span>
          <input
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="paste Anajak api_key…"
          />
        </label>
        <label>
          <span>API URL (optional)</span>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.anajaktopup.com/api/v1"
          />
        </label>
      </div>
      <div className="ad-anajak-actions" style={{ marginTop: 12 }}>
        <button type="button" className="ad-btn" disabled={busy} onClick={() => save(false)}>
          {busy ? "…" : "រក្សាទុក Key"}
        </button>
        <button type="button" className="ad-btn ghost" disabled={busy || !meta?.hasKey} onClick={() => save(true)}>
          លុប Key
        </button>
        <button type="button" className="ad-btn soft sm" disabled={busy} onClick={loadCfg}>
          Refresh
        </button>
      </div>
      {msg ? <p className="ad-muted" style={{ marginTop: 8, fontSize: 13 }}>{msg}</p> : null}
    </section>
  );
}


/** Kairozen Store API credentials — filled right here in Services (also visible under Settings -> Supplier API). */
function KairozenApiCard({ onSaved }) {
  const [f, setF] = useState({ kairozenBaseUrl: "", kairozenUid: "", kairozenApiKey: "", foxBackend: "kairozen", foxUid: "", foxApiKey: "", foxApiSecret: "" });
  const [st, setSt] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  function loadStatus() {
    api("/api/admin/suppliers/status").then((r) => setSt(r || null)).catch(() => {});
  }

  useEffect(() => {
    api("/api/admin/settings")
      .then((x) => setF({ kairozenBaseUrl: x.kairozenBaseUrl || "", kairozenUid: x.kairozenUid || "", kairozenApiKey: x.kairozenApiKey || "", foxBackend: x.foxBackend === "topupfox" ? "topupfox" : "kairozen", foxUid: x.foxUid || "", foxApiKey: x.foxApiKey || "", foxApiSecret: x.foxApiSecret || "" }))
      .catch(() => {});
    loadStatus();
  }, []);

  const isBot = f.foxBackend === "topupfox";

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      await api("/api/admin/settings", { method: "PUT", body: JSON.stringify(f) });
      loadStatus();
      let line = "✅ រក្សាទុករួច";
      try {
        const t = await api("/api/admin/suppliers/test", { method: "POST", body: JSON.stringify({ id: isBot ? "topupfox" : "kairozen" }) });
        line = t.ok ? `✅ ភ្ជាប់បាន${t.balance != null ? ` · សមតុល្យ ${t.balance}` : ""}` : `⚠️ រក្សាទុករួច តែ Test បរាជ័យ: ${t.error || "error"}`;
      } catch {
        line = "⚠️ រក្សាទុករួច តែ Test ហៅមិនបាន";
      }
      setMsg(line);
      if (typeof onSaved === "function") onSaved();
    } catch (e) {
      setMsg("❌ " + (e?.message || "រក្សាទុកមិនបាន"));
    } finally {
      setBusy(false);
    }
  }

  const ok = !!(isBot ? st?.topupfox?.configured : st?.kairozen?.configured);
  const kz = st?.kairozen || null;
  return (
    <section className="ad-card kz-card">
      <div className="kz-head">
        <span className="kz-ico" aria-hidden="true">🔗</span>
        <div className="kz-title">
          <h2>ភ្ជាប់ API ហ្គេម (Fox)</h2>
          <p>ជ្រើសប្រភពទិន្នន័យ បំពេញប្រអប់ រួចចុច «រក្សាទុក + Test»</p>
        </div>
        <span className={"kz-badge " + (ok ? "ok" : "warn")}>{ok ? "● ភ្ជាប់រួច" : "● មិនទាន់ដាក់"}</span>
      </div>

      <div className="kz-grid">
        <div className="kz-field kz-wide">
          <span>ប្រភពទិន្នន័យ</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="kz-btn" style={{ opacity: isBot ? 0.55 : 1 }} onClick={() => setF({ ...f, foxBackend: "kairozen" })}>Kairozen Store</button>
            <button type="button" className="kz-btn" style={{ opacity: isBot ? 1 : 0.55 }} onClick={() => setF({ ...f, foxBackend: "topupfox" })}>TopupFox</button>
          </div>
          <small>កំពុងប្រើ: <b>{isBot ? "TopupFox" : "Kairozen Store"}</b> — ប្តូរហើយចុច «រក្សាទុក + Test»</small>
        </div>
        {isBot ? (
          <>
            <label className="kz-field">
              <span>UID</span>
              <input value={f.foxUid} onChange={(e) => setF({ ...f, foxUid: e.target.value })} placeholder="Reseller UID" autoComplete="off" />
            </label>
            <label className="kz-field">
              <span>API Key</span>
              <input type="password" value={f.foxApiKey === "••••••••" ? "" : f.foxApiKey} onChange={(e) => setF({ ...f, foxApiKey: e.target.value })} placeholder={f.foxApiKey ? "•••••••• (ទុកទទេ = រក្សា key ចាស់)" : "ដាក់ API Key"} autoComplete="new-password" />
            </label>
            <label className="kz-field kz-wide">
              <span>API Secret</span>
              <input type="password" value={f.foxApiSecret === "••••••••" ? "" : f.foxApiSecret} onChange={(e) => setF({ ...f, foxApiSecret: e.target.value })} placeholder={f.foxApiSecret ? "•••••••• (ទុកទទេ = រក្សា secret ចាស់)" : "ដាក់ API Secret"} autoComplete="new-password" />
            </label>
          </>
        ) : (
          <>
            <label className="kz-field kz-wide">
          <span>URL Kairozen Store</span>
          <input value={f.kairozenBaseUrl} onChange={(e) => setF({ ...f, kairozenBaseUrl: e.target.value })} placeholder="https://kairozen-store-nocb.onrender.com" autoComplete="off" />
          <small>បច្ចុប្បន្ន: <code>{kz?.baseUrl || "…"}</code> (ប្រព័ន្ធបន្ថែម /v1 ឲ្យស្វ័យប្រវត្តិ)</small>
        </label>
        <label className="kz-field">
          <span>UID</span>
          <input value={f.kairozenUid} onChange={(e) => setF({ ...f, kairozenUid: e.target.value })} placeholder="12345" inputMode="numeric" autoComplete="off" />
        </label>
        <label className="kz-field">
          <span>API Key</span>
          <input
            type="password"
            value={f.kairozenApiKey === "••••••••" ? "" : f.kairozenApiKey}
            onChange={(e) => setF({ ...f, kairozenApiKey: e.target.value })}
            placeholder={f.kairozenApiKey ? "•••••••• (ទុកទទេ = រក្សា key ចាស់)" : "ដាក់ API Key"}
            autoComplete="new-password"
          />
        </label>
          </>
        )}
      </div>

      <div className="kz-foot">
        <button type="button" className="kz-btn" disabled={busy} onClick={save}>
          {busy ? "កំពុងដំណើរការ…" : "រក្សាទុក + Test"}
        </button>
        {msg ? <span className="kz-msg">{msg}</span> : null}
      </div>
      <p className="kz-note">ENV (KAIROZEN_* / FOX_TOPUP_*) នៅលើ host មានអាទិភាពជាងតម្លៃទីនេះ។ កុំផ្ញើ key ក្នុង chat។</p>
    </section>
  );
}

function FoxPanel({ cfg = FOX_CFG } = {}) {
  const [games, setGames] = useState(null);
  const [sel, setSel] = useState({ markupPercent: 0, games: {} });
  const [bal, setBal] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState("");
  const [raw, setRaw] = useState("");
  const [rev, setRev] = useState(0);
  const [savedRev, setSavedRev] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState(false);
  const revRef = useRef(0);
  const selRef = useRef(sel);
  selRef.current = sel;

  function load() {
    setErr("");
    setGames(null);
    Promise.all([
      api(cfg.games).then((d) => {
        const list = (d.games || []).map((g) => ({
          ...g,
          slug: g.slug || g.foxId || g.b2gId || g.anajakId || String(g.id || "").replace(/^(fox|b2g|anajak)_/, ""),
          packs: (g.packs || []).map((p) => ({
            ...p,
            cost: Number(p.cost ?? p.price) || 0,
            inStock: p.inStock !== false,
          })),
        }));
        setGames(list);
        setSel({
          markupPercent: d.selection?.markupPercent ?? 0,
          games: d.selection?.games || {},
        });
        revRef.current = 0;
        setRev(0);
        setSavedRev(0);
      }),
      api(cfg.balance).then(setBal).catch(() => setBal(null)),
    ]).catch((e) => setErr(e.message || e.data?.error || cfg.errHint));
  }
  useEffect(() => {
    load();
  }, []);

  const save = useCallback(async () => {
    const myRev = revRef.current;
    setSaving(true);
    setSaveErr(false);
    try {
      await api(cfg.select, { method: "PUT", body: JSON.stringify(selRef.current) });
      setSavedRev(myRev);
    } catch (e) {
      setSaveErr(true);
      const why = e?.status === 401 ? "session ផុតកំណត់ — ចូល admin ម្តងទៀត" : e?.status === 413 ? "ទិន្នន័យធំពេក (413)" : `${e?.message || "error"}${e?.status ? " (" + e.status + ")" : ""}`;
      toast("រក្សាទុកមិនបាន: " + why, "bad");
    } finally {
      setSaving(false);
    }
  }, []);

  useEffect(() => {
    if (rev === savedRev || saveErr) return;
    const t = setTimeout(save, 700);
    return () => clearTimeout(t);
  }, [rev, savedRev, save, saveErr]);

  const unsaved = rev !== savedRev;
  useEffect(() => {
    if (!unsaved) return;
    const h = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [unsaved]);

  function touch() {
    revRef.current += 1;
    setRev(revRef.current);
    setSaveErr(false);
  }

  const patch = useCallback((slug, p) => {
    setSel((s) => ({ ...s, games: { ...s.games, [slug]: { ...blank, ...(s.games[slug] || {}), ...p } } }));
    revRef.current += 1;
    setRev(revRef.current);
    setSaveErr(false);
  }, []);

  async function showRaw() {
    try {
      const d = await api(`${cfg.games}?raw=1`);
      setRaw(JSON.stringify(d.raw || d.games || d, null, 2).slice(0, 4000));
    } catch (e) {
      setRaw(String(e.message));
    }
  }

  const enabledCount = Object.values(sel.games || {}).filter((g) => g.enabled).length;

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (games || []).filter((g) => {
      const on = !!sel.games[g.slug]?.enabled;
      if (filter === "on" && !on) return false;
      if (filter === "off" && on) return false;
      return !s || String(g.name).toLowerCase().includes(s) || String(g.slug).toLowerCase().includes(s);
    });
  }, [games, q, filter, sel.games]);

  // bulk enable/disable — only the games currently shown (after search + filter)
  function setVisibleEnabled(on) {
    if (!list.length) return;
    if (list.length > 3 && !window.confirm(`${on ? "បើក" : "បិទ"}ហ្គេម ${list.length} ?`)) return;
    setSel((s) => {
      const next = { ...s.games };
      list.forEach((g) => {
        next[g.slug] = { ...blank, ...(next[g.slug] || {}), enabled: on };
      });
      return { ...s, games: next };
    });
    touch();
  }

  const stateLabel = saveErr ? (
    <button type="button" className="ad-save err" onClick={save}>
      <AIcon name="alert" size={14} /> រក្សាទុកមិនបាន — ចុចសាកម្តងទៀត
    </button>
  ) : saving ? (
    <span className="ad-save">
      <span className="ad-spin" /> កំពុងរក្សាទុក…
    </span>
  ) : unsaved ? (
    <span className="ad-save wait">មានការផ្លាស់ប្តូរ…</span>
  ) : (
    <span className="ad-save ok">
      <AIcon name="check" size={14} /> បានរក្សាទុករួច
    </span>
  );

  return (
    <>
      <PageHead km={cfg.label} en={cfg.sub}>
        {stateLabel}
      </PageHead>

      {cfg.keyForm ? <AnajakKeyForm onSaved={load} /> : null}

      {cfg.setup ? (
        <B2gSetup
          cfg={cfg}
          err={err}
          bal={bal}
          games={games}
          sel={sel}
          enabledCount={enabledCount}
          onMarkup={(n) => {
            setSel((x) => ({ ...x, markupPercent: n }));
            touch();
          }}
          onEnableAll={(n) => {
            setSel((x) => {
              const next = { ...x.games };
              (games || []).forEach((g) => {
                next[g.slug] = { ...blank, ...(next[g.slug] || {}), enabled: true };
              });
              return { ...x, markupPercent: n, games: next };
            });
            touch();
          }}
        />
      ) : null}

      {err && !(cfg.setup && /not set|not configured/i.test(err)) ? <p className="ad-error">{err}</p> : null}

      {cfg === FOX_CFG ? <KairozenApiCard onSaved={load} /> : null}

      <section className="ad-card ad-toolbar fox-bal-bar">
        <div className="ad-search grow">
          <AIcon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`ស្វែងរកឈ្មោះហ្គេម ${cfg.label}…`} />
        </div>
        <div className="ad-fox-wallet" title={bal?.source ? `source: ${bal.source}` : "Wallet balance from Fox"}>
          <small>Wallet</small>
          <strong>
            {bal?.balance != null && Number.isFinite(Number(bal.balance))
              ? `$${Number(bal.balance).toFixed(2)}`
              : "—"}
          </strong>
          {bal?.profile?.username ? (
            <em className="ad-fox-acc">{String(bal.profile.username)}</em>
          ) : null}
        </div>
        <label className="ad-inline big">
          បូកថែមទូទៅ %
          <input
            type="number"
            min="0"
            step="0.5"
            value={sel.markupPercent}
            onChange={(e) => {
              setSel((s) => ({ ...s, markupPercent: e.target.value }));
              touch();
            }}
          />
        </label>
      </section>

      <div className="ad-chips">
        {[
          ["all", "ទាំងអស់", games?.length || 0],
          ["on", "កំពុងលក់", enabledCount],
          ["off", "មិនលក់", Math.max(0, (games?.length || 0) - enabledCount)],
        ].map(([k, label, n]) => (
          <button key={k} type="button" className={`ad-chip${filter === k ? " active" : ""}`} onClick={() => setFilter(k)}>
            {label} <em>{n}</em>
          </button>
        ))}
        <span className="grow" />
        <button
          type="button"
          className="ad-btn soft sm"
          disabled={!list.length}
          title="បើកហ្គេមដែលបង្ហាញក្នុងបញ្ជីនេះ"
          onClick={() => setVisibleEnabled(true)}
        >
          បើកទាំងអស់
        </button>
        <button
          type="button"
          className="ad-btn soft sm"
          disabled={!list.length}
          title="បិទហ្គេមដែលបង្ហាញក្នុងបញ្ជីនេះ"
          onClick={() => setVisibleEnabled(false)}
        >
          បិទទាំងអស់
        </button>
        <button type="button" className="ad-btn soft sm" onClick={load}>
          <AIcon name="refresh" size={14} /> ទាញពី {cfg.label}
        </button>
        <button type="button" className="ad-btn soft sm" onClick={showRaw}>
          Raw API
        </button>
      </div>

      {raw ? (
        <pre className="ad-raw" onClick={() => setRaw("")}>
          {raw}
        </pre>
      ) : null}

      {bal && Number(bal.balance) === 0 ? (
        <p className="ad-fox-bal-tip">
          Wallet បង្ហាញ <b>$0.00</b>
          {bal.profile?.username ? <> · account: <code>{bal.profile.username}</code></> : null}
          {bal.source ? <> · source: <code>{bal.source}</code></> : null}
          ។ បើដាក់លុយហើយនៅ 0 — ពិនិត្យថា UID/API key ត្រូវនឹងគណនីដែលដាក់លុយ (API wallet ≠ website wallet បើមានគណនីផ្សេង)។
          ចុច «ទាញពី Kairozen» ដើម្បី refresh។
        </p>
      ) : null}

      {!games && !err ? (
        <div className="ad-loading">
          <span className="ad-spin" /> កំពុងទាញបញ្ជីហ្គេម {cfg.label}…
        </div>
      ) : null}
      {games && !err && games.length === 0 ? (
        <p className="ad-empty card">{cfg.label} មិនបានផ្តល់ហ្គេមទេ — ពិនិត្យ API key ក្នុង Render</p>
      ) : null}
      {games && games.length > 0 && list.length === 0 ? <p className="ad-empty card">រកមិនឃើញហ្គេមទេ</p> : null}

      <div className="ad-games">
        {list.map((g) => (
          <GameCard
            key={g.slug}
            g={g}
            s={{ ...blank, ...(sel.games[g.slug] || {}) }}
            defaultMarkup={sel.markupPercent}
            isOpen={open === g.slug}
            onToggleOpen={() => setOpen(open === g.slug ? "" : g.slug)}
            patch={patch}
          />
        ))}
      </div>
    </>
  );
}


export default function ServicesAdmin() {
  const [tab, setTab] = useState("fox"); // fox | local
  const [games, setGames] = useState(null);
  const [sel, setSel] = useState({ markupPercent: 0, games: {} });
  const [err, setErr] = useState("");
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [raw, setRaw] = useState(null);

  // autosave bookkeeping
  const [rev, setRev] = useState(0);
  const [savedRev, setSavedRev] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState(false);
  const selRef = useRef(sel);
  selRef.current = sel;
  const revRef = useRef(0);

  const load = useCallback(() => {
    setErr("");
    setGames(null);
    api("/api/admin/kt-games")
      .then((d) => {
        setGames(d.games || []);
        setSel({ markupPercent: d.selection?.markupPercent || 0, games: d.selection?.games || {} });
        revRef.current = 0;
        setRev(0);
        setSavedRev(0);
      })
      .catch((e) => {
        setErr(e.message === "KHMER_TOPUP_API_KEY not set" ? "មិនទាន់កំណត់ KHMER_TOPUP_API_KEY ទេ" : e.message || "មិនអាចទាញបញ្ជីហ្គេមបានទេ");
        setGames([]);
      });
  }, []);

  useEffect(load, [load]);

  const save = useCallback(async () => {
    const myRev = revRef.current;
    setSaving(true);
    setSaveErr(false);
    try {
      await api("/api/admin/kt-selection", { method: "PUT", body: JSON.stringify(selRef.current) });
      setSavedRev(myRev);
    } catch {
      setSaveErr(true);
      toast("រក្សាទុកមិនបានទេ សូមព្យាយាមម្តងទៀត", "bad");
    } finally {
      setSaving(false);
    }
  }, []);

  // debounce: save 0.7s after the last change
  useEffect(() => {
    if (rev === savedRev || saveErr) return;
    const t = setTimeout(save, 700);
    return () => clearTimeout(t);
  }, [rev, savedRev, save, saveErr]);

  // warn before leaving with unsaved changes
  const unsaved = rev !== savedRev;
  useEffect(() => {
    if (!unsaved) return;
    const h = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [unsaved]);

  function touch() {
    revRef.current += 1;
    setRev(revRef.current);
    setSaveErr(false);
  }

  const patch = useCallback((slug, p) => {
    setSel((s) => ({ ...s, games: { ...s.games, [slug]: { ...blank, ...(s.games[slug] || {}), ...p } } }));
    revRef.current += 1;
    setRev(revRef.current);
    setSaveErr(false);
  }, []);

  async function showRaw() {
    try {
      const d = await api("/api/admin/kt-games?raw=1");
      setRaw(JSON.stringify((d.raw || []).slice(0, 1), null, 2));
    } catch (e) {
      setRaw(String(e.message));
    }
  }

  const enabledCount = Object.values(sel.games).filter((g) => g.enabled).length;

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (games || []).filter((g) => {
      const on = !!sel.games[g.slug]?.enabled;
      if (filter === "on" && !on) return false;
      if (filter === "off" && on) return false;
      return !s || g.name.toLowerCase().includes(s) || g.slug.toLowerCase().includes(s);
    });
  }, [games, q, filter, sel.games]);

  const stateLabel = saveErr ? (
    <button type="button" className="ad-save err" onClick={save}>
      <AIcon name="alert" size={14} /> រក្សាទុកមិនបាន — ចុចសាកម្តងទៀត
    </button>
  ) : saving ? (
    <span className="ad-save"><span className="ad-spin" /> កំពុងរក្សាទុក…</span>
  ) : unsaved ? (
    <span className="ad-save wait">មានការផ្លាស់ប្តូរ…</span>
  ) : (
    <span className="ad-save ok"><AIcon name="check" size={14} /> បានរក្សាទុករួច</span>
  );

  return (
    <div className="ad-page-services">
      <PageHead km="សេវាកម្ម" en="Local stock · Kairozen Store" />

      <div className="ad-svc-tabs" role="tablist">
        <button type="button" role="tab" className={tab === "fox" ? "on" : ""} onClick={() => setTab("fox")}>
          Kairozen Store
        </button>
        <button type="button" role="tab" className={tab === "local" ? "on" : ""} onClick={() => setTab("local")}>
          ស្តុក / Live Chat
        </button>
      </div>

      {tab === "local" ? <LocalServicesPanel /> : null}

      
      {tab === "fox" ? <FoxPanel /> : null}
            
      {false ? ( /* Khmer TopUp panel disabled: Yuki uses Kairozen Store only */
      <>
      <PageHead km="Khmer TopUp" en="Games from Khmer TopUp API only — separate from Fox">
        {stateLabel}
      </PageHead>

      {err ? <p className="ad-error">{err}</p> : null}

      <section className="ad-card ad-toolbar">
        <div className="ad-search grow">
          <AIcon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ស្វែងរកឈ្មោះហ្គេម…" />
        </div>
        <label className="ad-inline big">
          បូកថែមទូទៅ %
          <input
            type="number"
            min="0"
            step="0.5"
            value={sel.markupPercent}
            onChange={(e) => {
              setSel((s) => ({ ...s, markupPercent: e.target.value }));
              touch();
            }}
          />
        </label>
      </section>

      <div className="ad-chips">
        {[
          ["all", `ទាំងអស់`, games?.length || 0],
          ["on", "កំពុងលក់", enabledCount],
          ["off", "មិនលក់", Math.max(0, (games?.length || 0) - enabledCount)],
        ].map(([k, label, n]) => (
          <button key={k} type="button" className={`ad-chip${filter === k ? " active" : ""}`} onClick={() => setFilter(k)}>
            {label} <em>{n}</em>
          </button>
        ))}
        <span className="grow" />
        <button type="button" className="ad-btn soft sm" onClick={load}>
          <AIcon name="refresh" size={14} /> ទាញពី Khmer TopUp
        </button>
        <button type="button" className="ad-btn soft sm" onClick={showRaw}>
          Raw API
        </button>
      </div>

      {raw ? <pre className="ad-raw">{raw}</pre> : null}

      {!games ? (
        <div className="ad-loading"><span className="ad-spin" /> កំពុងទាញបញ្ជីហ្គេម…</div>
      ) : null}
      {games && !err && games.length === 0 ? (
        <p className="ad-empty card">Khmer TopUp មិនបានផ្តល់ហ្គេមទេ (ឬទម្រង់ទិន្នន័យមិនស្គាល់ — សាកមើល «Raw API»)</p>
      ) : null}
      {games && games.length > 0 && list.length === 0 ? <p className="ad-empty card">រកមិនឃើញហ្គេមទេ</p> : null}

      <div className="ad-games">
        {list.map((g) => (
          <GameCard
            key={g.slug}
            g={g}
            s={{ ...blank, ...(sel.games[g.slug] || {}) }}
            defaultMarkup={sel.markupPercent}
            isOpen={open === g.slug}
            onToggleOpen={() => setOpen(open === g.slug ? "" : g.slug)}
            patch={patch}
          />
        ))}
      </div>
      </>
      ) : null}
    </div>
  );
}
