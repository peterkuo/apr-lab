# apr-lab 接手紀錄

## 當前版本與狀態

- **版本**：`v001`（`Beta` · Global Pool 全球通用池 P0 首發）
- **定位**：真實借貸年利率（True Nominal APR `12 × r_m` ＆ 複利有效年利率 `EAR / TAEG = (1 + r_m)^12 − 1`）、開辦費預扣、每月帳管費與「零利率分期 vs 現金折扣」拆解器
- **發布狀態**：本機開發與硬防線驗收完成，待獨立評審團 2.1 與 Codex 複核後本機 `git commit` 並移交 **GH 發布員** 單線建倉發布（依新 App 首發 GH 單線解耦原則，未執行 `gh repo create` 或 `git push`）。
- **測試範圍設定**：詳見 [測試範圍與裝置矩陣](../tools/test-profile.json)（`status: "confirmed"`, `checkedVersion: "v001"`）。

## 施工查核與自動化驗收證據

- **R219 / R220 裝置與任務矩陣**：已確認手機直向（`390×844`）、手機橫向（`844×390`）與桌機雙欄（`1280×800`）皆為 `primary`，通過 `node ../webapp-kit/tools/test-profile.mjs . --require-confirmed`。
- **R254 / `calculator-kit` 單庫自足編譯（R236）**：
  - `descriptor.json`（28 節點，呼叫母版 L2 精算模組 `finance.irr@1.0.0` 以區間上下界收斂至 EAR / APR 取整完全一致，DAG 深度 = 7 ≤ 32）與 `tools/oracles/index.json`（10 組獨立精算手算 Oracles，含極端短期高預扣 `APR-O9-EXTREME-SHORT-TERM-330419-EAR` `330,419.30%` EAR 與臨界半位數 `APR-O10-NEAR-HALFWAY-272772-EAR` `272,772.92%` EAR ＋ 7 組 R230 探針）以 `regional-calc.mjs --upgrade apr-lab` 編譯落盤，位元組鎖檔 100% 對齊。
- **獨立唯讀評審團 2.1 與 Codex 對抗式複核**：
  - 首輪評審團 2.1 評分 **92/100**（R105/R110/R099/R053 全綠）；已全數修復 Codex 檢出之 `P1-01`（極端短期高預扣 `1000/3m/700` `330,419.30%` EAR 精確至最後 1 bps）、`P1-02`（零手續費但因分角四捨五入產生 `hiddenMarkupBps !== 0` 時改顯示 18 語 `insightRoundingDriftFmt` 真實偏移說明）、`P2-01`（單期 `periodsActual === 1` 時一般期應繳顯示 `—` 不與末期重複）與 `P2-02`（`fmtMoney` / `fmtSignedPct` 先四捨五入取 `mag` 再判正負號）。
- **硬防線與離線／列印實測**：
  - `node tools/prepare-preview.mjs`：`v001` 編版並重建 `offline.html`。
  - `node --test tools/verify.mjs`：18 語完整鍵值、離線單檔白名單、SW 快取清單、孤兒控件檢查、8 組獨立 Oracles、單月閉式解恆等式、`upfrontFee >= loanPrincipal` 跨欄位撤回與不落盤、解根處精確分期現金流 NPV 正負夾擠證明（NPV Sign-Bracket Proof）全數通過。
  - `node ../webapp-kit/tools/verify-calc-app.mjs apr-lab --smoke`：JSON Schema、鎖檔一致性、8 Oracles、R230 `batch-regression`、`check-browser-policy`、`stability-lint --strict --print-report`（`0 error(s), 0 warn(s)`）與 `stability-smoke`（`8/8` 關）全綠通過。
  - **Chrome CDP 4 環境實拍檢視**：已實拍桌機 `1280×800`、手機 `390×844`、A4 `@media print` 與 `file:///.../offline.html` 四張截圖並逐一檢視無溢位、無疊字、無殘留隱藏橫幅。

## 隱私、安全區與歷史版本

- **Default-Deny 分享隱私（P1-01）**：`#shareIncludeScenarioBtn` 預設 `aria-pressed="false"`；未主動開啟時，`#shareBtn` 僅分享純工具公開簡介與乾淨網址，零個人借款、手續費或 APR 數字外洩。
- **視覺長條同步撤回（P2-02）**：任何單欄格式錯誤或跨欄位淨實拿金額 `<= 0` 時，所有數值立即撤回為 `—`、三條利率比較條寬度同步歸 `0%`，並由 `createStrictStateSchema(..., { crossCheck })` 阻擋非法狀態寫入 `localStorage`。
- **18 語系公開目錄名稱**：已填妥並通過 `tools/directory-names.json` 全部 18 語系檢查（無斜線、繁簡中文皆含漢字、各地母語自然描述）。
- **歷史版本與統計**：首發 `history/index.json` 為空陣列；GoatCounter 僅限正式站 `/apr-lab/` 頂層可見頁單次計數，離線與預覽完全隔離。
