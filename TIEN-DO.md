# Tiến độ dự án MASYS Video Generator

> Cập nhật lần cuối: **30/11/2026**, phát hành **v2.20.0** (CON-253: Nạp nhanh Cookie đăng nhập cho tài khoản Muse); trước đó cùng ngày đã phát hành **v2.19.2** (Cập nhật prompt hệ thống tạo video — thêm câu bắt buộc trả ra cả ảnh và video trong 1 lần chạy) và **v2.19.1** (CON-244: Chế độ Luân phiên và tự đổi tài khoản chỉ dùng tài khoản đã đăng nhập `Sẵn sàng`; tài khoản chưa đăng nhập không làm ngắt lô); trước đó ngày 28/11/2026 đã phát hành **v2.19.0** gom CON-242 và CON-243. Trước đó ngày 26/11/2026 đã phát hành **v2.18.2** (CON-223). Trước đó ngày 25/11/2026 đã phát hành **v2.18.1** (CON-222) và **v2.18.0** (CON-219, CON-220, CON-221). Trước đó CON-217 và CON-218 đã phát hành trong v2.17.0. Trước đó CON-138 (Muse luôn tạo ảnh và gửi vào khung chat trước rồi mới tạo video) đã phát hành trong v2.16.0. Trước đó CON-137 (Muse chèn hook theo clip mẫu bằng tin thứ hai trong cùng cuộc trò chuyện, bỏ ghép trên máy) đã phát hành trong v2.15.0. Trước đó CON-135 (bật Thêm hook thì cột Video không còn bị khuất; ô Video chỉ hiện bản có hook) và CON-136 (đã bật Thêm hook thì Tạo video luôn ghép hook, ô "Clip có chữ sẵn") đã phát hành trong v2.14.0. Trước đó phát hành v2.13.0 (CON-112: nút Bỏ chọn, giữ dòng đã chọn khi đổi trang, tải các dòng đã chọn thành một file zip; CON-113: cột Người mẫu tự điền từ Bảng ảnh, video tự đặt tên "Tên người mẫu + STT"). Trước đó phát hành v2.12.0 (CON-107: Bảng video chọn tất cả, chọn dòng xong, tải các dòng đã chọn). Trước đó phát hành v2.11.0 (CON-98, CON-99, CON-100). Trước đó CON-89, CON-90 và CON-91 (v2.10.0 đã phát hành: câu không hỏi lại, hủy lô dừng ngay, Bảng video tự chạy lại dòng lỗi). Trước đó CON-88 và CON-87 (v2.9.0 đã phát hành: tải ảnh ngay trên ô ảnh, ảnh face khung dọc 9:16). Trước đó CON-85 (v2.8.0 đã phát hành: nút Xem prompt, thẻ nhân vật có ảnh gốc, khung ảnh trong prompt). Trước đó CON-82 (v2.7.0 đã phát hành: tạo nhân vật chạy tự động đến hết). Trước đó CON-81 (v2.6.0 đã phát hành: tạo nhân vật ngay trong app bằng Muse). Trước đó CON-80 (v2.5.0 đã phát hành: nhân vật có ảnh 4 góc + ảnh mặt). Trước đó CON-78 (v2.4.0 đã phát hành: xuất ảnh từ Bảng ảnh sang Bảng video). Từ nay nhiều ticket gom vào một bản phát hành khi người phụ trách nói "phát hành". Trước đó CON-79 (v2.3.1 đã phát hành: sửa lỗi huỷ lô chặn cập nhật), CON-77 (v2.3.0 đã phát hành: Bảng ảnh — tạo ảnh nhân vật theo character sheet), CON-74 (v2.2.0 đã phát hành: thêm hook đầu video), CON-73 (v2.1.0 đã phát hành: chạy song song, mẫu hai mặt mới, tên KOL Fashion MASYS Video) — GĐ1–GĐ4 xong; GĐ5 "không Drive, không sheet" (spec v6.0 mục 17) theo góp ý 29/10: prompt giữ bối cảnh (CON-70), Bảng cục bộ + ảnh từ máy (CON-71), bot đính kèm ảnh + áo hai mặt (CON-52), tải video về (CON-72). File này được cập nhật trong PR của mỗi ticket CON.
> Muốn xem sơ đồ thành hình: bấm đúp **`TIEN-DO.html`** trong thư mục dự án (tạo lại bằng `npm run tien-do`).
> Đặc tả: [`SPEC-app-tao-video-ao.md`](SPEC-app-tao-video-ao.md) v6.3 · Linear: project **MASYS Video Generator**

**Tổng quan:** 58/58 ticket xong · GĐ1 8/8 🎉 · GĐ2 3/3 🎉 · GĐ3 3/3 🎉 · GĐ4 3/3 🎉 · GĐ5 5/5 🎉 · GĐ6 25/25 🎉 · GĐ7 11/11 🎉

```
[■■■■■■■■■■]  58/58 — xong CON-35…CON-52, CON-70…CON-74, CON-77…CON-85, CON-87…CON-91, CON-98…CON-100, CON-107, CON-112, CON-113, CON-135, CON-136, CON-137, CON-138, CON-217…CON-223, CON-242…CON-244, CON-253
```

## Sơ đồ kiến trúc theo trạng thái

Màu: 🟩 xong (đã merge) · 🟦 chờ duyệt (PR mở) · 🟨 đang làm · ⬜ chưa làm · 🟪 hệ thống bên ngoài

