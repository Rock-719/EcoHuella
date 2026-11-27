# EcoHuella — Calculadora de Huella de Carbono Personal

![Logo de EcoHuella](img/logo.svg)

**Proyecto de aula — Ingeniería de Software — MVP web responsiva**

EcoHuella es una aplicación web que permite a una persona **estimar su huella de carbono mensual y anual (kg CO₂e)** a partir de tres áreas de su vida cotidiana: **transporte**, **consumo energético** y **alimentación**. A partir de los datos ingresados, el sistema calcula las emisiones por categoría, las agrega en un total, muestra el desglose con gráficos, identifica la categoría de mayor contribución y ofrece recomendaciones concretas para reducirla. Todo queda guardado en un historial consultable y los factores de emisión son configurables por un administrador.

El propósito del proyecto es aplicar prácticas de ingeniería de software (levantamiento de requisitos, trazabilidad, modelado UML, desarrollo incremental y pruebas automatizadas) sobre un problema ambiental real y de fácil comprensión.

---

## 1. Alcance del MVP

### 1.1 Qué SÍ incluye

| Área | Funcionalidad |
|------|---------------|
| Identificación | Registro e inicio de sesión con **contraseña** (`POST /api/auth/registro`, `POST /api/auth/login`, alias `POST /api/usuarios`): hash **scrypt** en la base de datos, **token de sesión** de 256 bits con vigencia de 7 días (tabla `sesiones`) enviado en la cabecera `x-sesion`, y sesión recordada en `localStorage`. Roles `usuario` y `admin`. |
| RF01 | Registro de uno o más medios de transporte: medio, distancia por viaje (km), frecuencia semanal, tipo de combustible y consumo opcional (L/100 km o kWh/100 km). |
| RF02 | Registro del consumo mensual de electricidad (kWh), con posibilidad de usar un factor de emisión de electricidad personalizado. |
| RF03 | Registro de la categoría de alimentación (5 dietas) y la frecuencia semanal de consumo de carne roja (0–7 porciones). |
| RF04–RF06 | Cálculo de emisiones por categoría (transporte, energía, alimentación) con `Emisiones = Actividad × Factor`. |
| RF07 | Huella total mensual y proyección anual. |
| RF08 | Visualización: tabla de desglose, porcentajes por categoría, gráfico *doughnut* de categorías (Chart.js) y gráfico de barras de evolución histórica. |
| RF09 | Recomendaciones de la categoría con mayor contribución porcentual (catálogo en BD, máximo 2 sugerencias por cálculo). |
| RF10 | Historial de cálculos con fecha, emisiones y porcentajes; detalle de cada cálculo con sus registros y comparación entre dos cálculos. |
| RF11 | Administración de factores de emisión (listar, crear y modificar) restringida al rol administrador. |
| Base de datos | PostgreSQL 15+ / **Supabase** con **8 tablas** (`usuarios`, `sesiones`, `factores_emision`, `calculos_huella`, tres `registro_*` y `recomendaciones`), esquema definido en `database/schema.sql` (única fuente de verdad) y datos semilla (factores, recomendaciones y administrador con su contraseña guardada como hash scrypt). |
| Calidad | 28 pruebas unitarias (`npm test`) y una prueba de humo de la API completa con **51 verificaciones** (`npm run smoke`). |
| Interfaz | Sitio **multipágina responsivo** con **Bootstrap 5** + hoja de estilos local `styles.css` (paleta esmeralda) y **tema claro/oscuro** conmutable (`js/tema.js`): pantalla de inicio (`index.html`), acceso (`login.html`) y aplicación (`app.html`) con tres pestañas: **Calculadora**, **Historial** y **Administración** (esta última solo visible para administradores). |

### 1.2 Qué NO incluye (fuera de alcance)

- **Recuperación de contraseña, verificación de correo y bloqueo de cuenta**: la contraseña se almacena con hash `scrypt` y token propio de sesión (no se usa JWT ni OAuth); no hay flujo de «olvidé mi contraseña».
- **CRUD completo de usuarios** (no se pueden editar ni eliminar usuarios desde la interfaz).
- **Inteligencia artificial** ni recomendaciones generadas por modelos predictivos.
- **IoT / sensores / lectura de contadores** (no se integra con medidores eléctricos, vehículos ni wearables).
- **APIs externas** de factores de emisión (los factores son locales y los administra el usuario).
- **Múltiples períodos de cálculo**: el período es mensual fijo (RN09); no se registran datos por día ni por año calendario.
- **Multilenguaje (i18n)**: la interfaz está solo en español.
- **Notificaciones, exportación a PDF/CSV, modo offline (PWA)** y trabajo colaborativo.
- **Pruebas end-to-end automatizadas de la interfaz** (el navegador se prueba manualmente; lo automatizado es el motor y la API).
- **Despliegue en producción** (contenedores, HTTPS, balanceo, respaldos automáticos).

---

## 2. Arquitectura

Arquitectura **cliente-servidor en tres capas** con frontend estático servido por el mismo proceso Express:

