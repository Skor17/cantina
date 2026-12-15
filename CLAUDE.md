# Cantina Poli · Grupo Uno — contexto para trabajar en la app

App de la cantina del Poli (temporada 2026/27): mesas, coordinación, cocina, caja, encargues, anotados (a
cuenta), pileta, stock y reportes. Funciona sin señal y sincroniza en tiempo real con Firebase.
Publicada en https://cantina-del-poli.web.app (proyecto Firebase `cantina-del-poli`).

- Cómo se usa (para el equipo): `GUIA.md`. Cómo publicar y entregar: `ENTREGA.md`. Técnica: `README.md`.
- Escribir todo en castellano rioplatense, simple, para gente que no usa apps (textos de la UI incluidos).

## Reglas del negocio (las definió quien maneja la cantina; respetarlas)

- **Los mozos cobran sus mesas y le rinden el efectivo a la Caja**, que lo confirma ("Recibí") en Hoy. Todo
  cobro igual queda registrado y la plata pasa por la Caja. "Solo la caja cobra" (`cantina.cobraCaja`) queda
  como opción en Ajustes: con eso, los mozos tocan "Pedir la cuenta" (`order.billAt`) y cobra la Caja.
- **Caja = una sola persona** (la responsable de la plata; la app avisa si cargan una segunda). **Cocina /
  Cantina** van juntas: el puesto "Cocina / Cantina" es el de la cocina y el mostrador. "Cantina" ya no se usa
  para nombrar la caja.
- Medios de pago: **efectivo**, **transferencia** y **a cuenta** (`method: 'cuenta'`, con nombre y teléfono
  obligatorios). "a cuenta" no es plata: queda en **Anotados** y se cobra después con un cobro que apunta a
  la deuda (`payment.deuda` = id del cobro "a cuenta"). Nada se borra: se anula.
- **Cobro con el medio equivocado**: Hoy › Cobros › **Corregir** anula y vuelve a cobrar en una sola escritura
  (`changePaymentMethod`, mismo día y monto, a nombre de quien corrige). Lo que quedó sin cobrar de otro día se
  cobra desde Más › Historial y el cobro queda en el **día de la venta** (`jornada` del pedido).
- **Encargues / para retirar** (con "para cuándo"), que siguen visibles aunque sean de otro día. Hay
  **envío a domicilio solo para encargues** (donas, tortas fritas…), con dirección y teléfono obligatorios
  (`order.envio`, `order.tel`).
- Lo que consume el equipo **se paga** como cualquier mesa.
- **Pileta, entradas, alquileres** y otros ingresos: solo por la caja, con "Ingreso extra" (pedido de caja con
  un ítem de la categoría `Ingresos extra`).
- **Roles**: `equipo` (mozo/a o cocina), `coordinacion` (recibe los pedidos de comida y los manda a cocina:
  `order.coordAt`, solo si `cantina.coordina`), `caja` (Caja: la responsable de la plata), `admin` (Administración:
  todo + equipo + ajustes, entra con Google). PIN por defecto **1234** (igual hace falta el link personal).
- **Control para administración**: lo vendido tiene que coincidir con la plata:
  `vendido = cobrado − cobros de deudas viejas + anotado a cuenta + sin cobrar` (`controlDiff` en
  `src/domain/reports.ts`).
- "Carne / pollo" en la carta son **empanadas**. Los combos para llevar son editables (descripción = qué trae).
- **Orden de la carta**: lo elige la caja (Más › Carta › Cambiar el orden, o subiendo el Excel entero con las
  filas movidas): `cantina.catOrder` (categorías) y `product.orden` (dentro de cada una). Vale también para el QR.
- Precios: comidas = última temporada; bebidas = PDF de precios sugeridos 2026/27 (en `src/domain/template.ts`).
  Precio 0 = "sin precio": se ve pero no se puede vender.

## Pendiente (falta info del negocio)

- Precios de kiosco, fiambres, pastas y varios (llegan en PDFs): cargarlos en `src/domain/template.ts` y en
  la app (Más › Carta).
- Precios de tostado, choclo y ensalada de 500 ml.
- Un audio sobre la lógica de pedidos pagos y deudas: revisar que coincida con lo de arriba.

## Cómo está hecha

- React + Vite + Tailwind, PWA. Firebase: Firestore (con caché offline), Auth (anónimo + Google), Hosting.
- `src/domain/` lógica pura con tests (`*.test.ts`); `src/data/` Firebase (acciones, store en tiempo real);
  `src/features/` pantallas por puesto; `firestore.rules` seguridad (tests en `tests/rules`).
- Modelo "solo se agrega": los estados de un pedido son horas que se escriben una vez; los cobros no se
  borran (se anulan); las mesas abiertas y las deudas se calculan, no se guardan.

## Comandos

```
npm install          # una vez
npm run dev          # probar en la compu
npm test             # tests de la lógica
npm run test:rules   # tests de seguridad (emulador, necesita Java)
npm run test:e2e     # prueba completa en el navegador (emulador)
npm run build        # compilar
npm run publicar     # publicar en Firebase (ver ENTREGA.md)
```

Antes de publicar: `npx tsc --noEmit`, `npm test`, `npm run test:rules` y `npm run build` tienen que pasar.
Si cambiás `firestore.rules`, agregá su test en `tests/rules/rules.test.ts`.
