
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { checkOne, normalizeCode } from "./checker.js";

// HTTP Server for Render Web Service
const rawPort = String(process.env.PORT ?? "").trim();
const parsedPort = Number.parseInt(rawPort, 10);

const PORT =
  Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536
    ? parsedPort
    : 10000;

const HOST = "0.0.0.0";

const server = http.createServer((req, res) => {
  const url = new URL(
    req.url || "/",
    `http://${req.headers.host || "localhost"}`
  );

  res.setHeader("Cache-Control", "no-store");

  if (
    req.method === "GET" &&
    (url.pathname === "/health" || url.pathname === "/healthz")
  ) {
    res.writeHead(200, {
      "content-type": "application/json; charset=utf-8"
    });

    return res.end(JSON.stringify({
      status: "ok",
      service: "testflight-telegram-bot",
      bot: Boolean(process.env.BOT_TOKEN)
    }));
  }

  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8"
    });

    return res.end(`
      <!doctype html>
      <html lang="vi">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <title>TestFlight Telegram Bot</title>
      </head>
      <body style="font:16px system-ui;max-width:680px;margin:12vh auto;padding:24px;color:#172033">
        <h1>TestFlight Telegram Bot</h1>
        <p>Bot đang chạy. Mở Telegram để sử dụng các lệnh.</p>
        <p><a href="/health">Kiểm tra trạng thái dịch vụ</a></p>
      </body>
      </html>
    `);
  }

  res.writeHead(404, {
    "content-type": "application/json; charset=utf-8"
  });

  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(PORT, HOST, () => {
  console.log(`HTTP server listening on ${HOST}:${PORT}`);
});

// Telegram Bot
const TOKEN = process.env.BOT_TOKEN;

if (!TOKEN) {
  console.error("Thiếu BOT_TOKEN.");
  process.exit(1);
}

const API = `https://api.telegram.org/bot${TOKEN}`;

const DB_PATH = process.env.DB_PATH || "./data/db.json";

const INTERVALS = [15, 30, 60, 120, 300];

const LABELS = {
  open: "🟢 Còn slot",
  full: "🔴 Đã đầy",
  closed: "🟡 Đã đóng",
  invalid: "⛔ Link không hợp lệ",
  error: "⚠️ Lỗi kiểm tra",
  unknown: "❔ Không xác định"
};

let db = { chats: {} };
let saving = Promise.resolve();

function loadDb() {
  try {
    if (fs.existsSync(DB_PATH)) {
      db = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
    }
  } catch (error) {
    console.error("Không đọc được dữ liệu:", error.message);
  }

  db.chats ||= {};
}

function saveDb() {
  saving = saving.then(async () => {
    fs.mkdirSync(path.dirname(path.resolve(DB_PATH)), {
      recursive: true
    });

    const tmp = DB_PATH + ".tmp";

    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DB_PATH);
  }).catch(error => {
    console.error("Lỗi lưu dữ liệu:", error.message);
  });

  return saving;
}

async function telegram(method, payload = {}) {
  const response = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(
      method === "getUpdates" ? 40000 : 20000
    )
  });

  const data = await response.json();

  if (!data.ok) {
    throw new Error(
      data.description || `Telegram API ${method} failed`
    );
  }

  return data.result;
}

async function send(chatId, text, extra = {}) {
  try {
    return await telegram("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...extra
    });
  } catch (error) {
    console.error(
      `Gửi tin nhắn tới ${chatId} thất bại:`,
      error.message
    );
  }
}

const esc = value =>
  String(value ?? "").replace(/[&<>"]/g, c =>
    ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;"
    })[c]
  );

const link = code =>
  `https://testflight.apple.com/join/${code}`;

function getChat(id) {
  db.chats[id] ||= {
    codes: [],
    interval: 30,
    running: true,
    states: {},
    lastCheckAt: 0
  };

  return db.chats[id];
}

