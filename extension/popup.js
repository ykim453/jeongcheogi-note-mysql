(async () => {
  const select=document.getElementById("destination"), enabled=document.getElementById("enabled"), status=document.getElementById("status"), link=document.getElementById("open-notebook");
  for(const [url,label] of Object.entries(NOTEBOOK_SITES)) {const option=document.createElement("option");option.value=url;option.textContent=label;select.append(option);}
  const current=notebookSettings(await chrome.storage.local.get(["enabled","destination"]));
  select.value=current.destination;enabled.checked=current.enabled;link.href=current.destination+"/#review";
  async function save() {
    try {await chrome.storage.local.set({enabled:enabled.checked,destination:select.value});link.href=select.value+"/#review";status.textContent="설정을 저장했어요.";}
    catch {status.textContent="설정을 저장하지 못했어요. 다시 시도해 주세요.";}
  }
  select.addEventListener("change",save);enabled.addEventListener("change",save);
})();
