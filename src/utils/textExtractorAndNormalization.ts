// Fonction de normalisation de texte
export function normalizeText(input: any): string {
  if (!input) return "";
  if (typeof input === "string") {
    return input
      .replace(/\r\n/g, '\n') // Remplacer les retours chariot Windows par des sauts de ligne
      .replace(/\n{3,}/g, '\n\n') // Limite les sauts de ligne consécutifs à deux
      .replace(/\s+/g, ' ') // Remplace les espaces multiples par un seul espace
      .trim();
  }
  if (typeof input === "object" ) {
    return Object.values(input).join(" ");
  }
  return "";
}