function keyboard() {
  return {
    keyboard: [
      [
        { text: "📋 Danh sách" },
        { text: "🔎 Kiểm tra ngay" }
      ],
      [
        { text: "▶️ Tiếp tục" },
        { text: "⏸ Tạm dừng" }
      ],
      [
        { text: "❔ Hướng dẫn" }
      ]
    ],
    resize_keyboard: true
  };
}

function helpText() {
  return `<b>🤖 TestFlight Slot Checker</b>

Bot tự động theo dõi TestFlight và báo khi phát hiện còn slot.

<b>Lệnh sử dụng</b>
/add <code>CODE hoặc link</code> — Thêm link
/list — Danh sách đang theo dõi
/remove <code>CODE</code> — Xóa link
/check — Kiểm tra ngay
/interval <code>15|30|60|120|300</code> — Đổi chu kỳ
/pause — Tạm dừng
/resume — Tiếp tục
/help — Hướng dẫn

Ví dụ: <code>/add T5SHW9VQ</code>
Chu kỳ mặc định: 30 giây.
Tối đa 10 link mỗi tài khoản.`;
}

async function showList(chatId, chat) {
  if (!chat.codes.length) {
    return send(
      chatId,
      "Bạn chưa thêm link nào.\nDùng /add T5SHW9VQ để bắt đầu.",
      { reply_markup: keyboard() }
    );
  }

  const lines = chat.codes.map(code => {
    const r = chat.states[code];

    return `• <code>${code}</code> — ${
      r ? LABELS[r.status] || r.status : "⏳ Chưa kiểm tra"
    }\n  <a href="${link(code)}">Mở TestFlight</a>`;
  });

  return send(
    chatId,
    `<b>📋 Danh sách theo dõi (${chat.codes.length}/10)</b>

${lines.join("\n")}

⏱ Chu kỳ: ${chat.interval}s
${chat.running ? "▶️ Đang chạy" : "⏸ Đang tạm dừng"}`,
    { reply_markup: keyboard() }
  );
}

async function checkChat(chatId, chat, announce = false) {
  if (!chat.codes.length) {
    return send(
      chatId,
      "Chưa có link. Dùng /add CODE để thêm."
    );
  }

  const results = await Promise.all(
    chat.codes.map(checkOne)
  );

  const now = Date.now();
  chat.lastCheckAt = now;

  const lines = [];

  for (const result of results) {
    const previous = chat.states[result.code]?.status;

    chat.states[result.code] = {
      ...result,
      checkedAt: now
    };

    lines.push(
      `${LABELS[result.status] || "❔"} <b>${esc(result.name || result.code)}</b> (<code>${result.code}</code>)
<a href="${link(result.code)}">Mở TestFlight</a>`
    );

    if (
      result.status === "open" &&
      previous !== "open" &&
      !announce
    ) {
      await send(
        chatId,
        `🚨 <b>TESTFLIGHT CÒN SLOT!</b>

<b>${esc(result.name || result.code)}</b>
Mã: <code>${result.code}</code>
<a href="${link(result.code)}">👉 Tham gia TestFlight ngay</a>`
      );
    }
  }

  await saveDb();

  if (announce) {
    await send(
      chatId,
      `<b>🔎 Kết quả kiểm tra</b>

${lines.join("\n\n")}`,
      { reply_markup: keyboard() }
    );
  }
}

