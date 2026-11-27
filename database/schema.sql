-- =====================================================================
-- EcoHuella - Calculadora de Huella de Carbono Personal
-- Script de creación de la base de datos (Modelo lógico y físico de BD)
-- Motor: MySQL 8.x   |   Codificación: utf8mb4
--
-- Uso:  mysql -u root -p < database/schema.sql
-- (La aplicación también crea/actualiza este esquema automáticamente
--  al iniciarse: src/db.js -> ensureSchema(), por lo que este archivo
--  es la referencia documental del proyecto.)
-- =====================================================================

CREATE DATABASE IF NOT EXISTS ecohuella_db
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE ecohuella_db;

-- ---------------------------------------------------------------------
-- 1. usuarios - actores: Usuario final y Administrador (rol)
--    password_hash: hash scrypt de la contraseña (src/auth.js)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
  id          INT NOT NULL AUTO_INCREMENT,
  nombre      VARCHAR(100) NOT NULL,
  correo      VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255) NOT NULL DEFAULT '',
  rol         VARCHAR(20)  NOT NULL DEFAULT 'usuario',
  creado_en   TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuarios_correo (correo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 1b. sesiones - sesiones de inicio (token de 256 bits, expiran en 7 días)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sesiones (
  id          INT NOT NULL AUTO_INCREMENT,
  usuario_id  INT NOT NULL,
  token        VARCHAR(64) NOT NULL,
  creado_en   TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  expira_en   DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sesiones_token (token),
  KEY idx_sesiones_usuario (usuario_id),
  CONSTRAINT fk_sesiones_usuario FOREIGN KEY (usuario_id)
    REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 2. factores_emision - parámetros configurables (RF11 / RN05 / RN10)
--    clave: identificador estable usado por el motor de cálculo
--    factor: valor editable por el administrador
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS factores_emision (
  id            INT NOT NULL AUTO_INCREMENT,
  clave          VARCHAR(60)  NOT NULL,
  categoria      VARCHAR(50)  NOT NULL,
  subcategoria   VARCHAR(50)  NOT NULL,
  factor         DECIMAL(12,4) NOT NULL,
  unidad         VARCHAR(30)  NOT NULL,
  descripcion    VARCHAR(255) NULL,
  activo         TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_factores_clave (clave),
  KEY idx_factores_categoria (categoria)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 3. calculos_huella - cabecera de cada cálculo (HU04 / RN12)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS calculos_huella (
  id                     INT NOT NULL AUTO_INCREMENT,
  usuario_id             INT NOT NULL,
  emisiones_transporte   DECIMAL(12,4) NOT NULL,
  emisiones_energia      DECIMAL(12,4) NOT NULL,
  emisiones_alimentacion DECIMAL(12,4) NOT NULL,
  emisiones_totales      DECIMAL(12,4) NOT NULL,
  fecha_calculo          TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_calculo_usuario (usuario_id),
  CONSTRAINT fk_calculo_usuario FOREIGN KEY (usuario_id)
    REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 4. registro_transporte - detalle por medio de transporte (RF01)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS registro_transporte (
  id                   INT NOT NULL AUTO_INCREMENT,
  calculo_id            INT NOT NULL,
  medio_transporte      VARCHAR(30)   NOT NULL,
  distancia_km          DECIMAL(10,2) NOT NULL,
  frecuencia_semanal    INT           NOT NULL,
  tipo_combustible      VARCHAR(20)   NULL,
  consumo_litros_100km  DECIMAL(8,2)  NULL,
  consumo_kwh_100km     DECIMAL(8,2)  NULL,
  km_mes                DECIMAL(12,2) NOT NULL,
  factor_aplicado       DECIMAL(12,4) NOT NULL,
  fuente_factor         VARCHAR(30)   NOT NULL,
  emisiones_co2e        DECIMAL(12,4) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_transporte_calculo (calculo_id),
  CONSTRAINT fk_transporte_calculo FOREIGN KEY (calculo_id)
    REFERENCES calculos_huella (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 5. registro_energia - detalle del consumo eléctrico (RF02)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS registro_energia (
  id                   INT NOT NULL AUTO_INCREMENT,
  calculo_id            INT NOT NULL,
  consumo_kwh           DECIMAL(10,2) NOT NULL,
  factor_electricidad   DECIMAL(12,4) NOT NULL,
  emisiones_co2e        DECIMAL(12,4) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_energia_calculo (calculo_id),
  CONSTRAINT fk_energia_calculo FOREIGN KEY (calculo_id)
    REFERENCES calculos_huella (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 6. registro_alimentacion - detalle de la dieta (RF03)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS registro_alimentacion (
  id                   INT NOT NULL AUTO_INCREMENT,
  calculo_id            INT NOT NULL,
  categoria_dieta       VARCHAR(30)   NOT NULL,
  frecuencia_semanal    INT           NOT NULL,
  factor_aplicado       DECIMAL(12,4) NOT NULL,
  multiplicador         DECIMAL(5,3)  NOT NULL,
  emisiones_co2e        DECIMAL(12,4) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_alimentacion_calculo (calculo_id),
  CONSTRAINT fk_alimentacion_calculo FOREIGN KEY (calculo_id)
    REFERENCES calculos_huella (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 7. recomendaciones - catálogo por categoría (RF09 / RN11)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS recomendaciones (
  id           INT NOT NULL AUTO_INCREMENT,
  clave         VARCHAR(60) NULL,
  categoria     VARCHAR(50) NOT NULL,
  descripcion   TEXT NOT NULL,
  PRIMARY KEY (id),
  KEY idx_recomendaciones_categoria (categoria)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- DATOS SEMILLA (factores de emisión y recomendaciones)
-- =====================================================================
INSERT INTO factores_emision (clave, categoria, subcategoria, factor, unidad, descripcion, activo) VALUES
  ('transporte.automovil',         'Transporte',  'Automóvil',            0.1920, 'kgCO2e/km',   'Automóvil a gasolina sin consumo declarado (promedio)', 1),
  ('transporte.motocicleta',       'Transporte',  'Motocicleta',          0.1030, 'kgCO2e/km',   'Motocicleta a gasolina (promedio)', 1),
  ('transporte.bus',               'Transporte',  'Bus Público',          0.0890, 'kgCO2e/km',   'Bus público de pasajeros', 1),
  ('transporte.taxi',              'Transporte',  'Taxi',                 0.1700, 'kgCO2e/km',   'Taxi (vehículo ligero)', 1),
  ('transporte.bicicleta',         'Transporte',  'Bicicleta/Caminata',   0.0000, 'kgCO2e/km',   'Movimiento activo: cero emisiones', 1),
  ('transporte.caminata',          'Transporte',  'Caminata',             0.0000, 'kgCO2e/km',   'Movimiento activo: cero emisiones', 1),
  ('transporte.transporte_electrico','Transporte','Transporte Eléctrico', 0.0550, 'kgCO2e/km',   'Metro/tranvía/bus eléctrico', 1),
  ('energia.electricidad',         'Energia',     'Red Eléctrica Promedio', 0.1260, 'kgCO2e/kWh', 'Factor de emisión de la electricidad consumida', 1),
  ('combustible.gasolina',         'Combustible', 'Gasolina',             2.3100, 'kgCO2e/L',    'Combustión de gasolina por litro', 1),
  ('combustible.diesel',           'Combustible', 'Diésel',               2.6800, 'kgCO2e/L',    'Combustión de diésel por litro', 1),
  ('combustible.glp',              'Combustible', 'GLP',                  1.5100, 'kgCO2e/L',    'Gas licuado de petróleo por litro', 1),
  ('alimentacion.alta_carne',      'Alimentacion','Alta presencia de carne', 210.0000, 'kgCO2e/mes', 'Dieta con presencia alta de carne (referencia 3 porciones/semana)', 1),
  ('alimentacion.mixta',           'Alimentacion','Alimentación mixta',  150.0000, 'kgCO2e/mes', 'Dieta mixta (referencia 3 porciones/semana)', 1),
  ('alimentacion.baja_carne',      'Alimentacion','Bajo consumo de carne',110.0000, 'kgCO2e/mes', 'Dieta baja en carne (referencia 3 porciones/semana)', 1),
  ('alimentacion.vegetariana',     'Alimentacion','Vegetariana',           80.0000, 'kgCO2e/mes', 'Dieta vegetariana', 1),
  ('alimentacion.vegana',          'Alimentacion','Vegana',                60.0000, 'kgCO2e/mes', 'Dieta vegana', 1)
ON DUPLICATE KEY UPDATE factor = factor;

INSERT INTO recomendaciones (clave, categoria, descripcion) VALUES
  ('reco.transporte.1', 'Transporte',   'Intenta compartir tu vehículo o utilizar el transporte público al menos 2 días a la semana.'),
  ('reco.transporte.2', 'Transporte',   'Para distancias cortas (menos de 2 km), prioriza caminar o usar bicicleta.'),
  ('reco.energia.1',    'Energia',      'Desconecta los electrodomésticos y cargadores que no estés utilizando para evitar el consumo fantasma.'),
  ('reco.energia.2',    'Energia',      'Sustituye los bombillos incandescentes por iluminación LED de bajo consumo.'),
  ('reco.alimentacion.1','Alimentacion','Considera implementar el "Lunes Sin Carne" para reducir tu impacto ambiental semanal.'),
  ('reco.alimentacion.2','Alimentacion','Aumenta el consumo de productos locales y de temporada para reducir emisiones por transporte de alimentos.')
ON DUPLICATE KEY UPDATE descripcion = descripcion;

-- Usuario administrador inicial. Su contraseña (por defecto "admin123")
-- se siembra automáticamente desde src/db.js al arrancar la aplicación,
-- y puede cambiarse con la variable de entorno ADMIN_PASSWORD.
INSERT INTO usuarios (nombre, correo, rol) VALUES
  ('Administrador', 'admin@ecohuella.local', 'admin')
ON DUPLICATE KEY UPDATE correo = correo;
