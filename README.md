# 手勢偵測｜圖片播放器

左側顯示攝影機與偵測結果，右側顯示圖片和播放按鈕。手機版採上下排列。瀏覽器使用 MediaPipe 辨識手勢與表情。FastAPI 在本機或 Render 提供網頁與圖片，攝影機影像留在使用者的裝置。

## 規劃流程

1. 建立 FastAPI 服務與圖片清單，加入四張示範圖片。
2. 建立雙欄播放器，讓手勢與按鈕共用第一張、上一張、下一張及最後一張的切換邏輯。
3. 用瀏覽器啟用攝影機，載入 MediaPipe 手部模型並顯示偵測到的關鍵點。
4. 依鏡像畫面判斷左右揮動，並加入持續時間與冷卻時間，降低重複觸發。
5. 驗證相簿、攝影機授權和手勢，再由 Render Blueprint 建立服務並驗證線上攝影機。

## 套件安裝清單

| 執行位置 | 套件 | 用途 |
| --- | --- | --- |
| Python 3.12 | `fastapi` 0.168.3 | 提供網頁、靜態檔案及圖片清單 |
| Python 3.12 | `uvicorn` 0.58.0 | 啟動 Web 伺服器 |
| 瀏覽器 | `@mediapipe/tasks-vision` 0.10.32 | 取得手部、臉部關鍵點和表情特徵，開啟攝影機後由 jsDelivr 載入 |
| 瀏覽器 | MediaPipe Hand Landmarker 模型 | 從 Google 模型儲存空間下載，在裝置上執行推論 |
| 瀏覽器 | MediaPipe Face Landmarker 模型 | 從 Google 模型儲存空間下載，偵測臉部關鍵點與表情特徵 |

Python 直接依賴列在 `pyproject.toml`，完整安裝版本見 `uv.lock` 和匯出的 `requirements.txt`。前端採原生 HTML、CSS 和 JavaScript，瀏覽器負責下載辨識套件及模型。

## 本機執行

在專案根目錄開啟 PowerShell。

```powershell
uv --no-cache sync --locked
python main.py
```

如果編輯器使用系統 Python，而且該環境缺少套件，`main.py` 會使用本專案的 `.venv` 啟動。也可在編輯器直接選擇 `.venv\Scripts\python.exe` 作為 Python 解譯器。

使用 pip 時，請在已啟用的 Python 3.12 虛擬環境執行。

```powershell
python -m pip install -r requirements.txt
python main.py
```

以 Chrome 或 Safari 開啟 <http://localhost:8000>。先用播放器按鈕試播，再點「開啟攝影機」並允許瀏覽器存取。第一次載入辨識模型時需要網路連線。瀏覽器要求攝影機頁面使用 HTTPS 或本機位址。 [MediaPipe Web 環境設定](https://developers.google.com/edge/mediapipe/solutions/setup_web) · [MDN 攝影機權限](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

## 操作方式

開啟攝影機後，可在左側用「手勢」和「表情」按鈕切換偵測模式。表情模式會標示偵測到的臉部。選「全部」可顯示三種表情，選任一表情則只顯示符合的結果。第一次切換到表情模式時會下載臉部模型。 [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker)

| 表情 | 主要判定特徵 |
| --- | --- |
| 開心 | 左右嘴角有微笑特徵 |
| 難過 | 左右嘴角都低於嘴唇中間 |
| 生氣 | 眉頭下壓或雙眼瞇起 |

辨識結果須短暫維持約 0.2 秒。瞇眼判定也會檢查眨眼和微笑特徵，降低誤判。

| 攝影機手勢 | 圖片控制 |
| --- | --- |
| 張開手掌，往鏡像畫面左方揮動 | 上一張 |
| 張開手掌，往鏡像畫面右方揮動 | 下一張 |
| 伸出食指，收起中指、無名指與小指 | 第一張 |
| 伸出小指，收起食指、中指與無名指 | 最後一張 |
| 握拳約 0.3 秒 | 圖片變半透明，鬆開後恢復 |
| 拇指和食指圈成環，其餘手指自然伸開，維持約 0.3 秒 | 當前圖片上下翻轉一次 |

要將目前圖片翻回來，先鬆開手指，再做一次 OK 手勢。切換到其他圖片時，圖片以原方向顯示。

請讓單手完整進入畫面。單指手勢約維持 0.3 秒，換手勢後可以再次觸發。揮動後將手掌短暫停穩，再做下一次揮動。拇指可自然放置。

按鈕和手勢皆可循環切換。在最後一張使用「下一張」會回到第一張，在第一張使用「上一張」會回到最後一張。攝影機關閉或權限遭拒時也能使用按鈕。

將自備圖片放入 `src/_20261218_pro/static/images/` 後重新整理頁面。支援 JPG、JPEG、PNG、WebP、AVIF、GIF。也可移除內附示範圖片。圖片依檔名排序，可加上 `01-`、`02-` 等前綴指定順序。

## 部署到 Render

1. 將專案推送到 Render 可存取的 Git 儲存庫。
2. 在 Render 選擇 **New → Blueprint**，連接該儲存庫並套用根目錄的 `render.yaml`。設定使用免費 Web Service 和 Python 3.12。 [Render Blueprints](https://render.com/docs/infrastructure-as-code) · [Render Python 版本設定](https://render.com/docs/python-version)
3. 部署成功後開啟 Render 提供的 HTTPS 網址，確認圖片可切換、攝影機可正常授權及辨識。健康檢查使用 `/healthz`。

| Render 設定 | 值 |
| --- | --- |
| Build Command | `uv sync --locked --no-dev` |
| Start Command | `uv run --no-sync uvicorn main:app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/healthz` |

## 示範圖片來源

- 山湖倒影 · [Matthias Schröder / Unsplash](https://unsplash.com/photos/v5ehDfMpUyA)
- 林間薄霧 · [Justin Kauffman / Unsplash](https://unsplash.com/@justindkauffman)
- 沙漠曲線 · [Sergey Pesterev / Unsplash](https://unsplash.com/photos/jEoAMd9K5EE)
- 山巔星夜 · [Florian Schindler / Unsplash](https://unsplash.com/photos/XGIIg97kC6w)
