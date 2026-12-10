/**
 * País de un contacto a partir de su teléfono (el indicativo del país: +57 Colombia, +52 México…).
 * Es lo que hay a mano: el CRM no guarda el país de origen por separado.
 */
const INDICATIVOS: [string, string][] = [
  ["57", "CO"], ["52", "MX"], ["54", "AR"], ["56", "CL"], ["51", "PE"], ["593", "EC"], ["58", "VE"], ["591", "BO"], ["595", "PY"], ["598", "UY"],
  ["55", "BR"], ["507", "PA"], ["506", "CR"], ["502", "GT"], ["504", "HN"], ["503", "SV"], ["505", "NI"], ["53", "CU"], ["34", "ES"], ["33", "FR"],
  ["39", "IT"], ["49", "DE"], ["351", "PT"], ["44", "GB"],
];

export const NOMBRE_DE_PAIS: Record<string, string> = {
  CO: "Colombia", MX: "México", AR: "Argentina", CL: "Chile", PE: "Perú", EC: "Ecuador", VE: "Venezuela", BO: "Bolivia", PY: "Paraguay", UY: "Uruguay",
  BR: "Brasil", PA: "Panamá", CR: "Costa Rica", GT: "Guatemala", HN: "Honduras", SV: "El Salvador", NI: "Nicaragua", DO: "República Dominicana",
  CU: "Cuba", PR: "Puerto Rico", ES: "España", FR: "Francia", IT: "Italia", DE: "Alemania", PT: "Portugal", GB: "Reino Unido", US: "Estados Unidos",
};

/** El código del país (CO, MX…) del teléfono, o `null` si no se reconoce. */
export function paisDeTelefono(telefono?: string | null): string | null {
  const d = (telefono ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (!d) return null;
  if (d.startsWith("1")) {
    const area = d.slice(1, 4);
    if (["809", "829", "849"].includes(area)) return "DO";
    if (["787", "939"].includes(area)) return "PR";
    return "US"; // +1 también es Canadá y el Caribe: sin más datos se toma Estados Unidos
  }
  // El indicativo más largo que coincida (593 antes que 59…).
  const hallado = INDICATIVOS.filter(([p]) => d.startsWith(p)).sort((a, b) => b[0].length - a[0].length)[0];
  return hallado ? hallado[1] : null;
}
