/* v2 Help Center (/support): contact cards, 3-step guide, searchable FAQ (KM/EN) */
(function () {
  var E = window.V2.esc;
  var I = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg>',
    tg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.5 4.3L2.9 11.5c-1.3.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.1.8.7.8.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.2-15c.3-1.3-.5-1.9-1.4-1.6z"/></svg>',
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>'
  };
  var T = {
    km: {
      h1: "តើយើងអាចជួយអ្វីបាន?", lead: "ស្វែងរកចម្លើយ ឬទាក់ទងក្រុមជំនួយរបស់យើងភ្លាមៗ។", ph: "ស្វែងរកសំណួរ… (ឧ. ID, KHQR, Wallet)",
      c: [["chat", "Live Chat", "ជជែកជាមួយយើងក្នុងគេហទំព័រ"], ["tg", "Telegram", "ផ្ញើសារមក Telegram ជំនួយ"], ["box", "តាមដានបញ្ជាទិញ", "ពិនិត្យស្ថានភាពតាមលេខ Order ID"]],
      stepsT: "របៀបបញ្ជាទិញ ៣ ជំហាន",
      steps: [["ជ្រើសហ្គេម និងកញ្ចប់", "ជ្រើសហ្គេម ដាក់ User ID (និង Zone/Server) ចុច Check ID រួចជ្រើសកញ្ចប់។"], ["ទូទាត់", "បង់តាម ABA KHQR ឬសមតុល្យ Yuki Wallet។ អាចប្រើកូដបញ្ចុះតម្លៃបើមាន។"], ["ទទួលភ្លាមៗ", "ប្រព័ន្ធដឹកជញ្ជូនដោយស្វ័យប្រវត្តិ ហើយអ្នកអាចតាមដានតាម Order ID។"]],
      faqT: "សំណួរញឹកញាប់", none: "រកមិនឃើញចម្លើយទេ។ សូមសាកល្បងពាក្យផ្សេង ឬជជែកជាមួយយើង។",
      ctaT: "នៅតែត្រូវការជំនួយ?", ctaS: "ក្រុមរបស់យើងរួចរាល់ជួយអ្នក។ សូមត្រៀមលេខ Order ID ប្រសិនបើមាន។", ctaB: "ចាប់ផ្តើម Live Chat",
      g: [
        ["ការបញ្ជាទិញ", [
          ["រកលេខគណនី (User ID) នៅឯណា?", "បើកហ្គេម ចូលប្រវត្តិរូប រួចចម្លង User ID។ សម្រាប់ Mobile Legends ត្រូវមាន Zone ID ទៀត។ កុំផ្ញើលេខសម្ងាត់ហ្គេមមកយើងដាច់ខាត។"],
          ["ដាក់ ID ខុស តើអាចកែបានទេ?", "សូមចុច Check ID ដើម្បីមើលឈ្មោះគណនីមុនបង់ជានិច្ច។ ការបញ្ចូលទៅគណនីខុសដោយសារ ID មិនត្រឹមត្រូវ ច្រើនតែមិនអាចដកវិញបានទេ។ បើកើតឡើង សូមទាក់ទងជំនួយភ្លាមៗជាមួយ Order ID។"],
          ["តើមានកូដបញ្ចុះតម្លៃទេ?", "បើមាន អ្នកអាចដាក់កូដក្នុងប្រអប់ Coupon នៅទំព័រទូទាត់ ហើយចុច Apply។ កូដអាចមានលក្ខខណ្ឌទឹកប្រាក់អប្បបរមា។"]]],
        ["ការទូទាត់", [
          ["KHQR សុវត្ថិភាពទេ?", "ការទូទាត់ KHQR ដំណើរការតាមដៃគូទូទាត់ ហើយអ្នកស្កេនបង់ក្នុងកម្មវិធីធនាគាររបស់អ្នកផ្ទាល់។ យើងមិនសុំ ឬរក្សាទុកព័ត៌មានកាតរបស់អ្នកទេ។"],
          ["របៀបបង់តាម ABA KHQR?", "ជ្រើស ABA KHQR រួចចុចបង់ដើម្បីបង្ហាញ QR។ ស្កេនជាមួយ ABA Mobile ឬកម្មវិធីធនាគារដែលគាំទ្រ KHQR។ ទំព័រនឹងចាប់ផ្តើមដោយខ្លួនឯងពេលការបង់ជោគជ័យ។"],
          ["របៀបប្រើ Wallet?", "ចូលតាម Telegram បន្ទាប់មកបញ្ចូលលុយនៅទំព័រ Wallet (ចាប់ពី $1 ដល់ $500)។ នៅពេលទូទាត់ ជ្រើស Yuki Wallet ដើម្បីបង់ភ្លាមៗដោយមិនចាំបាច់ស្កេន QR។"]]],
        ["ការដឹកជញ្ជូន", [
          ["ចំណាយពេលប៉ុន្មាន?", "បន្ទាប់ពីទូទាត់ជោគជ័យ ប្រព័ន្ធបញ្ចូលដោយស្វ័យប្រវត្តិ។ ភាគច្រើនចូលក្នុង ១ វិនាទី ដល់ ៥ នាទី។ ពេលខ្លះអាចយឺតបើប្រព័ន្ធហ្គេមមានបញ្ហា។"],
          ["បានបង់ហើយតែមិនទាន់ទទួល?", "សូមរង់ចាំបន្តិច ហើយពិនិត្យនៅទំព័រ Track Order ដោយប្រើ Order ID។ បើហួសពេលយូរ សូមទាក់ទង Live Chat ជាមួយ Order ID និងរូបភាពបង្ហាញការបង់។"],
          ["តាមដានបញ្ជាទិញយ៉ាងដូចម្តេច?", "រាល់បញ្ជាទិញមាន Order ID។ បញ្ចូលវានៅទំព័រ Track Order ដើម្បីមើលស្ថានភាព។"]]],
        ["គណនី និង Reseller", [
          ["ហេតុអ្វីត្រូវ Login តាម Telegram?", "ការ Login តាម Telegram ត្រូវការសម្រាប់ Wallet និងប្រវត្តិ។ អ្នកអាចទិញដោយមិនចាំបាច់ Login ដោយបង់តាម KHQR។"],
          ["ចង់ក្លាយជា Reseller?", "ទំព័រ Reseller ពន្យល់ពីអត្ថប្រយោជន៍តម្លៃលក់ដុំ។ សូមចុចប៊ូតុង Apply on Telegram នៅទីនោះដើម្បីដាក់ពាក្យ។"]]]
      ]
    },
    en: {
      h1: "How can we help?", lead: "Find an answer, or reach our support team right away.", ph: "Search questions… (e.g. ID, KHQR, Wallet)",
      c: [["chat", "Live Chat", "Chat with us right on the site"], ["tg", "Telegram", "Message our support on Telegram"], ["box", "Track order", "Check status with your Order ID"]],
      stepsT: "Order in 3 steps",
      steps: [["Pick game and package", "Choose a game, enter your User ID (and Zone/Server), tap Check ID, then pick a package."], ["Pay", "Pay with ABA KHQR or your Yuki Wallet balance. Use a coupon code if you have one."], ["Get it instantly", "Delivery is automatic and you can follow it with your Order ID."]],
      faqT: "Frequently asked questions", none: "No answers found. Try another word or chat with us.",
      ctaT: "Still need help?", ctaS: "Our team is ready to help. Have your Order ID handy if you have one.", ctaB: "Start Live Chat",
      g: [
        ["Ordering", [
          ["Where do I find my User ID?", "Open the game, open your profile and copy the User ID. Mobile Legends also needs a Zone ID. Never send us your game password."],
          ["What if I entered the wrong ID?", "Always tap Check ID to see the account name before you pay. A top-up sent to the wrong account because of a wrong ID can usually not be reversed. If it happens, contact support right away with your Order ID."],
          ["Are there discount codes?", "If you have one, enter it in the Coupon box on the payment step and tap Apply. Codes may have a minimum amount."]]],
        ["Payment", [
          ["Is KHQR safe here?", "KHQR payments run through a payment partner and you pay inside your own banking app. We never ask for or store your card details."],
          ["How do I pay with ABA KHQR?", "Choose ABA KHQR and tap pay to show the QR. Scan it with ABA Mobile or any KHQR-supported banking app. The page continues by itself when payment succeeds."],
          ["How do I use the Wallet?", "Log in with Telegram, then top up on the Wallet page ($1 to $500). At checkout choose Yuki Wallet to pay instantly without scanning a QR."]]],
        ["Delivery", [
          ["How long does delivery take?", "Top-ups are delivered automatically once payment succeeds. Most arrive within 1 second to 5 minutes. Occasionally it may be slower if the game system has issues."],
          ["I paid but have not received it", "Please wait a moment and check the Track Order page with your Order ID. If it takes too long, contact Live Chat with your Order ID and a payment screenshot."],
          ["How do I track an order?", "Every order has an Order ID. Enter it on the Track Order page to see its status."]]],
        ["Account and reseller", [
          ["Why log in with Telegram?", "Telegram login is needed for the Wallet and history. You can still buy without logging in by paying with KHQR."],
          ["I want to become a reseller", "The Reseller page explains wholesale pricing. Tap Apply on Telegram there to apply."]]]
      ]
    }
  };
  var lang = "km";
  try { lang = localStorage.getItem("v2lang") === "en" ? "en" : "km"; } catch (e) {}
  var q = "";

  function tgHref() { var a = document.querySelector('footer a[href*="t.me/"]'); return (a && a.href) || "https://t.me/kairozen_support"; }
  function openChat() { var l = document.querySelector('[data-support-contact="livechat"]'); if (l) l.click(); else window.dispatchEvent(new Event("pp-open-livechat")); }
  function hl(s) {
    var t = E(s); if (!q) return t;
    var re = new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig");
    return t.replace(re, '<mark class="hp-m">$1</mark>');
  }

  function render() {
    var d = T[lang];
    document.documentElement.lang = lang;
    document.getElementById("hp-h1").textContent = d.h1;
    document.getElementById("hp-lead").textContent = d.lead;
    document.getElementById("hp-q").placeholder = d.ph;
    document.querySelectorAll("#hp-lang button").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-l") === lang); });
    document.getElementById("hp-contact").innerHTML = d.c.map(function (c, i) {
      var inner = '<i>' + I[c[0]] + '</i><b>' + E(c[1]) + '</b><span>' + E(c[2]) + '</span>';
      return i === 0 ? '<button type="button" class="hp-c" data-act="chat">' + inner + '</button>'
        : '<a class="hp-c" href="' + (i === 1 ? E(tgHref()) + '" target="_blank" rel="noopener' : '/html/v2/orders.html') + '">' + inner + '</a>';
    }).join("");
    document.getElementById("hp-steps-t").textContent = d.stepsT;
    document.getElementById("hp-steps").innerHTML = d.steps.map(function (s) { return "<li><b>" + E(s[0]) + "</b><span>" + E(s[1]) + "</span></li>"; }).join("");
    document.getElementById("hp-faq-t").textContent = d.faqT;
    var low = q.toLowerCase(), shown = 0;
    document.getElementById("hp-faq").innerHTML = d.g.map(function (g, gi) {
      var items = g[1].filter(function (x) { return !low || (x[0] + " " + x[1]).toLowerCase().indexOf(low) >= 0; });
      if (!items.length) return "";
      shown += items.length;
      return '<div class="hp-grp"><div class="hp-gt">' + E(g[0]) + "</div>" + items.map(function (x, i) {
        var open = low || (gi === 0 && i === 0 && !q);
        return '<div class="hp-item' + (open ? " open" : "") + '"><button type="button" aria-expanded="' + (open ? "true" : "false") + '"><span>' + hl(x[0]) + "</span>" + I.chev + '</button><div class="hp-a">' + hl(x[1]) + "</div></div>";
      }).join("") + "</div>";
    }).join("");
    var none = document.getElementById("hp-none"); none.hidden = shown > 0; none.textContent = d.none;
    document.getElementById("hp-cta").innerHTML = "<b>" + E(d.ctaT) + "</b><span>" + E(d.ctaS) + '</span><button type="button" data-act="chat">' + E(d.ctaB) + "</button>";
  }

  document.addEventListener("click", function (e) {
    var a = e.target.closest("[data-act=chat]"); if (a) { openChat(); return; }
    var b = e.target.closest(".hp-item button");
    if (b) { var it = b.parentNode, o = it.classList.toggle("open"); b.setAttribute("aria-expanded", o ? "true" : "false"); }
  });
  document.getElementById("hp-q").addEventListener("input", function () { q = this.value.trim(); render(); });
  document.querySelectorAll("#hp-lang button").forEach(function (b) { b.onclick = function () { lang = b.getAttribute("data-l"); try { localStorage.setItem("v2lang", lang); } catch (e) {} render(); }; });
  render();
})();
