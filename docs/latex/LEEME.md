# Guía completa en LaTeX

Versión para imprimir de [`docs/GUIA_COMPLETA.md`](../GUIA_COMPLETA.md): portada, índices de contenido y de figuras, código resaltado, tablas que siguen en la página siguiente y los 24 diagramas en vectorial. El Markdown sigue siendo la fuente; este proyecto se regenera a partir de él.

| Archivo | Qué es |
|---------|--------|
| `main.tex` | Preámbulo: tipografías (Libertinus y DejaVu Sans Mono), estilos del código, portada e índices |
| `cuerpo.tex` | El contenido de la guía. **Generado** por `md2tex.py`: no lo edites a mano |
| `diagramas/dNN.pdf` | Los diagramas Mermaid de la guía, en orden, **generados** por `mm2pdf.mjs` |
| `md2tex.py` | Convierte el Markdown en `cuerpo.tex` (títulos, tablas, código, notas, enlaces y figuras) |
| `mm2pdf.mjs` | Dibuja cada bloque `mermaid` de la guía como un PDF del tamaño justo |
| `latexmkrc` | Hace que latexmk y Overleaf compilen con XeLaTeX |

## Compilar

Hace falta **XeLaTeX** (por `fontspec`). La forma más sencilla en Windows es [Tectonic](https://tectonic-typesetting.github.io/), un solo ejecutable que descarga los paquetes que usa:

```powershell
tectonic -X compile main.tex
```

Sale `main.pdf` (unas 77 páginas). Con TeX Live o MiKTeX: `latexmk main.tex`. En Overleaf: «New Project → Upload Project» con esta carpeta comprimida en un `.zip`.

## Regenerar tras cambiar la guía

1. **Texto**, desde esta carpeta (Python 3.10 o superior, sin dependencias):

   ```powershell
   python md2tex.py ../GUIA_COMPLETA.md cuerpo.tex
   ```

2. **Diagramas**, solo si cambió alguno. Necesita Chrome o Edge (variable `CHROME` con la ruta si no está en la habitual) y dos paquetes que **no** son dependencias del proyecto; instálalos en una carpeta aparte para no tocar el repo:

   ```powershell
   mkdir $env:TEMP\mm; cd $env:TEMP\mm; npm i playwright-core mermaid
   node <ruta al repo>\docs\latex\mm2pdf.mjs <ruta al repo>\docs\GUIA_COMPLETA.md <ruta al repo>\docs\latex\diagramas
   ```

3. Compila otra vez.

Si añades un diagrama, añade también su pie en `CAPTIONS` de `md2tex.py`; los muy anchos van en `LANDSCAPE` (página girada).

## Detalles que conviene saber

- El resaltado usa `listings`, no `minted`, para no depender de Python ni de Pygments al compilar.
- `listings` no maneja bien los caracteres de varios bytes (los de los árboles de carpetas, flechas, acentos fuera de Latin-1): `md2tex.py` los envuelve en `(*@…@*)` para que los escriba LaTeX.
- Los nombres largos del código en línea pueden partirse tras `/ . _ - , ( = :` y antes de una mayúscula, para que no se salgan del margen.
- Cada sección empieza en página nueva; por eso puede quedar poco texto al final de alguna página.
