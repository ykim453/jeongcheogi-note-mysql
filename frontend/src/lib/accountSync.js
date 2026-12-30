// Three-way merge: unchanged local fields take the server value. Independent
// edits on other devices survive; a local change wins a same-field conflict.
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const safeKey = (key) => !["__proto__", "constructor", "prototype"].includes(key);

export const emptyNotebook = () => ({ bank: {}, records: {}, studyHistory: {} });

export function notebookSnapshot(value) {
  const source = isObject(value) ? value : {};
  return JSON.parse(
    JSON.stringify({
      bank: isObject(source.bank) ? source.bank : {},
      records: isObject(source.records) ? source.records : {},
      studyHistory: isObject(source.studyHistory) ? source.studyHistory : {},
    })
  );
}

export function sameValue(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && sameValue(a[key], b[key]));
}

function mergeValue(base, local, remote) {
  if (sameValue(local, base)) return remote;
  if (sameValue(remote, base) || sameValue(local, remote)) return local;
  if (isObject(local) && isObject(remote)) {
    const merged = {};
    for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      if (!safeKey(key)) continue;
      const value =
        key === "updatedAt"
          ? Math.max(Number(local[key]) || 0, Number(remote[key]) || 0)
          : mergeValue(base?.[key], local[key], remote[key]);
      if (value !== undefined) merged[key] = value;
    }
    return merged;
  }
  return local;
}

export function mergeNotebooks(base, local, remote) {
  const result = mergeValue(notebookSnapshot(base), notebookSnapshot(local), notebookSnapshot(remote));
  for (const [day, activities] of Object.entries(result.studyHistory)) {
    for (const [kind, entries] of Object.entries(activities)) {
      for (const id of Object.keys(entries)) {
        const a = local?.studyHistory?.[day]?.[kind]?.[id];
        const b = remote?.studyHistory?.[day]?.[kind]?.[id];
        if (a && b) entries[id] = Number(a.answeredAt) > Number(b.answeredAt) ? a : b;
      }
    }
  }
  return notebookSnapshot(result);
}

export function applyCloudSnapshot(base, local, row, knownGeneration) {
  if (knownGeneration && row.generation !== knownGeneration) {
    return notebookSnapshot(row.payload);
  }
  return mergeNotebooks(base, local, row.payload);
}