```
┌────────────────────────────────────────────────────────────────────────┐
│  NAVEGADOR (cliente)                                                   │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ Interfaz: index/login/app.html + js/ (Bootstrap 5 + styles.css)  │  │
│  │  Inicio · Acceso (login/registro) · 3 pestañas: Calc | Hist | Adm │  │
│  │  Chart.js: gráfico doughnut de categorías y barras históricas   │   │
│  └───────────────────────────┬──────────────────────────────────────┘  │
└──────────────────────────────┼─────────────────────────────────────────┘
                               │  HTTP/JSON  (fetch API)
                               ▼
┌────────────────────────────────────────────────────────────────────────┐
│  SERVIDOR Node.js — Express (server.js + src/auth.js, puerto 3000)     │
│                                                                        │
│  ┌──────────────────────┐   ┌──────────────────────┐                   │
│  │ Capa de Validaciones │   │ Motor de cálculo     │                   │
│  │ src/validaciones.js  │──▶│ src/motor.js         │  (módulo puro)    │
│  │ RN01–RN05, RN09      │   │ RN06–RN08, RN11, RN15│                   │
│  └──────────────────────┘   └──────────┬───────────┘                   │
│                                        │                               │
│  ┌─────────────────────────────────────▼─────────────────────────────┐ │
│  │ Repositorio / DAO — src/db.js (pool pg, ensureSchema,            │ │
│  │ cargarFactores, transacciones) + src/seeds.js (datos semilla)     │ │
│  └─────────────────────────────────────┬─────────────────────────────┘ │
│  Middlewares: obtenerSesion · requiereSesion (401) ·                   │
│               requiereAdministrador (401/403 en RF11)                  │
└────────────────────────────────────────┼───────────────────────────────┘
                                         │  TCP 5432 + TLS (pg)
                                         ▼
                     ┌───────────────────────────────────────┐
                     │  PostgreSQL / Supabase — public       │
                     │  usuarios · factores_emision ·        │
                     │  calculos_huella · registro_energia · │
                     │  registro_transporte ·                │
                     │  registro_alimentacion ·              │
                     │  recomendaciones · sesiones            │
                     └───────────────────────────────────────┘
```

En Mermaid (se puede pegar en cualquier visor de Mermaid, p. ej. GitHub o mermaid.live):

```mermaid
flowchart TB
    U[Usuario / Administrador] -->|HTTP JSON| FE["Interfaz multipágina<br/>index.html · login.html · app.html<br/>+ js/ (Bootstrap 5, Chart.js)"]
    FE -->|fetch /api/* con x-sesion| API["API REST — server.js (Express :3000)"]
    API --> AUTH["Autenticación<br/>src/auth.js (scrypt + token)"]
    API --> VAL["Capa de validaciones<br/>src/validaciones.js"]
    API --> MOT["Motor de cálculo<br/>src/motor.js"]
    API --> DBP["Repositorio/DAO<br/>src/db.js + src/seeds.js"]
    DBP -->|TCP 5432 + TLS| DB[("PostgreSQL / Supabase — esquema public<br/>8 tablas")]
    MOT -.lee factores vigentes.-> DBP
    AUTH -.lee y crea.-> DBP
```

**Notas de diseño**

- El frontend estático (`index.html`, `login.html`, `app.html`, la carpeta `js/` y los logotipos SVG de `img/`) se sirve con `express.static`, por lo que no se necesita un servidor web adicional.
- Un middleware de seguridad bloquea la descarga de `server.js`, `package.json`, `/src/`, `/database/`, `/docs/`, `/test/` y de archivos `.sql`, `.puml` y `.md` (verificado por la prueba de humo: `GET /server.js` ⇒ **404**).
- `src/motor.js` es deliberadamente un **módulo puro** (sin base de datos ni HTTP) para poder probarlo de forma unitaria y aislada.

---

## 3. Estructura de carpetas

```
EcoHuella/
├── README.md                  ← este documento (entregable)
├── index.html                 Pantalla de inicio: introducción al proyecto y acceso
├── login.html                 Inicio de sesión y creación de cuenta (pestañas)
├── app.html                   Aplicación: 3 pestañas (RF01–RF11), requiere sesión
├── js/
│   ├── compartido.js          Sesión y token, acceso a la API, barra superior
│   ├── login.js               Formularios de acceso (login y registro)
│   ├── tema.js                Tema claro/oscuro (data-bs-theme, localStorage)
│   └── app.js                 Lógica de la calculadora: catálogos, cálculo, historial, admin
├── styles.css                 Estilos propios (paleta esmeralda sobre Bootstrap 5)
├── img/
│   ├── logo.svg               Logo de EcoHuella (insignia a color: portada y favicon)
│   └── logo-blanco.svg        Logo monocromo para la barra de navegación
├── server.js                  API REST de Express + middlewares de sesión y rol
├── package.json               Scripts: start, dev, test, smoke, limpiar
├── src/
│   ├── motor.js               Motor de cálculo (fórmulas, constantes, RN06–RN08, RN11, RN15)
│   ├── validaciones.js        Reglas de validación de entrada (RN01–RN05, RN09)
│   ├── auth.js                Hash scrypt de contraseñas, token de sesión y expiración (7 días)
│   ├── db.js                  Pool PostgreSQL (pg), ensureSchema, cargarFactores
│   └── seeds.js               Datos semilla: factores de emisión y recomendaciones
├── database/
│   └── schema.sql             Esquema PostgreSQL: 8 tablas + INSERT de datos semilla
├── test/
│   ├── motor.test.js          21 pruebas unitarias (motor y validaciones)
│   └── auth.test.js           7 pruebas unitarias (contraseñas y sesiones)
├── scripts/
│   ├── limpiar-bd.js          Limpieza de la BD conservando al administrador (solo DELETE)
│   └── smoke.js               Prueba de humo de la API (51 verificaciones)
└── docs/
    ├── matriz-trazabilidad.md RF ↔ HU ↔ CU ↔ RN ↔ UML ↔ endpoint ↔ pruebas
    ├── casos-de-prueba.md     Casos de prueba funcionales (unitarias/API/aceptación)
    ├── manual-usuario.md      Guía paso a paso de uso de la aplicación
    ├── registro-cambios.md    Registro de errores, decisiones técnicas y correcciones
    └── diagramas/
        ├── README.md          Cómo renderizar los diagramas sin instalar Java
        ├── casos-de-uso.puml
        ├── actividad-calculo.puml
        ├── clases.puml
        ├── secuencia-calculo.puml
        ├── componentes.puml
        ├── despliegue.puml
        ├── er-entidades.puml
        ├── caso-uso-rf01.puml … caso-uso-rf11.puml  Un diagrama de casos de uso por RF
        ├── clases-rf01.puml … clases-rf11.puml      Un diagrama de clases por RF
        ├── actividad-rf01.puml … actividad-rf11.puml  Un diagrama de actividades por RF
        ├── secuencia-rf01.puml … secuencia-rf11.puml  Un diagrama de secuencia por RF
        └── *.png                Imágenes rasterizadas de los 51 diagramas
```

