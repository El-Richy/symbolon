# Symbolon

Chat de IA que corre entero en tu navegador, con tu propia clave.

> En construcción. Ya se puede chatear con un modelo y guardar, exportar e importar conversaciones.

La idea: que puedas ver **qué vio el modelo** en cada respuesta y **comparar** lo que contestan varios modelos a la misma pregunta.

En la antigua Grecia, un _symbolon_ era una ficha partida en dos: cada persona guardaba una mitad y solo encajaba con la otra. Aquí la app es una mitad y tu clave, la otra.

## Dónde quedan tus datos

Todo se guarda en tu navegador: las conversaciones, los borradores y la clave. Symbolon no tiene servidor; tus mensajes van directos al proveedor que elijas.

- La clave se guarda **sin cifrar**. Cifrarla con otra clave guardada en el mismo sitio no protegería nada. Lo que la protege es que la app no ejecuta código ajeno. No la dejes en un equipo compartido.
- Si borras los datos del navegador, se pierde todo. Exporta una copia de vez en cuando: lleva las conversaciones, nunca las claves.

## Desarrollo

Requiere Node.js 24.15 o superior.

```bash
npm install
npm run dev        # http://127.0.0.1:8110
```

| Comando         | Qué hace                                               |
| --------------- | ------------------------------------------------------ |
| `npm run check` | Formato, lint, tipos y pruebas unitarias               |
| `npm run build` | Compila el sitio estático en `dist/`                   |
| `npm run e2e`   | Recorrido en un navegador real, con un proveedor falso |

La primera vez, `npm run e2e` necesita el navegador: `npx playwright install chromium`.

Puertos, todos solo en `127.0.0.1`: 8110 (desarrollo), 8164 (sitio compilado, en las pruebas) y 8165 (proveedor falso).

## Estructura

```
src/core/        Lógica pura: no importa React ni usa el navegador
src/providers/   Proveedores y cliente: streaming, cancelar y tiempos límite
src/storage/     Lo que se guarda en el navegador
src/chat/        Estado de las conversaciones
src/ui/          Componentes y pantallas
e2e/             Recorrido en el navegador y proveedor falso
docs/            Decisiones del proyecto
```

## Licencia

[MIT](LICENSE)
