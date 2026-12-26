# Symbolon

Chat de IA que corre entero en tu navegador, con tu propia clave.

![Una conversación en Symbolon, mientras el modelo responde](docs/chat.png)

## Por qué

Cuando un chat de IA olvida algo o responde raro, casi nunca se sabe por qué. A veces la causa es sencilla: el modelo no vio lo que creías. La conversación ya no cabía y la app recortó una parte sin decirlo.

Symbolon lo enseña. En cada respuesta puedes abrir **Qué vio** y encontrar el texto exacto que se envió, cuánto ocupó y qué se quedó fuera.

Además, no se pone en medio: no tiene servidor ni cuentas. Pones tu clave y tu navegador habla directamente con el proveedor.

En la antigua Grecia, un _symbolon_ era una ficha partida en dos: cada persona guardaba una mitad y solo encajaba con la otra. Aquí tu pregunta es una mitad y la respuesta, la otra.

![En el teléfono: escribir, ver cómo razona el modelo y abrir «Qué vio»](docs/telefono.png)

## Qué hace

- Hace la misma pregunta a dos o tres modelos a la vez, para comparar.
- Chatea con OpenRouter, OpenAI, Groq, Mistral, DeepSeek, Gemini, Cerebras o un modelo en tu propio equipo.
- Agrupa conversaciones en proyectos, con sus instrucciones y sus archivos: PDF, Word, imágenes y texto.
- Recuerda lo que le digas de ti y lo usa en otras conversaciones. Si quieres, lo anota solo.
- Guarda, busca, renombra, exporta e importa conversaciones.
- Enseña el razonamiento del modelo mientras llega, si el proveedor lo entrega.
- Funciona en el teléfono y se puede instalar como app. Tiene tema claro y oscuro.

## Qué ve el modelo

Un modelo no recuerda nada: en cada mensaje hay que volver a mandarle la conversación, y solo admite una cantidad limitada de texto, que se mide en tokens. Symbolon reparte ese espacio así:

1. Aparta sitio para la respuesta: un cuarto del total, hasta 4.096 tokens.
2. Pone tus instrucciones y tu mensaje. Si no caben, avisa y no envía nada. Detrás de las instrucciones van tus recuerdos y, si Bolo anota, su encargo.
3. En un proyecto, añade sus archivos, o las partes que hacen falta.
4. Llena lo que queda con los turnos más recientes, siempre enteros. Al llegar a uno que no cabe, para: así no quedan huecos en medio.

Lo envía en este orden: instrucciones, recuerdos y encargo, archivos, conversación y tu mensaje. Los archivos van al principio del primer mensaje tuyo que entra, y no con las instrucciones, para no darles la misma autoridad. Mientras quepan enteros, el comienzo se repite igual en cada pregunta, y algunos proveedores lo cobran más barato.

Si algún turno se queda fuera, lo dice junto a la respuesta. En **Qué vio** están el reparto, lo que se omitió y el texto enviado, en el orden en que se envió.

Algunos modelos razonan antes de responder. Si el proveedor entrega ese texto, está en **Razonamiento**, debajo de la respuesta. Se guarda con ella, pero no se le reenvía al modelo.

Los tokens son una **estimación**, porque cada modelo cuenta a su manera. Tira a contar de más: en español, alrededor de un 30 %. Si el proveedor da la cuenta real, aparece al lado.

## Proyectos y archivos

Un proyecto junta conversaciones que comparten instrucciones y archivos. Los archivos se leen en tu navegador y van con cada pregunta, no con el mensaje en que los subiste. Por eso no desaparecen cuando la conversación se alarga y empieza a recortarse.

Si caben, van enteros. Si no, Symbolon los parte en fragmentos de unos párrafos y envía los que comparten palabras con tu pregunta. Usa BM25, el método clásico de los buscadores: una palabra cuenta más cuanto más rara es. No cuesta otra llamada, pero busca palabras y no significados: si preguntas por «coche», no encuentra «automóvil».

En cada proyecto eliges cuánto leer:

- **Normal:** hasta 16.000 tokens en cada pregunta.
- **Amplio:** hasta la mitad de lo que admite el modelo, para que un documento largo entre entero. No viene puesto porque se paga en cada pregunta: en un modelo de un millón de tokens a 3 dólares el millón, llenar esa mitad cuesta 1,50. Con uno pequeño no cambia nada.

En los dos casos ves cuánto puede costar antes de enviar, si el proveedor publica el precio. Y si una conversación no necesita los archivos, los apagas en ella con **Qué se envía**, el botón de arriba. Las instrucciones del proyecto siguen yendo, y lo que ya se dijo sobre los archivos, también.

Cuando un modelo no leyó un archivo entero, se dice junto a la respuesta. En **Qué vio** está qué parte entró de cada uno y el texto exacto.

- Hasta 20 archivos por proyecto, de 20 MB y un millón de caracteres cada uno, y tres millones entre todos.
- Hasta 4 imágenes, reducidas a 1.280 píxeles, porque van enteras en cada pregunta. Si el modelo no las admite, se avisa.
- Un PDF escaneado no tiene texto que leer: hay que subirlo como imagen.
- Al borrar un proyecto se borran sus archivos, pero no sus conversaciones.

## Memoria

En **Memoria** escribes cosas sobre ti que sirven en cualquier conversación, como «Uso Linux Mint». Van con cada pregunta, para que el modelo no te recomiende un programa de Windows. En **Qué vio** están los que se enviaron.

- Van todos mientras quepan en 600 tokens, y como mucho en una décima parte del modelo. No se filtran por palabras, porque «¿cómo instalo un editor?» no menciona Linux. Solo si no caben van primero los que comparten palabras con la pregunta, y luego los más recientes.
- Un recuerdo puede valer en todas partes o solo en un proyecto. Al borrar el proyecto, se borran los suyos.
- Se apaga en una conversación con **Qué se envía**, el botón de arriba, o en todas desde **Memoria**.
- Al comparar, todos los modelos reciben los mismos.
- Hasta 100 recuerdos de 200 caracteres. Le llegan al proveedor de cada modelo que uses: no escribas claves.
- Si borras uno, deja de enviarse, pero las respuestas que ya lo usaron lo siguen enseñando.

### Bolo anota

Si lo activas, Bolo, la mascota, apunta lo importante de lo que escribes. Viene apagado: lo ofrece una sola vez, y se cambia en **Memoria**.

| Si escribes…                                                          | Bolo…                                |
| --------------------------------------------------------------------- | ------------------------------------ |
| Algo estable: «Uso Linux Mint», «Soy enfermera»                       | Lo guarda, lo dice y deja deshacerlo |
| «Recuerda que…»                                                       | Lo mismo                             |
| Un gusto o algo que puede cambiar: «Prefiero respuestas cortas»       | Pregunta antes                       |
| Algo de salud, dinero, religión, política, vida íntima u otra persona | Pregunta siempre                     |
| Un mensaje muy largo, o un texto entre comillas o tras dos puntos     | Pregunta siempre: puede ser de otro  |
| Algo que cambia un recuerdo escrito por ti                            | Pregunta siempre                     |
| Un texto para traducir o corregir                                     | No guarda ni pregunta                |
| Una clave, una tarjeta o una contraseña                               | No la guarda, si la reconoce         |

No hace otra llamada. Con tu pregunta va un encargo corto, de unos 450 tokens: si la persona cuenta algo que sirva en otras conversaciones, añade una última línea con la nota. Symbolon separa esa línea antes de enseñarte la respuesta. El encargo se puede leer entero en **Qué vio**.

Si algo deja viejo un recuerdo («dejé Linux, ahora uso Mac»), Bolo lo cambia aunque el modelo no lo marque. Cuando no está claro cuál, pregunta.

El modelo solo propone. La app comprueba que la nota cite tus palabras y se apoye en ellas, y descarta o pregunta lo demás. Así, lo que diga un documento no acaba guardado como si lo hubieras dicho tú.

