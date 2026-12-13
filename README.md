# Cantina Poli · Grupo Uno

App para cantinas que juntan plata para el viaje de egresados (hecha para el viaje a Bariloche, sirve para
cualquier grupo y para los años que vienen): mesas, cocina, caja, pedidos por WhatsApp, stock, gastos y
reportes. Se usa desde el celular, varias personas a la vez, y **sigue funcionando si se corta la señal**.

- **App:** https://cantina-del-poli.web.app
- **Consola de Firebase:** https://console.firebase.google.com/project/cantina-del-poli/overview
- **Cómo se usa** (para administración y el equipo): [GUIA.md](GUIA.md)
- **Publicar y entregar, paso a paso:** [ENTREGA.md](ENTREGA.md)
- **Reglas del negocio y contexto para seguir desarrollando:** [CLAUDE.md](CLAUDE.md)

## Qué hace

| Puesto | Qué hace |
|---|---|
| 🍽️ **Mozo/a** | Abre mesas, les suma pedidos, los manda a cocina (o a coordinación), los entrega y **cobra sus mesas**, y le rinde el efectivo a la Caja (con "Solo la caja cobra" en Ajustes, en cambio **pide la cuenta** y cobra la Caja). En **Mis mesas** ve lo que cargó y qué ya se cobró. |
| 📋 **Coordinación** | Recibe los pedidos de comida y los manda a cocina, ve lo listo para entregar, las cuentas pedidas y los encargues. Opcional (Ajustes). |
| 🍳 **Cocina / Cantina** | Ve solo lo que hay que cocinar (Nuevos → En preparación → Listos), suena con cada pedido, marca agotados y avisa faltantes. Es opcional: si la cocina no tiene celular, los pedidos van directo a la cuenta. |
| 💰 **Caja** (una sola persona) | La plata: confirma el efectivo que rinden los mozos (**Recibí**) y las transferencias, cobra las mesas si hace falta (efectivo, transferencia o **a cuenta**), venta directa, **encargues** para retirar (también de otros días), **ingresos extra** (pileta, entradas…), **Anotados** (quién debe, llamar, WhatsApp, cobrar), gastos, transferencias por verificar, **control** vendido = plata, cierre de caja, stock, reportes y la carta. |

Además:

- **Carta fácil de cambiar**: precio con un toque, subir un % a toda la carta o a una categoría (con vista
  previa y redondeo), agregar, sacar y volver a poner productos, renombrar categorías, copiarla para otro grupo.
- **Menú para clientes** (link + QR): el cliente arma su pedido y lo manda por WhatsApp. El link del mensaje,
  abierto en la caja, carga el pedido solo (o se pega el mensaje, en iPhone).
- **Gastos y ganancia real**, meta del viaje y reportes de día, semana, mes y temporada, con Excel.
- **Modo práctica**: para aprender sin ensuciar las ventas (lo de práctica nunca se mezcla con lo real).
- **Ayuda adentro de la app** para cada puesto e instrucciones para instalarla (Android e iPhone).

## Cómo funciona por dentro

```
Celular / tablet (app instalada desde el navegador: PWA)
  Interfaz (React)  ⇄  caché local de Firestore (IndexedDB: datos + cambios pendientes)
  Service worker: guarda la app para que abra sin internet
        │  se sincroniza sola cuando hay señal
        ▼
Firebase (Google, plan gratis):
  Hosting (sirve la app) · Firestore (datos) · Authentication (login) · reglas de seguridad (permisos)
```

- **No hay servidor propio ni nada que mantener.** Cada celular habla directo con Firebase. Sin señal, se
  trabaja contra la copia local y todo se sube solo al volver (sin duplicados).
- **Una mesa abierta no es un documento**: es el conjunto de pedidos de esa mesa que todavía no se cobraron. Dos
  mozos sumando pedidos a la misma mesa sin señal nunca la duplican. Cerrarla guarda los cobros y cierra sus
  pedidos en una sola escritura (todo o nada: no se cobra dos veces).
- **Sin contador central**: cada persona numera sus pedidos con su letra (L-1, L-2…), así se trabaja sin señal.
- **Cada estado** (en preparación, listo, entregado, cerrado, anulado) es una marca de tiempo que se escribe una
  sola vez: el estado visible es el más avanzado y nunca "retrocede".
