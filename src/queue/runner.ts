import fs from "node:fs";
import { addFiles as addAnhFiles, getRow as getAnhRow } from "../anh/rows.js";
import type { AnhSnapshot } from "../anh/run.js";
import { addDraftFiles, chosenFile, draftFiles, draftImageArrived, getDraft, insertNvRuns, NV_KIND_TEXT, type NvSnapshot } from "../anh/taoNhanVat.js";
import { formatBytes, type BangFiles } from "../bang/files.js";
import { getRow, queueHook, setHookError, setHookVideo, setRowVideo } from "../bang/rows.js";
import { HOOK_PHASE } from "../bang/run.js";
import { BotError, type WatchResult } from "../bot/museBot.js";
import { chat as chatSel } from "../bot/museSelectors.js";
import {
  findNextAvailableAccount,
  getActiveMuseAccount,
  listMuseAccounts,
  listReadyMuseAccounts,
  setAccountQuotaExhausted,
  setAccountReady,
  setActiveMuseAccount,
  type MuseAccount,
} from "../db/accounts.js";
import type { DB } from "../db/index.js";
import { getDailyQuota, getImageQuota } from "../db/quota.js";
import { logRunEvent, moveRun } from "../db/runs.js";
import { getSettings, setMuseReady } from "../db/settings.js";
import { getSheetConfig, type SheetConfig } from "../db/sheetConfigs.js";
import { toolWrittenCells } from "../db/sheetEdits.js";
import { columnIndex } from "../google/a1.js";
import { parseDriveLink, type DriveClient } from "../google/drive.js";
import { GoogleApiError } from "../google/http.js";
import type { Grid, SheetsClient } from "../google/sheets.js";
import { diffSnapshots, unexpectedChanges } from "../google/snapshot.js";
import { logger } from "../logger.js";
import { isRunningStatus, STATUS_RUNNING } from "../scan/labels.js";

// Hàng đợi chạy lô (spec F5, §7, D7, D9, D11, D12, D13, D28). Mỗi lúc chỉ một lô chạy. Lô theo sheet chạy tuần tự;
// lô của Bảng gửi lần lượt từng dòng và chờ tối đa N video cùng lúc, mỗi dòng một tab riêng (D28).

/** Phần của bot mà hàng đợi dùng (MuseBot thật hoặc bản giả trong test). */
export interface MuseDriver {
  readonly isOpen: boolean;
  open(opts?: { interactive?: boolean }): Promise<void>;
  minimizeWindow?(): Promise<void>;
  /**
   * `files`: ảnh đính kèm theo đúng thứ tự (Bảng mới); bot chỉ bấm Gửi khi Muse hiện đủ ảnh.
   * `tab`: tab riêng của lượt (Bảng, D28); không có = trang làm việc chung (lô theo sheet).
   */
  send(text: string, files?: string[], tab?: string): Promise<{ chatUrl: string }>;
  watch(tab?: string): Promise<WatchResult>;
  /** Mở lại cuộc trò chuyện đã gửi để theo dõi tiếp (không gửi gì). */
  openChat(url: string, tab?: string): Promise<void>;
  /** Tải video mới nhất trong cuộc trò chuyện đang mở (Bảng mới, spec 17.5 bước 6). */
  downloadVideo(tab?: string): Promise<{ data: Uint8Array; count: number }>;
  /** Đóng tab riêng của một lượt đã xong. */
  closeTab?(tab: string): Promise<void>;
  bringToFront(): Promise<void>;
  /** Đóng cả cửa sổ bot (Huỷ lô, CON-90). Việc đang làm dở trên Muse báo lỗi ngay. */
  close?(): Promise<void>;
  /** Đóng riêng trình duyệt của một tài khoản khi tài khoản đó hết token trong chế độ Luân phiên (CON-242). */
  closeAccount?(accountId: number): Promise<void>;
  /** Đóng các hồ sơ Chrome phụ mở thêm khi chạy Luân phiên sau khi lô đã hoàn tất (CON-242). */
  closeExtraProfiles?(): Promise<void>;
  /**
   * Gửi thêm một tin trong cuộc trò chuyện đang mở ở tab: Bảng ảnh xin ảnh quay lưng (D33); Bảng video nhờ chèn hook,
   * `clips` = clip hook mẫu đính kèm (CON-137).
   */
  reply?(text: string, tab: string, clips?: string[]): Promise<void>;
  /** Bảng ảnh: tải các ảnh lớn trong cuộc trò chuyện từ vị trí `from` trở đi. */
  downloadImages?(tab: string, from: number): Promise<Uint8Array[]>;
}

/** Bảng video tự chạy lại dòng lỗi (CON-91): tổng số lần chạy của một dòng; số dòng khác nhau lỗi liên tiếp thì tạm dừng lô. */
export const MAX_ATTEMPTS = 3;
/** Chưa bấm Gửi mà tab hỏng (Muse trắng trang): đóng tab, mở tab mới, tối đa chừng này tab cho một lần gửi (CON-98). */
export const MAX_SEND_TABS = 3;
/** Muse hỏi lại thay vì tạo video: tự trả lời thúc giục ngay trong cuộc trò chuyện tối đa chừng này lần trước khi coi là thất bại (CON-219). */
export const MAX_NUDGES = 2;
export const NUDGE_PROMPT = "Được, hãy làm ngay theo đúng yêu cầu trên, không cần hỏi lại.";
const MAX_FAILED_ROWS = 3;

export type PauseReason = "muse_down" | "user" | "login" | "ui" | "quota" | "limit" | "image_limit" | "row_shift" | "other_cells" | "google" | "restart";

export const PAUSE_TEXT: Record<PauseReason, string> = {
  muse_down: `Muse lỗi liên tiếp ở ${MAX_FAILED_ROWS} dòng khác nhau, nhiều khả năng Muse đang lỗi chung. Mở Muse kiểm tra rồi bấm Tiếp tục; dòng chờ chạy lại sẽ chạy lại, dòng đã ra Cần xem thì tạo lại sau.`,
  user: "Bạn đã bấm Tạm dừng.",
  login: "Cần đăng nhập lại Muse. Đăng nhập (hoặc vượt bước kiểm tra bảo mật) trong cửa sổ bot rồi bấm Tiếp tục.",
  ui: "Bot chưa gửi được cho Muse: Muse trắng trang, không thấy ô chat hoặc nút Gửi (hoặc trình duyệt bot bị tắt). Xem lý do và ảnh chụp trong Nhật ký rồi bấm Tiếp tục.",
  quota: "Muse hết lượt / hết token. Khi Muse có lượt trở lại, bấm Tiếp tục.",
  limit: "Đã đủ video trong ngày (giới hạn ở Cài đặt, D13). Ngày mai bấm Tiếp tục.",
  image_limit: "Đã đủ ảnh trong ngày (giới hạn ảnh ở Cài đặt). Ngày mai bấm Tiếp tục.",
  row_shift: "Một dòng trong sheet đã bị đổi so với lúc tạo lô (lệch dòng). Kiểm tra sheet rồi bấm Tiếp tục.",
  other_cells: "Muse sửa nhầm ô: có ô khác trong sheet bị đổi trong lúc chạy. Kiểm tra sheet rồi bấm Tiếp tục.",
  google: "Không đọc hoặc ghi được Google Sheet. Kiểm tra mạng / quyền chia sẻ rồi bấm Tiếp tục.",
  restart: "Tool vừa mở lại sau khi bị tắt giữa chừng. Bấm Tiếp tục để chạy các dòng còn lại.",
};

/** Câu ngắn cho dải báo trên đầu trang và trang Lịch sử lô. */
export const PAUSE_SHORT: Record<PauseReason, string> = {
  muse_down: "Muse lỗi liên tiếp ở nhiều dòng",
  user: "Bạn đã bấm Tạm dừng",
  login: "Cần đăng nhập lại Muse",
  ui: "Bot chưa gửi được cho Muse",
  quota: "Muse hết lượt / hết token",
  limit: "Đã đủ video trong ngày",
  image_limit: "Đã đủ ảnh trong ngày",
  row_shift: "Lệch dòng trong sheet",
  other_cells: "Muse sửa nhầm ô",
  google: "Lỗi Google Sheet",
  restart: "Tool vừa mở lại",
};

/** Ghi vào ô Trạng thái (D11). */
export const STATUS = {
  running: STATUS_RUNNING,
  done: "Xong",
  timeout: "Cần xem: quá thời gian",
  badLink: "Cần xem: link không hợp lệ",
  otherCells: (cells: string[]) => `Cần xem: Muse sửa ô khác (${cells.join(", ")})`,
  failed: (why: string) => `Lỗi: ${why}`,
};

export interface RunnerOptions {
  /** Chu kỳ đọc ô Video (mặc định 20 giây). */
  pollMs?: number;
  /** Độ dài một phút / một giây: test thu nhỏ để chạy nhanh. */
  minuteMs?: number;
  secondMs?: number;
  random?: () => number;
  /** Ảnh của Bảng mới trên máy (CON-52); character sheet và ảnh Muse tạo của Bảng ảnh (CON-77). */
  bangFiles?: Pick<
    BangFiles,
    "imagePath" | "saveVideo" | "removeAny" | "nhanVatPath" | "saveAnhTao" | "saveNvTao" | "nvTaoPath" | "saveNhanVat" | "clipPath" | "videoPath" | "saveHookVideo"
  >;
}

interface RunRow {
  id: number;
  batchId: number;
  rowNumber: number;
  state: string;
  inputSnapshot: string;
  requestText: string;
  overwrite: number;
  sentAt: string | null;
  tabSnapshot: string | null;
  museChatUrl: string | null;
  /** Tin nhờ Muse chèn hook (CON-137); null = lô không thêm hook. */
  hookText?: string | null;
  /**
   * Bảng ảnh (CON-77): 'front' | 'back' (đang làm ảnh quay lưng); số ảnh trong cuộc trò chuyện ngay sau lần gửi gần nhất.
   * Bảng video (CON-137): 'hook' = đang nhờ Muse chèn hook; anhBaseline = số video trong cuộc trò chuyện ngay trước tin chèn hook.
   */
  anhPhase?: string | null;
  anhBaseline?: number | null;
  /** Bảng video (CON-91): lần chạy hiện tại và số lần đã gửi Muse ở các lần thất bại trước. */
  attempt?: number;
  extraSends?: number;
  extraSentAt?: string | null;
  /** Tạo nhân vật (CON-81): số bản nháp; null = không phải lượt tạo nhân vật. */
  nvDraftId?: number | null;
  accountId?: number | null;
  accountName?: string | null;
}

interface BatchRow {
  id: number;
  spreadsheetId: string;
  tab: string;
  driveFolderId: string;
  status: string;
  pauseReason: string | null;
  /** 'sheet' (Bảng theo sheet) hoặc 'bang' (Bảng mới, CON-52). */
  source: string;
}

/** Lượt của Bảng mới (spec 17.5): ảnh đính kèm (tên file, đúng thứ tự) và prompt lúc bấm Tạo video. */
export interface BangSnapshot {
  attachments: string[];
  prompt: string;
  /** Clip hook mẫu gửi kèm tin chèn hook (CON-137); không có = không thêm hook. */
  hookClip?: string;
}

/** Cách chạy một lượt của lô theo sheet (F5). */
interface Flow {
  process(run: RunRow): Promise<Outcome>;
  /** Lượt đã gửi trước khi tool tắt: chỉ theo dõi tiếp, không gửi lại (D9). */
  resume(run: RunRow): Promise<Outcome>;
}

/** Một dòng của Bảng đã gửi Muse và đang chờ video trong tab riêng (D28). */
interface Inflight {
  run: RunRow;
  tab: string;
  accountId: number;
  deadline: number;
  approval: boolean;
  loginNoted: boolean;
  /** Bảng video: lúc bắt đầu thấy Muse hỏi lại (CON-91) và số lần đã tự trả lời thúc giục (CON-219). */
  askingSince?: number;
  nudges?: number;
  /** Bảng ảnh: danh sách ảnh mới thấy ở lần xem trước; giống hệt lần này thì coi như Muse đã tạo xong (không còn đổi). */
  seen?: string;
}

/** Kết quả một lần xem tab của một dòng đang chờ. */
interface PollOutcome {
  /** Dòng đã xong (tải xong, Cần xem, lỗi): bỏ khỏi danh sách đang chờ, đóng tab. */
  finished: boolean;
  /** Ngừng gửi dòng mới (Muse hết lượt). */
  pause?: PauseReason;
  /** Bảng video: lần này thất bại (CON-91). */
  failed?: boolean;
  /** Bảng video: video đã về. */
  ok?: boolean;
}

