# Frontend Modo Clínica

O frontend Next.js usa o proxy na mesma origem para consumir a API C#. O Compose configura a URL interna do backend. Fora do Compose, a variável de servidor `INTERNAL_API_URL` usa `http://localhost:8080` como padrão.

Execute `npm ci` e `npm run dev` nesta pasta para trabalhar no layout. A [execução e a regressão local](../docs/aceite-local-modoclinica-1.0.md) descrevem as dependências e os dados sintéticos. Os componentes de cada fluxo estão em `src/components/modo` e os estilos básicos em `src/app/globals.css`.
