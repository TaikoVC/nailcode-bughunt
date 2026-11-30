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
