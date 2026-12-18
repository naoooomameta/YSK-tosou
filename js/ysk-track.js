/* =====================================================================
   YSK塗装 共通計測スクリプト（全ページ共通・1ファイルで管理）
   ---------------------------------------------------------------------
   IDの設定はこの CFG だけを編集する。空文字のタグは読み込まれない。

   イベント設計（HYUMA標準）
     PageView          … 全ページ到達
     InitiateCheckout  … フォームへのCTAタップ（マイクロCV）
     form_view         … 見積もりセクション(#contact)が画面に入った時点（Google広告のメインCV）
     Contact           … 電話タップ / LINEタップ
     Lead              … /thanks.html 到達（本命CV・この1本のみ）

   成約データ連携（Google広告）
     - 広告着地時の gclid/gbraid/wbraid を90日保持し、フォーム送信時に
       hidden項目「広告クリックID」＋ご相談内容の末尾に付記して送る
     - Lead時に入力メール・電話を user_data として渡す（拡張コンバージョン／リード）
     → 成約した案件を、問い合わせ時の連絡先 or クリックIDでオフラインCVとして返せる
   ===================================================================== */
(function () {
  var CFG = {
    GA4_ID: '',                      // 例 'G-XXXXXXXXXX'
    AW_ID: 'AW-18205350045',         // Google広告（YSK塗装 373-537-5625）
    AW_LABEL_LEAD: '3oT3CIGf77sdEJ2x_uhD',  // Google広告CV：問い合わせフォーム送信（サンクス到達）
    AW_LABEL_TEL: 'zXIgCISf77sdEJ2x_uhD',   // Google広告CV：電話番号タップ
    AW_LABEL_LINE: 'UtYwCIef77sdEJ2x_uhD',  // Google広告CV：LINEボタンタップ
    AW_LABEL_FORM_VIEW: 'osglCLrhqs8dEJ2x_uhD', // Google広告CV：フォーム表示（見積もりセクション到達）＝マイクロCV
    META_PIXEL: '1685592229128625',  // Metaピクセル（YSK塗装）
    CLARITY_ID: ''                   // Microsoft Clarity（例 'abcdefghij'）。空なら読み込まない
  };
  window.YSK_TRACK = CFG;

  /* ---------- Google タグ（GA4 / Google広告） ---------- */
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  if (!window.gtag) window.gtag = gtag;
  var gid = CFG.GA4_ID || CFG.AW_ID;
  if (gid) {
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(gid);
    document.head.appendChild(s);
    gtag('js', new Date());
    if (CFG.GA4_ID) gtag('config', CFG.GA4_ID);
    // allow_enhanced_conversions: フォーム入力の連絡先（ハッシュ化）でCVを照合する拡張コンバージョン
    if (CFG.AW_ID) gtag('config', CFG.AW_ID, { allow_enhanced_conversions: true });
  }

  /* ---------- 広告クリックID（gclid / gbraid / wbraid）の保持 ----------
     広告から着地したときのIDを90日保持し、フォーム送信時に一緒に送る。
     後で「成約」をオフラインCVとしてGoogle広告に返すときの照合キーになる。 */
  var CLICK_STORE = 'ysk_click', CLICK_TTL = 90 * 24 * 60 * 60 * 1000;
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  (function saveClick() {
    var p; try { p = new URLSearchParams(location.search); } catch (e) { return; }
    var rec = {}, hit = false;
    ['gclid', 'gbraid', 'wbraid'].forEach(function (k) {
      var v = p.get(k); if (v) { rec[k] = v; hit = true; }
    });
    if (!hit) return;
    rec.ts = Date.now();
    rec.lp = location.pathname;
    lsSet(CLICK_STORE, JSON.stringify(rec));
  })();
  function getClick() {
    var raw = lsGet(CLICK_STORE); if (!raw) return null;
    try {
      var rec = JSON.parse(raw);
      if (!rec.ts || Date.now() - rec.ts > CLICK_TTL) return null;
      return rec;
    } catch (e) { return null; }
  }
  // 照合用の1行文字列（例 "gclid:xxxx / 2026-12-05 / lp:/lp/"）。広告経由でなければ空文字
  function clickIdText() {
    var c = getClick(); if (!c) return '';
    var id = c.gclid ? 'gclid:' + c.gclid : c.gbraid ? 'gbraid:' + c.gbraid : 'wbraid:' + c.wbraid;
    var d = new Date(c.ts);
    var ymd = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    return id + ' / ' + ymd + ' / lp:' + (c.lp || '');
  }
  CFG.getClick = getClick;
  CFG.clickIdText = clickIdText;

  /* ---------- フォーム送信時：クリックIDの添付＋拡張CV用の連絡先を一時保存 ----------
     document のキャプチャで、各ページのフォーム処理（FormData化）より先に動く。 */
  var UD_STORE = 'ysk_ud';
  function normPhone(v) {
    var d = String(v || '').replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[^\d+]/g, '');
    if (!d) return '';
    if (d.charAt(0) === '+') return d;
    if (d.indexOf('81') === 0 && d.length >= 11) return '+' + d;
    if (d.charAt(0) === '0') return '+81' + d.slice(1);
    return '';
  }
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || f.tagName !== 'FORM') return;
    // 1) クリックID：FormData送信のフォーム（公式サイト・見積ページ）は hidden 項目で添付
    var txt = clickIdText();
    if (txt) {
      var h = f.querySelector('input[name="広告クリックID"]');
      if (!h) { h = document.createElement('input'); h.type = 'hidden'; h.name = '広告クリックID'; f.appendChild(h); }
      h.value = txt;
      // 受信側（GAS）の列追加なしでも確実に残るよう、ご相談内容の末尾にも付記する
      // （LPのように独自にJSON化するフォームもこの値を読むため、ここで追記すれば全フォームに効く）
      var ta = f.querySelector('textarea');
      if (ta && String(ta.value).indexOf('【広告クリックID】') === -1) {
        ta.value = (ta.value ? ta.value + '\n\n' : '') + '【広告クリックID】' + txt;
      }
    }
    // 2) 拡張コンバージョン用：メール・電話をサンクス到達までセッションに一時保存
    var mailEl = f.querySelector('input[type="email"]');
    var telEl = f.querySelector('input[type="tel"]');
    var ud = {};
    var mail = mailEl ? String(mailEl.value || '').trim().toLowerCase() : '';
    if (mail && mail.indexOf('@') > 0) ud.email = mail;
    var tel = telEl ? normPhone(telEl.value) : '';
    if (tel) ud.phone_number = tel;
    try {
      if (ud.email || ud.phone_number) window.sessionStorage.setItem(UD_STORE, JSON.stringify(ud));
    } catch (err) {}
  }, true);
  function ga4(name, params) {
    if (CFG.GA4_ID) gtag('event', name, params || {});
  }
  function awConv(label) {
    if (!CFG.AW_ID || !label) return;
    gtag('event', 'conversion', { send_to: CFG.AW_ID + '/' + label });
  }

  /* ---------- Microsoft Clarity（ヒートマップ・録画） ---------- */
  if (CFG.CLARITY_ID) {
    (function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments) };
      t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
      y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
    })(window, document, 'clarity', 'script', CFG.CLARITY_ID);
  }

  /* ---------- Meta ピクセル ---------- */
  if (CFG.META_PIXEL) {
    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments)
      };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0';
      n.queue = []; t = b.createElement(e); t.async = !0;
      t.src = v; s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s)
    }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', CFG.META_PIXEL);
    window.fbq('trackSingle', CFG.META_PIXEL, 'PageView');
  }
  function meta(ev, params) {
    if (CFG.META_PIXEL && window.fbq) window.fbq('trackSingle', CFG.META_PIXEL, ev, params || {});
  }

  /* ---------- Lead：サンクスページ到達（この1本のみ） ---------- */
  if (/^\/thanks(\.html)?\/?$/.test(location.pathname)) {
    meta('Lead', { content_name: 'contact_form' });
    ga4('generate_lead', { method: 'contact_form' });
    // 拡張コンバージョン（リード）：送信時に保存した連絡先をCVと一緒に渡す（gtagが自動でハッシュ化）
    try {
      var udRaw = window.sessionStorage.getItem(UD_STORE);
      if (udRaw) {
        gtag('set', 'user_data', JSON.parse(udRaw));
        window.sessionStorage.removeItem(UD_STORE);
      }
    } catch (err) {}
    awConv(CFG.AW_LABEL_LEAD);
  }

  /* ---------- マイクロCV：フォーム表示（見積もりセクション #contact が画面に入った時点） ----------
     1ページ1回のみ。#contact の上端が画面に入った時点で発火する。
     見積もりページ（/aimitsumori/）のようにフォームが最初から見えているページでは表示直後に発火する。 */
  (function formView() {
    var fired = false;
    function fire() {
      if (fired) return; fired = true;
      ga4('form_view', { page_path: location.pathname });
      awConv(CFG.AW_LABEL_FORM_VIEW);
    }
    function start() {
      var sec = document.getElementById('contact');
      if (!sec) return;
      if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (ents) {
          ents.forEach(function (en) { if (en.isIntersecting) { fire(); io.disconnect(); } });
        }, { threshold: 0 });
        io.observe(sec);
      } else {
        var onScroll = function () {
          var r = sec.getBoundingClientRect();
          if (r.top < window.innerHeight && r.bottom > 0) { fire(); window.removeEventListener('scroll', onScroll); }
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
      }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  })();

  /* ---------- クリック計測：電話 / LINE / フォームCTA ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('a,button') : null;
    if (!el) return;
    var href = el.getAttribute('href') || '';
    if (/^tel:/i.test(href)) {
      meta('Contact', { content_name: 'tel' });
      ga4('tel_click', { link_url: href, page_path: location.pathname });
      awConv(CFG.AW_LABEL_TEL);
    } else if (/lin\.ee|line\.me/i.test(href)) {
      meta('Contact', { content_name: 'line' });
      ga4('line_click', { link_url: href, page_path: location.pathname });
      awConv(CFG.AW_LABEL_LINE);
    } else if (/#contact$/.test(href) || /\/aimitsumori\/?$/.test(href) || el.classList.contains('js-form-cta')) {
      meta('InitiateCheckout', { content_name: 'form_cta' });
      ga4('form_cta_click', { link_url: href, page_path: location.pathname });
    }
  }, true);
})();
