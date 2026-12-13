import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@next/next/no-img-element": "off",
    },
  },
  {
    // Capas de la API (docs/ARQUITECTURA.md): el dominio (src/server) no
    // depende de la capa HTTP de Next (src/app) ni de la web.
    files: ["src/server/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@/app/*", "**/app/api/**"], message: "src/server no importa rutas HTTP: la dependencia va de src/app hacia src/server." },
            { group: ["@sonora/web", "@sonora/web/*", "**/apps/web/**"], message: "La API no conoce a la web." },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
