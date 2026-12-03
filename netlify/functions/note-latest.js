// note（https://note.com/ysk_tosou）のRSSを取得し、最新記事を JSON で返す Netlify Function。
// トップページの「読みもの」セクションがこれを呼び、埋め込みカードを最新記事に差し替える。
// 呼び出し: GET /.netlify/functions/note-latest?limit=3
// 返却: { "items": [ { "key": "n29e02621b541", "title": "...", "link": "https://note.com/ysk_tosou/n/n29e02621b541", "date": "..." } ] }

const NOTE_USER = 'ysk_tosou';
const RSS_URL = `https://note.com/${NOTE_USER}/rss`;
const DEFAULT_LIMIT = 3;
const MAX_LIMIT = 10;
const CACHE_SECONDS = 3600; // 1時間はCDNキャッシュを返す（noteへのアクセスを抑える）

function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`));
  return m ? decode(m[1]) : '';
}

function parse(xml, limit) {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(xml)) && items.length < limit) {
    const body = m[1];
    const link = tag(body, 'link');
    const key = (link.match(/\/n\/(n[0-9a-f]+)/) || [])[1];
    if (!key) continue;
    items.push({ key, title: tag(body, 'title'), link, date: tag(body, 'pubDate') });
  }
  return items;
}

exports.handler = async (event) => {
  const q = (event && event.queryStringParameters) || {};
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(q.limit, 10) || DEFAULT_LIMIT));
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=86400`,
  };
  try {
    const res = await fetch(RSS_URL, { headers: { 'User-Agent': 'ysk-tosou.com note-latest' } });
    if (!res.ok) throw new Error(`note rss ${res.status}`);
    const items = parse(await res.text(), limit);
    if (!items.length) throw new Error('no items');
    return { statusCode: 200, headers, body: JSON.stringify({ items }) };
  } catch (err) {
    return {
      statusCode: 502,
      headers: { ...headers, 'Cache-Control': 'no-store' },
      body: JSON.stringify({ error: String(err && err.message || err) }),
    };
  }
};