/** Kết quả gửi một dòng mới. */
interface SendOutcome {
  pause?: PauseReason;
  sent?: boolean;
  inflight?: Inflight;
  /** Bảng video: lần này thất bại (CON-91). */
  failed?: boolean;
}

interface InputSnapshot {
  image: string;
  /** Không có ở lượt tạo trước v1.1.0 (CON-46): khi đó bỏ qua việc so ảnh áo. */
  shirt?: string;
  prompt: string;
  video: string;
  status: string;
}

interface Outcome {
  pause?: PauseReason;
  /** Lượt này đã gửi Muse (để nghỉ trước lượt sau). */
  sent?: boolean;
}

/** Lượt đã gửi (hoặc đang gửi) Muse, chưa có kết quả. */
const SENT_STATES = ["sending", "waiting", "verifying", "downloading"];

export class BatchRunner {
  private active?: {
    batchId: number;
    /** "watch": tool vừa mở lại, chỉ chờ nốt các dòng đã gửi; "full": chạy cả các dòng còn lại. */
    mode: "full" | "watch";
    pauseRequested: boolean;
    cancelRequested: boolean;
    wake?: () => void;
    promise: Promise<void>;
  };
  /** Thông báo đang diễn ra của lô (ví dụ Muse đang chờ duyệt), hiện trên trang lô. */
  readonly notices = new Map<number, string>();

  constructor(
    private readonly db: DB,
    private readonly sheets: SheetsClient | undefined,
    private readonly drive: DriveClient | undefined,
    private readonly bot: MuseDriver,
    private readonly o: RunnerOptions = {},
  ) {}

  /** Google chỉ cần cho lô theo sheet; lô của Bảng mới chạy được khi chưa nạp khoá. */
  private get gs(): SheetsClient {
    if (!this.sheets) throw new Error("Chưa nạp khoá Google");
    return this.sheets;
  }

  private get gd(): DriveClient {
    if (!this.drive) throw new Error("Chưa nạp khoá Google");
    return this.drive;
  }

  get runningBatchId(): number | undefined {
    return this.active?.batchId;
  }

  /** Chờ lô đang chạy dừng hẳn (dùng trong test và khi tắt tool). */
  async idle(): Promise<void> {
    await this.active?.promise;
  }

  /** Bắt đầu hoặc Tiếp tục một lô. Lượt đã gửi Muse không bao giờ được gửi lại (D9). */
  start(batchId: number): { ok: true } | { ok: false; message: string } {
    const b = this.batch(batchId);
    // Tool vừa mở lại và đang chờ nốt video đã gửi của chính lô này (Bảng): Tiếp tục thì gửi luôn các dòng còn lại.
    const upgrade = this.active?.batchId === batchId && this.active.mode === "watch" && isTabbed(b?.source) && b?.status === "paused";
    if (this.active && !upgrade) return { ok: false, message: `Đang chạy lô #${this.active.batchId}. Mỗi lúc chỉ chạy một lô.` };
    if (!b) return { ok: false, message: "Không có lô này." };
    if (b.status !== "queued" && b.status !== "paused") return { ok: false, message: "Lô này không ở trạng thái chờ chạy hoặc tạm dừng." };
    this.db.transaction(() => {
      for (const r of this.runs(batchId, ["paused_login", "paused_ui", "paused_limit"])) {
        moveRun(this.db, r.id, r.state, "queued", "Tiếp tục: xếp lại hàng đợi (lượt này chưa gửi Muse)", { sentAt: null });
      }
      for (const r of this.runs(batchId, ["paused_quota"])) {
        moveRun(this.db, r.id, r.state, "failed", "Đã gửi Muse nhưng Muse báo hết lượt; không gửi lại (D9)", { doneAt: new Date().toISOString() });
      }
      this.setBatch(batchId, "running", null);
    })();
    if (upgrade) {
      this.active!.mode = "full";
      this.active!.pauseRequested = false;
      this.active!.wake?.();
    } else this.launch(batchId, "full");
    return { ok: true };
  }

  /** Tạm dừng: lượt đang chờ Muse vẫn được theo dõi cho xong, chỉ không sang dòng sau. */
  pause(batchId: number): boolean {
    if (this.active?.batchId !== batchId) return false;
    this.active.pauseRequested = true;
    this.active.wake?.();
    return true;
  }

  /**
   * Huỷ lô (F6, CON-90). Lô chạy bằng tab (Bảng, Bảng ảnh, nhân vật): đóng cửa sổ bot, dừng ngay kể cả khi đang gửi; dòng
   * chưa gửi thành Đã huỷ, dòng đã gửi thành Cần xem, không gửi lại (D9). Muốn chờ tải nốt thì bấm Tạm dừng.
   * Lô theo sheet: dừng trước dòng kế tiếp, dòng đang chờ vẫn được theo dõi cho xong.
   */
  cancel(batchId: number): { ok: true; immediate: boolean } | { ok: false; message: string } {
    if (this.active?.batchId === batchId) {
      this.active.cancelRequested = true;
      this.active.wake?.();
      if (isTabbed(this.batch(batchId)?.source)) this.closeBot();
      return { ok: true, immediate: false };
    }
    const b = this.batch(batchId);
    if (!b || (b.status !== "queued" && b.status !== "paused")) return { ok: false, message: "Lô này không ở trạng thái huỷ được." };
    this.finishCancel(batchId);
    if (isTabbed(b.source) && !this.active) this.closeBot();
    return { ok: true, immediate: true };
  }

  private closeBot(): Promise<void> {
    return (this.bot.close?.() ?? Promise.resolve()).catch((e) => logger.warn({ err: e }, "Không đóng được cửa sổ bot"));
  }

  /** Đã bấm Huỷ lô: việc đang dở trên Muse không làm tiếp. */
  private canceling(): boolean {
    return !!this.active?.cancelRequested;
  }

  private finishCancel(batchId: number): void {
    this.db.transaction(() => {
      for (const r of this.runs(batchId, ["queued", "paused_login", "paused_ui", "paused_limit"])) {
        moveRun(this.db, r.id, r.state, "canceled", "Huỷ lô: dòng này chưa gửi Muse", { sentAt: null, doneAt: now() });
      }
      for (const r of this.runs(batchId, ["paused_quota"])) {
        moveRun(this.db, r.id, r.state, "failed", "Huỷ lô: đã gửi Muse nhưng Muse báo hết lượt", { doneAt: now() });
      }
      // Dòng đang kiểm tra (chưa gửi Muse) → Đã huỷ.
      for (const r of this.runs(batchId, ["checking_row"])) {
        moveRun(this.db, r.id, r.state, "canceled", "Huỷ lô: dòng này chưa gửi Muse", { sentAt: null, doneAt: now() });
      }
      // Dòng đã gửi Muse mà lô không còn chạy (huỷ lúc đang tạm dừng): Cần xem, không gửi lại (D9). Trước 2.3.1 các dòng
      // này giữ trạng thái đang chờ mãi và chặn cập nhật phiên bản (CON-79).
      this.markOrphans(batchId, "Huỷ lô khi dòng đã gửi Muse và đang chờ: mở cuộc trò chuyện Muse để xem; không gửi lại (D9)");
      this.setBatch(batchId, "canceled", null);
    })();
  }

  /**
   * Khi tool mở lại: lô đang chạy chuyển Tạm dừng; lượt đã gửi được theo dõi tiếp thêm một chu kỳ chờ,
   * không gửi lại (§7, §12.10). Các dòng sau chờ người dùng bấm Tiếp tục.
   */
  recover(): void {
    // Dòng kẹt ở trạng thái đang gửi / đang chờ trong lô đã huỷ hoặc đã xong (lỗi trước 2.3.1, CON-79).
    const stuck = this.db
      .prepare(
        `SELECT DISTINCT r.batchId FROM runs r JOIN batches b ON b.id = r.batchId
         WHERE b.status IN ('canceled', 'done') AND r.state IN (${SENT_STATES.map(() => "?").join(", ")})`,
      )
      .all(...SENT_STATES) as { batchId: number }[];
    for (const { batchId } of stuck) {
      this.markOrphans(batchId, "Tool mở lại: lô đã kết thúc mà dòng này vẫn đang chờ Muse; mở cuộc trò chuyện Muse để xem, không gửi lại (D9)");
      logger.warn({ batchId }, "Đã gỡ dòng kẹt trong lô đã kết thúc");
    }
    const batches = this.db.prepare("SELECT id FROM batches WHERE status = 'running' ORDER BY id").all() as { id: number }[];
    for (const { id } of batches) {
      for (const r of this.runs(id, ["checking_row"])) {
        moveRun(this.db, r.id, r.state, "queued", "Tool mở lại: lượt chưa gửi Muse, xếp lại hàng đợi");
      }
      this.setBatch(id, "paused", "restart");
      const sent = this.runs(id, ["sending", "waiting", "verifying", "downloading"]);
      if (sent.length && !this.active) this.launch(id, "watch");
      logger.info({ batchId: id, inflight: sent.map((r) => r.rowNumber) }, "Khôi phục lô sau khi tool mở lại");
    }
  }

  private launch(batchId: number, mode: "full" | "watch") {
    const active = { batchId, mode, pauseRequested: false, cancelRequested: false, wake: undefined as (() => void) | undefined, promise: Promise.resolve() };
    this.active = active;
    active.promise = this.loop(batchId, mode)
      .catch((e) => {
        logger.error({ err: e, batchId }, "Hàng đợi dừng vì lỗi không lường trước");
        this.setBatch(batchId, "paused", "google");
      })
      .finally(async () => {
        if (active.cancelRequested) {
          this.finishCancel(batchId);
          // Đóng lần nữa: bấm Huỷ đúng lúc bot đang mở lại cửa sổ.
          if (isTabbed(this.batch(batchId)?.source)) await this.closeBot();
        }
        this.active = undefined;
        this.notices.delete(batchId);
      });
  }

  /** Tạm dừng hoặc Huỷ đã được bấm (huỷ được hoàn tất khi vòng lặp dừng). */
  private stopRequested(): boolean {
    return !!(this.active?.pauseRequested || this.active?.cancelRequested);
  }

  private flowFor(batch: BatchRow): Flow | { pause: PauseReason } {
    const cfg = getSheetConfig(this.db, batch.spreadsheetId, batch.tab);
    if (!cfg || !this.sheets || !this.drive) return { pause: "google" };
    return {
      process: (r) => this.processRun(r, cfg, batch),
      resume: (r) => {
        if (r.state !== "waiting") moveRun(this.db, r.id, r.state, "waiting", "Tool mở lại: theo dõi tiếp ô Video, không gửi lại (D9)");
        else logRunEvent(this.db, r.id, "waiting", "Tool mở lại: theo dõi tiếp ô Video, không gửi lại (D9)");
        return this.watchAndVerify(r, cfg, batch, Date.now() + this.timeoutMs());
      },
    };
  }

  private async loop(batchId: number, mode: "full" | "watch"): Promise<void> {
    const batch = this.batch(batchId)!;
    if (isTabbed(batch.source)) return this.loopBang(batch);
    const flow = this.flowFor(batch);
    if ("pause" in flow) return this.setBatch(batchId, "paused", flow.pause);

    // Lượt đã gửi trước khi tool tắt: chỉ theo dõi tiếp, một chu kỳ chờ tính từ bây giờ.
    for (const r of this.runs(batchId, ["sending", "waiting", "verifying", "downloading"])) {
      const out = await flow.resume(r);
      if (out.pause) return this.setBatch(batchId, "paused", out.pause);
    }
    if (mode === "watch") return;

    if (!this.bot.isOpen) await this.bot.open({ interactive: false });
    else await this.bot.minimizeWindow?.();
    let previousSent = false;
    for (;;) {
      if (this.stopRequested()) return this.setBatch(batchId, "paused", "user");
      const next = this.runs(batchId, ["queued"])[0];
      if (!next) return this.setBatch(batchId, "done", null);
      if (previousSent) {
        // Nghỉ ngẫu nhiên giữa hai lượt (D7).
        await this.sleep(this.pauseMs());
        if (this.stopRequested()) return this.setBatch(batchId, "paused", "user");
      }
      const out = await flow.process(next);
      if (out.pause) return this.setBatch(batchId, "paused", out.pause);
      previousSent = !!out.sent;
    }
  }

