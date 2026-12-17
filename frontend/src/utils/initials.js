/** « API Paiement » → « AP », « Testhiba » → « TE ». */
export function initials(nom) {
  const words = nom.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[1][0] : nom.trim().slice(0, 2)
  return letters.toUpperCase()
}
