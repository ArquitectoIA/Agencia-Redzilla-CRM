/** Lee una imagen del equipo y la devuelve como JPEG reducido (data URL), liviano para guardarlo en el navegador. */
export async function reducirImagen(archivo: File, ladoMaximo = 1600, calidad = 0.75): Promise<string> {
  if (!archivo.type.startsWith("image/")) throw new Error("Elige un archivo de imagen");
  const bitmap = await createImageBitmap(archivo).catch(() => {
    throw new Error("No se pudo leer esa imagen");
  });
  const escala = Math.min(1, ladoMaximo / Math.max(bitmap.width, bitmap.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(bitmap.width * escala);
  lienzo.height = Math.round(bitmap.height * escala);
  const ctx = lienzo.getContext("2d");
  if (!ctx) throw new Error("No se pudo procesar la imagen");
  ctx.drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
  bitmap.close();
  return lienzo.toDataURL("image/jpeg", calidad);
}
