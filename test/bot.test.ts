import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { FAKE_KEY_ENV } from "./fakeKey.js";
import { MANUAL_NOTE, listQueuedRuns, manualSend } from "../src/bot/manualSend.js";
import { BotError, MuseBot } from "../src/bot/museBot.js";
import { openDatabase } from "../src/db/index.js";

// Trang Muse giả lập theo tên thật đã ghi nhận (museSelectors.ts). Chrome chạy ẩn chỉ trong test.
type Mode = "ready" | "login" | "challenge" | "broken" | "quota" | "nosend" | "nonew" | "approval" | "video" | "dropone" | "wipe1" | "wipeall" | "wipepart" | "rerender" | "slowsend" | "sentlost" | "error502";
let mode: Mode = "ready";
let received: string[] = [];

const CHAT_PAGE = (m: Mode) => `<!doctype html><html><head><title>Chat — Như</title></head><body>
<a href="/">Chat</a>
<button aria-label="Chats Open chat and side chats" onclick="document.getElementById('side').hidden=false">≡</button>
<nav id="side" aria-label="Side chats" hidden>
  <h3>Start a side chat</h3>
  ${m === "nonew" ? "" : `<button onclick="history.pushState({}, '', '/thread/new'); document.getElementById('log').innerHTML=''; ${m === "rerender" ? "setTimeout(rerender, 500)" : ""}">New side chat</button>`}
</nav>
<div id="log" role="log" aria-label="Chat messages"><p>Tin cũ: try again later</p></div>
<video id="avatar" style="width:48px;height:48px"></video>
<div id="att"></div>
<button aria-label="Attach file">+</button><input type="file" multiple onchange="attach(this)">
<textarea aria-label="Message" oninput="onInput(this)"></textarea>
<button id="send" hidden onclick="send()">Send</button>
<script>
let names = [];
let inputs = 0;
let wipes = ${m === "wipe1" ? 1 : m === "wipeall" ? 99 : 0};
let dropAttachment = ${m === "wipepart"};
function wipe() {
  document.querySelector('textarea').value = '';
  document.getElementById('att').innerHTML = '';
  document.getElementById('send').hidden = true;
}
function rerender() {
  const t = document.querySelector('textarea');
  t.replaceWith(t.cloneNode(false));
}
function onInput(t) {
  inputs++;
  const s = document.getElementById('send');
  ${m === "slowsend" ? "setTimeout(() => { s.hidden = !t.value; }, 1500);" : "s.hidden = !t.value;"}
  if (t.value && wipes > 0) { wipes--; setTimeout(wipe, 100); }
  if (t.value && dropAttachment) { dropAttachment = false; setTimeout(() => { document.querySelector('#att button').remove(); document.querySelector('textarea').value = ''; }, 100); }
}
function attach(inp) {
  names = [...inp.files].map((f) => f.name);
  const n = ${m === "dropone" ? "Math.min(1, names.length)" : "names.length"};
  for (let i = 0; i < n; i++) { const b = document.createElement('button'); b.textContent = 'Remove attachment'; document.getElementById('att').append(b); }
}
function send() {
  const t = document.querySelector('textarea');
  ${m === "nosend" ? "return;" : ""}
  fetch('/received', { method: 'POST', body: ${m === "rerender" ? "'INPUTS ' + inputs + '\\n' + " : ""}(names.length ? 'FILES ' + names.join(',') + '\\n' : '') + t.value });
  document.getElementById('att').innerHTML = '';
  ${m === "video" ? "setTimeout(() => { const v = document.createElement('video'); v.style.width = '280px'; v.style.height = '400px'; v.src = URL.createObjectURL(new Blob([new Uint8Array([0,0,0,24,102,116,121,112,105,115,111,109,0,0,2,0])], { type: 'video/mp4' })); document.getElementById('log').append(v); }, 1500);" : ""}
  ${m === "sentlost" ? "" : "for (const n of names) { const i = document.createElement('img'); i.alt = n; document.getElementById('log').append(i); }"}
  ${m === "error502" ? "setTimeout(() => { const e = document.createElement('p'); e.textContent = 'Bước tạo video bị lỗi ở phía hệ thống tạo video (502, sau 3 lần thử nội bộ).'; document.getElementById('log').append(e); }, 300);" : ""}
  const p = document.createElement('p'); p.textContent = t.value; document.getElementById('log').append(p);
  t.value = ''; document.getElementById('send').hidden = true;
  ${
    m === "approval"
      ? `const a = document.createElement('div');
  a.innerHTML = '<span>Needs approval</span><p>Allow Như to create or upload files that may be shared in Google Drive?</p><button>Create</button><button>Always allow</button><button>Don&#39;t create</button>';
  a.querySelectorAll('button').forEach((b) => (b.onclick = () => fetch('/received', { method: 'POST', body: 'CLICKED ' + b.textContent })));
  document.body.append(a);`
      : ""
  }
  ${m === "quota" ? `const q = document.createElement('div'); q.textContent = "You've reached your weekly limit."; document.body.append(q);` : `setTimeout(() => history.pushState({}, '', '/thread/abc123XYZ'), 1200);`}
}
</script></body></html>`;

function pageFor(m: Mode): string {
  if (m === "login")
    return `<!doctype html><title>Muse</title><h1>Log in or create an account</h1><label>Mobile number or email<input type="text" aria-label="Mobile number or email"></label>`;
  if (m === "challenge") return `<!doctype html><title>Muse</title><h2>Security check</h2><p>Please complete the captcha.</p>`;
  if (m === "broken") return `<!doctype html><title>Muse</title><p>Đang bảo trì</p>`;
  return CHAT_PAGE(m);
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/received") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push(body);
      res.end("ok");
    });
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(pageFor(mode));
});

const CHROME = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"];
const hasChrome = CHROME.some((p) => fs.existsSync(p));

let base = "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "masys-bot-"));
let bot: MuseBot | undefined;

