# Decisiones

Qué se decidió en cada etapa y por qué.

Para cada decisión: qué opciones había, cuál elegí, por qué, y qué cambiaría hoy.

## Etapa 0. Base

- **Reconstruir por piezas en lugar de copiar el chatbot anterior.** _Por qué:_ Porque el chatbot anterior no se hizo con la calidad que me hubiera gustado. Además, no se llevó un proceso adecuado para la creación y hubo muchas features que se fueron añadiendo de a poco, lo cual pudo haber hecho que el código no fuera el más limpio ni optimizado posible.
- **Todo en el navegador, sin servidor.** _Por qué:_ Antes se pensaba conectar Mneme a este proyecto, pero la arquitectura de Mneme cambió, la de Ágora también y, por consiguiente, la de Symbolon, que es el sucesor. Prefiero solo en el navegador para que, cuando la publique, cualquier persona la pueda probar y usar sin conectar nada más.
- **`src/core` no puede importar React ni usar el navegador.** _Por qué:_ Al principio no sabía para qué servía esta regla. Ahí van las decisiones de la app que no dependen de la pantalla: qué se le manda al modelo, qué cabe y qué se recorta. Al tenerlas aparte se prueban sin abrir la app, se puede rediseñar la interfaz sin tocarlas y, si algo falla, es más fácil saber si el problema está en la regla o en la pantalla. Es justo lo que le faltó al chatbot anterior, donde todo fue creciendo junto.

## Etapa 1. Chat mínimo

- **Una pregunta puede tener varias respuestas, aunque hoy solo tenga una.** _Por qué:_ pendiente.
- **Cancelar no es lo mismo que fallar.** _Por qué:_ pendiente.

## Etapa 2. Conversaciones

- **La clave se guarda sin cifrar, y se dice.** _Por qué:_ pendiente.
- **Las copias llevan conversaciones, pero no claves ni proveedores.** _Por qué:_ pendiente.
- **Al importar, gana la conversación más reciente.** _Por qué:_ pendiente.

## Etapa 3. Contexto

- **Los turnos entran enteros y, al primero que no cabe, se para.** _Por qué:_ pendiente.
- **Los tokens se estiman, tirando a contar de más.** _Por qué:_ pendiente.
- **El panel enseña el informe guardado con la respuesta, no un cálculo nuevo.** _Por qué:_ pendiente.
- **Si el mensaje no cabe, no se envía ni se recorta.** _Por qué:_ pendiente.
- **El razonamiento se enseña y se guarda, pero no se reenvía al modelo.** _Por qué:_ pendiente.

## Etapa 4. Acabado y publicación

- **La mascota se mueve con lo que pasa en el chat.** _Por qué:_ Quería algo más interactivo y más inteligente, no una animación y ya.
- **El naranja es lo tuyo y el petróleo, lo del modelo.** _Por qué:_ pendiente.
- **La mascota se puede quitar.** _Por qué:_ pendiente.

## Etapa 5. Comparar

- **Tres modelos como máximo.** _Por qué:_ pendiente.
- **La conversación sigue solo con la respuesta elegida.** _Por qué:_ pendiente.
- **Si un modelo vio menos que otro, se avisa.** _Por qué:_ pendiente.
- **El costo se enseña antes de enviar, y solo si el precio se conoce.** _Por qué:_ pendiente.
- **El resumen es opcional y no dice de qué modelo es cada respuesta.** _Por qué:_ pendiente.
- **Si hay resumen, acompaña siempre a los mensajes siguientes.** _Por qué:_ pendiente.
- **Las otras respuestas solo se envían si se pide.** _Por qué:_ pendiente.

## Etapa 6. Proyectos y archivos

- **Los archivos son del proyecto y van con cada pregunta.** _Por qué:_ pendiente.
- **Los archivos van delante de la conversación, no pegados a la última pregunta.** _Por qué:_ pendiente.
- **De un documento largo entran solo los fragmentos que comparten palabras con la pregunta.** _Por qué:_ pendiente.
- **Los archivos tienen un tope de tokens aunque quepan más.** _Por qué:_ pendiente.
- **Leer más se elige en cada proyecto; no sube solo con el modelo.** _Por qué:_ pendiente.
- **Los archivos se pueden apagar en una sola conversación.** _Por qué:_ pendiente.
- **Si un archivo no se leyó entero, se dice junto a la respuesta.** _Por qué:_ pendiente.
- **Borrar un proyecto no borra sus conversaciones.** _Por qué:_ pendiente.

## Etapa 7. Memoria

- **Los recuerdos van todos mientras quepan, sin buscar por palabras.** _Por qué:_ pendiente.
- **La memoria se puede apagar en una sola conversación.** _Por qué:_ pendiente.
- **Lo que se recuerda de un proyecto no sale de él.** _Por qué:_ pendiente.
- **Al comparar, todos los modelos reciben los mismos recuerdos.** _Por qué:_ pendiente.
- **Bolo guarda solo lo estable y pregunta por lo demás.** _Por qué:_ pendiente.
- **La nota viene en la misma respuesta, sin hacer otra llamada.** _Por qué:_ pendiente.
- **La nota es una línea con barras, no JSON.** _Por qué:_ pendiente.
- **El modelo propone y la app comprueba.** _Por qué:_ pendiente.
- **Anotar viene apagado y se ofrece una sola vez.** _Por qué:_ pendiente.
- **Lo que Bolo tiene que decir sale en un globo a su lado, no encima del cuadro.** _Por qué:_ así parece que lo dice él.
- **NVIDIA entra con un intermediario que solo está en mi instalación, fuera del repo.** _Por qué:_ quiero seguir usando sus modelos y el navegador no puede llamarlos directo.
- **La app busca por su cuenta qué recuerdo dejó de valer, sin fiarse solo del modelo.** _Por qué:_ con un modelo pequeño, los recuerdos viejos se iban acumulando.
- **Los avisos se van solos a los cinco segundos y el globo se puede cerrar; las preguntas esperan.** _Por qué:_ el aviso tardaba mucho en irse y volvía a aparecer al bajar.
- **Todas las pantallas se ven como el chat: tarjetas, iconos propios y la misma luz al pie.** _Por qué:_ el chat estaba cuidado y lo demás no iba a juego.