  /** F5 bước 1–4 rồi theo dõi + kiểm tra. */
  private async processRun(run: RunRow, cfg: SheetConfig, batch: BatchRow): Promise<Outcome> {
    const snap = JSON.parse(run.inputSnapshot) as InputSnapshot;

    if (getDailyQuota(this.db).remaining <= 0) {
      moveRun(this.db, run.id, "queued", "paused_limit", "Đủ giới hạn video hôm nay (D13)");
      return { pause: "limit" };
    }

    // Bước 1: đọc lại dòng N.
    moveRun(this.db, run.id, "queued", "checking_row", "Đọc lại dòng trong sheet");
    let current: InputSnapshot;
    try {
      current = pick(await this.gs.readRow(cfg.spreadsheetId, cfg.tab, run.rowNumber), cfg);
    } catch (e) {
      moveRun(this.db, run.id, "checking_row", "queued", `Không đọc được sheet: ${errText(e)}`);
      return { pause: "google" };
    }
    const shirtChanged = snap.shirt !== undefined && current.shirt !== snap.shirt;
    if (current.image !== snap.image || current.prompt !== snap.prompt || shirtChanged) {
      // Không ghi sheet: dòng N giờ có thể là của sản phẩm khác.
      moveRun(this.db, run.id, "checking_row", "needs_review", "Ảnh, ảnh áo hoặc prompt dòng này khác lúc tạo lô (lệch dòng)", {
        error: "lệch dòng",
        doneAt: now(),
      });
      return { pause: "row_shift" };
    }
    if (current.video && (!run.overwrite || current.video !== snap.video)) {
      moveRun(this.db, run.id, "checking_row", "skipped_has_video", "Ô Video đã có link nên bỏ qua, không gửi Muse", { doneAt: now() });
      return {};
    }
    if (isRunningStatus(current.status)) {
      moveRun(this.db, run.id, "checking_row", "needs_review", "Ô Trạng thái đang là Đang chạy (có thể chạy ở nơi khác); bỏ qua", {
        error: "dòng đang chạy ở nơi khác",
        doneAt: now(),
      });
      return {};
    }

    // Bước 2: chụp toàn tab. Bước 3: ghi Đang chạy.
    let before: Grid;
    try {
      before = await this.gs.readTab(cfg.spreadsheetId, cfg.tab, "FORMULA");
      await this.gs.writeStatus(cfg, run.rowNumber, STATUS.running);
    } catch (e) {
      moveRun(this.db, run.id, "checking_row", "queued", `Không chụp / ghi được sheet: ${errText(e)}`);
      return { pause: "google" };
    }

    // Bước 4: sentAt ghi trước khi bấm Gửi.
    const sentAt = now();
    const acc = getActiveMuseAccount(this.db);
    moveRun(this.db, run.id, "checking_row", "sending", `Gửi yêu cầu cho Muse (${acc.name}, cuộc trò chuyện mới)`, {
      sentAt,
      tabSnapshot: JSON.stringify(before),
      accountId: acc.id,
      accountName: acc.name,
    });
    const sentRun = { ...run, sentAt, tabSnapshot: JSON.stringify(before) };
    try {
      const { chatUrl } = await this.bot.send(run.requestText);
      moveRun(this.db, run.id, "sending", "waiting", "Đã gửi Muse, theo dõi ô Video", { museChatUrl: chatUrl });
      setMuseReady(this.db, now());
      setAccountQuotaExhausted(this.db, null, acc.id);
    } catch (e) {
      const err = e instanceof BotError ? e : new BotError("send_unconfirmed", `Lỗi khi gửi: ${errText(e)}`, true);
      if (!err.sent) {
        // Chưa gửi: trả ô Trạng thái như cũ, không tính vào giới hạn ngày.
        await this.writeStatusSafe(cfg, run, snap.status);
        const to = err.code === "login" || err.code === "challenge" ? "paused_login" : "paused_ui";
        moveRun(this.db, run.id, "sending", to, `Chưa gửi: ${err.message}`, { sentAt: null }, err.screenshot);
        if (to === "paused_login") setMuseReady(this.db, null);
        await this.bot.bringToFront();
        return { pause: to === "paused_login" ? "login" : "ui" };
      }
      if (err.code === "quota") {
        setAccountQuotaExhausted(this.db, now(), acc.id);
        const switched = await this.switchOnQuota(acc);
        if (switched) {
          await this.writeStatusSafe(cfg, run, snap.status);
          this.requeueQuotaRun(run, "sending", err.message, acc.name, switched.name, err.screenshot);
          return { sent: true };
        }
        moveRun(this.db, run.id, "sending", "paused_quota", err.message, { error: "Muse hết lượt" }, err.screenshot);
        await this.writeStatusSafe(cfg, run, STATUS.failed("Muse hết lượt"));
        return { pause: "quota", sent: true };
      }
      if (err.code === "rejected" || err.code === "muse_error") {
        moveRun(this.db, run.id, "sending", "failed", err.message, { error: err.message, doneAt: now() }, err.screenshot);
        await this.writeStatusSafe(cfg, run, STATUS.failed(err.message));
        return { sent: true };
      }
      // Không chắc Muse đã nhận: không gửi lại, vẫn theo dõi ô Video đến hết giờ.
      moveRun(this.db, run.id, "sending", "waiting", `${err.message}. Không gửi lại; vẫn theo dõi ô Video`, {}, err.screenshot);
    }
    const deadline = Date.now() + this.timeoutMs();
    return { ...(await this.watchAndVerify(sentRun, cfg, batch, deadline)), sent: true };
  }

  /** F5 bước 5–7: theo dõi ô Video mỗi chu kỳ, rồi kiểm tra D12 và so bản chụp. */
  private async watchAndVerify(run: RunRow, cfg: SheetConfig, batch: BatchRow, deadline: number): Promise<Outcome> {
    const snap = JSON.parse(run.inputSnapshot) as InputSnapshot;
    let video = "";
    let waitingApproval = false;
    let loginNoted = false;
    try {
      for (;;) {
        try {
          const cur = pick(await this.gs.readRow(cfg.spreadsheetId, cfg.tab, run.rowNumber), cfg);
          if (cur.video && (!run.overwrite || cur.video !== snap.video)) {
            video = cur.video;
            break;
          }
        } catch (e) {
          logger.warn({ err: e, runId: run.id }, "Không đọc được ô Video, thử lại chu kỳ sau");
        }
        if (Date.now() >= deadline) {
          moveRun(this.db, run.id, "waiting", "needs_review", "Quá thời gian chờ mà ô Video chưa có link; không gửi lại (D9)", {
            error: "quá thời gian",
            doneAt: now(),
          });
          await this.writeStatusSafe(cfg, run, STATUS.timeout);
          return {};
        }
        const w = await this.bot.watch().catch(() => ({ closed: true, login: false, approval: false }) as WatchResult);
        if (w.approval !== waitingApproval) {
          waitingApproval = w.approval;
          if (w.approval) {
            this.notices.set(batch.id, `Muse đang chờ bạn duyệt (dòng ${run.rowNumber}). Mở cửa sổ bot và bấm duyệt trong Muse; bot không tự bấm.`);
            logRunEvent(this.db, run.id, "waiting", "Muse đang chờ người dùng duyệt một thao tác");
            await this.bot.bringToFront();
          } else this.notices.delete(batch.id);
        }
        if (w.login && !loginNoted) {
          loginNoted = true;
          logRunEvent(this.db, run.id, "waiting", "Trang Muse đang hiện đăng nhập / kiểm tra bảo mật; vẫn theo dõi ô Video");
        }
        if (w.notice === "quota") {
          const acc = getActiveMuseAccount(this.db);
          setAccountQuotaExhausted(this.db, now(), acc.id);
          const switched = await this.switchOnQuota(acc);
          if (switched) {
            await this.writeStatusSafe(cfg, run, snap.status);
            this.requeueQuotaRun(run, "waiting", "Muse báo hết lượt", acc.name, switched.name);
            return {};
          }
          moveRun(this.db, run.id, "waiting", "paused_quota", "Muse báo hết lượt", { error: "Muse hết lượt" });
          await this.writeStatusSafe(cfg, run, STATUS.failed("Muse hết lượt"));
          return { pause: "quota" };
        }
        if (w.notice === "rejected" || w.notice === "error") {
          const why = w.notice === "rejected" ? "Muse từ chối yêu cầu" : "Muse báo lỗi";
          moveRun(this.db, run.id, "waiting", "failed", why, { error: why, doneAt: now() });
          await this.writeStatusSafe(cfg, run, STATUS.failed(why));
          return {};
        }
        await this.sleep(this.o.pollMs ?? 20_000, false);
      }
    } finally {
      this.notices.delete(batch.id);
    }

    // Bước 6: kiểm tra link (D12) và so bản chụp toàn tab.
    moveRun(this.db, run.id, "waiting", "verifying", "Ô Video đã có link, đang kiểm tra");
    const videoCell = `${cfg.colVideo}${run.rowNumber}`;
    const statusCell = `${cfg.colStatus}${run.rowNumber}`;
    let changed: string[] = [];
    if (run.tabSnapshot) {
      try {
        const after = await this.gs.readTab(cfg.spreadsheetId, cfg.tab, "FORMULA");
        // Ô người dùng sửa trên Bảng trong lúc chờ (D18) không phải Muse sửa: bỏ qua nếu ô còn đúng giá trị tool đã ghi.
        // Tính từ trước lúc gửi một khoảng để gồm cả lần sửa giữa lúc chụp tab và lúc gửi.
        const since = new Date(Date.parse(run.sentAt ?? now()) - TOOL_EDIT_MARGIN_MS).toISOString();
        const mine = toolWrittenCells(this.db, cfg.spreadsheetId, cfg.tab, since);
        changed = unexpectedChanges(diffSnapshots(JSON.parse(run.tabSnapshot) as Grid, after), [videoCell, statusCell])
          .filter((c) => mine.get(c.cell) !== c.after)
          .map((c) => c.cell);
      } catch (e) {
        logger.warn({ err: e, runId: run.id }, "Không chụp lại được tab để so");
      }
    }
    const link = await this.checkVideoLink(video, batch.driveFolderId);
    const fields = { videoLink: video, driveFileId: link.fileId ?? null, doneAt: now() };
    if (changed.length) {
      const msg = `Muse sửa ô khác (${changed.join(", ")})`;
      moveRun(this.db, run.id, "verifying", "needs_review", msg, { ...fields, error: msg });
      await this.writeStatusSafe(cfg, run, STATUS.otherCells(changed));
      return { pause: "other_cells" };
    }
    if (!link.ok) {
      moveRun(this.db, run.id, "verifying", "needs_review", `Link không hợp lệ: ${link.reason}`, { ...fields, error: `link không hợp lệ: ${link.reason}` });
      await this.writeStatusSafe(cfg, run, STATUS.badLink);
      return {};
    }
    moveRun(this.db, run.id, "verifying", "done", "Video đúng thư mục, không ô nào khác bị sửa", fields);
    await this.writeStatusSafe(cfg, run, STATUS.done);
    return {};
  }

