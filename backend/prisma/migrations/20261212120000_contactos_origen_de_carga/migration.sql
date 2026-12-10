-- De dónde vienen los contactos de una fuente automática (p. ej. «Anuncio de Meta»), para que cuenten en las cifras de origen.
ALTER TABLE "ContactImportSource" ADD COLUMN "origin" "PersonSource";
