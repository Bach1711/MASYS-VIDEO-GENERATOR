import fs from "node:fs";
import path from "node:path";
import { chromium, type BrowserContext, type Locator, type Page } from "playwright-core";
import { logger } from "../logger.js";
import * as sel from "./museSelectors.js";

/** Trạng thái trang Muse mà hàng đợi cần biết (spec §7, §8.3). */
export type MuseState = "closed" | "ready" | "login" | "challenge" | "ui_changed";

export type BotErrorCode = Exclude<MuseState, "ready"> | "busy" | "quota" | "rejected" | "muse_error" | "send_unconfirmed" | "missing_images";

export class BotError extends Error {
  constructor(
    readonly code: BotErrorCode,
    message: string,
    /** Đã bấm Gửi chưa. true thì tuyệt đối không tự gửi lại (D9). */
    readonly sent: boolean,
    readonly screenshot?: string,
  ) {
    super(message);
    this.name = "BotError";
  }
}

export const STATE_TEXT: Record<MuseState, string> = {
  closed: "Trình duyệt bot đang tắt",
  ready: "Sẵn sàng (thấy ô chat Muse)",
  login: "Cần đăng nhập Muse",
  challenge: "Muse/Meta đang hỏi kiểm tra bảo mật (captcha, mã xác nhận)",
  ui_changed: "Giao diện Muse thay đổi: không thấy ô chat",
};

export interface CheckResult {
  state: MuseState;
  /** URL trang hiện tại, đã bỏ phần sau dấu ? (có thể chứa mã phiên). */
  url?: string;
  screenshot?: string;
  /** Thông tin hạn mức / % token còn lại đọc được từ trang Muse (CON-221). */
  usageText?: string;
}

export interface MuseBotOptions {
  profileDir: string | (() => string);
  screenshotDir: string;
  museUrl: () => string;
  /** Chỉ test mới dùng headless; bot thật luôn có cửa sổ (D8). */
  headless?: boolean;
  /** Thời gian chờ trang hiện ô chat / trang đăng nhập (ms). */
  loadTimeoutMs?: number;
  /** Thời gian chờ Muse nhận tin sau khi bấm Gửi (ms). */
  confirmTimeoutMs?: number;
  /** Thời gian chờ Muse nhận đủ ảnh đính kèm và cho bấm Gửi (ms). */
  attachTimeoutMs?: number;
  /** Nghỉ ngắn trước khi bấm Gửi, như người (ms). */
  pauseBeforeSendMs?: [number, number];
  /** Ô chat phải đứng yên chừng này mới coi là trang đã ổn định (ms, CON-98). */
  settleQuietMs?: number;
  /** Chờ trang ổn định tối đa chừng này, quá thì làm tiếp (ms, CON-98). */
  settleTimeoutMs?: number;
  /** Sau khi gửi, chờ ảnh đính kèm hiện trong khung chat tối đa chừng này (ms, CON-99). */
  sentImagesTimeoutMs?: number;
  /** Tự thu nhỏ cửa sổ Chrome của bot xuống thanh Taskbar khi mở tự động (CON-219). */
  hideWindow?: () => boolean;
  /** Trả về cấu hình Proxy của Playwright theo thư mục hồ sơ Chrome (CON-221). */
  proxyForProfileDir?: (profileDir: string) => { server: string; username?: string; password?: string } | undefined;
}

/** Muse xoá nội dung ô chat trước khi gửi: điền lại tối đa chừng này lần trong cùng tab (CON-98). */
export const MAX_REFILLS = 2;
/** Lượt không kèm ảnh: chờ nút Gửi tối đa chừng này (ms). */
const SEND_WAIT_NO_FILES_MS = 15_000;
/** Nội dung phải mất liên tục chừng này mới coi là mất, tránh điền trùng khi Muse chỉ vẽ lại trong chốc lát (ms). */
const LOST_CONFIRM_MS = 1000;

