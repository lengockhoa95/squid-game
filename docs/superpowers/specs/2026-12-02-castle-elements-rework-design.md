# Thủ Thành — làm lại Nguyên tố

Chốt với người dùng ngày 2026-12-02. Chỉ áp dụng cho **Thủ Thành**; các trò khác giữ nguyên hệ nguyên tố cũ (tên, hiệu ứng).

## 1. Chọn / đổi nguyên tố
- Đầu trận gán ngẫu nhiên như cũ, đổi được lúc giới thiệu/đếm ngược **và trong lúc nghỉ trước đợt 1** (miễn phí, không mất bậc).
- Từ đợt 1 trở đi **không đổi tự do** nữa. Muốn đổi: mua **Đá Chuyển Hóa** (`ESWAP`, 80 vàng) → được chọn lại 1 lần trong lúc nghỉ; đổi sang nguyên tố khác thì **mất 1 bậc** (tối thiểu bậc 1). Chọn lại đúng nguyên tố cũ thì không mất bậc (vẫn tiêu đá).
- `PlayerState.elementRepick` (boolean) = đang giữ lượt đổi từ đá.
- Hook mới: `allowElementPick(id)` (theo người) và `onElementPicked(id, from, to)`.
- **Đá Nguyên Tố** (`ESTONE`): giữ nguyên tác dụng (+1 bậc, tối đa 5). Chú thích hiện đúng bậc tiếp theo của nguyên tố đang dùng.

## 2. Tên (chỉ Thủ Thành)
| id | Tên | Vai trò | Hồi chiêu | Bậc 5 |
|---|---|---|---|---|
| EARTH | Bàn Thạch | Khống chế | 6s | Địa Long Thức Tỉnh |
| FIRE | Liệt Hỏa | Sát thương | 7s | Hỏa Sơn Phun Trào |
| WATER | Huyền Thủy | Hỗ trợ | 7s | Thủy Ngục |
| THUNDER | Cuồng Lôi | Sát thương | 6s | Thiên Lôi Giáng Thế |
| WIND | Thiên Phong | Khống chế | 6s | Bão Táp |
| DARK | U Minh | Khống chế | 8s | Hắc Dạ |
| SWAP | Càn Khôn | Hỗ trợ | 9s | Đảo Ngược Thời Không |
| CLONE | Huyễn Ảnh | Sát thương | 10s | Thiên Ảnh Phân Thân |
| BLINK | Hư Không | Cơ động | 6s | Thuấn Sát |

Bảng dữ liệu: `shared/src/minigames/castleElements.ts` (`CASTLE_ELEMENTS`).

## 3. Quy tắc chung
- Sát thương nguyên tố × `elementScale(wave) = 1 + 0.15·(wave−1)`.
- Boss: nhận đủ sát thương, không bị kéo/đẩy/nhốt/hất; choáng/chậm × 0.35.
- **Kháng khống chế** (chỉ khống chế từ nguyên tố): trong cửa sổ 6s, tổng khống chế > 3s → miễn nhiễm 2s (vòng sáng `E_IMMUNE`).
- Hất tung / nhốt: quái mặt đất (không bay, không boss) được nâng `m.y` theo đường parabol (hất) hoặc lơ lửng (nhốt), đồng thời bị choáng.
- Bậc 5 khi dùng: flash `E_ULT` (y1 = chỉ số nguyên tố + 1) → client hiện tên chiêu trên đầu người dùng 1.5s, màu nguyên tố.

## 4. Các bậc
**Bàn Thạch** (điểm ngắm ≤14m)
1. Cột đá tại con trỏ: 6 sát thương, hất tung (0.8s), cột chặn đường 4s.
2. Tường 3 cột ngang hướng ngắm.
3. Hết giờ cột vỡ: đá vụn 3m, 4 sát thương + choáng 0.5s.
4. Đất nứt quanh cột 4s (r 2.5): chậm 30%, 1.5 sát thương/0.5s.
5. Địa Long: đường 15m về phía con trỏ, cột trồi nối nhau hất tung mọi quái trên đường (10 sát thương), cuối đường vòng gai 6m (8 sát thương, hất).

**Liệt Hỏa** (theo hướng ngắm)
1. Phun lửa hình nón 6m (±35°) trong 2s, đi theo người; mỗi 0.25s đốt quái trong nón (1 sát thương + cháy 2.5/s 3s).
2. Lửa lan: quái đang cháy làm cháy quái trong 1.5m.
3. Nón 8m; cháy mạnh dần: mỗi lần dính lại +0.5 dps (tối đa +2).
4. Cột nham thạch: khi phun xong, 3 điểm trong nón cảnh báo 0.6s rồi phun trào r 2 (12 sát thương, hất nhẹ), để lại vũng nham 3s.
5. Hỏa Sơn Phun Trào: miệng núi lửa tại con trỏ 6s, cứ 0.5s bắn 1 cột nham thạch rơi ngẫu nhiên trong 8m (ưu tiên quái).

