// WhalePrinter — Background Service Worker

// 點擊外掛icon時開啟side panel
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// 接收content script訊息
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'PLURK_DATA') {
    handlePlurkData(msg.data);
  } else if (msg.type === 'PLURK_RESPONSES') {
    handlePlurkResponses(msg.data);
  } else if (msg.type === 'PRODUCT_DATA') {
    handleProductData(msg.data);
  } else if (msg.type === 'SUBMIT_TO_SHEET') {
    submitToSheet(msg.data).then(sendResponse);
    return true; // async response
  }
});

async function handlePlurkData(data) {
  const current = await chrome.storage.local.get('currentPlurkData');
  await chrome.storage.local.set({
    currentPlurkData: {
      ...current.currentPlurkData,
      plurk: data
    }
  });
}

async function handlePlurkResponses(data) {
  const current = await chrome.storage.local.get('currentPlurkData');
  await chrome.storage.local.set({
    currentPlurkData: {
      ...current.currentPlurkData,
      responses: data.responses,
      users: data.users
    }
  });
}

async function handleProductData(data) {
  const result = await chrome.storage.local.get('currentProducts');
  const products = result.currentProducts || [];
  const existing = products.findIndex(p => p.url === data.url);
  if (existing >= 0) {
    products[existing] = data;
  } else {
    products.push(data);
  }
  await chrome.storage.local.set({ currentProducts: products });
}

async function submitToSheet(data) {
  const config = await chrome.storage.local.get('gasEndpoint');
  const endpoint = config.gasEndpoint;
  if (!endpoint) {
    return { success: false, error: 'GAS endpoint 尚未設定' };
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await res.json();
    return { success: true, result };
  } catch (err) {
    return { success: false, error: err.message };
  }
}