  /**
   * Lô của Bảng (spec 17.5, D28): gửi lần lượt từng dòng, mỗi dòng một cuộc trò chuyện mới trong tab riêng, chờ tối đa
   * N video cùng lúc. Mỗi vòng: xem từng tab đang chờ (xong thì tải về, đóng tab), rồi gửi thêm dòng nếu còn chỗ và đã
   * nghỉ đủ giữa hai lần gửi. Tạm dừng / Muse cần đăng nhập, hết lượt…: ngừng gửi dòng mới, vẫn chờ nốt các dòng đã gửi
   * rồi mới dừng lô. Huỷ: dừng ngay (CON-90). Không bao giờ gửi lại một dòng đã gửi (D9).
   */
  private async loopBang(batch: BatchRow): Promise<void> {
    const inflight = new Map<number, Inflight>();
    const pollMs = this.o.pollMs ?? 20_000;
    const isImageBatch = batch.source === "anh" || batch.source === "nv";
    const rrMode = () => getSettings(this.db).accountMode === "round_robin";

    // Dòng đã gửi trước khi tool tắt: mở lại đúng cuộc trò chuyện trong tab riêng, chờ tiếp, không gửi lại.
    for (const r of this.runs(batch.id, ["sending", "waiting", "verifying", "downloading"])) {
      const msg = "Tool mở lại: theo dõi tiếp cuộc trò chuyện Muse, không gửi lại (D9)";
      if (r.state === "sending" && r.anhPhase === "back") {
        // Bảng ảnh: tool tắt đúng lúc gửi tin xin ảnh quay lưng → không biết đã gửi chưa; ảnh mặt trước vẫn giữ (D9).
        moveRun(this.db, r.id, r.state, "needs_review", "Tool tắt lúc đang gửi tin xin ảnh quay lưng nên không biết đã gửi chưa; không gửi lại (D9). Ảnh mặt trước vẫn giữ", {
          error: "chưa rõ đã xin ảnh quay lưng",
          doneAt: now(),
        });
        continue;
      }
      if (r.state === "sending" && r.anhPhase === HOOK_PHASE) {
        // Bảng video (CON-137): tool tắt đúng lúc gửi tin chèn hook → không biết đã gửi chưa; video gốc vẫn giữ (D9).
        const why = "Tool tắt lúc đang gửi tin chèn hook nên không biết đã gửi chưa; không gửi lại (D9). Video gốc vẫn giữ";
        moveRun(this.db, r.id, r.state, "needs_review", why, { error: "chưa rõ đã nhờ chèn hook", doneAt: now() });
        setHookError(this.db, r.rowNumber, "tool tắt lúc đang gửi tin chèn hook; bấm Ghép lại hook");
        continue;
      }
      if (!chatSel.isThreadUrl(r.museChatUrl)) {
        moveRun(this.db, r.id, r.state, "needs_review", "Tool tắt lúc đang gửi nên không biết cuộc trò chuyện Muse; không gửi lại (D9)", {
          error: "không rõ đã gửi chưa",
          doneAt: now(),
        });
        continue;
      }
      if (r.state !== "waiting") moveRun(this.db, r.id, r.state, "waiting", msg);
      else logRunEvent(this.db, r.id, "waiting", msg);
      const accId = r.accountId ?? getActiveMuseAccount(this.db).id;
      const tab = rrMode() ? tabForAccount(accId, r.id) : tabOf(r.id);
      const f: Inflight = { run: { ...r, state: "waiting" }, tab, accountId: accId, deadline: Date.now() + this.timeoutMs(), approval: false, loginNoted: false };
      inflight.set(r.id, f);
      await this.reopenChat(r.museChatUrl!, f.tab);
    }

    let blocked: PauseReason | undefined;
    let nextSendAt = 0;
    const nextSendByAcc = new Map<number, number>();
    let lastPickedAccId = 0;
    let retryAt = 0;
    const failedRows = new Set<number>();
    // CON-91: ghi nhận một lần thất bại; lỗi liên tiếp ở nhiều dòng thì tạm dừng lô; hết dòng để chạy thì mở lại trình duyệt.
    const noteFailure = async (row: number) => {
      retryAt = Date.now() + 60 * (this.o.secondMs ?? 1000);
      failedRows.add(row);
      if (failedRows.size >= MAX_FAILED_ROWS) blocked ??= "muse_down";
      const queued = this.runs(batch.id, ["queued"]);
      const onlyRetries = queued.length > 0 && queued.every((r) => (r.attempt ?? 1) > 1);
      if (inflight.size === 0 && onlyRetries && !this.canceling()) await this.closeBot();
    };
    try {
      for (;;) {
        for (const f of [...inflight.values()]) {
          if (this.canceling()) return;
          const out = await this.pollBang(f, isImageBatch);
          if (out.pause === "quota" && rrMode()) {
            // Chế độ Luân phiên (CON-220, CON-244): 1 tài khoản hết lượt thì đánh dấu tài khoản đó, nếu còn tài khoản sẵn sàng khác thì xếp lại dòng ngay.
            const avail = listReadyMuseAccounts(this.db);
            if (avail.length > 0) {
              if (f.run.anhPhase !== "back" && f.run.anhPhase !== HOOK_PHASE) {
                this.requeueQuotaRun(f.run, "paused_quota", "Muse báo hết lượt", f.run.accountName ?? `Tài khoản #${f.accountId}`, avail[0]!.name);
              }
            } else {
              blocked ??= "quota";
            }
          } else if (out.pause) {
            blocked ??= out.pause;
          }
          if (out.finished) {
            inflight.delete(f.run.id);
            await this.bot.closeTab?.(f.tab).catch(() => {});
            // CON-242, CON-244: ở chế độ Luân phiên, nếu tài khoản này đã hết token (hoặc bị mất đăng nhập) và không còn tab nào đang dở thì đóng luôn
            // trình duyệt của tài khoản đó để giải phóng RAM ngay trong lúc các tài khoản khác vẫn chạy tiếp.
            if (rrMode()) {
              const acc = listMuseAccounts(this.db).find((a) => a.id === f.accountId);
              const stillRunning = [...inflight.values()].some((x) => x.accountId === f.accountId);
              if ((acc?.quotaExhaustedAt || !acc?.readyAt) && !stillRunning) {
                await this.bot.closeAccount?.(f.accountId).catch(() => {});
              }
            }
          }
          if (out.ok) failedRows.clear();
          if (out.failed) await noteFailure(f.run.rowNumber);
        }

        if (this.canceling()) return;
        const isRoundRobin = rrMode();
        const sending = this.active?.mode === "full" && !this.stopRequested() && !blocked;
        // Chọn tài khoản tiếp theo đã đăng nhập, còn chỗ và đã hết thời gian nghỉ (CON-220, CON-244):
        const pickAccount = (): MuseAccount | undefined => {
          if (!isRoundRobin) {
            if (inflight.size >= this.parallel()) return undefined;
            if (Date.now() < nextSendAt) return undefined;
            return getActiveMuseAccount(this.db);
          }
          if (inflight.size >= this.totalParallel()) return undefined;
          const avail = listReadyMuseAccounts(this.db);
          if (!avail.length) return undefined;
          const ordered = [...avail.filter((a) => a.id > lastPickedAccId), ...avail.filter((a) => a.id <= lastPickedAccId)];
          for (const acc of ordered) {
            const cap = isImageBatch ? (acc.maxImageStreams || 2) : (acc.maxVideoStreams || 3);
            const activeForAcc = [...inflight.values()].filter((f) => f.accountId === acc.id).length;
            const readyAt = nextSendByAcc.get(acc.id) ?? 0;
            if (activeForAcc < cap && Date.now() >= readyAt) return acc;
          }
          return undefined;
        };

        const hasRoom = isRoundRobin
          ? inflight.size < this.totalParallel() &&
            listReadyMuseAccounts(this.db).some((acc) => {
              const cap = isImageBatch ? (acc.maxImageStreams || 2) : (acc.maxVideoStreams || 3);
              return [...inflight.values()].filter((f) => f.accountId === acc.id).length < cap;
            })
          : inflight.size < this.parallel();

        // Dòng lỗi (CON-91) chỉ chạy lại khi mọi dòng khác đã xong, từng dòng một, sau khi nghỉ.
        const queued = sending ? this.runs(batch.id, ["queued"]) : [];
        const fresh = queued.find((r) => (r.attempt ?? 1) === 1);
        const retrying = !fresh && queued.length > 0 && inflight.size === 0;
        const next = fresh ? (hasRoom ? fresh : undefined) : retrying && Date.now() >= retryAt ? queued[0] : undefined;
        const targetAcc = next ? pickAccount() : undefined;
        if (next && targetAcc) {
          lastPickedAccId = targetAcc.id;
          const out =
            batch.source === "anh"
              ? await this.sendAnh(next, targetAcc, isRoundRobin)
              : batch.source === "nv"
                ? await this.sendNv(next, targetAcc, isRoundRobin)
                : await this.sendBang(next, targetAcc, isRoundRobin);
          if ((out.pause === "quota" || out.pause === "login") && isRoundRobin) {
            const avail = listReadyMuseAccounts(this.db);
            if (avail.length > 0) {
              if (out.pause === "login") {
                moveRun(
                  this.db,
                  next.id,
                  "paused_login",
                  "queued",
                  `Tài khoản ${targetAcc.name} chưa đăng nhập Muse → tự động rút tài khoản này và chuyển dòng sang ${avail[0]!.name}`,
                  { sentAt: null },
                );
              } else if (next.anhPhase !== "back" && next.anhPhase !== HOOK_PHASE) {
                this.requeueQuotaRun(next, "paused_quota", "Muse báo hết lượt", targetAcc.name, avail[0]!.name);
              }
            } else {
              blocked = out.pause;
            }
            const stillRunning = [...inflight.values()].some((x) => x.accountId === targetAcc.id);
            if (!stillRunning) {
              await this.bot.closeAccount?.(targetAcc.id).catch(() => {});
            }
          } else if (out.pause) {
            blocked = out.pause;
          }
          if (out.inflight) inflight.set(next.id, out.inflight);
          if (out.failed) await noteFailure(next.rowNumber);
          // Nghỉ ngẫu nhiên giữa hai lần gửi (D7; chế độ Luân phiên đếm riêng theo từng tài khoản, CON-220).
          if (out.sent) {
            const wait = Date.now() + this.pauseMs();
            nextSendAt = wait;
            nextSendByAcc.set(targetAcc.id, wait);
          }
          continue;
        }

        if (inflight.size === 0) {
          if (blocked === "quota") {
            const fromAcc = getActiveMuseAccount(this.db);
            const switched = await this.switchOnQuota(fromAcc);
            if (switched) {
              // Xếp lại các dòng bị báo hết lượt ở bước gửi tin đầu tiên để chạy tiếp trên tài khoản mới (CON-218).
              for (const r of this.runs(batch.id, ["paused_quota"])) {
                if (r.anhPhase === "back" || r.anhPhase === HOOK_PHASE) {
                  moveRun(this.db, r.id, r.state, "failed", `Muse hết lượt (${fromAcc.name}); đã chuyển sang ${switched.name} cho các dòng tiếp theo`, {
                    doneAt: now(),
                  });
                } else {
                  this.requeueQuotaRun(r, r.state, "Muse báo hết lượt", fromAcc.name, switched.name);
                }
              }
              blocked = undefined;
              failedRows.clear();
              if (this.runs(batch.id, ["queued"]).length > 0) continue;
            }
          }
          if (blocked) return this.setBatch(batch.id, "paused", blocked);
          if (this.stopRequested()) return this.setBatch(batch.id, "paused", "user");
          if (this.active?.mode !== "full") return; // Tool vừa mở lại: lô vẫn Tạm dừng, chờ người dùng bấm Tiếp tục.
          if (!this.runs(batch.id, ["queued"]).length) {
            // CON-242: lô đã chạy xong hết → tự động đóng các hồ sơ Chrome phụ mở thêm để giải phóng RAM.
            await this.bot.closeExtraProfiles?.().catch(() => {});
            return this.setBatch(batch.id, "done", null);
          }
          if (isRoundRobin && listReadyMuseAccounts(this.db).length === 0) {
            await this.bot.closeExtraProfiles?.().catch(() => {});
            const anyReady = listMuseAccounts(this.db).some((a) => !!a.readyAt);
            return this.setBatch(batch.id, "paused", anyReady ? "quota" : "login");
          }
        }

        this.noticeBang(batch, inflight, blocked);
        const earliestAccSend = isRoundRobin
          ? Math.min(
              ...listReadyMuseAccounts(this.db).map((a) => Math.max(0, (nextSendByAcc.get(a.id) ?? 0) - Date.now())),
              Infinity,
            )
          : Math.max(0, nextSendAt - Date.now());
        const untilSend = next ? earliestAccSend : Infinity;
        const untilRetry = retrying ? Math.max(0, retryAt - Date.now()) : Infinity;
        const wait = Math.min(inflight.size ? pollMs : Infinity, untilSend, untilRetry);
        await this.sleep(wait === Infinity ? pollMs : wait);
      }
    } finally {
      this.notices.delete(batch.id);
    }
  }

  /** Số video chờ cùng lúc (D28), đọc lại mỗi vòng để đổi ở Cài đặt có tác dụng ngay. */
  private parallel(): number {
    return Math.min(6, Math.max(1, getSettings(this.db).parallelVideos || 1));
  }

  /** Tổng số luồng tối đa trên toàn bộ các tài khoản khi chạy Luân phiên (CON-220, 1–30). */
  private totalParallel(): number {
    return Math.min(30, Math.max(1, getSettings(this.db).totalParallelLimit || 20));
  }