async function handleMessage(message) {
  if (!message?.chat || message.chat.type === "channel") {
    return;
  }

  const chatId = message.chat.id;
  const text = String(message.text || "").trim();

  if (!text) return;

  const [rawCommand, ...args] = text.split(/\s+/);
  const command = rawCommand.split("@")[0].toLowerCase();

  const chat = getChat(String(chatId));

  if (text === "📋 Danh sách" || command === "/list") {
    return showList(chatId, chat);
  }

  if (text === "🔎 Kiểm tra ngay" || command === "/check") {
    await send(chatId, "Đang kiểm tra các link...");
    return checkChat(chatId, chat, true);
  }

  if (text === "▶️ Tiếp tục" || command === "/resume") {
    chat.running = true;
    await saveDb();

    return send(
      chatId,
      "▶️ Đã tiếp tục theo dõi.",
      { reply_markup: keyboard() }
    );
  }

  if (text === "⏸ Tạm dừng" || command === "/pause") {
    chat.running = false;
    await saveDb();

    return send(
      chatId,
      "⏸ Đã tạm dừng theo dõi.",
      { reply_markup: keyboard() }
    );
  }

  if (
    text === "❔ Hướng dẫn" ||
    command === "/start" ||
    command === "/help"
  ) {
    return send(
      chatId,
      helpText(),
      { reply_markup: keyboard() }
    );
  }

  if (command === "/add") {
    const code = normalizeCode(args.join(" "));

    if (!code) {
      return send(
        chatId,
        "Mã/link không hợp lệ. Ví dụ: /add T5SHW9VQ"
      );
    }

    if (chat.codes.includes(code)) {
      return send(
        chatId,
        `Mã <code>${code}</code> đã có trong danh sách.`
      );
    }

    if (chat.codes.length >= 10) {
      return send(
        chatId,
        "Đã đạt giới hạn 10 link. Hãy /remove một link trước."
      );
    }

    chat.codes.push(code);
    await saveDb();

    await send(
      chatId,
      `✅ Đã thêm <code>${code}</code>. Bắt đầu kiểm tra ngay.`,
      { reply_markup: keyboard() }
    );

    return checkChat(chatId, chat, true);
  }

  if (command === "/remove") {
    const code = normalizeCode(args.join(" "));

    if (!code) {
      return send(chatId, "Cú pháp: /remove CODE");
    }

    if (!chat.codes.includes(code)) {
      return send(chatId, "Không tìm thấy mã này trong danh sách.");
    }

    chat.codes = chat.codes.filter(c => c !== code);
    delete chat.states[code];

    await saveDb();

    return send(chatId, `🗑 Đã xóa <code>${code}</code>.`);
  }

  if (command === "/interval") {
    const seconds = Number(args[0]);

    if (!INTERVALS.includes(seconds)) {
      return send(
        chatId,
        "Chọn chu kỳ: /interval 15, /interval 30, /interval 60, /interval 120 hoặc /interval 300"
      );
    }

    chat.interval = seconds;
    await saveDb();

    return send(
      chatId,
      `⏱ Đã đặt chu kỳ kiểm tra: <b>${seconds} giây</b>.`
    );
  }

  return send(
    chatId,
    "Không nhận diện được lệnh. Gõ /help để xem hướng dẫn.",
    { reply_markup: keyboard() }
  );
}

// Initialize
loadDb();

let offset = 0;
let polling = false;

async function poll() {
  if (polling) return;

  polling = true;

  while (true) {
    try {
      const updates = await telegram("getUpdates", {
        offset,
        timeout: 30,
        allowed_updates: ["message"]
      });

      for (const update of updates) {
        offset = update.update_id + 1;

        if (update.message) {
          await handleMessage(update.message);
        }
      }
    } catch (error) {
      console.error("Polling:", error.message);

      await new Promise(resolve =>
        setTimeout(resolve, 3000)
      );
    }
  }
}

// Automatic monitoring
let schedulerBusy = false;

setInterval(async () => {
  if (schedulerBusy) return;

  schedulerBusy = true;

  try {
    const now = Date.now();

    for (const [chatId, chat] of Object.entries(db.chats)) {
      if (!chat.running || !chat.codes?.length) continue;

      if (
        now - (chat.lastCheckAt || 0) <
        chat.interval * 1000
      ) {
        continue;
      }

      await checkChat(chatId, chat, false);
    }
  } finally {
    schedulerBusy = false;
  }
}, 5000);

console.log("TestFlight Telegram Bot is running.");

poll();