- **Nada se borra**: pedidos, cobros y gastos se anulan. Lo ya entregado o cobrado solo lo anula la caja.
- **Stock del día**: la caja carga cuánto hay; lo que queda se calcula de los pedidos.
- **Resúmenes por jornada** (`resumenes/`): se guardan al cerrar la caja (o solos al día siguiente) y alimentan
  los reportes de semana y temporada sin leer miles de pedidos.
- La **jornada** corta a las 6 AM hora argentina (lo de la madrugada cuenta para la noche anterior).

### Seguridad

Revisada a fondo el 3/12/2026 (reglas atacadas contra el emulador). Cómo quedó:

- **Permisos en el servidor** (`firestore.rules`, con tests): nadie cobra a nombre de otro, el equipo no cambia
  precios ni ve la caja, nadie ve los PINs salvo las organizadoras, y quien se desactiva pierde el acceso en
  todos sus celulares al instante.
- **Cada persona entra con su propio link + PIN** (las organizadoras, con Google). Un link sirve solo para su
  persona: alguien del grupo no puede probar PINs de otro (con el link grupal anterior, un script adivinaba el
  PIN de la caja en segundos). La lista del equipo la ve solo quien ya entró.
- **Solo las cuentas habilitadas crean cantinas** (ver "Habilitar a una organizadora" más abajo). Cualquiera
  puede abrir la página, pero sin estar habilitada no puede crear nada, y para entrar a una cantina necesita su
  link personal + PIN.
- **Lo de práctica** solo se puede cargar con el modo práctica prendido (no se pueden "esconder" ventas reales).
- **Menú público** (`publicMenus/`): nombre, WhatsApp, productos y precios, nada más. El nombre y el WhatsApp
  tienen que ser los de la cantina (la caja no puede poner otro número). Los pedidos que llegan por WhatsApp se
  validan contra la carta real y la caja los revisa antes de guardarlos.
- **Montos**: el total de un pedido se recalcula de sus ítems al leerlo, y las reglas rechazan totales absurdos.
- **Salir** sube lo pendiente y borra todo lo de la app en ese aparato (tablets compartidas).
- **Hosting**: headers de seguridad y una CSP en modo "solo reportar" (`firebase.json`). Para hacerla
  obligatoria: probar en celulares reales el ingreso con Google (popup y, en iPhone instalada, redirección),
  unirse, Excel, QR, "Actualizar" y WhatsApp; después cambiar `Content-Security-Policy-Report-Only` por
  `Content-Security-Policy` en un deploy que también cambie la app.
- La `apiKey` de Firebase que va en la app **no es un secreto** (siempre es pública): la seguridad la dan las
  reglas y el login.

Decidido no hacer (por ahora), con lo que habría que hacer si hiciera falta:

- **La caja puede marcar como "llegó" una transferencia que cobró ella misma**: así trabajan (la que cobra por MP
  es la que mira la app de MP). Queda registrado quién la verificó.
- **App Check** (frena scripts que gastan la cuota gratis desde afuera de la app): agrega pasos en la consola;
  conviene sumarlo si la app se usa en muchos lugares.
- `npm audit`: las alertas que quedan son de herramientas de desarrollo (`firebase-tools`, `workbox-build`) o
  de código que solo corre en Node (`@grpc/grpc-js`); no llegan a la app publicada.

## Estructura

| Carpeta | Qué hay |
|---|---|
| `src/domain/` | Lógica pura con tests: jornada, pedidos, mesas abiertas, cobros, stock, reportes, carta, links de WhatsApp |
| `src/data/` | Firebase: conexión con caché offline, conversión de documentos, acciones y datos en vivo (cada puesto escucha solo lo que usa) |
| `src/features/` | Pantallas: `onboarding`, `mesas` (mozo/a), `cocina`, `caja`, `admin` (reportes, carta, equipo, ajustes), `publico` (menú para clientes), `shared` |
| `src/app/` | Arranque, elección de puesto, pestañas, avisos, actualización de la app |
| `firestore.rules` | Reglas de seguridad (tests en `tests/rules/`) |
| `tests/e2e/` | Pruebas de punta a punta con varios celulares a la vez (Playwright) |

