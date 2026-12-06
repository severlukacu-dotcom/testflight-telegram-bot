const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

function decode(s) {
  return s.replace(/&amp;/g, "&")
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#8217;|&rsquo;/g, "’");
}
function pick(re, html) {
  const m = html.match(re);
  return m ? decode(m[1].trim()) : null;
}

export function normalizeCode(input) {
  let value = String(input || "").trim();
  const match = value.match(/testflight\.apple\.com\/join\/([A-Za-z0-9]+)/i);
  if (match) value = match[1];
  return /^[A-Za-z0-9]{6,12}$/.test(value) ? value : null;
}

export function parseStatus(html) {
  const text = decode(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
  const title = pick(/<title>([^<]*)<\/title>/i, html);
  const ogTitle = pick(/property="og:title"\s+content="([^"]*)"/i, html) ||
    pick(/content="([^"]*)"\s+property="og:title"/i, html);
  const icon = pick(/property="og:image"\s+content="([^"]*)"/i, html) ||
    pick(/content="([^"]*)"\s+property="og:image"/i, html);
  const name = (ogTitle || title || "")
    .replace(/ - TestFlight - Apple$/i, "")
    .replace(/^Join the\s+/i, "").replace(/\s+beta$/i, "").trim() || null;

  let status, message;
  if (/This beta is full/i.test(text)) {
    status = "full"; message = "Đã đầy slot";
  } else if (/isn[’']?t accepting any new testers/i.test(text)) {
    status = "closed"; message = "Không nhận thêm tester";
  } else if (/Join the .+ beta/i.test(title || "") || /To join the .+ beta/i.test(text)) {
    status = "open"; message = "Còn slot";
  } else {
    status = "unknown"; message = "Không xác định được trạng thái";
  }
  return { name, icon, status, message };
}

export async function checkOne(code) {
  const url = `https://testflight.apple.com/join/${code}`;
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
      redirect: "follow",
      signal: AbortSignal.timeout(15000)
    });
    if (response.status === 404) {
      return { code, url, status: "invalid", message: "Link không tồn tại" };
    }
    const html = await response.text();
    return { code, url, http: response.status, ...parseStatus(html) };
  } catch (error) {
    return { code, url, status: "error", message: error.message || "Lỗi kết nối" };
  }
}
