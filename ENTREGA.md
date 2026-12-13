# Paso a paso: publicar la app y entregársela a los chicos

Esto lo hace **una sola persona** (quien administra la app), en la computadora donde está esta carpeta.
Hacé los pasos en orden, sin saltear ninguno. Donde dice "escribí", es en la terminal de VS Code
(menú **Terminal › Nuevo terminal**), parado en la carpeta `cantina`.

La app vive en Firebase (de Google, gratis):

- **Hosting**: la página de la app → https://cantina-del-poli.web.app
- **Firestore**: la base de datos (pedidos, cobros, carta…), en tiempo real para todos los celulares.
- **Authentication**: cómo entra cada uno (PIN con su link, o Google para administración).

---

## Parte A — Revisar que tenés acceso a Firebase (5 minutos)

1. Abrí https://console.firebase.google.com con tu cuenta de Google.
2. Tiene que aparecer el proyecto **cantina-del-poli**. Entrá.
   - Si **no** aparece: o lo creó otra cuenta (pedile que te agregue en ⚙️ **Configuración del proyecto ›
     Usuarios y permisos › Agregar miembro**, rol **Propietario**), o hay que crearlo desde cero: seguí
     "Desde cero, en otro proyecto de Firebase" en el `README.md` y después volvé acá.
3. En el menú de la izquierda, **Compilación › Authentication › Método de acceso**: tienen que estar
   **habilitados** "Anónimo" y "Google". Si alguno no está, tocalo → **Habilitar** → **Guardar**.
4. **Compilación › Firestore Database**: tiene que existir la base de datos (aunque esté vacía).

## Parte B — Preparar la computadora (una sola vez)

1. Tené instalado **Node.js** (versión 22 o más nueva). Para ver si está, escribí:
   ```
   node --version
   ```
   Si da error, bajalo de https://nodejs.org (botón "LTS"), instalalo con todo "Siguiente" y **cerrá y
   abrí VS Code** de nuevo.
2. Instalá las dependencias de la app:
   ```
   npm install
   ```
   (Tarda un par de minutos la primera vez. Los "warnings" en amarillo no importan.)
3. Iniciá sesión en Firebase:
   ```
   npx firebase login
   ```
   - Si pregunta si querés mandar datos de uso a Google: `n` y Enter.
   - Se abre el navegador: elegí **la misma cuenta de Google** de la Parte A y tocá **Permitir**.
   - En la terminal tiene que decir `Success! Logged in as ...`.
4. Comprobá que ve el proyecto:
   ```
   npx firebase projects:list
   ```
   Tiene que aparecer `cantina-del-poli` en la lista.

## Parte C — Publicar la app (cada vez que haya una versión nueva)

1. Escribí:
   ```
   npm run publicar
   ```
   Esto hace tres cosas: compila la app, sube las **reglas de seguridad** de la base de datos y sube los
   **índices**, y publica la página. Tarda 1 o 2 minutos.
2. Al final tiene que decir `✔ Deploy complete!` y mostrar `Hosting URL: https://cantina-del-poli.web.app`.
3. Si dice que un **índice se está creando**, no pasa nada: Firebase lo termina solo en unos minutos (se ve en
   Firestore › **Índices**, tiene que quedar en "Habilitado").
4. Abrí https://cantina-del-poli.web.app en el celular: tiene que aparecer el logo de **Grupo Uno**.
   - Si alguien ya tenía la app instalada, le aparece **"Hay una versión nueva" → Actualizar**.

> Si `npm run publicar` da error, copiá el mensaje completo (lo rojo) y pasáselo a Claude.

## Parte D — Habilitar a la cuenta de administración (una vez por persona que crea cantinas)

Solo las cuentas de Google de una lista pueden **crear** una cantina (para que nadie ajeno la use).

1. Abrí https://console.firebase.google.com/project/cantina-del-poli/firestore/databases/-default-/data
2. Si **no** existe la colección `creators`: **+ Iniciar colección** → ID de la colección: `creators` →
   **Siguiente**. Si ya existe: tocá `creators` → **+ Agregar documento**.
3. **ID del documento**: el email de Google de quien va a administrar, exacto y en minúscula
   (ej. `papa@gmail.com`).
4. Agregá un campo para poder guardar: Campo `nota`, Tipo `string`, Valor `Cantina Poli 2026/27`.
   **Guardar**.