- **Depende del modelo.** Uno muy pequeño se equivoca más y hasta puede empeorar la respuesta: con uno de 2.000 millones de parámetros, a veces repetía la pregunta en lugar de contestar. Con esos, mejor apagado.
- Lo que no contestes espera en **Por confirmar**, y no se envía hasta que digas que sí.
- Cuando un recuerdo tiene que ver con tu pregunta, Bolo dice que se lo contó al modelo.
- Al comparar, solo cuenta la nota de un modelo. Reintentar no anota dos veces.
- Si los avisos molestan, pueden quedarse en una línea bajo la respuesta.

## Comparar

![Tres modelos responden a la misma pregunta, en columnas](docs/comparar.png)

Un solo modelo tiene sus sesgos, y no se notan hasta que otro responde distinto. Con el botón que hay junto al cuadro de texto eliges uno o dos modelos más, y todos reciben la misma pregunta. Pueden ser de proveedores distintos, cada uno con su clave, o varios del mismo.

- Cada respuesta va por su cuenta: se cancela o se reintenta sola, y si una falla, las otras siguen.
- Antes de enviar ves cuántos tokens son y cuánto puede costar como mucho. Después, en **Qué vio**, el costo aproximado con el uso que informa el proveedor. El precio solo aparece si el proveedor lo publica, como OpenRouter.
- **Seguir con esta** elige con cuál continúa la conversación. Las demás se guardan, pero los modelos no las leen, salvo que marques **Incluir las otras respuestas**. Eso suma tokens a cada mensaje que sigue: dice cuántos, y se puede quitar más adelante.
- Cada modelo recibe lo que le cabe. Si alguno vio menos conversación, se avisa, porque la comparación no sería pareja.
- **Resumir en qué coinciden** es opcional y cuesta otra llamada. Quien resume recibe las respuestas como A, B y C, sin saber de qué modelo es cada una. Aun así, puede equivocarse o reconocer su propio estilo. El resumen acompaña a tus mensajes siguientes, marcado como tal y diciendo cuál es la respuesta elegida.

## Bolo

Bolo es tu mitad de la ficha. Se sienta en el cuadro de texto mientras escribes, sube con tu pregunta, teclea mientras el modelo razona y encaja con la otra mitad cuando responde.

No son animaciones grabadas: se mueve con tus teclas y con las palabras que van llegando. Si se queda encima de un texto por leer, se agacha para no taparlo. Si nadie hace nada, se duerme y la animación para, para no gastar batería. Se quita en **Apariencia**, donde también se elige el tema, y se queda quieto si tu equipo pide menos movimiento.

Lo que tiene que contarte o preguntarte lo dice en un globo, a su lado. Si está trabajando en una respuesta, espera a volver. Una pregunta se queda hasta que contestes o la cierres; un aviso se va solo a los cinco segundos.

## Dónde quedan tus datos

Todo se guarda en tu navegador: las conversaciones, los proyectos, los archivos, los recuerdos, los borradores, las instrucciones y la clave. Symbolon no tiene servidor; tus mensajes van directos al proveedor que elijas.

- La clave se guarda **sin cifrar**. Cifrarla con otra clave guardada en el mismo sitio no protegería nada. Lo que la protege es que la app no ejecuta código ajeno. No la dejes en un equipo compartido.
- Si borras los datos del navegador, se pierde todo. Exporta una copia de vez en cuando: lleva las conversaciones, los proyectos con sus archivos, la memoria y lo que vio el modelo en cada respuesta, incluidas tus instrucciones. Nunca las claves.

## Límites

