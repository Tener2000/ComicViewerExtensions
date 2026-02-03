// ファイル選択
document.getElementById('fileInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) {
    openViewer(file);
  }
});

// フォルダ選択
document.getElementById('folderInput').addEventListener('change', (e) => {
  const files = Array.from(e.target.files);
  const archiveFiles = files.filter(f =>
    /\.(zip|cbz|rar|cbr)$/i.test(f.name)
  );
  if (archiveFiles.length > 0) {
    openFolderView(archiveFiles);
  }
});

// ドラッグ&ドロップ
const dropZone = document.getElementById('dropZone');

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('dragover');
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');

  const file = e.dataTransfer.files[0];
  if (file && /\.(zip|cbz|rar|cbr)$/i.test(file.name)) {
    openViewer(file);
  }
});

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

// 複数のデータを一度に保存（同期問題を回避）
async function saveMultipleToIndexedDB(dataMap) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    for (const [key, value] of Object.entries(dataMap)) {
      store.put(value, key);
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

// ビューワーを開く
async function openViewer(file) {
  try {
    // ファイルをArrayBufferとして読み込み
    const arrayBuffer = await file.arrayBuffer();

    // IndexedDBに一括保存（タイミング問題を回避）
    await saveMultipleToIndexedDB({
      'currentFile': {
        name: file.name,
        type: file.type,
        data: arrayBuffer
      },
      'viewMode': 'single'
    });

    console.log('Data saved to IndexedDB, opening viewer...');

    // ビューワーを開く
    chrome.tabs.create({
      url: chrome.runtime.getURL('viewer/viewer.html')
    });
  } catch (error) {
    console.error('ファイル保存エラー:', error);
    alert('ファイルの読み込みに失敗しました。');
  }
}

// フォルダビューを開く
async function openFolderView(files) {
  try {
    // 全ファイルをArrayBufferとして読み込み
    const fileDataList = await Promise.all(
      files.map(async (file) => ({
        name: file.name,
        type: file.type,
        data: await file.arrayBuffer()
      }))
    );

    // IndexedDBに一括保存
    await saveMultipleToIndexedDB({
      'folderFiles': fileDataList,
      'viewMode': 'folder'
    });

    console.log('Folder data saved to IndexedDB, opening viewer...');

    // ビューワーを開く
    chrome.tabs.create({
      url: chrome.runtime.getURL('viewer/viewer.html')
    });
  } catch (error) {
    console.error('フォルダ保存エラー:', error);
    alert('フォルダの読み込みに失敗しました。');
  }
}