  /** Dải báo trên trang lô: Muse chờ duyệt, hoặc lý do ngừng gửi dòng mới trong lúc còn chờ video đã gửi. */
  private noticeBang(batch: BatchRow, inflight: Map<number, Inflight>, blocked: PauseReason | undefined): void {
    const asking = [...inflight.values()].filter((f) => f.approval).map((f) => f.run.rowNumber);
    if (asking.length) {
      this.notices.set(batch.id, `Muse đang chờ bạn duyệt (dòng ${asking.join(", ")} của Bảng). Mở cửa sổ bot và bấm duyệt trong Muse; bot không tự bấm.`);
    } else if (inflight.size && (blocked || this.stopRequested())) {
      const why = blocked ? PAUSE_SHORT[blocked] : PAUSE_SHORT.user;
      this.notices.set(batch.id, `Ngừng gửi dòng mới (${why}); vẫn chờ và tải nốt ${inflight.size} video đã gửi.`);
    } else this.notices.delete(batch.id);
  }

  /** Spec 17.5 bước 1–4 (Bảng): đọc lại dòng, mở cuộc trò chuyện mới trong tab riêng, đính kèm ảnh, gửi. */
  private async sendBang(run: RunRow, account?: MuseAccount, roundRobin = false): Promise<SendOutcome> {
    const snap = JSON.parse(run.inputSnapshot) as BangSnapshot;
    if (run.anhPhase === HOOK_PHASE) return this.sendHookOnly(run, snap, account, roundRobin);
    // Có hook thì một dòng dùng 2 lượt Muse (CON-137): video người mẫu + video chèn hook.
    if (getDailyQuota(this.db).remaining < (run.hookText != null ? 2 : 1)) {
      moveRun(this.db, run.id, "queued", "paused_limit", "Đủ giới hạn video hôm nay (D25)");
      return { pause: "limit" };
    }

    // Bước 1: đọc lại dòng trên Bảng mới; còn đủ file ảnh trên máy.
    moveRun(this.db, run.id, "queued", "checking_row", "Đọc lại dòng trên Bảng mới");
    const review = (why: string, error: string) => {
      moveRun(this.db, run.id, "checking_row", "needs_review", `${why}; không gửi Muse`, { error, doneAt: now() });
      return {};
    };
    const row = getRow(this.db, run.rowNumber);
    if (!row) return review("Dòng đã bị xoá khỏi Bảng mới", "dòng đã bị xoá");
    const current = [row.modelFront, row.shirtFront, row.modelBack, row.shirtBack].filter((x): x is string => !!x);
    if (current.join("|") !== snap.attachments.join("|") || row.prompt.trim() !== snap.prompt) {
      return review("Ảnh hoặc prompt dòng này đã đổi sau lúc bấm Tạo video", "dữ liệu dòng đã đổi");
    }
    const files = snap.attachments.map((n) => this.o.bangFiles?.imagePath(n));
    if (files.some((f) => !f)) return review("Không còn file ảnh của dòng này trên máy", "thiếu file ảnh");
    if (run.hookText != null && (!snap.hookClip || !this.o.bangFiles?.clipPath(snap.hookClip) || row.hookClip !== snap.hookClip)) {
      return review("Clip hook của dòng đã đổi hoặc không còn trên máy", "thiếu clip hook");
    }

    return this.sendNew(run, files as string[], "video", account, roundRobin);
  }

  /**
   * Ghép lại hook (CON-137): mở lại cuộc trò chuyện Muse cũ của dòng trong tab riêng rồi gửi tin chèn hook. Không gửi lại
   * yêu cầu tạo video. Một lượt Muse.
   */
  private async sendHookOnly(run: RunRow, snap: BangSnapshot, account?: MuseAccount, roundRobin = false): Promise<SendOutcome> {
    if (getDailyQuota(this.db).remaining <= 0) {
      moveRun(this.db, run.id, "queued", "paused_limit", "Đủ giới hạn video hôm nay (D25)");
      return { pause: "limit" };
    }
    moveRun(this.db, run.id, "queued", "checking_row", "Đọc lại dòng trên Bảng mới");
    const review = (why: string, error: string) => {
      moveRun(this.db, run.id, "checking_row", "needs_review", `${why}; không gửi Muse`, { error, doneAt: now() });
      setHookError(this.db, run.rowNumber, why);
      return {};
    };
    const row = getRow(this.db, run.rowNumber);
    if (!row?.videoFile) return review("Dòng đã bị xoá hoặc không còn video", "không còn video");
    if (!snap.hookClip || !this.o.bangFiles?.clipPath(snap.hookClip) || row.hookClip !== snap.hookClip) {
      return review("Clip hook của dòng đã đổi hoặc không còn trên máy", "thiếu clip hook");
    }
    const url = run.museChatUrl;
    if (!chatSel.isThreadUrl(url) || this.canceling()) return review("Không còn cuộc trò chuyện Muse của video", "không có cuộc trò chuyện");
    const acc = account ?? getActiveMuseAccount(this.db);
    const tab = roundRobin ? tabForAccount(acc.id, run.id) : tabOf(run.id);
    if (!(await this.reopenChat(url, tab))) {
      await this.bot.closeTab?.(tab).catch(() => {});
      return review("Không mở lại được cuộc trò chuyện Muse của video", "không mở được cuộc trò chuyện");
    }
    const f: Inflight = { run: { ...run, state: "checking_row", accountId: acc.id, accountName: acc.name }, tab, accountId: acc.id, deadline: Date.now() + this.timeoutMs(), approval: false, loginNoted: false };
    // Chờ trang nạp xong video cũ rồi mới gửi, để đếm đúng mốc.
    for (let i = 0; i < 15; i++) {
      const w = await this.bot.watch(tab).catch(() => ({ closed: true, login: false, approval: false }) as WatchResult);
      if ((w.videos ?? 0) > 0) break;
      await this.sleep(2 * (this.o.secondMs ?? 1000), false);
    }
    const out = await this.startHook(f, "checking_row");
    if (out.finished) await this.bot.closeTab?.(tab).catch(() => {});
    return { sent: true, inflight: out.finished ? undefined : f, pause: out.pause, failed: out.failed };
  }

  /**
   * CON-137: video người mẫu đã về (hoặc Ghép lại hook): gửi tin chèn hook kèm clip mẫu trong cùng cuộc trò chuyện rồi
   * chờ video mới. anhBackAt ghi trước khi bấm Gửi (tính thêm một lượt video). Dòng vẫn bị khoá đến khi có bản có hook.
   */
  private async startHook(f: Inflight, from: string): Promise<PollOutcome> {
    const run = f.run;
    const snap = JSON.parse(run.inputSnapshot) as BangSnapshot;
    const clip = snap.hookClip ? this.o.bangFiles?.clipPath(snap.hookClip) : undefined;
    const giveUp = (to: string, why: string, error: string, screenshot?: string): PollOutcome => {
      moveRun(this.db, run.id, from, to, `${why}. Video gốc vẫn giữ; bấm Ghép lại hook để thử lại`, { error, doneAt: now() }, screenshot);
      setHookError(this.db, run.rowNumber, why);
      return { finished: true };
    };
    if (!clip) return giveUp("needs_review", "Không còn clip hook trên máy", "thiếu clip hook");
    if (this.canceling()) return giveUp("needs_review", "Huỷ lô trước khi nhờ Muse chèn hook", "chưa chèn hook");
    queueHook(this.db, run.rowNumber, "muse"); // ô Video: "Muse đang chèn hook…"
    // Mốc đếm trước khi gửi: clip đính kèm hiện thành ảnh nhỏ, không phải <video>, nên video sau mốc là video Muse mới làm.
    const baseline = (await this.bot.watch(f.tab).catch(() => ({ closed: true, login: false, approval: false }) as WatchResult)).videos ?? 0;
    run.anhBaseline = baseline;
    for (let tries = 1; ; tries++) {
      moveRun(this.db, run.id, from, "sending", `Gửi tin nhờ Muse chèn hook (kèm clip hook mẫu) trong cùng cuộc trò chuyện${tries > 1 ? `, lần ${tries}` : ""}`, {
        anhPhase: HOOK_PHASE,
        anhBaseline: baseline,
        anhBackAt: now(),
      });
      from = "sending";
      run.anhPhase = HOOK_PHASE;
      try {
        if (!this.bot.reply) throw new BotError("ui_changed", "Bot chưa gửi được tin tiếp theo", false);
        await this.bot.reply(run.hookText ?? "", f.tab, [clip]);
        break;
      } catch (e) {
        const err = e instanceof BotError ? e : new BotError("send_unconfirmed", `Lỗi khi gửi: ${errText(e)}`, true);
        if (!err.sent) {
          const login = err.code === "login" || err.code === "challenge";
          this.db.prepare("UPDATE runs SET anhBackAt = NULL WHERE id = ?").run(run.id);
          if (login) setMuseReady(this.db, null);
          return { ...giveUp("needs_review", `Chưa gửi được tin chèn hook: ${err.message}`, "chưa chèn hook", err.screenshot), pause: login ? "login" : undefined };
        }
        if (err.code === "missing_images" && tries < MAX_ATTEMPTS) {
          // CON-99: tin đến Muse mà thiếu clip là hỏng chắc chắn: gửi lại ngay trong cuộc trò chuyện đó.
          logRunEvent(this.db, run.id, "sending", `${err.message}; gửi lại tin chèn hook`, err.screenshot);
          continue;
        }
        if (err.code === "quota" || err.code === "rejected" || err.code === "muse_error" || err.code === "missing_images") {
          if (err.code === "quota") setAccountQuotaExhausted(this.db, now(), f.accountId);
          const msg = err.code === "quota" ? "Muse hết lượt" : err.message;
          return { ...giveUp("failed", `${msg} khi nhờ chèn hook`, msg, err.screenshot), pause: err.code === "quota" ? "quota" : undefined };
        }
        logRunEvent(this.db, run.id, "sending", `${err.message}. Không gửi lại; vẫn chờ video có hook trong cuộc trò chuyện`, err.screenshot);
        break;
      }
    }
    moveRun(this.db, run.id, "sending", "waiting", "Đã nhờ Muse chèn hook, chờ video có hook trong cuộc trò chuyện");
    run.state = "waiting";
    f.deadline = Date.now() + this.timeoutMs();
    f.askingSince = undefined;
    return { finished: false };
  }

