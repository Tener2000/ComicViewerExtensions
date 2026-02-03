/**
 * Comic Viewer - メインビューワー
 */

// 状態管理
const state = {
    pages: [],           // 画像データ配列
    currentPage: 0,      // 現在のページ（0-indexed）
    displayMode: 'spread', // 'single' or 'spread'（デフォルトを見開きに変更）
    readingDirection: 'rtl', // 'rtl' (右綴じ) or 'ltr' (左綴じ)
    fitMode: 'fitHeight',    // 'fitHeight', 'fitWidth', 'fitAuto', 'original'
    zoom: 100,           // ズームレベル
    isFullscreen: false,
    fileName: '',
    pageOffset: 1,       // ページオフセット（1=最初のページを単独表示）
    // フォルダビュー用
    files: [],           // 複数ファイルデータ
    viewMode: 'viewer'   // 'viewer' or 'folder'
};

// DOM要素
const elements = {
    toolbar: document.getElementById('toolbar'),
    fileName: document.getElementById('fileName'),
    pageInfo: document.getElementById('pageInfo'),
    viewerContainer: document.getElementById('viewerContainer'),
    pageDisplay: document.getElementById('pageDisplay'),
    pageImage1: document.getElementById('pageImage1'),
    pageImage2: document.getElementById('pageImage2'),
    navPrev: document.getElementById('navPrev'),
    navNext: document.getElementById('navNext'),
    thumbnailPanel: document.getElementById('thumbnailPanel'),
    thumbnailGrid: document.getElementById('thumbnailGrid'),
    folderView: document.getElementById('folderView'),
    folderGrid: document.getElementById('folderGrid'),
    loading: document.getElementById('loading'),
    fitSelect: document.getElementById('fitSelect'),
    zoomLevel: document.getElementById('zoomLevel'),
    // ボタン
    btnBack: document.getElementById('btnBack'),
    btnSingle: document.getElementById('btnSingle'),
    btnSpread: document.getElementById('btnSpread'),
    btnShiftOne: document.getElementById('btnShiftOne'),
    btnRTL: document.getElementById('btnRTL'),
    btnLTR: document.getElementById('btnLTR'),
    btnZoomIn: document.getElementById('btnZoomIn'),
    btnZoomOut: document.getElementById('btnZoomOut'),
    btnThumbnails: document.getElementById('btnThumbnails'),
    btnFullscreen: document.getElementById('btnFullscreen'),
    closeThumbnails: document.getElementById('closeThumbnails')
};

// IndexedDB操作
const DB_NAME = 'ComicViewerDB';
const STORE_NAME = 'files';

function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
        request.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
            }
        };
    });
}

// 複数のキーを一度に取得
async function getMultipleFromIndexedDB(keys) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const results = {};
        let completed = 0;

        for (const key of keys) {
            const request = store.get(key);
            request.onsuccess = () => {
                results[key] = request.result;
                completed++;
                if (completed === keys.length) {
                    resolve(results);
                }
            };
            request.onerror = () => reject(request.error);
        }

        tx.oncomplete = () => db.close();
    });
}

// 複数のキーを一度に削除
async function deleteMultipleFromIndexedDB(keys) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);

        for (const key of keys) {
            store.delete(key);
        }

        tx.oncomplete = () => {
            db.close();
            resolve();
        };
        tx.onerror = () => {
            db.close();
            reject(tx.error);
        };
    });
}

// 初期化
document.addEventListener('DOMContentLoaded', init);

async function init() {
    setupEventListeners();

    // 少し待ってからIndexedDBを読む（書き込み完了を待つ）
    await new Promise(resolve => setTimeout(resolve, 100));

    try {
        // IndexedDBからデータを取得
        const data = await getMultipleFromIndexedDB(['viewMode', 'currentFile', 'folderFiles']);
        const viewMode = data['viewMode'];

        console.log('viewMode:', viewMode);

        if (viewMode === 'folder') {
            const filesData = data['folderFiles'];
            console.log('folderFiles loaded:', filesData ? filesData.length : 0, 'files');
            if (filesData && filesData.length > 0) {
                state.viewMode = 'folder';
                state.files = filesData;
                await showFolderView();
            }
            // データをクリア
            await deleteMultipleFromIndexedDB(['viewMode', 'folderFiles']);

        } else if (viewMode === 'single') {
            const fileData = data['currentFile'];
            console.log('currentFile loaded:', fileData ? fileData.name : 'none');
            if (fileData) {
                await loadComicFromArrayBuffer(fileData);
            }
            // データをクリア
            await deleteMultipleFromIndexedDB(['viewMode', 'currentFile']);

        } else {
            console.log('No viewMode set, you can drop a file to open');
        }
    } catch (error) {
        console.error('初期化エラー:', error);
        hideLoading();
    }
}

