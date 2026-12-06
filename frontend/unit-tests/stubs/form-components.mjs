// O projeto unit roda em Node e não renderiza React. O barril de shared/forms também exporta
// ActionForm, Editor e WeekEditor; este substituto evita carregar esses TSX e o design system aqui.
// O Node transforma JSX de outro jeito que o navegador (oxc, não SWC), e os mapas de instrução
// divergentes zeravam, na cobertura combinada, trechos que as stories exercitam.
const naoRenderiza = () => {
  throw new Error(
    "Componentes de formulário são testados no projeto storybook.",
  );
};

export const ActionForm = naoRenderiza;
export const Editor = naoRenderiza;
export const WeekEditor = naoRenderiza;
