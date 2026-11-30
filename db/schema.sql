-- BugHunt · NailCode Studio · Estructura de la base de datos (MySQL 8)
CREATE TABLE IF NOT EXISTS usuarios (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre         VARCHAR(80)  NOT NULL,
  email          VARCHAR(160) NOT NULL UNIQUE,
  negocio        VARCHAR(120) NULL,
  password_hash  CHAR(60)     NOT NULL,
  creado_en      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ultimo_acceso  DATETIME     NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS productos (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug             VARCHAR(60)  NOT NULL UNIQUE,
  nombre           VARCHAR(100) NOT NULL,
  descripcion      VARCHAR(400) NOT NULL,
  modelo           ENUM('venta_directa','producto_servicio','suscripcion') NOT NULL,
  precio_centavos  INT UNSIGNED NOT NULL,
  periodo          ENUM('unico','mensual') NOT NULL DEFAULT 'unico',
  activo           TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pedidos (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id         INT UNSIGNED NOT NULL,
  producto_id        INT UNSIGNED NOT NULL,
  stripe_session_id  VARCHAR(255) NULL UNIQUE,
  monto_centavos     INT UNSIGNED NOT NULL,
  estado             ENUM('pendiente','pagado','cancelado') NOT NULL DEFAULT 'pendiente',
  creado_en          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pedido_usuario  FOREIGN KEY (usuario_id)  REFERENCES usuarios(id)  ON DELETE CASCADE,
  CONSTRAINT fk_pedido_producto FOREIGN KEY (producto_id) REFERENCES productos(id),
  INDEX idx_pedidos_usuario (usuario_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO productos (slug, nombre, descripcion, modelo, precio_centavos, periodo) VALUES
 ('sitio-pyme', 'Sitio Pyme', 'Sitio de hasta 5 secciones con botón de WhatsApp, mapa de Google y formulario de contacto. Listo en 2 semanas.', 'venta_directa', 650000, 'unico'),
 ('sistema-medida', 'Sistema a la medida', 'Pedidos, inventario o citas en línea para tu negocio. Anticipo para iniciar el levantamiento de requisitos.', 'venta_directa', 2500000, 'unico'),
 ('mantenimiento-basico', 'Mantenimiento Básico', 'Hosting, respaldos semanales y hasta 3 reportes de fallas al mes en BugHunt.', 'producto_servicio', 79900, 'mensual'),
 ('mantenimiento-plus', 'Mantenimiento Plus', 'Reportes ilimitados en BugHunt, cambios menores incluidos y respuesta en menos de 24 horas.', 'producto_servicio', 149900, 'mensual'),
 ('bughunt-pro', 'BugHunt Pro', 'Portal de reportes para varios proyectos y usuarios de tu equipo.', 'suscripcion', 14900, 'mensual')
ON DUPLICATE KEY UPDATE nombre = VALUES(nombre);
-- Paso 6: reuniones propuestas por los clientes en la página Búsqueda
CREATE TABLE IF NOT EXISTS reuniones (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id       INT UNSIGNED NOT NULL,
  lugar_nombre     VARCHAR(160) NOT NULL,
  lugar_direccion  VARCHAR(255) NULL,
  lat              DECIMAL(9,6) NOT NULL,
  lon              DECIMAL(9,6) NOT NULL,
  fecha            DATETIME NOT NULL,
  estado           ENUM('propuesta','confirmada','cancelada') NOT NULL DEFAULT 'propuesta',
  creado_en        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reunion_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  INDEX idx_reuniones_usuario (usuario_id, fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