export const stripQuery = (url: string) => url.split(/[?#]/)[0]!;

/** Video Muse thường vài MB; quá mức này coi là lạ, không tải (giữ bộ nhớ trang và tool). */
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
/** Bảng ảnh: mỗi tin Muse trả tối đa chừng này ảnh được lấy; mỗi ảnh tối đa 30 MB. */
export const MAX_IMAGES = 8;
export const MAX_IMAGE_DOWNLOAD_BYTES = 30 * 1024 * 1024;
/** Thời gian chờ Muse nhận clip đính kèm (CON-137). */
export const CLIP_ATTACH_MS = 120_000;

/**
 * Điều khiển Chrome bằng hồ sơ bot riêng (ngoài repo). Không gõ mật khẩu, không vượt captcha (D6),
 * không đọc cookie: phiên đăng nhập chỉ nằm trong hồ sơ bot.
 * Từ CON-220: hỗ trợ mở đồng thời nhiều hồ sơ Chrome (mỗi tài khoản một `BrowserContext` riêng trong `contexts`)
 * khi chạy chế độ Luân phiên nhiều tài khoản; các tab kiểu `acc-<accountId>-run-<runId>` tự động định tuyến về đúng
 * hồ sơ Chrome của tài khoản đó.
 */
interface ProfileEntry {
  ctx?: BrowserContext;
  opening?: Promise<BrowserContext>;
  busy: boolean;
}

export class MuseBot {
  private ctx?: BrowserContext;
  private opening?: Promise<BrowserContext>;
  private busy = false;
  /** Yêu cầu vừa gửi ở mỗi tab và các thông báo đã có trên trang trước khi gửi (để `watch` không báo nhầm). */
  private sent = new Map<string, { text: string; noticesBefore: NoticeKind[] }>();
  /** Tab riêng của từng lượt đang chờ video (chạy song song, D28). Không có tên tab = trang làm việc chung. */
  private tabs = new Map<string, Page>();
  /** Thư mục hồ sơ Chrome đang mở thực tế (CON-217). */
  private openedProfileDir?: string;
  /** Các hồ sơ Chrome phụ mở đồng thời theo thư mục hồ sơ khi chạy Luân phiên nhiều tài khoản (CON-220). */
  private extraProfiles = new Map<string, ProfileEntry>();
  private profileByTab = new Map<string, string>();

  constructor(private readonly o: MuseBotOptions & { profileDirForTab?: (tab?: string) => string }) {}

  get isOpen() {
    return !!this.ctx || [...this.extraProfiles.values()].some((e) => !!e.ctx);
  }

  get isBusy() {
    return this.busy;
  }

  /** Thư mục hồ sơ Chrome được cấu hình hiện tại (hoặc đang mở). */
  get currentProfileDir(): string {
    return this.openedProfileDir ?? this.resolveProfileDir();
  }

  private resolveProfileDir(tab?: string): string {
    if (tab && this.profileByTab.has(tab)) return this.profileByTab.get(tab)!;
    if (tab && this.o.profileDirForTab) {
      const dir = this.o.profileDirForTab(tab);
      if (dir) return dir;
    }
    return typeof this.o.profileDir === "function" ? this.o.profileDir() : this.o.profileDir;
  }

  private async launchDir(dir: string, onClose: () => void): Promise<BrowserContext> {
    fs.mkdirSync(dir, { recursive: true });
    const proxy = this.o.proxyForProfileDir?.(dir);
    const hide = this.shouldHideWindow();
    const ctx = await chromium.launchPersistentContext(dir, {
      channel: "chrome",
      headless: this.o.headless ?? false,
      viewport: null,
      ...(hide ? { args: ["--start-minimized"] } : {}),
      ...(proxy ? { proxy } : {}),
    });
    ctx.on("close", onClose);
    const initial = ctx.pages();
    const first = await ctx.newPage();
    for (const p of initial) if (p.url() === "about:blank") await p.close().catch(() => {});
    if (hide) await this.setWindowState(first, "minimized");
    logger.info({ profileDir: dir, proxy: proxy?.server ?? null }, "Đã mở trình duyệt bot");
    return ctx;
  }

  private async context(tab?: string): Promise<BrowserContext> {
    const primaryDir = this.resolveProfileDir();
    const targetDir = tab ? this.resolveProfileDir(tab) : primaryDir;
    if (tab && targetDir !== primaryDir) {
      let entry = this.extraProfiles.get(targetDir);
      if (!entry) {
        entry = { busy: false };
        this.extraProfiles.set(targetDir, entry);
      }
      if (entry.ctx) return entry.ctx;
      entry.opening ??= this.launchDir(targetDir, () => {
        entry!.ctx = undefined;
        logger.info({ profileDir: targetDir }, "Trình duyệt bot (hồ sơ phụ) đã đóng");
      })
        .then((ctx) => {
          entry!.ctx = ctx;
          return ctx;
        })
        .finally(() => {
          entry!.opening = undefined;
        });
      return entry.opening;
    }
    if (this.ctx && this.openedProfileDir && this.openedProfileDir !== primaryDir && this.tabs.size === 0) {
      await this.closePrimary();
    }
    if (this.ctx) return this.ctx;
    this.opening ??= this.launchDir(primaryDir, () => {
      this.ctx = undefined;
      this.openedProfileDir = undefined;
      this.tabs.clear();
      logger.info("Trình duyệt bot đã đóng");
    })
      .then((ctx) => {
        this.ctx = ctx;
        this.openedProfileDir = primaryDir;
        return ctx;
      })
      .finally(() => (this.opening = undefined));
    return this.opening;
  }

  /**
   * Trang làm việc. Có `tab`: tab riêng của một lượt (mở mới nếu chưa có hoặc đã bị đóng).
   * Không có: tab cuối cùng còn mở mà không phải tab riêng của lượt nào, hoặc tab mới.
   */
  private async page(tab?: string): Promise<Page> {
    if (tab !== undefined) {
      const own = this.tabs.get(tab);
      if (own && !own.isClosed()) return own;
      const dir = this.resolveProfileDir(tab);
      this.profileByTab.set(tab, dir);
      const ctx = await this.context(tab);
      const fresh = await ctx.newPage();
      this.tabs.set(tab, fresh);
      // CON-223: trên Windows, ctx.newPage() tự động khôi phục (un-minimize) cửa sổ Chrome lên màn hình;
      // thu nhỏ lại ngay lập tức nếu đang bật chế độ ẩn cửa sổ.
      if (this.shouldHideWindow()) await this.setWindowState(fresh, "minimized");
      return fresh;
    }
    const ctx = await this.context();
    const owned = new Set(this.tabs.values());
    const pages = ctx.pages().filter((p) => !p.isClosed() && !owned.has(p));
    if (pages.length > 0) return pages[pages.length - 1]!;
    const fresh = await ctx.newPage();
    if (this.shouldHideWindow()) await this.setWindowState(fresh, "minimized");
    return fresh;
  }

  /** Đóng tab riêng của một lượt khi đã xong (tải video xong, Cần xem…). Không đụng trang làm việc chung. */
  async closeTab(tab: string): Promise<void> {
    const p = this.tabs.get(tab);
    this.tabs.delete(tab);
    this.sent.delete(tab);
    this.profileByTab.delete(tab);
    if (p && !p.isClosed()) await p.close().catch(() => {});
  }

  private shouldHideWindow(): boolean {
    return !this.o.headless && (this.o.hideWindow?.() ?? false);
  }

  /**
   * Đặt trạng thái cửa sổ Chrome ("minimized" = thu nhỏ xuống Taskbar, "normal" = hiện lại trên màn hình) qua CDP (CON-219, CON-223).
   * Lưu ý trên Chromium/Windows: nếu cửa sổ đang ở trạng thái "maximized" hoặc "fullscreen", gọi trực tiếp sang "minimized"
   * đôi khi bị bỏ qua, nên cần chuyển về "normal" trước rồi mới chuyển sang "minimized".
   */
  private async setWindowState(page: Page, windowState: "minimized" | "normal"): Promise<void> {
    if (this.o.headless) return;
    try {
      const cdp = await page.context().newCDPSession(page);
      try {
        const info = (await cdp.send("Browser.getWindowForTarget")) as {
          windowId: number;
          bounds?: { windowState?: string };
        };
        const cur = info.bounds?.windowState;
        if (windowState === "minimized" && (cur === "maximized" || cur === "fullscreen")) {
          await cdp.send("Browser.setWindowBounds", { windowId: info.windowId, bounds: { windowState: "normal" } });
        }
        if (cur !== windowState) {
          await cdp.send("Browser.setWindowBounds", { windowId: info.windowId, bounds: { windowState } });
        }
      } finally {
        await cdp.detach().catch(() => {});
      }
    } catch {
      /* không hỗ trợ hoặc cửa sổ đã đóng: bỏ qua */
    }
  }

  /** Thu nhỏ mọi cửa sổ Chrome của bot xuống thanh Taskbar nếu bật chế độ ẩn cửa sổ (CON-219, CON-223). */
  async minimizeWindow(): Promise<void> {
    if (!this.isOpen || !this.shouldHideWindow()) return;
    if (this.ctx) {
      const p = this.ctx.pages().find((x) => !x.isClosed());
      if (p) await this.setWindowState(p, "minimized");
    }
    for (const e of this.extraProfiles.values()) {
      const p = e.ctx?.pages().find((x) => !x.isClosed());
      if (p) await this.setWindowState(p, "minimized");
    }
  }

  /**
   * Mở cửa sổ bot. `interactive = true` (mặc định khi người dùng bấm nút Mở trình duyệt): khôi phục và đưa cửa sổ lên trước.
   * `interactive = false` (hàng đợi tự mở để chạy lô, CON-219): nếu bật ẩn cửa sổ thì thu nhỏ xuống Taskbar.
   */
  async open(opts: { interactive?: boolean } = {}): Promise<void> {
    const interactive = opts.interactive ?? true;
    const page = await this.page();
    if (page.url() === "about:blank") await page.goto(this.o.museUrl(), { waitUntil: "domcontentloaded" });
    if (!interactive && this.shouldHideWindow()) {
      await this.setWindowState(page, "minimized");
    } else {
      await this.setWindowState(page, "normal");
      await page.bringToFront();
    }
  }

  async bringToFront(): Promise<void> {
    if (!this.ctx) return;
    const page = await this.page();
    await this.setWindowState(page, "normal");
    await page.bringToFront().catch(() => {});
  }

  /**
   * Nhìn trang Muse trong lúc chờ video, không tải lại, không bấm gì (F5 bước 5).
   * Trình duyệt tắt thì trả `closed`; tool vẫn theo dõi ô Video bình thường.
   */
  async watch(tab?: string): Promise<WatchResult> {
    if (!this.isOpen || this.busy) return { closed: !this.isOpen, login: false, approval: false };
    if (tab !== undefined && (!this.tabs.get(tab) || this.tabs.get(tab)!.isClosed())) return { closed: true, login: false, approval: false };
    const page = await this.page(tab);
    const body = normalize(await bodyText(page));
    const last = this.sent.get(tab ?? "");
    const own = last ? normalize(last.text) : "";
    const before = last?.noticesBefore ?? [];
    const notice = noticeKinds(own ? body.replace(own, " ") : body).find((k) => !before.includes(k));
    const login =
      sel.login.url.test(page.url()) || (await visible(sel.login.heading(page))) || sel.challenge.text.test(body) || (await sel.challenge.frame(page).count()) > 0;
    const approval = sel.approval.text.test(body) || (await visible(sel.approval.button(page).first()));
    const videos = await sel.chat.resultVideoCount(page).catch(() => 0);
    const images = await sel.chat.resultImages(page).catch(() => []);
    return { closed: false, login, approval, notice, videos, images, url: page.url() };
  }

  /**
   * Gửi thêm một tin trong cuộc trò chuyện đang mở ở tab `tab` (Bảng ảnh: tin xin ảnh quay lưng, D33). Không mở cuộc
   * trò chuyện mới. `clips`: video đính kèm (Bảng video: clip hook mẫu, CON-137); Muse nhận đủ clip mới bấm Gửi, gửi xong
   * mà tin không có clip thì lỗi `missing_images` (sent). Lỗi sau khi bấm Gửi luôn có `sent: true` (D9).
   */
  async reply(text: string, tab: string, clips: string[] = []): Promise<void> {
    if (this.busy) throw new BotError("busy", "Bot đang gửi một yêu cầu khác", false);
    if (!this.isOpen) throw new BotError("closed", STATE_TEXT.closed, false);
    const own = this.tabs.get(tab);
    if (!own || own.isClosed()) throw new BotError("closed", "Tab của dòng này đã bị đóng", false);
    this.busy = true;
    try {
      const page = own;
      if (this.shouldHideWindow()) await this.setWindowState(page, "minimized");
      const state = await this.classify(page);
      if (state !== "ready") {
        if (state === "ui_changed") return await this.fail(page, state, STATE_TEXT.ui_changed, false);
        await this.setWindowState(page, "normal");
        await page.bringToFront().catch(() => {});
        throw new BotError(state, STATE_TEXT[state], false);
      }
      const noticesBefore = noticeKinds(await bodyText(page));
      const clipsBefore = clips.length ? await sel.chat.sentVideoClips(page).catch(() => 0) : 0;
      if (clips.length) {
        if ((await sel.chat.removeAttachment(page).count()) > 0) {
          return await this.fail(page, "ui_changed", "Ô chat Muse đã có sẵn tệp đính kèm lạ; chưa gửi", false);
        }
        try {
          await sel.chat.fileInput(page).setInputFiles(clips, { timeout: 5000 });
        } catch {
          return await this.fail(page, "ui_changed", "Không thấy chỗ đính kèm tệp của Muse", false);
        }
        // Clip tải lên lâu hơn ảnh: chờ tới 2 phút.
        const deadline = Date.now() + Math.max(this.o.attachTimeoutMs ?? 60_000, CLIP_ATTACH_MS);
        for (;;) {
          const got = await sel.chat.removeAttachment(page).count();
          if (got === clips.length) break;
          if (got > clips.length || Date.now() > deadline) {
            return await this.fail(page, "ui_changed", `Muse chỉ hiện ${got}/${clips.length} clip đính kèm; chưa gửi`, false);
          }
          await page.waitForTimeout(500);
        }
      }
      const composer = sel.chat.composer(page);
      await composer.click();
      await composer.fill(text);
      if (!normalize(await composerText(composer)).includes(normalize(text).slice(0, 40))) {
        return await this.fail(page, "ui_changed", "Không dán được yêu cầu vào ô chat Muse", false);
      }
      const [min, max] = this.o.pauseBeforeSendMs ?? [1500, 3000];
      await page.waitForTimeout(min + Math.random() * (max - min));
      const send = sel.chat.send(page);
      // Clip còn đang tải lên thì nút Gửi có thể chưa bấm được: chờ thêm.
      const sendDeadline = Date.now() + (clips.length ? CLIP_ATTACH_MS : 0);
      while (!((await visible(send)) && (await send.isEnabled().catch(() => false)))) {
        if (Date.now() >= sendDeadline) return await this.fail(page, "ui_changed", "Không thấy nút Gửi của Muse", false);
        await page.waitForTimeout(500);
      }
      await send.click();
      if (this.shouldHideWindow()) await this.setWindowState(page, "minimized");
      logger.info({ url: stripQuery(page.url()), clips: clips.length }, "Đã bấm Gửi tin tiếp theo trên Muse");
      this.sent.set(tab, { text, noticesBefore });
      const deadline = Date.now() + (this.o.confirmTimeoutMs ?? 30_000);
      for (;;) {
        const body = await bodyText(page);
        const fresh = noticeKinds(normalize(body).replace(normalize(text), " ")).filter((k) => !noticesBefore.includes(k));
        if (fresh.includes("quota")) return await this.fail(page, "quota", "Muse báo hết lượt", true);
        if (fresh.includes("rejected")) return await this.fail(page, "rejected", "Muse từ chối yêu cầu", true);
        if (fresh.includes("error")) return await this.fail(page, "muse_error", "Muse báo lỗi sau khi gửi", true);
        if (normalize(await composerText(composer)) === "" && normalize(body).includes(normalize(text).slice(0, 60))) {
          if (!clips.length) return;
          // Muse đã nhận tin: tin phải có clip (CON-137, như ảnh ở CON-99).
          const until = Date.now() + (this.o.sentImagesTimeoutMs ?? 10_000);
          for (;;) {
            const got = (await sel.chat.sentVideoClips(page).catch(() => 0)) - clipsBefore;
            if (got >= clips.length) return;
            if (Date.now() > until) return await this.fail(page, "missing_images", `Tin đến Muse thiếu clip (${Math.max(0, got)}/${clips.length} clip)`, true);
            await page.waitForTimeout(500);
          }
        }
        if (Date.now() > deadline) return await this.fail(page, "send_unconfirmed", "Đã bấm Gửi nhưng không chắc Muse đã nhận yêu cầu", true);
        await page.waitForTimeout(500);
      }
    } finally {
      this.busy = false;
    }
  }

  /**
   * Tải các ảnh lớn trong cuộc trò chuyện từ vị trí `from` trở đi (Bảng ảnh, CON-77). Ảnh `blob:` / `data:` đọc ngay
   * trong trang; ảnh `https:` đọc bằng phiên của hồ sơ bot (không bị chặn khác miền). Không bấm gì, không gửi gì.
   */
  async downloadImages(tab: string, from: number): Promise<Uint8Array[]> {
    if (!this.isOpen) throw new BotError("ui_changed", "Trình duyệt bot đã đóng", true);
    const page = await this.page(tab);
    const list = (await sel.chat.resultImages(page)).slice(from, from + MAX_IMAGES);
    if (!list.length) throw new BotError("ui_changed", "Chưa thấy ảnh mới trong cuộc trò chuyện", true);
    const out: Uint8Array[] = [];
    for (const img of list) {
      if (/^https?:/i.test(img.src)) {
        const res = await page.context().request.get(img.src, { timeout: 60_000 });
        if (!res.ok()) throw new BotError("ui_changed", `Tải ảnh lỗi ${res.status()}`, true);
        const body = await res.body();
        if (body.length > MAX_IMAGE_DOWNLOAD_BYTES) throw new BotError("ui_changed", "Ảnh quá lớn", true);
        out.push(new Uint8Array(body));
        continue;
      }
      const r = await page.evaluate(async (args: { src: string; max: number }) => {
        const g = globalThis as unknown as {
          fetch(u: string): Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>;
          btoa(s: string): string;
        };
        const res = await g.fetch(args.src);
        if (!res.ok) return { error: `tải ảnh lỗi ${res.status}` };
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.length > args.max) return { error: "ảnh quá lớn" };
        let bin = "";
        for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        return { base64: g.btoa(bin) };
      }, { src: img.src, max: MAX_IMAGE_DOWNLOAD_BYTES });
      if (!("base64" in r) || r.base64 === undefined) throw new BotError("ui_changed", `Chưa tải được ảnh: ${r.error}`, true);
      out.push(new Uint8Array(Buffer.from(r.base64, "base64")));
    }
    return out;
  }

  /**
   * Mở lại một cuộc trò chuyện đã gửi (tool mở lại giữa chừng, spec 17.5) để theo dõi tiếp, không gửi gì.
   */
  async openChat(url: string, tab?: string): Promise<void> {
    const page = await this.page(tab);
    if (this.shouldHideWindow()) await this.setWindowState(page, "minimized");
    if (stripQuery(page.url()) !== stripQuery(url)) await page.goto(url, { waitUntil: "domcontentloaded" });
    await this.classify(page);
    if (this.shouldHideWindow()) await this.setWindowState(page, "minimized");
  }

  /**
   * Tải video mới nhất trong cuộc trò chuyện đang mở (spec 17.5 bước 6, D23). Video của Muse là thẻ `<video>`
   * nguồn `blob:`, không có nút tải: đọc thẳng trong trang bằng phiên của hồ sơ bot. Không bấm gì, không gửi gì.
   * `count`: số video kết quả trong cuộc trò chuyện (nhiều hơn 1 thì ghi chú, vẫn lấy video cuối).
   */
  async downloadVideo(tab?: string): Promise<{ data: Uint8Array; count: number }> {
    if (!this.isOpen) throw new BotError("ui_changed", "Trình duyệt bot đã đóng", true);
    const page = await this.page(tab);
    // Chạy trong trang Muse (tsconfig không có thư viện DOM nên đọc qua globalThis).
    const r = await page.evaluate(async (maxBytes: number) => {
      type Vid = { currentSrc: string; src: string; getBoundingClientRect(): { width: number; height: number }; querySelector(s: string): { src: string } | null };
      const g = globalThis as unknown as {
        document: { querySelectorAll(s: string): ArrayLike<Vid> };
        fetch(u: string): Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>;
        btoa(s: string): string;
      };
      const vids = Array.from(g.document.querySelectorAll("video")).filter((v) => {
        const box = v.getBoundingClientRect();
        return box.width > 150 || box.height > 150;
      });
      const v = vids[vids.length - 1];
      if (!v) return { error: "không thấy video trong cuộc trò chuyện", count: 0 };
      const src = v.currentSrc || v.src || v.querySelector("source")?.src || "";
      if (!src) return { error: "video chưa có nguồn", count: vids.length };
      const res = await g.fetch(src);
      if (!res.ok) return { error: `tải video lỗi ${res.status}`, count: vids.length };
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.length > maxBytes) return { error: "video quá lớn", count: vids.length };
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { base64: g.btoa(bin), count: vids.length };
    }, MAX_VIDEO_BYTES);
    if (!("base64" in r) || r.base64 === undefined) throw new BotError("ui_changed", `Chưa tải được video: ${r.error}`, true);
    return { data: new Uint8Array(Buffer.from(r.base64, "base64")), count: r.count };
  }

  private async closePrimary(): Promise<void> {
    await this.opening?.catch(() => {});
    await this.ctx?.close();
    this.ctx = undefined;
    this.openedProfileDir = undefined;
  }

  /**
   * Đóng riêng hồ sơ Chrome của một tài khoản (ví dụ khi 1 tài khoản trong nhóm chạy Luân phiên hết token
   * và các tab đang dở của nó đã tải xong, CON-242). Không đụng tới các hồ sơ tài khoản khác đang chạy.
   */
  async closeAccount(accountId: number): Promise<void> {
    const dir = this.resolveProfileDir(`acc-${accountId}-run-0`);
    const primaryDir = this.openedProfileDir ?? this.resolveProfileDir();
    for (const [t, d] of [...this.profileByTab.entries()]) {
      if (d === dir || t.startsWith(`acc-${accountId}-`)) {
        this.tabs.delete(t);
        this.sent.delete(t);
        this.profileByTab.delete(t);
      }
    }
    const extra = this.extraProfiles.get(dir);
    if (extra) {
      await extra.opening?.catch(() => {});
      await extra.ctx?.close().catch(() => {});
      this.extraProfiles.delete(dir);
      logger.info({ accountId, profileDir: dir }, "Đã đóng trình duyệt của tài khoản hết token để giải phóng RAM");
      return;
    }
    if (this.ctx && primaryDir === dir) {
      await this.closePrimary();
      logger.info({ accountId, profileDir: dir }, "Đã đóng trình duyệt chính của tài khoản hết token để giải phóng RAM");
    }
  }

  /**
   * Đóng toàn bộ các hồ sơ Chrome phụ (`extraProfiles`) đang mở khi chạy xong lô hoặc chuyển chế độ (CON-242).
   */
  async closeExtraProfiles(): Promise<void> {
    for (const e of this.extraProfiles.values()) {
      await e.opening?.catch(() => {});
      await e.ctx?.close().catch(() => {});
    }
    this.extraProfiles.clear();
  }

  async close(): Promise<void> {
    await this.closePrimary();
    await this.closeExtraProfiles();
    this.profileByTab.clear();
    this.tabs.clear();
    this.sent.clear();
  }

  /**
   * Xem trang đang ở trạng thái nào. Không mở trình duyệt nếu đang tắt.
   * `reload`: mở lại trang Muse trước khi xem (không dùng khi người dùng đang đăng nhập dở).
   */
  async check(opts: { reload?: boolean } = {}): Promise<CheckResult> {
    if (!this.ctx) return { state: "closed" };
    const page = await this.page();
    if (opts.reload || page.url() === "about:blank") await page.goto(this.o.museUrl(), { waitUntil: "domcontentloaded" });
    const state = await this.classify(page);
    const result: CheckResult = { state, url: stripQuery(page.url()) };
    if (state === "ready") {
      result.usageText = await this.readUsageOnPage(page);
    }
    if (state === "ui_changed") result.screenshot = await this.screenshot(page, "ui_changed");
    if (state !== "ready") await this.bringToFront().catch(() => {});
    else if (this.shouldHideWindow()) await this.setWindowState(page, "minimized");
    return result;
  }

  /**
   * Kiểm tra phiên đăng nhập và đọc thông tin hạn mức / % token còn lại cho một thư mục hồ sơ cụ thể (CON-221).
   * Nếu hồ sơ đó đang mở sẵn thì đọc luôn trên đó; nếu chưa mở thì mở tạm, kiểm tra rồi đóng lại để giải phóng RAM.
   */
  async checkProfile(profileDir: string): Promise<CheckResult> {
    const primaryDir = this.resolveProfileDir();
    if (this.ctx && (this.openedProfileDir ?? primaryDir) === profileDir) {
      return await this.check({ reload: false });
    }
    const extra = this.extraProfiles.get(profileDir);
    if (extra?.ctx) {
      const p = extra.ctx.pages().find((x) => !x.isClosed()) ?? (await extra.ctx.newPage());
      if (p.url() === "about:blank") await p.goto(this.o.museUrl(), { waitUntil: "domcontentloaded" });
      const state = await this.classify(p);
      const usageText = state === "ready" ? await this.readUsageOnPage(p) : undefined;
      return { state, url: stripQuery(p.url()), usageText };
    }
    let tempCtx: BrowserContext | undefined;
    try {
      tempCtx = await this.launchDir(profileDir, () => {});
      const p = tempCtx.pages().find((x) => !x.isClosed()) ?? (await tempCtx.newPage());
      await p.goto(this.o.museUrl(), { waitUntil: "domcontentloaded" });
      const state = await this.classify(p);
      const usageText = state === "ready" ? await this.readUsageOnPage(p) : undefined;
      return { state, url: stripQuery(p.url()), usageText };
    } finally {
      await tempCtx?.close().catch(() => {});
    }
  }

  /**
   * Nạp danh sách Cookie vào một hồ sơ Chrome cụ thể và kiểm tra ngay xem phiên đã đăng nhập thành công chưa (CON-253).
   * Nếu hồ sơ đó đang mở sẵn (hồ sơ chính hoặc hồ sơ phụ) thì nạp thẳng vào context đang mở và tải lại trang;
   * nếu chưa mở thì mở tạm context của hồ sơ đó để lưu cookie xuống đĩa, kiểm tra trạng thái rồi đóng lại để giải phóng RAM.
   */
  async importProfileCookies(
    profileDir: string,
    cookies: { name: string; value: string; domain: string; path: string; secure?: boolean; sameSite?: "Lax" | "None" | "Strict" }[],
  ): Promise<CheckResult> {
    const primaryDir = this.resolveProfileDir();
    if (this.ctx && (this.openedProfileDir ?? primaryDir) === profileDir) {
      await this.ctx.addCookies(cookies);
      return await this.check({ reload: true });
    }
    const extra = this.extraProfiles.get(profileDir);
    if (extra?.ctx) {
      await extra.ctx.addCookies(cookies);
      const p = extra.ctx.pages().find((x) => !x.isClosed()) ?? (await extra.ctx.newPage());
      await p.goto(this.o.museUrl(), { waitUntil: "domcontentloaded" });
      const state = await this.classify(p);
      const usageText = state === "ready" ? await this.readUsageOnPage(p) : undefined;
      return { state, url: stripQuery(p.url()), usageText };
    }
    let tempCtx: BrowserContext | undefined;
    try {
      tempCtx = await this.launchDir(profileDir, () => {});
      await tempCtx.addCookies(cookies);
      const p = tempCtx.pages().find((x) => !x.isClosed()) ?? (await tempCtx.newPage());
      await p.goto(this.o.museUrl(), { waitUntil: "domcontentloaded" });
      const state = await this.classify(p);
      const usageText = state === "ready" ? await this.readUsageOnPage(p) : undefined;
      return { state, url: stripQuery(p.url()), usageText };
    } finally {
      await tempCtx?.close().catch(() => {});
    }
  }

  /**
   * Đọc thông tin hạn mức / % token còn lại trên trang Muse (CON-221).
   * Thử đọc ngay trên mặt trang trước; nếu chưa có và thấy nút Settings thì mở nhẹ hộp Settings → Usage để đọc rồi đóng lại.
   */
  private async readUsageOnPage(page: Page): Promise<string | undefined> {
    try {
      const initialText = await bodyText(page);
      const direct = sel.extractUsageSummary(initialText);
      if (direct) return direct;

      const settingsBtn = sel.usage.settingsButton(page);
      if (await visible(settingsBtn)) {
        await settingsBtn.click({ timeout: 2000 }).catch(() => {});
        await page.waitForTimeout(300);
        const usageTab = sel.usage.usageTab(page);
        if (await visible(usageTab)) {
          await usageTab.click({ timeout: 2000 }).catch(() => {});
          await page.waitForTimeout(300);
        }
        const dialogText = await bodyText(page);
        const closeBtn = sel.usage.closeDialog(page);
        if (await visible(closeBtn)) await closeBtn.click({ timeout: 1500 }).catch(() => {});
        else await page.keyboard.press("Escape").catch(() => {});
        const fromDialog = sel.extractUsageSummary(dialogText);
        if (fromDialog) return fromDialog;
      }
    } catch {
      /* không ảnh hưởng tới kết quả kiểm tra chính */
    }
    return undefined;
  }

  /** Chờ trang hiện một trong các dấu hiệu đã biết; quá giờ thì coi là giao diện đổi. */
  private async classify(page: Page): Promise<Exclude<MuseState, "closed">> {
    const deadline = Date.now() + (this.o.loadTimeoutMs ?? 15_000);
    for (;;) {
      if (await visible(sel.chat.composer(page))) return "ready";
      if (sel.login.url.test(page.url()) || (await visible(sel.login.heading(page))) || (await visible(sel.login.identifier(page)))) {
        return "login";
      }
      if ((await sel.challenge.frame(page).count()) > 0 || sel.challenge.text.test(await bodyText(page))) return "challenge";
      if (Date.now() > deadline) return "ui_changed";
      await page.waitForTimeout(500);
    }
  }

  /**
   * Khoảng 1/3 số lần, Muse tự làm mới ô chat 1,0–1,3 giây sau khi mở cuộc trò chuyện mới, xoá cả chữ lẫn ảnh vừa điền
   * (đo trên Muse thật 06/11/2026: 3/10 lần không chờ, 0/14 lần chờ 2,5 giây). Đây là gốc của lỗi trang trắng và tin mất ảnh.
   * Chờ tải xong và ô chat đứng yên đủ lâu rồi mới điền. Quá giờ vẫn làm tiếp, bước kiểm tra trước khi bấm Gửi sẽ bắt lỗi.
   */
  private async settle(page: Page): Promise<void> {
    const timeout = this.o.settleTimeoutMs ?? 10_000;
    await page.waitForLoadState("load", { timeout }).catch(() => {});
    const deadline = Date.now() + timeout;
    do {
      const el = await sel.chat.composer(page).elementHandle({ timeout: 1000 }).catch(() => null);
      const url = page.url();
      await page.waitForTimeout(this.o.settleQuietMs ?? 3000);
      const same = el ? await el.evaluate((e) => e.isConnected).catch(() => false) : false;
      await el?.dispose().catch(() => {});
      if (same && page.url() === url) return;
    } while (Date.now() < deadline);
  }

  /** Muse đã nhận tin: tin đó phải có đủ ảnh đính kèm, không thì lượt này hỏng chắc chắn (CON-99). Muse chỉ tải ảnh lên lúc bấm Gửi. */
  private async ensureAttached(page: Page, files: string[]): Promise<void> {
    if (!files.length) return;
    const names = files.map((f) => path.basename(f));
    const deadline = Date.now() + (this.o.sentImagesTimeoutMs ?? 10_000);
    for (;;) {
      const got = await sel.chat.sentImages(page, names).catch(() => 0);
      if (got >= files.length) return;
      if (Date.now() > deadline) return await this.fail(page, "missing_images", `Tin đến Muse thiếu ảnh (${got}/${files.length} ảnh)`, true);
      await page.waitForTimeout(500);
    }
  }

  private async screenshot(page: Page, code: string): Promise<string | undefined> {
    try {
      fs.mkdirSync(this.o.screenshotDir, { recursive: true });
      const file = path.join(this.o.screenshotDir, `${new Date().toISOString().replace(/[:.]/g, "-")}-${code}.png`);
      await page.screenshot({ path: file });
      return file;
    } catch (e) {
      logger.warn({ err: e }, "Không chụp được màn hình trang Muse");
      return undefined;
    }
  }

  private async fail(page: Page, code: BotErrorCode, message: string, sent: boolean): Promise<never> {
    const shot = await this.screenshot(page, code);
    if (code === "login" || code === "challenge" || !this.shouldHideWindow()) {
      await this.setWindowState(page, "normal");
      await page.bringToFront().catch(() => {});
    }
    throw new BotError(code, message, sent, shot);
  }

  /**
   * Mở cuộc trò chuyện mới, đính kèm ảnh (nếu có, theo đúng thứ tự), dán yêu cầu, nghỉ ngắn, bấm Gửi (D7).
   * Chỉ bấm Gửi khi Muse hiện đủ số ảnh (spec 17.5 bước 3).
   * Trả về URL cuộc trò chuyện. Lỗi sau khi đã bấm Gửi luôn có `sent: true` để không ai gửi lại (D9).
   */
  async send(text: string, files: string[] = [], tab?: string): Promise<{ chatUrl: string }> {
    if (this.busy) throw new BotError("busy", "Bot đang gửi một yêu cầu khác", false);
    if (!this.isOpen) throw new BotError("closed", STATE_TEXT.closed, false);
    this.busy = true;
    let clicked = false;
    try {
      const page = await this.page(tab);
      if (this.shouldHideWindow()) await this.setWindowState(page, "minimized");
      // Tab riêng vừa mở còn trống: vào trang Muse trước.
      if (page.url() === "about:blank") await page.goto(this.o.museUrl(), { waitUntil: "domcontentloaded" });
      if (this.shouldHideWindow()) await this.setWindowState(page, "minimized");
      const before = await this.classify(page);
      if (before !== "ready") {
        if (before === "ui_changed") return await this.fail(page, before, STATE_TEXT.ui_changed, false);
        await this.setWindowState(page, "normal");
        await page.bringToFront().catch(() => {});
        throw new BotError(before, STATE_TEXT[before], false);
      }

      // Mỗi lượt một cuộc trò chuyện mới (D7): Chats → New side chat → /thread/new.
      // Ô chat hiện trước khi danh sách trò chuyện tải xong (ghi nhận 29/10/2026): chờ nút New side chat hoặc nút Chats hiện ra.
      const newSideChat = sel.chat.newSideChat(page);
      const panel = sel.chat.chatsPanel(page);
      const panelDeadline = Date.now() + (this.o.loadTimeoutMs ?? 15_000);
      while (!(await visible(newSideChat)) && !(await visible(panel)) && Date.now() < panelDeadline) await page.waitForTimeout(500);
      if (!(await visible(newSideChat)) && (await visible(panel))) await panel.click();
      try {
        await newSideChat.click({ timeout: 10_000 });
        await page.waitForURL(sel.chat.newThreadUrl, { timeout: 10_000 });
      } catch {
        return await this.fail(page, "ui_changed", "Không mở được cuộc trò chuyện mới (không thấy nút New side chat)", false);
      }
      const fresh = await this.classify(page);
      if (fresh !== "ready") return await this.fail(page, fresh, `Không mở được cuộc trò chuyện mới: ${STATE_TEXT[fresh]}`, false);
      await this.settle(page);
      const startUrl = page.url();
      const noticesBefore = noticeKinds(await bodyText(page));

      const attach = async (again = false) => {
        try {
          // Chọn lại đúng file cũ thì Chrome không báo thay đổi và Muse không nhận: xoá ô chọn file trước.
          if (again) await sel.chat.fileInput(page).setInputFiles([], { timeout: 5000 });
          await sel.chat.fileInput(page).setInputFiles(files, { timeout: 5000 });
        } catch {
          return await this.fail(page, "ui_changed", "Không thấy chỗ đính kèm ảnh của Muse", false);
        }
        const deadline = Date.now() + (this.o.attachTimeoutMs ?? 60_000);
        for (;;) {
          const got = await sel.chat.removeAttachment(page).count();
          if (got === files.length) break;
          if (got > files.length || Date.now() > deadline) {
            return await this.fail(page, "ui_changed", `Muse chỉ hiện ${got}/${files.length} ảnh đính kèm; chưa gửi`, false);
          }
          await page.waitForTimeout(500);
        }
      };
      const composer = sel.chat.composer(page);
      const sample = normalize(text).slice(0, 40);
      const hasText = async () => normalize(await composerText(composer)).includes(sample);
      const [min, max] = this.o.pauseBeforeSendMs ?? [1500, 3000];
      const fill = async () => {
        await composer.click({ timeout: 5000 });
        await composer.fill(text, { timeout: 5000 });
        if (!(await hasText())) return await this.fail(page, "ui_changed", "Không dán được yêu cầu vào ô chat Muse", false);
        await page.waitForTimeout(min + Math.random() * (max - min));
      };

      if (files.length) {
        if ((await sel.chat.removeAttachment(page).count()) > 0) {
          return await this.fail(page, "ui_changed", "Cuộc trò chuyện mới đã có sẵn ảnh đính kèm lạ; chưa gửi", false);
        }
        await attach();
      }
      await fill();

      // Ảnh còn đang tải lên thì nút Gửi có thể chưa bấm được: chờ thêm một lúc. Muse xoá mất nội dung thì điền lại (CON-98).
      const send = sel.chat.send(page);
      const attachWait = this.o.attachTimeoutMs ?? 60_000;
      const waitSend = () => Date.now() + (files.length ? attachWait : Math.min(attachWait, SEND_WAIT_NO_FILES_MS));
      let sendDeadline = waitSend();
      let refills = 0;
      let lostAt: number | undefined;
      for (;;) {
        const images = files.length ? await sel.chat.removeAttachment(page).count() : 0;
        if ((await hasText()) && images === files.length) {
          lostAt = undefined;
          if ((await visible(send)) && (await send.isEnabled().catch(() => false))) break;
          if (Date.now() >= sendDeadline) return await this.fail(page, "ui_changed", "Không thấy nút Gửi của Muse", false);
        } else if (Date.now() - (lostAt ??= Date.now()) >= LOST_CONFIRM_MS) {
          if (refills >= MAX_REFILLS) return await this.fail(page, "ui_changed", `Muse xoá nội dung ô chat, đã điền lại ${MAX_REFILLS} lần; chưa gửi`, false);
          // Chỉ còn một phần ảnh thì không đính kèm thêm kẻo trùng: để hàng đợi thay tab.
          if (images > 0 && images !== files.length) return await this.fail(page, "ui_changed", `Muse chỉ còn ${images}/${files.length} ảnh đính kèm; chưa gửi`, false);
          refills++;
          logger.warn({ refills, images, want: files.length }, "Muse xoá nội dung ô chat trước khi gửi; điền lại");
          if (images === 0 && files.length) await attach(true);
          await fill();
          sendDeadline = waitSend();
          lostAt = undefined;
          continue;
        }
        await page.waitForTimeout(500);
      }
      clicked = true;
      await send.click();
      if (this.shouldHideWindow()) await this.setWindowState(page, "minimized");
      logger.info({ url: stripQuery(startUrl) }, "Đã bấm Gửi trên Muse");
      this.sent.set(tab ?? "", { text, noticesBefore });

      // Từ đây yêu cầu có thể đã tới Muse: mọi lỗi đều sent=true.
      const deadline = Date.now() + (this.o.confirmTimeoutMs ?? 30_000);
      for (;;) {
        const body = await bodyText(page);
        // Bỏ chính yêu cầu vừa gửi ra khỏi chữ trên trang trước khi dò thông báo.
        const fresh = noticeKinds(normalize(body).replace(normalize(text), " ")).filter((k) => !noticesBefore.includes(k));
        if (fresh.includes("quota")) return await this.fail(page, "quota", "Muse báo hết lượt", true);
        if (fresh.includes("rejected")) return await this.fail(page, "rejected", "Muse từ chối yêu cầu", true);
        if (fresh.includes("error")) return await this.fail(page, "muse_error", "Muse báo lỗi sau khi gửi", true);
        const url = page.url();
        const composerEmpty = normalize(await composerText(composer)) === "";
        if (url !== startUrl && sel.chat.threadUrl.test(url)) {
          await this.ensureAttached(page, files);
          return { chatUrl: url };
        }
        // Ô chat đã trống và yêu cầu hiện trong khung trò chuyện: Muse đã nhận.
        if (composerEmpty && normalize(body).includes(normalize(text).slice(0, 60))) {
          await this.ensureAttached(page, files);
          // Muse đổi /thread/new → /thread/<id> chậm hơn một chút (có lúc hơn 15 giây, ghi nhận 29/10/2026); chờ để lưu
          // đúng link. Vẫn chưa đổi thì trả rỗng: hàng đợi lấy link sau, trong lúc chờ video (không bao giờ lưu /thread/new).
          await page.waitForURL(sel.chat.threadUrl, { timeout: 45_000 }).catch(() => {});
          return { chatUrl: sel.chat.isThreadUrl(page.url()) ? page.url() : "" };
        }
        if (Date.now() > deadline) {
          return await this.fail(page, "send_unconfirmed", "Đã bấm Gửi nhưng không chắc Muse đã nhận yêu cầu", true);
        }
        await page.waitForTimeout(500);
      }
    } catch (e) {
      // Lỗi bất ngờ trước khi bấm Gửi (trang đóng, tải lỗi…): chắc chắn Muse chưa nhận gì.
      if (e instanceof BotError || clicked) throw e;
      throw new BotError("ui_changed", `Lỗi trước khi gửi: ${e instanceof Error ? e.message : String(e)}`, false);
    } finally {
      this.busy = false;
    }
  }
}