---

## 4. Requisitos previos

| Requisito | Versión mínima recomendada |
|-----------|----------------------------|
| Node.js   | 18 o superior (usa `fetch` global y el runner `node --test`) |
| npm       | incluido con Node.js |
| PostgreSQL| 15 o superior en local, o un proyecto gratuito en [Supabase](https://supabase.com) |
| Navegador | Chrome/Edge/Firefox recientes (Bootstrap y Chart.js se cargan por CDN; `styles.css` es local) |
| Opcional  | VS Code + extensión **PlantUML** para ver los diagramas |

---

## 5. Instalación y uso

### Opción A — Supabase (recomendada para desplegar en la web)

```bash
# 1. Instalar dependencias (express, cors, pg, helmet, dotenv)
npm install

# 2. Crear el proyecto en https://supabase.com y pegar database/schema.sql
#    en Dashboard -> SQL Editor -> New query -> Run
#    (crea las 8 tablas, los catálogos y el administrador)

# 3. Configurar la conexión
Copy-Item .env.example .env
#    Editar .env con DB_HOST / DB_PASSWORD de "Connect settings" de Supabase

# 4. Arrancar el servidor
npm start
```

### Opción B — PostgreSQL local

```bash
npm install
npm start     # ensureSchema() aplica database/schema.sql si faltan las tablas
# http://localhost:3000
```

> `ensureSchema()` es idempotente: si las tablas ya existen no vuelve a crear nada.

### La base de datos no viaja con el repositorio

El repositorio contiene **solo código**: `database/schema.sql` (el DDL de las 8 tablas + datos semilla) y `src/seeds.js`. Los datos reales viven en el servidor PostgreSQL de cada equipo (o en Supabase) y **no se suben a GitHub**.

`database/schema.sql` es la **única fuente de verdad** del esquema y funciona en dos escenarios:

1. **Pegado en Supabase** — SQL Editor → *New query* → pegar → *Run*.
2. **Automático en local** — al arrancar, `ensureSchema()` (en `src/db.js`) detecta que `usuarios` no existe y ejecuta el mismo archivo. Después siembra catálogos y administrador.

No hace falta exportar ni importar nada: los factores de emisión, las recomendaciones y el administrador se crean desde el propio script.

### Comandos de verificación

```bash
npm test          # Pruebas unitarias del motor, las validaciones y la autenticación (node --test)
npm run smoke     # Prueba de humo de la API: requiere el servidor corriendo (npm start)
npm run limpiar   # Limpieza de la BD conservando al administrador (simulación por defecto)
```

- `npm test` ejecuta `node --test "test/**/*.test.js"` y **no necesita base de datos**.
- `npm run smoke` ejecuta `node scripts/smoke.js` contra `http://localhost:3000` (variable `BASE_URL`) y **sí requiere PostgreSQL y el servidor activos**. Termina con código de salida `1` si alguna verificación falla.
- `npm run limpiar` ejecuta `node scripts/limpiar-bd.js` (requiere PostgreSQL). Por defecto es una **simulación** que muestra los recuentos y el plan; con `npm run limpiar -- --confirmar` elimina los datos de los usuarios de prueba conservando **al administrador, sus cálculos y los catálogos** (`factores_emision`, `recomendaciones`). Solo ejecuta sentencias `DELETE`: tablas, columnas y relaciones quedan intactas (se comprueba con `information_schema`). Con `--incluir-catalogo` se vacían también los catálogos, que `ensureSchema()` vuelve a sembrar al reiniciar.

### Credenciales del administrador

| Dato | Valor |
|------|-------|
| Correo | **`admin@ecohuella.local`** |
| Contraseña | La que se definió al crear el despliegue. En `database/schema.sql` la fila se siembra con su **hash scrypt** (`scrypt:<sal>:<hash>`), por lo que **la contraseña en claro no aparece en ningún archivo del repositorio** |
| Rol | `admin` (fila sembrada por `database/schema.sql`; si quedara sin contraseña, `ensureSchema()` la asigna desde `ADMIN_PASSWORD`) |
| Uso en API | Tras `POST /api/auth/login` se recibe un **token** que debe enviarse en la cabecera **`x-sesion: <token>`** (o `Authorization: Bearer <token>`). Las rutas de factores exigen además el rol `admin` mediante `requiereAdministrador` (401 sin sesión, 403 sin rol). |

Al iniciar sesión con ese correo, la pestaña **⚙️ Administración** se hace visible y se habilita `POST /api/factores` y `PUT /api/factores/:id`. Las contraseñas se guardan con hash **scrypt** (`src/auth.js`, formato `scrypt:<sal>:<hash>`); nunca se almacenan ni se devuelven en claro.

---

## 6. Configuración por variables de entorno

Todas tienen valor por defecto, por lo que la aplicación arranca sin configurar nada:

| Variable | Descripción | Valor por defecto |
|----------|-------------|-------------------|
| `DB_HOST` | Host del servidor PostgreSQL. En Supabase: `db.<project-ref>.supabase.co` | `localhost` |
| `DB_PORT` | Puerto del servidor PostgreSQL | `5432` |
| `DB_USER` | Usuario de PostgreSQL | `postgres` |
| `DB_PASSWORD` | Contraseña de PostgreSQL | `postgres` |
| `DB_NAME` | Nombre de la base de datos | `postgres` |
| `DB_SSL` | `disable` / `require` / `verify` (por defecto: sin TLS en local, TLS verificado en host remoto) | *(según host)* |
| `DB_POOL_MAX` | Tamaño máximo del pool de conexiones | `10` |
| `PORT` | Puerto HTTP del servidor Express | `3000` |
| `NODE_ENV` | Entorno de ejecución (`production` exige cambiar `ADMIN_PASSWORD` si el admin no tiene hash) | *(sin definir)* |
| `ADMIN_PASSWORD` | Contraseña inicial del administrador **solo si no tiene hash** | `admin123` |
| `BASE_URL` (solo smoke) | URL base para `scripts/smoke.js` | `http://localhost:3000` |

### Opción A — Archivo `.env` (recomendada)

`dotenv` carga automáticamente el archivo `.env` de la raíz al arrancar:

```powershell
Copy-Item .env.example .env   # en Linux/macOS: cp .env.example .env
# Edita .env con tus valores y luego:
npm start
```

El archivo `.env` está en `.gitignore`: **nunca se sube a GitHub**. Lo que sí viaja en el repositorio es la plantilla `.env.example`, sin secretos reales.

### Opción B — Variables de entorno en la sesión

```powershell
$env:DB_HOST="db.xxxxxxxxxxxxxxxx.supabase.co"; $env:DB_USER="postgres"; $env:DB_PASSWORD="tu_password"; $env:DB_NAME="postgres"; $env:PORT="3000"
npm start
```

---

## 7. API REST

**Autenticación.** El cliente registra o inicia sesión y recibe un `token` de 64 caracteres hexadecimales (256 bits, vigencia de 7 días, tabla `sesiones`). Ese token se envía en cada petición protegida mediante la cabecera **`x-sesion: <token>`** o **`Authorization: Bearer <token>`** (también se acepta `token` en el cuerpo; la query ya no se acepta, para que el token no aparezca en URLs, historial ni logs). Los middlewares de `server.js` son `obtenerSesion` (adjunta `req.usuario`), `requiereSesion` (**401** sin sesión) y `requiereAdministrador` (**401** sin sesión / **403** sin rol `admin`).

| Método | Ruta | Descripción | Autorización |
|--------|------|-------------|--------------|
| `POST` | `/api/auth/registro` | Registro con `nombre`, `correo` y `password` (≥ 6 caracteres) → **201** `{ usuario, token }` (409 si el correo ya existe) | pública |
| `POST` | `/api/auth/login` | Inicio de sesión con `correo` + `password` → **200** `{ usuario, token }` (401 si no coincide, **429** si se excede el límite de intentos fallidos) | pública |
| `POST` | `/api/auth/salir` | Cierra la sesión: elimina el token de la tabla `sesiones` | token |
| `POST` | `/api/usuarios` | Alias de `/api/auth/registro` (compatibilidad) → **201** | pública |
| `GET`  | `/api/catalogos` | Medios, combustibles, dietas, límites de frecuencia y factores vigentes | pública |
| `POST` | `/api/calculos` | RF04–RF07 + RF09: valida, calcula, persiste y devuelve resultados + recomendaciones | **sesión** |
| `GET`  | `/api/calculos` | RF10: historial con emisiones y porcentajes (solo los propios) | **sesión** |
| `GET`  | `/api/calculos/:id` | RF10: detalle del cálculo con sus registros de transporte, energía y alimentación | **sesión** (403 si es de otro usuario y no eres admin) |
| `GET`  | `/api/recomendaciones?categoria=` | RF09: catálogo de recomendaciones | pública |
| `GET`  | `/api/factores` | RF11: lista de factores de emisión | pública (lectura) |
| `POST` | `/api/factores` | RF11: crea un factor (409 si la clave ya existe) | **rol `admin`** |
| `PUT`  | `/api/factores/:id` | RF11: modifica `factor` y/o `activo` | **rol `admin`** |

Códigos de respuesta relevantes: `201` (cuenta creada), `400` (datos inválidos con `errores[]`), `401` (sesión ausente, caducada o credenciales incorrectas), `403` (rol distinto de `admin` o cálculo ajeno), `404` (recurso inexistente o ruta `/api` desconocida), `409` (correo o clave duplicados), `429` (demasiados intentos fallidos en autenticación), `500` (error interno).

---

## 8. Fórmulas de cálculo (implementadas en `src/motor.js`)

### 8.1 Constantes exactas

| Constante | Valor | Significado |
|-----------|-------|-------------|
| `SEMANAS_POR_MES` | **4.345** | 365 días ÷ 12 meses ÷ 7 días = 4,3452… (se usa 4,345) |
| `FRECUENCIA_TRANSPORTE_MIN` | **1** | usos mínimos por semana de un medio de transporte |
| `FRECUENCIA_TRANSPORTE_MAX` | **21** | usos máximos por semana (3 trayectos diarios) |
| `FRECUENCIA_CARNE_MIN` | **0** | porciones de carne roja mínimas por semana |
| `FRECUENCIA_CARNE_MAX` | **7** | porciones de carne roja máximas por semana |
| `FRECUENCIA_CARNE_REFERENCIA` | **3** | frecuencia de referencia de la dieta (porciones/semana) |
| `MULT_MIN` | **0.6** | límite inferior del multiplicador de frecuencia |
| `MULT_MAX` | **1.6** | límite superior del multiplicador de frecuencia |
| `MEDIOS_NO_MOTORIZADOS` | `["bicicleta", "caminata"]` | medios con factor 0 que ignoran el combustible |
| `DIETAS_SIN_CARNE` | `["vegetariana", "vegana"]` | dietas cuyo factor no se ajusta por frecuencia |
| `CATEGORIAS` | `["Transporte", "Energia", "Alimentacion"]` | claves de las tres áreas |

### 8.2 Fórmulas

| # | Concepto | Fórmula | Fuente |
|---|----------|---------|--------|
| 1 | **Kilómetros mensuales de transporte** | `km_mes = distancia_km × frecuencia_semanal × 4.345` | `calcularTransporte()` |
| 2 | **Transporte no motorizado** (bicicleta, caminata) | `emisiones = 0` (se ignora `tipo_combustible` y el consumo) | `MEDIOS_NO_MOTORIZADOS` |
| 3 | **Vehículo eléctrico con consumo declarado** | `kwh_mes = (km_mes ÷ 100) × consumo_kwh_100km`<br>`emisiones = kwh_mes × factor_electricidad (0,126 kgCO₂e/kWh)` | rama `fuente = "kWh/100km"` |
| 4 | **Vehículo de combustión con consumo declarado** | `litros_mes = (km_mes ÷ 100) × consumo_litros_100km`<br>`emisiones = litros_mes × factor_combustible` (gasolina 2,31 · diésel 2,68 · GLP 1,51 kgCO₂e/L) | rama `fuente = "litros/100km"` |
| 5 | **Transporte sin consumo declarado** (por defecto: transporte público o vehículo promedio) | `emisiones = km_mes × factor_km`<br>(automóvil 0,192 · motocicleta 0,103 · bus 0,089 · taxi 0,17 · transporte eléctrico 0,055 kgCO₂e/km) | rama `fuente = "km"` |
| 6 | **Consumo energético** | `emisiones = consumo_kwh × factor_electricidad`<br>El factor por defecto es el vigente en BD (0,126 kgCO₂e/kWh); el usuario puede declarar el suyo (`energia.factor_electricidad`). | `calcularEnergia()` |
| 7 | **Multiplicador de frecuencia (dieta con carne)**<br>f = porciones de carne roja por semana | `mult = limitar( 0.6 + 0.4 × (f ÷ 3) ; 0.6 … 1.6 )`<br>· f = 0 ⇒ 0,60 · f = 3 (referencia) ⇒ 1,00 · f = 7 ⇒ 1,53 (tope 1,6) | `multiplicadorFrecuencia()` |
| 8 | **Dietas sin carne** (vegetariana, vegana) | `mult = 1` y `frecuencia_semanal` se guarda como 0 | `DIETAS_SIN_CARNE` |
| 9 | **Emisiones de alimentación** | `emisiones = factor_dieta (kgCO₂e/mes) × multiplicador`<br>(alta_carne 210 · mixta 150 · baja_carne 110 · vegetariana 80 · vegana 60) | `calcularAlimentacion()` |
| 10 | **Huella total mensual (RN07)** | `total_mes = Σ emisiones_transporte + emisiones_energia + emisiones_alimentacion` | `calcularHuella()` |
| 11 | **Proyección anual (RN08)** | `total_anual = total_mes × 12` | `calcularHuella()` |
| 12 | **Porcentaje por categoría (RF08)** | `%_cat = (emisiones_cat ÷ total_mes) × 100`<br>Si `total_mes = 0`, todos los porcentajes son `0` (sin división por cero) | `calcularHuella()` |
| 13 | **Categoría de mayor contribución y recomendaciones (RN11)** | `categoría_mayor = argmax(emisiones_cat)`; se devuelven hasta **2** descripciones de esa categoría del catálogo `recomendaciones` | `recomendar()` |
| 14 | **Redondeo de presentación (RN15)** | `mostrar(v) = Math.round((v + Number.EPSILON) × 100) ÷ 100` (2 decimales solo al mostrar); internamente las columnas de emisiones son `DECIMAL(12,4)` | `mostrar()` + `asegurarPrecision()` en `src/db.js` |
| 15 | **Historial (RF10)** | Porcentajes recalculados desde lo persistido: `pct = (valor ÷ emisiones_totales) × 100` y `total_anual_historial = emisiones_totales × 12` | `GET /api/calculos` |

> **Período (RN09):** todas las magnitudes están expresadas en un **período mensual** (`km/mes`, `kWh/mes`, `kg CO₂e/mes`), rotulado en la interfaz como «Período: 1 mes (RN09)».

---

## 9. Factores de emisión semilla (`src/seeds.js` / `database/schema.sql`)

| Clave | Categoría | Subcategoría | Factor | Unidad |
|-------|-----------|--------------|--------|--------|
| `transporte.automovil` | Transporte | Automóvil | 0,192 | kgCO2e/km |
| `transporte.motocicleta` | Transporte | Motocicleta | 0,103 | kgCO2e/km |
| `transporte.bus` | Transporte | Bus Público | 0,089 | kgCO2e/km |
| `transporte.taxi` | Transporte | Taxi | 0,17 | kgCO2e/km |
| `transporte.bicicleta` | Transporte | Bicicleta/Caminata | 0 | kgCO2e/km |
| `transporte.caminata` | Transporte | Caminata | 0 | kgCO2e/km |
| `transporte.transporte_electrico` | Transporte | Transporte Eléctrico | 0,055 | kgCO2e/km |
| `energia.electricidad` | Energia | Red Eléctrica Promedio | 0,126 | kgCO2e/kWh |
| `combustible.gasolina` | Combustible | Gasolina | 2,31 | kgCO2e/L |
| `combustible.diesel` | Combustible | Diésel | 2,68 | kgCO2e/L |
| `combustible.glp` | Combustible | GLP | 1,51 | kgCO2e/L |
| `alimentacion.alta_carne` | Alimentacion | Alta presencia de carne | 210 | kgCO2e/mes |
| `alimentacion.mixta` | Alimentacion | Alimentación mixta | 150 | kgCO2e/mes |
| `alimentacion.baja_carne` | Alimentacion | Bajo consumo de carne | 110 | kgCO2e/mes |
| `alimentacion.vegetariana` | Alimentacion | Vegetariana | 80 | kgCO2e/mes |
| `alimentacion.vegana` | Alimentacion | Vegana | 60 | kgCO2e/mes |

Los factores se agrupan por prefijo de `clave` en `cargarFactores()` (`transporte.*`, `combustible.*`, `alimentacion.*`, `energia.*`) y solo se cargan los registros con `activo = 1`. Además existen **6 recomendaciones semilla** (2 por categoría) en la tabla `recomendaciones`.

---

## 10. Trazabilidad RF01–RF11 → implementación

| RF | Requisito funcional | Endpoint / servicio | Archivo implementado | Estado |
|----|---------------------|---------------------|----------------------|--------|
| RF01 | Registrar transporte | `POST /api/calculos` (campo `transporte[]`) · `GET /api/catalogos` (medios/combustibles) | `app.html` (fieldset Transporte), `js/app.js` (`agregarFilaTransporte`, `recolectarTransporte`), `src/validaciones.js`, `server.js` | ✅ Implementado |
| RF02 | Registrar energía | `POST /api/calculos` (campo `energia`) | `app.html` (fieldset Energía), `js/app.js` (envío del formulario), `src/validaciones.js` | ✅ Implementado |
| RF03 | Registrar alimentación | `POST /api/calculos` (campo `alimentacion`) | `app.html` (fieldset Alimentación), `js/app.js` (`cargarCatalogos`), `src/validaciones.js` | ✅ Implementado |
| RF04 | Calcular emisiones de transporte | `motor.calcularTransporte()` | `src/motor.js` | ✅ Implementado |
| RF05 | Calcular emisiones de energía | `motor.calcularEnergia()` | `src/motor.js` | ✅ Implementado |
| RF06 | Calcular emisiones de alimentación | `motor.calcularAlimentacion()` | `src/motor.js` | ✅ Implementado |
| RF07 | Calcular la huella total | `motor.calcularHuella()` · `POST /api/calculos` | `src/motor.js`, `server.js` | ✅ Implementado |
| RF08 | Visualizar resultados (tablas y gráficos) | Respuesta de `POST /api/calculos` y `GET /api/calculos` | `js/app.js` (`pintarResultados`, `pintarGraficoHistorial`), `app.html` (tabla + `<canvas>`), Chart.js | ✅ Implementado |
| RF09 | Recomendar según la categoría mayor | `motor.recomendar()` · `GET /api/recomendaciones` | `src/motor.js`, `server.js`, `js/app.js` (`pintarResultados`) | ✅ Implementado |
| RF10 | Consultar historial | `GET /api/calculos` · `GET /api/calculos/:id` | `server.js`, `js/app.js` (`cargarHistorial`, detalle y comparación) | ✅ Implementado |
| RF11 | Administrar factores de emisión | `GET/POST/PUT /api/factores` | `server.js` (`requiereAdministrador`), `js/app.js` (`cargarFactores`, `formNuevoFactor`), `app.html` (pestaña Administración) | ✅ Implementado |

Detalle completo (HU, casos de uso, RN, diagramas y pruebas) en [`docs/matriz-trazabilidad.md`](docs/matriz-trazabilidad.md).

> **Autenticación (transversal):** `POST /api/auth/registro`, `POST /api/auth/login` y `POST /api/auth/salir` gestionan la sesión; `src/auth.js` implementa el hash **scrypt** de las contraseñas y la generación del token. Las rutas de cálculo e historial exigen sesión vigente (`requiereSesion`) y las de factores, además, el rol `admin` (`requiereAdministrador`).

---

## 11. Reglas de negocio RN01–RN15 y dónde se cumplen

| RN | Regla | Dónde se cumple |
|----|-------|-----------------|
| **RN01** | Datos obligatorios de las tres áreas (la identidad aporta la sesión, no el cuerpo) | `src/validaciones.js` → `validarEntrada()`; `server.js` (`POST /api/calculos` devuelve **401** sin sesión válida y **400** con `errores[]` si falta algún área) |
| **RN02** | Valores numéricos **≥ 0** (distancia, consumos, factores, frecuencias) | `src/validaciones.js` → `esNumeroValido()`; `server.js` en `POST/PUT /api/factores` |
| **RN03** | La distancia se expresa en **km**, con medio de transporte válido y frecuencia semanal entera entre 1 y 21 | `src/validaciones.js` → `validarTransporte()` |
| **RN04** | El consumo eléctrico se expresa en **kWh** | `src/validaciones.js` (`consumo_kwh` ≥ 0) y `motor.calcularEnergia()` |
| **RN05** | Factores y catálogos **definidos y vigentes**: tipo de combustible, categoría de dieta, valor de factor ≥ 0 | `src/validaciones.js` (`MEDIOS`, `COMBUSTIBLES`, `DIETAS`); `server.js` en factores; `db.js` → `cargarFactores()` solo lee `activo = 1` |
| **RN06** | `Emisiones = Actividad × Factor` | `src/motor.js`: `calcularTransporte()`, `calcularEnergia()`, `calcularAlimentacion()` |
| **RN07** | `Huella Total = Transporte + Energía + Alimentación` | `src/motor.js` → `calcularHuella()` |
| **RN08** | Resultados en **kg CO₂e/mes** y proyección a **kg CO₂e/año** | `src/motor.js` (`total_anual = total_mes × 12`); `server.js` (respuesta); `app.html` (rótulos) |
| **RN09** | Consistencia temporal: período de cálculo **mensual** único | `src/motor.js` (`SEMANAS_POR_MES = 4.345`); `app.html` («Período: 1 mes (RN09)») |
| **RN10** | Los factores de emisión son **configurables** por el administrador | `POST /api/factores`, `PUT /api/factores/:id` + pestaña Administración |
| **RN11** | Las recomendaciones provienen de la categoría con **mayor contribución porcentual** | `src/motor.js` → `recomendar()`; catálogo `recomendaciones` |
| **RN12** | El historial conserva **fecha, datos y emisiones** de cada cálculo | `server.js` (transacción `BEGIN/COMMIT/ROLLBACK` sobre `calculos_huella` + 3 tablas de registro) y `fecha_calculo` con `CURRENT_TIMESTAMP` |
| **RN13** | Los resultados son **estimaciones**, no mediciones directas | Nota `nota` en la respuesta de `POST /api/calculos`; rótulo en `app.html` y pie de página |
| **RN14** | Los cálculos nuevos usan los **factores vigentes**; los históricos **conservan** el suyo | `server.js` → `cargarFactores()` por cada cálculo; cada registro persiste `factor_aplicado` y `fuente_factor` |
| **RN15** | Cálculo con precisión completa y **redondeo a 2 decimales solo al mostrar** | `motor.mostrar()` en todas las respuestas; `db.js` → `asegurarPrecision()` (`DECIMAL(12,4)`) |

---

## 12. Pruebas

### `npm test` — pruebas unitarias (`test/motor.test.js` + `test/auth.test.js`, 28 casos)

Runner nativo de Node (`node --test`), **sin base de datos**. Cobertura:

- **RF04/RN06 — transporte**: factor por km, cálculo de litros con factor de combustible, cálculo de kWh para vehículos eléctricos, cero emisiones para bicicleta/caminata.
- **RF05/RN06/RN04 — energía**: `kWh × factor` y factor de electricidad personalizado.
- **RF06/RN06/RN05 — alimentación**: multiplicador en la frecuencia de referencia (3), sensibilidad de la frecuencia, dietas sin carne y regresión del defecto que devolvía 150 fijo para todas las dietas.
- **RF07/RN07 y RF08**: total = suma de categorías, anual = 12 × mensual, porcentajes que suman 100 y rama sin emisiones.
- **RF09/RN11**: la recomendación proviene de la categoría dominante.
- **RN01–RN05, RN09 (validaciones)**: faltan datos, valores negativos, medio desconocido, incoherencia entre combustible y consumo, y entrada correcta sin errores.
- **RN15**: `mostrar()` redondea a 2 decimales.
- **Autenticación** (`test/auth.test.js`): hash con formato `scrypt:sal:hash`, sal aleatoria por contraseña, verificación correcta/incorrecta y de valores corruptos, token de 64 caracteres hexadecimales, longitud mínima de contraseña (6) y vigencia de la sesión (7 días).

### `npm run smoke` — prueba de humo de la API (`scripts/smoke.js`, 51 verificaciones)

Requiere el servidor y PostgreSQL corriendo. Ejecuta el flujo completo:

1. **Registro** → `POST /api/auth/registro`: sin contraseña ⇒ **400**, contraseña < 6 caracteres ⇒ **400**, registro correcto ⇒ **201** con `token` (64 caracteres) y usuario con rol `usuario` (sin `password_hash`), correo duplicado ⇒ **409**.
2. **Inicio de sesión** → `POST /api/auth/login`: contraseña incorrecta ⇒ **401**, correcta ⇒ **200** con un token nuevo.
3. **Sesión obligatoria** → `POST /api/calculos` y `GET /api/calculos` sin token ⇒ **401**.
4. **Catálogos** → `GET /api/catalogos` (7 medios, 5 dietas, factor de electricidad).
5. **Cálculo completo** → `POST /api/calculos` con `x-sesion`, desglose, porcentajes, RN07, RN08, RN11 y RN15.
6. **Validaciones** → entrada inválida ⇒ **400** con lista de errores rotulados por RN.
7. **Historial y detalle** → `GET /api/calculos` (2 cálculos) y `GET /api/calculos/:id` (detalle con registros, RN05); un segundo usuario que consulta un cálculo ajeno ⇒ **403**.
8. **Factores** → listado, **401** sin sesión y **403** para un usuario sin rol admin, login del administrador (`admin@ecohuella.local` / `ADMIN_PASSWORD`), actualización por admin, **RN14** (el siguiente cálculo aplica el factor vigente), **RN02** (factor negativo ⇒ 400).
9. **Recomendaciones** → `GET /api/recomendaciones` con las 3 categorías.
10. **Cierre de sesión** → `POST /api/auth/salir` ⇒ **200** y el token deja de funcionar (**401**).
11. **Interfaz** → `GET /` ⇒ 200 y `GET /server.js` ⇒ **404**.

La tabla completa de casos —**101 en total** (28 unitarios + 51 de integración API + 7 manuales + 15 de aceptación), con precondiciones, datos, pasos y resultado esperado— está en [`docs/casos-de-prueba.md`](docs/casos-de-prueba.md).

---

## 13. Limitaciones conocidas del MVP

1. **Sesión basada en token en `localStorage`**: el token (7 días) se guarda en el navegador; no hay refresco automático ni doble factor (sí existe un límite de intentos fallidos por IP en las rutas de autenticación, con respuesta **429**). El servidor no distingue «correo inexistente» de «contraseña incorrecta» (401 único, para no filtrar cuentas).
2. **Autorización limitada a dos roles**: no hay permisos granulares (`usuario`/`admin`), ni bloqueo de cuenta, ni recuperación ni cambio de contraseña desde la interfaz.
3. **Sin HTTPS** (el despliegue es local/`localhost`): las cabeceras de seguridad y el límite de peticiones sí están (Helmet con CSP, `frameguard` y CORS con lista blanca de orígenes; rate limiting en `login` y `registro`), pero no hay token CSRF porque la sesión viaja en la cabecera `x-sesion` y no en cookies.
4. **Sin intelig artificial** ni aprendizaje automático: las recomendaciones provienen de un catálogo estático en la base de datos.
5. **Sin integración IoT/APIs externas**: los factores no se sincronizan con fuentes oficiales (p. ej. EPA, AENOR o la red eléctrica del país).
6. **Período único mensual**: no se modelan días, semanas ni años calendario; el año se estima como `mensual × 12`.
7. **Factores sin auditoría**: no se versiona el histórico de cambios (solo se conserva `factor_aplicado` por registro, lo que sí permite a los cálculos antiguos conservar su factor).
8. **Sin pruebas end-to-end de la interfaz**: lo automatizado cubre el motor y la API; la UI se valida manualmente.
9. **Historial sin paginación ni exportación** (no hay PDF/CSV).
10. **Sin despliegue en producción**: no hay Docker, CI/CD, respaldos ni monitoreo.
11. **Sin i18n**; la interfaz está en español y carga Bootstrap 5.3.3 y Chart.js 4.4.4 desde CDN (requiere conexión a internet para el diseño y los gráficos; `styles.css` sí es local). Sí incorpora **tema claro/oscuro** conmutable (botón 🌙/☀️ en la barra superior, gestionado por `js/tema.js` con `data-bs-theme` y `localStorage`).

---

## 14. Trabajo futuro

- Recuperación/cambio de contraseña, verificación de correo, bloqueo por intentos y expiración de sesión renovable (refresh token); los hashes ya usan `scrypt` (`src/auth.js`) y podrían migrarse a `bcrypt`/`argon2`.
- Auditoría y versionado de factores de emisión (tabla de historial de cambios con fecha y usuario).
- Importación de factores desde fuentes oficiales y ajuste por país/red eléctrica.
- Exportación de resultados a PDF/CSV y cuadro de mando con metas de reducción.
- Pruebas end-to-end con Playwright y pruebas de integración de la API con base de datos efímera.
- Integración con APIs de transporte público y con sensores/IoT (OBD, medidores inteligentes).
- Contenedores Docker, pipeline de CI/CD y despliegue en la nube con HTTPS.
- Internacionalización (es/en) y accesibilidad avanzada (WCAG 2.1 AA).

---

## 15. Documentación complementada

| Documento | Contenido |
|-----------|-----------|
| [`docs/matriz-trazabilidad.md`](docs/matriz-trazabilidad.md) | RF ↔ HU ↔ CU ↔ RN ↔ diagramas ↔ endpoint ↔ pruebas ↔ semana del cronograma |
| [`docs/casos-de-prueba.md`](docs/casos-de-prueba.md) | Casos de prueba funcionales con identificación de los automatizados |
| [`docs/manual-usuario.md`](docs/manual-usuario.md) | Manual de uso de la aplicación (inicio de sesión, cálculo, historial y administración) |
| [`docs/registro-cambios.md`](docs/registro-cambios.md) | Registro de errores depurados, decisiones de diseño y correcciones |
| [`docs/diagramas/`](docs/diagramas/) | 51 diagramas PlantUML: los 7 generales (casos de uso, actividad, clases, secuencia, componentes, despliegue, ER) + 44 por requisito funcional (RF01–RF11: casos de uso, clases, actividades y secuencia), con PNG y guía de renderizado |
