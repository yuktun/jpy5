# Exercise 題意解釋與 PDF 頁碼核對（2026-12-05）

範圍只限第13–20課 Review 的 `#teacher-exercise`。中文說明由網站編寫；原題、日語選項、範例、詞語浮窗、答案及答案來源註記均保留。Grammar Notes、Quiz①／②、閱讀及聆聽活動未改。

## 數量與識別

| 課 | 原盤點作答單位 | 獨立中文解釋面板 | 原答案控制 | PDF頁數 |
|---|---:|---:|---:|---:|
| 13 | 39 | 39 | 11 | 6 |
| 14 | 45 | 45 | 13 | 6 |
| 15 | 37 | 37 | 12 | 6 |
| 16 | 31 | 31 | 12 | 5 |
| 17 | 44 | 44 | 13 | 6 |
| 18 | 38 | 38 | 12 | 6 |
| 19 | 63 | 59 | 14 | 6 |
| 20 | 59 | 52 | 15 | 6 |
| 合計 | 356 | 345 | 102 | 47 |

原盤點把第19課會話I的5格、第20課會話III的8格逐格計算。依連續對話使用一個面板的既定設計，兩組各合為一個面板，合共少11個面板；這是盤點口徑釐清，沒有刪題。`l19-s-i-1`逐一涵蓋①–⑤，`l20-s-iii-1`逐一涵蓋①–⑧，測試明確檢查這些標記。其他巢狀要求及選項亦在所屬面板說明，例如第13課偵探對話5格、第14課浦島太郎對話6格及「っけ」對話2格、第15課介紹客戶對話5格、閱讀摘要7格。

每個實際題目有穩定 `data-exercise-question`、`data-question-pages`，對應同ID的 `data-question-source` 及 `data-question-help`。逐題頁碼清單保存在 `scripts/fixtures/exercise-question-help-inventory.json`，是按原掃描核對後的回歸基準，不會進離線學習資產。

## 來源與頁碼

頁碼一律是PDF實際頁面次序；工作紙上的「第13課（1）」等是部分編號，引用的課本頁碼／行號亦不當成PDF頁碼。來源連結使用已確認的Drive工作紙，連結附 `#page=N`，但頁碼文字本身已足以定位，不保證Drive會自動跳頁。

