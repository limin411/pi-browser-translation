export function fnv1aHash(text) {
  const src = String(text ?? "");
  let hash = 0x811c9dc5;
  for (let i = 0; i < src.length; i += 1) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${src.length}:${(hash >>> 0).toString(16)}`;
}

export function computeTextSignature(text) {
  return fnv1aHash(String(text ?? "").trim());
}
