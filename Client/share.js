const shareFeedback = new WeakMap();

function sourceShareButton(source) {
  const url = safeSourceUrl(source);
  return url ? `<button type="button" class="btn" data-share-source="${escape(url)}">원문 링크 복사</button>` : "";
}

document.addEventListener("click", async event => {
  const button = event.target.closest("#share-app-link, button[data-share-source]");
  if (!button) return;

  const appLink = button.id === "share-app-link";
  // A capture fragment can contain the entire imported question.
  const url = appLink ? location.origin + location.pathname : safeSourceUrl(button.dataset.shareSource);
  if (!url) return;

  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const dialog = $("share-link-dialog");
    const field = $("share-link-url");
    field.value = url;
    if (!dialog.open) dialog.showModal();
    field.focus();
    field.select();
    return;
  }

  announce("링크를 복사했어요.");
  clearTimeout(shareFeedback.get(button));
  button.textContent = "복사했어요";
  shareFeedback.set(button, setTimeout(() => {
    button.textContent = appLink ? "앱 주소 복사" : "원문 링크 복사";
    shareFeedback.delete(button);
  }, 2400));
});