## Desarrollo

Requisitos: Node 22+ y Java 21+ (para los emuladores). Si no hay Java instalado, alcanza con descomprimir un JDK
en `~/tools/jdk-*`: los scripts lo encuentran solos.

```bash
npm install
npm run emulators      # Firebase local (datos de prueba, nunca reales). Panel: http://127.0.0.1:4000
npm run dev            # en otra terminal: http://localhost:5173
```

En los emuladores, "Entrar con Google" abre una pantalla de prueba donde se inventa la cuenta.

### Tests

```bash
npm test               # lógica
npm run test:rules     # reglas de seguridad contra el emulador
npm run test:e2e       # dos jornadas completas: compila la app, levanta emuladores y la maneja con Edge
npm run typecheck
```

La prueba de punta a punta guarda capturas de cada pantalla en `test-results/pantallas/`. En GitHub, cada cambio
corre tipos, lógica, reglas y build (`.github/workflows/pruebas.yml`).

## Publicar una versión nueva

```bash
npx firebase login     # una sola vez por computadora
npm run publicar       # compila y sube la app, las reglas y los índices
```

Los celulares muestran "Hay una versión nueva → Actualizar" (la app nunca se recarga sola en medio de un pedido).

### Habilitar a una organizadora para crear su cantina

La app está cerrada: solo las cuentas de Google de una lista pueden crear cantinas (así otros grupos o gente
ajena no la usan sin permiso, y no se gasta el límite gratis). Para habilitar a alguien:

1. Abrir la base de datos: https://console.firebase.google.com/project/cantina-del-poli/firestore/databases/-default-/data
2. En la colección **creators** → **Agregar documento**. Si todavía no existe, **Iniciar colección** con el id
   `creators`.
3. **ID del documento**: el email de Google de la persona, exacto (por ejemplo `sofia.perez@gmail.com`).
4. Un campo cualquiera para poder guardar, por ejemplo `nota` (texto) = `Grupo 2, verano 2027`. Guardar.

Para sacarle el permiso, borrar ese documento (las cantinas que ya creó siguen andando). Las organizadoras que
se suman a una cantina que ya existe (Más › Equipo › Organizadora) no necesitan estar en la lista.

### Desde cero, en otro proyecto de Firebase

1. Crear el proyecto en <https://console.firebase.google.com> (plan gratis, Spark).
2. **Firestore Database** → crear base de datos en modo producción (este proyecto quedó en `nam5`; la región casi
   no importa porque la app trabaja primero en el celular).
3. **Authentication** → Comenzar → habilitar **Anónimo** y **Google**.
4. **Configuración del proyecto → Tus apps → Web**: registrar la app y copiar los datos a `.env.production`
   (ver `.env.example`). Como `authDomain` usar `<id-del-proyecto>.web.app` (el mismo dominio de la app: así el
   ingreso con Google funciona también en iPhone con la app instalada).
5. En Google Cloud → **APIs y servicios → Credenciales** → el cliente OAuth "Web client (auto created by Google
   Service)" → **URIs de redireccionamiento autorizados**: agregar `https://<id-del-proyecto>.web.app/__/auth/handler`.
6. En `.firebaserc`, el alias `prod` con el id del proyecto. Después: `npm run publicar`.

### Costos y límites

El plan gratis alcanza de sobra para una cantina por noche (unas 50.000 lecturas y 20.000 escrituras por día;
cada puesto escucha solo lo que necesita). Si muchas cantinas la usaran la misma noche, conviene pasar a
**Blaze** con una alerta de presupuesto de USD 5: tiene la misma cuota gratis y evita que se corte la
sincronización si un día se pasan.

## Ideas para más adelante

- **Consumo del equipo**: lo que come el equipo, registrado aparte (sin cobrar, pero descontando stock).
- **Vuelto como donación**: "dejá el vuelto para el viaje", con su propio total.
- **Pantalla de retiro**: una tele o tablet que muestre "Juan, tu pedido está listo".
- **Modo oscuro** para la cocina.
