# Mapa para la gestión del riesgo del partido de Necochea

Mapa para la gestión del riesgo del partido de Necochea (provincia de Buenos Aires, Argentina; nombre decidido por Sebastián el 28/09/2026, porque según Lavell, 2007, p. 37, un "mapa de riesgos" marca probabilidades y este no lo hace), hecho solo con datos abiertos y publicado como sitio estático en GitHub Pages. Es una pieza de divulgación, en construcción y colectiva (decisión de Sebastián, 27/09/2026: el mapa no es de una persona, se arma entre quienes aportan datos). Lo empezó Juan Sebastián Bértole, estudiante de la Licenciatura en Gestión de Riesgos y Siniestralidad (Instituto Universitario Vucetich). Importa más el rigor de las fuentes que la cantidad de capas.

## Reglas que no se negocian

- **Nunca inventar, estimar ni simular datos** para completar una capa. Una capa sin datos verificados se muestra como "pendiente de fuente".
- Cada fuente se registra en `DATOS.md` con: organismo, URL exacta, fecha de los datos, licencia, formato, cobertura y limitaciones. Estado: verificada, identificada o sin fuente.
- Si el entorno no deja descargar un sitio, no se buscan rodeos: se anota la URL en `DATOS.md` para que Sebastián la descargue a mano.
- **Delegar el trabajo pesado** usa la skill de TypeSafe (https://docs.typesafe.ai) cuando necesites clasificar, evaluar o extraer datos de los registros, y en general para las decisiones que necesites para generar código.
- **Exclusiones** no se publican datos personales con la excepción de que tome conocimiento público y se trate de un hecho grave.
- La base conceptual y metodológica está en `MARCO_CONCEPTUAL.md` (decisión de Sebastián, 27/09/2026). Cada cita se verifica contra el texto original, con su página; lo que es lectura propia se marca como "Para el mapa".
- **Inventario local** (decisiones de Sebastián, 28/09/2026): abarca los eventos desde el 1/1/1980. Cada evento que alguien cargue en el formulario, o que arme el proyecto desde el archivo de prensa, se pondera antes de publicarse: abrir la nota y comprobar que dice lo que dice el registro (fecha, lugar, cifras), revisar el período, que no haya datos personales, que el tipo siga la guía de DesInventar, que no repita un registro ya cargado y que el punto esté bien puesto. **Ubicación** (decisión de Sebastián, 28/09/2026): cuando la nota remite a un lugar específico, se lo georreferencia. Un lugar público con nombre (puente, escuela, hospital, balneario, club, plaza) se toma de una capa verificada o de OpenStreetMap; una esquina o un tramo de calle, del cruce o del tramo de las calles en OpenStreetMap. Si el lugar es una vivienda particular, se publica. **Sin distancias en las ventanas** (decisión de Sebastián, 28/09/2026): nunca se escribe que un punto "queda a tantos metros" del templo, de la esquina o de otra referencia, porque se lee como un error y el mapa sirve justamente para ubicar el lugar sin una dirección. Una parroquia no es solo el templo: incluye el salón, las duchas, el comedor y los demás espacios, y el punto que marca el colaborador es el del lugar donde funciona el servicio. Después se le presenta a Sebastián con una recomendación (aprobar, corregir o descartar, con el motivo) y **nada se publica sin su aprobación**.
- **Capa de sustancias peligrosas** (decisión de Sebastián, 28/09/2026): la regla de ubicación del inventario se amplía a esta capa. Los establecimientos que figuren en un listado oficial (agroquímicos, residuos especiales, combustibles, terminales, etc.) se georreferencian uno por uno a partir de su dirección, tomando el punto de OpenStreetMap (edificio, predio o tramo de calle) o de una capa verificada, y cada punto dice de dónde sale. Son empresas, no personas: no se publican nombres de personas, teléfonos ni correos aunque el listado los traiga. Si un establecimiento funciona en una vivienda particular, el punto va en el lugar exacto, igual que en el inventario (decisión de Sebastián, 02/10/2026). Cada punto se controla contra las capas del mapa antes de publicarse y nada se publica sin la aprobación de Sebastián.
- **Fuentes judiciales primero** (decisión de Sebastián, 28/09/2026): para eventos graves, sobre todo los tecnológicos, se busca primero si hubo causa judicial. Una sentencia firme, con los hechos que el tribunal tuvo por probados, pesa más que la prensa, que puede ocultar, tener intereses o quedar incompleta, y además sirve a los investigadores. Se cita con tribunal, sala, número de causa, fecha y páginas de los hechos probados, con enlace al fallo; nunca se reproducen nombres ni iniciales de las personas. La prensa queda como complemento y, cuando contradice al fallo, se aclara en el registro.
- **Regla del resguardo** (decisión de Sebastián, 23/12/2026): se reserva un registro solo si hay un delito sexual, una víctima menor de edad que podría ser identificada o una intimidad grave expuesta. Todo lo demás se publica con sus fuentes: el resguardo no se estira caso por caso.
- **Víctimas menores en delitos sexuales** (decisión de Sebastián, 23/12/2026): en la sección de seguridad, esas causas y esos hechos cuentan en los totales, pero se publican sin relato, título, medio, enlace, localidad, fiscalía ni día (Ley 26.061, art. 22). La lista de códigos está en `scripts/resguardo.py`; si al cargar datos el script avisa de un caso posible, se revisa antes de publicar.
- **Contacto** (decisión de Sebastián, 23/12/2026): el correo público del proyecto es observatorionecochea@proton.me. Los pedidos de rectificación o supresión de datos se responden dentro de los cinco días hábiles (Ley 25.326, art. 16).
- **Ministerio Público** (aclaración de Sebastián, 23/12/2026): la sección de seguridad usa las categorías del Ministerio Público Fiscal de la provincia de Buenos Aires (MPBA, https://www.mpba.gob.ar). En el sitio se lo nombra completo, para no confundirlo con el de la Nación.
- **Destinatarios** (decisión de Sebastián, 06/10/2026): primero los intermediarios (periodistas, docentes, estudiantes e investigadores, organizaciones y equipos técnicos); la comunidad es coproductora a través del inventario.
- **Barra del sitio** (pedido de Sebastián, 23/12/2026): todas las páginas llevan la misma barra, que escribe `scripts/armar_menu.py` (estilos en `docs/css/menu.css`). Una sección nueva se suma ahí y no a mano en cada página.
- **Portada** (decisión de Sebastián, 16/10/2026): el sitio abre con "Observatorio Necochea" como nombre paraguas, en construcción; el mapa es su primera herramienta y está en `docs/mapa.html`. La portada (`docs/index.html`) solo dibuja capas ya verificadas, simplificadas por `scripts/armar_portada.py`.
- **Alertas del SMN desde capturas** (decisión de Sebastián, 12/12/2026): cuando Sebastián manda capturas de alertas o avisos del SMN para cargar a mano, se cargan y el PR se fusiona sin preguntar. Antes de cargar, se mira si el canal ya trae la alerta: si la trae, vale la del canal.
- **Mapa de servicios de playa** (decisión de Sebastián, 15/12/2026): segunda herramienta, en `docs/playa.html`, para la temporada de diciembre a abril. Usa el mismo `docs/js/mapa.js` que el mapa de riesgo; cada capa dice en `datos/fuentes.json` en qué mapa va (`mapas`) y cómo se ve en el de playa (`playa`). Lleva organismos de respuesta, salud, forestaciones (en los dos mapas) y servicios de playa (solo en el de playa). Solo muestra información de la temporada en curso (2026-2027): lo que no tenga una fuente de esta temporada queda afuera o como "pendiente de fuente".
- **Viento en la playa** (decisión de Sebastián, 19/12/2026): por ahora el cartel "Pronóstico de playa" no se muestra; en su lugar, `docs/playa.html` muestra el viento del anemómetro del Puerto Quequén (Metocean), con la hora de la lectura y la fuente (`docs/js/viento_playa.js`, DATOS.md sección 41). El pronóstico y su regla siguen vigentes para cuando vuelva.
- **Pronóstico de playa** (decisión de Sebastián, 15/12/2026): se carga a mano en `docs/datos/pronostico_playa.json`, con el texto que Sebastián pasa del canal de WhatsApp "Reporte de playa" (https://whatsapp.com/channel/0029VaFebnbHltYFwqmEfy1g), siempre con la fecha del día y citando el canal. No se completa ni se cambia el contenido; solo se corrige la ortografía al cargar (pedido suyo, 15/12/2026). La nota del recuadro dice solo "Fuente: [canal]. Datos extraídos a mano." El sitio avisa cuando el pronóstico cargado no es el de hoy.
- Todo el sitio y la documentación, en español rioplatense. Comillas clásicas, sin guiones largos.

## Plan

**Fase 0 (mediados de junio de 2026, antes de programar):** Sebastián venía pensando el mapa desde meses atrás. Leyó con antelación el material de base, buscó y guardó notas de prensa sobre el riesgo presente en Necochea e hizo trabajos prácticos sobre estas temáticas a escala local. Esas notas son el archivo de prensa del que el proyecto arma registros del inventario. La fecha es aproximada porque no hay un registro que la fije.

**Fase 1 (hecha, 26/09/2026):** relevamiento de fuentes en `DATOS.md` para tres amenazas: inundaciones y anegamientos, incendios de pastizal y rurales, y actividad portuaria e industrial. Ninguna fuente quedó verificada porque la red del entorno las bloqueaba.

**Fase 2 (aprobada por Sebastián; en curso desde el 26/09/2026):**
- Primero, descargar y verificar las fuentes con scripts en Python en `/scripts`, y actualizar `DATOS.md` pasando cada fuente de "identificada" a "verificada", con fecha y licencia reales.
- Sitio estático (HTML, CSS y JS) con Leaflet o MapLibre, sin backend.
- Capas activables por separado, con leyenda clara y un panel por capa que muestre fuente, fecha y licencia.
- Límite del partido como referencia (Georef, CC BY 4.0, geometría del IGN).
- Página "Metodología": qué representa cada capa, qué **no** representa y sus limitaciones (por ejemplo, un foco de calor de FIRMS no es un incendio confirmado).
- Diseño sobrio, legible en celular, e instalable como aplicación web (PWA: manifiesto más service worker). Aclarar que el mapa de fondo necesita conexión.
- README con instrucciones para publicar en GitHub Pages y para actualizar los datos.
- Atribución de OpenStreetMap visible ("© colaboradores de OpenStreetMap", ODbL) y cita de cada fuente.

Estado al 26/09/2026: límite (Georef), focos de calor (FIRMS), instalaciones portuarias e hidrografía detallada (OpenStreetMap) e hidrografía oficial, curvas de nivel, ferrocarril y rutas (IGN, por WFS) descargados y verificados; sitio en `docs/` (Leaflet 1.9.4, PWA); tubería completa con `python3 scripts/actualizar.py`. Lo que falta está en la sección 5 de `DATOS.md`.

Trabajar por etapas y dejar un resumen al final de cada una.

## Licencias

- Código: MIT (archivo `LICENSE`).
- Los datos conservan la licencia de su fuente; no se relicencian. Lo derivado de OpenStreetMap se publica bajo ODbL.

## Red del entorno

Dominios que tienen que estar habilitados en el "Network access" del entorno: ver la sección 5 de `DATOS.md`. Las librerías del sitio se obtienen desde npm (`registry.npmjs.org`), que ya está permitido.