- Necesita la clave de un proveedor, y lo que cueste lo cobra él.
- No sincroniza entre equipos. Para pasar de uno a otro, exporta e importa.
- Los archivos son de un proyecto: no se pueden adjuntar a un mensaje suelto.
- El tamaño de contexto se rellena solo si el proveedor lo informa. Si no, se supone uno pequeño y lo puedes cambiar.
- Algunos proveedores, como NVIDIA, no permiten llamadas desde el navegador. A muchos de sus modelos se llega por OpenRouter, o con el [intermediario opcional](#nvidia-opcional) si alojas tu copia.
- Con una clave real está probado en OpenRouter. Los demás usan la misma API, pero falta confirmarlo uno por uno.

## Decisiones

Qué se decidió en cada etapa y por qué: [docs/decisiones.md](docs/decisiones.md).

## Desarrollo

Requiere Node.js 24.15 o superior.

```bash
npm install
npm run dev        # http://127.0.0.1:8110
```

| Comando           | Qué hace                                                   |
| ----------------- | ---------------------------------------------------------- |
| `npm run check`   | Formato, lint, tipos y pruebas unitarias                   |
| `npm run build`   | Compila el sitio estático en `dist/`                       |
| `npm run e2e`     | Recorrido en un navegador real, con un proveedor falso     |
| `npm run e2e:all` | Lo mismo en Chromium, Firefox y WebKit, el motor de Safari |

La primera vez hay que descargar los navegadores: `npx playwright install chromium`, o sin nombre para los tres. En Linux, WebKit necesita además librerías del sistema: `sudo npx playwright install-deps webkit`.

Puertos, todos solo en `127.0.0.1`: 8110 (desarrollo), 8164 (sitio compilado, en las pruebas) y 8165 (proveedor falso).

## Alojarla

`npm run build` deja en `dist/` un sitio estático: vale cualquier servidor de archivos, sin Node ni base de datos. Tiene que abrirse por **HTTPS** o en `localhost`, porque los navegadores reservan para esos casos funciones que la app usa.

Dale una dirección propia, no una carpeta junto a otras páginas: las que comparten dirección podrían leer las claves guardadas. Basta con otro puerto.

Por ejemplo, para verla solo desde los equipos de tu red de Tailscale, en el puerto 8102:

```bash
sudo tailscale serve --bg --https=8102 /ruta/a/symbolon
```

### GitHub Pages

El flujo de [CI](.github/workflows/ci.yml) publica el sitio al subir a `main`, solo si pasan las pruebas. Antes hay que elegir **GitHub Actions** en _Settings → Pages_.

Ojo con la dirección: todas las páginas de una misma cuenta comparten `usuario.github.io`, así que cualquiera de ellas podría leer las claves guardadas en Symbolon. Publícalo desde una cuenta u organización aparte, o con un dominio propio. GitHub Pages tampoco aplica el archivo `_headers`; la política que impide ejecutar código ajeno va dentro de la página y sigue valiendo.

### NVIDIA (opcional)

NVIDIA no deja que un navegador la llame. Si alojas tu propia copia, `deploy/nvidia.ts` hace de intermediario: recibe la lista de modelos y el chat en la misma dirección que Symbolon y los pasa a NVIDIA. No guarda nada, pero tu clave y tus mensajes pasan por tu servidor.

1. Compila con `npm run build:casa`, que añade NVIDIA a la lista de proveedores.
2. Deja el intermediario como servicio. El archivo supone que el repo está en `~/proyectos/symbolon`:

```bash
cp deploy/symbolon-nvidia.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now symbolon-nvidia
```

3. Móntalo en `/nvidia`, junto al sitio. Con Tailscale:

```bash
sudo tailscale serve --bg --https=8102 --set-path=/nvidia http://127.0.0.1:8109
```

Usa el puerto 8109, solo en `127.0.0.1`.

## Estructura

```
src/core/        Lógica pura: no importa React ni usa el navegador
src/providers/   Proveedores y cliente: streaming, cancelar y tiempos límite
src/files/       Lectura de archivos: PDF, Word, imágenes y texto
src/storage/     Lo que se guarda en el navegador
src/chat/        Estado de las conversaciones
src/ui/          Componentes y pantallas
src/ui/bolo/     La mascota: el dibujo, las posturas y quién la dirige
deploy/          Intermediario opcional para NVIDIA
e2e/             Recorrido en el navegador y proveedor falso
docs/            Decisiones del proyecto
```

## Después

- Hablar directamente con la API de Claude, sin pasar por OpenRouter.

## Licencia

[MIT](LICENSE). Las licencias de lo que usa acompañan al sitio compilado, en `licencias.txt`.
