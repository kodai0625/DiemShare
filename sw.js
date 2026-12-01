/* Diem の読み込み係
   ・res.ok を必ず見ます。見ないと、エラー画面そのものを控えてしまいます

   2026-12-01（ko-dai さん「オフラインでも使えるようにできますか？」）電波が無くても必ず開けるように作り直した
   ・前は「開いたときに取れたものを、その場で控える」だけだった。新しい版を入れると古い控えを消すので、
     公開した直後に電波が無いと、まだ何も控えていない状態でアプリが開かなかった
   ・今は、新しい版を入れるときに、画面に要るもの全部（下の ASSETS）を先に控えてから入れ替える。
     1つでも取れなければ入れ替えない（前の版の控えのまま、電波が無くても開ける）
   ・css と js は名前に版の印（?v=）が付いていて中身が変わらないので、控えを先に使う（速い・電波が要らない）
   ・画面（index.html）だけは、新しい版に気づけるようにサーバーを先に見る。ただし4秒待っても返事が無ければ控えを出す
     （電波が弱い所・飛行機の Wi-Fi などで、白い画面のまま待たされないように） */
var VERSION = 'diemshare-31bc9f07';
// ★画面に要るもの全部。公開用を作る.py が組み立てるときに書き込む（index.html が読むもの・アイコン）。
//   作業フォルダのまま開いたときは空で、開いたときに取れたものを控えるだけになる
var ASSETS = ["./", "./index.html", "manifest.json", "icons/icon-180.png", "icons/logo.svg", "css/style.css?v=31bc9f07", "css/deco.css?v=31bc9f07", "css/rococo.css?v=31bc9f07", "css/wish.css?v=31bc9f07", "js/config.js?v=31bc9f07", "js/store.js?v=31bc9f07", "js/sync.js?v=31bc9f07", "js/holidays.js?v=31bc9f07", "js/calendar.js?v=31bc9f07", "js/expense.js?v=31bc9f07", "js/wish.js?v=31bc9f07", "js/app.js?v=31bc9f07"];
var WAIT_MS = 4000;
// ★同じ住所（kodai0625.github.io）には、他のアプリや、もう1つの Diem の控えも置かれている。
//   消すのは「自分の名前で始まる古い控え」だけ。全部消すと、他のアプリが電波なしで開けなくなる
var PREFIX = VERSION.slice(0, VERSION.indexOf('-') + 1);

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    // サーバーから取り直して控える（ブラウザの手元の古い写しを使わない）
    return c.addAll(ASSETS.map(function (u) { return new Request(u, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) {
      return (k !== VERSION && k.indexOf(PREFIX) === 0) ? caches.delete(k) : null;
    }));
  }).then(function () { return self.clients.claim(); }));
});

function keep(req, res) {
  if (res && res.ok) {
    var copy = res.clone();
    caches.open(VERSION).then(function (c) { c.put(req, copy); });
  }
  return res;
}

/** 画面の控え。住所の後ろの ?… は見ない。無ければ index.html、それも無ければ ./ */
function cachedPage(req) {
  return caches.match(req, { ignoreSearch: true }).then(function (hit) {
    return hit || caches.match('./index.html', { ignoreSearch: true });
  }).then(function (hit) {
    return hit || caches.match('./', { ignoreSearch: true });
  });
}

/** 画面：サーバーを先に見る。WAIT_MS 待っても返事が無い・つながらないときは控えを出す */
function page(req) {
  return new Promise(function (resolve) {
    var done = false;
    function give(res) { if (!done && res) { done = true; resolve(res); } }
    var net = fetch(req).then(function (res) { return keep(req, res); });
    var timer = setTimeout(function () { cachedPage(req).then(give); }, WAIT_MS);
    net.then(function (res) {
      clearTimeout(timer);
      if (res && res.ok) { give(res); return; }
      cachedPage(req).then(function (hit) { give(hit || res); });   // サーバーのエラー画面より、控えを出す
    }, function () {
      clearTimeout(timer);
      cachedPage(req).then(function (hit) { give(hit || Response.error()); });
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') { e.respondWith(page(req)); return; }

  // 版の印の付いたもの（css・js）は中身が変わらないので、控えを先に使う
  if (url.searchParams.has('v')) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) { return keep(req, res); });
    }));
    return;
  }

  // それ以外（manifest・アイコンなど）はサーバーを先に見て、つながらなければ控え
  e.respondWith(fetch(req).then(function (res) { return keep(req, res); }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || Response.error(); });
  }));
});