```mermaid
flowchart LR
    user(["👤 Người dùng"])

    subgraph PC["Máy Windows chạy tool (một tiến trình Node, 127.0.0.1)"]
        direction TB
        ui["Giao diện localhost<br/>khung: CON-35"]
        server["Server cục bộ Hono<br/>CON-35"]
        secrets["Nạp bí mật qua op run<br/>+ logger che bí mật<br/>CON-35"]
        db[("SQLite ngoài repo<br/>5 bảng §9<br/>CON-35")]

        sheet["SheetsClient + trang Kết nối sheet<br/>đọc tab, ánh xạ cột, bản chụp tab,<br/>ghi 1 ô Trạng thái<br/>CON-36"]
        scan["Quét và chọn dòng<br/>nhãn, ảnh thu nhỏ, giới hạn ngày<br/>CON-37"]
        editor["Chuẩn bị lô + Cài đặt mẫu<br/>prompt, yêu cầu thêm,<br/>thư mục Drive, xem trước, tạo lô<br/>CON-38"]
        bot["MuseBot (Playwright) + trang Bot Muse<br/>hồ sơ bot, đăng nhập/captcha,<br/>side chat mới, gửi, chụp lỗi<br/>CON-39"]
        queue["Hàng đợi chạy lô + kiểm tra D12<br/>theo dõi ô Video, sửa nhầm ô,<br/>tạm dừng / tiếp tục, khôi phục<br/>CON-40"]
        drive["DriveClient<br/>kiểm tra ảnh + ảnh thu nhỏ: CON-37<br/>liệt kê thư mục: CON-38<br/>kiểm tra video: CON-40"]
        progress["Tiến độ, lịch sử,<br/>nhật ký, Cài đặt<br/>CON-41"]
        pack["Bản zip + Mo-MASYS.bat<br/>cài khoá Google lần đầu (DPAPI),<br/>số phiên bản<br/>CON-43"]
        update["Kiểm tra / cập nhật / quay về<br/>phiên bản (GitHub Releases)<br/>CON-44"]
        download["Tải bản mới song song,<br/>tự thử lại, tải tiếp<br/>CON-45"]
        placing["Chuyển bản mới vào chỗ<br/>chịu được diệt virus giữ file<br/>CON-47"]
        bang["Màn hình Bảng +<br/>một nút Tạo video<br/>CON-49"]
        edit["Sửa ngay trên Bảng: ✎ ô, đọc lại trước khi ghi,<br/>dải prompt, thêm dòng, nhật ký sửa<br/>CON-50"]
        quick["Bắt đầu 4 bước ✅, kết nối sheet<br/>một bước, gợi ý tại chỗ, hướng dẫn gọn<br/>CON-51"]
        keepbg["Prompt giữ nguyên bối cảnh và nền<br/>(mẫu yêu cầu, đoạn ghép áo)<br/>CON-70"]
        localtable["Bảng cục bộ: 4 ô ảnh chọn từ máy,<br/>nhập từ sheet, lọc / chia trang<br/>CON-71"]
        twoside["Bot đính kèm ảnh vào Muse<br/>+ áo hai mặt (4 ảnh, 1 video)<br/>CON-52"]
        videodl["Tải video về máy: xem / tải /<br/>xoá / dọn; Bảng mới thành chính<br/>CON-72"]
        parallel["Chạy song song 1–6 video, mỗi dòng<br/>một tab; mẫu hai mặt mới;<br/>tên KOL Fashion MASYS Video<br/>CON-73"]
        hook["Thêm hook đầu video: clip hook +<br/>câu hook (chung hôm nay / riêng),<br/>ghép bằng ffmpeg, giữ bản gốc<br/>CON-74"]
        anh["Bảng ảnh + Nhân vật: Muse tạo ảnh<br/>theo character sheet, ảnh quay lưng,<br/>giới hạn ảnh riêng<br/>CON-77"]
        xuat["Xuất ảnh đã chọn sang<br/>Bảng video<br/>CON-78"]
        anhmat["Nhân vật có 2 ảnh:<br/>4 góc + mặt<br/>CON-80"]
        taonv["Tạo nhân vật trong app:<br/>master, turnaround, face<br/>CON-81"]
        tudong["Tạo nhân vật tự động<br/>đến hết<br/>CON-82"]
        khung["Khung ảnh trong prompt<br/>tạo nhân vật<br/>CON-83"]
        anhgoc["Thẻ nhân vật có<br/>ảnh gốc<br/>CON-84"]
        xemprompt["Nút Xem prompt<br/>trên nhân vật<br/>CON-85"]
        facedoc["Ảnh face khung dọc 9:16<br/>CON-87"]
        otaianh["Tải ảnh ngay trên ô ảnh<br/>CON-88"]
        khonghoi["Câu không hỏi lại<br/>trong yêu cầu video<br/>CON-89"]
        huyngay["Hủy lô là dừng ngay<br/>CON-90"]
        chaylai["Bảng video tự chạy lại<br/>tối đa 3 lần<br/>CON-91"]
        tabtrang["Muse trắng trang<br/>tự mở tab mới làm lại<br/>CON-98"]
        matanh["Tin thiếu ảnh tự gửi lại,<br/>nhận diện lỗi 502<br/>CON-99"]
        nvbang["Trang Nhân vật dạng bảng,<br/>lọc theo khu vực<br/>CON-100"]
        tailoat["Bảng video: chọn tất cả,<br/>tải các dòng đã chọn<br/>CON-107"]
        taizip["Bỏ chọn, giữ chọn qua trang,<br/>tải một file zip<br/>CON-112"]
        tenvideo["Cột Người mẫu,<br/>tên video theo người mẫu<br/>CON-113"]
        hookcot["Bật hook không khuất cột Video,<br/>ô Video chỉ hiện bản có hook<br/>CON-135"]
        hookchay["Bật hook thì Tạo video luôn ghép hook,<br/>ô Clip có chữ sẵn<br/>CON-136"]
        musehook["Muse chèn hook theo clip mẫu<br/>(tin thứ hai), bỏ ghép trên máy<br/>CON-137"]
        anhtruoc["Muse luôn tạo ảnh trước,<br/>rồi tạo video từ ảnh đó<br/>CON-138"]
        multiacc["Quản lý nhiều tài khoản Muse<br/>(Multi-Profile)<br/>CON-217"]
        autoswitch["Tự động đổi tài khoản Muse<br/>khi hết token<br/>CON-218"]
        hidewin["Tự thu nhỏ cửa sổ Chrome &<br/>tự trả lời khi Muse hỏi lại<br/>CON-219"]
        roundrobin["Chạy song song nhiều tài khoản<br/>(Luân phiên, 20–30 luồng)<br/>CON-220"]
        usageproxy["Đọc % token còn lại &<br/>Proxy riêng từng tài khoản<br/>CON-221"]
        proxyux["Hỗ trợ IP:Port:User:Pass,<br/>ô Proxy trên bảng & nút Thử<br/>CON-222"]
        minfix["Giữ cửa sổ Chrome thu nhỏ<br/>cả khi mở tab mới & gửi<br/>CON-223"]
        closeram["Tự đóng Chrome phụ giải phóng RAM<br/>khi xong lô / hết token<br/>CON-242"]
        notify["Âm báo & thông báo màn hình<br/>khi lô xong / tạm dừng<br/>CON-243"]
        readyonly["Luân phiên chỉ bật tài khoản<br/>đã đăng nhập (Sẵn sàng)<br/>CON-244"]
        logo["Logo MASYS: tab Chrome,<br/>thanh trên cùng, Trang chủ<br/>CON-48"]
        shirt["Ghép ảnh áo: cột Ảnh áo,<br/>ảnh thu nhỏ, đoạn ghép áo<br/>trong yêu cầu gửi Muse<br/>CON-46"]
    end

    subgraph EXT["Bên ngoài"]
        gsheets[("Google Sheets")]
        gdrive[("Google Drive")]
        chrome["Chrome<br/>hồ sơ bot"]
        muse["Meta Muse AI"]
        op["1Password"]
    end

    user --> ui --> server
    server --> scan & editor & progress
    scan --> sheet
    editor --> drive
    server --> queue
    queue --> sheet & drive & bot
    queue --> db
    progress --> db
    sheet -- "ánh xạ cột" --> db
    sheet -- "service account" --> gsheets
    drive -- "service account" --> gdrive
    bot --> chrome --> muse
    muse -- "MCP: lưu video" --> gdrive
    muse -- "MCP: ghi link ô Video" --> gsheets
    op -. "op run" .-> secrets --> server
    pack -- "khoá đã mã hoá" --> secrets
    update --> pack
    update --> download
    update --> placing
    placing --> logo
    logo --> bang
    bang --> edit
    bang --> quick
    shirt --> keepbg
    quick --> localtable
    localtable --> twoside
    twoside --> videodl
    videodl --> parallel
    parallel --> chrome
    videodl --> hook
    parallel --> anh
    anh --> xuat
    anh --> anhmat
    anhmat --> taonv
    taonv --> tudong
    tudong --> khung
    tudong --> anhgoc
    anhgoc --> xemprompt
    khung --> facedoc
    anhgoc --> otaianh
    otaianh --> khonghoi
    khonghoi --> huyngay
    huyngay --> chaylai
    chaylai --> tabtrang
    tabtrang --> matanh
    matanh --> nvbang
    nvbang --> tailoat
    tailoat --> taizip
    taizip --> tenvideo
    xuat --> tenvideo
    tenvideo --> hookcot
    hookcot --> hookchay
    hookchay --> musehook
    musehook --> anhtruoc
    bot --> multiacc
    multiacc --> autoswitch
    autoswitch --> hidewin
    autoswitch --> roundrobin
    roundrobin --> usageproxy
    usageproxy --> proxyux
    hidewin --> minfix
    roundrobin --> closeram
    roundrobin --> readyonly
    queue --> notify
    scan --> shirt
    editor --> shirt

    classDef done fill:#c8f0c8,stroke:#2e7d32,color:#10300f
    classDef review fill:#cfe3ff,stroke:#1f5fbf,color:#0c2550
    classDef doing fill:#fff1b8,stroke:#b38600,color:#3d2e00
    classDef todo fill:#eeeeee,stroke:#9e9e9e,color:#333333
    classDef ext fill:#ead9ff,stroke:#6a3fb5,color:#2a1250

    class ui,server,secrets,db,sheet,scan,editor done
    class drive done
    class bot done
    class queue done
    class progress done
    class pack done
    class update done
    class download done
    class shirt done
    class placing done
    class logo done
    class bang done
    class edit done
    class quick done
    class keepbg done
    class localtable done
    class twoside done
    class videodl done
    class parallel done
    class hook done
    class anh done
    class xuat done
    class anhmat done
    class taonv done
    class tudong done
    class khung done
    class anhgoc done
    class xemprompt done
    class facedoc done
    class otaianh done
    class khonghoi done
    class huyngay done
    class chaylai done
    class tabtrang done
    class matanh done
    class nvbang done
    class tailoat done
    class taizip done
    class tenvideo done
    class hookcot done
    class hookchay done
    class musehook done
    class anhtruoc done
    class multiacc done
    class autoswitch done
    class hidewin done
    class roundrobin done
    class usageproxy done
    class proxyux done
    class minfix done
    class closeram done
    class notify done
    class readyonly done
    class gsheets,gdrive,chrome,muse,op ext
```

## Bảng ticket (Giai đoạn 1, spec §15)

