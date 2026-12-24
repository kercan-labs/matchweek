<div class="prose">
	<h1>Política de privacidad</h1>
	<p class="muted">Última actualización: 24 de diciembre de 2026.</p>

	<h2>Quién está detrás</h2>
	<p>Matchweek es un proyecto personal de un desarrollador independiente (GitHub: kercan-labs). Hevy no lo gestiona, patrocina ni avala.</p>
	<p class="banner"><strong>Para eliminar tus datos:</strong> en la página «Tu semana», pulsa <strong>Desconectar y eliminar mis datos</strong>. Es inmediato y no hace falta pedírselo a nadie. Para cualquier otra cosa, abre una <a href="https://github.com/kercan-labs/matchweek/issues" rel="noopener noreferrer">incidencia en GitHub</a> (es pública, así que no pongas datos personales).</p>

	<h2>Qué se lee de Hevy y para qué</h2>
	<div class="table-scroll">
		<table>
			<thead><tr><th scope="col">Permiso</th><th scope="col">Qué se lee</th><th scope="col">Para qué</th></tr></thead>
			<tbody>
				<tr><td>Leer entrenamientos</td><td>Los entrenamientos de las últimas ocho semanas: fechas, ejercicios, tipos de serie, pesos y repeticiones</td><td>Saber qué días haces pesas; comparar las series de esta semana con tus semanas recientes; detectar ejercicios en los que llevas tiempo bajando; mostrar la carga de pierna antes de competiciones pasadas. Los pesos no salen del servidor.</td></tr>
				<tr><td>Leer ejercicios</td><td>Nombres de ejercicios, grupos musculares y material, incluidos tus ejercicios personalizados</td><td>Distinguir el trabajo de pierna del de tren superior, y las rutinas de gimnasio de las de casa</td></tr>
				<tr><td>Leer y escribir rutinas</td><td>Tus rutinas y carpetas de rutinas</td><td>Planificar con tus rutinas; guardar la semana como copias en una carpeta «Matchweek», solo después de que confirmes una vista previa. Solo esas copias se actualizan; tus propias rutinas nunca se editan ni se borran</td></tr>
				<tr><td>Identidad</td><td>Tu identificador y tu nombre de usuario de Hevy, que Hevy envía con cada conexión</td><td>Reconocer tu cuenta cuando vuelves</td></tr>
			</tbody>
		</table>
	</div>
	<p>No se pide: perfil, medidas corporales ni la posibilidad de registrar o editar entrenamientos. La API de Hevy no facilita tu correo, tu contraseña, tus datos de pago ni tu frecuencia cardiaca.</p>

	<h2>Qué se guarda</h2>
	<ul>
		<li><strong>Tus tokens de Hevy</strong>, cifrados (AES-256-GCM). La clave se guarda fuera de la base de datos.</li>
		<li><strong>La semana que introduces</strong>: deportes, días, horas, rutinas elegidas y tu zona horaria.</li>
		<li><strong>Una copia temporal de los datos de Hevy indicados arriba</strong>, cifrada, durante 24 horas como máximo, para no volver a descargarlos en cada visita.</li>
		<li><strong>Los identificadores de la carpeta y de las rutinas que Matchweek creó en tu Hevy</strong>, para que solo esas se actualicen, y si Hevy nos ha dicho que tu cuenta ha llegado a su límite de rutinas.</li>
		<li><strong>Una sesión iniciada</strong>, guardada solo como un hash con clave.</li>
		<li><strong>Tu elección de tema claro u oscuro</strong>, si pulsas el botón del tema: se queda solo en este navegador (almacenamiento local) y nunca se envía al servidor.</li>
		<li><strong>Tu elección de idioma</strong>, si pulsas el enlace de idioma: se guarda en una cookie de este navegador durante un año. Sin ella se usa el idioma que pide tu navegador y no se guarda nada.</li>
		<li><strong>Una conexión en curso</strong>, durante diez minutos como máximo: un código de un solo uso que une la respuesta de Hevy con tu intento, y la dirección de red desde la que llegó esa respuesta, para que solo un navegador en esa dirección pueda recoger la conexión.</li>
		<li><strong>Un enlace de equipo, solo si lo creas</strong>: los partidos y entrenos que decidiste compartir (deporte, día, hora, duración) y, si quieres, un nombre de equipo. Cualquiera que tenga el enlace puede leer esa lista. No incluye tu nombre, tu usuario de Hevy, tus rutinas ni tus días de pesas. Se desactiva en la página «Tu semana»; también se elimina cuando eliminas tus datos.</li>
	</ul>
	<p>La demo usa datos inventados y no guarda nada.</p>

	<h2>Qué no se hace nunca</h2>
	<ul>
		<li>No se envía ningún dato a ningún modelo ni proveedor de IA. El plan se calcula con reglas fijas.</li>
		<li>No se usa ningún dato para entrenar modelos de IA, ni se vende, ni se usa para publicidad.</li>
		<li>No se carga ninguna analítica, ningún script de seguimiento ni ningún recurso de terceros.</li>
		<li>Los datos de distintos usuarios nunca se combinan, comparan ni agregan. La única cifra común que se guarda es el número de cuentas conectadas.</li>
		<li>Tus propias rutinas nunca se editan ni se borran. Solo cuando confirmas se crean copias de tu semana en una carpeta «Matchweek»; al volver a enviar se actualizan esas copias y nada más.</li>
	</ul>

	<h2>Quién recibe tus datos</h2>
	<p>Solo las empresas que alojan el servidor y llevan el tráfico hasta él, como encargadas del tratamiento:</p>
	<ul>
		<li>El proveedor de alojamiento del único servidor en el que funciona esta aplicación.</li>
		<li><strong>Cloudflare</strong>, cuando usas el sitio en mymatchweek.com. Tus peticiones pasan por la red de Cloudflare, que protege el servidor y es donde termina la conexión cifrada de tu navegador. Por eso Cloudflare trata tu dirección IP y, técnicamente, puede ver las páginas que cargas. Está configurado para no guardarlas en caché, y no se añaden ni la analítica ni los scripts de Cloudflare. Si una página no llega a cargarse, tu navegador puede comunicar ese error de red a Cloudflare.</li>
		<li><strong>Tailscale</strong>, cuando usas la dirección que termina en ts.net. Tailscale retransmite la conexión cifrada hasta el servidor y trata tu dirección IP; no puede leer las páginas.</li>
	</ul>
	<p>Tus tokens de Hevy nunca salen del servidor ni se envían a tu navegador, así que ni Cloudflare ni Tailscale los reciben. No hay más destinatarios.</p>

	<h2>Cuánto tiempo se conservan</h2>
	<ul>
		<li>Datos de Hevy en caché: 24 horas.</li>
		<li>Sesiones: 30 días.</li>
		<li>Todo lo demás: hasta que lo elimines, hasta que termine tu conexión con Hevy o 30 días después de tu última visita, lo que ocurra antes.</li>
	</ul>

	<h2>Eliminar tus datos</h2>
	<p>En la página «Tu semana», pulsa <strong>Desconectar y eliminar mis datos</strong>. Los tokens, tu semana, los datos en caché y las sesiones se eliminan al momento. Si desconectas Matchweek desde Hevy (Ajustes → Apps y plugins de IA), tus datos de aquí se eliminan la próxima vez que la aplicación intente usar la conexión, y como muy tarde a los 30 días.</p>

	<h2>Base legal y tus derechos</h2>
	<p>Tus datos se tratan para prestarte el servicio que pides al conectarte, sobre la base de tu consentimiento, que puedes retirar en cualquier momento desconectándote. La eliminación está en tus manos: <strong>Desconectar y eliminar mis datos</strong>, en la página «Tu semana», lo borra todo de una vez. Lo que se guarda está en la lista de arriba y lo ves en la aplicación; para corregirlo, edita tu semana o tus rutinas en Hevy. Para cualquier otra solicitud, abre una <a href="https://github.com/kercan-labs/matchweek/issues" rel="noopener noreferrer">incidencia en GitHub</a>. Si estás en la UE o en el Reino Unido, también puedes reclamar ante tu autoridad de protección de datos.</p>

	<h2>Cookies</h2>
	<p>Solo cookies estrictamente necesarias: una para mantener tu sesión, una que dura diez minutos mientras te conectas a Hevy (y, cuando Hevy te devuelve a otro navegador, una allí durante diez minutos para que puedas continuar), una que recuerda durante treinta minutos un enlace de equipo si lo abres antes de conectarte y, si eliges idioma, una que lo recuerda. Ninguna más.</p>

	<h2>Edad</h2>
	<p>Matchweek es para personas de 16 años o más.</p>
</div>
