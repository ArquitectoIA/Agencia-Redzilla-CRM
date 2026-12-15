-- U2: limpia el texto interno («[Contexto del CRM]…») que quedó guardado como si lo hubiera dicho el cliente.
-- Solo cambia datos: citas, resúmenes y la nota de «Paso a asesor». No borra filas ni datos de la precalificación.

-- 1. Precalificación: la cita que trae texto interno queda vacía; la respuesta se conserva.
UPDATE "Person" p
SET "qualification" = (
  SELECT jsonb_agg(
    CASE
      WHEN e.item->>'quote' ~ '\[Contexto del CRM\]|\[Fin del contexto\]|Nombre conocido:|Precalificación ya obtenida:'
      THEN jsonb_set(e.item, '{quote}', '""'::jsonb)
      ELSE e.item
    END
    ORDER BY e.position
  )
  FROM jsonb_array_elements(p."qualification") WITH ORDINALITY AS e(item, position)
)
WHERE jsonb_typeof(p."qualification") = 'array'
  AND p."qualification"::text ~ '\[Contexto del CRM\]|\[Fin del contexto\]|Nombre conocido:|Precalificación ya obtenida:';

-- 2. Resúmenes y nota de paso a asesor: se quita el bloque entero o el pedazo «Último mensaje: «…»». Si la marca solo se
--    menciona a mitad de una frase, se quita la marca y lo demás queda.
CREATE FUNCTION pg_temp.sin_contexto(texto text) RETURNS text LANGUAGE sql AS $$
  SELECT btrim(
    regexp_replace(
     regexp_replace(
      regexp_replace(
        regexp_replace(texto, '\[Contexto del CRM\].*?\[Fin del contexto\]\s*', '', 'g'),
        ' ?Último mensaje: «\[Contexto del CRM\][^»]*»\.?', '', 'g'),
      '\[Contexto del CRM\]\s*Nombre conocido:[^»]*', '', 'g'),
     '\[(Contexto del CRM|Fin del contexto)\] ?', '', 'g'),
    E' \n')
$$;

UPDATE "Person" SET "summary" = pg_temp.sin_contexto("summary") WHERE "summary" LIKE '%[Contexto del CRM]%';
UPDATE "Conversation" SET "summary" = pg_temp.sin_contexto("summary") WHERE "summary" LIKE '%[Contexto del CRM]%';
UPDATE "Message" SET "body" = pg_temp.sin_contexto("body")
WHERE "type" = 'NOTE' AND "senderType" = 'AI' AND "body" LIKE '%[Contexto del CRM]%';

DROP FUNCTION pg_temp.sin_contexto(text);