// ArrayBufferからコミックを読み込む
async function loadComicFromArrayBuffer(fileData) {
    showLoading();
    state.fileName = fileData.name;
    elements.fileName.textContent = fileData.name;

    try {
        const extension = fileData.name.toLowerCase().split('.').pop();
        console.log('Loading file:', fileData.name, 'extension:', extension);

        if (extension === 'zip' || extension === 'cbz') {
            await loadZip(fileData.data);
        } else if (extension === 'rar' || extension === 'cbr') {
            await loadRar(fileData.data);
        }

        console.log('Loaded pages:', state.pages.length);

        if (state.pages.length > 0) {
            displayCurrentPage();
            buildThumbnails();
        } else {
            alert('画像が見つかりませんでした。');
        }
    } catch (error) {
        console.error('読み込みエラー:', error);
        alert('ファイルの読み込みに失敗しました: ' + error.message);
    }

    hideLoading();
}

// イベントリスナー設定
function setupEventListeners() {
    // ナビゲーション
    elements.navPrev.addEventListener('click', () => navigate('prev'));
    elements.navNext.addEventListener('click', () => navigate('next'));

    // ツールバーボタン
    elements.btnBack.addEventListener('click', goBack);
    elements.btnSingle.addEventListener('click', () => setDisplayMode('single'));
    elements.btnSpread.addEventListener('click', () => setDisplayMode('spread'));
    elements.btnShiftOne.addEventListener('click', shiftOneePage);
    elements.btnRTL.addEventListener('click', () => setReadingDirection('rtl'));
    elements.btnLTR.addEventListener('click', () => setReadingDirection('ltr'));
    elements.btnZoomIn.addEventListener('click', () => adjustZoom(10));
    elements.btnZoomOut.addEventListener('click', () => adjustZoom(-10));
    elements.btnThumbnails.addEventListener('click', toggleThumbnails);
    elements.btnFullscreen.addEventListener('click', toggleFullscreen);
    elements.closeThumbnails.addEventListener('click', closeThumbnails);

    // フィットモード
    elements.fitSelect.addEventListener('change', (e) => {
        setFitMode(e.target.value);
    });

    // キーボード操作
    document.addEventListener('keydown', handleKeydown);

    // フルスクリーン変更検知
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    // ドラッグ&ドロップ
    elements.viewerContainer.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
    });
    elements.viewerContainer.addEventListener('drop', handleDrop);

    // 初期状態のUIを設定
    updateToolbarState();
}

// キーボードハンドラ
function handleKeydown(e) {
    // サムネイルパネルが開いている場合は閉じる
    if (e.key === 'Escape') {
        if (elements.thumbnailPanel.classList.contains('open')) {
            closeThumbnails();
            return;
        }
        if (state.isFullscreen) {
            document.exitFullscreen();
            return;
        }
    }

    switch (e.key) {
        case 'ArrowLeft':
            navigate(state.readingDirection === 'rtl' ? 'next' : 'prev');
            break;
        case 'ArrowRight':
            navigate(state.readingDirection === 'rtl' ? 'prev' : 'next');
            break;
        case ' ':
            e.preventDefault();
            navigate('next');
            break;
        case 'Home':
            goToPage(0);
            break;
        case 'End':
            goToPage(state.pages.length - 1);
            break;
        case 't':
        case 'T':
            toggleThumbnails();
            break;
        case 'f':
        case 'F':
            toggleFullscreen();
            break;
        case '+':
        case '=':
            adjustZoom(10);
            break;
        case '-':
            adjustZoom(-10);
            break;
    }
}

