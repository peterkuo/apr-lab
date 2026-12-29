# apr-lab 專案知識庫

> 最後壓縮日期：2026-12-30
> 本檔為 `apr-lab` 專案專屬知識（純標準 Markdown、隨專案 Git 保存，換任何 AI 皆可無痛接手；壓縮後維持 ≤ 150 行）。完整規則見 `../webapp-kit/docs/KNOWLEDGE.md`。

## 領域與參考關係（R223）

```knowledge-links
{"app":"apr-lab","domain":"calc-finance","secondary":["global-calc-pool"],"families":["KNOWLEDGE-CALC-FINANCE.md","GLOBAL-CALC-POOL.md"],"links":[{"app":"real-hourly","relation":"sibling-global-pool-workbench"},{"app":"hk-severance-pay","relation":"calculator-kit-adapter-pattern"}]}
```

## ⚠️ 待裁決衝突／待確認是否過時

依 [測試範圍與裝置矩陣](../tools/test-profile.json) 回查原始定案與限制。

（目前無）

## 🎯 第一層：願景、憲法與真人定案（神聖不可動區）

### 專案願景與「為什麼要做」
- 一秒拆穿「表面低利信貸卻先扣 4% 開辦費＋每月帳管費」與「刷卡 12 期零利率但放棄 5% 現金折扣」背後的真實資金成本，同時並陳**名目年利率 APR（`12 × r_m`）**與**複利有效年利率 EAR / TAEG（`(1 + r_m)^12 − 1`）**，讓全球任何幣別的借款人與消費者不再被表面利率誤導。

### 🏛️ 不可動憲法原則
- **全球通用池嚴禁假在地化（`GLOBAL-CALC-POOL.md` R2）**：純現金流內部報酬率（IRR）數學跨越國界完全一致，採單一儲存庫、完整 18 語系與純視覺幣別符號切換；各國特殊法定循環利息封頂（如巴西 `br-cartao-rotativo`）或結帳日免息期留各國地區款，不混入本案。
- **單調唯一解借貸現金流守恆**：限定標準借貸現金流 `[+NetProceeds_0, −P_1, …, −P_N]`，嚴格強制首日實拿淨額 `NetProceeds_0 > 0`（即 `upfrontFee < loanPrincipal` 且 `cashDiscount + handlingFee < stickerPrice`）且總還款 `>= NetProceeds_0`，保證 `NPV(r)` 嚴格單調、具唯一非負實根。
- **100% `BigInt` 分角攤還與雙口徑年化並陳**：本息攤還由 `p09Amortize` 以 `1/100` 分（cents）做 `HALF_UP` 並於末期精確結清尾差（如 `10,000 / 12 = 833.33 × 11 + 833.37`）；必同時顯示美國／臺灣常見之單利年化 **True Nominal APR (`12 × r_m`)** 與歐盟／英國常見之複利年化 **Effective EAR (`(1 + r_m)^12 − 1`)**。
- **預設零外洩分享（Default-Deny Privacy）**：借款金額與手續費屬高度個人財務隱私，`#shareIncludeScenarioBtn` 預設關閉，未勾選時按分享僅輸出工具公開介紹與乾淨網址，絕不夾帶任何個人金額或 `#s=` 雜湊。

### 真人定案摘要與代號
- `GLOBAL-CALC-POOL v1.0`（2026-12-30）：核准 `apr-lab` 列為 P0 首波全球通用類試算表，承接原 `xx-credit-cost` 純數學層，首版聚焦單調唯一解之預扣費用貸款與零利率分期 vs 現金折扣。

## 💡 第二層：給人看的技術真相與決策依據（消滅 AI 黑盒）

- `2026-12-30`｜為何「分角尾差」必須納入 IRR 現金流而非直接用未取整公式｜真實帳單每期只能扣整數分（如 `10,000` 分 12 期為前 11 期 `833.33`、第 12 期 `833.37`）；利用代數恆等式 `PV(r) = M * S / A(r) + d * (A(r) - S * r) / A(r)`（其中 `d = M_last - M` 為末期尾差），可在 `calculator-kit` 有界深度 DAG（`depth <= 32`）內透過兩階平行割線微弦法（`2-bps` micro-chord on `1/PV(r)`）於 `6 × 10^18` 定點精度直接求得與逐期現金流完全一致的精確根。
- `2026-12-30`｜極端高費率下之 `EAR` 安全顯示保護｜當首日淨實拿極小（如借 `10,000` 扣 `9,999` 費用）時，`(1 + r_m)^12` 可能超過 JS `Number.MAX_SAFE_INTEGER`；底層 `BigInt` 與 CSV 匯出保留完整無損精確整數，UI 顯示層對超過 `999,999.99%` 之極端複利安全標示為 `>999,999.99%`，杜絕執行期溢位例外。

## ⭐ 第三層：核心決策與踩坑解法（按重要度排序）

### 關鍵決策（為何這樣做）
- `2026-12-30`｜不標 `data-region`、不在 `calc.js` 匯出 `LAW_META`｜避免 `stability-lint` 誤判為 `(A)` 類單一國家稅法工具而要求地區標籤與跨年黃條。
- `2026-12-30`｜撤回態同步歸零三條視覺比較長條（`P2-02`）｜當輸入非法或 `upfrontFee >= loanPrincipal` 觸發撤回時，除了文字改顯示 `—`，亦同步將 `#barStatedFill`、`#barAprFill`、`#barEarFill` 寬度歸 `0%`，避免殘留上一筆長條造成視覺誤導。

### 踩坑與解法（防重踩）
- `2026-12-30`｜R230 `loanPrincipalField` 單欄探針與跨欄錯誤分流｜預設 `upfrontFee = 400` 下若在 `loanPrincipalField` 餵入 `"400"`，實際觸發的是跨欄 `errorField: "upfrontFee"` 而非 `loanPrincipal` 本身範圍錯誤；應將跨欄邊界獨立置於 `upfrontFeeField` 與 `netProceedsRetractionBoundary` 測試，職責清晰且 100% 覆蓋。

### 🚫 故意不做／已否決方案（Anti-Patterns）
- `2026-12-30`｜首版不混入正負交替多次變號之非標準現金流｜多次變號現金流可能無解或多組 IRR 實根，違反消費者借貸工具之唯一確定性判讀原則。

## 📥 第四層：近期討論收件區（待壓縮）

- `2026-12-30`｜完成 `v001` 首發實作、8 組獨立精算 Oracles、7 組 R230 探針與完整 18 語系介面。
