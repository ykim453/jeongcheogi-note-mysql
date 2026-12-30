(async () => {
  const settings = notebookSettings(await chrome.storage.local.get(["enabled","destination"]));
  const controller = startNotebookButtons({settings});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || (!changes.enabled && !changes.destination)) return;
    if (changes.enabled) settings.enabled=changes.enabled.newValue;
    if (changes.destination) settings.destination=changes.destination.newValue;
    controller.update(settings);
  });
})();