## Parte E — Crear la cantina (la persona de administración, una sola vez)

1. En el celular o la compu, abrí https://cantina-del-poli.web.app → **Soy organizadora** → entrá con el
   Google de la Parte D.
2. Nombre de la cantina: `Cantina Poli`. Tu nombre. Dejá marcado **Empezar con la carta de ejemplo** →
   **Crear cantina**.
3. Elegí **Caja**.
4. **Más › Carta**: revisá los precios. Arriba avisa los productos **sin precio** (tostado, choclo, ensalada
   de 500 ml…): tocá "sin precio" y poné el precio. Los que todavía no se venden, dejalos así (no se pueden
   pedir).
   - Si la carta está vacía, aparece **📋 Cargar la carta Grupo Uno 2026/27** (solo la primera vez).
   - Para cambiar la carta: **📥 Bajar la carta en Excel**, editarla y **📂 Subir la carta** (o **📄 Pegar lista de
     precios**; ver GUIA.md, "Cambiar la carta").
5. **Más › Ajustes**:
   - **Alias** de la cuenta para transferencias.
   - **WhatsApp donde reciben pedidos** (tocá "Probar": tiene que abrir el chat correcto).
   - **Solo la caja cobra**: dejala sin marcar (los mozos cobran sus mesas y le rinden el efectivo a la Caja) o
     marcala si querés que cobre solo la Caja.
   - **Hay una persona coordinando la cocina**: marcala solo si alguien va a estar en Coordinación.
   - **Guardar**.
6. **Más › Ajustes › Menú para clientes**: imprimí el **QR** para las mesas (o mandá el link).

## Parte F — Cargar al equipo y mandarles el link (administración)

1. **Más › Equipo** → botón redondo **+** (abajo a la derecha).
2. Nombre, rol (**Mozo/a · Cocina / Cantina**, **Coordinación**, **Caja** (una sola persona) o **Administración**) y PIN (arranca
   en **1234**). **Guardar**.
3. Aparece **su link**: **📲 WhatsApp** y mandáselo **por privado** a esa persona (cada link es de una sola
   persona). Repetí para cada uno.
   - Para otra persona de **Administración** hace falta su email de Google (no usa PIN).

## Parte G — Probar antes de abrir (15 minutos, con 2 o 3 celulares)

1. **Más › Ajustes › 🧪 Prender el modo práctica**. Lo que se cargue en práctica **no cuenta** para nada.
2. Un celular como **Mozo/a**: nueva mesa, una pizza y una gaseosa, **Enviar**.
3. Otro como **Cocina / Cantina**: aparece la pizza → **Listo ✔** (al mozo le suena) → el mozo toca
   **Entregado en la mesa**.
4. El mozo: **💵 Cobrar y cerrar** en efectivo. En la **Caja**, en **Hoy**, aparece en "Efectivo que tienen los
   mozos": cuando el mozo da la plata, **Recibí ✓**.
5. Otra mesa: cobrala **A cuenta** (nombre y teléfono) y después cobrá esa deuda en **📒 Anotados**.
6. **Vender › 🏊 Ingreso extra**: probá cargar una entrada a la pileta.
7. **Hoy**: el **Control** tiene que decir ✔. Probá **Cerrar la caja del día**.
8. **Apagá el modo práctica** (Más › Ajustes) antes de abrir de verdad.

## Parte H — Entregar

- A **los chicos**: su link por privado + el PIN + que lean la sección de su puesto en `GUIA.md` (o que
  toquen su nombre › **❓ Cómo se usa** dentro de la app).
- Al **organizador / administración**: este archivo, `GUIA.md` y acceso a la consola de Firebase si lo va a
  mantener (Parte A, paso 2).
- Cada uno: abrir su link **con señal, en casa**, poner el PIN e **instalar la app** (GUIA.md, sección 2).

---

## Cuando haya que cambiar algo

- **Precios, productos, combos, equipo**: desde la app (Más › Carta / Equipo). No hace falta publicar nada.
- **Cambios en la app misma** (pantallas, funciones): se cambian los archivos y se repite la **Parte C**.
- **Pendiente para después**: hacer privado el repositorio de GitHub (hoy es público). No afecta a la app
  publicada, pero conviene hacerlo antes de cargar datos reales en el código.
