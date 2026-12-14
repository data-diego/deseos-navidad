# Deseos de Navidad

Lista de deseos navideña pública: cada persona escribe su nombre y hasta 3 regalos, y todos ven las cartas como sobres que se abren.

- `index.html`: la página (sin build).
- `api/cartas.js`: función de Vercel que guarda y lee las cartas en Upstash Redis.

## Deploy

1. Importa el repo en Vercel y haz Deploy.
2. En el proyecto: Storage → Upstash Redis → Create y conectarlo. Luego Redeploy.

Cada navegador guarda una clave propia, así que cada persona solo puede editar su carta.