| 課 | 原工作紙 | 頁碼對應（R閱讀／S會話／G文法） |
|---|---|---|
| 13 | [PDF](https://drive.google.com/file/d/1rIK4X3DXOMxRNGOUDsVsYASQLskOOMt0/view) | R I頁1；R II題1–3頁1、題4頁1–2、題5–6頁2；R III頁2；S I–II頁3；S III頁4；G I頁5；G II–III頁6 |
| 14 | [PDF](https://drive.google.com/file/d/1S6fJRP1c0NIT5wtkQtxU0weSVxGaZifk/view) | R I–II頁1、III–IV頁2；S I頁3、II–III頁4；G I–II頁5、III–IV頁6 |
| 15 | [PDF](https://drive.google.com/file/d/1jUrKiCQxhXOrfXK4DNLozXE1DRX3q9qL/view) | R I–III頁1、IV頁2；S I頁3、II–III頁4；G I–II頁5、III–IV頁6 |
| 16 | [PDF](https://drive.google.com/file/d/1Kd2LzsJ7KmJWAEFyR4sz2SMzInYiAf4I/view) | R I–II頁1、III頁2；S I頁3、II–III頁4；G I–II頁5 |
| 17 | [PDF](https://drive.google.com/file/d/125QqxLD7rXefPpe2zygGa0yDo-WBC5KT/view) | R I–II頁1、III–IV頁2；S I–II頁3、III–IV頁4；G I–II頁5、III–V頁6 |
| 18 | [PDF](https://drive.google.com/file/d/18-y1eCHud8DWT97HvTIRBzzG0DzucPCG/view) | R I–II頁1、III–IV頁2；S I–II頁3、III頁4；G I–II頁5、III及V頁6（沿用原紙編號） |
| 19 | [PDF](https://drive.google.com/file/d/1sSchnxQUX7fTcnAr-U8Iak1FlHxsqPuy/view) | R I頁1；R II題1–2頁1、其餘頁2；R III–IV頁2；S I頁3；S II指示及詞庫頁3–4、全部題目頁4；S III頁4；G I–III頁5、IV–V頁6 |
| 20 | [PDF](https://drive.google.com/file/d/1mvxWuJRPYQ5Voavcjo1IEHQnhlQXefWp/view) | R I–II頁1；R III題1–2頁1、其餘頁2；R IV頁2；S I–II頁3、III頁4；G I–III頁5、IV–V頁6 |

47頁原掃描均經視覺核對。第13課由協調者逐頁核對；第14–15課由實作者逐頁核對；第16–18、19–20課各由其負責實作者核對，並互相獨立審讀另一組的全部說明。第14–15課另經獨立審讀，修正7處可能在順暢翻譯中補出空格關係的表述，保留〔空格〕；協調者再次核對修訂。第19–20課跨頁位置亦由協調者另行視覺確認。來源掃描和PDF只留在暫存位置，沒有新增公開資產。

## 互動與保存

採原生 `details`／`summary`，沒有新增JavaScript、API、評分、資料遷移或儲存鍵。每個「中文解釋」初始收合，可獨立開關；原有「全部展開」仍只控制三個最外層題組。解釋與答案互不連動。樣式使用現有主題色、44px操作高度及鍵盤焦點外框；來源連結另行標示。

## 驗證

基準為本次修改前 `412c8c3126d7a64f31592aa0322b3b817a7df227`，保留該版Quiz全卷答案彈窗及 `118b446` 的Quiz②／第15課筆記。

新增 `node scripts/test-exercise-question-help.mjs`：

- 比對整頁原DOM：只移除新增說明、來源標籤、說明來源提示、樣式連結及兩個識別屬性；原有文字、選項、範例、word-help屬性、答案與頁面其他模組均相同。
- 明確檢查各課39／45／37／31／44／38／59／52面板、唯一ID、逐題PDF頁碼清單、來源標籤及跨頁邊界；對話逐格要求另有檢查。
- 390／810／1280像素 × 明暗主題 × 8課，共48組：無頁面橫向溢出，44px按鈕，Enter／Space／滑鼠開關、獨立答案、全部展開範圍、儲存不變、重載收合。
- 觸控模擬；無JavaScript錯誤、無自動PDF請求；明確下載離線包後8課全部能離線開啟解釋，既有進度標記保留。

測試記錄與截圖在忽略的 `tmp/exercise-question-help/`，包含逐題清單 `verification.json` 及4張視窗截圖。協調者已目視檢閱390光亮、810深色、1280光亮／深色畫面，沒有剩餘版面問題。未作實體iPhone／iPad Safari操作測試。

最終固定內容後，以下命令均完成且exit 0（Playwright使用msedge）：

- `node scripts/test-exercise-question-help.mjs`：8課原DOM及逐題頁碼、345面板、48組版面／主題／課次、鍵盤／觸控／獨立答案／儲存／重載／明確下載後8課離線。
- `node scripts/test-lesson13-teacher.mjs`：第13課既有老師補充回歸。
- `node scripts/test-lessons14-20-teacher.mjs`：7課 × 3寬度，原有317盤點單位、91答案控制、詞語解釋與各課觸控回歸。
- `node scripts/test-review-group-controls.mjs`：8課三寬度、Quiz①／②題組、草稿／深連結／拒絕儲存／觸控／離線。
- `node scripts/test-quiz-word-help.mjs`：12提示、明暗及三寬度、鍵盤／觸控／草稿／離線。
- `node scripts/test-quiz-all-answers.mjs`：近期Quiz全卷答案彈窗的38／43答案及讀音、鍵盤焦點、三寬度明暗、儲存不變及兩卷離線。
- `node scripts/generate-offline-manifest.mjs`、`node scripts/test-offline-manifest.mjs`：297資源雜湊正確，PDF／外部URL不進離線包。
- `node scripts/test-pwa.mjs`：101頁、297資源。
- `node scripts/test-offline-mode.mjs`：明確下載、故障／配額／斷線重試、101頁離線冷啟動、增量更新／修復／移除、瀏覽器強制結束及恢復。
- `git diff --check`：通過。

第一次並行回歸期間仍有經審閱的文字修訂，早先載入的離線manifest雜湊與HTML不同，三項離線等待逾時；`test-offline-manifest`亦明確指出第19課雜湊過期。重新產生manifest並固定內容後，上述三項原命令全部重新執行並通過。第一次逾時不列作通過。

`test-lessons14-20-teacher.mjs` 原先把第14課快捷連結固定為7個；基準HEAD已有Quiz②第8個連結，因此把這項斷言修正為第14課8個、其餘7個。沒有改動應用程式快捷連結。

工作流程使用已設定的 `programming_planner`（GPT-6 Astra，high）規劃，及 `programming_implementer`（GPT-6.1 Sol，high）實作與測試；使用的是環境提供的角色設定，環境未提供額外底層執行模型遙測。

目前為本機修改；提交、推送及線上驗證由協調者另行記錄。
