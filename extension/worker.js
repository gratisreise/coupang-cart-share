import { extractCart } from './extractor.js';
chrome.runtime.onInstalled.addListener(async () => {
  // Never expose deletion tokens or saved history to content scripts.
  await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
});
async function scan(tabId) {
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId }, func: extractCart });
    return result.result;
  } catch {
    return {
      items: [],
      errors: [
        '장바구니를 읽지 못했습니다. 쿠팡 장바구니 탭에서 확장 프로그램을 다시 실행해주세요.',
      ],
    };
  }
}
chrome.action.onClicked.addListener(async (tab) => {
  const id = crypto.randomUUID();
  const draft = tab.id
    ? await scan(tab.id)
    : { items: [], errors: ['장바구니 탭을 찾을 수 없습니다.'] };
  await chrome.storage.session.set({ [id]: { ...draft, tabId: tab.id } });
  await chrome.tabs.create({ url: chrome.runtime.getURL(`index.html#${id}`) });
});
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    sender.id !== chrome.runtime.id ||
    message.type !== 'refresh' ||
    typeof message.draftId !== 'string'
  )
    return false;
  (async () => {
    const record = (await chrome.storage.session.get(message.draftId))[message.draftId];
    if (!record?.tabId)
      return respond({
        items: [],
        errors: ['원래 장바구니에서 확장 프로그램을 다시 실행해주세요.'],
      });
    const next = { ...(await scan(record.tabId)), tabId: record.tabId };
    await chrome.storage.session.set({ [message.draftId]: next });
    respond(next);
  })();
  return true;
});
