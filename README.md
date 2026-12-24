# Symbolon

Chat de IA que corre entero en tu navegador, con tu propia clave.

> En construcción. Ya se puede chatear con un modelo, guardar conversaciones y ver qué se le envió en cada respuesta.

La idea: que puedas ver **qué vio el modelo** en cada respuesta y **comparar** lo que contestan varios modelos a la misma pregunta.

En la antigua Grecia, un _symbolon_ era una ficha partida en dos: cada persona guardaba una mitad y solo encajaba con la otra. Aquí la app es una mitad y tu clave, la otra.

## Qué ve el modelo

Un modelo no recuerda nada: en cada mensaje hay que volver a mandarle la conversación, y solo admite una cantidad limitada de texto, que se mide en tokens. Symbolon reparte ese espacio así:

1. Aparta sitio para la respuesta: un cuarto del total, hasta 4.096 tokens.
2. Pone tus instrucciones generales y tu mensaje. Si no caben, avisa y no envía nada.
3. Llena lo que queda con los turnos más recientes, siempre enteros. Al llegar a uno que no cabe, para: así no quedan huecos en medio.

Si algún turno se queda fuera, lo dice junto a la respuesta. En **Qué vio** están el reparto, lo que se omitió y el texto enviado.

Algunos modelos razonan antes de responder. Si el proveedor entrega ese texto, está en **Razonamiento**, debajo de la respuesta. Se guarda con ella, pero no se le reenvía al modelo.

Los tokens son una **estimación**, porque cada modelo cuenta a su manera. Tira a contar de más: en español, alrededor de un 30 %. Si el proveedor da la cuenta real, aparece al lado.

## Bolo

Bolo es tu mitad de la ficha. Se sienta en el cuadro de texto mientras escribes, sube con tu pregunta, teclea mientras el modelo razona y encaja con la otra mitad cuando responde.

No son animaciones grabadas: se mueve con tus teclas y con las palabras que van llegando. Si nadie hace nada, se duerme y deja de gastar batería. Se quita en **Apariencia**, donde también se elige el tema, y se queda quieto si tu equipo pide menos movimiento.

## Dónde quedan tus datos

Todo se guarda en tu navegador: las conversaciones, los borradores, las instrucciones y la clave. Symbolon no tiene servidor; tus mensajes van directos al proveedor que elijas.

- La clave se guarda **sin cifrar**. Cifrarla con otra clave guardada en el mismo sitio no protegería nada. Lo que la protege es que la app no ejecuta código ajeno. No la dejes en un equipo compartido.
- Si borras los datos del navegador, se pierde todo. Exporta una copia de vez en cuando: lleva las conversaciones y lo que vio el modelo en cada respuesta, incluidas tus instrucciones. Nunca las claves.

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

## Alojarla

`npm run build` deja en `dist/` un sitio estático: vale cualquier servidor de archivos, sin Node ni base de datos. Tiene que abrirse por **HTTPS** o en `localhost`, porque los navegadores reservan para esos casos funciones que la app usa.

Dale una dirección propia, no una carpeta junto a otras páginas: las que comparten dirección podrían leer las claves guardadas. Basta con otro puerto.

Por ejemplo, para verla solo desde los equipos de tu red de Tailscale, en el puerto 8102:

```bash
sudo tailscale serve --bg --https=8102 /ruta/a/symbolon
```

## Estructura

```
src/core/        Lógica pura: no importa React ni usa el navegador
src/providers/   Proveedores y cliente: streaming, cancelar y tiempos límite
src/storage/     Lo que se guarda en el navegador
src/chat/        Estado de las conversaciones
src/ui/          Componentes y pantallas
src/ui/bolo/     La mascota: el dibujo, las posturas y quién la dirige
e2e/             Recorrido en el navegador y proveedor falso
docs/            Decisiones del proyecto
```

## Licencia

[MIT](LICENSE)
