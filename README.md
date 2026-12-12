# RutaVerde AQP

Recojo inteligente de reciclables en Cerro Colorado, Arequipa. Proyecto de **Taller de Proyectos 1**, Ingeniería de Sistemas e Informática, Universidad Continental (2026).

El vecino pide el recojo en 3 pasos y recibe un código QR. El reciclador ve su ruta del día ordenada por cercanía, lee el QR y registra el peso, **aunque no tenga señal**: el pesaje se guarda en el celular y se sincroniza sin duplicados al volver la conexión.

## Producto mínimo viable (Release 1)

| Historia | Descripción |
|---|---|
| HU-01 | Registro con celular, dirección, ubicación y consentimiento (Ley 29733) |
| HU-02 | Solicitud de recojo en 3 pasos, con QR |
| HU-05a | Ruta del día ordenada por cercanía, con mapa |
| HU-06 | Pesaje con QR, con modo sin señal y sincronización sin duplicados |
| HU-13 | Eliminar mi cuenta y mis datos personales |

## Estructura

```
web/        PWA (React + TypeScript + Vite)
supabase/   schema.sql (v2.0), pruebas_bd.sql (38 pruebas), demo_preparar.sql
```

## Cómo ejecutarla

1. En Supabase > SQL Editor, ejecuta `supabase/schema.sql`. Después, para comprobarla, ejecuta `supabase/pruebas_bd.sql`.
2. En Supabase > Authentication > Sign In / Providers, desactiva **Confirm email**, solo para pruebas.
3. Copia `web/.env.example` como `web/.env` y pon la URL y la clave pública (publishable) del proyecto.
4. En la carpeta `web`:
   ```
   npm install
   npm test        # 21 pruebas unitarias
   npm run dev     # http://localhost:5173
   ```
5. Para convertir una cuenta en reciclador, usa `supabase/demo_preparar.sql`, poniendo su celular.

## Licencia

MIT