| # | Ticket | Nội dung | Trạng thái | PR | Hoàn thành |
|---|---|---|---|---|---|
| 1 | [CON-35](https://linear.app/conducdaudan/issue/CON-35) | Khung dự án: Node + TS, server cục bộ + giao diện, SQLite, op run | 🟩 Xong | [#1](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/1) | 26/10/2026 |
| 2 | [CON-36](https://linear.app/conducdaudan/issue/CON-36) | Google: service account, đọc tab, ánh xạ cột, ghi 1 ô Trạng thái | 🟩 Xong | [#2](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/2) | 26/10/2026 |
| 3 | [CON-37](https://linear.app/conducdaudan/issue/CON-37) | Quét và chọn dòng, nhãn, ảnh thu nhỏ, giới hạn ngày | 🟩 Xong | [#4](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/4) | 26/10/2026 |
| 4 | [CON-38](https://linear.app/conducdaudan/issue/CON-38) | Chỉnh yêu cầu, chọn thư mục Drive, xem trước | 🟩 Xong | [#5](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/5) | 26/10/2026 |
| 5 | [CON-39](https://linear.app/conducdaudan/issue/CON-39) | MuseBot: hồ sơ bot, đăng nhập/captcha, chat mới, gửi, chụp lỗi | 🟩 Xong | [#6](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/6) | 26/10/2026 |
| 6 | [CON-40](https://linear.app/conducdaudan/issue/CON-40) | Chạy lượt + kiểm tra D12, phát hiện sửa nhầm ô, khôi phục | 🟩 Xong | [#7](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/7) | 27/10/2026 |
| 7 | [CON-41](https://linear.app/conducdaudan/issue/CON-41) | Tiến độ, lịch sử lô, nhật ký, Cài đặt | 🟩 Xong | [#8](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/8) | 27/10/2026 |
| 8 | [CON-42](https://linear.app/conducdaudan/issue/CON-42) | Chạy đủ 12 tiêu chí với sheet thật, bàn giao | 🟩 Xong | [#9](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/9) | 27/10/2026 |

## Bảng ticket (Giai đoạn 2 — phát hành cho đội, spec §15)

| # | Ticket | Nội dung | Trạng thái | PR | Hoàn thành |
|---|---|---|---|---|---|
| 9 | [CON-43](https://linear.app/conducdaudan/issue/CON-43) | Đóng gói zip chạy ngay, cài khoá Google lần đầu, số phiên bản | 🟩 Xong | [#10](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/10) | 27/10/2026 |
| 10 | [CON-44](https://linear.app/conducdaudan/issue/CON-44) | Kiểm tra và cập nhật phiên bản ngay trong tool | 🟩 Xong | [#11](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/11) | 27/10/2026 |
| 11 | [CON-45](https://linear.app/conducdaudan/issue/CON-45) | Sửa lỗi: cập nhật tải chậm / đứng khi mạng chập chờn (v1.0.2) | 🟩 Xong | [#13](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/13) | 28/10/2026 |

## Bảng ticket (Giai đoạn 3 — theo góp ý của đội, spec v4.4)

| # | Ticket | Nội dung | Trạng thái | PR | Hoàn thành |
|---|---|---|---|---|---|
| 12 | [CON-46](https://linear.app/conducdaudan/issue/CON-46) | Ghép ảnh áo vào ảnh người mẫu rồi tạo video (cột Ảnh áo, v1.1.0) | 🟩 Xong | [#14](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/14) | 28/10/2026 |
| 13 | [CON-47](https://linear.app/conducdaudan/issue/CON-47) | Sửa lỗi: cập nhật báo EPERM khi diệt virus giữ file (v1.1.1) | 🟩 Xong | [#15](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/15) | 28/10/2026 |
| 14 | [CON-48](https://linear.app/conducdaudan/issue/CON-48) | Thêm logo MASYS (tab Chrome, thanh trên cùng, Trang chủ), thử cập nhật từ v1.1.1 (v1.1.2) | 🟩 Xong | [#16](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/16) | 28/10/2026 |

## Bảng ticket (Giai đoạn 4 — một màn hình, spec v5.0 mục 16)

| # | Ticket | Nội dung | Trạng thái | PR | Hoàn thành |
|---|---|---|---|---|---|
| 15 | [CON-49](https://linear.app/conducdaudan/issue/CON-49) | Màn hình Bảng + một nút Tạo video (v1.2.0) | 🟩 Xong | [#17](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/17) | 28/10/2026 |
| 16 | [CON-50](https://linear.app/conducdaudan/issue/CON-50) | Sửa ngay trên Bảng: prompt, link ảnh, dải prompt, thêm dòng (v1.3.0) | 🟩 Xong | [#18](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/18) | 28/10/2026 |
| 17 | [CON-51](https://linear.app/conducdaudan/issue/CON-51) | Bắt đầu nhanh và hướng dẫn gọn (v1.4.0) | 🟩 Xong | [#19](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/19) | 28/10/2026 |

(CON-52 "Áo hai mặt" chuyển sang GĐ5 theo spec v6.0.)

## Bảng ticket (Giai đoạn 5 — không Drive, không sheet, spec v6.0 mục 17)

| # | Ticket | Nội dung | Trạng thái | PR | Hoàn thành |
|---|---|---|---|---|---|
| 18 | [CON-70](https://linear.app/conducdaudan/issue/CON-70) | Prompt giữ nguyên bối cảnh và nền (v1.4.1) | 🟩 Xong | [#20](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/20) | 29/10/2026 |
| 19 | [CON-71](https://linear.app/conducdaudan/issue/CON-71) | Bảng cục bộ + ảnh chọn từ máy + nhập từ sheet (v1.5.0) | 🟩 Xong | [#21](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/21) | 29/10/2026 |
| 20 | [CON-52](https://linear.app/conducdaudan/issue/CON-52) | Bot đính kèm ảnh vào Muse + áo hai mặt (v1.6.0) | 🟩 Xong | [#22](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/22) | 29/10/2026 |
| 21 | [CON-72](https://linear.app/conducdaudan/issue/CON-72) | Tải video về máy, xem / tải / xoá / dọn; Bảng mới thành màn hình chính (v2.0.0) | 🟩 Xong | [#23](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/23) | 29/10/2026 |
| 22 | [CON-73](https://linear.app/conducdaudan/issue/CON-73) | Chạy song song tối đa 6 video, mẫu hai mặt mới, đổi tên app (v2.1.0) | 🟩 Xong | [#24](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/24) | 30/10/2026 |

## Bảng ticket (Giai đoạn 6 — theo góp ý sau v2.1, spec v6.2–v6.3)

| # | Ticket | Nội dung | Trạng thái | PR | Hoàn thành |
|---|---|---|---|---|---|
| 23 | [CON-74](https://linear.app/conducdaudan/issue/CON-74) | Thêm hook đầu video: clip hook + câu hook, ghép bằng ffmpeg (v2.2.0) | 🟩 Xong | [#25](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/25) | 02/11/2026 |
| 24 | [CON-77](https://linear.app/conducdaudan/issue/CON-77) | Bảng ảnh: tạo ảnh nhân vật theo character sheet, ảnh quay lưng, giới hạn ảnh riêng (v2.3.0) | 🟩 Xong | [#26](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/26) | 03/11/2026 |
| 25 | [CON-78](https://linear.app/conducdaudan/issue/CON-78) | Xuất ảnh từ Bảng ảnh sang Bảng video (v2.4.0) | 🟩 Xong | [#28](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/28) | 03/11/2026 |
| 26 | [CON-79](https://linear.app/conducdaudan/issue/CON-79) | Sửa lỗi: huỷ lô đang tạm dừng để lại dòng đang chờ Muse, chặn cập nhật (v2.3.1) | 🟩 Xong | [#27](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/27) | 03/11/2026 |
| 27 | [CON-80](https://linear.app/conducdaudan/issue/CON-80) | Nhân vật có 2 ảnh: 4 góc và mặt (v2.5.0) | 🟩 Xong | [#30](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/30) | 04/11/2026 |
| 28 | [CON-81](https://linear.app/conducdaudan/issue/CON-81) | Tạo nhân vật ngay trong app bằng Muse (v2.6.0) | 🟩 Xong | [#32](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/32) | 04/11/2026 |
| 29 | [CON-82](https://linear.app/conducdaudan/issue/CON-82) | Tạo nhân vật chạy tự động đến hết (v2.7.0) | 🟩 Xong | [#34](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/34) | 04/11/2026 |
| 30 | [CON-83](https://linear.app/conducdaudan/issue/CON-83) | Thêm khung ảnh vào prompt tạo nhân vật (v2.8.0) | 🟩 Xong | [#36](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/36) | 04/11/2026 |
| 31 | [CON-84](https://linear.app/conducdaudan/issue/CON-84) | Thẻ nhân vật có ảnh gốc (v2.8.0) | 🟩 Xong | [#37](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/37) | 04/11/2026 |
| 32 | [CON-85](https://linear.app/conducdaudan/issue/CON-85) | Nút Xem prompt trên nhân vật (v2.8.0) | 🟩 Xong | [#38](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/38) | 04/11/2026 |
| 33 | [CON-87](https://linear.app/conducdaudan/issue/CON-87) | Ảnh face khung dọc 9:16 (v2.9.0) | 🟩 Xong | [#40](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/40) | 05/11/2026 |
| 34 | [CON-88](https://linear.app/conducdaudan/issue/CON-88) | Tải ảnh ngay trên ô ảnh của thẻ nhân vật (v2.9.0) | 🟩 Xong | [#40](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/40) | 05/11/2026 |
| 35 | [CON-89](https://linear.app/conducdaudan/issue/CON-89) | Thêm câu không hỏi lại vào yêu cầu video (v2.10.0) | 🟩 Xong | [#42](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/42) | 05/11/2026 |
| 36 | [CON-90](https://linear.app/conducdaudan/issue/CON-90) | Hủy lô là dừng ngay, đóng cửa sổ bot (v2.10.0) | 🟩 Xong | [#43](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/43) | 05/11/2026 |
| 37 | [CON-91](https://linear.app/conducdaudan/issue/CON-91) | Bảng video tự chạy lại dòng lỗi, tối đa 3 lần (v2.10.0) | 🟩 Xong | [#44](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/44) | 05/11/2026 |
| 38 | [CON-98](https://linear.app/conducdaudan/issue/CON-98) | Muse trắng trang thì tự mở tab mới làm lại (v2.11.0) | 🟩 Xong | [#46](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/46) | 05/11/2026 |
| 39 | [CON-99](https://linear.app/conducdaudan/issue/CON-99) | Tin thiếu ảnh tự gửi lại, nhận diện lỗi 502 (v2.11.0) | 🟩 Xong | [#47](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/47) | 06/11/2026 |
| 40 | [CON-100](https://linear.app/conducdaudan/issue/CON-100) | Trang Nhân vật dạng bảng, xem ảnh toàn màn hình, lọc khu vực (v2.11.0) | 🟩 Xong | [#48](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/48) | 06/11/2026 |
| 41 | [CON-107](https://linear.app/conducdaudan/issue/CON-107) | Bảng video: chọn tất cả, chọn dòng xong, tải các dòng đã chọn (v2.12.0) | 🟩 Xong | [#50](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/50) | 07/11/2026 |
| 42 | [CON-112](https://linear.app/conducdaudan/issue/CON-112) | Bảng video: nút Bỏ chọn, giữ dòng đã chọn khi đổi trang, tải thành một file zip (v2.13.0) | 🟩 Xong | [#52](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/52) | 09/11/2026 |
| 43 | [CON-113](https://linear.app/conducdaudan/issue/CON-113) | Bảng video: cột Người mẫu tự điền từ Bảng ảnh, video tự đặt tên "Tên người mẫu + STT" (v2.13.0) | 🟩 Xong | [#53](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/53) | 09/11/2026 |
| 44 | [CON-135](https://linear.app/conducdaudan/issue/CON-135) | Bảng video: bật Thêm hook thì cột Video bị khuất; ô Video chỉ hiện bản có hook (v2.14.0) | 🟩 Xong | [#55](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/55) | 10/11/2026 |
| 45 | [CON-136](https://linear.app/conducdaudan/issue/CON-136) | Bảng video: đã bật Thêm hook thì Tạo video luôn ghép hook; ô "Clip có chữ sẵn" (v2.14.0) | 🟩 Xong | [#57](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/57) | 10/11/2026 |
| 46 | [CON-137](https://linear.app/conducdaudan/issue/CON-137) | Bảng video: Muse chèn hook theo clip mẫu bằng tin thứ hai, bỏ ghép trên máy (v2.15.0) | 🟩 Xong | [#59](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/59) | 10/11/2026 |
| 47 | [CON-138](https://linear.app/conducdaudan/issue/CON-138) | Bảng video: Muse luôn tạo ảnh và gửi vào khung chat trước, rồi mới tạo video từ ảnh đó (v2.16.0) | 🟩 Xong | [#61](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/61) | 10/11/2026 |
| 48 | [CON-217](https://linear.app/conducdaudan/issue/CON-217) | Quản lý nhiều tài khoản Muse (Multi-Profile): thêm, đăng nhập và chuyển đổi hồ sơ Chrome riêng (v2.17.0) | 🟩 Xong | [#63](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/63) | 24/11/2026 |
| 49 | [CON-218](https://linear.app/conducdaudan/issue/CON-218) | Tự động đổi sang tài khoản Muse tiếp theo khi tài khoản đang chạy hết token (v2.17.0) | 🟩 Xong | [#64](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/64) | 24/11/2026 |
| 50 | [CON-219](https://linear.app/conducdaudan/issue/CON-219) | Bot Muse: tự thu nhỏ cửa sổ Chrome khi chạy lô và tự trả lời thúc giục khi Muse hỏi lại (v2.18.0) | 🟩 Xong | [#66](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/66) | 25/11/2026 |
| 51 | [CON-220](https://linear.app/conducdaudan/issue/CON-220) | Chạy song song nhiều tài khoản Muse cùng lúc (chế độ Luân phiên / Lần lượt, tổng luồng tới 20–30 video, v2.18.0) | 🟩 Xong | [#67](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/67) | 25/11/2026 |
| 52 | [CON-221](https://linear.app/conducdaudan/issue/CON-221) | Trang Tài khoản Muse: đọc % token / hạn mức còn lại, kiểm tra tất cả phiên và gắn Proxy riêng (v2.18.0) | 🟩 Xong | [#68](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/68) | 25/11/2026 |
| 53 | [CON-222](https://linear.app/conducdaudan/issue/CON-222) | Tối ưu gắn Proxy đa luồng: hỗ trợ định dạng IP:Port:User:Pass, nhập trực tiếp trên bảng và nút Kiểm tra Proxy (v2.18.1) | 🟩 Xong | [#70](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/70) | 25/11/2026 |
| 54 | [CON-223](https://linear.app/conducdaudan/issue/CON-223) | Sửa lỗi cửa sổ Chrome tự bật lại lên màn hình khi mở tab mới để gửi yêu cầu Muse (v2.18.2) | 🟩 Xong | [#72](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/72) | 26/11/2026 |
| 55 | [CON-242](https://linear.app/conducdaudan/issue/CON-242) | Tự động đóng các cửa sổ Chrome chạy ngầm để giải phóng RAM khi lô chạy xong hoặc tài khoản phụ hết token (v2.19.0) | 🟩 Xong | [#74](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/74) | 28/11/2026 |
| 56 | [CON-243](https://linear.app/conducdaudan/issue/CON-243) | Âm báo và thông báo màn hình khi lô chạy xong hoặc tạm dừng cần xử lý (v2.19.0) | 🟩 Xong | [#75](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/75) | 28/11/2026 |
| 57 | [CON-244](https://linear.app/conducdaudan/issue/CON-244) | Chế độ Luân phiên và tự đổi tài khoản chỉ dùng tài khoản đã đăng nhập (Sẵn sàng); tài khoản chưa đăng nhập không làm ngắt lô (v2.19.1) | 🟩 Xong | [#77](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/77) | 30/11/2026 |
| 58 | [CON-253](https://linear.app/conducdaudan/issue/CON-253) | Nạp nhanh Cookie đăng nhập cho tài khoản Muse (hỗ trợ dán chuỗi Cookie khi thêm hoặc sửa tài khoản, v2.20.0) | 🟩 Xong | [#80](https://github.com/Bach1711/MASYS-VIDEO-GENERATOR/pull/80) | 30/11/2026 |

## Nhật ký cập nhật

- **30/11/2026 · Phát hành v2.20.0** (CON-253).
- **30/11/2026 · CON-253** (xong, đã gộp vào main, đã phát hành v2.20.0): hỗ trợ nạp nhanh chuỗi Cookie khi mua tài khoản (dạng `pass|wd=1920x1080; datr=...; hatch_sess=...`, `wd=...; hatch_sess=...` hoặc JSON Cookie) ngay khi thêm tài khoản mới hoặc trong mục **▶ Sửa / Cookie → Nạp Cookie** của từng tài khoản trên trang Bot Muse. Tool nạp Cookie thẳng vào hồ sơ Chrome riêng của tài khoản đó, tự mở ngầm trang Muse để kiểm tra phiên và chuyển sang **Sẵn sàng** (kèm % hạn mức token nếu có).
- **30/11/2026 · Phát hành v2.19.2** (Cập nhật prompt hệ thống tạo video: thêm câu bắt buộc trả ra cả ảnh và video trong 1 lần chạy).
- **30/11/2026 · Phát hành v2.19.1** (CON-244).
- **30/11/2026 · CON-244** (xong, đã gộp vào main, đã phát hành v2.19.1): chế độ Luân phiên (`round_robin`) và tự đổi tài khoản (`findNextAvailableAccount`) giờ chỉ chọn các tài khoản đã đăng nhập (`readyAt != null` và `quotaExhaustedAt == null`); các tài khoản mới thêm còn ở trạng thái *Cần đăng nhập* không bị mở trình duyệt lên. Nếu 1 tài khoản đang chạy Luân phiên bị văng đăng nhập giữa chừng, tool tự đánh dấu tài khoản đó về *Cần đăng nhập*, đóng trình duyệt của riêng tài khoản đó và chuyển dòng sang cho các tài khoản sẵn sàng còn lại chạy tiếp, không làm tạm dừng lô.
- **28/11/2026 · Phát hành v2.19.0** (CON-242 + CON-243).
- **28/11/2026 · CON-243** (xong, đã gộp vào main, đã phát hành v2.19.0): thêm âm báo nhẹ (tạo trực tiếp bằng `AudioContext`) và thông báo góc màn hình (`Web Notification` + đổi tiêu đề tab trình duyệt `✅ Đã xong lô #N` / `⚠️ Tạm dừng lô #N`) khi lô chuyển từ Đang chạy sang Xong hoặc Tạm dừng. Có ô bật/tắt (`settings.soundNotify`, mặc định bật) và nút **🔔 Nghe thử chuông** tại trang Bot Muse.
- **28/11/2026 · CON-242** (xong, đã gộp vào main, đã phát hành v2.19.0): ở chế độ Luân phiên nhiều tài khoản, tài khoản nào hết token giữa chừng và đã tải xong các tab dở của nó thì tự động đóng ngay hồ sơ Chrome của tài khoản đó (`closeAccount`) trong lúc các tài khoản khác vẫn chạy tiếp. Khi cả lô hoàn thành (`done`), tool tự động đóng các hồ sơ Chrome phụ mở thêm (`closeExtraProfiles`) để giải phóng RAM cho máy tính.
- **26/11/2026 · Phát hành v2.18.2** (CON-223).
- **26/11/2026 · CON-223** (xong, đã gộp vào main, đã phát hành v2.18.2): sửa lỗi khi chạy lô mà cửa sổ Chrome của bot vẫn tự bật lại lên màn hình lúc mở tab mới (`ctx.newPage()`) hoặc lúc bấm gửi. Truyền cờ `--start-minimized` khi khởi chạy Chrome, hạ `maximized -> normal -> minimized` qua CDP để Windows không bỏ qua lệnh, và tự thu nhỏ lại ngay sau khi tạo tab mới cũng như sau khi bấm Gửi (áp dụng cho cả tài khoản chính lẫn các tài khoản phụ chạy Luân phiên).
- **25/11/2026 · Phát hành v2.18.1** (CON-222).
- **25/11/2026 · CON-222** (xong, đã gộp vào main, đã phát hành v2.18.1): hỗ trợ tự nhận diện định dạng Proxy 4 phần phổ biến tại Việt Nam (`IP:Port:User:Pass` hoặc `socks5://IP:Port:User:Pass`), đưa ô nhập Proxy kèm nút **Lưu** và nút **Thử** (kiểm tra kết nối và xác thực Proxy trực tiếp) ra ngay cột **Proxy** trên bảng tài khoản và ô nhập Proxy ngay tại dòng **+ Thêm tài khoản Muse**.
- **25/11/2026 · Phát hành v2.18.0** (CON-219 + CON-220 + CON-221).
- **25/11/2026 · CON-221** (xong, đã gộp vào main, đã phát hành v2.18.0): bảng tài khoản trên trang Bot Muse hiển thị thêm cột **Hạn mức / Token** (đọc % hạn mức tuần và số token bổ sung còn lại trên Muse), cột **Proxy** (hỗ trợ đặt `http://`, `https://`, `socks5://` kèm `user:pass@host:port` riêng cho từng hồ sơ Chrome), thống kê nhanh **Phiên tốt: X/Y**, **Tác vụ đang chạy** và nút **Kiểm tra tất cả phiên**.
- **25/11/2026 · CON-220** (xong, đã gộp vào main, đã phát hành v2.18.0): thêm chế độ **Luân phiên** (`round_robin`) bên cạnh **Lần lượt** (`sequential`) trên trang Bot Muse. Khi chọn Luân phiên, hàng đợi mở và chạy đồng thời mọi tài khoản Muse chưa hết token, phân bổ các dòng theo vòng tròn theo số luồng ảnh (`maxImageStreams` 1–6) và số luồng video (`maxVideoStreams` 1–6) của từng tài khoản, tối đa tới **Tổng luồng tối đa** (`totalParallelLimit` 1–30, mặc định 20). Mỗi tài khoản đếm thời gian nghỉ giữa hai lần gửi độc lập; tài khoản hết token giữa chừng tự rút lui và các tài khoản khác gánh tiếp. Nâng giới hạn video/ảnh mỗi ngày tối đa ở Cài đặt lên 500.
- **25/11/2026 · CON-219** (xong, đã gộp vào main, đã phát hành v2.18.0): tự thu nhỏ (minimize) cửa sổ Chrome của bot xuống thanh Taskbar khi chạy lô tự động hoặc sau khi kiểm tra thấy đã đăng nhập xong (bật/tắt ở trang Bot Muse, mặc định bật); khi người dùng bấm Mở trình duyệt hoặc Muse đòi đăng nhập/captcha thì cửa sổ tự hiện lại. Trong lúc chờ video, nếu Muse hỏi lại (`asking`) thay vì làm, bot tự gửi tin trả lời thúc giục *"Được, hãy làm ngay theo đúng yêu cầu trên, không cần hỏi lại."* ngay trong cuộc trò chuyện đó (tối đa 2 lần) trước khi coi là thất bại.

- **24/11/2026 · Phát hành v2.17.0** (CON-217 + CON-218).
- **24/11/2026 · CON-218** (xong, đã gộp vào main, đã phát hành v2.17.0): khi đang chạy lô (Bảng video, Bảng ảnh, Tạo nhân vật, Bảng theo sheet) mà tài khoản đang dùng báo hết lượt (`quota`), tool ngừng gửi mới trên tài khoản đó, chờ tải nốt các tab đã gửi đang chạy dở, đánh dấu tài khoản hết token, rồi tự động đóng trình duyệt, chuyển sang tài khoản Muse tiếp theo chưa hết token và chạy tiếp các dòng còn lại (kể cả dòng vừa bị báo hết lượt). Ghi lại tên tài khoản vào từng lượt (`runs.accountId`, `runs.accountName`). Khi mọi tài khoản đều hết lượt thì lô mới tạm dừng.
- **24/11/2026 · CON-217** (xong, đã gộp vào main, đã phát hành v2.17.0): quản lý nhiều tài khoản Muse theo cơ chế Multi-Profile ở trang **⚙ Nâng cao → Bot Muse**. Máy nâng cấp giữ nguyên hồ sơ `bot-profile` hiện tại làm **Tài khoản 1**; thêm tài khoản mới vào `bot-profiles/acc-<id>`, mở trình duyệt đăng nhập riêng từng tài khoản, chuyển đổi tài khoản đang dùng, đổi tên, đặt lại hết token, xoá tài khoản (khoá đổi/xoá khi đang có lô chạy). Đầu trang Bảng video và Bảng ảnh hiện tên tài khoản Muse đang dùng.

- **10/11/2026 · Phát hành v2.16.0** (CON-138).
- **10/11/2026 · CON-138** (xong, đã gộp vào main, đã phát hành v2.16.0): người phụ trách muốn Muse luôn tạo ảnh và gửi vào khung chat trước rồi mới tạo video từ ảnh đó. Tool tự thêm câu 2 bước (nguyên văn đã duyệt) vào mọi yêu cầu tạo video, kể cả mẫu đã lưu riêng; đoạn ghép áo gốc đổi thành gửi ảnh vừa ghép trước.
- **10/11/2026 · Phát hành v2.15.0** (CON-137).
- **10/11/2026 · CON-137** (xong, đã gộp vào main, đã phát hành v2.15.0): người phụ trách thấy video về vẫn là clip hook nối vào đầu, còn thử tay trên Muse thì Muse chèn hook đúng ý. Đổi cách làm: video người mẫu về thì bot gửi tin thứ hai trong cùng cuộc trò chuyện kèm clip hook mẫu và câu của người phụ trách, tải video có hook về; dòng chỉ Xong khi có bản có hook; mỗi dòng có hook tính 2 lượt; Ghép lại hook mở lại cuộc trò chuyện cũ. Bỏ bộ ghép ffmpeg, câu hook, ô Clip có chữ sẵn. Thử tay bằng script trên Muse thật (dòng 124): Muse trả video có hook khoảng 80 giây sau khi gửi.
- **10/11/2026 · Phát hành v2.14.0** (CON-135 + CON-136).
- **10/11/2026 · CON-136** (xong, đã gộp vào main, đã phát hành v2.14.0): đã tích Thêm hook trên Bảng thì trang xác nhận Tạo video tích sẵn ô hook (bỏ tích được); ô "Clip có chữ sẵn" cho clip đã có câu chữ: tool chỉ ghép clip, không vẽ thêm câu. Thử trên Chrome với bản sao dữ liệu thật: chọn dòng 124, 125 → trang xác nhận đã tích hook; tích Clip có chữ sẵn ở dòng 124 rồi Ghép lại hook → video 21,1 giây, chỉ còn chữ có sẵn của clip, không còn chữ chồng.
- **10/11/2026 · CON-135** (xong, đã gộp vào main, đã phát hành v2.14.0): người phụ trách báo bật Thêm hook thì bảng khuyết phần video và hook "không chạy". Xem dữ liệu thật: dòng 124, 125 đã ghép hook xong (video 21 giây) nhưng cột Video bị đẩy ra ngoài màn hình; hai lượt đầu của dòng 124 chạy không hook vì trang xác nhận không tự tích ô hook (để CON-136). Sửa: Bảng video dùng hết chiều ngang, ô Video chỉ hiện bản có hook, đang ghép thì chưa cho xem / tải. Thử trên Chrome với bản sao dữ liệu thật ở 1366 px và 1920 px: không phải kéo ngang, bấm ▶ dòng 124 phát đúng bản có hook 21,1 giây.
- **09/11/2026 · Phát hành v2.13.0** (CON-112 + CON-113).
- **09/11/2026 · CON-113** (xong, đã gộp vào main, đã phát hành v2.13.0): cột Người mẫu trên Bảng video, app tự điền tên + ảnh mặt khi xuất từ Bảng ảnh (cả dòng đã xuất trước đây); video tự đặt tên "Illya Osipov 01", dòng lẻ "Video 01", số không dùng lại. Thử trên Chrome: 2 nhân vật, 5 dòng xuất + 2 dòng lẻ với video thật; tải một dòng ra "Ngọc Ánh 01.mp4", zip giải nén bằng Explorer ra đúng 7 tên.
- **09/11/2026 · CON-112** (xong, đã gộp vào main, đã phát hành v2.13.0): Bảng video có nút Bỏ chọn (mọi trang), dòng đã chọn giữ khi đổi trang / lọc / tìm, và Tải các dòng đã chọn gom thành một file zip `Video nguoi mau <ngày> <giờ>.zip`. Thử trên Chrome với 60 dòng, 2 trang: chọn ở cả hai trang, tải 9 video thật (77 MB) ra một zip; giải nén bằng Explorer và Expand-Archive đều ra đủ 9 file giống hệt bản gốc.
- **07/11/2026 · CON-107** (xong, đã gộp vào main, đã phát hành v2.12.0): Bảng video có nút Chọn tất cả, Chọn dòng xong và Tải các dòng đã chọn (mỗi dòng một file, có hook thì bản có hook). Thử trên Chrome với 12 video thật: tải đủ 12, đúng tên.
- **06/11/2026 · CON-100** (xong, đã gộp vào main, đã phát hành v2.11.0): trang Nhân vật thành bảng gọn, bấm ảnh xem toàn màn hình, lọc theo khu vực, nhân vật cũ chọn khu vực ngay trên dòng. Thử với bản sao 14 nhân vật thật.
- **06/11/2026 · CON-99** (xong, đã gộp vào main, đã phát hành v2.11.0): tìm ra gốc lỗi mất ảnh và trang trắng trên Muse thật: Muse tự làm mới ô chat sau khi mở cuộc trò chuyện mới. Bot chờ đủ 3 giây, đếm ảnh trong tin đã gửi, thiếu thì tự gửi lại tối đa 3 lần, nhận ra lỗi 502. Chạy thật 12/12 ảnh đạt.
- **05/11/2026 · CON-98** (xong, đã gộp vào main, đã phát hành v2.11.0): Bảng video, Bảng ảnh, Tạo nhân vật tự xử lý khi Muse trắng trang: chờ trang ổn định, điền lại tối đa 2 lần, thay tab tối đa 3 tab, tất cả trước khi bấm Gửi nên không tốn lượt. Test bằng Muse giả, chưa chạy thật.
- **05/11/2026 · CON-91** (xong, đã gộp vào main, đã phát hành v2.10.0): dòng lỗi ở Bảng video tự chạy lại sau khi các video khác xong, tổng tối đa 3 lần; 3 dòng lỗi liên tiếp thì tạm dừng lô. D9 đổi riêng cho Bảng video. Nhận biết Muse hỏi lại mới ở mức cơ bản, chưa có mẫu thật.
- **05/11/2026 · CON-90** (xong, đã gộp vào main, đã phát hành v2.10.0): hủy lô chạy bằng tab đóng cửa sổ bot và dừng ngay; dòng chưa gửi Đã hủy, dòng đã gửi Cần xem.
- **05/11/2026 · CON-89** (xong, đã gộp vào main, đã phát hành v2.10.0): tool tự thêm câu dặn Muse không hỏi lại vào cuối mọi yêu cầu tạo video trên Bảng video, kể cả khi đã lưu mẫu riêng.
- **05/11/2026 · CON-88** (xong, đã gộp vào main, đã phát hành v2.9.0): bỏ 3 dòng chọn file trên thẻ nhân vật, mỗi ô ảnh có dấu +, chọn file xong tự tải lên.
- **05/11/2026 · CON-87** (xong, đã gộp vào main, đã phát hành v2.9.0): prompt face đổi từ vuông 1:1 sang dọc 9:16; prompt master và turnaround không đổi. Chưa thử với Muse thật.
- **04/11/2026 · CON-85** (xong, đã gộp vào main, đã phát hành v2.8.0): nhân vật tạo trong app có nút **Xem prompt**, hiện mô tả và prompt đã tạo ra từng ảnh đang chọn, có nút Sao chép. Không thêm cột dữ liệu.
- **04/11/2026 · CON-84** (xong, đã gộp vào main, đã phát hành v2.8.0): thẻ nhân vật hiện ảnh gốc, ảnh 4 góc khung ngang, ảnh mặt; thêm / đổi ảnh gốc ngay trên thẻ. Không thêm cột dữ liệu.
- **04/11/2026 · CON-83** (xong, đã gộp vào main, đã phát hành v2.8.0): prompt master ghi dọc 9:16, prompt face ghi vuông 1:1; turnaround giữ nguyên 16:9, Muse thật đã làm đúng. Khung 9:16 và 1:1 chưa thử với Muse thật.
- **04/11/2026 · CON-82** (xong, đã duyệt và gộp vào main, đã phát hành v2.7.0): sau lần chạy thử thật đầu tiên, một lần bấm **Tạo nhân vật** tạo đủ 3 ảnh, có turnaround là tự lưu; trang Nhân vật có mục **Đang tạo**. Đã xác nhận với Muse thật: gửi không kèm ảnh, tải ảnh master. Chưa thử với Muse thật: đính kèm master, khung 16:9.
- **04/11/2026 · CON-81** (xong, đã duyệt và gộp vào main, đã phát hành v2.6.0): nút **Tạo nhân vật** trên trang Nhân vật (D35, spec 17.14): 12 tiêu chí, nút nhờ AI điền ô trống, Muse tạo ảnh master rồi turnaround và face, lưu vào thư viện. Migration 14 chỉ thêm, đã thử trên bản sao dữ liệu thật. Chưa chạy với Muse thật.
- **04/11/2026 · CON-80** (xong, đã duyệt và gộp vào main, đã phát hành v2.5.0): trang **Nhân vật** có hai ô **Ảnh 4 góc** và **Ảnh mặt** (D32, spec 17.13); bot gửi ảnh 4 góc rồi ảnh mặt, ảnh mặt không bắt buộc, nhân vật cũ 1 ảnh vẫn chạy. Mẫu tạo ảnh dặn không chép trang phục trong ảnh nhân vật. Migration 13 chỉ thêm cột, đã thử trên bản sao dữ liệu thật. Chưa chạy với Muse thật.
- **03/11/2026 · CON-78** (xong, đã duyệt và gộp vào main, đã phát hành v2.4.0): **v2.4.0** — **Xuất sang Bảng video** (D34, spec 17.13). Bảng ảnh: tích dòng → **📤 Xuất sang Bảng video** → xem trước (Mẫu trước / Mẫu sau từng dòng, "Sẽ thêm N dòng", dòng chưa có ảnh mặt trước hoặc đang tạo bị bỏ qua) → mỗi dòng thành một dòng Bảng video mới: ảnh chính mặt trước → Mẫu trước, ảnh chính quay lưng → Mẫu sau, file **chép** vào `tep\anh` (xoá độc lập, D26). Dòng ảnh ghi **Đã xuất → dòng #N** (mở dòng đó trên Bảng video; ghi rõ nếu dòng đã bị xoá), lọc **Đã xuất**; xuất lại phải tích xác nhận, dòng cũ vẫn giữ. Không thêm migration (dùng cột `exportedBangRowId` có từ v2.3.0). 1 test mới, ảnh chụp giao diện.

- **03/11/2026 · CON-79** (xong, đã duyệt và gộp vào main, đã phát hành v2.3.1): **v2.3.1** — sửa lỗi người phụ trách báo: máy 2.1.0 không bấm được *Cập nhật lên v2.3.0* vì "lô 26 còn dòng đang chờ Muse" dù lô đã huỷ. Nguyên nhân: Huỷ một lô đang tạm dừng chỉ huỷ dòng chưa gửi; dòng đã gửi giữ trạng thái *đang chờ* mãi. Sửa: huỷ lô thì dòng đã gửi → **Cần xem** (không gửi lại, D9), dòng đang kiểm tra → Đã huỷ; mở tool thì gỡ dòng kẹt trong lô đã huỷ / đã xong; chặn cập nhật chỉ tính lô chưa kết thúc. Đã gỡ tay dòng kẹt trên máy người phụ trách (có sao lưu). 3 test mới.

- **03/11/2026 · CON-77** (xong, đã duyệt và gộp vào main, đã phát hành v2.3.0): **v2.3.0** — **Bảng ảnh** độc lập với Bảng video (D31–D33, spec 6.3 mục 17.13). Trang **Nhân vật**: nhiều nhân vật, mỗi nhân vật một file character sheet người dùng tự thêm (lưu ở `tep\nhan-vat`, không đóng gói vào app). Bảng ảnh: mỗi dòng nhân vật + prompt + ô Quay lưng; thêm dòng / dán nhiều prompt; lọc, tìm, chia trang; ▶ Tạo ảnh → xem trước → bot gửi character sheet (ảnh 1) + yêu cầu trong cuộc trò chuyện mới, chạy song song như Bảng video; ảnh về tải xuống `tep\anh-tao` (chỉ tải khi ảnh đã xong và ổn định, bỏ ảnh trùng character sheet); dòng Quay lưng xin tin thứ hai trong cùng cuộc trò chuyện sau khi đã tải mặt trước. ◀ ▶ / ☆ chọn ảnh chính / ⬇ / 🗑; Dọn tất cả. Giới hạn ảnh mỗi ngày riêng (mặc định 100); mẫu tạo ảnh / mẫu quay lưng ở Cài đặt. 302 test đạt. **Chưa thử với Muse thật** (chưa thấy giao diện ảnh của Muse).

- **02/11/2026 · CON-74** (xong, đã duyệt và gộp vào main): **v2.2.0** — **hook đầu video** theo video mẫu `2914.Fleetwood Mac Hoodie.mp4` (D30, spec 17.12). Ô **Thêm hook** trên thanh nút Bảng → ô **Câu hook chung hôm nay** (nhớ trong ngày) và cột **Hook**: clip hook riêng từng dòng (người dùng tự lấy từ YouTube) + câu hook riêng (trống = câu chung). Xem trước Tạo video báo dòng thiếu clip / câu. Video Muse về → tool ghép trên máy bằng **ffmpeg đi kèm** (clip giữa khung 1080×1920 nền đen, câu chữ đen nền trắng bo góc vẽ bằng Chrome, mờ 0,5 giây sang video, không tiếng), ghép lần lượt, tool mở lại thì ghép tiếp; **giữ bản gốc**, tải bản có hook `…_hook.mp4`; nút **Ghép hook / Ghép lại hook** không tốn lượt Muse. Đã ghép thật với đoạn sân khấu của video mẫu + `1.mp4`: ~3,5 giây/video, khung chữ khớp mẫu, tiếng Việt + emoji đúng. 286 test đạt.

- **30/10/2026 · CON-73** (xong, đã gộp và phát hành; chưa gửi thử thật 4–6 dòng): **v2.1.0** — **chạy song song** (D28): bot gửi lần lượt, mỗi dòng một cuộc trò chuyện trong tab riêng, chờ tối đa N video cùng lúc (Cài đặt *Số video chạy cùng lúc* 1–6, mặc định 3); video xong trước tải trước, luôn gắn đúng dòng; tạm dừng / đăng nhập / hết lượt / giới hạn ngày thì ngừng gửi mới nhưng vẫn tải nốt; mở lại tool thì mở lại mọi cuộc trò chuyện đang dở, không gửi lại; ước lượng thời gian chia theo N. Đo thật trước khi làm (3 lượt, đồng ý): Muse làm 3 video cùng lúc. **Mẫu hai mặt mới** (đội duyệt): cắt cảnh sang quay lưng có cử động nhẹ thay vì xoay người. **Đổi tên** thành *KOL Fashion MASYS Video* (D29), zip tên mới + zip tên cũ để bản trước tự cập nhật; thư mục dữ liệu giữ nguyên. Spec v6.1. 272 test đạt.
- **29/10/2026 · CON-72** (xong, đã duyệt và gộp vào main): **v2.0.0** — Bảng là màn hình chính (`/`); Bảng theo sheet chuyển vào ⚙ Nâng cao (`/bang-sheet`). Muse xong video thì bot **tự tải video về máy** (đọc video trong chat, kiểm tra MP4, thử 3 lần; không được → Cần xem, không gửi lại); cột Video có ▶ xem / ⬇ tải (`MASYS_<dòng>_<ngày-giờ>.mp4`) / 🗑 xoá; **Xoá dòng đã chọn** và **Dọn tất cả** (cho biết dung lượng giải phóng, không xoá dòng đang chạy); xem trước lô có ước lượng thời gian; Bắt đầu nhanh 2 bước, máy mới không cần khoá Google. Sửa lỗi lưu nhầm link `/thread/new` khi Muse đổi link chậm. **Gửi thử thật 3 lượt** (đồng ý): dòng một ảnh chạy trọn, video tự tải về; dòng ghép áo lộ lỗi link (đã sửa); dòng hai mặt gửi đúng. 258 test đạt.
- **29/10/2026 · CON-52** (xong, đã duyệt và gộp vào main): **v1.6.0** — Bảng mới có nút **▶ Tạo video**: trang xem trước (kiểu *Một ảnh người mẫu* / *Ghép áo một mặt* / *Áo hai mặt*, ảnh đính kèm theo thứ tự, yêu cầu gửi Muse, yêu cầu thêm chung); bot đính kèm ảnh từ máy, chỉ bấm Gửi khi Muse hiện đủ ảnh; video hiện trong chat → **Xong** + nút *Mở trong Muse ↗*; "Video not found" → Cần xem ngay; tool mở lại giữa chừng thì mở lại đúng cuộc trò chuyện, không gửi lại; lọc Đang chạy / Xong / Cần xem; 3 mẫu yêu cầu sửa được ở Cài đặt; dùng chung hàng đợi và giới hạn ngày với Bảng theo sheet. **Gửi thử thật 2 lượt** (đồng ý): bot gửi đúng, nhưng Muse trả "Video not found" cả hai lần (Chrome thường cũng vậy, lỗi phía Muse). 244 test đạt.

- **29/10/2026 · CON-71** (xong, đã duyệt và gộp vào main): **dò bot (17.7) đạt**: Muse nhận nhiều ảnh đính kèm một lần; một lượt gửi thật (đã đồng ý, ảnh dòng 2 từ máy) ra video 720×1280, 10 giây ngay trong chat sau ≈4 phút, giữ nền; bot đọc được file MP4 từ trang. **v1.5.0**: **Bảng mới (đang thử)** ở ⚙ Nâng cao: 4 ô ảnh Mẫu trước / Áo trước / Mẫu sau / Áo sau chọn từ máy hoặc kéo thả (JPG, PNG, WEBP ≤ 20 MB, tool chép vào thư mục dữ liệu), thêm dòng (một dòng trống, hoặc nhiều ảnh → mỗi ảnh một dòng), sửa prompt, dải prompt, chọn mọi dòng sẵn sàng, nhãn Sẵn sàng / Thiếu dữ liệu, lọc Tất cả / Hôm nay / Chưa tạo / Thiếu dữ liệu / Đã có video, tìm, 50 dòng một trang, ảnh tải dần, dung lượng đang dùng; **Nhập từ Google Sheet** chỉ đọc (xem trước "Sẽ thêm N dòng", bỏ dòng đã có video / đã nhập). Giới hạn ngày mặc định 100, tối đa 150 (D25). Nút Tạo video của Bảng mới có ở v1.6.0. Thử 100 dòng giả + nhập thật 5 dòng từ sheet Muse; 230 test đạt.
- **29/10/2026 · CON-70** (xong, đã duyệt và gộp vào main): theo góp ý của đội ngày 29/10 (Google Doc "Tool tạo video", thẻ Take note), **spec v6.0** (mục 17, D21–D27): ảnh chọn từ máy và bot đính kèm vào Muse, video tải về máy và xem / tải / xoá trên Bảng, bỏ Google Sheet và Drive (chỉ giữ nút nhập từ sheet), áo hai mặt = 4 ảnh ghép trước–trước / sau–sau ra một video, giới hạn ngày mặc định 100; tạo CON-71, CON-72, sửa CON-52 theo v6.0. **v1.4.1** (D27): mẫu yêu cầu gửi Muse thêm *"Giữ nguyên nền, bối cảnh và ánh sáng của ảnh người mẫu…"* và *"Từ prompt dưới đây chỉ lấy động tác, biểu cảm và cách quay; bỏ qua mọi mô tả bối cảnh…"*; đoạn ghép áo đổi thành *"chỉ thay chiếc áo, giữ nguyên khuôn mặt, tóc, dáng, tư thế, nền, bối cảnh và ánh sáng…"*. Máy dùng mẫu gốc tự nhận câu mới, máy đã sửa mẫu giữ bản của mình. Test cập nhật + test mới cho D27.

- **28/10/2026 · CON-51** (xong, đã duyệt và gộp vào main): **bắt đầu nhanh và hướng dẫn gọn** (spec v5.0 mục 16.5). Chưa kết nối sheet thì trang chủ là **4 bước có dấu ✅** (khoá Google · dán link sheet · đăng nhập Muse · thư mục Drive lưu video; bước 4 thêm theo yêu cầu người phụ trách); đủ bước thì Bảng không hiện gì, thiếu bước nào Bảng chỉ nhắc bước đó; mở lại được ở **⚙ Nâng cao → Các bước bắt đầu**. **Kết nối sheet một bước** (`/ket-noi`): dán link → tool kiểm tra quyền sửa, tự chọn tab (tab chưa kết nối đoán đủ 4 cột), tự đoán cột kèm tên tiêu đề → **Xác nhận** → về Bảng; đoán thiếu cột mới đưa sang chọn cột; **+ Thêm sheet** dùng luồng này. **Đăng nhập Muse**: Mở cửa sổ Muse → tự đăng nhập → Kiểm tra; tool nhớ lần thấy Muse sẵn sàng (cột mới `settings.museReadyAt`, migration chỉ thêm; cũng ghi khi gửi Muse thành công, xoá khi Muse đòi đăng nhập lại), không tự mở Chrome khi mở tool. **Thư mục Drive gốc** dán ngay ở bước 4, báo khi chưa có thư mục con "Video". Gợi ý tại chỗ: nút Tạo video, ô Lưu video vào, "Hôm nay x/5 · còn N", ô tích dòng không chọn được. **Hướng dẫn** gọn trong tool (`/huong-dan`, có bảng xử lý khi tạm dừng) thay trang giới thiệu cũ; **README** còn ~1 trang, bản cũ chuyển thành `HUONG-DAN-CHI-TIET.md`; `HUONG-DAN.txt` trong zip theo 4 bước. Đã chạy luồng như máy sạch (SQLite trống) với sheet + Drive thật, không bot, không ghi sheet: chưa có khoá → Cài khoá; dán link → tự chọn `Trang tính1`, đoán đúng 5 cột → Xác nhận → Bảng; dán thư mục → nhận thư mục con "Video"; chụp màn hình sáng/tối.

- **28/10/2026 · CON-50** (xong, đã duyệt và gộp vào main): **sửa ngay trên Bảng** (spec v5.0 mục 16.3, D18). Nút **✎** (ô trống: **+**) ở prompt, ảnh người mẫu, ảnh áo → **Lưu lên sheet**. Trước khi ghi tool đọc lại ô: khác giá trị lúc bắt đầu sửa → không ghi, báo *"Ô này vừa được người khác sửa"* và hiện giá trị mới (bấm Lưu lần nữa để ghi đè có chủ ý); ô là công thức → không ghi. Link ảnh kiểm tra như F3 trước khi ghi. **+ Thêm dòng** ghi vào dòng trống đầu tiên sau dòng có dữ liệu cuối (ở bất kỳ cột nào), tab hết dòng thì thêm dòng trống vào cuối tab. **Dải prompt ▾**: áp cho các dòng (*3-6, 9*, sẵn các dòng đang tích) hoặc dải xuống tới dòng cuối; báo *"Sẽ thay prompt của N dòng"* để xác nhận; bỏ qua dòng đang tạo video / đã có video (trừ khi tích) / đã cùng prompt; dòng bị sửa giữa lúc xem trước và lúc ghi thì không ghi. Dòng đang trong lô khoá sửa (không có ✎). Ghi bằng một lệnh `values.batchUpdate` RAW, chỉ cột Prompt / Ảnh / Ảnh áo, Google phải xác nhận đúng từng ô; ô Video / Trạng thái bị chặn ngay trong `SheetsClient`. Mỗi ô ghi vào bảng SQLite mới `sheet_edits` (migration chỉ thêm) và hiện ở **Nhật ký → Ô đã sửa từ Bảng**. Bot khi so bản chụp tab bỏ qua ô tool vừa ghi theo yêu cầu người dùng (nếu ô còn đúng giá trị đó), nên sửa dòng khác trên Bảng lúc lô chạy không làm lô dừng nhầm vì "Muse sửa ô khác". CLAUDE.md cập nhật quy tắc ghi sheet theo D18. Đã thử với sheet thật trên tab thử **"Thử CON-50"** (người phụ trách cho phép tool tạo): thêm 2 dòng, sửa prompt, xung đột, link sai, dải prompt; tab `Trang tính1` không bị ghi; chụp màn hình sáng/tối.

- **28/10/2026 · CON-49** (xong, đã duyệt và gộp vào main): **màn hình Bảng** theo góp ý của đội ("giao diện nhiều nút, hướng dẫn dài"), spec **v5.0** (mục 16, D17–D20). Trang chủ là bảng đọc từ tab sheet (nhớ tab dùng lần trước): ảnh người mẫu + ảnh áo (bấm xem lớn), prompt, video ▶, nhãn trạng thái. Tích chọn / **Chọn mọi dòng chưa có video** (không vượt số còn lại hôm nay) → **Tạo video** tạo lô với mặc định (thư mục con "Video" trong thư mục gốc, mẫu trong Cài đặt, prompt trong sheet) và chạy luôn; mọi kiểm tra cũ giữ nguyên (quét lại, Ghi đè D10, giới hạn ngày D13, không chạy chồng lô). Trạng thái từng lượt hiện trên bảng; bảng tự làm mới (5 giây khi chạy, 30 giây khi rảnh; sheet đổi mà đang chọn dòng thì chỉ báo). Tạm dừng / Tiếp tục / Huỷ và báo "đăng nhập Muse rồi bấm Tiếp tục" ngay trên bảng. Xem yêu cầu gửi Muse từng dòng (tải khi bấm). Theo góp ý người phụ trách khi duyệt: ô **Lưu video vào** (thư mục con trong thư mục gốc hoặc dán link, nhớ lần trước bằng cookie) và **+ Thêm sheet** (Kết nối sheet, lưu xong quay về Bảng). Trang cũ vào **⚙ Nâng cao**. Sửa thêm: ảnh thu nhỏ tải trùng khi nhiều dòng chung một ảnh (đôi khi ô xám); dấu nháy trong CSS bị mã hoá nên phông Segoe UI không áp dụng. Đã thử **chỉ đọc** với sheet thật (20 dòng, có ảnh áo dòng 5), chụp màn hình sáng/tối.

- **28/10/2026 · CON-48** (xong, đã duyệt và gộp vào main): **logo MASYS** từ file người phụ trách gửi (PNG 1600×1600 nền trong suốt). Tab Chrome và thanh trên cùng dùng phần vòng tròn có nút play cắt từ logo (chữ quá nhỏ sẽ nhoè); Trang chủ có logo đầy đủ trên khung nền tối cố định (dòng "VIDEO GENERATOR" màu xanh đậm vẫn rõ ở chế độ tối). Ảnh thu nhỏ bằng `scripts/logo.mjs`, nằm sẵn trong code (`src/web/logoData.ts`, ~145 KB) nên bản zip không thêm file; đường dẫn ảnh kèm số phiên bản để Chrome lấy ảnh mới sau khi cập nhật. Bản này cũng dùng để thử cập nhật trong tool từ v1.1.1 (sau bản sửa EPERM).

- **28/10/2026 · CON-47** (xong, đã duyệt và gộp vào main): **sửa lỗi cập nhật** phát hiện trên máy thứ hai (v1.0.0 → v1.1.0: tải xong nhưng báo `EPERM: operation not permitted, rename …`). Nguyên nhân: phần mềm diệt virus quét file vừa giải nén và giữ file, nên Windows không cho đổi tên thư mục; code cũ chỉ thử một lần. Bản v1.1.1: bị giữ file thì chờ tăng dần rồi thử lại (tới ~20 giây), vẫn không được thì **sao chép** thư mục sang chỗ mới; dọn thư mục tạm / bản cũ không được thì để lần sau, không làm hỏng việc cập nhật; trang cập nhật báo đang chờ quét; lỗi bằng tiếng Việt. Đã tái hiện trên Windows (PowerShell giữ `node.exe`): đổi tên thẳng báo đúng EPERM; code mới chờ ~8 giây rồi chuyển được, giữ lâu hơn thì sao chép thành công.

- **28/10/2026 · CON-46** (xong, đã duyệt và gộp vào main): **ghép ảnh áo** theo góp ý của đội (spec v4.4). Người phụ trách đã thử tay trên Muse: Muse ghép áo vào ảnh người mẫu rồi tạo video theo prompt trong cùng một lượt. Tool: **Kết nối sheet** thêm cột tuỳ chọn **Ảnh áo** (tự nhận tiêu đề "Ảnh áo", không lẫn với cột "Ảnh"); **Quét** hiện 2 ảnh thu nhỏ, link ảnh áo hỏng → *Thiếu dữ liệu*, ô trống → chạy như cũ; yêu cầu gửi Muse của dòng có ảnh áo có thêm **đoạn ghép áo** (phỏng theo câu người phụ trách đã thử) ngay dưới ảnh người mẫu, dòng không có thì không có; **Cài đặt** có khung **Đoạn ghép áo**; mẫu đã sửa tay mà thiếu chỗ `{doan_ghep_ao}` thì Cài đặt và Xem trước cảnh báo; trước khi gửi, ảnh áo đổi so với lúc tạo lô → *Cần xem*. Migration chỉ thêm cột. Đã thử chỉ đọc với sheet thật: tool nhận đúng cột E "Ảnh áo", đọc được ảnh áo dòng 5, xem trước đúng. Góp ý ~100 video/ngày: người phụ trách chốt để sau (đặt 50 trong Cài đặt là đủ).

- **28/10/2026 · CON-45** (xong, đã duyệt và gộp vào main): **sửa lỗi cập nhật trong tool** phát hiện khi thử trên máy thứ hai (tải đứng ở 4.5/50 MB, 16 phút sau báo lỗi tiếng Anh). Nguyên nhân: GitHub giới hạn tốc độ **theo từng kết nối** (đo được khoảng 33 KB/giây mỗi kết nối), còn tool cũ tải một kết nối, không phát hiện kết nối đứng, không thử lại. Bản v1.0.2: tải **8 phần cùng lúc** rồi ghép (đo thật với GitHub: 6 kết nối ≈ 175 KB/giây, nhanh gấp khoảng 5 lần); 30 giây không nhận thêm dữ liệu thì tự ngắt và thử lại, **tải tiếp từ chỗ dừng**; vẫn hỏng thì giữ phần đã tải, bấm Cập nhật lần nữa để tải tiếp; trang cập nhật hiện tốc độ và *"Mạng chập chờn, đang thử lại (lần N/5)"*; mọi lỗi bằng tiếng Việt. Test với máy chủ giả đứng / ngắt / không hỗ trợ tải từng đoạn.

- **27/10/2026 · CON-44** (xong, đã duyệt và gộp vào main): **cập nhật ngay trong tool** (spec D16). Trang **Cài đặt** có khung **Phiên bản**: bản đang dùng, nút *Kiểm tra phiên bản*, bản mới kèm ghi chú thay đổi, nút **Cập nhật lên vX.Y.Z** và **Quay về vX.Y.Z**. Mỗi lần mở tool tự hỏi GitHub một lần; có bản mới thì hiện dải báo trên đầu trang, không tự cập nhật. Cập nhật: tải → so SHA-256 → giải nén vào `phien-banX.Y.Z` cạnh bản cũ → sao lưu `data.db` (giữ 3) → khởi động lại → báo *Đã cập nhật*. Nút bị khoá khi lô đang chạy hoặc có dòng đang gửi / chờ Muse. Bản mới không lên trong 60 giây (hoặc hỏng ngay khi chạy) thì tự quay về bản cũ và báo. Chỉ tải từ GitHub Releases của repo này. Lệnh `npm run release` + `CHANGELOG.md` để phát hành. Đã chạy thử trên máy với GitHub giả: v1.0.0 → cập nhật v1.0.1 (5 giây, cài đặt còn nguyên) → Quay về v1.0.0 → cập nhật lên bản hỏng v1.0.2 → tự quay về v1.0.0; cả trường hợp launcher bản mới hỏng. Thử thật với GitHub sau khi gộp và công khai repo.

- **27/10/2026 · CON-43** (xong, đã duyệt và gộp vào main): **bản zip cho người trong đội** (spec D15). Lệnh `npm run package` tạo `MASYS-Video-v1.0.0-win64.zip` (50 MB): Node chạy liền + tool đã dựng + `Mo-MASYS.bat` + `HUONG-DAN.txt`. Bấm đúp `Mo-MASYS.bat` thì tool bật và tự mở trình duyệt; bấm lần nữa khi đang chạy thì chỉ mở trang; cổng bị chiếm thì báo rõ. **Lần đầu mở**, mọi trang dẫn về **Cài khoá Google**: chọn file khoá `.json` → tool kiểm tra với Google → mã hoá DPAPI theo tài khoản Windows, lưu ở `%LOCALAPPDATA%masys-video` → tự khởi động lại. Cài đặt có **Đổi file khoá** (khoá khi lô đang chạy) và số phiên bản; số phiên bản hiện ở cuối mọi trang. Trang Bot Muse báo khi máy chưa cài Chrome. `check-secrets` quét được cả trong zip và báo file cấm. Đã chạy thử bản zip trên máy này với PATH không có Node: cài khoá thật, khởi động lại, đọc sheet thật, mở Chrome bot — đều được. Người phụ trách đã thử trên máy thứ hai: giải nén, bấm đúp, cài khoá, tool chạy được. Ghi nhận: ô chọn file khoá chỉ hiện file .json (file .txt phải chọn "All Files" hoặc đổi đuôi).

- **27/10/2026 · CON-42** (xong, đã duyệt và gộp vào main): **nghiệm thu với sheet, Drive và Muse thật: đạt cả 12 tiêu chí §12** (bảng kết quả ở spec §12.1). Sheet thử 20 dòng; lô #3 (dòng 4, 6, 9, 10, 11) thử cùng lúc §12.2/3/4/5/8/9, lô #4 thử quá thời gian §12.7; §12.6 và §12.10 đã đạt sáng nay ở CON-40; §12.11 `check-secrets` sạch; §12.12 giới hạn ngày chặn đúng. Hôm nay 7 video thật, mỗi dòng gửi Muse đúng một lần; cài đặt đã trả về 20 phút / 5 video. **README viết lại thành tài liệu bàn giao** (cài máy mới, service account, đăng nhập bot, xử lý tạm dừng, sửa selector). Phát hiện: sửa tay sheet trong lúc lô chạy bị coi là "Muse sửa ô khác" — đã ghi hướng dẫn, chờ người phụ trách quyết có nới quy tắc không.
- **27/10/2026 · CON-41** (xong, đã duyệt và gộp vào main): **theo dõi và cài đặt**. Trang lô có thêm nút **Huỷ lô** (dòng đang chờ Muse vẫn được theo dõi cho xong, các dòng chưa gửi thành *Đã huỷ*). Câu báo tạm dừng đúng chữ spec (*Cần đăng nhập lại Muse*, *Giao diện Muse thay đổi*, *Muse hết lượt*, *Đã đủ video trong ngày*, *Muse sửa nhầm ô*) và **dải báo trên đầu mọi trang** khi có lô đang chạy / tạm dừng. Trang mới **Lịch sử lô** (thời gian, sheet, số dòng, đếm Xong / Lỗi / Cần xem / Bỏ qua / Đã huỷ) và **Nhật ký** (mặc định chỉ lỗi, có link ảnh chụp màn hình, lọc theo lô). Trang **Cài đặt** đủ mục F7: thời gian chờ, khoảng nghỉ, giới hạn video/ngày (nhắc rủi ro khi > 5), địa chỉ trang Muse, nút Mở trình duyệt bot. Lệnh mới `npm run check-secrets` (§12.11): quét repo, SQLite và log, đã chạy trên máy thật, sạch.
- **27/10/2026 · CON-40** (xong, đã duyệt và gộp vào main): **chạy cả lô tự động**. Trang **Lô #N** có nút *Bắt đầu chạy* / *Tạm dừng* / *Tiếp tục*, bảng trạng thái từng dòng tự cập nhật (gửi lúc, xong lúc, link video, link cuộc trò chuyện Muse). Mỗi dòng đi đủ 8 bước F5: đọc lại dòng (đã có link → bỏ qua; lệch dòng → Cần xem + tạm dừng), chụp toàn tab, ghi *Đang chạy*, gửi Muse trong side chat mới, theo dõi ô Video mỗi 20 giây (tối đa 20 phút → *Cần xem: quá thời gian*, không gửi lại), kiểm tra link (file Drive, là video, đúng thư mục) và so tab (Muse sửa ô khác → *Cần xem* + tạm dừng), ghi *Xong*; nghỉ 20–60 giây giữa hai dòng. Tự tạm dừng khi cần đăng nhập lại Muse, giao diện Muse đổi, Muse hết lượt, đủ 5 video/ngày; Muse chờ duyệt → báo trên trang lô, bot không tự bấm. Tool tắt giữa chừng → mở lại không gửi lại, theo dõi nốt dòng dở. **Đã chạy thật với Muse** (lô #2): tắt tool giữa lượt (§12.10) và đăng xuất Muse giữa lô (§12.6) đều đúng; 2 video, mỗi dòng gửi đúng một lần.

- **26/10/2026 · CON-39** (xong, đã duyệt và gộp vào main): **bot Muse**. Chrome riêng của bot (hồ sơ nằm ngoài repo, có cửa sổ) do Playwright điều khiển; trang **Bot Muse** có nút *Mở trình duyệt bot* (người dùng tự đăng nhập, bot không gõ mật khẩu, không vượt captcha), *Kiểm tra trạng thái* (Sẵn sàng / Cần đăng nhập / Kiểm tra bảo mật / Giao diện đổi kèm ảnh chụp), *Gửi thử cho Muse* một dòng Chờ chạy. Bot mở **side chat mới** (Chats → New side chat), dán yêu cầu, nghỉ vài giây, bấm Send, lưu link cuộc trò chuyện; lỗi sau khi đã bấm Gửi thì chuyển *Cần xem*, không gửi lại (D9). Mọi chỗ bot nhìn trên trang Muse gom vào `museSelectors.ts` theo tên thật ghi nhận trên muse.ai. **Lần gửi thật đầu tiên thành công:** khoảng 4 phút sau Muse lưu video `Trang tính1_row2_….mp4` (1080×1920, 8 giây) vào thư mục Video và dán link vào ô C2. Ghi nhận: Muse xin duyệt trước khi lưu Drive / sửa Sheet (người dùng chọn Always allow); để CON-40 xử lý.
- **26/10/2026 · CON-38** (xong, đã duyệt và gộp vào main): nút **Chạy** ở trang quét giờ mở trang **Chuẩn bị lô**. Mỗi dòng có ô Prompt (điền sẵn từ sheet, sửa được) và ô *Yêu cầu thêm riêng*; có ô *Yêu cầu thêm chung cho cả lô*; chọn thư mục Drive lưu video từ các thư mục con của **MASYS Video** (chọn sẵn **Video**) hoặc dán link thư mục khác (tool kiểm tra thư mục có thật, không nằm trong thùng rác). **Xem trước** hiện nguyên văn yêu cầu gửi Muse theo mẫu §8.2 → **Tạo lô** lưu lô và các dòng (trạng thái *Chờ chạy*) vào máy; **chưa gửi Muse** (CON-39/40). Phần sửa không ghi ngược vào sheet (§12.4). Không tạo lô nếu sheet đổi sau khi xem trước, dòng đã nằm trong lô chưa xong, hoặc vượt giới hạn ngày. Thêm trang **Cài đặt** rút gọn: thư mục Drive gốc và **mẫu yêu cầu** (lưu / khôi phục mẫu gốc / báo chỗ trống gõ sai). Đã thử với sheet + Drive thật (DB tạm): ghép đúng link ảnh, thư mục Video, ô C2, link sheet; sheet không đổi ô nào.
- **26/10/2026 · CON-37** (xong, người phụ trách đã bấm thử, duyệt và gộp vào main): trang **Quét và chọn dòng**. Bảng mọi dòng có ảnh thu nhỏ (qua service account), prompt, trạng thái, nhãn *Sẵn sàng / Đã có video / Đang chạy / Thiếu dữ liệu* kèm lý do; Ghi đè từng dòng; Bỏ khoá có xác nhận; chọn bằng tích, khoảng `2-5, 8`, "Chọn mọi dòng chưa có video"; "Hôm nay: X/5 video" và khoá nút Chạy khi vượt. Nút Chạy hiện mới dẫn tới trang tóm tắt (gửi Muse làm từ CON-38). Sau khi người phụ trách bấm thử: danh sách quét gom theo **tên file → trang tính** thay cho mã file. Đã thử với sheet thật: dòng 2–3 Sẵn sàng, ảnh thu nhỏ hiện đúng.

- **26/10/2026 · CON-36** (xong, đã duyệt và gộp vào main): trang **Kết nối sheet** (dán link → danh sách tab → tự đoán 4 cột → lưu theo sheet + tab); báo *"Chia sẻ sheet cho (email service account) với quyền chỉnh sửa"* khi thiếu quyền hoặc chỉ có quyền xem; đọc toàn tab và dòng N; ghi đúng 1 ô Trạng thái (`RAW`, Google phải xác nhận đúng ô); bản chụp tab + so sánh. Đã thử với sheet thật: ghi D2 → chỉ D2 đổi → trả lại như cũ.

- **26/10/2026 · CON-35** (xong, đã duyệt và gộp vào main): khung Node + TypeScript, Hono chỉ nghe `127.0.0.1:4310`, SQLite (better-sqlite3) ở `%LOCALAPPDATA%\masys-video\data.db` với 5 bảng §9, nạp khoá service account qua `op run` (thiếu khoá thì báo rõ, không crash), logger pino che key/token/cookie/khoá PEM.
