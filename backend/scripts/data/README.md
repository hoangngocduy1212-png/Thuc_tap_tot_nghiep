# HCM administrative area seed data

Retrieved: 2026-12-12. The data is checked into this directory so `seedAreas.ts` can run offline.

## Sources

- Resolution 1685/NQ-UBTVQH15, promulgated 2025-06-16 and effective for local operation from 2025-07-01: [full text at the Government policy portal](https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1685-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-ho-chi-minh-nam-2025-119250616211341304.htm). It defines the new units and the former-ward/commune-to-new-unit relationships used for aliases. The Government portal's [168-unit summary](https://xaydungchinhsach.chinhphu.vn/sap-xep-dvhc-danh-sach-168-xa-phuong-dac-khu-cua-thanh-pho-ho-chi-minh-119250623085031865.htm) confirms 113 wards, 54 communes, one special zone, and five unchanged units.
- Decision 19/2025/QD-TTg, issued 2025-06-30 and effective 2025-07-01: [Government document record](https://chinhphu.vn/?pageid=27160&docid=214409&classid=1&orggroupid=3) and [signed PDF](https://datafiles.chinhphu.vn/cpp/files/vbpq/2025/7/19ttg.signed.pdf). The five-digit codes in the checked-in list were transcribed from the [Diachi.io HCMC code table](https://diachi.io/phuong-xa/tp-ho-chi-minh), which identifies Decision 19 as its legal basis and reports its data update date as 2025-07-21. The official signed PDF is the source of record for legal use.
- The 2026 report about 29 communes concerns an HCMC proposal/plan to prepare a ward-establishment scheme, not a replacement list used here: [Government HCMC portal, 2026-08-27](https://tphcm.chinhphu.vn/hdnd-tphcm-thong-qua-viec-lap-them-29-phuong-101260827143610802.htm). This dataset deliberately stays pinned to Resolution 1685 and Decision 19; refresh it only after an effective administrative instrument is published.

## Validation and known gaps

- `hcm-wards.json` contains 168 unique five-digit codes: 113 `phuong`, 54 `xa`, and one `dac_khu`.
- 163 units have one or more aliases extracted from the resolution's former-unit and prior-district references. The five unchanged units have empty aliases: Phường Thới Hòa, Xã Long Sơn, Xã Hòa Hiệp, Xã Bình Châu, and Xã Thạnh An.
- `legacyProvince` is populated where the resolution's rearrangement clauses identify the source province. It is omitted for those same five unchanged units because the clause listing unchanged units does not state their former province.
- Aliases are search hints, not a substitute for address-level boundary resolution. Where a former unit was split, the source name can resolve to multiple current units.