  /** CON-137: video mới (có hook) đã về: tải về làm bản có hook của dòng. Thử 3 lần; không được thì Cần xem, video gốc giữ. */
  private async downloadHook(run: RunRow, tab: string): Promise<PollOutcome> {
    moveRun(this.db, run.id, "waiting", "downloading", "Muse đã gửi video có hook; đang tải về máy");
    const files = this.o.bangFiles;
    let why = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        if (!files) throw new Error("thiếu thư mục dữ liệu");
        const { data } = await this.bot.downloadVideo(tab);
        const row = getRow(this.db, run.rowNumber);
        const orig = row?.videoFile ? files.videoPath(row.videoFile) : undefined;
        if (orig && Buffer.from(data).equals(fs.readFileSync(orig))) throw new Error("video mới nhất vẫn là video chưa có hook");
        const name = files.saveHookVideo(run.rowNumber, data);
        files.removeAny(setHookVideo(this.db, run.rowNumber, name, data.length));
        moveRun(this.db, run.id, "downloading", "done", `Đã tải video có hook về máy (${formatBytes(data.length)})`, { doneAt: now() });
        return { finished: true, ok: true };
      } catch (e) {
        why = errText(e);
        logger.warn({ err: e, runId: run.id, attempt }, "Chưa tải được video có hook từ Muse");
        if (this.canceling()) break;
        if (attempt < 3) await this.sleep(5 * (this.o.secondMs ?? 1000), false);
      }
    }
    moveRun(this.db, run.id, "downloading", "needs_review", `Không tải được video có hook (${why}). Bấm "Mở trong Muse" để tải tay; video gốc vẫn giữ`, {
      error: "không tải được video có hook",
      doneAt: now(),
    });
    setHookError(this.db, run.rowNumber, "không tải được video có hook từ Muse");
    return { finished: true };
  }

  /**
   * Bảng ảnh (CON-77, spec 17.13): đọc lại dòng, còn file character sheet, đủ lượt ảnh trong ngày (dòng có Quay lưng
   * cần 2 lượt), rồi gửi như Bảng video với character sheet là ảnh 1. Gửi xong thì nhớ số ảnh đang có trong cuộc trò
   * chuyện: ảnh Muse tạo là các ảnh sau vị trí này.
   */
  private async sendAnh(run: RunRow, account?: MuseAccount, roundRobin = false): Promise<SendOutcome> {
    const snap = JSON.parse(run.inputSnapshot) as AnhSnapshot;
    if (getImageQuota(this.db).remaining < (snap.back ? 2 : 1)) {
      moveRun(this.db, run.id, "queued", "paused_limit", "Đủ giới hạn ảnh hôm nay");
      return { pause: "image_limit" };
    }
    moveRun(this.db, run.id, "queued", "checking_row", "Đọc lại dòng trên Bảng ảnh");
    const review = (why: string, error: string) => {
      moveRun(this.db, run.id, "checking_row", "needs_review", `${why}; không gửi Muse`, { error, doneAt: now() });
      return {};
    };
    const row = getAnhRow(this.db, run.rowNumber);
    if (!row) return review("Dòng đã bị xoá khỏi Bảng ảnh", "dòng đã bị xoá");
    if (row.nhanVatId !== snap.nhanVatId || row.nhanVatFile !== snap.nhanVatFile || (row.nhanVatFaceFile ?? null) !== (snap.nhanVatFaceFile ?? null) || row.prompt.trim() !== snap.prompt || !!row.backOn !== snap.back) {
      return review("Nhân vật, prompt hoặc ô Quay lưng của dòng đã đổi sau lúc bấm Tạo ảnh", "dữ liệu dòng đã đổi");
    }
    const sheet = this.o.bangFiles?.nhanVatPath(snap.nhanVatFile);
    if (!sheet) return review("Không còn file character sheet của nhân vật trên máy", "thiếu character sheet");
    const face = snap.nhanVatFaceFile ? this.o.bangFiles?.nhanVatPath(snap.nhanVatFaceFile) : undefined;
    if (snap.nhanVatFaceFile && !face) return review("Không còn file ảnh mặt của nhân vật trên máy", "thiếu ảnh mặt");
    const out = await this.sendNew(run, face ? [sheet, face] : [sheet], "ảnh", account, roundRobin);
    if (out.inflight) {
      const baseline = await this.imageCount(out.inflight.tab);
      this.db.prepare("UPDATE runs SET anhBaseline = ? WHERE id = ?").run(baseline, run.id);
      out.inflight.run.anhBaseline = baseline;
    }
    return out;
  }

  /**
   * Tạo nhân vật (CON-81, spec 17.14): đủ lượt ảnh trong ngày, bản nháp còn, còn file master (trừ lượt tạo master, không
   * kèm ảnh), rồi gửi trong một cuộc trò chuyện mới (D7). Gửi xong nhớ số ảnh đang có như Bảng ảnh.
   */
  private async sendNv(run: RunRow, account?: MuseAccount, roundRobin = false): Promise<SendOutcome> {
    const snap = JSON.parse(run.inputSnapshot) as NvSnapshot;
    if (getImageQuota(this.db).remaining < 1) {
      moveRun(this.db, run.id, "queued", "paused_limit", "Đủ giới hạn ảnh hôm nay");
      return { pause: "image_limit" };
    }
    moveRun(this.db, run.id, "queued", "checking_row", "Đọc lại bản nháp nhân vật");
    const review = (why: string, error: string) => {
      moveRun(this.db, run.id, "checking_row", "needs_review", `${why}; không gửi Muse`, { error, doneAt: now() });
      return {};
    };
    if (!getDraft(this.db, snap.draftId)) return review("Bản nháp nhân vật đã bị xoá", "bản nháp đã bị xoá");
    const master = snap.masterFile ? this.o.bangFiles?.nvTaoPath(snap.masterFile) : undefined;
    if (snap.masterFile && !master) return review("Không còn file ảnh master trên máy", "thiếu ảnh master");
    const out = await this.sendNew(run, master ? [master] : [], "ảnh", account, roundRobin);
    if (out.inflight) {
      const baseline = await this.imageCount(out.inflight.tab);
      this.db.prepare("UPDATE runs SET anhBaseline = ? WHERE id = ?").run(baseline, run.id);
      out.inflight.run.anhBaseline = baseline;
    }
    return out;
  }

  /** Số ảnh lớn đang có trong tab (không xem được thì 0). */
  private async imageCount(tab: string): Promise<number> {
    const w = await this.bot.watch(tab).catch(() => undefined);
    return w?.images?.length ?? 0;
  }

  /** Spec 17.5 bước 2–4: sentAt ghi trước khi bấm Gửi; bot mở cuộc trò chuyện mới trong tab riêng, đính kèm ảnh, chỉ gửi khi Muse hiện đủ ảnh. */
  private async sendNew(run: RunRow, files: string[], what = "video", account?: MuseAccount, roundRobin = false): Promise<SendOutcome> {
    if (this.canceling()) return {}; // Dòng còn ở bước kiểm tra: Huỷ lô chuyển nó thành Đã huỷ.
    if (!this.bot.isOpen) await this.bot.open({ interactive: false });
    else await this.bot.minimizeWindow?.();
    const acc = account ?? getActiveMuseAccount(this.db);
    const tab = roundRobin ? tabForAccount(acc.id, run.id) : tabOf(run.id);
    const waiting = (): Inflight => ({
      run: { ...run, state: "waiting", accountId: acc.id, accountName: acc.name },
      tab,
      accountId: acc.id,
      deadline: Date.now() + this.timeoutMs(),
      approval: false,
      loginNoted: false,
    });
    moveRun(
      this.db,
      run.id,
      "checking_row",
      "sending",
      `Gửi yêu cầu cho Muse (${acc.name}) ${files.length ? `kèm ${files.length} ảnh` : "không kèm ảnh"} (cuộc trò chuyện mới)`,
      { sentAt: now(), accountId: acc.id, accountName: acc.name },
    );
    const cancelUnsent = () => moveRun(this.db, run.id, "sending", "canceled", "Huỷ lô: dòng này chưa gửi Muse", { sentAt: null, doneAt: now() });
    for (let tabNo = 1; ; tabNo++) {
      try {
        const { chatUrl } = await this.bot.send(run.requestText, files as string[], tab);
        const known = chatSel.isThreadUrl(chatUrl);
        moveRun(
          this.db,
          run.id,
          "sending",
          "waiting",
          known ? `Đã gửi Muse, chờ ${what} trong cuộc trò chuyện` : `Đã gửi Muse, chờ ${what}; Muse chưa đổi sang link riêng của cuộc trò chuyện`,
          { museChatUrl: known ? chatUrl : null, error: null },
        );
        setAccountReady(this.db, now(), acc.id);
        setAccountQuotaExhausted(this.db, null, acc.id);
        break;
      } catch (e) {
        const err = e instanceof BotError ? e : new BotError("send_unconfirmed", `Lỗi khi gửi: ${errText(e)}`, true);
        if (this.canceling()) {
          // Huỷ lô đóng cửa sổ giữa lúc gửi. Đã bấm Gửi thì giữ nguyên trạng thái để Huỷ lô chuyển thành Cần xem (D9).
          if (!err.sent) cancelUnsent();
          return {};
        }
        // CON-98: chưa bấm Gửi nên làm lại không gửi trùng, không tốn lượt. Lỗi tab hoặc trang Muse thì đóng tab, làm lại ở tab mới.
        if (!err.sent && err.code === "ui_changed" && tabNo < MAX_SEND_TABS) {
          await this.bot.closeTab?.(tab).catch(() => {});
          logRunEvent(this.db, run.id, "sending", `Tab ${tabNo}/${MAX_SEND_TABS} chưa gửi được: ${err.message}; mở tab mới làm lại`, err.screenshot);
          await this.sleep(3 * (this.o.secondMs ?? 1000));
          if (this.canceling()) {
            cancelUnsent();
            return {};
          }
          if (this.stopRequested()) {
            moveRun(this.db, run.id, "sending", "queued", "Tạm dừng: dòng này chưa gửi Muse", { sentAt: null });
            return {};
          }
          continue;
        }
        // Bảng video (CON-91): lỗi giao diện, gửi không chắc, Muse báo lỗi thì đóng tab, chạy lại sau. Cần đăng nhập, hết lượt,
        // Muse từ chối, người dùng đóng cửa sổ bot vẫn xử lý như dưới: chạy lại cũng vô ích.
        // CON-99: tin đến Muse thiếu ảnh là biết chắc lượt hỏng (khác "không chắc" của D9), nên cả Bảng ảnh và Tạo nhân vật cũng chạy lại.
        if (err.code === "missing_images" || (what === "video" && !["login", "challenge", "quota", "rejected", "closed", "busy"].includes(err.code))) {
          await this.bot.closeTab?.(tab).catch(() => {});
          // CON-98: chưa gửi mà đã hỏng đủ số tab thì dừng dòng này ngay, không nhân thêm số lần chạy lại.
          this.failAttempt(run, "sending", err.message, err.sent, err.screenshot, !err.sent);
          return { sent: err.sent, failed: true };
        }
        if (!err.sent) {
          const to = err.code === "login" || err.code === "challenge" ? "paused_login" : "paused_ui";
          moveRun(this.db, run.id, "sending", to, `Chưa gửi: ${err.message}`, { sentAt: null }, err.screenshot);
          if (to === "paused_login") {
            setAccountReady(this.db, null, acc.id);
            const othersReady = roundRobin && listReadyMuseAccounts(this.db).some((a) => a.id !== acc.id);
            if (!othersReady) await this.bot.bringToFront();
            else await this.bot.closeTab?.(tab).catch(() => {});
            return { pause: "login" };
          }
          await this.bot.closeTab?.(tab).catch(() => {});
          return { pause: "ui" };
        }
        await this.bot.closeTab?.(tab).catch(() => {});
        if (err.code === "quota") {
          setAccountQuotaExhausted(this.db, now(), acc.id);
          moveRun(this.db, run.id, "sending", "paused_quota", err.message, { error: "Muse hết lượt" }, err.screenshot);
          return { pause: "quota", sent: true };
        }
        if (err.code === "rejected" || err.code === "muse_error") {
          moveRun(this.db, run.id, "sending", "failed", err.message, { error: err.message, doneAt: now() }, err.screenshot);
          return { sent: true };
        }
        // Không chắc Muse đã nhận: không gửi lại, vẫn chờ video trên trang đến hết giờ.
        moveRun(this.db, run.id, "sending", "waiting", `${err.message}. Không gửi lại; vẫn chờ ${what} trong cuộc trò chuyện`, {}, err.screenshot);
        break;
      }
    }
    return { sent: true, inflight: waiting() };
  }

  /**
   * Bảng video (CON-91, đổi D9 riêng cho Bảng video) và tin thiếu ảnh ở mọi luồng (CON-99): chưa quá `MAX_ATTEMPTS` lần thì
   * đưa dòng về hàng đợi để chạy lại trong cuộc trò chuyện mới; đủ số lần thì Cần xem. `sent`: lần này đã gửi Muse, vẫn tính một lượt.
   * `final`: không chạy lại nữa dù còn lượt (đã hỏng đủ số tab trước khi gửi, CON-98).
   */
  private failAttempt(run: RunRow, from: string, why: string, sent: boolean, screenshot?: string, final = false): void {
    const attempt = run.attempt ?? 1;
    if (final || attempt >= MAX_ATTEMPTS) {
      const msg = `Thất bại ${MAX_ATTEMPTS} lần: ${why}`;
      moveRun(this.db, run.id, from, "needs_review", `${msg}; không chạy lại nữa`, { error: msg, doneAt: now(), ...(sent ? {} : { sentAt: null }) }, screenshot);
      return;
    }
    const msg = `Thất bại lần ${attempt}/${MAX_ATTEMPTS}: ${why}`;
    moveRun(
      this.db,
      run.id,
      from,
      "queued",
      `${msg}; sẽ tự chạy lại`,
      {
        error: msg,
        attempt: attempt + 1,
        sentAt: null,
        museChatUrl: null,
        extraSends: (run.extraSends ?? 0) + (sent ? 1 : 0),
        extraSentAt: sent ? now() : (run.extraSentAt ?? null),
      },
      screenshot,
    );
  }

  private async reopenChat(url: string, tab?: string): Promise<boolean> {
    try {
      if (!this.bot.isOpen) await this.bot.open({ interactive: false });
      await this.bot.openChat(url, tab);
      return true;
    } catch (e) {
      logger.warn({ err: e }, "Không mở lại được cuộc trò chuyện Muse");
      return false;
    }
  }

  /**
   * Spec 17.5 bước 6–8 (D23): tải video về máy, kiểm tra là MP4, gắn vào dòng. Thử 3 lần (video có thể đang nạp);
   * không được thì Cần xem, giữ link cuộc trò chuyện để người dùng tải tay, không gửi lại (D9).
   */
  private async downloadBang(f: Inflight): Promise<PollOutcome> {
    const { run, tab } = f;
    moveRun(this.db, run.id, "waiting", "downloading", "Muse đã gửi video trong cuộc trò chuyện; đang tải về máy");
    let why = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const { data, count } = await this.bot.downloadVideo(tab);
        const files = this.o.bangFiles;
        if (!files) throw new Error("thiếu thư mục dữ liệu");
        const name = files.saveVideo(run.rowNumber, data);
        for (const old of setRowVideo(this.db, run.rowNumber, name, data.length)) files.removeAny(old);
        const note = count > 1 ? `; cuộc trò chuyện có ${count} video, lấy video mới nhất` : "";
        const got = `Đã tải video về máy (${formatBytes(data.length)})${note}`;
        if (run.hookText == null) {
          moveRun(this.db, run.id, "downloading", "done", got, { doneAt: now() });
          return { finished: true, ok: true };
        }
        // CON-137: chưa xong, nhờ Muse chèn hook ngay trong cuộc trò chuyện này.
        logRunEvent(this.db, run.id, "downloading", got);
        const out = await this.startHook(f, "downloading");
        return { ...out, ok: out.finished ? out.ok : true };
      } catch (e) {
        why = errText(e);
        logger.warn({ err: e, runId: run.id, attempt }, "Chưa tải được video từ Muse");
        if (this.canceling()) return { finished: true };
        if (attempt < 3) await this.sleep(5 * (this.o.secondMs ?? 1000), false);
      }
    }
    moveRun(this.db, run.id, "downloading", "needs_review", `Không tải được video (${why}). Bấm "Mở trong Muse" để tải tay; không gửi lại (D9)`, {
      error: "không tải được video",
      doneAt: now(),
    });
    return { finished: true };
  }

  /** Spec 17.5 bước 5 (Bảng): xem tab của một dòng đang chờ một lần; có video thì tải về (bước 6–8). */
  private async pollBang(f: Inflight, anh = false): Promise<PollOutcome> {
    const run = f.run;
    const w = await this.bot.watch(f.tab).catch(() => ({ closed: true, login: false, approval: false }) as WatchResult);
    // Muse đổi /thread/new sang link riêng chậm: lấy link ngay khi thấy, để mở lại được khi tool tắt giữa chừng.
    if (chatSel.isThreadUrl(w.url) && !chatSel.isThreadUrl(this.chatUrl(run.id))) {
      this.db.prepare("UPDATE runs SET museChatUrl = ? WHERE id = ?").run(w.url, run.id);
      logRunEvent(this.db, run.id, "waiting", "Đã có link cuộc trò chuyện Muse");
    }
    if (anh) {
      // Bảng ảnh: ảnh mới = ảnh sau vị trí đếm lúc gửi. Muse có thể hiện ảnh mờ rồi mới thay ảnh thật: chỉ tải khi mọi ảnh
      // mới đã tải xong và danh sách không đổi giữa hai lần xem.
      const fresh = (w.images ?? []).slice(run.anhBaseline ?? 0);
      if (fresh.length && fresh.every((i) => i.ready)) {
        const key = fresh.map((i) => i.src).join("\n");
        if (f.seen === key) return run.nvDraftId ? this.downloadNv(f) : this.downloadAnh(f);
        f.seen = key;
      } else f.seen = undefined;
    } else if (run.anhPhase === HOOK_PHASE) {
      // CON-137: video có hook = video sau mốc đếm lúc gửi tin chèn hook.
      if ((w.videos ?? 0) > (run.anhBaseline ?? 0)) return this.downloadHook(run, f.tab);
    } else if ((w.videos ?? 0) > 0) {
      return this.downloadBang(f);
    }
    if (Date.now() >= f.deadline) {
      const hook = run.anhPhase === HOOK_PHASE;
      moveRun(this.db, run.id, "waiting", "needs_review", `Quá thời gian chờ mà Muse chưa gửi ${anh ? "ảnh" : hook ? "video có hook (video gốc vẫn giữ)" : "video"}; không gửi lại (D9)`, {
        error: "quá thời gian",
        doneAt: now(),
      });
      if (hook) setHookError(this.db, run.rowNumber, "quá thời gian chờ Muse chèn hook");
      return { finished: true };
    }
    if (w.closed) {
      // Trình duyệt bot hoặc tab của dòng bị tắt: mở lại đúng cuộc trò chuyện để xem tiếp.
      const url = this.chatUrl(run.id);
      if (chatSel.isThreadUrl(url)) await this.reopenChat(url, f.tab);
      return { finished: false };
    }
    if (w.approval !== f.approval) {
      f.approval = w.approval;
      if (w.approval) {
        logRunEvent(this.db, run.id, "waiting", "Muse đang chờ người dùng duyệt một thao tác");
        await this.bot.bringToFront();
      }
    }
    // CON-137: lỗi ở pha chèn hook không tạo lại video người mẫu (đã có): dòng dừng ở video gốc, báo lỗi chèn hook.
    const hookFail = (why: string, to = "failed"): PollOutcome => {
      moveRun(this.db, run.id, "waiting", to, `${why} khi chèn hook. Video gốc vẫn giữ; bấm Ghép lại hook để thử lại`, { error: why, doneAt: now() });
      setHookError(this.db, run.rowNumber, why);
      return { finished: true };
    };
    const hookPhase = !anh && run.anhPhase === HOOK_PHASE;
    if (!anh) {
      // Muse hỏi lại hoặc chờ duyệt (CON-91, CON-219):
      // - Nếu Muse hỏi lại (notice === "asking") và có bot.reply: tự gửi tin trả lời thúc giục tối đa MAX_NUDGES lần
      //   ngay trong cuộc trò chuyện đó để không mất oan lượt đã gửi.
      // - Đã thúc giục đủ MAX_NUDGES lần (hoặc đang chờ duyệt / không gửi được) thì chờ đủ 2 phút rồi tính là thất bại.
      if (w.notice === "asking" && !w.approval && this.bot.reply && (f.nudges ?? 0) < MAX_NUDGES) {
        const nth = (f.nudges ?? 0) + 1;
        f.nudges = nth;
        try {
          await this.bot.reply(NUDGE_PROMPT, f.tab);
          f.askingSince = undefined;
          logRunEvent(this.db, run.id, "waiting", `Muse hỏi lại → đã tự trả lời thúc giục "${NUDGE_PROMPT}" (lần ${nth}/${MAX_NUDGES})`);
          return { finished: false };
        } catch (e) {
          const err = e instanceof BotError ? e : undefined;
          if (err?.code === "quota") {
            setAccountQuotaExhausted(this.db, now(), f.accountId);
            if (hookPhase) return { ...hookFail("Muse hết lượt", "paused_quota"), pause: "quota" };
            moveRun(this.db, run.id, "waiting", "paused_quota", "Muse báo hết lượt", { error: "Muse hết lượt" });
            return { finished: true, pause: "quota" };
          }
          logger.warn({ err: e, runId: run.id, nth }, "Không gửi được tin thúc giục khi Muse hỏi lại");
        }
      }
      if (w.notice === "asking" || w.approval) {
        f.askingSince ??= Date.now();
        if (Date.now() - f.askingSince >= 2 * (this.o.minuteMs ?? 60_000)) {
          if (hookPhase) return hookFail("Muse hỏi lại thay vì làm");
          this.failAttempt(run, "waiting", "Muse hỏi lại thay vì tạo video", true);
          return { finished: true, failed: true };
        }
      } else f.askingSince = undefined;
    }
    if (w.login && !f.loginNoted) {
      f.loginNoted = true;
      logRunEvent(this.db, run.id, "waiting", "Trang Muse đang hiện đăng nhập / kiểm tra bảo mật; vẫn chờ video");
    }
    if (w.notice === "quota") {
      setAccountQuotaExhausted(this.db, now(), f.accountId);
      if (hookPhase) return { ...hookFail("Muse hết lượt", "paused_quota"), pause: "quota" };
      moveRun(this.db, run.id, "waiting", "paused_quota", "Muse báo hết lượt", { error: "Muse hết lượt" });
      return { finished: true, pause: "quota" };
    }
    if (hookPhase && (w.notice === "error" || w.notice === "rejected")) return hookFail(w.notice === "error" ? "Muse báo lỗi" : "Muse từ chối");
    if (w.notice === "error" && !anh) {
      this.failAttempt(run, "waiting", "Muse báo lỗi", true);
      return { finished: true, failed: true };
    }
    if (w.notice === "rejected" || w.notice === "error") {
      const why = w.notice === "rejected" ? "Muse từ chối yêu cầu" : "Muse báo lỗi";
      moveRun(this.db, run.id, "waiting", "failed", why, { error: why, doneAt: now() });
      return { finished: true };
    }
    if (w.notice === "videoMissing") {
      // Muse nói xong nhưng ô video báo "Video not found": không chờ hết giờ, không gửi lại (D9).
      moveRun(this.db, run.id, "waiting", "needs_review", "Muse báo xong nhưng video trong cuộc trò chuyện không mở được", {
        error: "video không mở được",
        doneAt: now(),
      });
      return { finished: true };
    }
    return { finished: false };
  }

  /**
   * Bảng ảnh (17.13): tải các ảnh mới về tep\anh-tao, gắn vào dòng (ảnh đầu là ảnh chính). Ảnh giống hệt character
   * sheet (ảnh bot vừa đính kèm) bị bỏ. Dòng có Quay lưng và vừa xong mặt trước: gửi tin xin ảnh quay lưng ngay trong
   * cuộc trò chuyện đó rồi chờ tiếp (D33). Thử tải 3 lần; không được thì Cần xem, không gửi lại (D9).
   */
  private async downloadAnh(f: Inflight): Promise<PollOutcome> {
    const run = f.run;
    const snap = JSON.parse(run.inputSnapshot) as AnhSnapshot;
    const back = run.anhPhase === "back";
    const side = back ? "sau" : "truoc";
    const what = back ? "ảnh quay lưng" : "ảnh mặt trước";
    moveRun(this.db, run.id, "waiting", "downloading", `Muse đã gửi ${what} trong cuộc trò chuyện; đang tải về máy`);
    const files = this.o.bangFiles;
    let why = "";
    let saved: { file: string; bytes: number }[] = [];
    for (let attempt = 1; attempt <= 3 && !saved.length; attempt++) {
      try {
        if (!files || !this.bot.downloadImages) throw new Error("thiếu thư mục dữ liệu");
        // Bỏ các ảnh mình đính kèm nếu Muse hiện lại chúng.
        const mine = [snap.nhanVatFile, snap.nhanVatFaceFile].map((n) => files.nhanVatPath(n)).filter((p): p is string => !!p).map((p) => fs.readFileSync(p));
        const list = (await this.bot.downloadImages(f.tab, run.anhBaseline ?? 0)).filter((d) => !mine.some((m) => Buffer.from(d).equals(m)));
        if (!list.length) throw new Error("chỉ thấy ảnh mình đính kèm, chưa có ảnh Muse tạo");
        saved = list.map((d) => ({ file: files.saveAnhTao(run.rowNumber, side, d), bytes: d.length }));
      } catch (e) {
        why = errText(e);
        logger.warn({ err: e, runId: run.id, attempt }, "Chưa tải được ảnh từ Muse");
        if (this.canceling()) return { finished: true };
        if (attempt < 3) await this.sleep(5 * (this.o.secondMs ?? 1000), false);
      }
    }
    if (!saved.length) {
      moveRun(this.db, run.id, "downloading", "needs_review", `Không tải được ${what} (${why}). Bấm "Mở trong Muse" để tải tay; không gửi lại (D9)`, {
        error: `không tải được ${what}`,
        doneAt: now(),
      });
      return { finished: true };
    }
    addAnhFiles(this.db, run.rowNumber, run.id, side, saved);
    const total = formatBytes(saved.reduce((n, s) => n + s.bytes, 0));
    const got = `Đã tải ${saved.length} ${what} về máy (${total})`;
    if (back || !snap.back || !snap.backText) {
      moveRun(this.db, run.id, "downloading", "done", got, { doneAt: now() });
      return { finished: true, ok: true };
    }

    if (this.canceling()) return { finished: true }; // Không xin ảnh quay lưng nữa; Huỷ lô chuyển dòng thành Cần xem.

    // D33: tin thứ hai trong cùng cuộc trò chuyện. anhBackAt ghi trước khi bấm Gửi (tính một lượt ảnh).
    moveRun(this.db, run.id, "downloading", "sending", `${got}; gửi tin xin ảnh quay lưng trong cùng cuộc trò chuyện`, { anhPhase: "back", anhBackAt: now() });
    run.anhPhase = "back";
    try {
      if (!this.bot.reply) throw new BotError("ui_changed", "Bot chưa gửi được tin tiếp theo", false);
      await this.bot.reply(snap.backText, f.tab);
    } catch (e) {
      const err = e instanceof BotError ? e : new BotError("send_unconfirmed", `Lỗi khi gửi: ${errText(e)}`, true);
      const keep = "Ảnh mặt trước vẫn giữ";
      if (!err.sent) {
        const login = err.code === "login" || err.code === "challenge";
        moveRun(this.db, run.id, "sending", "needs_review", `Chưa gửi tin xin ảnh quay lưng: ${err.message}. ${keep}; bấm Tạo lại nếu cần`, {
          anhBackAt: null,
          error: "chưa có ảnh quay lưng",
          doneAt: now(),
        }, err.screenshot);
        if (login) setMuseReady(this.db, null);
        return { finished: true, pause: login ? "login" : "ui" };
      }
      if (err.code === "quota" || err.code === "rejected" || err.code === "muse_error") {
        if (err.code === "quota") setAccountQuotaExhausted(this.db, now(), f.accountId);
        const msg = err.code === "quota" ? "Muse hết lượt" : err.message;
        moveRun(this.db, run.id, "sending", "failed", `${msg} khi xin ảnh quay lưng. ${keep}`, { error: msg, doneAt: now() }, err.screenshot);
        return { finished: true, pause: err.code === "quota" ? "quota" : undefined };
      }
      logRunEvent(this.db, run.id, "sending", `${err.message}. Không gửi lại; vẫn chờ ảnh quay lưng trong cuộc trò chuyện`, err.screenshot);
    }
    const baseline = await this.imageCount(f.tab);
    moveRun(this.db, run.id, "sending", "waiting", "Đã gửi tin xin ảnh quay lưng, chờ ảnh trong cuộc trò chuyện", { anhBaseline: baseline });
    run.anhBaseline = baseline;
    run.state = "waiting";
    f.seen = undefined;
    f.deadline = Date.now() + this.timeoutMs();
    return { finished: false };
  }

  /** Tạo nhân vật (17.14): tải các ảnh mới vào bản nháp, bỏ ảnh master bot vừa đính kèm. Thử 3 lần; không được thì Cần xem, không gửi lại (D9). */
  private async downloadNv(f: Inflight): Promise<PollOutcome> {
    const run = f.run;
    const snap = JSON.parse(run.inputSnapshot) as NvSnapshot;
    const what = NV_KIND_TEXT[snap.kind].toLowerCase();
    moveRun(this.db, run.id, "waiting", "downloading", `Muse đã gửi ${what} trong cuộc trò chuyện; đang tải về máy`);
    const files = this.o.bangFiles;
    let why = "";
    let saved: { file: string; bytes: number }[] = [];
    for (let attempt = 1; attempt <= 3 && !saved.length; attempt++) {
      try {
        if (!files || !this.bot.downloadImages) throw new Error("thiếu thư mục dữ liệu");
        const masterPath = files.nvTaoPath(snap.masterFile);
        const mine = masterPath ? fs.readFileSync(masterPath) : undefined;
        const list = (await this.bot.downloadImages(f.tab, run.anhBaseline ?? 0)).filter((d) => !mine || !Buffer.from(d).equals(mine));
        if (!list.length) throw new Error("chỉ thấy ảnh mình đính kèm, chưa có ảnh Muse tạo");
        saved = list.map((d) => ({ file: files.saveNvTao(snap.draftId, snap.kind, d), bytes: d.length }));
      } catch (e) {
        why = errText(e);
        logger.warn({ err: e, runId: run.id, attempt }, "Chưa tải được ảnh nhân vật từ Muse");
        if (this.canceling()) return { finished: true };
        if (attempt < 3) await this.sleep(5 * (this.o.secondMs ?? 1000), false);
      }
    }
    if (!saved.length) {
      moveRun(this.db, run.id, "downloading", "needs_review", `Không tải được ${what} (${why}). Bấm "Mở trong Muse" để xem; không gửi lại (D9)`, {
        error: `không tải được ${what}`,
        doneAt: now(),
      });
      return { finished: true };
    }
    addDraftFiles(this.db, snap.draftId, run.id, snap.kind, saved);
    moveRun(this.db, run.id, "downloading", "done", `Đã tải ${saved.length} ${what} về máy (${formatBytes(saved.reduce((n, s) => n + s.bytes, 0))})`, { doneAt: now() });
    try {
      if (files) draftImageArrived(this.db, files, snap.draftId, snap.kind);
    } catch (e) {
      logger.warn({ err: e, runId: run.id }, "Chưa lưu được nhân vật");
      logRunEvent(this.db, run.id, "done", `Chưa lưu được nhân vật: ${errText(e)}`);
    }
    // Có master thì tự tạo tiếp hai ảnh còn lại (CON-82); bấm Huỷ thì thôi.
    const draft = snap.kind === "master" && !this.active?.cancelRequested ? getDraft(this.db, snap.draftId) : undefined;
    const master = draft && chosenFile(draftFiles(this.db, draft.id), "master");
    if (draft && master) insertNvRuns(this.db, run.batchId, draft, ["turnaround", "face"], master.file);
    return { finished: true, ok: true };
  }

  private chatUrl(runId: number): string | null {
    return (this.db.prepare("SELECT museChatUrl FROM runs WHERE id = ?").get(runId) as { museChatUrl: string | null }).museChatUrl;
  }

  /** D12: link là file Drive, tồn tại, không trong thùng rác, là video, nằm trong thư mục của lô. */
  private async checkVideoLink(video: string, folderId: string): Promise<{ ok: true; fileId: string } | { ok: false; reason: string; fileId?: string }> {
    const link = parseDriveLink(video);
    if (link?.kind !== "file") return { ok: false, reason: "không phải link file Google Drive" };
    try {
      const f = await this.gd.getFile(link.id);
      if (f.trashed) return { ok: false, reason: "file nằm trong thùng rác", fileId: f.id };
      if (!f.mimeType.startsWith("video/")) return { ok: false, reason: `file không phải video (${f.mimeType})`, fileId: f.id };
      if (!(f.parents ?? []).includes(folderId)) return { ok: false, reason: "file không nằm trong thư mục đã chọn", fileId: f.id };
      return { ok: true, fileId: f.id };
    } catch (e) {
      if (e instanceof GoogleApiError && (e.status === 403 || e.status === 404)) {
        return { ok: false, reason: "file không tồn tại hoặc service account không xem được", fileId: link.id };
      }
      return { ok: false, reason: `không kiểm tra được file (${errText(e)})`, fileId: link.id };
    }
  }

  private async writeStatusSafe(cfg: SheetConfig, run: RunRow, text: string): Promise<void> {
    try {
      await this.gs.writeStatus(cfg, run.rowNumber, text);
    } catch (e) {
      logger.warn({ err: e, runId: run.id }, "Không ghi được ô Trạng thái");
      logRunEvent(this.db, run.id, this.state(run.id), `Không ghi được ô Trạng thái "${text}": ${errText(e)}`);
    }
  }

  private timeoutMs() {
    return getSettings(this.db).timeoutMinutes * (this.o.minuteMs ?? 60_000);
  }

  private pauseMs() {
    const s = getSettings(this.db);
    const sec = s.pauseMinSec + (this.o.random ?? Math.random)() * Math.max(0, s.pauseMaxSec - s.pauseMinSec);
    return sec * (this.o.secondMs ?? 1000);
  }

  /** Ngủ; `wakeOnPause` thì bấm Tạm dừng sẽ đánh thức ngay. */
  private sleep(ms: number, wakeOnPause = true): Promise<void> {
    return new Promise((resolve) => {
      const t = setTimeout(done, ms);
      const active = this.active;
      function done() {
        clearTimeout(t);
        if (active && active.wake === done) active.wake = undefined;
        resolve();
      }
      if (wakeOnPause && active) active.wake = done;
    });
  }

  private batch(id: number): BatchRow | undefined {
    return this.db.prepare("SELECT id, spreadsheetId, tab, driveFolderId, status, pauseReason, source FROM batches WHERE id = ?").get(id) as BatchRow | undefined;
  }

  /** Dòng đã gửi (hoặc đang gửi) Muse của lô không còn chạy → Cần xem. */
  private markOrphans(batchId: number, message: string): void {
    for (const r of this.runs(batchId, SENT_STATES)) {
      moveRun(this.db, r.id, r.state, "needs_review", message, { error: "lô đã huỷ khi dòng đang chờ Muse", doneAt: now() });
      // CON-137: đang chờ Muse chèn hook thì bỏ dấu "đang chèn", video gốc vẫn giữ.
      if (r.anhPhase === HOOK_PHASE && !r.nvDraftId) setHookError(this.db, r.rowNumber, "lô bị huỷ khi Muse đang chèn hook");
    }
  }

  private runs(batchId: number, states: string[]): RunRow[] {
    return this.db
      .prepare(
        `SELECT id, batchId, rowNumber, state, inputSnapshot, requestText, overwrite, sentAt, tabSnapshot, museChatUrl, hookText, anhPhase, anhBaseline, nvDraftId, attempt, extraSends, extraSentAt, accountId, accountName FROM runs
         WHERE batchId = ? AND state IN (${states.map(() => "?").join(", ")}) ORDER BY rowNumber`,
      )
      .all(batchId, ...states) as RunRow[];
  }

  private state(runId: number): string {
    return (this.db.prepare("SELECT state FROM runs WHERE id = ?").get(runId) as { state: string }).state;
  }

  private setBatch(id: number, status: string, pauseReason: PauseReason | null): void {
    this.db.prepare("UPDATE batches SET status = ?, pauseReason = ? WHERE id = ?").run(status, pauseReason, id);
    logger.info({ batchId: id, status, pauseReason }, "Trạng thái lô");
  }

  /**
   * CON-218: khi tài khoản đang dùng báo hết token (`quota`), tự động tìm tài khoản Muse tiếp theo chưa hết token,
   * đóng trình duyệt của tài khoản cũ và chuyển sang tài khoản mới. Không còn tài khoản nào khả dụng thì trả `undefined`.
   */
  private async switchOnQuota(fromAcc: MuseAccount): Promise<MuseAccount | undefined> {
    const next = findNextAvailableAccount(this.db, fromAcc.id);
    if (!next) return undefined;
    await this.closeBot();
    setActiveMuseAccount(this.db, next.id);
    logger.info({ fromAccount: fromAcc.name, toAccount: next.name }, "Tự động đổi sang tài khoản Muse tiếp theo khi hết token");
    return next;
  }

  /** Xếp lại dòng vừa bị Muse báo hết lượt về `queued` để tài khoản Muse mới chạy tiếp, vẫn giữ đếm lượt đã gửi. */
  private requeueQuotaRun(run: RunRow, from: string, why: string, fromAcc: string, toAcc: string, screenshot?: string): void {
    const hadSent = !!run.sentAt;
    moveRun(
      this.db,
      run.id,
      from,
      "queued",
      `${why} (${fromAcc}) → tự động chuyển sang ${toAcc}, xếp lại hàng đợi`,
      {
        error: null,
        sentAt: null,
        museChatUrl: null,
        extraSends: (run.extraSends ?? 0) + (hadSent ? 1 : 0),
        extraSentAt: hadSent ? now() : (run.extraSentAt ?? null),
      },
      screenshot,
    );
  }
}

