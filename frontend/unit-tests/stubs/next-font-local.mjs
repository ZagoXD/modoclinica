// Fora do compilador do Next, next/font/local não existe. O projeto unit usa este substituto
// só para carregar módulos que importam o barril do design system.
export default function localFont({ variable }) {
  return { className: "", variable, style: { fontFamily: "system-ui" } };
}
