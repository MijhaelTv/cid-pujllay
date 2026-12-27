BEGIN;
-- Una sola referencia de identidad por apoderado. Las nuevas muestras no crean
-- nuevas filas de identidad ni almacenan DNI.
CREATE TABLE IF NOT EXISTS firmas_referencia_muestras (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  referencia_id INTEGER NOT NULL REFERENCES firmas_referencia(id) ON DELETE CASCADE,
  numero SMALLINT NOT NULL CHECK (numero BETWEEN 1 AND 3),
  origen TEXT NOT NULL DEFAULT 'canvas' CHECK (origen = 'canvas'),
  firma TEXT NOT NULL CHECK (length(firma) BETWEEN 1 AND 250000),
  huella TEXT NOT NULL CHECK (huella ~ '^[a-f0-9]{64}$'),
  registrada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (referencia_id,numero),
  UNIQUE (referencia_id,huella)
);
-- Evidencia exacta de la muestra elegida; los permisos históricos quedan intactos.
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_muestra_id INTEGER REFERENCES firmas_referencia_muestras(id) ON DELETE SET NULL;
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_muestra_origen TEXT CHECK (firma_muestra_origen IN ('original','canvas'));
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_muestras_evaluadas SMALLINT CHECK (firma_muestras_evaluadas BETWEEN 1 AND 4);
COMMIT;