async function visible(l: { isVisible(): Promise<boolean> }): Promise<boolean> {
  return l.isVisible().catch(() => false);
}

/** Chữ trong ô chat, dù là ô nhập (value) hay vùng soạn thảo (contenteditable). */
async function composerText(l: Locator): Promise<string> {
  return l
    .evaluate(
      (el) => {
        const e = el as unknown as { value?: unknown; innerText: string };
        return typeof e.value === "string" ? e.value : e.innerText;
      },
      undefined,
      { timeout: 2000 },
    )
    .catch(() => "");
}

async function bodyText(page: Page): Promise<string> {
  return page.locator("body").innerText({ timeout: 2000 }).catch(() => "");
}

function normalize(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export type NoticeKind = "quota" | "rejected" | "error" | "videoMissing" | "asking";

export interface WatchResult {
  closed: boolean;
  /** Trang đăng nhập hoặc kiểm tra bảo mật. */
  login: boolean;
  /** Muse đang chờ người dùng duyệt một thao tác. */
  approval: boolean;
  notice?: NoticeKind;
  /** Số video kết quả trong khung chat của trang đang mở (Bảng mới, spec 17.5 bước 5). */
  videos?: number;
  /** Ảnh lớn trong khung chat theo thứ tự trên trang (Bảng ảnh, CON-77). */
  images?: { src: string; ready: boolean }[];
  /** Địa chỉ trang đang mở (để lấy link cuộc trò chuyện khi Muse đổi /thread/new chậm). */
  url?: string;
}

function noticeKinds(body: string): NoticeKind[] {
  return (["quota", "rejected", "error", "videoMissing", "asking"] as const).filter((k) => sel.notices[k].test(body));
}
