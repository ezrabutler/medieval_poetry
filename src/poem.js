export function formatPoem(text) {
  return text.replace(/&nbsp;/g, "\u00a0").replace(/\n[ \t]*\n(?:[ \t]*\n)*/g, "\n");
}