// ドロップハンドラ
async function handleDrop(e) {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && /\.(zip|cbz|rar|cbr)$/i.test(file.name)) {
        const arrayBuffer = await file.arrayBuffer();
        await loadComicFromArrayBuffer({
            name: file.name,
            data: arrayBuffer
        });
    }
}

// ZIP読み込み
async function loadZip(buffer) {
    console.log('loadZip called, buffer size:', buffer.byteLength);
    const zip = await JSZip.loadAsync(buffer);
    const imageFiles = [];

    zip.forEach((path, file) => {
        if (!file.dir && isImageFile(path)) {
            imageFiles.push({ path, file });
        }
    });

    console.log('Found image files:', imageFiles.length);

    // ファイル名でソート
    imageFiles.sort((a, b) => naturalSort(a.path, b.path));

    // 画像を読み込み
    state.pages = [];
    for (const { file } of imageFiles) {
        const blob = await file.async('blob');
        const url = URL.createObjectURL(blob);
        state.pages.push(url);
    }
    console.log('Created blob URLs:', state.pages.length);
}

// RAR読み込み
async function loadRar(buffer) {
    return new Promise((resolve, reject) => {
        // libunrar.jsを使用
        if (typeof unrar === 'undefined') {
            reject(new Error('RAR形式は現在サポートされていません。ZIP/CBZ形式をご利用ください。'));
            return;
        }

        try {
            const archive = new unrar(buffer);
            const entries = archive.getEntries();
            const imageEntries = entries.filter(e => !e.isDirectory && isImageFile(e.name));

            imageEntries.sort((a, b) => naturalSort(a.name, b.name));

            state.pages = [];
            for (const entry of imageEntries) {
                const data = archive.decompress(entry.name);
                const blob = new Blob([data]);
                const url = URL.createObjectURL(blob);
                state.pages.push(url);
            }
            resolve();
        } catch (error) {
            reject(error);
        }
    });
}

// 画像ファイル判定
function isImageFile(filename) {
    return /\.(jpe?g|png|gif|webp|bmp)$/i.test(filename);
}