function newBot(extra: Partial<ConstructorParameters<typeof MuseBot>[0]> = {}) {
  bot = new MuseBot({
    profileDir: path.join(tmp, `profile-${Date.now()}-${Math.random().toString(36).slice(2)}`),
    screenshotDir: path.join(tmp, "screenshots"),
    museUrl: () => `${base}/`,
    headless: true,
    loadTimeoutMs: 1500,
    confirmTimeoutMs: 2500,
    pauseBeforeSendMs: [10, 20],
    settleQuietMs: 300,
    ...extra,
  });
  return bot;
}

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await bot?.close();
  bot = undefined;
  mode = "ready";
  received = [];
});
afterAll(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const REQUEST = "Hãy tạo một video dọc 9:16 từ ảnh https://drive.google.com/file/d/abc/view\n3. Chỉ sửa đúng ô C2.";

describe.skipIf(!hasChrome)("MuseBot với trang Muse giả lập", () => {
  it("chưa mở trình duyệt → closed; không tự mở", async () => {
    const b = newBot();
    expect(await b.check()).toEqual({ state: "closed" });
    expect(b.isOpen).toBe(false);
    await expect(b.send(REQUEST)).rejects.toMatchObject({ code: "closed", sent: false });
  });

  it("nhận diện trang đăng nhập, kiểm tra bảo mật, sẵn sàng; giao diện lạ → ui_changed + ảnh chụp", async () => {
    const b = newBot();
    mode = "login";
    await b.open();
    expect((await b.check({ reload: true })).state).toBe("login");
    mode = "challenge";
    expect((await b.check({ reload: true })).state).toBe("challenge");
    mode = "ready";
    const ready = await b.check({ reload: true });
    expect(ready).toMatchObject({ state: "ready", url: `${base}/` });
    mode = "broken";
    const broken = await b.check({ reload: true });
    expect(broken.state).toBe("ui_changed");
    expect(broken.screenshot && fs.existsSync(broken.screenshot)).toBe(true);
  }, 30_000);

  it("gửi: mở side chat mới, dán đúng yêu cầu, bấm Send một lần, chờ URL thật của cuộc trò chuyện (không lưu /thread/new)", async () => {
    const b = newBot();
    await b.open();
    const { chatUrl } = await b.send(REQUEST);
    expect(chatUrl).toBe(`${base}/thread/abc123XYZ`);
    expect(received).toEqual([REQUEST]);
  }, 30_000);

  it("chưa đăng nhập thì không gửi, sent=false", async () => {
    const b = newBot();
    mode = "login";
    await b.open();
    await expect(b.send(REQUEST)).rejects.toMatchObject({ code: "login", sent: false });
    expect(received).toEqual([]);
  }, 30_000);

  it("không có nút New side chat → ui_changed, chưa gửi, có ảnh chụp", async () => {
    const b = newBot();
    mode = "nonew";
    await b.open();
    const err = (await b.send(REQUEST).catch((e) => e)) as BotError;
    expect(err).toMatchObject({ code: "ui_changed", sent: false });
    expect(err.screenshot && fs.existsSync(err.screenshot)).toBe(true);
    expect(received).toEqual([]);
  }, 30_000);

  it("Muse báo hết lượt sau khi gửi → quota, sent=true (thông báo cũ trên trang không tính)", async () => {
    const b = newBot();
    mode = "quota";
    await b.open();
    await expect(b.send(REQUEST)).rejects.toMatchObject({ code: "quota", sent: true });
    expect(received).toEqual([REQUEST]);
  }, 30_000);

  it("watch: thấy Muse chờ duyệt (câu chữ thật 27/10/2026) nhưng không bấm nút nào", async () => {
    const b = newBot();
    mode = "approval";
    await b.open();
    expect((await b.watch()).approval).toBe(false);
    await b.send(REQUEST);
    const w = await b.watch();
    expect(w).toMatchObject({ closed: false, login: false, approval: true });
    expect(w.notice).toBeUndefined();
    await new Promise((r) => setTimeout(r, 300));
    expect(received).toEqual([REQUEST]);
  }, 30_000);

  it("đính kèm ảnh đúng thứ tự rồi mới gửi; thấy video trong khung chat, bỏ qua ảnh đại diện nhỏ (Bảng mới)", async () => {
    const imgs = ["mau-truoc", "ao-truoc", "mau-sau", "ao-sau"].map((n) => {
      const f = path.join(tmp, `${n}.png`);
      fs.writeFileSync(f, "x");
      return f;
    });
    const b = newBot();
    mode = "video";
    await b.open();
    expect((await b.watch()).videos).toBe(0);
    const { chatUrl } = await b.send(REQUEST, imgs);
    expect(chatUrl).toBe(`${base}/thread/abc123XYZ`);
    expect(received).toEqual([`FILES mau-truoc.png,ao-truoc.png,mau-sau.png,ao-sau.png\n${REQUEST}`]);
    await expect.poll(async () => (await b.watch()).videos, { timeout: 5000 }).toBe(1);
  }, 30_000);

  it("đóng cửa sổ bot giữa lúc đính kèm ảnh → dừng ngay, chưa gửi; mở lại được (CON-90)", async () => {
    const f = path.join(tmp, "a.png");
    fs.writeFileSync(f, "x");
    const b = newBot({ attachTimeoutMs: 20_000 });
    mode = "dropone";
    await b.open();
    const sending = b.send(REQUEST, [f, f]).catch((e: unknown) => e);
    await new Promise((r) => setTimeout(r, 1500));
    const at = Date.now();
    await b.close();
    expect(await sending).toMatchObject({ sent: false });
    expect(Date.now() - at).toBeLessThan(5000);
    expect(received).toEqual([]);
    expect(b.isOpen).toBe(false);
    expect(b.isBusy).toBe(false);
    await b.open();
    expect(b.isOpen).toBe(true);
  }, 30_000);

  it("Muse không hiện đủ ảnh đính kèm → ui_changed, chưa gửi", async () => {
    const f = path.join(tmp, "a.png");
    fs.writeFileSync(f, "x");
    const b = newBot({ attachTimeoutMs: 800 });
    mode = "dropone";
    await b.open();
    await expect(b.send(REQUEST, [f, f])).rejects.toMatchObject({ code: "ui_changed", sent: false, message: "Muse chỉ hiện 1/2 ảnh đính kèm; chưa gửi" });
    expect(received).toEqual([]);
  }, 30_000);

  describe("Muse xoá nội dung ô chat trước khi gửi (CON-98)", () => {
    const pause: [number, number] = [400, 400];
    const image = () => {
      const f = path.join(tmp, "b.png");
      fs.writeFileSync(f, "x");
      return f;
    };

    it("lớp 1: Muse vẽ lại ô chat lúc mới mở: chờ ổn định rồi mới điền, chỉ điền một lần", async () => {
      const b = newBot({ settleQuietMs: 1200 });
      mode = "rerender";
      await b.open();
      await b.send("Hãy tạo một video dọc từ ảnh đính kèm, không hỏi lại");
      expect(received).toEqual(["INPUTS 1\nHãy tạo một video dọc từ ảnh đính kèm, không hỏi lại"]);
    }, 30_000);

    it("lớp 2: mất cả chữ lẫn ảnh thì điền lại, đính kèm lại, gửi đúng một lần", async () => {
      const f = image();
      const b = newBot({ pauseBeforeSendMs: pause });
      mode = "wipe1";
      await b.open();
      const { chatUrl } = await b.send(REQUEST, [f, f]);
      expect(chatUrl).toBe(`${base}/thread/abc123XYZ`);
      expect(received).toEqual([`FILES b.png,b.png\n${REQUEST}`]);
    }, 30_000);

    it("lớp 2: lượt không kèm ảnh cũng điền lại được", async () => {
      const b = newBot({ pauseBeforeSendMs: pause });
      mode = "wipe1";
      await b.open();
      await b.send(REQUEST);
      expect(received).toEqual([REQUEST]);
    }, 30_000);

    it("điền lại 2 lần vẫn mất: ui_changed, chưa gửi, không chờ hết một phút", async () => {
      const b = newBot({ pauseBeforeSendMs: pause });
      mode = "wipeall";
      await b.open();
      const at = Date.now();
      await expect(b.send(REQUEST, [image()])).rejects.toMatchObject({ code: "ui_changed", sent: false, message: "Muse xoá nội dung ô chat, đã điền lại 2 lần; chưa gửi" });
      expect(Date.now() - at).toBeLessThan(20_000);
      expect(received).toEqual([]);
    }, 30_000);

    it("chỉ còn một phần ảnh: không đính kèm thêm kẻo trùng, để thay tab", async () => {
      const f = image();
      const b = newBot({ pauseBeforeSendMs: pause });
      mode = "wipepart";
      await b.open();
      await expect(b.send(REQUEST, [f, f])).rejects.toMatchObject({ code: "ui_changed", sent: false, message: "Muse chỉ còn 1/2 ảnh đính kèm; chưa gửi" });
      expect(received).toEqual([]);
    }, 30_000);

    it("lượt không kèm ảnh: nút Gửi hiện chậm thì vẫn chờ, không báo lỗi ngay", async () => {
      const b = newBot();
      mode = "slowsend";
      await b.open();
      await b.send(REQUEST);
      expect(received).toEqual([REQUEST]);
    }, 30_000);
  });

  describe("tin đến Muse thiếu ảnh hoặc Muse báo 502 (CON-99)", () => {
    const image = () => {
      const f = path.join(tmp, "c.png");
      fs.writeFileSync(f, "x");
      return f;
    };

    it("đính kèm đủ nhưng tin đến Muse không có ảnh: missing_images, sent=true, chỉ gửi một lần", async () => {
      const b = newBot({ sentImagesTimeoutMs: 800 });
      mode = "sentlost";
      await b.open();
      await expect(b.send(REQUEST, [image()])).rejects.toMatchObject({ code: "missing_images", sent: true, message: "Tin đến Muse thiếu ảnh (0/1 ảnh)" });
      expect(received).toHaveLength(1);
    }, 30_000);

    it("lượt không kèm ảnh thì không đếm ảnh", async () => {
      const b = newBot({ sentImagesTimeoutMs: 800 });
      mode = "sentlost";
      await b.open();
      await expect(b.send(REQUEST)).resolves.toMatchObject({ chatUrl: `${base}/thread/abc123XYZ` });
    }, 30_000);

    it("Muse báo 502 trong lúc chờ video: watch nhận ra lỗi ngay", async () => {
      const b = newBot();
      mode = "error502";
      await b.open();
      await b.send(REQUEST);
      await expect.poll(async () => (await b.watch()).notice, { timeout: 5000 }).toBe("error");
    }, 30_000);

    it("chữ 502 trong prompt của người dùng không bị báo nhầm", async () => {
      const b = newBot();
      mode = "ready";
      await b.open();
      await b.send("Áo in số lỗi 502 ở ngực, tạo video đi");
      expect((await b.watch()).notice).toBeUndefined();
    }, 30_000);
  });

  it("tải video blob: mới nhất trong cuộc trò chuyện về máy (CON-72), bỏ qua ảnh đại diện; chưa có video thì báo lỗi", async () => {
    const b = newBot();
    mode = "video";
    await b.open();
    await expect(b.downloadVideo()).rejects.toMatchObject({ message: "Chưa tải được video: không thấy video trong cuộc trò chuyện" });
    await b.send(REQUEST);
    await expect.poll(async () => (await b.watch()).videos, { timeout: 5000 }).toBe(1);
    const { data, count } = await b.downloadVideo();
    expect(count).toBe(1);
    expect(Buffer.from(data.subarray(4, 8)).toString("ascii")).toBe("ftyp");
    expect(data.length).toBe(16);
  }, 30_000);

  it("chạy song song (D28): mỗi lượt gửi trong tab riêng, xem và tải video theo tab, đóng tab không đụng tab khác", async () => {
    const b = newBot();
    mode = "video";
    await b.open();
    await b.send(REQUEST + " A", [], "run-1");
    await b.send(REQUEST + " B", [], "run-2");
    expect(received).toEqual([REQUEST + " A", REQUEST + " B"]);
    await expect.poll(async () => (await b.watch("run-1")).videos, { timeout: 5000 }).toBe(1);
    await expect.poll(async () => (await b.watch("run-2")).videos, { timeout: 5000 }).toBe(1);
    expect((await b.downloadVideo("run-1")).data.length).toBe(16);
    // Trang làm việc chung không có video: tab của lượt là trang riêng.
    expect((await b.watch()).videos).toBe(0);
    await b.closeTab("run-1");
    expect(await b.watch("run-1")).toMatchObject({ closed: true });
    expect((await b.watch("run-2")).videos).toBe(1);
    // Mở lại cuộc trò chuyện vào tab riêng (tool mở lại giữa chừng): không gửi gì.
    await b.openChat(`${base}/thread/abc123XYZ`, "run-3");
    expect((await b.watch("run-3")).url).toBe(`${base}/thread/abc123XYZ`);
    expect(received).toHaveLength(2);
  }, 30_000);

  it("openChat mở lại đúng cuộc trò chuyện để theo dõi, không gửi gì", async () => {
    const b = newBot();
    await b.open();
    await b.openChat(`${base}/thread/abc123XYZ`);
    expect((await b.check()).url).toBe(`${base}/thread/abc123XYZ`);
    expect(received).toEqual([]);
  }, 30_000);

  it("bấm Send mà không thấy Muse nhận → send_unconfirmed, sent=true (không gửi lại)", async () => {
    const b = newBot();
    mode = "nosend";
    await b.open();
    await expect(b.send(REQUEST)).rejects.toMatchObject({ code: "send_unconfirmed", sent: true });
    expect(received).toEqual([]);
  }, 30_000);
});

function dbWithRun() {
  const db = openDatabase(":memory:");

  db.prepare("UPDATE settings SET dailyVideoLimit = 5").run(); // các ca giới hạn ngày viết theo mức 5 cũ (D13)
  db.prepare("INSERT INTO batches (id, spreadsheetId, tab, driveFolderId, status) VALUES (1, 'S', 'Trang tính1', 'F', 'queued')").run();
  db.prepare("INSERT INTO runs (id, batchId, rowNumber, inputSnapshot, promptSent, requestText, state) VALUES (7, 1, 2, '{}', 'p', ?, 'queued')").run(REQUEST);
  return db;
}
const runRow = (db: ReturnType<typeof dbWithRun>) =>
  db.prepare("SELECT state, sentAt, museChatUrl, error FROM runs WHERE id = 7").get() as Record<string, string | null>;

describe("gửi thử bằng tay (manualSend)", () => {
  const fakeBot = (impl: () => Promise<{ chatUrl: string }>) => ({ send: impl }) as unknown as MuseBot;

  it("thành công → Cần xem, lưu URL cuộc trò chuyện, tính vào giới hạn ngày", async () => {
    const db = dbWithRun();
    expect(listQueuedRuns(db).map((r) => r.id)).toEqual([7]);
    const r = await manualSend(db, fakeBot(async () => ({ chatUrl: "https://muse.ai/thread/xyz123" })), 7);
    expect(r).toEqual({ ok: true, chatUrl: "https://muse.ai/thread/xyz123" });
    expect(runRow(db)).toMatchObject({ state: "needs_review", museChatUrl: "https://muse.ai/thread/xyz123", error: MANUAL_NOTE });
    expect(runRow(db).sentAt).toBeTruthy();
    expect(listQueuedRuns(db)).toEqual([]);
    const states = db.prepare("SELECT fromState, toState FROM run_events WHERE runId = 7 ORDER BY id").all();
    expect(states).toEqual([
      { fromState: "queued", toState: "sending" },
      { fromState: "sending", toState: "needs_review" },
    ]);
  });

  it("lỗi trước khi bấm Gửi → về Chờ chạy, không tính lượt", async () => {
    const db = dbWithRun();
    const r = await manualSend(db, fakeBot(async () => Promise.reject(new BotError("login", "Cần đăng nhập Muse", false))), 7);
    expect(r).toMatchObject({ ok: false, sent: false });
    expect(runRow(db)).toMatchObject({ state: "queued", sentAt: null });
  });

  it("lỗi sau khi bấm Gửi → Cần xem, giữ sentAt, không gửi lại (D9)", async () => {
    let calls = 0;
    const db = dbWithRun();
    const r = await manualSend(
      db,
      fakeBot(async () => {
        calls++;
        throw new BotError("send_unconfirmed", "Đã bấm Gửi nhưng không chắc Muse đã nhận yêu cầu", true, "C:/x.png");
      }),
      7,
    );
    expect(r).toMatchObject({ ok: false, sent: true });
    expect(calls).toBe(1);
    expect(runRow(db)).toMatchObject({ state: "needs_review" });
    expect(runRow(db).sentAt).toBeTruthy();
    expect(db.prepare("SELECT screenshotPath FROM run_events WHERE runId = 7 ORDER BY id DESC LIMIT 1").get()).toEqual({ screenshotPath: "C:/x.png" });
    // Gửi lại lượt đã gửi: bị từ chối.
    expect(await manualSend(db, fakeBot(async () => ({ chatUrl: "x" })), 7)).toMatchObject({ ok: false, sent: false });
  });

  it("hết giới hạn ngày thì không gửi", async () => {
    const db = dbWithRun();
    db.prepare("UPDATE settings SET dailyVideoLimit = 0 WHERE id = 1").run();
    let called = false;
    const r = await manualSend(db, fakeBot(async () => ((called = true), { chatUrl: "x" })), 7);
    expect(r).toMatchObject({ ok: false, sent: false });
    expect(called).toBe(false);
    expect(runRow(db).state).toBe("queued");
  });
});

describe("bảo mật bot", () => {
  it("code bot không đọc cookie hay xuất phiên đăng nhập ra ngoài hồ sơ (chỉ cho phép addCookies một chiều để nạp Cookie CON-253)", () => {
    const dir = path.resolve("src/bot");
    for (const f of fs.readdirSync(dir)) {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      expect(src, f).not.toMatch(/\.cookies\(|storageState|document\.cookie/);
    }
  });
});

describe("trang Bot Muse", () => {
  async function setup(send: () => Promise<{ chatUrl: string }>, isOpen = true) {
    const { createApp } = await import("../src/web/app.js");
    const { loadConfig } = await import("../src/config.js");
    const db = dbWithRun();
    const config = loadConfig({ ...FAKE_KEY_ENV, MASYS_DATA_DIR: tmp });
    const fake = { isOpen, send, check: async () => ({ state: "ready" }), open: async () => {}, close: async () => {} } as unknown as MuseBot;
    return { db, app: createApp(config, db, { bot: fake }) };
  }

  it("hiện nút mở trình duyệt, dòng Chờ chạy và giới hạn ngày; khoá nút gửi khi trình duyệt tắt", async () => {
    const { app } = await setup(async () => ({ chatUrl: "x" }), false);
    const html = await (await app.request("/bot")).text();
    expect(html).toContain("Mở trình duyệt bot");
    expect(html).toContain("tự đăng nhập Muse");
    expect(html).toContain("Lô #1");
    expect(html).toContain("dòng 2");
    expect(html).toMatch(/<button type="submit" disabled="">Gửi thử cho Muse<\/button>/);
    expect(html).toContain("Hôm nay: <strong>0/5 video</strong>");
  });

  it("bấm Gửi thử → gửi đúng một lần, báo link cuộc trò chuyện, nhật ký hiện lượt", async () => {
    let calls = 0;
    const { app, db } = await setup(async () => (calls++, { chatUrl: "https://muse.ai/thread/xyz123" }));
    const res = await app.request("/bot/send", { method: "POST", body: new URLSearchParams({ runId: "7" }) });
    const html = await res.text();
    expect(calls).toBe(1);
    expect(html).toContain("Đã gửi cho Muse");
    expect(html).toContain('href="https://muse.ai/thread/xyz123"');
    expect(html).toContain("Nhật ký bot gần đây");
    expect(runRow(db).state).toBe("needs_review");
    const again = await app.request("/bot/send", { method: "POST", body: new URLSearchParams({ runId: "7" }) });
    expect(again.status).toBe(409);
    expect(calls).toBe(1);
  });

  it("ảnh chụp chỉ phục vụ đúng tên file của bot", async () => {
    const { app } = await setup(async () => ({ chatUrl: "x" }));
    expect((await app.request("/bot/screenshot/..%2Fdata.db")).status).toBe(404);
    fs.mkdirSync(path.join(tmp, "screenshots"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "screenshots", "2026-10-26T15-40-00-000Z-ui_changed.png"), "png");
    const ok = await app.request("/bot/screenshot/2026-10-26T15-40-00-000Z-ui_changed.png");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/png");
  });

  it("quản lý nhiều tài khoản Muse (Multi-Profile, CON-217): mặc định giữ Tài khoản 1 (bot-profile), thêm/đổi/sửa tên/xoá tài khoản và khoá khi lô đang chạy", async () => {
    const { createApp } = await import("../src/web/app.js");
    const { loadConfig } = await import("../src/config.js");
    const { activeProfileDir, getActiveMuseAccount, listMuseAccounts, setAccountQuotaExhausted } = await import("../src/db/accounts.js");
    const { setMuseReady } = await import("../src/db/settings.js");
    const db = dbWithRun();
    setMuseReady(db, "2026-11-24T01:00:00.000Z");
    const config = loadConfig({ ...FAKE_KEY_ENV, MASYS_DATA_DIR: tmp });
    let closedCount = 0;
    let openCount = 0;
    const fake = {
      isOpen: true,
      send: async () => ({ chatUrl: "x" }),
      check: async () => ({ state: "ready" as const }),
      open: async () => {
        openCount++;
      },
      close: async () => {
        closedCount++;
      },
    } as unknown as MuseBot;
    const runner = { runningBatchId: undefined as number | undefined } as unknown as import("../src/queue/runner.js").BatchRunner;
    const app = createApp(config, db, { bot: fake, runner });

    // Mặc định có Tài khoản 1 trỏ vào bot-profile để không mất đăng nhập hiện có.
    expect(listMuseAccounts(db)).toMatchObject([{ id: 1, name: "Tài khoản 1", profileDir: "bot-profile", readyAt: "2026-11-24T01:00:00.000Z" }]);
    expect(activeProfileDir(db, config.dataDir)).toBe(path.join(config.dataDir, "bot-profile"));

    // Thêm tài khoản 2 và tài khoản 3.
    const add2 = await app.request("/bot/accounts/add", { method: "POST", body: new URLSearchParams({ name: "Acc phụ 2" }) });
    expect(add2.status).toBe(303);
    const add3 = await app.request("/bot/accounts/add", { method: "POST", body: new URLSearchParams({ name: "Acc phụ 3" }) });
    expect(add3.status).toBe(303);
    // Trùng tên bị từ chối.
    const dup = await app.request("/bot/accounts/add", { method: "POST", body: new URLSearchParams({ name: "acc phụ 2" }) });
    expect(dup.status).toBe(400);

    expect(listMuseAccounts(db).map((a) => ({ id: a.id, name: a.name, profileDir: a.profileDir }))).toEqual([
      { id: 1, name: "Tài khoản 1", profileDir: "bot-profile" },
      { id: 2, name: "Acc phụ 2", profileDir: path.join("bot-profiles", "acc-2") },
      { id: 3, name: "Acc phụ 3", profileDir: path.join("bot-profiles", "acc-3") },
    ]);

    // Chuyển sang dùng tài khoản 2: đóng trình duyệt tài khoản 1 và đổi activeAccountId + museReadyAt.
    const sel2 = await app.request("/bot/accounts/select", { method: "POST", body: new URLSearchParams({ id: "2" }) });
    expect(sel2.status).toBe(303);
    expect(closedCount).toBe(1);
    expect(getActiveMuseAccount(db).id).toBe(2);
    expect(activeProfileDir(db, config.dataDir)).toBe(path.join(config.dataDir, "bot-profiles", "acc-2"));

    // Bấm Mở trình duyệt trên tài khoản 3: tự chuyển sang tài khoản 3, đóng Chrome cũ và mở Chrome mới.
    const open3 = await app.request("/bot/accounts/open", { method: "POST", body: new URLSearchParams({ id: "3" }) });
    expect(open3.status).toBe(303);
    expect(closedCount).toBe(2);
    expect(openCount).toBe(1);
    expect(getActiveMuseAccount(db).id).toBe(3);

    // Đổi tên tài khoản 3 và đặt/reset hết token.
    setAccountQuotaExhausted(db, "2026-11-24T02:00:00.000Z", 3);
    expect(await (await app.request("/bot")).text()).toContain("Hết token");
    await app.request("/bot/accounts/reset-quota", { method: "POST", body: new URLSearchParams({ id: "3" }) });
    expect(getActiveMuseAccount(db).quotaExhaustedAt).toBeNull();
    await app.request("/bot/accounts/rename", { method: "POST", body: new URLSearchParams({ id: "3", name: "Tài khoản VIP 3" }) });
    expect(getActiveMuseAccount(db).name).toBe("Tài khoản VIP 3");

    // Khi đang có lô chạy: chặn đổi hoặc xoá tài khoản bằng tay.
    (runner as { runningBatchId?: number }).runningBatchId = 1;
    const blockedSel = await app.request("/bot/accounts/select", { method: "POST", body: new URLSearchParams({ id: "1" }) });
    expect(blockedSel.status).toBe(409);
    expect(getActiveMuseAccount(db).id).toBe(3);
    const blockedDel = await app.request("/bot/accounts/delete", { method: "POST", body: new URLSearchParams({ id: "2" }) });
    expect(blockedDel.status).toBe(409);

    // Lô dừng: xoá tài khoản đang chọn (3) thì tự chuyển về tài khoản 1 còn sống.
    (runner as { runningBatchId?: number }).runningBatchId = undefined;
    const del3 = await app.request("/bot/accounts/delete", { method: "POST", body: new URLSearchParams({ id: "3" }) });
    expect(del3.status).toBe(303);
    expect(getActiveMuseAccount(db).id).toBe(1);
    expect(getActiveMuseAccount(db).readyAt).toBe("2026-11-24T01:00:00.000Z");

    // Xoá tiếp tài khoản 2 được, nhưng không cho xoá tài khoản cuối cùng.
    await app.request("/bot/accounts/delete", { method: "POST", body: new URLSearchParams({ id: "2" }) });
    const delLast = await app.request("/bot/accounts/delete", { method: "POST", body: new URLSearchParams({ id: "1" }) });
    expect(delLast.status).toBe(400);
    expect(listMuseAccounts(db)).toHaveLength(1);
  });

  it("đọc hạn mức / % token còn lại, kiểm tra tất cả phiên và lưu Proxy riêng cho từng tài khoản (CON-221)", async () => {
    const { createApp } = await import("../src/web/app.js");
    const { loadConfig } = await import("../src/config.js");
    const { listMuseAccounts, parseProxyConfig } = await import("../src/db/accounts.js");
    const { extractUsageSummary } = await import("../src/bot/museSelectors.js");

    // 1. Kiểm tra bộ phân tích chuỗi hạn mức / token từ Muse.
    expect(
      extractUsageSummary("Plan: Free plan · Weekly limit 100% used · Additional tokens 88% remaining · 880M tokens remaining · Resets Dec 2"),
    ).toBe("Tuần: 100% used · Token bổ sung: 88% remaining · 880M tokens remaining · Resets Dec 2");
    expect(extractUsageSummary("Không có thông tin hạn mức")).toBeUndefined();

    // 2. Kiểm tra bộ phân tích Proxy cho Playwright.
    expect(parseProxyConfig("")).toEqual({ ok: true, normalized: null });
    expect(parseProxyConfig("127.0.0.1:8080")).toEqual({
      ok: true,
      normalized: "http://127.0.0.1:8080",
      playwright: { server: "http://127.0.0.1:8080" },
    });
    expect(parseProxyConfig("socks5://myuser:mypass@10.0.0.2:1080")).toEqual({
      ok: true,
      normalized: "socks5://myuser:mypass@10.0.0.2:1080",
      playwright: { server: "socks5://10.0.0.2:1080", username: "myuser", password: "mypass" },
    });
    expect(parseProxyConfig("ftp://1.2.3.4:21").ok).toBe(false);
    expect(parseProxyConfig("http://no-port-host").ok).toBe(false);

    // 3. Kiểm tra giao diện & các route /bot/accounts/proxy, /bot/accounts/check-all, /bot/check.
    const db = dbWithRun();
    const config = loadConfig({ ...FAKE_KEY_ENV, MASYS_DATA_DIR: tmp });
    const checkedDirs: string[] = [];
    const fake = {
      isOpen: true,
      send: async () => ({ chatUrl: "x" }),
      check: async () => ({ state: "ready" as const, usageText: "Tuần: 45% used · 920M tokens remaining" }),
      checkProfile: async (dir: string) => {
        checkedDirs.push(dir);
        if (dir.endsWith("acc-2")) return { state: "login" as const };
        return { state: "ready" as const, usageText: `Token bổ sung: 88% remaining (${path.basename(dir)})` };
      },
      open: async () => {},
      close: async () => {},
    } as unknown as MuseBot;
    const runner = { runningBatchId: undefined as number | undefined } as unknown as import("../src/queue/runner.js").BatchRunner;
    const app = createApp(config, db, { bot: fake, runner });

    await app.request("/bot/accounts/add", { method: "POST", body: new URLSearchParams({ name: "Acc 2" }) });
    await app.request("/bot/accounts/add", { method: "POST", body: new URLSearchParams({ name: "Acc 3" }) });

    // Lưu Proxy hợp lệ cho Acc 2 (che mật khẩu trên bảng HTML) và từ chối Proxy sai.
    const badProxy = await app.request("/bot/accounts/proxy", {
      method: "POST",
      body: new URLSearchParams({ id: "2", proxy: "http://khong-co-cong" }),
    });
    expect(badProxy.status).toBe(400);

    const okProxy = await app.request("/bot/accounts/proxy", {
      method: "POST",
      body: new URLSearchParams({ id: "2", proxy: "socks5://user1:secret99@192.168.1.10:1080" }),
    });
    expect(okProxy.status).toBe(303);
    expect(listMuseAccounts(db).find((a) => a.id === 2)?.proxy).toBe("socks5://user1:secret99@192.168.1.10:1080");

    // Bấm Kiểm tra tất cả phiên: kiểm tra lần lượt cả 3 hồ sơ, cập nhật trạng thái và usageText.
    const checkAll = await app.request("/bot/accounts/check-all", { method: "POST" });
    expect(checkAll.status).toBe(303);
    expect(checkedDirs).toHaveLength(3);

    const accs = listMuseAccounts(db);
    expect(accs[0]?.readyAt).toBeTruthy();
    expect(accs[0]?.usageText).toContain("88% remaining (bot-profile)");
    expect(accs[1]?.readyAt).toBeNull();
    expect(accs[2]?.readyAt).toBeTruthy();
    expect(accs[2]?.usageText).toContain("88% remaining (acc-3)");

    const pageHtml = await (await app.request("/bot")).text();
    expect(pageHtml).toContain("Phiên tốt: 2/3");
    expect(pageHtml).toContain("Tác vụ đang chạy: 0");
    expect(pageHtml).toContain("88% remaining (bot-profile)");
    expect(pageHtml).toContain("socks5://user1:***@192.168.1.10:1080");
    expect(pageHtml).not.toContain("secret99@");
  });

  it("hỗ trợ định dạng Proxy IP:Port:User:Pass, gắn Proxy ngay lúc thêm tài khoản và nút Thử kết nối Proxy (CON-222)", async () => {
    const net = await import("node:net");
    const { createApp } = await import("../src/web/app.js");
    const { loadConfig } = await import("../src/config.js");
    const { listMuseAccounts, parseProxyConfig, testProxyConnection } = await import("../src/db/accounts.js");

    // 1. Hỗ trợ định dạng 4 khúc IP:Port:User:Pass (cả không có scheme và có scheme http:// hoặc socks5://).
    expect(parseProxyConfig("103.145.22.10:8080:khach1:matkhau123")).toEqual({
      ok: true,
      normalized: "http://khach1:matkhau123@103.145.22.10:8080",
      playwright: { server: "http://103.145.22.10:8080", username: "khach1", password: "matkhau123" },
    });
    expect(parseProxyConfig("socks5://103.145.22.10:1080:khach2:pass456")).toEqual({
      ok: true,
      normalized: "socks5://khach2:pass456@103.145.22.10:1080",
      playwright: { server: "socks5://103.145.22.10:1080", username: "khach2", password: "pass456" },
    });

    // 2. Dựng máy chủ HTTP Proxy giả lập để kiểm tra testProxyConnection & route /bot/accounts/test-proxy.
    let requireAuth = true;
    const proxyServer = net.createServer((socket) => {
      socket.once("data", (buf) => {
        const req = buf.toString("latin1");
        const expectedAuth = `Proxy-Authorization: Basic ${Buffer.from("khach1:matkhau123").toString("base64")}`;
        if (requireAuth && !req.includes(expectedAuth)) {
          socket.end("HTTP/1.1 407 Proxy Authentication Required\r\n\r\n");
        } else {
          socket.end("HTTP/1.1 200 OK\r\n\r\n");
        }
      });
    });
    await new Promise<void>((r) => proxyServer.listen(0, "127.0.0.1", r));
    const port = (proxyServer.address() as { port: number }).port;

    try {
      const okCheck = await testProxyConnection(`127.0.0.1:${port}:khach1:matkhau123`);
      expect(okCheck.ok).toBe(true);
      if (okCheck.ok) expect(okCheck.message).toContain(`Proxy HTTP 127.0.0.1:${port} hoạt động tốt`);

      const wrongPass = await testProxyConnection(`127.0.0.1:${port}:khach1:sai_mat_khau`);
      expect(wrongPass.ok).toBe(false);
      if (!wrongPass.ok) expect(wrongPass.message).toContain("407");

      // 3. Thêm tài khoản mới kèm luôn Proxy dạng IP:Port:User:Pass và bấm nút Thử Proxy trên giao diện.
      const db = dbWithRun();
      const config = loadConfig({ ...FAKE_KEY_ENV, MASYS_DATA_DIR: tmp });
      const fake = {
        isOpen: false,
        send: async () => ({ chatUrl: "x" }),
        check: async () => ({ state: "ready" as const }),
        open: async () => {},
        close: async () => {},
      } as unknown as MuseBot;
      const app = createApp(config, db, { bot: fake });

      const addWithProxy = await app.request("/bot/accounts/add", {
        method: "POST",
        body: new URLSearchParams({ name: "Acc Proxy VN", proxy: `127.0.0.1:${port}:khach1:matkhau123` }),
      });
      expect(addWithProxy.status).toBe(303);
      const created = listMuseAccounts(db).find((a) => a.name === "Acc Proxy VN");
      expect(created?.proxy).toBe(`http://khach1:matkhau123@127.0.0.1:${port}`);

      const testRes = await app.request("/bot/accounts/test-proxy", {
        method: "POST",
        body: new URLSearchParams({ id: String(created!.id) }),
      });
      expect(testRes.status).toBe(303);
      expect(decodeURIComponent(testRes.headers.get("location") ?? "")).toContain("hoạt động tốt");
    } finally {
      await new Promise<void>((r) => proxyServer.close(() => r()));
    }
  });

  it("setWindowState chuyển maximized -> normal -> minimized và thu nhỏ cả khi tạo tab mới (CON-223)", async () => {
    const sentCdp: { method: string; params?: unknown }[] = [];
    let currentWindowState = "maximized";
    const fakePage = {
      isClosed: () => false,
      context: () => ({
        newCDPSession: async () => ({
          send: async (method: string, params?: { windowId?: number; bounds?: { windowState?: string } }) => {
            sentCdp.push({ method, params });
            if (method === "Browser.getWindowForTarget") {
              return { windowId: 42, bounds: { windowState: currentWindowState } };
            }
            if (method === "Browser.setWindowBounds" && params?.bounds?.windowState) {
              currentWindowState = params.bounds.windowState;
            }
            return {};
          },
          detach: async () => {},
        }),
      }),
    };
    const b = new MuseBot({
      profileDir: path.join(tmp, "p-min"),
      screenshotDir: path.join(tmp, "s-min"),
      museUrl: () => "https://muse.ai/",
      headless: false,
      hideWindow: () => true,
    });
    const priv = b as unknown as {
      ctx?: { pages: () => unknown[] };
      setWindowState(p: unknown, s: "minimized" | "normal"): Promise<void>;
    };
    priv.ctx = { pages: () => [fakePage] };
    await b.minimizeWindow();
    // Đang maximized thì phải hạ xuống normal trước rồi mới minimized để Windows không bỏ qua lệnh.
    expect(sentCdp).toEqual([
      { method: "Browser.getWindowForTarget", params: undefined },
      { method: "Browser.setWindowBounds", params: { windowId: 42, bounds: { windowState: "normal" } } },
      { method: "Browser.setWindowBounds", params: { windowId: 42, bounds: { windowState: "minimized" } } },
    ]);
    expect(currentWindowState).toBe("minimized");
  });

  it("bật/tắt âm báo và thông báo màn hình khi lô chạy xong hoặc tạm dừng (CON-243)", async () => {
    const { getSettings } = await import("../src/db/settings.js");
    const { app, db } = await setup(async () => ({ chatUrl: "x" }), false);
    // Mặc định bật soundNotify = 1
    expect(getSettings(db).soundNotify).toBe(1);
    const html1 = await (await app.request("/bot")).text();
    expect(html1).toContain("masys-batch-notify");
    expect(html1).toContain('data-sound="1"');
    expect(html1).toContain("🔔 Nghe thử chuông");

    // Tắt âm báo
    const toggleOff = await app.request("/bot/sound-notify", {
      method: "POST",
      body: new URLSearchParams({ sound: "0" }),
    });
    expect(toggleOff.status).toBe(303);
    expect(getSettings(db).soundNotify).toBe(0);
    const html2 = await (await app.request("/bot")).text();
    expect(html2).toContain('data-sound="0"');

    // Bật lại âm báo
    const toggleOn = await app.request("/bot/sound-notify", {
      method: "POST",
      body: new URLSearchParams({ sound: "1" }),
    });
    expect(toggleOn.status).toBe(303);
    expect(getSettings(db).soundNotify).toBe(1);
  });

  it("phân tích chuỗi Cookie mua tài khoản và nạp nhanh Cookie cho tài khoản Muse (CON-253)", async () => {
    const { parseMuseCookieString, listMuseAccounts } = await import("../src/db/accounts.js");
    const { loadConfig } = await import("../src/config.js");
    const { createApp } = await import("../src/web/app.js");

    // 1. Phân tích chuỗi Cookie có kèm tiền tố cách nhau bằng dấu '|' hoặc nhãn '3.Cookies:'
    const sampleVendor = "3.Cookies:e@Y55j8dv%8s9RYo|wd=1920x1080; dpr=1; hatch_native_auth_device=v1%3Adev123; hatch_sess=sess_token_abc123";
    const p1 = parseMuseCookieString(sampleVendor);
    expect(p1.ok).toBe(true);
    if (p1.ok) {
      expect(p1.cookies.map((c) => c.name)).toEqual(["wd", "dpr", "hatch_native_auth_device", "hatch_sess"]);
      expect(p1.cookies.find((c) => c.name === "hatch_sess")?.value).toBe("sess_token_abc123");
      expect(p1.cookies.find((c) => c.name === "hatch_sess")?.domain).toBe(".muse.ai");
    }

    // 2. Phân tích định dạng JSON Cookie
    const pJson = parseMuseCookieString(JSON.stringify([{ name: "hatch_sess", value: "json_val_1", domain: ".muse.ai" }]));
    expect(pJson.ok).toBe(true);
    if (pJson.ok) expect(pJson.cookies[0]?.value).toBe("json_val_1");

    // 3. Chuỗi trống hoặc không có cặp key=value hợp lệ
    expect(parseMuseCookieString("   ").ok).toBe(false);
    expect(parseMuseCookieString("khong_co_dau_bang").ok).toBe(false);

    // 4. Thêm tài khoản mới kèm Cookie (phiên sống -> tự chuyển sang Sẵn sàng) và nạp Cookie cho tài khoản có sẵn
    const db = dbWithRun();
    const config = loadConfig({ ...FAKE_KEY_ENV, MASYS_DATA_DIR: tmp });
    const importedCalls: { dir: string; count: number }[] = [];
    let nextImportState: "ready" | "login" = "ready";
    const fake = {
      isOpen: false,
      send: async () => ({ chatUrl: "x" }),
      check: async () => ({ state: "ready" as const }),
      importProfileCookies: async (dir: string, cookies: unknown[]) => {
        importedCalls.push({ dir, count: cookies.length });
        return { state: nextImportState, usageText: nextImportState === "ready" ? "92% còn lại" : undefined };
      },
      open: async () => {},
      close: async () => {},
    } as unknown as MuseBot;
    const app = createApp(config, db, { bot: fake });

    const addRes = await app.request("/bot/accounts/add", {
      method: "POST",
      body: new URLSearchParams({
        name: "Acc Cookie 1",
        cookies: "pass123|wd=1920x1080; hatch_sess=live_session_1",
      }),
    });
    expect(addRes.status).toBe(303);
    expect(decodeURIComponent(addRes.headers.get("location") ?? "")).toContain("đăng nhập thành công (Sẵn sàng · 92% còn lại)");
    const acc1 = listMuseAccounts(db).find((a) => a.name === "Acc Cookie 1")!;
    expect(acc1.readyAt).toBeTruthy();
    expect(acc1.usageText).toBe("92% còn lại");
    expect(importedCalls.length).toBe(1);
    expect(importedCalls[0]?.count).toBe(2);

    // 5. Nếu Cookie đã hết hạn (state === "login") thì tài khoản giữ ở Cần đăng nhập và báo rõ cho người dùng
    nextImportState = "login";
    const importExpired = await app.request("/bot/accounts/import-cookies", {
      method: "POST",
      body: new URLSearchParams({
        id: String(acc1.id),
        cookies: "wd=1920x1080; hatch_sess=expired_session",
      }),
    });
    expect(importExpired.status).toBe(303);
    expect(decodeURIComponent(importExpired.headers.get("location") ?? "")).toContain("phiên trong Cookie đã hết hạn");
    const acc1After = listMuseAccounts(db).find((a) => a.id === acc1.id)!;
    expect(acc1After.readyAt).toBeNull();
  });
});