**Huyền Thủy** (điểm ngắm)
1. Vũng nước r 2.5, 5s: quái chậm 40%.
2. Vũng r 3.3; đồng đội trong vũng hồi 6 máu/s.
3. Bong bóng: con quái máu cao nhất (không boss) trong 6m quanh con trỏ bị nhốt 2.5s, vỡ ra 8 sát thương.
4. Sau 2s vũng hóa băng: quái trong vũng đóng băng 1.5s, vỡ băng 5 sát thương.
5. Thủy Ngục: nhà tù nước r 6, 4s: hút mọi quái (không boss) trong 9m vào trong và nhốt lơ lửng; kết thúc nổ 15 sát thương. Boss trong vùng chậm 50%.

**Cuồng Lôi** (điểm ngắm)
1. Sét tại con trỏ r 3.5: 6 sát thương, choáng 1s.
2. Nảy chuỗi sang 3 quái (4 sát thương, choáng 0.5s).
3. Vùng điện 4s r 2.5 (1.5 sát thương/0.5s, choáng ngắn).
4. Tích điện 3s: mọi đòn trúng quái tích điện phóng tia 3 sát thương sang 1 quái gần (≤6m), mỗi quái tối đa 1 lần/0.4s.
5. Thiên Lôi Giáng Thế: mây giông theo người 5s, mỗi 0.25s sét đánh 1 quái trong 12m (5 sát thương, choáng 0.4s).

**Thiên Phong** (theo hướng ngắm)
1. Luồng gió nón 7m: 3 sát thương, đẩy lùi 5m.
2. Đẩy 7m + choáng 1s.
3. Lốc xoáy bay theo hướng 4s (5 m/s), r 3.5, hút quái dọc đường.
4. Lốc tới cuối nổ tung r 4: hất quái gom được, 3 + 1.5×số quái sát thương (tối đa 15).
5. Bão Táp: siêu bão r 7 đi theo hướng ngắm 6s (3 m/s), hút mạnh, 2 sát thương/0.5s, kết thúc quăng mọi quái trong bão (hất + 10 sát thương). Thay cho vòng lốc quanh thành.

**U Minh** (điểm ngắm)
1. Mây đen r 5: quái lạc 3s.
2. Quái lạc cắn lẫn nhau (2/s, không giết).
3. Quái trong mây bị nguyền: +25% sát thương nhận (không cộng dồn).
4. Mây ở lại 4s, quái bước vào cũng dính.
5. Hắc Dạ: mây r 12 tại con trỏ 5s (chỉ trong vùng); quái chết trong mây hiện thành bóng ma đánh giúp 5s (tối đa 5 bóng, mỗi đòn 4 sát thương mỗi 0.8s).

**Càn Khôn** (điểm ngắm)
1. Đẩy 1 quái gần con trỏ về hang + 4 sát thương.
2. Đẩy 3 quái.
3. Quái về tới hang choáng 1.5s.
4. Cổng hút 4s r 2.2 tại con trỏ: quái bước vào bị gửi về hang.
5. Đảo Ngược Thời Không: mọi quái (không boss) trong 10m về hang; boss trong 10m choáng 1s; cổng thành gần nhất hồi 8% máu tối đa.

**Huyễn Ảnh** (bản thân)
1. 1 bản sao 4s, 40%.
2. 2 bản sao.
3. Bản sao 6s, 50%.
4. Bản sao dùng hiệu ứng thẻ.
5. Thiên Ảnh Phân Thân: 4 bản sao 60%, biến mất thì nổ (6 sát thương r 3).

**Hư Không** (điểm ngắm)
- Một "đòn chí mạng" = max(sát thương 1 đòn, sát thương/giây × 0.75) × 2 (công bằng giữa vũ khí nhanh/chậm).
1. Dịch tới quái gần con trỏ nhất (≤3m quanh con trỏ, ≤8m từ người) + 1 đòn chí mạng; không có quái → dịch tới con trỏ (≤5m).
2. Sóng chấn nơi đáp r 3 (4 sát thương).
3. 2 lượt: lượt thứ 2 dùng ngay trong 3s sau lượt đầu (hồi chiêu tính sau lượt 2).
4. Vết nứt không gian dọc đường đi 3s: quái đi qua chậm 40%, 2 sát thương/0.5s.
5. Thuấn Sát: lướt chém 5 quái gần nhất trong 10m (mỗi con 1 đòn chí mạng) rồi trở về chỗ cũ.