// 自然順ソート
function naturalSort(a, b) {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

// ページ表示
function displayCurrentPage() {
    if (state.pages.length === 0) return;

    const page = state.currentPage;

    if (state.displayMode === 'single') {
        // 単ページ表示
        elements.pageImage1.src = state.pages[page];
        elements.pageImage1.style.display = 'block';
        elements.pageImage2.style.display = 'none';
    } else {
        // 見開き表示
        // pageOffsetを考慮して、単ページか見開きかを決定
        // offset=1の場合: ページ0は単独、ページ1-2が見開き、3-4が見開き...
        // offset=0の場合: ページ0-1が見開き、2-3が見開き...
        const adjustedPage = page - state.pageOffset;
        const isOddPosition = adjustedPage < 0 || adjustedPage % 2 !== 0;
        const isLastPage = page === state.pages.length - 1;

        if (page === 0 || isLastPage || (isOddPosition && page < state.pageOffset)) {
            // 最初のページ、最後のページ、またはオフセット前のページは単ページ表示
            elements.pageImage1.src = state.pages[page];
            elements.pageImage1.style.display = 'block';
            elements.pageImage2.style.display = 'none';
        } else if (isOddPosition) {
            // 奇数位置（ずれている場合）は単ページ
            elements.pageImage1.src = state.pages[page];
            elements.pageImage1.style.display = 'block';
            elements.pageImage2.style.display = 'none';
        } else {
            // 見開き表示
            const nextPage = page + 1;
            if (nextPage < state.pages.length) {
                // 右綴じ: 右側に現在ページ、左側に次ページ
                // 左綴じ: 左側に現在ページ、右側に次ページ
                if (state.readingDirection === 'rtl') {
                    elements.pageImage1.src = state.pages[nextPage];
                    elements.pageImage2.src = state.pages[page];
                } else {
                    elements.pageImage1.src = state.pages[page];
                    elements.pageImage2.src = state.pages[nextPage];
                }
                elements.pageImage1.style.display = 'block';
                elements.pageImage2.style.display = 'block';
            } else {
                elements.pageImage1.src = state.pages[page];
                elements.pageImage1.style.display = 'block';
                elements.pageImage2.style.display = 'none';
            }
        }
    }

    applyFitMode();
    updatePageInfo();
    updateThumbnailHighlight();
}

// フィットモード適用
function applyFitMode() {
    const images = [elements.pageImage1, elements.pageImage2];

    images.forEach(img => {
        img.classList.remove('fit-height', 'fit-width', 'fit-auto', 'original');
        img.classList.add(state.fitMode);

        if (state.zoom !== 100) {
            img.style.transform = `scale(${state.zoom / 100})`;
        } else {
            img.style.transform = '';
        }
    });
}

// ページ情報更新
function updatePageInfo() {
    const current = state.currentPage + 1;
    const total = state.pages.length;

    if (state.displayMode === 'spread' && state.currentPage > 0 && state.currentPage < state.pages.length - 1) {
        const page2 = state.currentPage + 2;
        elements.pageInfo.textContent = `${current}-${Math.min(page2, total)} / ${total}`;
    } else {
        elements.pageInfo.textContent = `${current} / ${total}`;
    }
}

// ナビゲーション
function navigate(direction) {
    if (state.displayMode === 'spread') {
        // 見開き表示時のナビゲーション
        // pageOffsetを考慮してステップを決定
        const page = state.currentPage;
        const adjustedPage = page - state.pageOffset;

        if (direction === 'next') {
            // 次へ
            if (page === 0 && state.pageOffset > 0) {
                // 表紙から次へ行く場合
                state.currentPage = state.pageOffset;
            } else if (adjustedPage < 0 || adjustedPage % 2 !== 0) {
                // 奇数位置からは1ページ進む
                if (page + 1 < state.pages.length) {
                    state.currentPage = page + 1;
                }
            } else {
                // 偶数位置からは2ページ進む
                if (page + 2 < state.pages.length) {
                    state.currentPage = page + 2;
                } else if (page + 1 < state.pages.length) {
                    state.currentPage = page + 1;
                }
            }
        } else {
            // 前へ
            if (adjustedPage <= 0) {
                // オフセット以前のページへ戻る
                state.currentPage = Math.max(0, page - 1);
            } else if (adjustedPage % 2 !== 0) {
                // 奇数位置からは1ページ戻る
                state.currentPage = Math.max(0, page - 1);
            } else {
                // 偶数位置からは2ページ戻る
                state.currentPage = Math.max(0, page - 2);
            }
        }
    } else {
        // 単ページ表示時
        if (direction === 'next') {
            if (state.currentPage + 1 < state.pages.length) {
                state.currentPage++;
            }
        } else {
            if (state.currentPage > 0) {
                state.currentPage--;
            }
        }
    }

    displayCurrentPage();
}

// 1ページずらす（見開きのオフセットを切り替え）
function shiftOneePage() {
    state.pageOffset = state.pageOffset === 1 ? 0 : 1;
    // 現在のページを調整
    displayCurrentPage();
    console.log('pageOffset changed to:', state.pageOffset);
}

// 特定ページへ移動
function goToPage(pageIndex) {
    if (pageIndex >= 0 && pageIndex < state.pages.length) {
        state.currentPage = pageIndex;
        displayCurrentPage();
    }
}

// 表示モード設定
function setDisplayMode(mode) {
    state.displayMode = mode;
    updateToolbarState();
    displayCurrentPage();
}

// 読み方向設定
function setReadingDirection(direction) {
    state.readingDirection = direction;
    updateToolbarState();
    displayCurrentPage();
}

// フィットモード設定
function setFitMode(mode) {
    state.fitMode = mode;
    elements.fitSelect.value = mode;
    applyFitMode();
}

// ズーム調整
function adjustZoom(delta) {
    state.zoom = Math.max(25, Math.min(400, state.zoom + delta));
    elements.zoomLevel.textContent = `${state.zoom}%`;
    applyFitMode();
}

// ツールバー状態更新
function updateToolbarState() {
    elements.btnSingle.classList.toggle('active', state.displayMode === 'single');
    elements.btnSpread.classList.toggle('active', state.displayMode === 'spread');
    elements.btnRTL.classList.toggle('active', state.readingDirection === 'rtl');
    elements.btnLTR.classList.toggle('active', state.readingDirection === 'ltr');
}

// サムネイル構築
function buildThumbnails() {
    elements.thumbnailGrid.innerHTML = '';

    state.pages.forEach((url, index) => {
        const item = document.createElement('div');
        item.className = 'thumbnail-item';
        if (index === state.currentPage) {
            item.classList.add('current');
        }
        item.innerHTML = `
      <img src="${url}" alt="Page ${index + 1}">
      <span class="page-num">${index + 1}</span>
    `;
        item.addEventListener('click', () => {
            goToPage(index);
            closeThumbnails();
        });
        elements.thumbnailGrid.appendChild(item);
    });
}

// サムネイルハイライト更新
function updateThumbnailHighlight() {
    const items = elements.thumbnailGrid.querySelectorAll('.thumbnail-item');
    items.forEach((item, index) => {
        item.classList.toggle('current', index === state.currentPage);
    });
}

// サムネイルパネル開閉
function toggleThumbnails() {
    elements.thumbnailPanel.classList.toggle('open');
}

function closeThumbnails() {
    elements.thumbnailPanel.classList.remove('open');
}

// フルスクリーン
function toggleFullscreen() {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen();
    } else {
        document.exitFullscreen();
    }
}