function pick(row: string[], cfg: SheetConfig): InputSnapshot {
  const get = (col: string) => (row[columnIndex(col)] ?? "").trim();
  return {
    image: get(cfg.colImage),
    shirt: cfg.colShirt ? get(cfg.colShirt) : "",
    prompt: get(cfg.colPrompt),
    video: get(cfg.colVideo),
    status: get(cfg.colStatus),
  };
}

/** Ô tool ghi theo yêu cầu người dùng trong khoảng này trước lúc gửi vẫn được tính (tab được chụp trước rồi mới gửi). */
const TOOL_EDIT_MARGIN_MS = 10 * 60_000;

/** Lô chạy kiểu Bảng (gửi lần lượt, mỗi dòng một tab riêng, chờ song song, D28): Bảng video và Bảng ảnh. */
export const isTabbed = (source: string | undefined) => source === "bang" || source === "anh" || source === "nv";

/** Tab riêng của một lượt trong cửa sổ bot (D28). Chế độ Luân phiên nhiều tài khoản dùng tiền tố `acc-<id>-` để định tuyến về đúng hồ sơ Chrome (CON-220). */
const tabOf = (runId: number) => `run-${runId}`;
const tabForAccount = (accountId: number, runId: number) => `acc-${accountId}-run-${runId}`;

function now(): string {
  return new Date().toISOString();
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
