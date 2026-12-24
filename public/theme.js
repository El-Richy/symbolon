// Aplica el tema elegido antes de pintar la página, para que no parpadee. Va en un archivo
// aparte porque la política de seguridad no deja ejecutar código escrito en el HTML.
try {
  const theme = localStorage.getItem('symbolon:theme');
  if (theme) document.querySelector('meta[name="color-scheme"]').content = theme;
} catch {
  /* sin permiso para leer: se queda el tema del sistema */
}
