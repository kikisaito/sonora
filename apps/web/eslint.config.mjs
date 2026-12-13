import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Las imágenes son URLs firmadas de S3 (caducan) o de proveedores externos:
      // pasarlas por el optimizador de next/image no aporta y rompería la firma.
      "@next/next/no-img-element": "off",
      // Frontera de la arquitectura (docs/ARQUITECTURA.md): la web solo habla
      // con la API por HTTP. Nada de base de datos ni de código del servidor.
      "no-restricted-imports": [
        "error",
        {
          paths: ["kysely", "pg", "pg-boss", "nodemailer", "sharp", "@sonora/api"].map((name) => ({
            name,
            message: "La web no accede a datos: usa la API por HTTP (src/lib/api.ts).",
          })),
          patterns: [
            { group: ["@sonora/api/*", "**/apps/api/**", "**/server/**"], message: "La web no importa código de la API: los tipos vienen de @sonora/contracts." },
            { group: ["better-auth/*", "!better-auth/react", "!better-auth/client", "!better-auth/client/*"], message: "En la web solo el cliente de Better Auth." },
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