function handleFullscreenChange() {
    state.isFullscreen = !!document.fullscreenElement;
    document.body.classList.toggle('fullscreen', state.isFullscreen);
}

// フォルダビュー表示
async function showFolderView() {
    elements.folderView.style.display = 'block';
    elements.viewerContainer.style.display = 'none';
    elements.toolbar.style.display = 'none';
    hideLoading();

    elements.folderGrid.innerHTML = '';

    console.log('showFolderView: displaying', state.files.length, 'files');

    // まずカードを全て作成（表紙なし）
    const cards = [];
    for (const fileData of state.files) {
        const card = document.createElement('div');
        card.className = 'comic-card';

        card.innerHTML = `
      <div class="cover">
        <span style="font-size:48px">📚</span>
      </div>
      <div class="info">
        <div class="title">${fileData.name}</div>
      </div>
    `;

        // クリックイベントをfileDataと共に設定
        card.addEventListener('click', async () => {
            elements.folderView.style.display = 'none';
            elements.viewerContainer.style.display = 'flex';
            elements.toolbar.style.display = 'flex';
            state.viewMode = 'viewer';
            await loadComicFromArrayBuffer(fileData);
        });

        elements.folderGrid.appendChild(card);
        cards.push({ card, fileData });
    }

    // 表紙を非同期で読み込み（UIをブロックしない）
    for (const { card, fileData } of cards) {
        try {
            const extension = fileData.name.toLowerCase().split('.').pop();
            if (extension === 'zip' || extension === 'cbz') {
                const coverUrl = await extractFirstImageFromZip(fileData.data);
                if (coverUrl) {
                    const coverDiv = card.querySelector('.cover');
                    if (coverDiv) {
                        coverDiv.innerHTML = `<img src="${coverUrl}" alt="">`;
                    }
                }
            }
        } catch (e) {
            console.warn('表紙取得失敗:', fileData.name, e);
        }
    }

    console.log('showFolderView: completed');
}

// ZIPから最初の画像を抽出
async function extractFirstImageFromZip(buffer) {
    const zip = await JSZip.loadAsync(buffer);
    const imageFiles = [];

    zip.forEach((path, file) => {
        if (!file.dir && isImageFile(path)) {
            imageFiles.push({ path, file });
        }
    });

    if (imageFiles.length === 0) return '';

    imageFiles.sort((a, b) => naturalSort(a.path, b.path));
    const blob = await imageFiles[0].file.async('blob');
    return URL.createObjectURL(blob);
}

// 戻る
function goBack() {
    if (state.viewMode === 'viewer' && state.files.length > 0) {
        // フォルダビューに戻る
        state.pages = [];
        state.currentPage = 0;
        showFolderView();
    } else {
        // ウィンドウを閉じる
        window.close();
    }
}

// ローディング表示
function showLoading() {
    elements.loading.classList.remove('hidden');
}

function hideLoading() {
    elements.loading.classList.add('hidden');
}
