# Dulzor Cake Designer

[Chat del cliente](https://dulzor.162-35-55-202.sslip.io/index.html) · [Panel del negocio](https://dulzor.162-35-55-202.sslip.io/admin.html)

El cliente conversa con GPT-4o mini, revisa los datos y envía la solicitud. El servidor escribe el pedido en Google Sheets y avisa a los dispositivos suscritos después del registro. El dueño puede marcar el pedido como cotizado, reservado o cancelado. Para acceder al panel usa la clave privada definida en `ADMIN_PASSWORD`.

## Preparar la hoja de Dulzor

1. En la hoja abre **Extensiones → Apps Script**. Pega el archivo privado local `code.gs` y guarda. El repositorio incluye su equivalente `backend.template.gs` con un marcador de secreto. En otra instalación sustituye ese marcador por el mismo valor de `SHEET_SECRET` del servidor.
2. En el selector de funciones elige **prepararDulzor** y pulsa **Ejecutar**. Autoriza la ejecución con la cuenta del negocio. La función prepara **Pedidos Dulzor**, organiza sus diez columnas y añade el desplegable de estados. Puedes ejecutarla de nuevo cuando haya pedidos. Reconoce las columnas anteriores, respeta las columnas adicionales y conserva los datos.
3. Para actualizar la aplicación web existente abre **Implementar → Gestionar implementaciones → Editar → Nueva versión → Implementar**. Esto conserva la URL configurada. Para una instalación nueva elige aplicación web, ejecutada como propietario, con acceso para cualquier persona, y configura su URL `/exec` en `SHEET_URL`. El script autentica las llamadas mediante el secreto compartido.
4. El panel muestra los pedidos de la hoja. Las fotos de referencia se guardan en el Drive del propietario. Concede acceso a las personas del negocio que deban abrirlas.

## Servidor y modelo

Ejecuta `npm ci` y `npm start` con Node.js 24. En local abre http://localhost:4187/index.html. El servidor lee `ADMIN_PASSWORD`, `SHEET_SECRET`, `SHEET_URL` y `OPENAI_API_KEY` desde el entorno privado. Con `SHEET_URL` vacía usa `private/data.json` para pruebas locales. Sin conexión al modelo usa preguntas secuenciales.

La instalación pública usa HTTPS, el contenedor de Dulzor, GPT-4o mini y el guion de atención en `prompt.txt`. La imagen se construye con el Dockerfile. Monta un volumen persistente en `/app/private` para conservar borradores, suscripciones y claves VAPID y proporciona las variables privadas al iniciar. Configura `VAPID_SUBJECT` con el contacto del operador. El proxy debe sobrescribir `X-Real-IP` con la IP del cliente.

Para una instalación mediante n8n se incluye `dulzor.workflow.json`. Selecciona la credencial OpenAI en el nodo del modelo, configura Header Auth con el encabezado `Authorization` y el valor `Bearer ` seguido del secreto del servidor, publica el flujo y asigna la URL a `MODEL_WEBHOOK`.

## Avisos del negocio

Abre el panel público desde el teléfono e inicia sesión. Pulsa **Activar avisos** y permite las notificaciones. En iPhone añade el panel a la pantalla de inicio y ábrelo desde ese icono.

El panel recupera la suscripción al abrirse en un dispositivo con permiso. **Probar aviso** envía una notificación al dispositivo actual. La cola de avisos y las claves VAPID están en el volumen privado del servidor. El panel se puede instalar y abrir sin conexión. Consultar y modificar pedidos requiere conexión.

Cada tres horas el servidor revisa los estados en Sheets. Si hay pedidos recibidos o cotizados, envía un recordatorio agrupado. Al tocarlo se abre **Recibidos**. El equipo puede filtrar por recibidos, confirmados, pagados y cancelados. Marcar un pedido como pagado registra el estado indicado por el dueño.

Para incluir **Pagada** en el desplegable de Google Sheets, actualiza Apps Script con el archivo privado local, ejecuta `prepararDulzor` y actualiza la implementación existente. Con el script anterior, el panel conserva la marca de pago en su volumen privado y la hoja muestra la reserva. El servidor revisa esas marcas cada quince minutos para sincronizarlas al actualizar el script.