## 5. Kết hợp vũ khí / lớp
- **Ngọc = thuộc tính vũ khí (từng đòn); Nguyên tố = chiêu riêng.** Không thêm "dấu ấn nguyên tố" lên đòn vũ khí.
- Pháp Sư Hủy Diệt: tung miễn phí tối đa **bậc 3**, cách nhau ≥ 1.5s. Thiên Tai vẫn tung bậc 5.
- Hiệu ứng nguyên tố khi trúng (Găng, Kiếm Sĩ Nguyên Tố, Phong Ấn Sư): Càn Khôn = kéo nhẹ; Huyễn Ảnh = thêm 1 lần sát thương 40%; Hư Không = choáng rất ngắn 0.3s (tấn công bất ngờ). Cầu Nước của Găng (Truyền thuyết) làm chậm thay vì đẩy.

## 6. Giao thức hiệu ứng (server → client)
Hiện có, dùng lại: `PILLAR`, `POOL` (y2 bán kính; **y1 = 1 khi đã hóa băng**), `FIELD`, `CLOUD` (y2 bán kính; **y1 = 1 → Hắc Dạ khổng lồ**), `VORTEX` (y2), `PORTAL` (y2), `CLONE`, `BOLT`, `ZAP`, `SWAP`, `BLINK`, `EXPLODE`, `REPAIR`, `QUAKE`.

Mới:
| kind | Loại | Trường |
|---|---|---|
| `E_FLAME` | tồn tại 2s | x,z = vị trí người (server cập nhật), yaw = hướng phun, y2 = chiều dài nón |
| `E_LAVA` | tồn tại 3.6s | x,z; y2 = bán kính; 0.6s đầu là vòng cảnh báo, rồi phun trào + vũng nham |
| `E_VOLCANO` | tồn tại 6s | x,z; y2 = bán kính vùng rơi |
| `E_LAVA_BOMB` | nháy | từ (x,z) tới (x2,z2), bay 0.6s rồi nổ (server gây sát thương lúc rơi) |
| `E_RUBBLE` | tồn tại 4s | x,z; y2 = bán kính đất nứt |
| `E_DRAGON` | tồn tại 1.2s | từ (x,z) tới (x2,z2): sống đá trồi dọc đường; y2 = bán kính vòng gai cuối |
| `E_BUBBLE` | tồn tại 2.5s | x,z,y = vị trí quái bị nhốt (server cập nhật); y2 = bán kính bong bóng |
| `E_PRISON` | tồn tại 4s | x,z; y2 = bán kính nhà tù nước |
| `E_STORM` | tồn tại 5s | x,z = vị trí người (cập nhật); y2 = bán kính |
| `E_GUST` | nháy | từ (x,z) tới (x2,z2) = luồng gió hình nón |
| `E_TEMPEST` | tồn tại 6s | x,z di chuyển; y2 = bán kính |
| `E_GHOST` | tồn tại 5s | x,z = vị trí bóng ma (cập nhật), yaw |
| `E_GHOST_HIT` | nháy | từ (x,z) tới (x2,z2) |
| `E_RIFT` | tồn tại 3s | vết nứt từ (x,z) tới (x2,z2) |
| `E_BURST` | nháy | x,z; y1 = chỉ số nguyên tố + 1; y2 = bán kính (nổ / vỡ / sóng chấn) |
| `E_TOSS` | nháy | x,z = chỗ quái bị hất (bụi/đá) |
| `E_IMMUNE` | nháy | x,z = quái vừa miễn nhiễm khống chế |
| `E_ULT` | nháy | owner = người dùng; y1 = chỉ số nguyên tố + 1 → tên chiêu bậc 5 trên đầu |

## 7. Giao diện
- Bảng nổi khi rê chuột (thay `title`): tên, nhãn vai trò, cách ngắm, mô tả, bậc 1/3/5, hồi chiêu, ghi chú boss; dòng phân biệt "Ngọc là thuộc tính vũ khí, Nguyên tố là chiêu riêng". Dùng cho: thẻ chọn nguyên tố, Đá Nguyên Tố, Đá Chuyển Hóa, thẻ "Nâng Nguyên Tố".
- Bảng chọn nguyên tố trong lúc nghỉ chỉ hiện khi được phép (trước đợt 1, hoặc đang giữ lượt đổi).
- Nút/HUD nguyên tố trong Thủ Thành hiện tên mới. Trong Thủ Thành, mọi nguyên tố đều gửi điểm con trỏ (kể cả loại "bản thân") để lấy hướng.

## 8. Bot
- Bàn Thạch / Huyền Thủy / Cuồng Lôi / U Minh / Càn Khôn: ngắm quái mục tiêu (≤13m).
- Liệt Hỏa / Thiên Phong: ngắm quái khi ≤7m. Hư Không: khi quái ≤8m. Huyễn Ảnh: khi quái ≤10m.

## 9. Kiểm thử
- Khóa đổi nguyên tố sau đợt 1; đổi bằng đá mất 1 bậc; trước đợt 1 đổi tự do.
- Từng nguyên tố bậc 1 và 5 gây sát thương / hiệu ứng lên quái; không đẩy/nhốt boss.
- Kháng khống chế; Pháp Sư Hủy Diệt giới hạn bậc 3.
